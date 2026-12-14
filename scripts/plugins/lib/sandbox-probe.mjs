// Loaded only from the trusted checkout into the isolated VM, never from the archive.
import {createSdk} from './sdk.mjs'
import {METHODS, permissionsForCall, validateProtocolPayload, validateLyricsSearchResult} from './contract.mjs'
import {sampleResponse, validParameters} from './sandbox-routes.mjs'

const browse = 'bilimusic.content.browse'
const resolve = 'bilimusic.content.resolve'
const lyrics = 'catalog.lyrics-search'
const stringify = JSON.stringify

export function prepare({manifest, routes}) {
  const {commands = [], providers = [], views = []} = manifest.contributes ?? {}
  const permissions = new Map(manifest.permissions.map(item => [item.name, item.scope ?? {}]))
  const pending = []
  const seen = new Set()
  const invoked = new Set()
  const issues = []
  const stats = {commands: 0, providers: 0, pages: 0}
  let stage = 'activation'
  let index = -1
  let source = -1
  let uncertain = false
  let expected = 0
  let denied = false
  let result = 'activation'
  const unavailable = () => { denied = true; throw new ReferenceError('Unavailable capability') }
  for (const key of ['process', 'require', '__TAURI__', '__TAURI_INTERNALS__', 'Deno', 'Bun', 'fetch',
    'XMLHttpRequest', 'WebSocket', 'EventSource', 'navigator']) {
    Object.defineProperty(globalThis, key, {get: unavailable})
  }
  function note(code, method = '', blocking = false) {
    if (issues.some(item => item.source === source && item.stage === stage && item.index === index && item.code === code && item.method === method)) return
    const issue = {source, stage, index, code, method, blocking: blocking && !uncertain}
    if (issues.length < 32) issues.push(issue)
    else {
      stats.truncated = true
      const replace = issues.findIndex(item => !item.blocking)
      if (issue.blocking && replace >= 0) issues[replace] = issue
    }
  }
  function unsupported(method = '') {
    uncertain = true
    note('unsupported', method)
    throw new Error('No fixture')
  }
  function enqueue(provider, directory, synthetic = false) {
    const key = stringify([stage === 'command' ? index : source, provider.id, directory])
    if (seen.has(key)) return
    if (seen.size >= 24) { stats.truncated = true; return }
    seen.add(key)
    pending.push({provider, directory, synthetic, origin: stage === 'command' ? index : source})
  }
  const {sdk, dispatch} = createSdk({
    subscribe() { note('events') },
    register(kind, key, descriptor) {
      if (manifest.hostApiVersion === 2 && !providers.some(p => p.id === descriptor.id && p.contract === descriptor.contract && p.version === descriptor.version)) {
        note('declaration', 'extensions.provide', true)
      }
    },
    request(method, [arg, state]) {
      switch (method) {
        case 'host.getInfo': return {
          appVersion: manifest.minAppVersion, platform: manifest.platforms?.[0], hostApiVersion: manifest.hostApiVersion,
          locale: 'zh-CN', limits: {}, capabilities: Object.fromEntries([...permissions.keys()].map(name => [name, {available: true, granted: true}]))
        }
        case 'player.getState': return {track: null, status: 'idle', positionMs: 0, speed: 1, volume: 1, mode: 'ordered', queueRevision: '1'}
        case 'storage.get': return []
        case 'accounts.list': return [{ref: 'account-' + arg, provider: arg, state: 'connected'}]
        case 'accounts.request': {
          const route = Object.hasOwn(routes, arg.route) && routes[arg.route]
          if (!route) return unsupported(method)
          if (arg.body !== undefined) {
            note('parameters', method, true)
            throw new Error('Read-only route')
          }
          if ((arg.connection && arg.connection !== 'account-' + route.provider) || (!arg.connection && route.kind !== 'public')) {
            note('connection', method)
            return unsupported(method)
          }
          if (!route.fields) return unsupported(method)
          const valid = validParameters(route, arg)
          if (valid === undefined) return unsupported(method)
          if (!valid) {
            note('parameters', method, true)
            throw new Error('Invalid route parameters')
          }
          const sample = sampleResponse(route, arg.params)
          expected = Math.max(expected, sample.expected)
          return sample.response
        }
        case 'views.open': {
          const provider = providers.find(p => p.id === arg && p.contract === browse)
          if (views.some(v => v.id === arg)) note('ui', method)
          else if (!provider) note('declaration', method, manifest.hostApiVersion === 2)
          else if (state != null && (typeof state !== 'object' || Array.isArray(state) ||
            Object.keys(state).some(key => !['directory', 'ranked'].includes(key)) ||
            (state.ranked !== undefined && typeof state.ranked !== 'boolean') ||
            (state.directory !== undefined && (typeof state.directory !== 'string' || !state.directory)))) {
            note('parameters', method, true)
          } else enqueue(provider, state?.directory ?? arg, uncertain)
          return 'sample-view'
        }
        default: return unsupported(method)
      }
    }
  })
  // Observe rejected calls even when the plugin catches them. The SDK itself
  // handles option stripping, serialization, local registrations and dispatch.
  const api = Object.create(null)
  for (const [namespace, methods] of Object.entries(sdk)) {
    api[namespace] = Object.create(null)
    for (const [name, fn] of Object.entries(methods)) {
      const method = namespace + '.' + name
      if (!Object.hasOwn(METHODS, method)) { api[namespace][name] = fn; continue }
      api[namespace][name] = (...args) => {
        function observe(error) {
          if (error?.code === 'invalid_argument' && ['Invalid number of SDK arguments', 'Invalid SDK argument'].includes(error.message)) {
            note('arguments', method, true)
          }
          throw error
        }
        try {
          const scope = permissions.get(METHODS[method].permission)
          if (permissionsForCall(method, args).some(permission => !permissions.has(permission)) ||
            (method === 'accounts.request' && !scope?.routes?.includes(args[0]?.route)) ||
            (['accounts.list', 'accounts.connect'].includes(method) && !scope?.providers?.includes(args[0])) ||
            (method === 'extensions.provide' && !scope?.contracts?.includes(args[0]?.contract))) {
            note('permission', method, true)
            throw new Error('Permission denied')
          }
          const value = fn(...args)
          return value instanceof Promise ? value.catch(observe) : value
        } catch (error) { return observe(error) }
      }
    }
    Object.freeze(api[namespace])
  }
  Object.freeze(api)

  async function call(provider, method, input, type) {
    invoked.add(provider.id)
    stats.providers = invoked.size
    const raw = await dispatch('extension', {id: provider.id, contract: provider.contract, version: provider.version, method, input})
    try {
      return type === 'LyricsSearchResult' ? validateLyricsSearchResult(raw) : validateProtocolPayload(type, raw)
    } catch {
      note(type, '', true)
      throw new Error('Invalid provider result')
    }
  }

  async function directoryPages({provider, directory, synthetic}) {
    uncertain = synthetic
    if (synthetic) note('synthetic')
    const input = {directory}
    const ids = new Map()
    let first
    let total
    for (let n = 0; n < 3; n++) {
      if (stats.pages >= 32) { stats.truncated = true; return }
      stats.pages++
      const page = await call(provider, 'browse', input, 'BrowseResult')
      first ??= page
      const continuous = page.continuous ?? first.continuous ?? false
      if (page.directory !== directory || page.listRevision !== first.listRevision || page.reread !== first.reread ||
          continuous !== (first.continuous ?? false) || (continuous && (page.order || page.total !== undefined)) ||
          (total !== undefined && page.total !== undefined && page.total !== total)) note('continuity', '', true)
      total ??= page.total
      const size = ids.size
      for (const item of page.items) {
        if (ids.has(item.sourceEntryId) && ids.get(item.sourceEntryId) !== item.title) note('continuity', '', true)
        ids.set(item.sourceEntryId, item.title)
        if (item.directory) enqueue(provider, item.directory, uncertain)
        if (item.playback?.kind === 'resolve') {
          const resolver = providers.find(p => p.contract === resolve && p.id === item.playback.resolver)
          if (!resolver) note('declaration', '', true)
          else if (!invoked.has(resolver.id)) await call(resolver, 'resolve',
            {directory, listRevision: page.listRevision, sourceEntryId: item.sourceEntryId, purpose: 'play'}, 'ResolveResult')
        }
      }
      if (page.order) {
        if (!page.reread || total === undefined || page.order.offset !== 0) note('continuity', '', true)
        note('ordered')
      }
      if ((n && page.next && size === ids.size) || (total !== undefined &&
        (ids.size > total || (!page.next && ids.size !== total && !page.order)))) note('continuity', '', true)
      if (!page.next) {
        if (!page.order && ids.size < expected) note('partialRows')
        return
      }
      input.cursor = page.next
      input.listRevision = page.listRevision
    }
    stats.truncated = true
  }

  async function attempt(kind, i, run, origin = -1) {
    source = origin
    expected = 0
    stage = kind
    index = i
    uncertain = false
    const count = issues.length
    try { await run() } catch { if (count === issues.length) note('runtime') }
  }
  async function drain() {
    while (pending.length) {
      const task = pending.shift()
      await attempt('provider', providers.indexOf(task.provider), () => directoryPages(task), task.origin)
    }
  }
  async function inspect(activate) {
    await activate(api)
    if (views.length) note('ui')
    if (manifest.contributes?.activationEvents?.length) note('events')
    await drain()
    for (const [i, command] of commands.entries()) {
      stats.commands++
      await attempt('command', i, () => {
        if (command.placements?.length && command.placements.every(place => place.endsWith('.context'))) {
          uncertain = true
          note('selection')
        }
        return dispatch('command', {id: command.id, args: null, context: {trigger: 'menu', userInitiated: true}})
      })
      await drain()
    }
    source = -1
    stage = 'activation'
    index = -1
    for (const [i, provider] of providers.entries()) {
      if (provider.contract === browse && !invoked.has(provider.id)) {
        enqueue(provider, provider.id, true)
      } else if (provider.contract === lyrics) {
        await attempt('provider', i, () => call(provider, 'search', {title: 'Sample', artist: 'Artist', durationMs: 120000}, 'LyricsSearchResult'))
      }
    }
    await drain()
    for (const [i, provider] of providers.entries()) {
      if (!invoked.has(provider.id)) await attempt('provider', i, () => note('uncovered'))
    }
    result = 'checked'
  }
  Object.defineProperty(globalThis, '__smokeResult', {value: () => denied ? 'forbidden' :
    result === 'checked' || issues.length ? stringify({result, stats, issues}) : result})
  return activate => {
    if (typeof activate === 'function') inspect(activate).catch(() => { result = 'error' })
  }
}
