import {readFile} from 'node:fs/promises'
import {METHODS} from '@bilimusic/plugin-sdk/contract'
import routes from './lib/applicationServiceRoutes.json' with {type: 'json'}
import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const worker = fileURLToPath(new URL('./lib/sandbox-worker.mjs', import.meta.url))

const reasons = {
  arguments: 'SDK 参数不符合契约', permission: '权限或范围未声明', parameters: '路由参数或目录打开参数不合法',
  BrowseResult: 'BrowseResult 不符合目录契约', ResolveResult: 'ResolveResult 不符合解析契约',
  LyricsSearchResult: '歌词搜索结果不符合契约', continuity: '分页、目录标识或总数不一致',
  partialRows: '模拟数据仅含部分明细，目录少于来源 ID 数，需核对过滤或补查逻辑',
  synthetic: '使用模拟目录上下文', selection: '需选中歌曲或歌单', connection: '需核对账号连接',
  declaration: '页面或提供方与清单声明不一致', unsupported: '缺少模拟数据', runtime: '未完成调用，需核对运行条件或注册状态',
  ui: '界面交互未覆盖', events: '事件回调未覆盖', ordered: '顺序清单重读未覆盖', uncovered: '未触发提供方'
}

// Rebuild diagnostics on the trusted side. Never forward arbitrary guest strings or errors.
function decodeReport(output, manifest) {
  const {result, stats, issues} = JSON.parse(output)
  const commands = manifest.contributes?.commands ?? []
  const providers = manifest.contributes?.providers ?? []
  const count = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max
  if (!count(stats.commands, commands.length) || !count(stats.providers, providers.length) ||
      !count(stats.pages, 32) || !Array.isArray(issues) || issues.length > 32) throw new Error()
  const failures = []
  const warnings = []
  const coverage = []
  for (const {source, stage, index, code, method, blocking} of issues) {
    const entries = stage === 'command' ? commands : stage === 'provider' ? providers : []
    const location = stage === 'activation' ? '激活' : count(index, entries.length - 1) && entries[index].id
    if (!location || !Object.hasOwn(reasons, code) || (method !== '' && !Object.hasOwn(METHODS, method))) throw new Error()
    const origin = count(source, commands.length - 1) ? commands[source].id : ''
    const message = [origin, location, method, reasons[code]].filter(Boolean).join(' · ')
    if (blocking) failures.push(message)
    else {
      warnings.push(message)
      if (['ui', 'events', 'synthetic', 'unsupported'].includes(code)) coverage.push(message)
    }
  }
  if (stats.truncated) warnings.push('探测达到上限，剩余路径需人工复核')
  if (result !== 'checked') warnings.push('插件执行未完成')
  const status = failures.length ? 'invalid' : warnings.length ? 'partial' : 'passed'
  if (!commands.length && !providers.length && status === 'passed') return {status}
  const reason = `尝试命令 ${stats.commands}/${commands.length}，提供方 ${stats.providers}/${providers.length}，目录请求 ${stats.pages}`
  return {status, reason, failures, warnings, ...(coverage.length && {coverage})}
}

async function trustedSources() {
  const sdk = import.meta.resolve('@bilimusic/plugin-sdk')
  const entries = await Promise.all(['sdk.mjs', 'contract.mjs', 'webview.mjs', 'sandbox-probe.mjs', 'sandbox-routes.mjs'].map(async file => {
    const url = file.startsWith('sandbox-') ? new URL('./lib/' + file, import.meta.url) : new URL(file, sdk)
    return [file, await readFile(url, 'utf8')]
  }))
  return Object.fromEntries(entries)
}

export async function sandboxSmoke({manifest, files}) {
  if (manifest.entry === null) return {status: 'skipped'}
  const failed = reason => ({status: 'failed', reason})
  const args = ['--max-old-space-size=128', '--permission', '--experimental-vm-modules', '--no-warnings']
  let command
  let commandArgs
  if (process.platform === 'linux') {
    const node = '/sandbox/node'
    const script = '/sandbox/worker.mjs'
    // Bubblewrap maps the caller's IDs inside the new user namespace and
    // drops all capabilities before executing the worker.
    command = '/usr/bin/bwrap'
    commandArgs = ['--unshare-all', '--unshare-user', '--disable-userns', '--cap-drop', 'ALL',
      '--die-with-parent', '--new-session', '--dir', '/sandbox', '--dev', '/dev', '--remount-ro', '/dev',
      '--ro-bind', '/usr', '/usr', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64',
      '--ro-bind', process.execPath, node, '--ro-bind', worker, script, '--remount-ro', '/',
      '--chdir', '/sandbox', '--uid', '65534', '--gid', '65534',
      '/usr/bin/env', '-i', node, ...args, '--allow-fs-read=' + script, script]
  } else if (process.platform === 'darwin') {
    const profile = '(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)'
    command = '/usr/bin/sandbox-exec'
    commandArgs = ['-p', profile, process.execPath, ...args, '--allow-fs-read=' + worker, worker]
  } else {
    return failed('OS isolation unavailable')
  }
  let sources
  try {
    const decode = new TextDecoder('utf-8', {fatal: true})
    sources = Object.fromEntries([...files].filter(([path]) => /\.[cm]?js$/iu.test(path)).map(([path, bytes]) => [path, decode.decode(bytes)]))
  } catch {
    return failed('Invalid JavaScript encoding')
  }
  const trusted = await trustedSources()
  return new Promise(resolveResult => {
    let child
    // Never pass the runner's environment, working directory, or GitHub file commands.
    try {
      child = spawn(command, commandArgs, {cwd: '/', env: {}, stdio: ['pipe', 'pipe', 'pipe']})
    } catch {
      return resolveResult(failed('Unable to start isolated worker'))
    }
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolveResult(failed('Worker exceeded the 5-second deadline'))
    }, 5000)
    let output = ''
    let startup = ''
    child.stderr.setEncoding('utf8').on('data', data => {
      if (startup.length < 2048) startup += data.slice(0, 2048)
    })
    child.stdout.setEncoding('utf8').on('data', data => {
      output += data
      if (output.length > 8192) child.kill('SIGKILL')
    })
    child.stdin.on('error', () => {})
    child.on('error', () => {
      clearTimeout(timer)
      resolveResult(failed('Unable to start isolated worker'))
    })
    child.on('close', (status, signal) => {
      clearTimeout(timer)
      const reasons = {
        timeout: 'VM execution exceeded 1500 ms',
        forbidden: 'Unavailable host global, module or SDK permission',
        activation: 'Entry did not export activate or activation did not settle',
        error: 'Plugin failed during load or activation'
      }
      const result = output.trim()
      if (status === 0 && result.startsWith('{')) {
        try { resolveResult(decodeReport(result, manifest)) }
        catch { resolveResult(failed('Invalid sandbox report')) }
      }
      else if (startup.startsWith('bwrap:') && /namespace|uid|gid/iu.test(startup)) resolveResult(failed('OS namespace setup failed'))
      else if (startup.startsWith('bwrap:')) {
        const operation = /execvp/iu.test(startup) ? 'launching Node' :
          /mount|pivot_root/iu.test(startup) ? 'mounting the sandbox filesystem' :
          /newroot|oldroot|chdir|symlink|mkdir|source path|create file/iu.test(startup) ? 'creating the sandbox filesystem' :
          /capset|prctl|capability/iu.test(startup) ? 'dropping capabilities' :
          /unknown option/iu.test(startup) ? 'checking the bubblewrap version' : 'initializing the OS sandbox'
        resolveResult(failed(`OS sandbox failed while ${operation}`))
      }
      else if (startup.includes('ERR_ACCESS_DENIED')) resolveResult(failed('Node worker permission setup failed'))
      else resolveResult(failed(reasons[result] ?? (signal ? 'Worker terminated or exceeded its memory limit' : 'Isolated worker could not complete')))
    })
    child.stdin.end(JSON.stringify({entry: manifest.entry, sources, trusted, config: {manifest, routes}}))
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {readPluginArchive} = await import('./lib/archive.mjs')
  try {
    const result = await sandboxSmoke(readPluginArchive(await readFile(process.argv[2])))
    console.log(JSON.stringify(result))
    process.exitCode = ['failed', 'invalid'].includes(result.status) ? 1 : 0
  } catch {
    console.log(JSON.stringify({status: 'failed', reason: 'Invalid plugin archive'}))
    process.exitCode = 1
  }
}
