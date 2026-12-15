import {spawn} from 'node:child_process'
import {cp, lstat, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {isDeepStrictEqual} from 'node:util'
import {buildDesktopV4, renewDesktopV4, verifyDesktopV4Snapshot} from './catalog.mjs'
import {desktopSnapshotLifetime} from './schema.mjs'

const metadata = ['index-v4.json', 'catalog-v4.json', 'trust-desktop.json']
const metadataDigests = snapshot => Object.fromEntries(metadata.map(name => [name, snapshot.fileDigests[name]]))
const equals = isDeepStrictEqual
const withoutDates = ({issuedAt, expiresAt, revision, ...content}) => content
const allowedFile = /^(?:packages\/[a-z0-9.-]+\/[0-9.]+\/[a-f0-9]{64}\.bmplugin|assets\/[a-z0-9.-]+\/[a-z0-9][a-z0-9.-]*\.(?:png|jpe?g|webp))$/u

async function publicationFiles(directory, prefix = '') {
  const files = []
  for (const name of await readdir(join(directory, prefix))) {
    const path = prefix + name
    const stat = await lstat(join(directory, path))
    if (stat.isDirectory()) files.push(...await publicationFiles(directory, path + '/'))
    else if (stat.isFile() && (metadata.includes(path) || allowedFile.test(path))) files.push(path)
    else throw new Error('Unexpected candidate file')
  }
  return files.sort()
}

export async function preparePublication({source, previous, output, privateKey, recoveryPublicKey, trust, dryRun, mode, revoke}) {
  const verify = (directory, allowExpired = false) => verifyDesktopV4Snapshot({directory, recoveryPublicKey, allowExpired})
  const active = await verify(previous, true)
  const revision = active.catalog.revision + 1
  const keys = {privateKey, recoveryPublicKey, previous, output}
  if (mode === 'renew' || revoke) {
    if (!await renewDesktopV4({...keys, revoke})) return {active, status: 'current'}
  } else {
    await buildDesktopV4({...keys, source, trust, revision, retainRevocations: true, retainOfficialHistory: true,
      expiresAt: Math.floor(Date.now() / 1000) + desktopSnapshotLifetime})
  }
  const candidate = await verify(output)
  if (candidate.catalog.epoch !== active.catalog.epoch || candidate.catalog.revision !== revision ||
      candidate.catalog.issuedAt < active.catalog.issuedAt || candidate.catalog.expiresAt < active.catalog.expiresAt) {
    throw new Error('Candidate did not advance the active revision and signing window')
  }
  const files = await publicationFiles(output)
  const next = candidate.fileDigests
  if (!equals(files, Object.keys(next).sort())) throw new Error('Candidate contains unverified files')
  if (!dryRun && mode === 'build' && !revoke &&
      equals(withoutDates(candidate.catalog), withoutDates(active.catalog)) && candidate.trustDigest === active.trustDigest) {
    const [previousIndex, nextIndex] = await Promise.all([previous, output].map(async dir => JSON.parse(await readFile(join(dir, 'index-v4.json')))))
    const assets = files.filter(name => !metadata.includes(name))
    if (equals(withoutDates(previousIndex), withoutDates(nextIndex)) &&
        assets.every(name => active.fileDigests[name] === next[name])) {
      return {active, status: 'current'}
    }
  }
  return {active, candidate, files, next, status: 'candidate'}
}

function sshCommand(args, input, phase) {
  return new Promise((resolveResult, reject) => {
    const fail = () => reject(new Error(`Website SSH ${phase} failed`))
    const child = spawn('/usr/bin/ssh', args, {env: {PATH: '/usr/bin:/bin', LANG: 'C'}, stdio: ['pipe', 'pipe', 'ignore'], timeout: phase === 'stage' ? 300_000 : 120_000, killSignal: 'SIGKILL'})
    let text = ''
    child.stdout.setEncoding('utf8').on('data', chunk => {
      text += chunk
      if (text.length > 4096) child.kill('SIGKILL')
    })
    child.stdin.on('error', fail)
    child.on('error', fail)
    child.on('close', status => {
      if (status !== 0) return fail()
      try {
        resolveResult(JSON.parse(text))
      } catch {
        fail()
      }
    })
    child.stdin.end(JSON.stringify(input))
  })
}

function requireValue(env, key) {
  const value = env[key]
  if (!value || !value.trim()) throw new Error(`Missing environment setting ${key}`)
  return value
}

// Only the public registry reader can retry. Never repeat signing, SSH or activation.
class WebsiteError extends Error {}

export async function verifyPublicWebsite({url, recoveryPublicKey, allowExpired = false, saveTo, expected,
  signal = AbortSignal.timeout(180_000)}) {
  const readWebsiteFile = async (path, read) => {
    const kind = metadata.includes(path) ? path : path.endsWith('.bmplugin') ? 'package' : 'image'
    for (let attempt = 1; ; attempt++) {
      if (signal.aborted) throw new WebsiteError('Website snapshot deadline exceeded')
      const timeout = AbortSignal.timeout(kind === 'package' ? 45_000 : 20_000)
      try {
        return await read({signal: AbortSignal.any([signal, timeout]), cache: kind === 'package' ? 'default' : 'no-cache'})
      } catch (error) {
        if (signal.aborted) throw new WebsiteError('Website snapshot deadline exceeded')
        const status = error.status
        const expired = timeout.aborted || error.name === 'TimeoutError'
        const interrupted = ['ECONNRESET', 'ETIMEDOUT', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT'].includes(error.cause?.code)
        const transient = expired || interrupted || [408, 429, 500, 502, 503, 504].includes(status)
        const reason = expired ? 'timeout' : interrupted ? 'connection' :
          Number.isInteger(status) && status >= 400 ? 'HTTP ' + status : 'invalid response or size'
        if (!transient || attempt >= 3) throw new WebsiteError('Website ' + kind + ' read failed: ' + reason)
        console.warn('Retrying website ' + kind + ' after ' + reason + ' (attempt ' + (attempt + 1) + '/3)')
        await delay(500 * attempt, undefined, {signal})
      }
    }
  }
  try {
    const seen = await verifyDesktopV4Snapshot({url, recoveryPublicKey, allowExpired, saveTo, readWebsiteFile})
    if (expected && !equals(seen, expected)) throw new WebsiteError('Public website snapshot differs from expected files')
    return seen
  } catch (error) {
    if (error instanceof WebsiteError) throw error
    if (signal.aborted) throw new WebsiteError('Website snapshot deadline exceeded')
    if (error.code && error.path) throw new WebsiteError('Website snapshot local file error')
    throw new WebsiteError('Website snapshot signature or content validation failed')
  }
}

async function transport(env, temp) {
  const value = key => requireValue(env, key)
  const websiteUrl = value('PLUGIN_WEBSITE_URL')
  if (websiteUrl !== 'https://bilimusic.cn/plugin-registry') {
    throw new Error('Unexpected production endpoint configuration')
  }
  const host = value('RELEASE_SSH_HOST').trim()
  const user = value('RELEASE_SSH_USER').trim()
  const root = value('PLUGIN_WEBSITE_ROOT').trim()
  if (!/^[a-z\d][a-z\d.-]*$/iu.test(host) || !/^[a-z0-9_][a-z0-9._-]*$/iu.test(user) || !root.startsWith('/')) throw new Error('Invalid website deployment configuration')
  const key = join(temp, 'ssh.key')
  const known = join(temp, 'known_hosts')
  const recoveryPublicKey = join(temp, 'recovery.pub')
  const privateKey = join(temp, 'signing.key')
  const trust = join(temp, 'trust-desktop.json')
  const secretFile = (file, name) => writeFile(file, value(name).trimEnd() + '\n', {mode: 0o600, flag: 'wx'})
  await Promise.all([
    secretFile(key, 'RELEASE_SSH_PRIVATE_KEY'), secretFile(known, 'RELEASE_SSH_KNOWN_HOSTS'),
    secretFile(privateKey, 'PLUGIN_V4_SIGNING_PRIVATE_KEY'), secretFile(recoveryPublicKey, 'PLUGIN_V4_RECOVERY_PUBLIC_KEY'),
    secretFile(trust, 'PLUGIN_V4_TRUST_DESKTOP_JSON')
  ])
  const script = await readFile(new URL('./publish-website.py', import.meta.url), 'utf8')
  const quote = part => "'" + part.replaceAll("'", "'\\''") + "'"
  const website = (action, input) => sshCommand([
    '-F', '/dev/null', '-i', key, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=12',
    '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${known}`, '-o', 'GlobalKnownHostsFile=/dev/null',
    '--', `${user}@${host}`, ['python3', '-c', script, root, action].map(quote).join(' ')
  ], input, action)
  const previous = join(temp, 'previous')
  const verifyWebsite = (expected, allowExpired, saveTo) =>
    verifyPublicWebsite({url: websiteUrl, recoveryPublicKey, expected, allowExpired, saveTo})
  return {privateKey, recoveryPublicKey, trust, previous, website, verifyWebsite}
}

export async function runPublication({source, output, dryRun, mode = 'build', revoke, remote, backup, phase = () => {}}) {
  // A 24-minute publish step leaves 12 minutes for activation, verification,
  // conditional rollback and cleanup (three SSH calls and two public checks).
  const activationDeadline = performance.now() + 11 * 60_000
  phase('loading the verified website registry')
  const {previous, recoveryPublicKey, privateKey, trust} = remote
  const active = await remote.verifyWebsite(null, true, previous)
  const baseline = metadataDigests(active)
  const check = () => remote.website('check', {previous: baseline, hashes: active.fileDigests})
  await check()
  // Only ever export verified public files, never the signing directory or dry-run candidates.
  const archive = directory => backup && cp(directory, backup, {recursive: true, errorOnExist: true, force: false})
  phase('building and verifying candidate')
  const {status, candidate, files, next} = await preparePublication({source, previous, output, recoveryPublicKey, privateKey, trust, dryRun, mode, revoke})
  if (status === 'current') {
    await archive(previous)
    return {status, epoch: active.catalog.epoch, revision: active.catalog.revision, dry_run: dryRun,
      catalog_file_sha256: baseline['catalog-v4.json'], backup_catalog_file_sha256: baseline['catalog-v4.json']}
  }
  const summary = {status: dryRun ? 'verified' : 'published', dry_run: dryRun, mode: revoke ? 'revoke' : mode,
    epoch: candidate.catalog.epoch, previous_revision: active.catalog.revision, revision: candidate.catalog.revision,
    catalog_file_sha256: next['catalog-v4.json'], backup_catalog_file_sha256: (dryRun ? baseline : next)['catalog-v4.json'],
    catalog_sha256: candidate.catalogDigest, index_sha256: candidate.indexDigest, trust_sha256: candidate.trustDigest,
    files: files.length, plugins: candidate.catalog.plugins.length}
  if (dryRun) {
    phase('rechecking the unchanged public website')
    await Promise.all([remote.verifyWebsite(active, true), check()])
    await archive(previous)
    return summary
  }

  phase('staging candidate')
  const digests = {previous: baseline, next: metadataDigests(candidate)}
  const payload = {}
  for (const path of files) {
    // publish-website.py copies the verified active release before writing staged
    // files and re-verifies every file digest on activation. Skip unchanged assets
    // so SSH staging stays proportional to the release delta instead of full history.
    if (!metadata.includes(path) && active.fileDigests[path] === next[path]) continue
    payload[path] = {hash: next[path], content: (await readFile(join(output, path))).toString('base64')}
  }
  const staged = await remote.website('stage', {...digests, files: payload})
  const transaction = {...digests, ...staged, hashes: next}
  if (performance.now() >= activationDeadline) {
    await remote.website('discard', transaction)
    throw new WebsiteError('Too little time remains for verified activation and rollback')
  }
  try {
    phase('activating and verifying the website, catalog_file_sha256=' + summary.catalog_file_sha256)
    await remote.website('activate', transaction)
    await remote.verifyWebsite(candidate)
  } catch (error) {
    phase('restoring previous publication')
    try {
      await remote.website('rollback', transaction)
      await remote.verifyWebsite(active, true)
    } catch {
      throw new Error('Publication failed and rollback needs maintainer intervention')
    } finally {
      await remote.website('discard', transaction).catch(() => {})
    }
    throw error
  }
  phase('archiving the verified public snapshot')
  await archive(output)
  return summary
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const env = process.env
  let phase = 'validating publisher configuration'
  const temp = await mkdtemp(join(tmpdir(), 'bilimusic-publish-'))
  try {
    if (!['true', 'false'].includes(env.DRY_RUN)) throw new Error('Invalid dry run option')
    const dryRun = env.DRY_RUN === 'true'
    const input = env.REVOKE?.trim()
    const match = /^([a-z][a-z0-9-]{0,47}\.[a-z][a-z0-9-]{0,47})@((?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2})$/u.exec(input ?? '')
    if (input && !match) throw new Error('Invalid revocation request')
    const revoke = match && {id: match[1], version: match[2]}
    const summary = await runPublication({
      dryRun, revoke, mode: env.PUBLISH_MODE === 'renew' ? 'renew' : 'build',
      source: fileURLToPath(new URL('../../plugins/', import.meta.url)), output: join(temp, 'candidate'),
      remote: await transport(env, temp), backup: env.PUBLISH_BACKUP,
      phase: value => { phase = value; console.log(value) }
    })
    const json = JSON.stringify(summary, null, 2) + '\n'
    if (env.PUBLISH_SUMMARY) await writeFile(env.PUBLISH_SUMMARY, json, {flag: 'wx'})
    console.log(json)
  } catch (error) {
    const reason = /^(?:Missing environment setting [A-Z_0-9]+|Website SSH (?:check|stage|activate|rollback|discard) failed|Candidate did not advance the active revision and signing window|Publication failed and rollback needs maintainer intervention)$/u
    const detail = error instanceof WebsiteError || reason.test(error?.message) ? ` (${error.message})` : ''
    console.error(`Plugin catalog publisher failed while ${phase}${detail}.`)
    process.exitCode = 1
  } finally {
    await rm(temp, {recursive: true, force: true})
  }
}
