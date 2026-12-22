import {PLUGIN_VIEW_TARGETS, validMinimumWebView} from './webview.mjs'
export {PLUGIN_VIEW_TARGETS}
export const HOST_API_VERSION = 2
export const MUSIC_LIMITS = Object.freeze({artists: 48, tracks: 2_000, reorder: 10_000, downloads: 200})
export const FILE_CHUNK_BYTES = 512 * 1024
export const PACKAGE_FORMAT = 'bmplugin/1'
export const DESKTOP_PLATFORMS = Object.freeze(['macos', 'windows', 'linux'])
export const PLUGIN_PLATFORMS = Object.freeze([...DESKTOP_PLATFORMS, 'ios', 'android', 'car', 'harmony'])
export const WINDOW_FEATURES = Object.freeze([
  'window.create',
  'window.update',
  'window.setAlwaysOnTop',
  'window.setClickThrough',
  'window.setPosition',
  'window.setTransparent',
  'window.close',
  'window.floating',
  'window.floating.alwaysOnTop',
  'window.floating.clickThrough',
  'window.floating.position',
  'window.floating.transparent'
])
export const HOST_CONTRACTS = Object.freeze({
  'catalog.video-search': 1,
  'catalog.recording-search': 1,
  'catalog.lyrics-search': 1,
  'bilimusic.content.browse': 1,
  'bilimusic.content.resolve': 1
})
export const ERROR_CODES = Object.freeze([
  'invalid_argument',
  'unsupported',
  'not_found',
  'permission_denied',
  'user_cancelled',
  'cancelled',
  'stale_context',
  'conflict',
  'read_only',
  'auth_required',
  'verification_required',
  'offline',
  'upstream_error',
  'rate_limited',
  'busy',
  'limit_exceeded',
  'storage_full',
  'storage_too_large',
  'blob_revision_conflict',
  'storage_migrating',
  'storage_insufficient_space',
  'timeout',
  'internal'
])
export class PluginError extends Error {
  code
  field
  retryAtMs
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'PluginError'
    this.code = ERROR_CODES.includes(code) ? code : 'internal'
    if (typeof details.field === 'string') this.field = details.field
    const retryAtMs = details.retryAtMs
    if (typeof retryAtMs === 'number' && Number.isSafeInteger(retryAtMs) && retryAtMs >= 0) this.retryAtMs = retryAtMs
  }
  toJSON() {
    const {code, message, field, retryAtMs} = this
    return {code, message, field, retryAtMs}
  }
}
const forbiddenKeys = new Set(['__proto__', 'constructor', 'prototype'])
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key)
const plain = value => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return (prototype === Object.prototype || prototype === null) && Object.keys(value).every(key => !forbiddenKeys.has(key))
}
const text =
  (max = 4096, min = 1) =>
  value =>
    typeof value === 'string' && value.length >= min && value.length <= max && !value.includes('\0')
const integer =
  (min = 0, max = Number.MAX_SAFE_INTEGER) =>
  value =>
    Number.isSafeInteger(value) && value >= min && value <= max
const number = (min, max) => value => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
const color = value => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
const bool = value => typeof value === 'boolean'
const one =
  (...values) =>
  value =>
    values.includes(value)
const any =
  (...checks) =>
  value =>
    checks.some(check => check(value))
const array =
  (check, max, min = 0) =>
  value =>
    Array.isArray(value) && value.length >= min && value.length <= max && value.every(check)
const object =
  (required, optional = {}) =>
  value =>
    plain(value) && Object.entries(required).every(([key, check]) => own(value, key) && check(value[key])) && Object.keys(value).every(key => own(required, key) || (own(optional, key) && (value[key] === undefined || optional[key](value[key]))))
const alternatives = (key, variants) => value => plain(value) && typeof value[key] === 'string' && own(variants, value[key]) && variants[value[key]](value)
const record =
  (check, limit = 128) =>
  value =>
    plain(value) && Object.keys(value).length <= limit && Object.entries(value).every(([key, entry]) => text(256)(key) && check(entry))
const handle = text(512)
// Blob keys are limited in UTF-8 bytes, not UTF-16 code units, so the SDK and
// the host reject the same keys: 256 Chinese characters are 768 bytes.
const blobKey = value => typeof value === 'string' && text(256)(value) && !value.includes('\0') && new TextEncoder().encode(value).length <= 256 && !value.includes('..') && !value.includes('\\') && !value.includes(':') && !value.startsWith('/')
const blobPrefix = value => typeof value === 'string' && !value.includes('\0') && new TextEncoder().encode(value).length <= 256
const timestamp = integer()
const statisticsTimestamp = integer(0, 253_402_185_599_999)
const statisticsInput = object(
  {
    startMs: statisticsTimestamp,
    endMs: statisticsTimestamp,
    dimension: one('summary', 'day', 'track', 'artist')
  },
  {cursor: text(64)}
)
const localId = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,63}$/.test(value)
// Component event names include camelCase tokens such as selectVideo and doublePress.
const eventId = value => typeof value === 'string' && /^[a-z][a-zA-Z0-9_-]{0,63}$/.test(value)
const boundName = value => typeof value === 'string' && /^[a-z][a-z0-9._-]{0,127}$/.test(value)
const labelCharacters = /^[a-z0-9-]+$/
const lowerAlphaCharacter = /^[a-z]$/
const lowerAlphaNumericCharacter = /^[a-z0-9]$/
const pluginLabel = value => typeof value === 'string' && value.length > 0 && value.length <= 48 && labelCharacters.test(value) && lowerAlphaCharacter.test(value[0]) && lowerAlphaNumericCharacter.test(value.at(-1))
const pluginId = value => {
  if (typeof value !== 'string') return false
  const labels = value.split('.')
  return labels.length === 2 && labels.every(pluginLabel)
}
const versionComponent = /^[1-9]\d{0,8}$/
const version = value => {
  if (typeof value !== 'string') return false
  const parts = value.split('.')
  return parts.length === 3 && parts.every(part => part === '0' || versionComponent.test(part))
}
const byteMarker = value => object({$bytes: value => typeof value === 'string' && value.length <= 24 * 1024 * 1024 && value.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(value)})(value)
const bytes = value => (value instanceof Uint8Array ? value.byteLength <= 16 * 1024 * 1024 : byteMarker(value))
const json = (value, depth = 0) => {
  if (depth > 32) return false
  if (value === null || bool(value) || typeof value === 'string') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.length <= 10_000 && value.every(item => json(item, depth + 1))
  if (!plain(value)) return false
  if (own(value, '$bytes')) return byteMarker(value)
  return Object.keys(value).length <= 2_048 && Object.values(value).every(item => json(item, depth + 1))
}
// MCP tool registration (D-22). Names use the same segment rules as the host
// registry; ownership (`<pluginId>.<tool>`) is enforced there, not here.
const toolSegment = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,47}$/.test(value)
const toolName = value => typeof value === 'string' && value.length <= 128 && value.split('.').every(toolSegment)
const toolSchema = value => plain(value) && json(value)
const toolDescriptor = object({name: toolName, description: text(4_096, 1), inputSchema: toolSchema, risk: one('read', 'write', 'destructive', 'external'), confirm: one('never', 'always', 'risk')}, {title: text(128, 1), outputSchema: toolSchema, requiredPermissions: array(text(64), 64, 0)})
const htmlPath = value => isPackagePath(value) && /^views\/.+\.html$/.test(value)
const uiPath = value => isPackagePath(value) && /^code\/.+\.js$/.test(value)
const vectorPath = value => isPackagePath(value) && /^icons\/.+\.json$/.test(value)
const videoId = value => typeof value === 'string' && /^BV[A-Za-z0-9]{10}$/.test(value)
const partId = value => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)
// Installed manifests and v1 button/menu payloads predate the host slot list.
// The renderer only resolves locally registered icons and falls back on a miss.
const legacyIcon = object({kind: one('host', 'plugin'), id: localId})
// Input value may not exceed an explicit maxLength (0 disables the extra bound).
// Both the SDK and the host tree validator run this generated check.
const inputLength = check => value => {
  if (!check(value)) return false
  const {value: current, maxLength} = value
  return maxLength === undefined || maxLength === 0 || (typeof current === 'string' && current.length <= maxLength)
}
// Progress counts are paired; determinate requires them, indeterminate rejects them.
const progress = check => value => {
  if (!check(value)) return false
  const {state, completed, total} = value
  const hasCompleted = completed !== undefined
  const hasTotal = total !== undefined
  if (hasCompleted !== hasTotal) return false
  if (state === 'determinate') return hasCompleted && completed <= total
  if (state === 'indeterminate') return !hasCompleted
  return !hasCompleted || completed <= total
}
// <generated-contracts>
// Generated by pnpm run plugins:contracts from scripts/plugins/contracts.mjs
const checkIconReference = any(
  object({
    kind: one('host'),
    id: one(
      'activity',
      'album',
      'arrow-down',
      'arrow-down-to-line',
      'arrow-down-up',
      'arrow-left',
      'arrow-right',
      'arrow-up',
      'arrow-up-circle',
      'arrow-up-down',
      'arrow-up-from-line',
      'arrow-up-right',
      'audio-lines',
      'bookmark',
      'bookmark-plus',
      'calendar-days',
      'captions',
      'chart-no-axes-column',
      'chart-no-axes-column-increasing',
      'check',
      'chevron-down',
      'chevron-left',
      'chevron-right',
      'chevron-up',
      'circle-alert',
      'circle-check',
      'clipboard-paste',
      'clock',
      'cloud',
      'columns2',
      'copy',
      'disc',
      'download',
      'expand',
      'external-link',
      'eye',
      'eye-off',
      'file-audio',
      'file-text',
      'filter',
      'flame',
      'folder',
      'folder-heart',
      'folder-input',
      'folder-open',
      'folder-output',
      'folder-plus',
      'folder-sync',
      'gauge',
      'globe',
      'grip-horizontal',
      'grip-vertical',
      'hard-drive',
      'headphones',
      'heart',
      'history',
      'home',
      'image',
      'image-plus',
      'info',
      'keyboard',
      'languages',
      'layers',
      'library',
      'link2',
      'list-checks',
      'list-music',
      'list-ordered',
      'list-plus',
      'list-tree',
      'list-video',
      'loader',
      'locate-fixed',
      'lock',
      'log-in',
      'log-out',
      'maximize',
      'menu',
      'message-circle',
      'message-square-plus',
      'message-square-text',
      'minimize',
      'minus',
      'monitor',
      'monitor-play',
      'moon',
      'more-horizontal',
      'more-vertical',
      'move',
      'music',
      'palette',
      'panel-bottom-close',
      'pause',
      'pencil',
      'picture-in-picture',
      'play',
      'plus',
      'power',
      'puzzle',
      'qr-code',
      'radio',
      'refresh',
      'repeat',
      'repeat-1',
      'rotate-ccw',
      'rotate-cw',
      'scan-search',
      'search',
      'search-x',
      'send',
      'settings',
      'settings2',
      'shapes',
      'share',
      'shield-check',
      'shuffle',
      'skip-back',
      'skip-forward',
      'sliders',
      'smartphone',
      'smile',
      'sparkles',
      'square',
      'square-check',
      'star',
      'sun',
      'timer',
      'trash',
      'triangle-alert',
      'tv',
      'tv-minimal-play',
      'type',
      'unlink2',
      'unlock',
      'user',
      'user-minus',
      'user-plus',
      'volume',
      'volume-x',
      'wand-sparkles',
      'waves',
      'x',
      'zap'
    )
  }),
  object({kind: one('plugin'), id: localId})
)
const checkIconDeclaration = object({id: localId, entry: vectorPath, name: localId})
const checkViewDeclaration = any(
  object({id: localId, title: text(160, 1), presentation: one('page', 'panel', 'dialog'), entry: htmlPath}, {renderer: one('webview'), skeleton: one('list', 'detail', 'grid'), icon: legacyIcon}),
  object(
    {id: localId, title: text(160, 1), presentation: one('page', 'panel', 'dialog'), renderer: one('standard'), registration: localId, uiEntry: uiPath},
    {
      skeleton: one('list', 'detail', 'grid'),
      icon: legacyIcon,
      fallback: localId,
      components: array(one('Stack', 'Grid', 'Text', 'Button', 'Input', 'Tabs', 'Skeleton', 'Artwork', 'TrackRow', 'TrackList', 'VideoPicker', 'Menu', 'Status', 'Progress', 'Divider', 'Surface', 'Notice', 'Badge', 'Icon', 'IconButton', 'Pressable', 'Dialog', 'DialogFooter'), 23, 1)
    }
  )
)
const checkBrowseRequest = object({directory: handle}, {sort: localId, filters: array(object({key: localId, value: text(512, 1)}), 32, 0), listRevision: handle, cursor: handle, limit: integer(1, 200), orderOffset: integer(0, 9007199254740991), entries: array(handle, 32, 1)})
const checkContentPlayback = any(
  any(object({kind: one('source'), source: object({provider: one('bilibili'), videoId: videoId}, {partId: partId, part: integer(1, 1000000)})}), object({kind: one('track'), track: handle})),
  object({kind: one('resolve'), resolver: localId}),
  object({kind: one('match'), title: text(512, 1), artists: array(text(200, 1), 48, 0)}, {durationMs: integer(0, 9007199254740991), album: text(512, 1)})
)
const checkContentEntry = object(
  {sourceEntryId: handle, title: text(512, 1)},
  {artists: array(text(200, 1), 48, 0), album: text(512, 1), artwork: handle, durationMs: integer(0, 9007199254740991), subtitle: text(512, 1), rank: integer(1, 999999), artistCredit: text(8192, 1), artworkUrls: array(text(2048, 1), 3, 1), playback: checkContentPlayback, directory: handle}
)
const checkBrowseResult = object({directory: handle, listRevision: handle, items: array(checkContentEntry, 200, 0), reread: bool}, {next: handle, total: integer(0, 9007199254740991), continuous: bool, order: object({offset: integer(0, 9007199254740991), ids: array(handle, 200, 0), digest: text(64, 64)})})
const checkResolveRequest = object({directory: handle, listRevision: handle, sourceEntryId: handle, purpose: one('play', 'prefetch', 'manual')})
const checkResolveCandidate = any(object({kind: one('source'), source: object({provider: one('bilibili'), videoId: videoId}, {partId: partId, part: integer(1, 1000000)})}), object({kind: one('track'), track: handle}))
const checkResolveResult = any(
  object({kind: one('candidates'), items: array(checkResolveCandidate, 50, 1)}),
  object({kind: one('unavailable')}),
  any(object({kind: one('source'), source: object({provider: one('bilibili'), videoId: videoId}, {partId: partId, part: integer(1, 1000000)})}), object({kind: one('track'), track: handle}))
)
const checkPlayListRequest = object({snapshot: handle, sourceEntryId: handle})
const checkQueuePosition = object({queueId: handle, revision: handle}, {current: handle})
const checkQueueEntry = any(
  object({queueEntryId: handle, sourceEntryId: handle, title: text(512, 1), bindingVersion: integer(0, 9007199254740991), status: one('pending', 'resolving', 'unavailable')}, {artists: array(text(200, 1), 48, 0), album: text(512, 1), artwork: handle, durationMs: integer(0, 9007199254740991), subtitle: text(512, 1)}),
  object({queueEntryId: handle, sourceEntryId: handle, title: text(512, 1), bindingVersion: integer(0, 9007199254740991), status: one('ready'), track: handle}, {artists: array(text(200, 1), 48, 0), album: text(512, 1), artwork: handle, durationMs: integer(0, 9007199254740991), subtitle: text(512, 1)})
)
const checkQueueEntries = object({queueId: handle, revision: handle, items: array(checkQueueEntry, 200, 0)}, {current: handle, next: handle})
const checkQueueEntryEdit = any(
  object({kind: one('addList'), snapshot: handle, where: any(one('next', 'last'), integer(0, 9007199254740991))}),
  object({kind: one('moveEntry'), queueEntryId: handle, where: any(one('next', 'last'), integer(0, 9007199254740991))}),
  object({kind: one('removeEntries'), entryIds: array(handle, 2000, 1)})
)
const checkStackProps = object({}, {direction: one('row', 'column'), gap: one('none', 'small', 'medium', 'large'), padding: one('none', 'small', 'medium', 'large'), align: one('start', 'center', 'end', 'stretch'), justify: one('start', 'center', 'end', 'between'), wrap: bool, grow: bool})
const checkGridProps = any(object({columns: integer(1, 12)}, {gap: one('none', 'small', 'medium', 'large'), align: one('start', 'center', 'end', 'stretch')}), object({minColumnWidth: integer(80, 600)}, {gap: one('none', 'small', 'medium', 'large'), align: one('start', 'center', 'end', 'stretch')}))
const checkTextProps = object(
  {value: text(4096, 0)},
  {
    tone: one('primary', 'secondary', 'accent', 'danger'),
    lines: integer(1, 8),
    variant: one('display', 'heading', 'title', 'body', 'label', 'caption', 'eyebrow'),
    weight: one('normal', 'medium', 'semibold', 'bold'),
    align: one('start', 'center', 'end'),
    nowrap: bool,
    headingLevel: integer(2, 4),
    semantic: one('time'),
    accessibleLabel: text(512, 1)
  }
)
const checkButtonProps = object({label: text(512, 1)}, {icon: legacyIcon, disabled: bool, tone: one('primary', 'secondary', 'accent', 'danger'), variant: one('default', 'primary', 'secondary', 'ghost', 'danger'), size: one('compact', 'default'), full: bool, busy: bool, accessibleLabel: text(512, 1)})
const checkInputProps = inputLength(
  object(
    {label: text(512, 1), value: text(4096, 0)},
    {
      placeholder: text(512, 1),
      disabled: bool,
      labelPosition: one('hidden', 'above'),
      draftOwner: one('host', 'plugin'),
      resetKey: any(text(160, 1), integer(0, 2147483647)),
      maxLength: integer(0, 4096),
      clearable: bool,
      leadingIcon: checkIconReference,
      autofocus: bool,
      description: text(512, 1),
      invalid: bool,
      inputMode: one('text', 'search', 'numeric'),
      enterKeyHint: one('search', 'go', 'send', 'done'),
      autoComplete: one('off', 'on')
    }
  )
)
const checkTabsProps = object({items: array(object({id: localId, label: text(512, 1)}), 32, 1), selected: localId})
const checkSkeletonProps = object({variant: one('list', 'detail', 'grid')}, {rows: integer(1, 20)})
const checkArtworkProps = object({artwork: handle, label: text(512, 1)}, {shape: one('cover', 'avatar')})
const checkTrackRowProps = object({snapshot: handle, sourceEntryId: handle}, {rank: integer(0, 9007199254740991)})
const checkTrackListProps = object({snapshot: handle}, {ranked: bool})
const checkVideoPickerProps = object({snapshot: handle, sourceEntryId: handle})
const checkMenuProps = object(
  {label: text(512, 1), items: array(object({id: localId, label: text(512, 1)}, {icon: legacyIcon, disabled: bool, description: text(512, 1), tone: one('default', 'danger'), checked: bool}), 32, 1)},
  {title: text(512, 1), description: text(512, 1), trigger: object({}, {icon: checkIconReference, label: text(512, 1), iconOnly: bool})}
)
const checkStatusProps = object({state: one('loading', 'empty', 'error', 'stale', 'ready')}, {message: text(512, 1), busy: bool, role: one('status', 'alert')})
const checkProgressProps = progress(object({}, {state: one('idle', 'indeterminate', 'determinate'), completed: integer(0, 2147483647), total: integer(1, 2147483647), label: text(512, 1), message: text(512, 1)}))
const checkDividerProps = object({}, {orientation: one('horizontal', 'vertical')})
const checkSurfaceProps = object({}, {variant: one('plain', 'card', 'group', 'featured', 'inset', 'accent'), padding: one('none', 'small', 'medium', 'large')})
const checkNoticeProps = object({tone: one('info', 'success', 'warning', 'error')}, {title: text(512, 1), message: text(512, 1), icon: checkIconReference})
const checkBadgeProps = object({label: text(512, 1)}, {tone: one('neutral', 'accent', 'success', 'warning', 'danger', 'info'), icon: checkIconReference, variant: one('soft', 'outline', 'solid')})
const checkIconProps = object({icon: checkIconReference}, {label: text(160, 1), size: one('small', 'medium', 'large'), tone: one('primary', 'secondary', 'accent', 'danger')})
const checkIconButtonProps = object({icon: checkIconReference, label: text(512, 1)}, {tone: one('default', 'ghost', 'danger'), disabled: bool, busy: bool, size: one('compact', 'default')})
const checkPressableProps = object({label: text(512, 1)}, {disabled: bool, current: bool})
const checkDialogProps = object({title: text(512, 1)}, {description: text(512, 1), presentation: one('auto', 'dialog', 'sheet'), dismissible: bool, scroll: one('body', 'panel')})
const checkDialogFooterProps = object({})
const checkStandardNode = any(
  object({component: one('Stack'), props: checkStackProps}),
  object({component: one('Grid'), props: checkGridProps}),
  object({component: one('Text'), props: checkTextProps}),
  object({component: one('Button'), props: checkButtonProps}),
  object({component: one('Input'), props: checkInputProps}),
  object({component: one('Tabs'), props: checkTabsProps}),
  object({component: one('Skeleton'), props: checkSkeletonProps}),
  object({component: one('Artwork'), props: checkArtworkProps}),
  object({component: one('TrackRow'), props: checkTrackRowProps}),
  object({component: one('TrackList'), props: checkTrackListProps}),
  object({component: one('VideoPicker'), props: checkVideoPickerProps}),
  object({component: one('Menu'), props: checkMenuProps}),
  object({component: one('Status'), props: checkStatusProps}),
  object({component: one('Progress'), props: checkProgressProps}),
  object({component: one('Divider'), props: checkDividerProps}),
  object({component: one('Surface'), props: checkSurfaceProps}),
  object({component: one('Notice'), props: checkNoticeProps}),
  object({component: one('Badge'), props: checkBadgeProps}),
  object({component: one('Icon'), props: checkIconProps}),
  object({component: one('IconButton'), props: checkIconButtonProps}),
  object({component: one('Pressable'), props: checkPressableProps}),
  object({component: one('Dialog'), props: checkDialogProps}),
  object({component: one('DialogFooter'), props: checkDialogFooterProps})
)
const checkStandardChange = any(
  object({kind: one('create'), node: integer(1, 2147483647), value: checkStandardNode}),
  object({kind: one('insert'), parent: integer(0, 2147483647), node: integer(1, 2147483647), index: integer(0, 4096)}),
  object({kind: one('move'), parent: integer(0, 2147483647), node: integer(1, 2147483647), index: integer(0, 4096)}),
  object({kind: one('remove'), node: integer(1, 2147483647)}),
  object({kind: one('text'), node: integer(1, 2147483647), value: text(4096, 0)}),
  object({kind: one('update'), node: integer(1, 2147483647), value: checkStandardNode}),
  object({kind: one('listen'), node: integer(1, 2147483647), event: eventId, action: handle}),
  object({kind: one('unlisten'), node: integer(1, 2147483647), event: eventId})
)
const checkStandardBatch = object({page: handle, sequence: integer(0, 9007199254740991), revision: handle, baseRevision: handle, changes: array(checkStandardChange, 4096, 1)})
const checkStandardReply = any(object({kind: one('ack'), page: handle, sequence: integer(0, 9007199254740991), revision: handle}), object({kind: one('resync'), page: handle, sequence: integer(0, 9007199254740991), revision: handle}))
const checkWindowRect = object({x: integer(-100000, 100000), y: integer(-100000, 100000)}, {width: integer(240, 1600), height: integer(120, 900)})
const checkWindowLineWord = object({text: text(64, 0), startTimeMs: integer(0, 86400000), endTimeMs: integer(0, 86400000)})
const checkWindowLine = object({timeMs: integer(0, 86400000), text: text(2048, 0)}, {endTimeMs: integer(0, 86400000), translation: text(2048, 0), words: array(checkWindowLineWord, 256, 0)})
const checkWindowFrame = object(
  {lines: array(checkWindowLine, 400, 0), position: number(0, 86400)},
  {
    id: text(128, 0),
    title: text(200, 0),
    artist: text(200, 0),
    rate: number(0.25, 4),
    playing: bool,
    biasMs: number(-60000, 60000),
    theme: one('light', 'dark'),
    fontSize: integer(18, 48),
    activeColor: color,
    inactiveColor: color,
    alignment: one('edges', 'center'),
    language: one('original', 'translation', 'bilingual'),
    subtitles: bool
  }
)
const checkWindowOpenInput = object({area: one('floating-lyrics')}, {position: checkWindowRect, alwaysOnTop: bool, clickThrough: bool, transparent: bool})
const protocolChecks = {
  IconReference: checkIconReference,
  IconDeclaration: checkIconDeclaration,
  ViewDeclaration: checkViewDeclaration,
  BrowseRequest: checkBrowseRequest,
  ContentPlayback: checkContentPlayback,
  ContentEntry: checkContentEntry,
  BrowseResult: checkBrowseResult,
  ResolveRequest: checkResolveRequest,
  ResolveCandidate: checkResolveCandidate,
  ResolveResult: checkResolveResult,
  PlayListRequest: checkPlayListRequest,
  QueuePosition: checkQueuePosition,
  QueueEntry: checkQueueEntry,
  QueueEntries: checkQueueEntries,
  QueueEntryEdit: checkQueueEntryEdit,
  StackProps: checkStackProps,
  GridProps: checkGridProps,
  TextProps: checkTextProps,
  ButtonProps: checkButtonProps,
  InputProps: checkInputProps,
  TabsProps: checkTabsProps,
  SkeletonProps: checkSkeletonProps,
  ArtworkProps: checkArtworkProps,
  TrackRowProps: checkTrackRowProps,
  TrackListProps: checkTrackListProps,
  VideoPickerProps: checkVideoPickerProps,
  MenuProps: checkMenuProps,
  StatusProps: checkStatusProps,
  ProgressProps: checkProgressProps,
  DividerProps: checkDividerProps,
  SurfaceProps: checkSurfaceProps,
  NoticeProps: checkNoticeProps,
  BadgeProps: checkBadgeProps,
  IconProps: checkIconProps,
  IconButtonProps: checkIconButtonProps,
  PressableProps: checkPressableProps,
  DialogProps: checkDialogProps,
  DialogFooterProps: checkDialogFooterProps,
  StandardNode: checkStandardNode,
  StandardChange: checkStandardChange,
  StandardBatch: checkStandardBatch,
  StandardReply: checkStandardReply,
  WindowRect: checkWindowRect,
  WindowLineWord: checkWindowLineWord,
  WindowLine: checkWindowLine,
  WindowFrame: checkWindowFrame,
  WindowOpenInput: checkWindowOpenInput
}
export const PROTOCOL_MIN_APP = '0.6.0'
export const VISUAL_MIN_APP = '0.6.0'
export const VISUAL_LAYOUT_DERIVATION_MIN_APP = '0.6.3'
export const VISUAL_OPTIONS_MIN_APP = '0.6.4'
export const PROTOCOL_VERSIONS = Object.freeze({'bilimusic.content.browse': 1, 'bilimusic.content.resolve': 1, 'standard-ui': 2, 'standard-navigation': 1, 'player.queue-entries': 1})
export const PROTOCOL_LIMITS = Object.freeze({'pageEntries': 200, 'batchBytes': 65536, 'unacknowledged': 4, 'nodes': 4096, 'depth': 32, 'icons': 64, 'navigationDepth': 8, 'navigationBytes': 131072})
export const STANDARD_UI_FEATURES = Object.freeze(['standard-ui.layout', 'standard-ui.display', 'standard-ui.icons', 'standard-ui.input', 'standard-ui.overlay', 'standard-ui.controls', 'standard-ui.menu'])
export const ICON_THEME_SLOTS = Object.freeze([
  'activity',
  'album',
  'arrow-down',
  'arrow-down-to-line',
  'arrow-down-up',
  'arrow-left',
  'arrow-right',
  'arrow-up',
  'arrow-up-circle',
  'arrow-up-down',
  'arrow-up-from-line',
  'arrow-up-right',
  'audio-lines',
  'bookmark',
  'bookmark-plus',
  'calendar-days',
  'captions',
  'chart-no-axes-column',
  'chart-no-axes-column-increasing',
  'check',
  'chevron-down',
  'chevron-left',
  'chevron-right',
  'chevron-up',
  'circle-alert',
  'circle-check',
  'clipboard-paste',
  'clock',
  'cloud',
  'columns2',
  'copy',
  'disc',
  'download',
  'expand',
  'external-link',
  'eye',
  'eye-off',
  'file-audio',
  'file-text',
  'filter',
  'flame',
  'folder',
  'folder-heart',
  'folder-input',
  'folder-open',
  'folder-pattern-1',
  'folder-pattern-2',
  'folder-pattern-3',
  'folder-pattern-4',
  'folder-pattern-5',
  'folder-pattern-6',
  'folder-pattern-7',
  'folder-pattern-8',
  'folder-output',
  'folder-plus',
  'folder-sync',
  'gauge',
  'globe',
  'grip-horizontal',
  'grip-vertical',
  'hard-drive',
  'headphones',
  'heart',
  'history',
  'home',
  'image',
  'image-plus',
  'info',
  'keyboard',
  'languages',
  'layers',
  'library',
  'link2',
  'list-checks',
  'list-music',
  'list-ordered',
  'list-plus',
  'list-tree',
  'list-video',
  'loader',
  'locate-fixed',
  'lock',
  'log-in',
  'log-out',
  'maximize',
  'menu',
  'message-circle',
  'message-square-plus',
  'message-square-text',
  'minimize',
  'minus',
  'monitor',
  'monitor-play',
  'moon',
  'more-horizontal',
  'more-vertical',
  'move',
  'music',
  'palette',
  'panel-bottom-close',
  'pause',
  'pencil',
  'picture-in-picture',
  'play',
  'plus',
  'power',
  'puzzle',
  'qr-code',
  'radio',
  'refresh',
  'repeat',
  'repeat-1',
  'rotate-ccw',
  'rotate-cw',
  'scan-search',
  'search',
  'search-x',
  'send',
  'settings',
  'settings2',
  'shapes',
  'share',
  'shield-check',
  'shuffle',
  'skip-back',
  'skip-forward',
  'sliders',
  'smartphone',
  'smile',
  'sparkles',
  'square',
  'square-check',
  'star',
  'sun',
  'theme-system',
  'timer',
  'trash',
  'triangle-alert',
  'tv',
  'tv-minimal-play',
  'type',
  'unlink2',
  'unlock',
  'user',
  'user-minus',
  'user-plus',
  'volume',
  'volume-x',
  'wand-sparkles',
  'waves',
  'x',
  'zap'
])
export const HOST_ICON_SLOTS = Object.freeze([
  'activity',
  'album',
  'arrow-down',
  'arrow-down-to-line',
  'arrow-down-up',
  'arrow-left',
  'arrow-right',
  'arrow-up',
  'arrow-up-circle',
  'arrow-up-down',
  'arrow-up-from-line',
  'arrow-up-right',
  'audio-lines',
  'bookmark',
  'bookmark-plus',
  'calendar-days',
  'captions',
  'chart-no-axes-column',
  'chart-no-axes-column-increasing',
  'check',
  'chevron-down',
  'chevron-left',
  'chevron-right',
  'chevron-up',
  'circle-alert',
  'circle-check',
  'clipboard-paste',
  'clock',
  'cloud',
  'columns2',
  'copy',
  'disc',
  'download',
  'expand',
  'external-link',
  'eye',
  'eye-off',
  'file-audio',
  'file-text',
  'filter',
  'flame',
  'folder',
  'folder-heart',
  'folder-input',
  'folder-open',
  'folder-output',
  'folder-plus',
  'folder-sync',
  'gauge',
  'globe',
  'grip-horizontal',
  'grip-vertical',
  'hard-drive',
  'headphones',
  'heart',
  'history',
  'home',
  'image',
  'image-plus',
  'info',
  'keyboard',
  'languages',
  'layers',
  'library',
  'link2',
  'list-checks',
  'list-music',
  'list-ordered',
  'list-plus',
  'list-tree',
  'list-video',
  'loader',
  'locate-fixed',
  'lock',
  'log-in',
  'log-out',
  'maximize',
  'menu',
  'message-circle',
  'message-square-plus',
  'message-square-text',
  'minimize',
  'minus',
  'monitor',
  'monitor-play',
  'moon',
  'more-horizontal',
  'more-vertical',
  'move',
  'music',
  'palette',
  'panel-bottom-close',
  'pause',
  'pencil',
  'picture-in-picture',
  'play',
  'plus',
  'power',
  'puzzle',
  'qr-code',
  'radio',
  'refresh',
  'repeat',
  'repeat-1',
  'rotate-ccw',
  'rotate-cw',
  'scan-search',
  'search',
  'search-x',
  'send',
  'settings',
  'settings2',
  'shapes',
  'share',
  'shield-check',
  'shuffle',
  'skip-back',
  'skip-forward',
  'sliders',
  'smartphone',
  'smile',
  'sparkles',
  'square',
  'square-check',
  'star',
  'sun',
  'timer',
  'trash',
  'triangle-alert',
  'tv',
  'tv-minimal-play',
  'type',
  'unlink2',
  'unlock',
  'user',
  'user-minus',
  'user-plus',
  'volume',
  'volume-x',
  'wand-sparkles',
  'waves',
  'x',
  'zap'
])
export const STANDARD_COMPONENTS = Object.freeze({
  'Stack': {'events': [], 'children': true},
  'Grid': {'events': [], 'children': true},
  'Text': {'events': [], 'children': false},
  'Button': {'events': ['press'], 'children': false},
  'Input': {'events': ['input', 'submit', 'clear'], 'children': false},
  'Tabs': {'events': ['change'], 'children': false},
  'Skeleton': {'events': [], 'children': false},
  'Artwork': {'events': [], 'children': false},
  'TrackRow': {'events': ['press', 'menu', 'selectVideo'], 'children': false, 'capability': 'bilimusic.content.browse'},
  'TrackList': {'events': ['range', 'press', 'menu', 'selectVideo'], 'children': false, 'capability': 'bilimusic.content.browse'},
  'VideoPicker': {'events': ['select', 'cancel'], 'children': false, 'capability': 'catalog.search'},
  'Menu': {'events': ['select'], 'children': false},
  'Status': {'events': ['retry', 'refresh'], 'children': false},
  'Progress': {'events': [], 'children': false},
  'Divider': {'events': [], 'children': false},
  'Surface': {'events': [], 'children': true},
  'Notice': {'events': [], 'children': true},
  'Badge': {'events': [], 'children': false},
  'Icon': {'events': [], 'children': false},
  'IconButton': {'events': ['press'], 'children': false},
  'Pressable': {'events': ['press', 'doublePress'], 'children': true},
  'Dialog': {'events': ['dismiss'], 'children': true},
  'DialogFooter': {'events': [], 'children': true}
})
export const VISUAL = {
  'presentation': {
    'parts': [
      'heading',
      'heading.primary',
      'heading.secondary',
      'control',
      'control.pressed',
      'track',
      'track.art',
      'track.meta',
      'track.field',
      'track.title',
      'queue',
      'queue.row',
      'queue.selected',
      'lyrics',
      'lyrics.line',
      'lyrics.current',
      'lyrics.currentText',
      'lyrics.inactive',
      'lyrics.text',
      'lyrics.translation',
      'lyrics.body',
      'lyrics.following',
      'lyrics.context',
      'decoration',
      'paths',
      'shape',
      'dial',
      'dial.body',
      'dial.input',
      'dial.heading',
      'dial.center',
      'dial.ring',
      'dial.rim',
      'transport',
      'playPause',
      'queue.icon',
      'queue.label',
      'select',
      'status',
      'progress',
      'progress.track',
      'progress.time',
      'progress.duration',
      'progress.input',
      'control.region',
      'previous',
      'next',
      'favorite',
      'art',
      'node',
      'surface',
      'background'
    ],
    'properties': [
      '--cyan',
      '--layout-accent',
      '--layout-ink',
      '--part-size',
      'align-items',
      'align-self',
      'aspect-ratio',
      'background',
      'border',
      'border-bottom',
      'border-radius',
      'bottom',
      'box-shadow',
      'color',
      'display',
      'fill',
      'filter',
      'flex',
      'flex-direction',
      'flex-wrap',
      'font-family',
      'font-size',
      'font-weight',
      'gap',
      'grid-column',
      'grid-row',
      'grid-template-columns',
      'height',
      'inset',
      'isolation',
      'justify-content',
      'left',
      'letter-spacing',
      'line-height',
      'margin',
      'margin-block',
      'margin-top',
      'mask-image',
      'max-height',
      'max-width',
      'min-height',
      'min-width',
      'object-fit',
      'opacity',
      'overflow',
      'padding',
      'padding-inline',
      'padding-right',
      'place-items',
      'pointer-events',
      'position',
      'right',
      'stroke',
      'text-align',
      'text-overflow',
      'text-shadow',
      'text-wrap',
      'top',
      'transform',
      'visibility',
      'white-space',
      'width',
      'z-index'
    ],
    'pages': ['track', 'lyrics', 'queue'],
    'events': ['select', 'menu', 'seek', 'after'],
    'functions': ['linear-gradient', 'radial-gradient', 'var', 'min', 'max', 'clamp', 'calc', 'scale'],
    'tokens': ['--layout-ink', '--layout-accent', '--layout-face', '--layout-face-alt', '--layout-accent-soft', '--text-12', '--text-14', '--text-15', '--part-size']
  },
  'schema': 1,
  'minimumApp': '0.6.0',
  'limits': {
    'manifestEntries': 50,
    'documentBytes': 65536,
    'tracks': 64,
    'keyframes': 128,
    'nodes': 256,
    'depth': 12,
    'params': 64,
    'paths': 64,
    'pathPoints': 64,
    'masks': 32,
    'gradientStops': 8,
    'states': 32,
    'transitions': 128,
    'gestures': 16,
    'bindings': 16,
    'layoutNodes': 256,
    'breakpoints': 6,
    'variants': 12,
    'presetEntries': 64
  },
  'categories': ['layouts', 'widgets', 'effects', 'presets'],
  'platforms': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
  'roles': {
    'navigation.stack': {'family': 'navigation', 'inputs': ['progress', 'intent', 'axis', 'direction', 'settle'], 'properties': ['opacity', 'scale', 'translateX', 'translateY', 'translateZ', 'clipProgress', 'radiusPx', 'blurPx']},
    'navigation.tabs': {'family': 'navigation', 'inputs': ['progress', 'intent', 'direction', 'settle'], 'properties': ['opacity', 'scale', 'translateX', 'translateY', 'clipProgress', 'color']},
    'overlay': {'family': 'overlay', 'inputs': ['progress', 'intent', 'settle'], 'properties': ['opacity', 'scale', 'translateY', 'blurPx', 'clipProgress', 'color']},
    'player.surface': {'family': 'surface', 'inputs': ['progress', 'intent', 'axis', 'settle'], 'properties': ['opacity', 'scale', 'translateY', 'translateZ', 'radiusPx', 'clipProgress', 'blurPx']},
    'artwork': {'family': 'shared', 'inputs': ['progress', 'fromRect', 'toRect', 'clip', 'radius'], 'properties': ['opacity', 'scale', 'translateX', 'translateY', 'radiusPx', 'clipProgress']},
    'avatar': {'family': 'shared', 'inputs': ['progress', 'fromRect', 'toRect', 'clip', 'radius'], 'properties': ['opacity', 'scale', 'translateX', 'translateY', 'radiusPx', 'clipProgress']},
    'title': {'family': 'shared', 'inputs': ['progress', 'fromRect', 'toRect', 'measure'], 'properties': ['opacity', 'scale', 'translateX', 'translateY', 'color']},
    'container': {'family': 'shared', 'inputs': ['progress', 'fromRect', 'toRect', 'clip', 'radius'], 'properties': ['opacity', 'scale', 'translateX', 'translateY', 'radiusPx', 'clipProgress', 'backgroundColor']},
    'text.line': {'family': 'text', 'inputs': ['line.progress', 'index', 'measure', 'visibility'], 'properties': ['opacity', 'color', 'fill', 'stroke', 'strokeWidth', 'scale', 'translateX', 'translateY', 'rotate', 'clipProgress', 'progress']},
    'text.word': {'family': 'text', 'inputs': ['word.progress', 'line.progress', 'index', 'measure'], 'properties': ['opacity', 'color', 'fill', 'stroke', 'strokeWidth', 'scale', 'translateX', 'translateY', 'rotate', 'clipProgress', 'progress']},
    'text.translation': {'family': 'text', 'inputs': ['line.progress', 'index', 'measure', 'visibility'], 'properties': ['opacity', 'color', 'fill', 'stroke', 'strokeWidth', 'scale', 'translateX', 'translateY', 'rotate', 'clipProgress', 'progress']},
    'background': {'family': 'scene', 'inputs': ['clock', 'theme', 'artwork', 'bands', 'energy', 'peak'], 'properties': ['opacity', 'scale', 'rotate', 'blurPx', 'color', 'brightness', 'saturation']},
    'scene': {'family': 'scene', 'inputs': ['clock', 'theme', 'artwork', 'bands', 'energy', 'peak'], 'properties': ['opacity', 'scale', 'translateX', 'translateY', 'rotate', 'blurPx', 'brightness', 'saturation']},
    'visualizer': {'family': 'scene', 'inputs': ['clock', 'bands', 'energy', 'peak'], 'properties': ['opacity', 'scale', 'translateY', 'rotate', 'value', 'color', 'brightness']},
    'control': {'family': 'control', 'inputs': ['pressed', 'focused', 'selected', 'visible'], 'properties': ['opacity', 'scale', 'radiusPx', 'translateY', 'color', 'backgroundColor']},
    'indicator': {'family': 'control', 'inputs': ['pressed', 'focused', 'selected', 'task.progress', 'visible'], 'properties': ['opacity', 'scale', 'translateX', 'progress', 'color', 'backgroundColor']},
    'progress': {'family': 'control', 'inputs': ['task.progress', 'value', 'visible'], 'properties': ['opacity', 'scale', 'clipProgress', 'progress', 'color', 'backgroundColor']},
    'list.item': {'family': 'list', 'inputs': ['visibility', 'selected', 'pressed', 'index'], 'properties': ['opacity', 'scale', 'translateX', 'translateY', 'clipProgress', 'radiusPx', 'backgroundColor']},
    'widget': {'family': 'widget', 'inputs': ['state', 'param', 'signal', 'press', 'focus'], 'properties': ['opacity', 'scale', 'rotate', 'translateX', 'translateY', 'radiusPx', 'color', 'backgroundColor']},
    'plugin.surface': {'family': 'plugin', 'inputs': ['state', 'param', 'signal', 'visibility'], 'properties': ['opacity', 'scale', 'translateX', 'translateY', 'radiusPx', 'color']}
  },
  'intents': ['back', 'forward', 'push', 'pop', 'tab', 'open', 'close', 'enter', 'exit', 'highlight', 'reveal', 'select', 'press', 'hover', 'focus', 'progress', 'theme', 'visibility'],
  'surfaces': ['player', 'lyrics', 'immersive', 'mini-player', 'mini-player-window', 'player-bar', 'compact-player', 'floating-lyrics', 'large-screen', 'large-screen-dock', 'queue', 'navigation', 'overlay', 'plugin-page'],
  'builtinLayouts': [
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/compact-player@1',
      'surface': 'compact-player',
      'version': 1,
      'title': '内置紧凑播放页',
      'default': true,
      'platforms': ['ios', 'android', 'harmony'],
      'capabilities': ['visual.layout'],
      'regions': [
        {'id': 'player.back', 'accept': 'control', 'optional': false},
        {'id': 'player.actions', 'accept': 'control', 'optional': true},
        {'id': 'player.cover', 'accept': 'artwork', 'optional': true},
        {'id': 'player.title', 'accept': 'title', 'optional': false},
        {'id': 'player.favorite', 'accept': 'control', 'optional': false},
        {'id': 'player.meta_actions', 'accept': 'control', 'optional': true},
        {'id': 'player.lyrics', 'accept': 'text.line', 'optional': false},
        {'id': 'player.overlay', 'accept': 'control', 'optional': true},
        {'id': 'player.mode', 'accept': 'control', 'optional': true},
        {'id': 'player.previous', 'accept': 'control', 'optional': false},
        {'id': 'player.primary', 'accept': 'control', 'optional': false, 'requiredAction': 'playPause'},
        {'id': 'player.next', 'accept': 'control', 'optional': false},
        {'id': 'player.queue', 'accept': 'control', 'optional': false},
        {'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': true},
        {'id': 'player.progress', 'accept': 'progress', 'optional': false},
        {'id': 'player.toolbar', 'accept': 'control', 'optional': true},
        {'id': 'player.volume', 'accept': 'control', 'optional': true},
        {'id': 'player.accessory', 'accept': 'widget', 'optional': true}
      ],
      'document': {
        'schema': 1,
        'surface': 'compact-player',
        'platforms': ['ios', 'android', 'harmony'],
        'capabilities': ['visual.layout'],
        'root': {
          'type': 'column',
          'id': 'player.page',
          'children': [
            {
              'type': 'column',
              'id': 'player.view',
              'children': [
                {
                  'type': 'row',
                  'id': 'player.topbar',
                  'children': [
                    {'type': 'region', 'id': 'player.back', 'accept': 'control'},
                    {'type': 'region', 'id': 'player.actions', 'accept': 'control', 'optional': true}
                  ]
                },
                {
                  'type': 'column',
                  'id': 'player.album',
                  'children': [
                    {'type': 'region', 'id': 'player.cover', 'accept': 'artwork', 'optional': true},
                    {
                      'type': 'column',
                      'id': 'player.meta',
                      'children': [
                        {'type': 'region', 'id': 'player.title', 'accept': 'title'},
                        {
                          'type': 'row',
                          'id': 'player.meta_action_row',
                          'children': [
                            {'type': 'region', 'id': 'player.favorite', 'accept': 'control'},
                            {'type': 'region', 'id': 'player.meta_actions', 'accept': 'control', 'optional': true}
                          ]
                        }
                      ]
                    }
                  ]
                },
                {'type': 'region', 'id': 'player.lyrics', 'accept': 'text.line'},
                {'type': 'region', 'id': 'player.overlay', 'accept': 'control', 'optional': true}
              ]
            },
            {
              'type': 'row',
              'id': 'player.dock',
              'children': [
                {
                  'type': 'column',
                  'id': 'player.dock_center',
                  'children': [
                    {
                      'type': 'row',
                      'id': 'player.dock_controls',
                      'children': [
                        {'type': 'region', 'id': 'player.mode', 'accept': 'control', 'optional': true},
                        {'type': 'region', 'id': 'player.previous', 'accept': 'control'},
                        {'type': 'region', 'id': 'player.primary', 'accept': 'control', 'requiredAction': 'playPause'},
                        {'type': 'region', 'id': 'player.next', 'accept': 'control'},
                        {'type': 'region', 'id': 'player.queue', 'accept': 'control'},
                        {'type': 'region', 'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': true}
                      ]
                    },
                    {'type': 'region', 'id': 'player.progress', 'accept': 'progress'}
                  ]
                },
                {'type': 'region', 'id': 'player.toolbar', 'accept': 'control', 'optional': true},
                {'type': 'region', 'id': 'player.volume', 'accept': 'control', 'optional': true},
                {'type': 'region', 'id': 'player.accessory', 'accept': 'widget', 'optional': true}
              ]
            }
          ]
        }
      }
    },
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/floating-lyrics@1',
      'surface': 'floating-lyrics',
      'version': 1,
      'title': '内置悬浮歌词页',
      'default': true,
      'platforms': ['macos', 'windows', 'linux', 'android'],
      'capabilities': ['visual.layout'],
      'regions': [{'id': 'lyrics.content', 'accept': ['text.line', 'text.word'], 'optional': false}],
      'document': {'schema': 1, 'surface': 'floating-lyrics', 'platforms': ['macos', 'windows', 'linux', 'android'], 'capabilities': ['visual.layout'], 'root': {'type': 'column', 'children': [{'type': 'region', 'id': 'lyrics.content', 'accept': ['text.line', 'text.word'], 'grow': 1}]}}
    },
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/immersive@1',
      'surface': 'immersive',
      'version': 1,
      'title': '内置沉浸播放页',
      'default': true,
      'platforms': ['macos', 'windows', 'linux', 'ios', 'android', 'harmony'],
      'capabilities': ['visual.layout'],
      'regions': [
        {'id': 'player.back', 'accept': 'control', 'optional': false},
        {'id': 'player.title', 'accept': 'title', 'optional': false},
        {'id': 'player.favorite', 'accept': 'control', 'optional': false},
        {'id': 'player.cover', 'accept': 'artwork', 'optional': true},
        {'id': 'player.lyrics', 'accept': 'text.line', 'optional': false},
        {'id': 'player.progress', 'accept': 'progress', 'optional': false},
        {'id': 'player.accessory', 'accept': 'widget', 'optional': true},
        {'id': 'player.transport', 'accept': 'control', 'optional': false},
        {'id': 'player.volume', 'accept': 'control', 'optional': true},
        {'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': false},
        {'id': 'player.queue', 'accept': 'control', 'optional': false}
      ],
      'document': {
        'schema': 1,
        'surface': 'immersive',
        'platforms': ['macos', 'windows', 'linux', 'ios', 'android', 'harmony'],
        'capabilities': ['visual.layout'],
        'root': {
          'type': 'column',
          'gap': 'medium',
          'padding': 'medium',
          'children': [
            {
              'type': 'row',
              'gap': 'small',
              'align': 'center',
              'children': [
                {'type': 'region', 'id': 'player.back', 'accept': 'control'},
                {'type': 'region', 'id': 'player.title', 'accept': 'title', 'grow': 1},
                {'type': 'region', 'id': 'player.favorite', 'accept': 'control'}
              ]
            },
            {
              'type': 'row',
              'gap': 'medium',
              'grow': 1,
              'children': [
                {'type': 'region', 'id': 'player.cover', 'accept': 'artwork', 'optional': true, 'grow': 1},
                {'type': 'region', 'id': 'player.lyrics', 'accept': 'text.line', 'grow': 1, 'minHeight': 120}
              ]
            },
            {'type': 'region', 'id': 'player.progress', 'accept': 'progress'},
            {
              'type': 'row',
              'gap': 'small',
              'align': 'center',
              'children': [
                {'type': 'region', 'id': 'player.accessory', 'accept': 'widget', 'optional': true, 'width': 104},
                {'type': 'region', 'id': 'player.transport', 'accept': 'control', 'grow': 1},
                {'type': 'region', 'id': 'player.volume', 'accept': 'control', 'optional': true},
                {'type': 'region', 'id': 'player.lyrics_toggle', 'accept': 'control'},
                {'type': 'region', 'id': 'player.queue', 'accept': 'control'}
              ]
            }
          ]
        }
      }
    },
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/large-screen@1',
      'surface': 'large-screen',
      'version': 1,
      'title': '内置大屏播放页',
      'default': true,
      'platforms': ['car'],
      'capabilities': ['visual.layout'],
      'regions': [
        {'id': 'player.back', 'accept': 'control', 'optional': false},
        {'id': 'player.heading', 'accept': 'title', 'optional': true},
        {'id': 'player.toolbar', 'accept': 'control', 'optional': true},
        {'id': 'player.queue', 'accept': 'control', 'optional': true},
        {'id': 'player.replace_video', 'accept': 'control', 'optional': true},
        {'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': false},
        {'id': 'player.cover', 'accept': 'artwork', 'optional': true},
        {'id': 'player.title', 'accept': 'title', 'optional': false},
        {'id': 'player.progress', 'accept': 'progress', 'optional': false},
        {'id': 'player.transport', 'accept': 'control', 'optional': false},
        {'id': 'player.error', 'accept': 'control', 'optional': true},
        {'id': 'player.lyrics', 'accept': 'text.line', 'optional': false},
        {'id': 'player.lyrics_progress', 'accept': 'progress', 'optional': true},
        {'id': 'player.favorite', 'accept': 'control', 'optional': false},
        {'id': 'player.mode', 'accept': 'control', 'optional': true},
        {'id': 'player.collection', 'accept': 'control', 'optional': true},
        {'id': 'player.lyrics_queue', 'accept': 'control', 'optional': true},
        {'id': 'player.lyrics_chapter', 'accept': 'control', 'optional': true},
        {'id': 'player.actions', 'accept': 'control', 'optional': true},
        {'id': 'player.volume', 'accept': 'control', 'optional': true},
        {'id': 'player.lyrics_transport', 'accept': 'control', 'optional': true},
        {'id': 'player.lyrics_tools', 'accept': 'control', 'optional': true},
        {'id': 'player.lyrics_error', 'accept': 'control', 'optional': true}
      ],
      'document': {
        'schema': 1,
        'surface': 'large-screen',
        'platforms': ['car'],
        'capabilities': ['visual.layout'],
        'root': {
          'type': 'column',
          'id': 'large.player',
          'children': [
            {
              'type': 'row',
              'id': 'large.header',
              'children': [
                {'type': 'region', 'id': 'player.back', 'accept': 'control'},
                {'type': 'region', 'id': 'player.heading', 'accept': 'title', 'optional': true, 'grow': 1},
                {
                  'type': 'row',
                  'id': 'large.header_actions',
                  'children': [
                    {'type': 'region', 'id': 'player.toolbar', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.queue', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.replace_video', 'accept': 'control', 'optional': true}
                  ]
                },
                {'type': 'region', 'id': 'player.lyrics_toggle', 'accept': 'control'}
              ]
            },
            {
              'type': 'row',
              'id': 'large.body',
              'children': [
                {
                  'type': 'column',
                  'id': 'large.info',
                  'children': [
                    {'type': 'region', 'id': 'player.cover', 'accept': 'artwork', 'optional': true},
                    {'type': 'region', 'id': 'player.title', 'accept': 'title'},
                    {'type': 'region', 'id': 'player.progress', 'accept': 'progress'},
                    {'type': 'region', 'id': 'player.transport', 'accept': 'control'},
                    {'type': 'region', 'id': 'player.error', 'accept': 'control', 'optional': true}
                  ]
                },
                {'type': 'region', 'id': 'player.lyrics', 'accept': 'text.line', 'grow': 1}
              ]
            },
            {
              'type': 'row',
              'id': 'large.footer',
              'children': [
                {'type': 'region', 'id': 'player.lyrics_progress', 'accept': 'progress', 'optional': true},
                {
                  'type': 'row',
                  'id': 'large.extras',
                  'children': [
                    {'type': 'region', 'id': 'player.favorite', 'accept': 'control'},
                    {'type': 'region', 'id': 'player.mode', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.collection', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.lyrics_queue', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.lyrics_chapter', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.actions', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.volume', 'accept': 'control', 'optional': true}
                  ]
                },
                {'type': 'region', 'id': 'player.lyrics_transport', 'accept': 'control', 'optional': true},
                {'type': 'region', 'id': 'player.lyrics_tools', 'accept': 'control', 'optional': true},
                {'type': 'region', 'id': 'player.lyrics_error', 'accept': 'control', 'optional': true}
              ]
            }
          ]
        }
      }
    },
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/large-screen-dock@1',
      'surface': 'large-screen-dock',
      'version': 1,
      'title': '内置大屏常驻播放栏',
      'default': true,
      'platforms': ['car'],
      'capabilities': ['visual.layout'],
      'regions': [
        {'id': 'player.title', 'accept': 'title', 'optional': false},
        {'id': 'player.transport', 'accept': 'control', 'optional': false},
        {'id': 'player.actions', 'accept': 'control', 'optional': true},
        {'id': 'player.queue', 'accept': 'control', 'optional': false}
      ],
      'document': {
        'schema': 1,
        'surface': 'large-screen-dock',
        'platforms': ['car'],
        'capabilities': ['visual.layout'],
        'root': {
          'type': 'row',
          'id': 'large.dock',
          'children': [
            {'type': 'region', 'id': 'player.title', 'accept': 'title'},
            {'type': 'region', 'id': 'player.transport', 'accept': 'control'},
            {
              'type': 'row',
              'id': 'large.dock_actions',
              'children': [
                {'type': 'region', 'id': 'player.actions', 'accept': 'control', 'optional': true},
                {'type': 'region', 'id': 'player.queue', 'accept': 'control'}
              ]
            }
          ]
        }
      }
    },
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/lyrics@1',
      'surface': 'lyrics',
      'version': 1,
      'title': '内置歌词页',
      'default': true,
      'platforms': ['macos', 'windows', 'linux', 'ios', 'android', 'harmony'],
      'capabilities': ['visual.layout'],
      'regions': [
        {'id': 'player.back', 'accept': 'control', 'optional': false},
        {'id': 'player.actions', 'accept': 'control', 'optional': true},
        {'id': 'player.cover', 'accept': 'artwork', 'optional': true},
        {'id': 'player.title', 'accept': 'title', 'optional': false},
        {'id': 'player.lyrics', 'accept': 'text.line', 'optional': false},
        {'id': 'player.overlay', 'accept': 'control', 'optional': true},
        {'id': 'player.collapse', 'accept': 'control', 'optional': true},
        {'id': 'player.favorite', 'accept': 'control', 'optional': false},
        {'id': 'player.mode', 'accept': 'control', 'optional': true},
        {'id': 'player.transport', 'accept': 'control', 'optional': false},
        {'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': true},
        {'id': 'player.queue', 'accept': 'control', 'optional': false},
        {'id': 'player.progress', 'accept': 'progress', 'optional': false},
        {'id': 'player.accessory', 'accept': 'widget', 'optional': true},
        {'id': 'player.toolbar', 'accept': 'control', 'optional': true},
        {'id': 'player.volume', 'accept': 'control', 'optional': true},
        {'id': 'player.commands', 'accept': 'control', 'optional': true}
      ],
      'document': {
        'schema': 1,
        'surface': 'lyrics',
        'platforms': ['macos', 'windows', 'linux', 'ios', 'android', 'harmony'],
        'capabilities': ['visual.layout'],
        'root': {
          'type': 'column',
          'id': 'player.page',
          'children': [
            {
              'type': 'column',
              'id': 'player.view',
              'children': [
                {
                  'type': 'row',
                  'id': 'player.topbar',
                  'children': [
                    {'type': 'region', 'id': 'player.back', 'accept': 'control'},
                    {'type': 'region', 'id': 'player.actions', 'accept': 'control', 'optional': true}
                  ]
                },
                {
                  'type': 'column',
                  'id': 'player.album',
                  'children': [
                    {'type': 'region', 'id': 'player.cover', 'accept': 'artwork', 'optional': true},
                    {'type': 'column', 'id': 'player.meta', 'children': [{'type': 'region', 'id': 'player.title', 'accept': 'title'}]}
                  ]
                },
                {'type': 'region', 'id': 'player.lyrics', 'accept': 'text.line'},
                {'type': 'region', 'id': 'player.overlay', 'accept': 'control', 'optional': true}
              ]
            },
            {
              'type': 'row',
              'id': 'player.dock',
              'children': [
                {
                  'type': 'row',
                  'id': 'player.dock_track_group',
                  'children': [
                    {'type': 'region', 'id': 'player.collapse', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.favorite', 'accept': 'control'}
                  ]
                },
                {
                  'type': 'column',
                  'id': 'player.dock_center',
                  'children': [
                    {
                      'type': 'row',
                      'id': 'player.dock_controls',
                      'children': [
                        {'type': 'region', 'id': 'player.mode', 'accept': 'control', 'optional': true},
                        {'type': 'region', 'id': 'player.transport', 'accept': 'control'},
                        {'type': 'region', 'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': true},
                        {'type': 'region', 'id': 'player.queue', 'accept': 'control'}
                      ]
                    },
                    {'type': 'region', 'id': 'player.progress', 'accept': 'progress'}
                  ]
                },
                {
                  'type': 'row',
                  'id': 'player.dock_tools',
                  'children': [
                    {'type': 'region', 'id': 'player.accessory', 'accept': 'widget', 'optional': true},
                    {'type': 'region', 'id': 'player.toolbar', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.volume', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.commands', 'accept': 'control', 'optional': true}
                  ]
                }
              ]
            }
          ]
        }
      }
    },
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/mini-player@1',
      'surface': 'mini-player',
      'version': 1,
      'title': '内置迷你播放器附件',
      'default': true,
      'platforms': ['macos', 'windows', 'linux'],
      'capabilities': ['visual.layout'],
      'regions': [
        {'id': 'player.accessory', 'accept': 'widget', 'optional': true},
        {'id': 'player.volume', 'accept': 'control', 'optional': false, 'requiredAction': 'volume'}
      ],
      'document': {
        'schema': 1,
        'surface': 'mini-player',
        'platforms': ['macos', 'windows', 'linux'],
        'capabilities': ['visual.layout'],
        'root': {
          'type': 'column',
          'gap': 'small',
          'padding': 'small',
          'children': [
            {
              'type': 'row',
              'gap': 'small',
              'align': 'center',
              'children': [
                {'type': 'region', 'id': 'player.accessory', 'accept': 'widget', 'optional': true, 'width': 96},
                {'type': 'region', 'id': 'player.volume', 'accept': 'control', 'requiredAction': 'volume', 'grow': 1}
              ]
            }
          ]
        }
      }
    },
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/mini-player-window@1',
      'surface': 'mini-player-window',
      'version': 1,
      'title': '内置迷你播放窗口',
      'default': true,
      'platforms': ['macos', 'windows', 'linux'],
      'capabilities': ['visual.layout'],
      'regions': [
        {'id': 'player.collapse', 'accept': 'control', 'optional': false},
        {'id': 'player.back', 'accept': 'control', 'optional': false},
        {'id': 'player.cover', 'accept': 'artwork', 'optional': true},
        {'id': 'player.title', 'accept': 'title', 'optional': false},
        {'id': 'player.favorite', 'accept': 'control', 'optional': false},
        {'id': 'player.transport', 'accept': 'control', 'optional': false},
        {'id': 'player.queue', 'accept': 'control', 'optional': false},
        {'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': false},
        {'id': 'player.volume', 'accept': 'control', 'optional': true},
        {'id': 'player.progress', 'accept': 'progress', 'optional': false}
      ],
      'document': {
        'schema': 1,
        'surface': 'mini-player-window',
        'platforms': ['macos', 'windows', 'linux'],
        'capabilities': ['visual.layout'],
        'root': {
          'type': 'column',
          'id': 'player.mini',
          'children': [
            {
              'type': 'row',
              'id': 'player.window_actions',
              'children': [
                {'type': 'region', 'id': 'player.collapse', 'accept': 'control'},
                {'type': 'region', 'id': 'player.back', 'accept': 'control'}
              ]
            },
            {'type': 'region', 'id': 'player.cover', 'accept': 'artwork', 'optional': true},
            {'type': 'region', 'id': 'player.title', 'accept': 'title'},
            {
              'type': 'row',
              'id': 'player.window_controls',
              'children': [
                {'type': 'region', 'id': 'player.favorite', 'accept': 'control'},
                {'type': 'region', 'id': 'player.transport', 'accept': 'control'},
                {'type': 'region', 'id': 'player.queue', 'accept': 'control'},
                {'type': 'region', 'id': 'player.lyrics_toggle', 'accept': 'control'},
                {'type': 'region', 'id': 'player.volume', 'accept': 'control', 'optional': true}
              ]
            },
            {'type': 'region', 'id': 'player.progress', 'accept': 'progress'}
          ]
        }
      }
    },
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/player@1',
      'surface': 'player',
      'version': 1,
      'title': '内置播放页',
      'default': true,
      'platforms': ['macos', 'windows', 'linux', 'ios', 'android', 'harmony'],
      'capabilities': ['visual.layout'],
      'regions': [
        {'id': 'player.back', 'accept': 'control', 'optional': false},
        {'id': 'player.actions', 'accept': 'control', 'optional': true},
        {'id': 'player.cover', 'accept': 'artwork', 'optional': true},
        {'id': 'player.title', 'accept': 'title', 'optional': false},
        {'id': 'player.lyrics', 'accept': 'text.line', 'optional': false},
        {'id': 'player.overlay', 'accept': 'control', 'optional': true},
        {'id': 'player.collapse', 'accept': 'control', 'optional': true},
        {'id': 'player.favorite', 'accept': 'control', 'optional': false},
        {'id': 'player.mode', 'accept': 'control', 'optional': true},
        {'id': 'player.transport', 'accept': 'control', 'optional': false},
        {'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': true},
        {'id': 'player.queue', 'accept': 'control', 'optional': false},
        {'id': 'player.progress', 'accept': 'progress', 'optional': false},
        {'id': 'player.accessory', 'accept': 'widget', 'optional': true},
        {'id': 'player.toolbar', 'accept': 'control', 'optional': true},
        {'id': 'player.volume', 'accept': 'control', 'optional': true},
        {'id': 'player.commands', 'accept': 'control', 'optional': true}
      ],
      'document': {
        'schema': 1,
        'surface': 'player',
        'platforms': ['macos', 'windows', 'linux', 'ios', 'android', 'harmony'],
        'capabilities': ['visual.layout'],
        'root': {
          'type': 'column',
          'id': 'player.page',
          'children': [
            {
              'type': 'column',
              'id': 'player.view',
              'children': [
                {
                  'type': 'row',
                  'id': 'player.topbar',
                  'children': [
                    {'type': 'region', 'id': 'player.back', 'accept': 'control'},
                    {'type': 'region', 'id': 'player.actions', 'accept': 'control', 'optional': true}
                  ]
                },
                {
                  'type': 'column',
                  'id': 'player.album',
                  'children': [
                    {'type': 'region', 'id': 'player.cover', 'accept': 'artwork', 'optional': true},
                    {'type': 'column', 'id': 'player.meta', 'children': [{'type': 'region', 'id': 'player.title', 'accept': 'title'}]}
                  ]
                },
                {'type': 'region', 'id': 'player.lyrics', 'accept': 'text.line'},
                {'type': 'region', 'id': 'player.overlay', 'accept': 'control', 'optional': true}
              ]
            },
            {
              'type': 'row',
              'id': 'player.dock',
              'children': [
                {
                  'type': 'row',
                  'id': 'player.dock_track_group',
                  'children': [
                    {'type': 'region', 'id': 'player.collapse', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.favorite', 'accept': 'control'}
                  ]
                },
                {
                  'type': 'column',
                  'id': 'player.dock_center',
                  'children': [
                    {
                      'type': 'row',
                      'id': 'player.dock_controls',
                      'children': [
                        {'type': 'region', 'id': 'player.mode', 'accept': 'control', 'optional': true},
                        {'type': 'region', 'id': 'player.transport', 'accept': 'control'},
                        {'type': 'region', 'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': true},
                        {'type': 'region', 'id': 'player.queue', 'accept': 'control'}
                      ]
                    },
                    {'type': 'region', 'id': 'player.progress', 'accept': 'progress'}
                  ]
                },
                {
                  'type': 'row',
                  'id': 'player.dock_tools',
                  'children': [
                    {'type': 'region', 'id': 'player.accessory', 'accept': 'widget', 'optional': true},
                    {'type': 'region', 'id': 'player.toolbar', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.volume', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.commands', 'accept': 'control', 'optional': true}
                  ]
                }
              ]
            }
          ]
        }
      }
    },
    {
      'kind': 'builtin',
      'schema': 1,
      'reference': 'builtin/player-bar@1',
      'surface': 'player-bar',
      'version': 1,
      'title': '内置常驻播放栏',
      'default': true,
      'platforms': ['macos', 'windows', 'linux', 'ios', 'android', 'harmony'],
      'capabilities': ['visual.layout'],
      'regions': [
        {'id': 'player.title', 'accept': 'title', 'optional': false},
        {'id': 'player.favorite', 'accept': 'control', 'optional': false},
        {'id': 'player.collapse', 'accept': 'control', 'optional': true},
        {'id': 'player.mode', 'accept': 'control', 'optional': true},
        {'id': 'player.transport', 'accept': 'control', 'optional': false},
        {'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': true},
        {'id': 'player.queue', 'accept': 'control', 'optional': false},
        {'id': 'player.progress', 'accept': 'progress', 'optional': false},
        {'id': 'player.toolbar', 'accept': 'control', 'optional': true},
        {'id': 'player.volume', 'accept': 'control', 'optional': true},
        {'id': 'player.commands', 'accept': 'control', 'optional': true}
      ],
      'document': {
        'schema': 1,
        'surface': 'player-bar',
        'platforms': ['macos', 'windows', 'linux', 'ios', 'android', 'harmony'],
        'capabilities': ['visual.layout'],
        'root': {
          'type': 'column',
          'id': 'player.bar',
          'children': [
            {
              'type': 'row',
              'id': 'player.bar_track_group',
              'children': [
                {'type': 'region', 'id': 'player.title', 'accept': 'title'},
                {'type': 'region', 'id': 'player.favorite', 'accept': 'control'}
              ]
            },
            {'type': 'row', 'id': 'player.bar_track_group_lyrics', 'children': [{'type': 'region', 'id': 'player.collapse', 'accept': 'control', 'optional': true}]},
            {
              'type': 'column',
              'id': 'player.bar_center',
              'children': [
                {
                  'type': 'row',
                  'id': 'player.bar_controls',
                  'children': [
                    {'type': 'region', 'id': 'player.mode', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.transport', 'accept': 'control'},
                    {'type': 'region', 'id': 'player.lyrics_toggle', 'accept': 'control', 'optional': true},
                    {'type': 'region', 'id': 'player.queue', 'accept': 'control'}
                  ]
                },
                {'type': 'region', 'id': 'player.progress', 'accept': 'progress'}
              ]
            },
            {
              'type': 'row',
              'id': 'player.bar_tools',
              'children': [
                {'type': 'region', 'id': 'player.toolbar', 'accept': 'control', 'optional': true},
                {'type': 'region', 'id': 'player.volume', 'accept': 'control', 'optional': true},
                {'type': 'region', 'id': 'player.commands', 'accept': 'control', 'optional': true}
              ]
            }
          ]
        }
      }
    }
  ],
  'layoutDerivation': {
    'schema': 1,
    'minimumApp': '0.6.3',
    'maxVersion': 10000,
    'strictSurfacePlatforms': ['mini-player-window', 'player-bar'],
    'documentKeys': ['schema', 'surface', 'base', 'adjustments', 'platforms', 'capabilities'],
    'baseKeys': ['kind', 'surface', 'version', 'reference'],
    'adjustments': {'replace': {'required': ['op', 'region', 'node'], 'optional': []}, 'hide': {'required': ['op', 'region'], 'optional': []}, 'remove': {'required': ['op', 'region'], 'optional': []}, 'move': {'required': ['op', 'region'], 'optional': ['before', 'after']}}
  },
  'inputs': [
    {'id': 'navigation.progress', 'unit': 'ratio', 'capability': 'navigation.progress'},
    {'id': 'navigation.tabs', 'unit': 'ratio', 'capability': 'navigation.tabs'},
    {'id': 'overlay.progress', 'unit': 'ratio', 'capability': 'overlay.progress'},
    {'id': 'artwork.snapshot', 'unit': 'ratio', 'capability': 'artwork.snapshot'},
    {'id': 'text.measure', 'unit': 'ratio', 'capability': 'text.measure'},
    {'id': 'player.surface', 'unit': 'ratio', 'capability': 'player.progress'},
    {'id': 'player.progress', 'unit': 'ratio', 'capability': 'player.progress'},
    {'id': 'player.clock', 'unit': 'ms', 'capability': 'player.progress'},
    {'id': 'lyrics.clock', 'unit': 'ms', 'capability': 'lyrics.clock'},
    {'id': 'lyrics.line', 'unit': 'ratio', 'capability': 'text.measure'},
    {'id': 'lyrics.word', 'unit': 'ratio', 'capability': 'lyrics.word'},
    {'id': 'lyrics.translation', 'unit': 'ratio', 'capability': 'lyrics.translation'},
    {'id': 'task.progress', 'unit': 'ratio', 'capability': 'visual.keyframes'},
    {'id': 'list.visibility', 'unit': 'ratio', 'capability': 'visual.keyframes'},
    {'id': 'control.press', 'unit': 'ratio', 'capability': 'input.pointer'},
    {'id': 'control.value', 'unit': 'ratio', 'capability': 'input.pointer'},
    {'id': 'theme.mode', 'unit': 'ratio', 'capability': 'theme.materials'},
    {'id': 'gesture.angle', 'unit': 'deg', 'capability': 'input.gesture'},
    {'id': 'gesture.distance', 'unit': 'px', 'capability': 'input.gesture'},
    {'id': 'gesture.value', 'unit': 'ratio', 'capability': 'input.gesture'},
    {'id': 'host.clock', 'unit': 'ms', 'capability': 'visual.keyframes'},
    {'id': 'audio.bands', 'unit': 'ratio', 'capability': 'audio.bands'},
    {'id': 'audio.energy', 'unit': 'ratio', 'capability': 'audio.energy'},
    {'id': 'audio.peak', 'unit': 'ratio', 'capability': 'audio.peak'}
  ],
  'drivers': [
    'navigation.progress',
    'navigation.tabs',
    'overlay.progress',
    'artwork.snapshot',
    'text.measure',
    'player.surface',
    'player.progress',
    'player.clock',
    'lyrics.clock',
    'lyrics.line',
    'lyrics.word',
    'lyrics.translation',
    'task.progress',
    'list.visibility',
    'control.press',
    'control.value',
    'theme.mode',
    'gesture.angle',
    'gesture.distance',
    'gesture.value',
    'host.clock',
    'audio.bands',
    'audio.energy',
    'audio.peak'
  ],
  'properties': {
    'opacity': {'kind': 'number', 'unit': 'ratio', 'min': 0, 'max': 1},
    'scale': {'kind': 'number', 'unit': 'ratio', 'min': 0, 'max': 10},
    'radiusPx': {'kind': 'number', 'unit': 'px', 'min': 0, 'max': 4096},
    'blurPx': {'kind': 'number', 'unit': 'px', 'min': 0, 'max': 256},
    'translateX': {'kind': 'number', 'unit': 'px', 'min': -10000, 'max': 10000},
    'translateY': {'kind': 'number', 'unit': 'px', 'min': -10000, 'max': 10000},
    'translateZ': {'kind': 'number', 'unit': 'px', 'min': -10000, 'max': 10000},
    'rotate': {'kind': 'number', 'unit': 'deg', 'min': -3600, 'max': 3600},
    'rotateX': {'kind': 'number', 'unit': 'deg', 'min': -3600, 'max': 3600},
    'rotateY': {'kind': 'number', 'unit': 'deg', 'min': -3600, 'max': 3600},
    'strokeWidth': {'kind': 'number', 'unit': 'px', 'min': 0, 'max': 256},
    'clipProgress': {'kind': 'number', 'unit': 'ratio', 'min': 0, 'max': 1},
    'progress': {'kind': 'number', 'unit': 'ratio', 'min': 0, 'max': 1},
    'offsetDistance': {'kind': 'number', 'unit': 'ratio', 'min': 0, 'max': 1},
    'brightness': {'kind': 'number', 'unit': 'ratio', 'min': 0, 'max': 4},
    'saturation': {'kind': 'number', 'unit': 'ratio', 'min': 0, 'max': 4},
    'value': {'kind': 'number', 'unit': 'ratio', 'min': -1000000, 'max': 1000000},
    'color': {'kind': 'color', 'unit': 'color'},
    'fill': {'kind': 'color', 'unit': 'color'},
    'stroke': {'kind': 'color', 'unit': 'color'},
    'backgroundColor': {'kind': 'color', 'unit': 'color'},
    'borderColor': {'kind': 'color', 'unit': 'color'}
  },
  'easings': ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end', 'cubic-out', 'cubic-in-out', 'back-out', 'bounce-out', 'elastic-out'],
  'nodeOps': ['const', 'param', 'input', 'add', 'sub', 'mul', 'div', 'min', 'max', 'sin', 'cos', 'abs', 'floor', 'round', 'clamp', 'range', 'lerp', 'mixColor', 'seededRandom'],
  'capabilities': {
    'navigation.progress': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'navigation.tabs': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'overlay.progress': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'player.progress': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'artwork.snapshot': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'text.measure': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'lyrics.clock': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'lyrics.word': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'lyrics.translation': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'theme.materials': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'visual.keyframes': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'visual.paths': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'visual.masks': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'visual.states': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'visual.gestures': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'visual.layout': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'visual.widgets': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'visual.presets': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'input.pointer': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'input.gesture': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'input.keyboard': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'input.wheel': ['macos', 'windows', 'linux', 'ios', 'android', 'harmony'],
    'audio.bands': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'audio.energy': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'audio.peak': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'render.waapi': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'render.canvas2d': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony'],
    'render.webgl2': ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony']
  },
  'unsupportedCapabilities': ['render.worker', 'platform.snapshot', 'platform.native-window', 'window.floating', 'render.shader'],
  'drawing': {'backends': ['auto', 'canvas2d', 'pixi', 'three'], 'layerKinds': ['rect', 'ellipse', 'path', 'bars', 'particles'], 'limits': {'layers': 32, 'instances': 256, 'bars': 64}},
  'actions': {
    'display.next': {'permission': null, 'param': null, 'capability': null},
    'display.previous': {'permission': null, 'param': null, 'capability': null},
    'display.toggle': {'permission': null, 'param': null, 'capability': null},
    'display.set': {'permission': null, 'param': {'type': 'enum', 'values': ['lyrics', 'cover', 'stage']}, 'capability': null},
    'player.toggle': {'permission': 'player.control', 'param': null, 'capability': null},
    'player.playPause': {'permission': 'player.control', 'param': null, 'capability': null},
    'player.play': {'permission': 'player.control', 'param': null, 'capability': null},
    'player.pause': {'permission': 'player.control', 'param': null, 'capability': null},
    'player.next': {'permission': 'player.control', 'param': null, 'capability': null},
    'player.previous': {'permission': 'player.control', 'param': null, 'capability': null},
    'player.seek': {'permission': 'player.control', 'param': {'type': 'number', 'min': 0, 'max': 1, 'unit': 'ratio', 'step': 0.001}, 'capability': null},
    'player.setVolume': {'permission': 'player.control', 'param': {'type': 'number', 'min': 0, 'max': 1, 'unit': 'ratio', 'step': 0.01}, 'capability': null},
    'player.setSpeed': {'permission': 'player.control', 'param': {'type': 'number', 'min': 0.25, 'max': 4, 'unit': 'ratio', 'step': 0.05}, 'capability': null},
    'player.setMode': {'permission': 'player.control', 'param': {'type': 'enum', 'values': ['ordered', 'repeat', 'single', 'shuffle']}, 'capability': null},
    'player.favorite': {'permission': 'library.write', 'param': {'type': 'boolean'}, 'capability': null},
    'player.toggleFavorite': {'permission': 'library.write', 'param': {'type': 'boolean'}, 'capability': null},
    'host.back': {'permission': null, 'param': null, 'capability': null},
    'host.close': {'permission': null, 'param': null, 'capability': null},
    'host.expand': {'permission': null, 'param': null, 'capability': null},
    'host.collapse': {'permission': null, 'param': null, 'capability': null},
    'host.openQueue': {'permission': null, 'param': null, 'capability': null},
    'window.toggleFloating': {'permission': null, 'param': {'type': 'boolean'}, 'capability': 'window.floating'}
  },
  'hostControls': ['playPause', 'play', 'pause', 'previous', 'next', 'seek', 'volume', 'queue', 'favorite', 'lyrics', 'mode', 'speed', 'back', 'close', 'expand', 'collapse', 'cover', 'title', 'duration'],
  'hostRefCategories': ['controls'],
  'gestureKinds': ['rotation', 'drag', 'tap', 'press', 'wheel', 'key'],
  'gestureAxes': ['x', 'y', 'angle', 'radial'],
  'gestureEvents': ['start', 'update', 'end', 'cancel', 'tap', 'press'],
  'gestureInputs': ['value', 'delta', 'progress', 'angle', 'distance', 'velocity', 'step'],
  'stateEvents': ['pointer.down', 'pointer.move', 'pointer.up', 'pointer.cancel', 'key.down', 'key.up', 'focus', 'blur', 'gesture.start', 'gesture.update', 'gesture.end', 'gesture.cancel', 'gesture.tap', 'timeout', 'enter', 'leave', 'disabled', 'enabled', 'release'],
  'layoutNodeTypes': ['row', 'column', 'stack', 'grid', 'absolute', 'region', 'component', 'widget', 'space', 'canvas'],
  'pathKinds': ['line', 'polyline', 'arc', 'circle', 'ellipse', 'rect', 'cubic', 'quadratic'],
  'maskKinds': ['rect', 'ellipse', 'linear-gradient', 'radial-gradient', 'path'],
  'paramTypes': ['number', 'color', 'boolean', 'enum', 'string'],
  'paramUnits': ['ratio', 'px', 'deg', 'ms', 'none'],
  'options': {
    'schema': 1,
    'minimumApp': '0.6.4',
    'stepTolerance': 1e-9,
    'limits': {'options': 64, 'bindings': 16, 'pathLength': 384, 'pathSegments': 12, 'labelLength': 160, 'groupLength': 64, 'valueLabels': 32},
    'targetTypes': ['component', 'effect', 'style', 'region'],
    'tiers': ['basic', 'advanced'],
    'styleKinds': {
      '--cyan': 'color',
      '--layout-accent': 'color',
      '--layout-ink': 'color',
      '--part-size': 'number',
      'align-items': 'enum',
      'align-self': 'enum',
      'aspect-ratio': 'number',
      'background': 'color',
      'border': 'color',
      'border-bottom': 'color',
      'border-radius': 'number',
      'bottom': 'number',
      'box-shadow': 'color',
      'color': 'color',
      'display': 'enum',
      'fill': 'color',
      'filter': 'enum',
      'flex': 'number',
      'flex-direction': 'enum',
      'flex-wrap': 'enum',
      'font-family': 'enum',
      'font-size': 'number',
      'font-weight': 'number',
      'gap': 'number',
      'grid-column': 'enum',
      'grid-row': 'enum',
      'grid-template-columns': 'enum',
      'height': 'number',
      'inset': 'number',
      'isolation': 'enum',
      'justify-content': 'enum',
      'left': 'number',
      'letter-spacing': 'number',
      'line-height': 'number',
      'margin': 'number',
      'margin-block': 'number',
      'margin-top': 'number',
      'mask-image': 'enum',
      'max-height': 'number',
      'max-width': 'number',
      'min-height': 'number',
      'min-width': 'number',
      'object-fit': 'enum',
      'opacity': 'number',
      'overflow': 'enum',
      'padding': 'number',
      'padding-inline': 'number',
      'padding-right': 'number',
      'place-items': 'enum',
      'pointer-events': 'enum',
      'position': 'enum',
      'right': 'number',
      'stroke': 'color',
      'text-align': 'enum',
      'text-overflow': 'enum',
      'text-shadow': 'color',
      'text-wrap': 'enum',
      'top': 'number',
      'transform': 'enum',
      'visibility': 'enum',
      'white-space': 'enum',
      'width': 'number',
      'z-index': 'number'
    },
    'styleNumberRules': {
      '--part-size': {'min': 0, 'units': ['px']},
      'aspect-ratio': {'min': 0, 'units': ['none', 'ratio']},
      'border-radius': {'min': 0, 'units': ['px']},
      'bottom': {'units': ['px']},
      'flex': {'min': 0, 'units': ['none', 'ratio']},
      'font-size': {'min': 0, 'units': ['px']},
      'font-weight': {'max': 1000, 'min': 1, 'units': ['none']},
      'gap': {'min': 0, 'units': ['px']},
      'height': {'min': 0, 'units': ['px']},
      'inset': {'units': ['px']},
      'left': {'units': ['px']},
      'letter-spacing': {'units': ['px']},
      'line-height': {'min': 0, 'units': ['none', 'ratio', 'px']},
      'margin': {'units': ['px']},
      'margin-block': {'units': ['px']},
      'margin-top': {'units': ['px']},
      'max-height': {'min': 0, 'units': ['px']},
      'max-width': {'min': 0, 'units': ['px']},
      'min-height': {'min': 0, 'units': ['px']},
      'min-width': {'min': 0, 'units': ['px']},
      'opacity': {'max': 1, 'min': 0, 'units': ['none', 'ratio']},
      'padding': {'min': 0, 'units': ['px']},
      'padding-inline': {'min': 0, 'units': ['px']},
      'padding-right': {'min': 0, 'units': ['px']},
      'right': {'units': ['px']},
      'top': {'units': ['px']},
      'width': {'min': 0, 'units': ['px']},
      'z-index': {'integer': true, 'units': ['none']}
    },
    'styleEnumRules': {
      'align-items': {
        'kind': 'values',
        'values': [
          'normal',
          'stretch',
          'center',
          'start',
          'end',
          'flex-start',
          'flex-end',
          'baseline',
          'self-start',
          'self-end',
          'safe center',
          'unsafe center',
          'safe start',
          'unsafe start',
          'safe end',
          'unsafe end',
          'safe flex-start',
          'unsafe flex-start',
          'safe flex-end',
          'unsafe flex-end',
          'safe self-start',
          'unsafe self-start',
          'safe self-end',
          'unsafe self-end'
        ]
      },
      'align-self': {
        'kind': 'values',
        'values': [
          'auto',
          'normal',
          'stretch',
          'center',
          'start',
          'end',
          'flex-start',
          'flex-end',
          'baseline',
          'self-start',
          'self-end',
          'safe center',
          'unsafe center',
          'safe start',
          'unsafe start',
          'safe end',
          'unsafe end',
          'safe flex-start',
          'unsafe flex-start',
          'safe flex-end',
          'unsafe flex-end',
          'safe self-start',
          'unsafe self-start',
          'safe self-end',
          'unsafe self-end'
        ]
      },
      'display': {
        'kind': 'values',
        'values': ['none', 'block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'contents', 'flow-root', 'list-item', 'table', 'inline-table', 'table-row', 'table-cell', 'table-column', 'table-row-group', 'table-header-group', 'table-footer-group', 'table-caption']
      },
      'filter': {'kind': 'values', 'values': ['none']},
      'flex-direction': {'kind': 'values', 'values': ['row', 'row-reverse', 'column', 'column-reverse']},
      'flex-wrap': {'kind': 'values', 'values': ['nowrap', 'wrap', 'wrap-reverse']},
      'font-family': {'kind': 'values', 'values': ['system-ui', 'sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded']},
      'grid-column': {'kind': 'values', 'values': ['auto']},
      'grid-row': {'kind': 'values', 'values': ['auto']},
      'grid-template-columns': {'kind': 'values', 'values': ['none']},
      'isolation': {'kind': 'values', 'values': ['auto', 'isolate']},
      'justify-content': {
        'kind': 'values',
        'values': [
          'normal',
          'flex-start',
          'flex-end',
          'center',
          'space-between',
          'space-around',
          'space-evenly',
          'start',
          'end',
          'stretch',
          'left',
          'right',
          'safe center',
          'unsafe center',
          'safe start',
          'unsafe start',
          'safe end',
          'unsafe end',
          'safe flex-start',
          'unsafe flex-start',
          'safe flex-end',
          'unsafe flex-end'
        ]
      },
      'mask-image': {'kind': 'values', 'values': ['none']},
      'object-fit': {'kind': 'values', 'values': ['contain', 'cover', 'fill', 'none', 'scale-down']},
      'overflow': {'kind': 'values', 'values': ['visible', 'hidden', 'clip', 'scroll', 'auto']},
      'place-items': {
        'kind': 'values',
        'values': [
          'normal',
          'stretch',
          'center',
          'start',
          'end',
          'flex-start',
          'flex-end',
          'baseline',
          'self-start',
          'self-end',
          'safe center',
          'unsafe center',
          'safe start',
          'unsafe start',
          'safe end',
          'unsafe end',
          'safe flex-start',
          'unsafe flex-start',
          'safe flex-end',
          'unsafe flex-end',
          'safe self-start',
          'unsafe self-start',
          'safe self-end',
          'unsafe self-end'
        ]
      },
      'pointer-events': {'kind': 'values', 'values': ['auto', 'none']},
      'position': {'kind': 'values', 'values': ['static', 'relative', 'absolute']},
      'text-align': {'kind': 'values', 'values': ['start', 'end', 'left', 'right', 'center', 'justify']},
      'text-overflow': {'kind': 'values', 'values': ['clip', 'ellipsis']},
      'text-wrap': {'kind': 'values', 'values': ['wrap', 'nowrap', 'balance', 'pretty', 'stable']},
      'transform': {'kind': 'values', 'values': ['none']},
      'visibility': {'kind': 'values', 'values': ['visible', 'hidden', 'collapse']},
      'white-space': {'kind': 'values', 'values': ['normal', 'nowrap', 'pre', 'pre-wrap', 'pre-line', 'break-spaces']}
    }
  },
  'sensitiveTokens': ['account', 'uid', 'token', 'secret', 'password', 'cookie', 'credential', 'authorization', 'session', 'file', 'path', 'url', 'origin', 'query', 'permission', 'grant', 'html', 'script', 'css', 'selector']
}
// </generated-contracts>
// QuickJS has no browser TextEncoder. Measure the JSON actually sent over
// the bridge, including escaped control characters and multi-byte glyphs.
function batchWithinLimit(value) {
  let length = 0
  for (const char of JSON.stringify(value)) {
    const point = char.codePointAt(0)
    if (point < 128) length++
    else if (point < 2048) length += 2
    else if (point < 65536) length += 3
    else length += 4
    if (length > PROTOCOL_LIMITS.batchBytes) return false
  }
  return true
}
function validatePageOrder(page) {
  if (page.total !== undefined && page.items.length > page.total) throw new PluginError('invalid_argument', 'Content page exceeds the declared total', {field: 'total'})
  if (!unique(page.items.map(item => item.sourceEntryId))) throw new PluginError('invalid_argument', 'Duplicate entry in content page', {field: 'sourceEntryId'})
}
export function validateProtocolPayload(kind, value) {
  if (!own(protocolChecks, kind) || !protocolChecks[kind](value)) throw new PluginError('invalid_argument', 'Invalid protocol payload', {field: kind})
  if (kind === 'StandardBatch' && !batchWithinLimit(value)) throw new PluginError('limit_exceeded', 'Standard UI batch exceeds the byte budget', {field: kind})
  if (kind === 'BrowseResult') validatePageOrder(value)
  return value
}
const source = object({provider: boundName}, {videoId: handle, partId: handle, part: integer(1)})
const collection = object({provider: boundName, kind: one('season', 'series'), creatorId: handle, collectionId: handle})
const song = object({title: text(), artists: array(text(), MUSIC_LIMITS.artists)}, {album: text(), durationMs: timestamp})
const word = object({startMs: timestamp, endMs: timestamp, text: text(4096, 0)})
const lyric = object({startMs: timestamp, text: text(16_384, 0)}, {endMs: timestamp, translation: text(16_384, 0), romanization: text(16_384, 0), words: array(word, 512)})
const chapter = object({startMs: timestamp, title: text(160)})
const enrichFields = {track: handle, revision: handle, evidence: handle, fields: array(one('metadata', 'lyrics'), 2, 1)}
const partition = any(one('device', 'account'), object({connection: handle}))
const target = alternatives('kind', {
  search: object({kind: one('search'), query: text()}),
  track: object({kind: one('track'), track: handle}),
  video: object({kind: one('video'), source}),
  playlist: object({kind: one('playlist'), playlist: handle}),
  collection: object({kind: one('collection'), collection: handle}),
  settings: object({kind: one('settings'), section: one('account')}),
  external: object({kind: one('external'), url: text(8192)})
})
const playerModes = ['ordered', 'repeat', 'single', 'shuffle']
const action = alternatives('kind', {
  play: object({kind: one('play'), tracks: array(handle, MUSIC_LIMITS.tracks, 1)}, {startAt: integer(), collection: handle, enrich: array(object(enrichFields, {kind: one('track.enrich')}), MUSIC_LIMITS.tracks)}),
  resume: object({kind: one('resume')}),
  pause: object({kind: one('pause')}),
  seek: object({kind: one('seek'), positionMs: timestamp}),
  skip: object({kind: one('skip'), direction: one('previous', 'next')}),
  setVolume: object({kind: one('setVolume'), volume: number(0, 1)}),
  setSpeed: object({kind: one('setSpeed'), speed: number(0.25, 4)}),
  setMode: object({kind: one('setMode'), mode: one(...playerModes)})
})
const queueEdit = alternatives('kind', {
  add: object({kind: one('add'), tracks: array(handle, MUSIC_LIMITS.tracks, 1)}, {where: any(one('next', 'last'), integer()), enrich: array(object(enrichFields), MUSIC_LIMITS.tracks)}),
  remove: object({kind: one('remove'), entryIds: array(handle, MUSIC_LIMITS.tracks, 1)}),
  reorder: object({kind: one('reorder'), entryIds: array(handle, MUSIC_LIMITS.reorder)}),
  clear: object({kind: one('clear')})
})
const libraryAction = alternatives('kind', {
  'playlist.create': object({kind: one('playlist.create'), name: text(160), mode: one('local', 'linked')}, {tracks: array(handle, MUSIC_LIMITS.tracks)}),
  'playlist.rename': object({kind: one('playlist.rename'), playlist: handle, revision: handle, name: text(160)}),
  'playlist.delete': object({kind: one('playlist.delete'), playlist: handle, revision: handle}),
  'playlist.add': object({kind: one('playlist.add'), playlist: handle, revision: handle, tracks: array(handle, MUSIC_LIMITS.tracks, 1)}, {position: integer()}),
  'playlist.remove': object({kind: one('playlist.remove'), playlist: handle, revision: handle, tracks: array(handle, MUSIC_LIMITS.tracks, 1)}),
  'playlist.reorder': object({kind: one('playlist.reorder'), playlist: handle, revision: handle, tracks: array(handle, MUSIC_LIMITS.reorder)}),
  'collection.bookmark': object({kind: one('collection.bookmark'), target: any(handle, source), enabled: bool}),
  'track.favorite': object({kind: one('track.favorite'), track: handle, enabled: bool}, {revision: handle}),
  'history.remove': object({kind: one('history.remove'), track: handle}, {revision: handle}),
  'track.metadata': object({kind: one('track.metadata'), track: handle, revision: handle, patch: object({}, {title: any(text(), one(null)), artist: any(text(), one(null)), album: any(text(), one(null)), artwork: any(handle, one(null))})}),
  'track.lyrics': object({
    kind: one('track.lyrics'),
    track: handle,
    revision: handle,
    change: alternatives('kind', {
      select: object({kind: one('select'), candidate: handle}),
      replace: object({kind: one('replace'), lines: array(lyric, 10_000)}),
      offset: object({kind: one('offset'), offsetMs: integer(-86_400_000, 86_400_000)}),
      clear: object({kind: one('clear')})
    })
  }),
  'track.enrich': object({kind: one('track.enrich'), ...enrichFields}, {skipIfChanged: bool})
})
const slotStatus = one('loading', 'ready', 'empty', 'stale', 'error')
const slotAction = object({command: localId}, {args: json})
const card = object({title: text(160)}, {description: text(1_024), label: text(100), artwork: handle, status: slotStatus, action: slotAction})
const rankRow = object({id: handle, title: text(512)}, {subtitle: text(512), artwork: handle, badge: object({kind: one('hot', 'new', 'rising', 'info')}, {label: text(48)}), action: slotAction})
const rankedList = object({status: slotStatus, rows: array(rankRow, 200)}, {message: text(1_024), layout: object({}, {maxColumns: one(1, 2), initialVisibleRows: integer(1, 200), span: one('auto', 'full')}), retry: slotAction, more: slotAction})
const httpMethod = one('GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS')
const providerContract = object({contract: boundName, version: integer(1, 65535)}, {id: localId})
const lyricSearchMatch = object(
  {id: integer(1), title: text(512), artist: text(512, 0)},
  {
    album: text(512, 0),
    durationMs: timestamp,
    plain: text(16_384),
    synced: text(16_384),
    translation: text(16_384),
    romanization: text(16_384)
  }
)
const lyricSearchResults = array(value => {
  const item = value
  return lyricSearchMatch(item) && Boolean(item.synced || item.plain)
}, 12)
export function validateLyricsSearchResult(value) {
  const items = value
  if (!lyricSearchResults(items) || !unique(items.map(item => item.id))) {
    throw new PluginError('invalid_argument', '插件返回的歌词格式无效')
  }
  return items
}
const define = (permission, required = [], optional = [], local = false) => Object.freeze({permission, required: Object.freeze(required), optional: Object.freeze(optional), local})
const owned = (required = [], optional = [], local = false) => define(undefined, required, optional, local)
export const METHODS = Object.freeze({
  'host.getInfo': owned(),
  'host.requestPermission': owned([boundName]),
  'commands.bind': define(undefined, [localId, value => typeof value === 'function'], [], true),
  'commands.execute': define(undefined, [localId], [json], true),
  'views.open': define('views.open', [localId], [json]),
  'views.close': owned([handle]),
  'views.handle': define(undefined, [localId, record(value => typeof value === 'function')], [], true),
  'views.post': owned([handle, boundName, json]),
  'views.createArtwork': define('views.open', [object({bytes, mime: one('image/png', 'image/jpeg', 'image/webp')})]),
  'views.referenceArtwork': define('http.request', [object({url: text(2048)})]),
  'views.publishSlot': define('views.contribute', [localId, any(card, rankedList, one(null))]),
  'workspace.open': owned([target]),
  'workspace.showActions': owned([object({target}, {actions: array(one('open', 'openCollection', 'play', 'queue', 'playlist', 'bookmark', 'download'), 7)})]),
  'workspace.notify': define('workspace.notify', [object({severity: one('info', 'warning', 'error', 'success'), message: text(1_024)}, {command: localId})]),
  'notifications.send': define('notifications.send', [object({title: text(160)}, {body: text(1_024, 0)})]),
  'workspace.prompt': owned([object({kind: one('confirm', 'select', 'input', 'progress'), title: text(160), detail: text(2_048, 0)}, {options: record(json)})]),
  'workspace.updateProgress': owned([handle, object({}, {completed: integer(), total: integer(), message: text(1_024, 0), done: bool})]),
  'workspace.getAppearance': owned(),
  'settings.get': owned([], [array(localId, 200)]),
  'settings.read': owned(),
  'settings.update': owned([any(object({expectedRevision: text(64), patch: record(any(bool, text(16_384, 0), integer(-Number.MAX_SAFE_INTEGER)), 200)}), record(json, 200))]),
  'diagnostics.log': owned([one('debug', 'info', 'warning', 'error'), boundName], [record(json, 32)]),
  'diagnostics.readOwn': owned([], [handle]),
  'player.getState': define('player.read'),
  'player.getQueue': define('player.read', [], [handle]),
  'player.getQueueEntries': define('player.read', [], [handle]),
  'player.playList': define('player.control', [checkPlayListRequest]),
  'player.run': define('player.control', [action]),
  'player.editQueue': define('player.queue.write', [object({revision: handle, edit: any(queueEdit, checkQueueEntryEdit)})]),
  'catalog.search': define('catalog.search', [
    alternatives('kind', {
      video: object({kind: one('video'), query: text()}, {cursor: handle, provider: boundName}),
      recording: object({kind: one('recording'), query: song}, {cursor: handle, provider: boundName}),
      lyrics: object({kind: one('lyrics'), query: song}, {cursor: handle, provider: boundName})
    })
  ]),
  'catalog.resolve': define('catalog.search', [any(object({candidate: handle}), object({url: text(8_192)}), object({source}))]),
  'catalog.readCollection': define('catalog.search', [any(handle, collection)], [handle]),
  'catalog.matchExternal': define('catalog.search', [song], [object({}, {origin: object({provider: boundName, recordId: handle}, {connection: handle}), candidate: handle})]),
  'library.listPlaylists': define('library.read', [], [handle]),
  'library.listTracks': define('library.read', [object({kind: one('saved', 'favorites', 'recent', 'playlist')}, {playlist: handle, cursor: handle})]),
  'library.resolveSelection': owned([handle]),
  'library.choosePlaylist': owned([], [object({}, {mode: one('local', 'linked'), title: text(160), allowCreate: bool})]),
  'library.commit': owned([object({operationId: handle, actions: array(libraryAction, 200, 1)})]),
  'metadata.read': define('metadata.read', [handle]),
  'lyrics.read': define('lyrics.read', [handle]),
  'chapters.readCurrent': define('chapters.read'),
  'chapters.commit': define('chapters.write', [object({editToken: handle, entries: any(array(chapter, 200, 1), one(null))})]),
  'statistics.query': define('statistics.read', [
    value => {
      const input = value
      return statisticsInput(input) && input.startMs < input.endMs
    }
  ]),
  'downloads.list': define('downloads.read', [], [object({}, {cursor: handle, status: one('pending', 'downloading', 'completed', 'failed', 'missing')})]),
  'downloads.request': define('downloads.request', [object({target: any(object({tracks: array(handle, MUSIC_LIMITS.downloads, 1)}), object({video: source}))})]),
  'downloads.manage': define('downloads.manage', [object({action: one('retry', 'remove'), items: array(handle, MUSIC_LIMITS.downloads, 1)})]),
  'files.pick': owned([object({mode: one('open', 'save')}, {types: array(text(128), 48), multiple: bool, suggestedName: text(256)})]),
  'files.read': define('files.read', [handle], [object({}, {offset: integer(), length: integer(1, FILE_CHUNK_BYTES)})]),
  'files.write': define('files.write', [handle, bytes], [object({}, {offset: integer(), commit: bool})]),
  'files.release': owned([handle]),
  'clipboard.read': define('clipboard.read', [object({type: one('text', 'image')})]),
  'clipboard.write': define('clipboard.write', [
    alternatives('type', {
      text: object({type: one('text'), value: text(1_024 * 1024, 0)}),
      image: object({type: one('image'), value: bytes})
    })
  ]),
  'audio.probe': define('audio.decode', [object({file: handle})]),
  'audio.sample': owned([
    alternatives('source', {
      microphone: object({source: one('microphone'), durationMs: integer(1, 60_000)}),
      current: object({source: one('current'), durationMs: integer(1, 60_000)}, {startMs: timestamp}),
      file: object({source: one('file'), file: handle, durationMs: integer(1, 60_000)}, {startMs: timestamp})
    })
  ]),
  'http.request': define('http.request', [object({url: text(8_192), method: httpMethod, responseType: one('json', 'text', 'bytes')}, {headers: record(text(4_096), 32), body: any(json, bytes)})]),
  'accounts.list': define('accounts.connect', [boundName]),
  'accounts.connect': define('accounts.connect', [boundName]),
  'accounts.disconnect': define('accounts.connect', [handle]),
  'accounts.request': define('accounts.request', [object({route: boundName}, {connection: handle, params: record(json), query: record(json), body: json})]),
  'storage.get': owned([array(text(256), 200, 1)], [object({}, {partition})]),
  'storage.scan': owned([object({}, {prefix: text(256, 0), cursor: handle, partition})]),
  'storage.commit': owned([object({}, {partition, set: record(json, 200), delete: array(text(256), 200), expected: record(any(handle, one(null)), 200)})]),
  'blob.put': define('storage.blob', [object({key: blobKey, bytes}, {contentType: text(255), cache: bool, expected: any(handle, one(null))})]),
  'blob.createUpload': define('storage.blob', [object({key: blobKey}, {sizeHint: integer(0), contentType: text(255), cache: bool, expected: any(handle, one(null))})]),
  'blob.write': define('storage.blob', [object({uploadId: handle, offset: integer(), bytes})]),
  'blob.finish': define('storage.blob', [object({uploadId: handle})]),
  'blob.get': define('storage.blob', [object({key: blobKey}, {offset: integer(), length: integer(1)})]),
  'blob.openRead': define('storage.blob', [object({key: blobKey})]),
  'blob.read': define('storage.blob', [object({readId: handle, offset: integer(), length: integer(1, 1_048_576)})]),
  'blob.closeRead': define('storage.blob', [object({readId: handle})]),
  'blob.stat': define('storage.blob', [object({key: blobKey})]),
  'blob.list': define('storage.blob', [], [object({}, {prefix: blobPrefix, cursor: handle, limit: integer(1, 1_000)})]),
  'blob.delete': define('storage.blob', [object({key: blobKey}, {expected: any(handle, one(null))})]),
  'blob.usage': define('storage.blob'),
  'mcp.registerTool': define('mcp.serve', [toolDescriptor, value => typeof value === 'function'], [], true),
  'mcp.unregisterTool': define('mcp.serve', [toolName], [], true),
  'window.create': define('window.floating', [checkWindowOpenInput]),
  'window.update': define('window.floating', [handle, checkWindowFrame]),
  'window.setAlwaysOnTop': define('window.floating', [handle, bool]),
  'window.setClickThrough': define('window.floating', [handle, bool]),
  'window.setPosition': define('window.floating', [handle, checkWindowRect]),
  'window.setTransparent': define('window.floating', [handle, bool]),
  'window.close': define('window.floating', [handle]),
  'tasks.schedule': define('tasks.background', [object({id: localId, command: localId, atMs: timestamp}, {args: json, repeatMs: integer(1_000)})]),
  'tasks.list': define('tasks.background'),
  'tasks.cancel': define('tasks.background', [localId]),
  'extensions.provide': define('extensions.provide', [providerContract, value => typeof value === 'function'], [], true),
  'extensions.list': define('extensions.call', [boundName]),
  'extensions.call': define('extensions.call', [object({provider: pluginId, contract: boundName, version: integer(1, 65535), method: boundName, input: json}, {id: localId})])
})
const enrichmentGrants = path => [
  {permission: 'metadata.write', path, values: ['metadata']},
  {permission: 'lyrics.write', path, values: ['lyrics']}
]
const permissionRules = {
  'views.referenceArtwork': [{permission: 'views.open'}],
  'workspace.open': [{permission: 'workspace.external', path: 'kind', values: ['external']}],
  'files.pick': [
    {permission: 'files.read', path: 'mode', values: ['open']},
    {permission: 'files.write', path: 'mode', values: ['save']}
  ],
  'audio.sample': [
    {permission: 'audio.capture', path: 'source', values: ['microphone']},
    {permission: 'audio.current', path: 'source', values: ['current']},
    {permission: 'audio.decode', path: 'source', values: ['file']}
  ],
  'downloads.request': [{permission: 'catalog.search', path: 'target.video'}],
  'player.run': enrichmentGrants('enrich.fields'),
  'player.editQueue': enrichmentGrants('edit.enrich.fields'),
  'library.commit': [
    {permission: 'library.write', path: 'actions.kind', values: ['playlist.create', 'playlist.rename', 'playlist.delete', 'playlist.add', 'playlist.remove', 'playlist.reorder', 'collection.bookmark', 'track.favorite', 'history.remove']},
    {permission: 'metadata.write', path: 'actions.kind', values: ['track.metadata']},
    {permission: 'lyrics.write', path: 'actions.kind', values: ['track.lyrics']},
    ...enrichmentGrants('actions.fields')
  ]
}
for (const rules of Object.values(permissionRules)) {
  for (const rule of rules) {
    if (rule.values) Object.freeze(rule.values)
    Object.freeze(rule)
  }
  Object.freeze(rules)
}
export const PARAMETER_LEVEL_PERMISSIONS = Object.freeze(permissionRules)
function matchesPermission(input, rule) {
  let values = [input]
  for (const key of rule.path?.split('.') ?? []) {
    values = values.flatMap(value => {
      if (!plain(value) || !own(value, key)) return []
      const field = value[key]
      return Array.isArray(field) ? field : [field]
    })
  }
  return values.some(value => !rule.values || (typeof value === 'string' && rule.values.includes(value)))
}
// This is the grant set for validated input. Resource ownership, scopes,
// user gestures and choices made in a host dialog are checked at use time.
export function permissionsForCall(method, args) {
  const required = new Set()
  const base = METHODS[method]?.permission
  if (base) required.add(base)
  for (const rule of PARAMETER_LEVEL_PERMISSIONS[method] ?? []) {
    if (matchesPermission(args[0], rule)) required.add(rule.permission)
  }
  return [...required]
}
export const EVENTS = Object.freeze({
  'host.permissionChanged': undefined,
  'workspace.appearanceChanged': undefined,
  'workspace.visibilityChanged': undefined,
  'settings.changed': undefined,
  'storage.changed': 'storage.blob',
  'views.opened': 'views.open',
  'views.closed': 'views.open',
  'views.slotVisibilityChanged': 'views.contribute',
  'player.trackChanged': 'player.read',
  'player.stateChanged': 'player.read',
  'player.positionChanged': 'player.read',
  'player.queueChanged': 'player.read',
  'library.changed': 'library.read',
  'chapters.changed': 'chapters.read',
  'downloads.changed': 'downloads.read',
  'accounts.connectionChanged': 'accounts.connect',
  'accounts.sessionChanged': undefined,
  'tasks.changed': 'tasks.background',
  'extensions.providersChanged': 'extensions.call'
})
export const PERMISSIONS = Object.freeze(
  [
    ...new Set([
      ...Object.values(METHODS)
        .map(method => method.permission)
        .filter(Boolean),
      ...Object.values(PARAMETER_LEVEL_PERMISSIONS).flatMap(rules => rules.map(rule => rule.permission)),
      // The host owns the MCP listener, so plugins declare `mcp.serve` without
      // calling a method of their own.
      'mcp.serve'
    ])
  ].sort()
)
export function validateArgs(method, args) {
  const definition = own(METHODS, method) ? METHODS[method] : undefined
  if (!definition) throw new PluginError('unsupported', 'Unknown plugin SDK method')
  const count = definition.required.length
  if (!Array.isArray(args) || args.length < count || args.length > count + definition.optional.length) {
    throw new PluginError('invalid_argument', 'Invalid number of SDK arguments')
  }
  const invalidIndex = args.findIndex((arg, index) => (index < count ? !definition.required[index](arg) : arg !== null && arg !== undefined && !definition.optional[index - count](arg)))
  if (invalidIndex >= 0) throw new PluginError('invalid_argument', 'Invalid SDK argument', {field: String(invalidIndex)})
}
// Local methods keep part of their arguments in the plugin worker, so the
// request that crosses the bridge is not the public signature: the MCP tool
// handler never leaves the plugin, and only the descriptor is forwarded. The
// SDK validates the plugin-facing call with `validateArgs`, the host validates
// the forwarded request with `validateRequest`.
const REQUEST_ARGS = Object.freeze({
  'mcp.registerTool': Object.freeze([toolDescriptor])
})
export function validateRequest(method, args) {
  const forwarded = own(REQUEST_ARGS, method) ? REQUEST_ARGS[method] : undefined
  if (!forwarded) {
    validateArgs(method, args)
    return
  }
  if (!Array.isArray(args) || args.length !== forwarded.length) throw new PluginError('invalid_argument', 'Invalid number of SDK arguments')
  const invalidIndex = args.findIndex((arg, index) => !forwarded[index](arg))
  if (invalidIndex >= 0) throw new PluginError('invalid_argument', 'Invalid SDK argument', {field: String(invalidIndex)})
}
const windowsDevice = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i
export function isPackagePath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 240 || !/^[A-Za-z0-9._/-]+$/.test(value)) return false
  const parts = value.split('/')
  return parts.every(part => part.length > 0 && part.length <= 120 && !part.startsWith('.') && !part.endsWith('.') && !windowsDevice.test(part))
}
const resource = value => isPackagePath(value) && /^(?:assets|views|themes)\//.test(value)
const code = uiPath
const unique = values => new Set(values).size === values.length
const platform = one(...PLUGIN_PLATFORMS)
const platformList = value => array(platform, PLUGIN_PLATFORMS.length, 1)(value) && unique(value)
const authorityHost = /^[A-Za-z0-9.-]+$/
const authorityPort = /^[1-9]\d{0,4}$/
const origin = value => {
  if (typeof value !== 'string' || !value.startsWith('https://')) return false
  const authority = value.slice('https://'.length)
  const separator = authority.indexOf(':')
  if (separator < 0) return authorityHost.test(authority)
  return authorityHost.test(authority.slice(0, separator)) && authorityPort.test(authority.slice(separator + 1))
}
const range = object({origin, pathPrefix: value => typeof value === 'string' && value.startsWith('/') && !/[?#\\]/.test(value) && value === value.trim(), methods: array(httpMethod, 7, 1)})
const permissionScopes = {
  'views.open': object({}, {renderers: array(one('standard', 'webview'), 2, 1)}),
  'http.request': object({allow: array(range, 64, 1)}),
  'accounts.connect': object({providers: array(boundName, 64, 1)}),
  'accounts.request': object({routes: array(boundName, 64, 1)}),
  'workspace.external': object({origins: array(origin, 64, 1)}),
  'tasks.background': object({commands: array(localId, 64, 1)}),
  'extensions.provide': object({contracts: array(boundName, 64, 1)}),
  'extensions.call': object({contracts: array(boundName, 64, 1)}, {providers: array(pluginId, 64, 1)})
}
const scopeRequired = new Set(['http.request', 'accounts.connect', 'accounts.request', 'workspace.external', 'tasks.background', 'extensions.provide', 'extensions.call'])
const scopeKeys = {
  'player.control': ['actions'],
  'player.queue.write': ['actions'],
  'catalog.search': ['providers', 'kinds'],
  'library.read': ['kinds'],
  'library.write': ['actions', 'targets'],
  'metadata.read': ['fields'],
  'metadata.write': ['fields'],
  'lyrics.read': ['fields'],
  'lyrics.write': ['actions'],
  'downloads.manage': ['actions'],
  'files.read': ['types'],
  'files.write': ['types'],
  'clipboard.read': ['types'],
  'clipboard.write': ['types'],
  'audio.capture': ['maxDurationMs'],
  'audio.current': ['maxDurationMs'],
  'audio.decode': ['types', 'maxDurationMs']
}
const permission = value => {
  if (!object({name: one(...PERMISSIONS)}, {required: bool, platforms: platformList, scope: plain})(value)) return false
  const item = value
  if (!item.scope) return !scopeRequired.has(item.name)
  const checkScope = permissionScopes[item.name]
  if (checkScope) return checkScope(item.scope)
  const scope = item.scope
  return Object.keys(scope).every(key => (scopeKeys[item.name] || []).includes(key) && (key === 'maxDurationMs' ? integer(1, 60_000)(scope[key]) : array(text(128), 64, 1)(scope[key])))
}
const placement = one('commandPalette', 'player.toolbar', 'track.context', 'playlist.context', 'plugin.tools')
const titled = {id: localId, title: text(160)}
const activation = one('player.trackChanged', 'library.changed', 'accounts.connectionChanged', 'workspace.visibilityChanged')
const shortTabLabel = value => text(80)(value) && /\P{White_Space}/u.test(value)
const settingIdentity = {key: value => localId(value) && !forbiddenKeys.has(value), label: text(160), scope: one('account', 'device')}
const settingField = alternatives('type', {
  boolean: object({...settingIdentity, type: one('boolean'), default: bool}),
  enum: object({...settingIdentity, type: one('enum'), values: array(text(256), 200, 1), default: text(256)}),
  integer: object({...settingIdentity, type: one('integer'), min: integer(-Number.MAX_SAFE_INTEGER), max: integer(-Number.MAX_SAFE_INTEGER), default: integer(-Number.MAX_SAFE_INTEGER)}),
  string: object({...settingIdentity, type: one('string'), maxLength: integer(1, 16_384), default: text(16_384, 0)})
})
const contributions = object(
  {},
  {
    commands: array(object(titled, {description: text(1_024), icon: any(resource, legacyIcon), shortcut: text(64), placements: array(placement, 5)}), 100),
    views: array(checkViewDeclaration, 50),
    icons: array(checkIconDeclaration, PROTOCOL_LIMITS.icons, 1),
    slots: array(object({...titled, placement: one('explore.cards', 'explore.rankings'), template: one('card', 'rankedList')}, {command: localId, tabLabel: shortTabLabel, icon: legacyIcon}), 50),
    settings: array(object({...titled, type: one('boolean', 'number', 'string', 'enum'), default: json}, {description: text(1_024), min: number(-1e12, 1e12), max: number(-1e12, 1e12), maxLength: integer(1, 16_384), options: array(text(256), 200, 1)}), 200),
    providers: array(object({...titled, title: value => text(160)(value) && /\P{White_Space}/u.test(value), contract: boundName, version: integer(1, 65535)}), 50, 1),
    configuration: object({settingsVersion: integer(1, 0xffff_ffff), fields: array(settingField, 200, 1)}),
    iconThemes: array(object({...titled, entry: value => isPackagePath(value) && /^(?:themes|icons)\//.test(value) && value.endsWith('.json')}), 25),
    themes: array(object({...titled, entry: value => resource(value) && value.endsWith('.json')}), 25),
    activationEvents: array(activation, 4),
    deviceLayout: object({safeArea: object({title: value => text(160)(value) && /\P{White_Space}/u.test(value)})}),
    layouts: array(visualDeclaration('layouts'), 50),
    widgets: array(visualDeclaration('widgets'), 50),
    effects: array(visualDeclaration('effects'), 50),
    presets: array(visualDeclaration('presets'), 50)
  }
)
const dependencyComponent = /^(?:0|[1-9]\d{0,8}|[*xX])$/
function dependencyVersion(value) {
  const parts = value
    .trim()
    .replace(/^(?:[<>]=?|[=~^])/, '')
    .trim()
    .split('.')
  return parts.length <= 3 && parts.every(part => part.trim() === part && dependencyComponent.test(part))
}
const dependencyRequirement = value => typeof value === 'string' && value.length <= 160 && value.split(',').every(dependencyVersion)
const dependencies = array(object({id: pluginId, range: dependencyRequirement}, {optional: bool, platforms: platformList}), 24)
const manifestShape = object(
  {
    format: one(PACKAGE_FORMAT),
    id: pluginId,
    version,
    hostApiVersion: one(1, HOST_API_VERSION),
    minAppVersion: version,
    platforms: platformList,
    entry: any(one(null), code),
    permissions: array(permission, PERMISSIONS.length)
  },
  {contributes: contributions, dependencies, minWebView: plain}
)
const contributionSections = contributes => [contributes.commands, contributes.views, contributes.slots, contributes.settings, contributes.themes, contributes.providers, contributes.iconThemes, contributes.icons, contributes.layouts, contributes.widgets, contributes.effects, contributes.presets]
function assertWebViewRequirement(manifest, platforms, permissions, contributes) {
  if (manifest.minWebView !== undefined && (!contributes.views?.some(view => view.renderer !== 'standard') || !validMinimumWebView(manifest.minWebView, platforms, permissions))) {
    throw new PluginError('invalid_argument', 'WebView requirements require a declared page and matching platforms', {field: 'minWebView'})
  }
}
function assertUniquePermissionNames(permissions) {
  if (!unique(permissions.map(item => item.name))) throw new PluginError('invalid_argument', 'Duplicate manifest permission', {field: 'permissions'})
}
function assertPermissionPlatforms(permissions, platforms) {
  if (permissions.some(item => item.platforms?.some(platform => !platforms.includes(platform)))) {
    throw new PluginError('invalid_argument', 'Permission targets an undeclared platform', {field: 'permissions.platforms'})
  }
}
function assertDependencies(manifest, platforms) {
  if (manifest.dependencies && (manifest.hostApiVersion !== 2 || !unique(manifest.dependencies.map(item => item.id)) || manifest.dependencies.some(item => item.id === manifest.id || item.platforms?.some(platform => !platforms.includes(platform))))) {
    throw new PluginError('invalid_argument', 'Invalid plugin dependencies', {field: 'dependencies'})
  }
}
function assertDeviceLayout(manifest, platforms, contributes) {
  if (!contributes.deviceLayout) return
  const [major, minor, patch] = manifest.minAppVersion.split('.').map(Number)
  if (manifest.hostApiVersion !== 2 || (major === 0 && (minor < 5 || (minor === 5 && patch < 2))) || !platforms.some(platform => platform === 'android' || platform === 'harmony')) {
    throw new PluginError('invalid_argument', 'Device layout requires SDK v2, app 0.5.2 and a supported platform', {field: 'contributes.deviceLayout'})
  }
}
function assertUniqueContributionIds(contributes) {
  if (contributionSections(contributes).some(section => section && !unique(section.map(item => item.id)))) {
    throw new PluginError('invalid_argument', 'Duplicate contribution ID', {field: 'contributes'})
  }
}
function assertSlotContributions(contributes) {
  const commands = new Set(contributes.commands?.map(item => item.id))
  if (
    contributes.slots?.some(slot => {
      const entry = slot
      return (entry.placement === 'explore.cards') !== (entry.template === 'card') || (entry.command && !commands.has(entry.command)) || (entry.tabLabel !== undefined && entry.template !== 'rankedList')
    })
  ) {
    throw new PluginError('invalid_argument', 'Invalid slot placement, command, or tab label', {field: 'contributes.slots'})
  }
}
function assertUniqueActivationEvents(contributes) {
  if (contributes.activationEvents && !unique(contributes.activationEvents)) {
    throw new PluginError('invalid_argument', 'Duplicate activation event', {field: 'contributes.activationEvents'})
  }
}
function assertEntryForExecutableContributions(entry, contributes) {
  if (
    entry === null &&
    (contributionSections(contributes)
      .slice(0, 3)
      .some(section => section?.length) ||
      contributes.activationEvents?.length)
  ) {
    throw new PluginError('invalid_argument', 'Executable contributions require a code entry', {field: 'entry'})
  }
}
function assertSettingDefaults(contributes) {
  if (contributes.settings?.some(setting => !validSettingDefault(setting))) {
    throw new PluginError('invalid_argument', 'Invalid setting default or constraint', {field: 'contributes.settings'})
  }
}
function assertProviders(manifest, entry, contributes) {
  if (contributes.providers && (manifest.hostApiVersion !== 2 || entry === null || !unique(contributes.providers.map(provider => `${provider.contract}@${provider.version}`)))) {
    throw new PluginError('invalid_argument', 'Invalid provider declarations', {field: 'contributes.providers'})
  }
}
function assertViewRenderers(manifest, views) {
  const renderers = manifest.permissions.find(permission => permission.name === 'views.open')?.scope?.renderers
  const declared = new Set(views.map(view => view.renderer ?? 'webview'))
  const direct = manifest.contributes?.providers?.some(provider => provider.contract === 'bilimusic.content.browse')
  if (direct && Array.isArray(renderers) && renderers.includes('standard')) declared.add('standard')
  if (declared.has('standard') || renderers !== undefined) {
    if (!Array.isArray(renderers) || renderers.length !== declared.size || ![...declared].every(renderer => renderers.includes(renderer))) throw new PluginError('invalid_argument', 'View renderer scope must match the declared pages', {field: 'permissions'})
  }
  return renderers !== undefined
}
function assertProtocolDeclarations(manifest, contributes) {
  const {views = [], icons = [], slots = [], providers = []} = contributes
  const iconRefs = [...views, ...slots, ...(contributes.commands ?? [])].map(item => item.icon).filter(icon => icon !== undefined && typeof icon !== 'string')
  const contracts = providers.filter(provider => provider.contract === 'bilimusic.content.browse' || provider.contract === 'bilimusic.content.resolve')
  const hasScope = assertViewRenderers(manifest, views)
  const hasVisual = ['layouts', 'widgets', 'effects', 'presets'].some(key => Boolean(contributes[key] && contributes[key].length))
  if (!hasScope && !icons.length && !iconRefs.length && !contracts.length && !hasVisual && !views.some(view => view.renderer || view.skeleton)) return
  const [major, minor, patch] = manifest.minAppVersion.split('.').map(Number)
  const [a, b, c] = PROTOCOL_MIN_APP.split('.').map(Number)
  if (manifest.hostApiVersion !== 2 || major < a || (major === a && (minor < b || (minor === b && patch < c)))) {
    throw new PluginError('invalid_argument', 'Extended contributions require host API v2 and app ' + PROTOCOL_MIN_APP, {field: 'minAppVersion'})
  }
  if (iconRefs.some(ref => ref.kind === 'plugin' && !icons.some(icon => icon.id === ref.id))) throw new PluginError('invalid_argument', 'Undeclared plugin icon', {field: 'contributes.icons'})
  const provided = manifest.permissions.find(permission => permission.name === 'extensions.provide')?.scope
  if (contracts.some(provider => !provided?.contracts?.includes(provider.contract))) throw new PluginError('invalid_argument', 'Content contract requires extensions.provide', {field: 'permissions'})
  if (contracts.some(provider => provider.version !== PROTOCOL_VERSIONS[provider.contract])) throw new PluginError('invalid_argument', 'Unsupported content contract version', {field: 'contributes.providers'})
  const registrations = new Set()
  for (const view of views) {
    if (view.renderer !== 'standard') continue
    if (registrations.has(view.registration) || view.uiEntry === manifest.entry || !unique(view.components ?? []) || (view.fallback && !views.some(other => other.id === view.fallback && other.renderer !== 'standard'))) {
      throw new PluginError('invalid_argument', 'Invalid standard view registration, components or fallback', {field: 'contributes.views'})
    }
    registrations.add(view.registration)
  }
}
const visualCategorySet = new Set(VISUAL.categories)
const visualRoleSet = new Set(Object.keys(VISUAL.roles))
const visualIntentSet = new Set(VISUAL.intents)
const visualSurfaceSet = new Set(VISUAL.surfaces)
const visualPlatformSet = new Set(VISUAL.platforms)
const visualPropertyMap = new Map(Object.entries(VISUAL.properties).map(([key, value]) => [key, value]))
const visualPropertySet = new Set(visualPropertyMap.keys())
const visualInputMap = new Map(VISUAL.inputs.map(item => [item.id, item]))
const visualDriverSet = new Set(VISUAL.drivers)
const visualCapabilityMap = new Map(Object.entries(VISUAL.capabilities).map(([key, value]) => [key, value]))
const visualUnsupportedSet = new Set(VISUAL.unsupportedCapabilities)
const visualActionMap = new Map(Object.entries(VISUAL.actions).map(([key, value]) => [key, value]))
const visualHostControlSet = new Set(VISUAL.hostControls)
const visualHostCategorySet = new Set(VISUAL.hostRefCategories)
export function isVisualHostControl(value) {
  return typeof value === 'string' && visualHostControlSet.has(value)
}
const visualEasingSet = new Set(VISUAL.easings)
const visualNodeOpSet = new Set(VISUAL.nodeOps)
const visualParamTypeSet = new Set(VISUAL.paramTypes)
const visualParamUnitSet = new Set(VISUAL.paramUnits)
const visualGestureKindSet = new Set(VISUAL.gestureKinds)
const visualGestureAxisSet = new Set(VISUAL.gestureAxes)
const visualGestureEventSet = new Set(VISUAL.gestureEvents)
const visualGestureInputSet = new Set(VISUAL.gestureInputs)
const visualStateEventSet = new Set(VISUAL.stateEvents)
const visualLayoutNodeSet = new Set(VISUAL.layoutNodeTypes)
const visualPathKindSet = new Set(VISUAL.pathKinds)
const visualMaskKindSet = new Set(VISUAL.maskKinds)
const visualSensitiveTokens = VISUAL.sensitiveTokens
const visualColorPattern = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
const visualPlatformsAll = [...VISUAL.platforms]
const visualLowercase = 'abcdefghijklmnopqrstuvwxyz'
const visualAlphanumeric = visualLowercase + '0123456789'
const visualWordCharacters = visualAlphanumeric + '_-'
const visualPluginCharacters = visualAlphanumeric + '-'
function visualInvalid(field, message = 'Invalid visual contribution') {
  throw new PluginError('invalid_argument', message, {field})
}
function visualEntryPath(category, value) {
  if (typeof value !== 'string' || value.length <= category.length + 5 || value.length > 240 || !isPackagePath(value)) return false
  return value.startsWith(category + '/') && value.endsWith('.json')
}
function visualDeclaration(category) {
  return object({id: localId, title: text(160), entry: value => visualEntryPath(category, value)})
}
function visualRecord(value, field, fields) {
  if (!plain(value)) visualInvalid(field)
  const {required, optional = []} = fields
  for (const key of required) if (!own(value, key)) visualInvalid(field + '.' + key)
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key)) visualInvalid(field + '.' + key, 'Unexpected visual field')
  }
  return value
}
function visualNumber(value, field, bounds = {}) {
  const min = bounds.min ?? -Number.MAX_SAFE_INTEGER
  const max = bounds.max ?? Number.MAX_SAFE_INTEGER
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) visualInvalid(field)
  return value
}
function visualInteger(value, field, bounds = {}) {
  const min = bounds.min ?? 0
  const max = bounds.max ?? Number.MAX_SAFE_INTEGER
  if (!Number.isSafeInteger(value) || value < min || value > max) visualInvalid(field)
  return value
}
function visualText(value, field, limit) {
  const max = typeof limit === 'number' ? limit : limit.max
  const min = typeof limit === 'number' ? 1 : (limit.min ?? 1)
  if (typeof value !== 'string' || value.length < min || value.length > max || value.includes('\0')) visualInvalid(field)
  return value
}
function visualBoolean(value, field) {
  if (typeof value !== 'boolean') visualInvalid(field)
  return value
}
function visualChoice(value, field, values) {
  if (typeof value !== 'string' || !(values instanceof Set ? values.has(value) : values.includes(value))) visualInvalid(field)
  return value
}
function visualArray(value, field, limit) {
  const min = typeof limit === 'number' ? 0 : limit.min
  const max = typeof limit === 'number' ? limit : limit.max
  if (!Array.isArray(value) || value.length < min || value.length > max) visualInvalid(field)
  return value
}
function visualLocalId(value, field) {
  if (!localId(value)) visualInvalid(field)
  return value
}
function visualRegionSegment(segment) {
  if (segment.length < 1 || segment.length > 64 || !visualLowercase.includes(segment[0])) return false
  for (let index = 1; index < segment.length; index++) {
    if (!visualWordCharacters.includes(segment[index])) return false
  }
  return true
}
function visualRegionId(value, field) {
  if (typeof value !== 'string' || value.length > 128) visualInvalid(field)
  const segments = value.split('.')
  if (segments.length > 3 || !segments.every(visualRegionSegment)) visualInvalid(field)
  return value
}
function visualPluginSegment(segment) {
  if (segment.length < 1 || segment.length > 48 || !visualLowercase.includes(segment[0])) return false
  if (segment.length === 1) return true
  if (!visualAlphanumeric.includes(segment[segment.length - 1])) return false
  for (let index = 1; index < segment.length - 1; index++) {
    if (!visualPluginCharacters.includes(segment[index])) return false
  }
  return true
}
function visualPluginName(value) {
  const segments = value.split('.')
  return segments.length === 2 && segments.every(visualPluginSegment)
}
function visualColor(value, field) {
  if (typeof value !== 'string' || !visualColorPattern.test(value)) visualInvalid(field)
  return value
}
function visualPoint(value, field) {
  const point = visualArray(value, field, {min: 2, max: 2})
  return [visualNumber(point[0], field + '[0]', {min: -10000, max: 10000}), visualNumber(point[1], field + '[1]', {min: -10000, max: 10000})]
}
function visualPlatforms(manifest, value, field) {
  if (value === undefined) return Array.isArray(manifest.platforms) ? [...manifest.platforms] : []
  const list = visualArray(value, field, {min: 1, max: visualPlatformsAll.length})
  const seen = new Set()
  const result = list.map((item, index) => {
    const platform = visualChoice(item, field + '[' + index + ']', visualPlatformSet)
    if (seen.has(platform)) visualInvalid(field + '[' + index + ']')
    seen.add(platform)
    if (!manifest.platforms?.includes(platform)) visualInvalid(field + '[' + index + ']')
    return platform
  })
  return result
}
function visualCapabilities(value, field, options) {
  const list = visualArray(value, field, 32)
  for (let index = 0; index < list.length; index++) {
    const name = visualText(list[index], field + '[' + index + ']', 64)
    if (options.declared.has(name)) visualInvalid(field + '[' + index + ']')
    options.declared.add(name)
    if (visualUnsupportedSet.has(name) || !visualCapabilityMap.has(name)) visualInvalid(field + '[' + index + ']', 'Unsupported visual capability')
    const supported = visualCapabilityMap.get(name)
    if (!options.platforms.every(platform => supported.includes(platform))) visualInvalid(field + '[' + index + ']', 'Capability is not supported on this platform')
  }
}
function visualRequireCapabilities(declared, required, field) {
  for (const name of required) {
    if (!declared.has(name)) visualInvalid(field, 'Missing required capability: ' + name)
  }
}
function visualScalarKey(key, field) {
  if (!localId(key)) visualInvalid(field)
  const lowerKey = key.toLowerCase()
  if (visualSensitiveTokens.some(token => lowerKey.includes(token))) visualInvalid(field, 'Private parameter name')
}
function visualScalarValue(entry, field) {
  if (typeof entry === 'number') {
    if (!Number.isFinite(entry)) visualInvalid(field)
    return entry
  }
  if (typeof entry === 'boolean') return entry
  if (typeof entry === 'string') {
    if (entry.length > 160 || /\p{Cc}/u.test(entry) || entry.includes('://') || entry.includes('..') || /[\\/:<>{}]/u.test(entry)) visualInvalid(field, 'Invalid public parameter value')
    return entry
  }
  visualInvalid(field)
}
function visualScalarMap(value, field, limit) {
  if (!plain(value)) visualInvalid(field)
  const entries = Object.entries(value)
  if (entries.length > limit) visualInvalid(field)
  const result = {}
  for (const [key, entry] of entries) {
    const at = field + '.' + key
    visualScalarKey(key, at)
    result[key] = visualScalarValue(entry, at)
  }
  return result
}
function visualOptionalNumber(value, field, bounds) {
  if (value === undefined) return undefined
  return visualNumber(value, field, bounds)
}
function visualNumberParamDefault(value, field, bounds) {
  const fallback = visualNumber(value, field, {min: -1e9, max: 1e9})
  if ((bounds.min !== undefined && fallback < bounds.min) || (bounds.max !== undefined && fallback > bounds.max)) visualInvalid(field)
}
function visualNumberParam(item, at, def) {
  if (item.values !== undefined || item.maxLength !== undefined) visualInvalid(at)
  const min = visualOptionalNumber(item.min, at + '.min', {min: -1e9, max: 1e9})
  const max = visualOptionalNumber(item.max, at + '.max', {min: -1e9, max: 1e9})
  if (min !== undefined && max !== undefined && min > max) visualInvalid(at)
  if (item.step !== undefined) visualNumber(item.step, at + '.step', {min: 1e-9, max: 1e9})
  if (item.unit !== undefined) visualChoice(item.unit, at + '.unit', visualParamUnitSet)
  if (item.default !== undefined) visualNumberParamDefault(item.default, at + '.default', {min, max})
  if (min !== undefined) def.min = min
  if (max !== undefined) def.max = max
  if (item.step !== undefined) def.step = item.step
}
function visualColorParam(item, at) {
  if (item.min !== undefined || item.max !== undefined || item.step !== undefined || item.unit !== undefined || item.values !== undefined || item.maxLength !== undefined) visualInvalid(at)
  if (item.default !== undefined) visualColor(item.default, at + '.default')
}
function visualBooleanParam(item, at) {
  if (item.min !== undefined || item.max !== undefined || item.step !== undefined || item.unit !== undefined || item.values !== undefined || item.maxLength !== undefined) visualInvalid(at)
  if (item.default !== undefined) visualBoolean(item.default, at + '.default')
}
function visualEnumParam(item, at, def) {
  if (item.min !== undefined || item.max !== undefined || item.step !== undefined || item.unit !== undefined || item.maxLength !== undefined) visualInvalid(at)
  const values = visualArray(item.values, at + '.values', {min: 1, max: 32}).map((entry, position) => visualText(entry, at + '.values[' + position + ']', 64))
  if (new Set(values).size !== values.length) visualInvalid(at + '.values')
  if (item.default !== undefined && !values.includes(visualText(item.default, at + '.default', 64))) visualInvalid(at + '.default')
  def.values = values
}
function visualStringParam(item, at, def) {
  if (item.min !== undefined || item.max !== undefined || item.step !== undefined || item.unit !== undefined || item.values !== undefined) visualInvalid(at)
  const maxLength = item.maxLength === undefined ? 4096 : visualInteger(item.maxLength, at + '.maxLength', {min: 1, max: 4096})
  if (item.default !== undefined) visualText(item.default, at + '.default', {max: maxLength, min: 0})
  def.maxLength = maxLength
}
function visualParamDefinition(item, type, at) {
  const def = {type}
  if (type === 'number') visualNumberParam(item, at, def)
  else if (type === 'color') visualColorParam(item, at)
  else if (type === 'boolean') visualBooleanParam(item, at)
  else if (type === 'enum') visualEnumParam(item, at, def)
  else visualStringParam(item, at, def)
  return def
}
function visualParams(value, field) {
  const result = new Map()
  if (value === undefined) return result
  const list = visualArray(value, field, VISUAL.limits.params)
  for (let index = 0; index < list.length; index++) {
    const at = field + '[' + index + ']'
    const item = visualRecord(list[index], at, {
      required: ['id', 'type'],
      optional: ['default', 'min', 'max', 'step', 'unit', 'values', 'label', 'maxLength']
    })
    const id = visualLocalId(item.id, at + '.id')
    if (result.has(id)) visualInvalid(at + '.id')
    const type = visualChoice(item.type, at + '.type', visualParamTypeSet)
    if (item.label !== undefined) visualText(item.label, at + '.label', 160)
    result.set(id, visualParamDefinition(item, type, at))
  }
  return result
}
const visualNodeFields = {
  const: ['id', 'op', 'value'],
  param: ['id', 'op', 'name'],
  input: ['id', 'op', 'name'],
  clamp: ['id', 'op', 'inputs', 'min', 'max'],
  range: ['id', 'op', 'inputs', 'min', 'max', 'outMin', 'outMax'],
  seededRandom: ['id', 'op', 'seed']
}
const visualNodeArities = {
  sin: 1,
  cos: 1,
  abs: 1,
  floor: 1,
  round: 1,
  lerp: 3,
  mixColor: 3
}
function visualNodeInputs(value, field, counts) {
  const inputs = visualArray(value, field, counts)
  return inputs.map((entry, position) => visualLocalId(entry, field + '[' + position + ']'))
}
function visualNodeConst(node, at) {
  const constant = node.value
  if (typeof constant === 'number') visualNumber(constant, at + '.value')
  else if (typeof constant === 'string') visualColor(constant, at + '.value')
  else visualInvalid(at + '.value')
  return []
}
function visualNodeParam(node, at, params) {
  const name = visualLocalId(node.name, at + '.name')
  if (!params.has(name)) visualInvalid(at + '.name')
  return []
}
function visualNodeInput(node, at, required) {
  const name = visualText(node.name, at + '.name', 64)
  const input = visualInputMap.get(name)
  if (!input) visualInvalid(at + '.name')
  required.add(input.capability)
  return []
}
function visualNodeSeed(node, at) {
  visualInteger(node.seed, at + '.seed', {min: 0, max: 2147483647})
  return []
}
function visualNodeClamp(node, at) {
  const inputs = visualNodeInputs(node.inputs, at + '.inputs', {min: 1, max: 1})
  const min = visualNumber(node.min, at + '.min', {min: -1e9, max: 1e9})
  const max = visualNumber(node.max, at + '.max', {min: -1e9, max: 1e9})
  if (min > max) visualInvalid(at)
  return inputs
}
function visualNodeRange(node, at) {
  const inputs = visualNodeInputs(node.inputs, at + '.inputs', {min: 1, max: 1})
  visualNumber(node.min, at + '.min', {min: -1e9, max: 1e9})
  visualNumber(node.max, at + '.max', {min: -1e9, max: 1e9})
  visualNumber(node.outMin, at + '.outMin', {min: -1e9, max: 1e9})
  visualNumber(node.outMax, at + '.outMax', {min: -1e9, max: 1e9})
  return inputs
}
function visualNodeOperation(node, at, op) {
  const arity = visualNodeArities[op] ?? 2
  return visualNodeInputs(node.inputs, at + '.inputs', {min: arity, max: arity})
}
function visualNodeDefinition(node, op, context) {
  if (op === 'const') return visualNodeConst(node, context.at)
  if (op === 'param') return visualNodeParam(node, context.at, context.params)
  if (op === 'input') return visualNodeInput(node, context.at, context.required)
  if (op === 'seededRandom') return visualNodeSeed(node, context.at)
  if (op === 'clamp') return visualNodeClamp(node, context.at)
  if (op === 'range') return visualNodeRange(node, context.at)
  return visualNodeOperation(node, context.at, op)
}
function visualNodeReferences(definitions, field) {
  for (const inputs of definitions.values()) {
    for (const input of inputs) if (!definitions.has(input)) visualInvalid(field, 'Unknown visual node reference')
  }
}
function visualNodeDepth(definitions, field) {
  const status = new Map()
  const depth = new Map()
  const visit = id => {
    const current = status.get(id)
    if (current === 1) visualInvalid(field, 'Visual node reference cycle')
    if (current === 2) return depth.get(id)
    status.set(id, 1)
    let value = 1
    for (const input of definitions.get(id)) value = Math.max(value, visit(input) + 1)
    if (value > VISUAL.limits.depth) visualInvalid(field, 'Visual node depth limit exceeded')
    status.set(id, 2)
    depth.set(id, value)
    return value
  }
  for (const id of definitions.keys()) visit(id)
}
function visualNodeList(value, field, options) {
  const ids = new Set()
  if (value === undefined) return ids
  const list = visualArray(value, field, VISUAL.limits.nodes)
  const definitions = new Map()
  for (let index = 0; index < list.length; index++) {
    const at = field + '[' + index + ']'
    if (!plain(list[index])) visualInvalid(at)
    const raw = list[index]
    const op = visualChoice(raw.op, at + '.op', visualNodeOpSet)
    const requiredFields = visualNodeFields[op] ?? ['id', 'op', 'inputs']
    const node = visualRecord(raw, at, {required: requiredFields})
    const id = visualLocalId(node.id, at + '.id')
    if (ids.has(id)) visualInvalid(at + '.id')
    ids.add(id)
    definitions.set(id, visualNodeDefinition(node, op, {at, params: options.params, required: options.required}))
  }
  visualNodeReferences(definitions, field)
  visualNodeDepth(definitions, field)
  return ids
}
const visualPathFields = {
  line: ['from', 'to'],
  polyline: ['points'],
  arc: ['center', 'radius', 'startAngle', 'endAngle'],
  circle: ['center', 'radius'],
  ellipse: ['center', 'radiusX', 'radiusY'],
  rect: ['x', 'y', 'width', 'height'],
  cubic: ['from', 'control1', 'control2', 'to'],
  quadratic: ['from', 'control', 'to']
}
function visualPathLine(item, at) {
  visualPoint(item.from, at + '.from')
  visualPoint(item.to, at + '.to')
}
function visualPathPolyline(item, at) {
  visualArray(item.points, at + '.points', {min: 2, max: VISUAL.limits.pathPoints}).forEach((point, position) => visualPoint(point, at + '.points[' + position + ']'))
}
function visualPathArc(item, at) {
  visualPoint(item.center, at + '.center')
  visualNumber(item.radius, at + '.radius', {min: 0, max: 10000})
  visualNumber(item.startAngle, at + '.startAngle', {min: -3600, max: 3600})
  visualNumber(item.endAngle, at + '.endAngle', {min: -3600, max: 3600})
  if (item.clockwise !== undefined) visualBoolean(item.clockwise, at + '.clockwise')
}
function visualPathCircle(item, at) {
  visualPoint(item.center, at + '.center')
  visualNumber(item.radius, at + '.radius', {min: 0, max: 10000})
}
function visualPathEllipse(item, at) {
  visualPoint(item.center, at + '.center')
  visualNumber(item.radiusX, at + '.radiusX', {min: 0, max: 10000})
  visualNumber(item.radiusY, at + '.radiusY', {min: 0, max: 10000})
}
function visualPathRect(item, at) {
  visualNumber(item.x, at + '.x', {min: -10000, max: 10000})
  visualNumber(item.y, at + '.y', {min: -10000, max: 10000})
  visualNumber(item.width, at + '.width', {min: 0, max: 10000})
  visualNumber(item.height, at + '.height', {min: 0, max: 10000})
}
function visualPathCubic(item, at) {
  visualPoint(item.from, at + '.from')
  visualPoint(item.control1, at + '.control1')
  visualPoint(item.control2, at + '.control2')
  visualPoint(item.to, at + '.to')
}
function visualPathQuadratic(item, at) {
  visualPoint(item.from, at + '.from')
  visualPoint(item.control, at + '.control')
  visualPoint(item.to, at + '.to')
}
const visualPathValidators = {
  line: visualPathLine,
  polyline: visualPathPolyline,
  arc: visualPathArc,
  circle: visualPathCircle,
  ellipse: visualPathEllipse,
  rect: visualPathRect,
  cubic: visualPathCubic,
  quadratic: visualPathQuadratic
}
function visualPaths(value, field) {
  const ids = new Set()
  if (value === undefined) return ids
  const list = visualArray(value, field, VISUAL.limits.paths)
  for (let index = 0; index < list.length; index++) {
    const at = field + '[' + index + ']'
    if (!plain(list[index])) visualInvalid(at)
    const raw = list[index]
    const kind = visualChoice(raw.kind, at + '.kind', visualPathKindSet)
    const required = ['id', 'kind', ...visualPathFields[kind]]
    const item = visualRecord(raw, at, {required, optional: kind === 'arc' ? ['clockwise'] : []})
    const id = visualLocalId(item.id, at + '.id')
    if (ids.has(id)) visualInvalid(at + '.id')
    ids.add(id)
    visualPathValidators[kind](item, at)
  }
  return ids
}
function visualStops(value, field) {
  const stops = visualArray(value, field, {min: 2, max: VISUAL.limits.gradientStops})
  let previous = -Infinity
  stops.forEach((entry, index) => {
    const at = field + '[' + index + ']'
    const stop = visualRecord(entry, at, {required: ['at', 'color']})
    const offset = visualNumber(stop.at, at + '.at', {min: 0, max: 1})
    if (offset < previous) visualInvalid(at + '.at')
    previous = offset
    visualColor(stop.color, at + '.color')
  })
}
const visualMaskFields = {
  rect: ['id', 'kind', 'x', 'y', 'width', 'height'],
  ellipse: ['id', 'kind', 'x', 'y', 'width', 'height'],
  path: ['id', 'kind', 'path'],
  'linear-gradient': ['id', 'kind', 'from', 'to', 'stops'],
  'radial-gradient': ['id', 'kind', 'center', 'radius', 'stops']
}
function visualMaskPath(item, at, pathIds) {
  const path = visualLocalId(item.path, at + '.path')
  if (!pathIds.has(path)) visualInvalid(at + '.path')
  if (item.fillRule !== undefined) visualChoice(item.fillRule, at + '.fillRule', ['nonzero', 'evenodd'])
}
function visualMaskLinearGradient(item, at) {
  visualPoint(item.from, at + '.from')
  visualPoint(item.to, at + '.to')
  visualStops(item.stops, at + '.stops')
}
function visualMaskRadialGradient(item, at) {
  visualPoint(item.center, at + '.center')
  visualNumber(item.radius, at + '.radius', {min: 0, max: 10000})
  visualStops(item.stops, at + '.stops')
}
const visualMaskValidators = {
  rect: visualPathRect,
  ellipse: visualPathRect,
  path: visualMaskPath,
  'linear-gradient': visualMaskLinearGradient,
  'radial-gradient': visualMaskRadialGradient
}
function visualMasks(value, field, pathIds) {
  const ids = new Set()
  if (value === undefined) return ids
  const list = visualArray(value, field, VISUAL.limits.masks)
  for (let index = 0; index < list.length; index++) {
    const at = field + '[' + index + ']'
    if (!plain(list[index])) visualInvalid(at)
    const raw = list[index]
    const kind = visualChoice(raw.kind, at + '.kind', visualMaskKindSet)
    const item = visualRecord(raw, at, {
      required: visualMaskFields[kind],
      optional: kind === 'path' ? ['fillRule'] : []
    })
    const id = visualLocalId(item.id, at + '.id')
    if (ids.has(id)) visualInvalid(at + '.id')
    ids.add(id)
    visualMaskValidators[kind](item, at, pathIds)
  }
  return ids
}
function visualStates(value, field, required) {
  if (value === undefined) return
  const item = visualRecord(value, field, {required: ['initial', 'states', 'transitions']})
  const initial = visualLocalId(item.initial, field + '.initial')
  const names = visualArray(item.states, field + '.states', {min: 1, max: VISUAL.limits.states}).map((entry, index) => visualLocalId(entry, field + '.states[' + index + ']'))
  if (new Set(names).size !== names.length || !names.includes(initial)) visualInvalid(field + '.states')
  const transitions = visualArray(item.transitions, field + '.transitions', VISUAL.limits.transitions)
  transitions.forEach((entry, index) => {
    const at = field + '.transitions[' + index + ']'
    const transition = visualRecord(entry, at, {required: ['from', 'to', 'on']})
    for (const key of ['from', 'to']) {
      const name = visualLocalId(transition[key], at + '.' + key)
      if (!names.includes(name)) visualInvalid(at + '.' + key)
    }
    visualChoice(transition.on, at + '.on', visualStateEventSet)
  })
  required.add('visual.states')
}
function visualActionParams(meta, value, field) {
  if (meta.type === 'number') {
    const number = visualNumber(value, field)
    if ((meta.min !== undefined && number < meta.min) || (meta.max !== undefined && number > meta.max)) visualInvalid(field)
  } else if (meta.type === 'enum') {
    if (typeof value !== 'string' || !meta.values?.includes(value)) visualInvalid(field)
  } else if (meta.type === 'boolean') {
    visualBoolean(value, field)
  } else visualInvalid(field)
}
const visualGestureCapabilities = {
  rotation: 'input.gesture',
  drag: 'input.gesture',
  tap: 'input.pointer',
  press: 'input.pointer',
  wheel: 'input.wheel',
  key: 'input.keyboard'
}
function visualGestureCapability(kind) {
  return visualGestureCapabilities[kind] ?? 'input.gesture'
}
function visualGestureDetails(gesture, field) {
  if (gesture.axis !== undefined) visualChoice(gesture.axis, field + '.axis', visualGestureAxisSet)
  if (gesture.deadzone !== undefined) visualNumber(gesture.deadzone, field + '.deadzone', {min: 0, max: 0.5})
  if (gesture.thresholdPx !== undefined) visualNumber(gesture.thresholdPx, field + '.thresholdPx', {min: 0, max: 512})
  if (gesture.continuous !== undefined) visualBoolean(gesture.continuous, field + '.continuous')
}
function visualActionPermission(options) {
  const permission = options.manifest.permissions?.find(entry => entry.name === options.name && entry.required !== false)
  if (!permission) visualInvalid(options.field, 'Action permission is not declared')
  if (permission.platforms && !options.platforms.every(platform => permission.platforms?.includes(platform))) visualInvalid(options.field, 'Action permission is not available on this platform')
}
function visualMappingRange(value, bounds, field) {
  if ((bounds.min !== undefined && value < bounds.min) || (bounds.max !== undefined && value > bounds.max)) visualInvalid(field, 'Action parameter is out of range')
}
function visualGestureMapping(value, field, bounds) {
  const mapping = visualRecord(value, field, {
    required: ['input', 'inMin', 'inMax', 'outMin', 'outMax'],
    optional: ['clamp', 'deadzone', 'step']
  })
  visualChoice(mapping.input, field + '.input', visualGestureInputSet)
  const inMin = visualNumber(mapping.inMin, field + '.inMin')
  const inMax = visualNumber(mapping.inMax, field + '.inMax')
  if (inMin >= inMax) visualInvalid(field)
  const outMin = visualNumber(mapping.outMin, field + '.outMin')
  const outMax = visualNumber(mapping.outMax, field + '.outMax')
  visualMappingRange(outMin, bounds, field)
  visualMappingRange(outMax, bounds, field)
  if (mapping.clamp !== undefined) visualBoolean(mapping.clamp, field + '.clamp')
  if (mapping.deadzone !== undefined) visualNumber(mapping.deadzone, field + '.deadzone', {min: 0, max: 0.5})
  if (mapping.step !== undefined) visualNumber(mapping.step, field + '.step', {min: 1e-9, max: 1e9})
}
function visualGestureActionValue(binding, field, meta) {
  const hasMapping = binding.mapping !== undefined
  const hasValue = binding.value !== undefined
  if (!meta.param) {
    if (hasMapping || hasValue) visualInvalid(field)
    return
  }
  if (hasMapping && hasValue) visualInvalid(field)
  if (hasMapping) {
    if (meta.param.type !== 'number') visualInvalid(field + '.mapping')
    visualGestureMapping(binding.mapping, field + '.mapping', meta.param)
    return
  }
  if (hasValue) {
    visualActionParams(meta.param, binding.value, field + '.value')
    return
  }
  visualInvalid(field, 'Visual action requires a parameter')
}
function visualGestureBinding(value, field, options) {
  const binding = visualRecord(value, field, {required: ['event', 'action'], optional: ['mapping', 'value']})
  visualChoice(binding.event, field + '.event', visualGestureEventSet)
  const actionName = visualText(binding.action, field + '.action', 96)
  const meta = visualActionMap.get(actionName)
  if (!meta) visualInvalid(field + '.action', 'Unknown visual action')
  if (meta.capability) options.required.add(meta.capability)
  if (meta.permission) visualActionPermission({manifest: options.manifest, platforms: options.platforms, name: meta.permission, field: field + '.action'})
  visualGestureActionValue(binding, field, meta)
}
function visualGesture(value, field, options) {
  const gesture = visualRecord(value, field, {
    required: ['id', 'kind', 'bindings'],
    optional: ['axis', 'deadzone', 'thresholdPx', 'continuous']
  })
  const id = visualLocalId(gesture.id, field + '.id')
  if (options.ids.has(id)) visualInvalid(field + '.id')
  options.ids.add(id)
  const kind = visualChoice(gesture.kind, field + '.kind', visualGestureKindSet)
  visualGestureDetails(gesture, field)
  options.required.add('visual.gestures')
  options.required.add(visualGestureCapability(kind))
  const bindings = visualArray(gesture.bindings, field + '.bindings', {min: 1, max: VISUAL.limits.bindings})
  for (let index = 0; index < bindings.length; index++) {
    visualGestureBinding(bindings[index], field + '.bindings[' + index + ']', {
      manifest: options.manifest,
      platforms: options.platforms,
      required: options.required
    })
  }
}
function visualGestures(value, field, options) {
  if (value === undefined) return
  const list = visualArray(value, field, VISUAL.limits.gestures)
  const ids = new Set()
  for (let index = 0; index < list.length; index++) {
    visualGesture(list[index], field + '[' + index + ']', {
      ids,
      manifest: options.manifest,
      platforms: options.platforms,
      required: options.required
    })
  }
}
function visualRef(value, field, options) {
  const textValue = visualText(value, field, 200)
  const parts = textValue.split('/')
  if (parts.length !== 3) visualInvalid(field)
  const [namespace, category, id] = parts
  const allowHost = options.allowHost ?? true
  if (namespace === 'host') {
    if (!allowHost || !visualHostCategorySet.has(category) || !visualHostControlSet.has(id)) visualInvalid(field, 'Unknown host visual reference')
    return
  }
  if (!localId(id) || !visualPluginName(namespace) || !visualCategorySet.has(category)) visualInvalid(field)
  if (!options.categories.includes(category)) visualInvalid(field)
  if (namespace === options.manifest.id) {
    const section = options.manifest.contributes?.[category]
    const declared = Array.isArray(section) && section.some(item => plain(item) && item.id === id)
    if (!declared) visualInvalid(field, 'Unresolved local visual reference')
    return
  }
  if (!options.manifest.dependencies?.some(dependency => dependency.id === namespace)) visualInvalid(field, 'Undeclared visual dependency')
}
const visualTreeGeometry = ['id', 'grow', 'width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight', 'safeArea', 'clip']
const visualTreeContainer = ['gap', 'padding', 'align', 'justify', 'wrap', 'columns', 'minColumnWidth', 'children']
const visualTreeAllowed = {
  row: ['type', ...visualTreeGeometry, ...visualTreeContainer],
  column: ['type', ...visualTreeGeometry, ...visualTreeContainer],
  stack: ['type', ...visualTreeGeometry, ...visualTreeContainer],
  grid: ['type', ...visualTreeGeometry, ...visualTreeContainer],
  absolute: ['type', ...visualTreeGeometry, 'children', 'anchor'],
  region: ['type', ...visualTreeGeometry, 'accept', 'optional', 'requiredAction', 'hidden', 'children'],
  component: ['type', ...visualTreeGeometry, 'ref', 'params'],
  widget: ['type', ...visualTreeGeometry, 'ref', 'params'],
  space: ['type', ...visualTreeGeometry],
  canvas: ['type', ...visualTreeGeometry, 'children']
}
const visualTreeAlwaysChildren = new Set(['row', 'column', 'stack', 'grid', 'absolute'])
const visualTreeOptionalChildren = new Set(['component', 'widget', 'region', 'canvas'])
function visualTreeRequired(type) {
  if (type === 'region') return ['type', 'id', 'accept']
  if (type === 'component' || type === 'widget') return ['type', 'ref']
  return ['type']
}
function visualTreeNodeId(node, field, options) {
  if (node.id === undefined) return
  const id = visualRegionId(node.id, field + '.id')
  if (options.state.ids.has(id)) visualInvalid(field + '.id')
  options.state.ids.add(id)
  if (options.type === 'region') {
    if (options.state.regions.has(id)) visualInvalid(field + '.id')
    options.state.regions.add(id)
  }
}
function visualTreeSize(node, field) {
  if (node.grow !== undefined) visualNumber(node.grow, field + '.grow', {min: 0, max: 12})
  for (const key of ['width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight']) {
    if (node[key] !== undefined) visualInteger(node[key], field + '.' + key, {min: 0, max: 10000})
  }
  if (typeof node.minWidth === 'number' && typeof node.maxWidth === 'number' && node.minWidth > node.maxWidth) visualInvalid(field)
  if (typeof node.minHeight === 'number' && typeof node.maxHeight === 'number' && node.minHeight > node.maxHeight) visualInvalid(field)
  if (node.safeArea !== undefined) visualBoolean(node.safeArea, field + '.safeArea')
  if (node.clip !== undefined) visualBoolean(node.clip, field + '.clip')
}
function visualSpacing(value, field) {
  if (typeof value === 'string') visualChoice(value, field, ['none', 'small', 'medium', 'large'])
  else visualNumber(value, field, {min: 0, max: 256})
}
function visualTreeLayout(node, type, field) {
  if (node.gap !== undefined) visualSpacing(node.gap, field + '.gap')
  if (node.padding !== undefined) visualSpacing(node.padding, field + '.padding')
  if (node.align !== undefined) visualChoice(node.align, field + '.align', ['start', 'center', 'end', 'stretch'])
  if (node.justify !== undefined) visualChoice(node.justify, field + '.justify', ['start', 'center', 'end', 'between'])
  if (node.wrap !== undefined) visualBoolean(node.wrap, field + '.wrap')
  if (node.columns !== undefined) visualInteger(node.columns, field + '.columns', {min: 1, max: 12})
  if (node.minColumnWidth !== undefined) visualInteger(node.minColumnWidth, field + '.minColumnWidth', {min: 80, max: 600})
  if (type === 'absolute' && node.anchor !== undefined) visualChoice(node.anchor, field + '.anchor', ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'])
}
function visualTreeRegion(node, field) {
  if (typeof node.accept === 'string') visualChoice(node.accept, field + '.accept', visualRoleSet)
  else {
    const accepts = visualArray(node.accept, field + '.accept', {min: 1, max: 8})
    const seen = new Set()
    accepts.forEach((entry, index) => {
      const roleName = visualChoice(entry, field + '.accept[' + index + ']', visualRoleSet)
      if (seen.has(roleName)) visualInvalid(field + '.accept')
      seen.add(roleName)
    })
  }
  if (node.optional !== undefined) visualBoolean(node.optional, field + '.optional')
  if (node.requiredAction !== undefined) visualChoice(node.requiredAction, field + '.requiredAction', visualHostControlSet)
  if (node.hidden !== undefined) {
    visualBoolean(node.hidden, field + '.hidden')
    if (node.hidden === true && node.requiredAction !== undefined) visualInvalid(field + '.hidden')
  }
}
function visualTreeComponent(node, field, manifest) {
  visualRef(node.ref, field + '.ref', {manifest, categories: ['widgets', 'effects']})
  if (node.params !== undefined) visualScalarMap(node.params, field + '.params', VISUAL.limits.presetEntries)
}
function visualTreeNeedsChildren(type, node) {
  if (visualTreeAlwaysChildren.has(type)) return true
  return visualTreeOptionalChildren.has(type) && node.children !== undefined
}
function visualTreeChildren(value, field, context) {
  const children = visualArray(value, field, VISUAL.limits.layoutNodes)
  children.forEach((child, index) => visualTree(child, field + '[' + index + ']', {...context, depth: context.depth + 1}))
}
function visualTree(value, field, context) {
  if (context.depth > VISUAL.limits.depth) visualInvalid(field, 'Visual tree depth limit exceeded')
  context.state.count++
  if (context.state.count > VISUAL.limits.layoutNodes) visualInvalid(field, 'Visual layout node limit exceeded')
  if (!plain(value)) visualInvalid(field)
  const raw = value
  const type = visualChoice(raw.type, field + '.type', visualLayoutNodeSet)
  const required = visualTreeRequired(type)
  const node = visualRecord(raw, field, {
    required,
    optional: visualTreeAllowed[type].filter(key => !required.includes(key))
  })
  visualTreeNodeId(node, field, {state: context.state, type})
  visualTreeSize(node, field)
  visualTreeLayout(node, type, field)
  if (type === 'region') visualTreeRegion(node, field)
  if (type === 'component' || type === 'widget') visualTreeComponent(node, field, context.manifest)
  if (visualTreeNeedsChildren(type, node)) visualTreeChildren(node.children, field + '.children', context)
}
const visualTrackSourcePrefixes = new Set(['source', 'destination', 'target', 'region', 'self'])
const visualTrackPoolFields = {node: 'nodes', path: 'paths', mask: 'masks'}
function visualTrackTarget(value, field, pools) {
  const target = visualText(value, field, 96)
  const segments = target.split('.')
  if (segments.length > 3 || !segments.every(segment => localId(segment))) visualInvalid(field)
  if (visualRoleSet.has(target)) return
  if (segments.length !== 2) visualInvalid(field)
  const [prefix, id] = segments
  if (visualTrackSourcePrefixes.has(prefix)) return
  const pool = visualTrackPoolFields[prefix]
  if (!pool || !pools[pool].has(id)) visualInvalid(field)
}
function visualTrackKeys(value, field, spec) {
  const keys = visualArray(value, field, {min: 1, max: VISUAL.limits.keyframes})
  let previous = -Infinity
  keys.forEach((entry, position) => {
    const at = field + '[' + position + ']'
    const pair = visualArray(entry, at, {min: 2, max: 2})
    const time = visualNumber(pair[0], at + '[0]', {min: 0, max: 1})
    if (time < previous) visualInvalid(at + '[0]')
    previous = time
    if (spec.kind === 'color') visualColor(pair[1], at + '[1]')
    else visualNumber(pair[1], at + '[1]', {min: spec.min, max: spec.max})
  })
}
function visualTrackOptions(track, at, trackIds) {
  if (track.id !== undefined) {
    const id = visualLocalId(track.id, at + '.id')
    if (trackIds.has(id)) visualInvalid(at + '.id')
    trackIds.add(id)
  }
  if (track.easing !== undefined) visualChoice(track.easing, at + '.easing', visualEasingSet)
  if (track.mode !== undefined) visualChoice(track.mode, at + '.mode', ['continuous', 'discrete'])
  if (track.offset !== undefined) visualNumber(track.offset, at + '.offset', {min: -1, max: 1})
  if (track.stagger !== undefined) visualNumber(track.stagger, at + '.stagger', {min: -1, max: 1})
  if (track.repeat !== undefined) visualInteger(track.repeat, at + '.repeat', {min: 0, max: 1000})
  if (track.direction !== undefined) visualChoice(track.direction, at + '.direction', ['forward', 'reverse', 'alternate'])
}
function visualTracks(value, field, options) {
  const list = visualArray(value, field, VISUAL.limits.tracks)
  if (list.length) options.required.add('visual.keyframes')
  const trackIds = new Set()
  for (let index = 0; index < list.length; index++) {
    const at = field + '[' + index + ']'
    const track = visualRecord(list[index], at, {
      required: ['target', 'property', 'keys'],
      optional: ['id', 'easing', 'mode', 'offset', 'stagger', 'repeat', 'direction']
    })
    visualTrackTarget(track.target, at + '.target', options)
    const property = visualChoice(track.property, at + '.property', visualPropertySet)
    const spec = visualPropertyMap.get(property)
    visualTrackKeys(track.keys, at + '.keys', spec)
    visualTrackOptions(track, at, trackIds)
  }
}
const visualDocumentFields = {
  effects: {
    required: ['schema', 'match', 'driver', 'tracks'],
    optional: ['capabilities', 'platforms', 'params', 'nodes', 'paths', 'masks', 'states', 'gestures', 'fallback', 'drawing']
  },
  widgets: {
    required: ['schema', 'accessibleName', 'root'],
    optional: ['capabilities', 'platforms', 'surface', 'surfaces', 'regions', 'minSize', 'idealSize', 'focusable', 'params', 'gestures']
  },
  layouts: {
    required: ['schema', 'surface', 'root'],
    optional: ['capabilities', 'platforms', 'breakpoints', 'presentation']
  },
  presets: {
    required: ['schema'],
    optional: ['capabilities', 'platforms', 'layout', 'bindings', 'params', 'variants', 'options']
  }
}
function visualEffectMatch(value, field) {
  const match = visualRecord(value, field, {required: ['role'], optional: ['intent', 'surface', 'region']})
  visualChoice(match.role, field + '.role', visualRoleSet)
  if (match.intent !== undefined) visualChoice(match.intent, field + '.intent', visualIntentSet)
  if (match.surface !== undefined) visualChoice(match.surface, field + '.surface', visualSurfaceSet)
  if (match.region !== undefined) visualRegionId(match.region, field + '.region')
}
function visualEffectDriver(value, field, required) {
  const driver = visualChoice(value, field, visualDriverSet)
  const input = visualInputMap.get(driver)
  if (!input) visualInvalid(field)
  required.add(input.capability)
}
function visualDrawingTarget(value, field, paths) {
  const target = visualText(value, field, 96)
  const segments = target.split('.')
  if (segments.length > 3 || !segments.every(segment => localId(segment))) visualInvalid(field)
  if (visualRoleSet.has(target)) return
  if (segments.length !== 2) visualInvalid(field)
  const [prefix, id] = segments
  if (prefix === 'path') {
    if (!paths.has(id)) visualInvalid(field)
    return
  }
  if (!['source', 'destination', 'target', 'region', 'self'].includes(prefix)) visualInvalid(field)
}
const visualDrawingLayerSpecs = {
  rect: {required: ['id', 'kind', 'x', 'y', 'width', 'height'], optional: ['target', 'color', 'opacity', 'z', 'radius', 'stroke', 'strokeWidth']},
  ellipse: {required: ['id', 'kind', 'x', 'y', 'width', 'height'], optional: ['target', 'color', 'opacity', 'z', 'stroke', 'strokeWidth']},
  path: {required: ['id', 'kind', 'path'], optional: ['target', 'color', 'opacity', 'z', 'strokeWidth', 'stroke']},
  bars: {required: ['id', 'kind', 'x', 'y', 'width', 'height', 'count'], optional: ['target', 'color', 'opacity', 'z', 'gap']},
  particles: {required: ['id', 'kind', 'x', 'y', 'width', 'height', 'count', 'seed'], optional: ['target', 'color', 'opacity', 'z', 'size']}
}
const visualDrawingNumericFields = [
  ['opacity', 0, 1],
  ['z', -1000, 1000],
  ['radius', 0, 10000],
  ['strokeWidth', 0, 256],
  ['gap', 0, 1],
  ['size', 0, 100]
]
function visualDrawingLayerFields(layer, at, options) {
  const {kind, paths, required} = options
  if (layer.target !== undefined) visualDrawingTarget(layer.target, at + '.target', paths)
  if (kind === 'path') {
    const path = visualLocalId(layer.path, at + '.path')
    if (!paths.has(path)) visualInvalid(at + '.path')
  } else {
    visualNumber(layer.x, at + '.x', {min: -10000, max: 10000})
    visualNumber(layer.y, at + '.y', {min: -10000, max: 10000})
    visualNumber(layer.width, at + '.width', {min: 0, max: 10000})
    visualNumber(layer.height, at + '.height', {min: 0, max: 10000})
    if (kind === 'bars') {
      visualInteger(layer.count, at + '.count', {min: 1, max: VISUAL.drawing.limits.bars})
      required.add('audio.bands')
    } else if (kind === 'particles') {
      visualInteger(layer.count, at + '.count', {min: 1, max: VISUAL.drawing.limits.instances})
      visualInteger(layer.seed, at + '.seed', {min: 0, max: 2147483647})
    }
  }
  if (layer.color !== undefined) visualColor(layer.color, at + '.color')
  if (layer.stroke !== undefined) visualColor(layer.stroke, at + '.stroke')
  for (const [key, min, max] of visualDrawingNumericFields) {
    if (layer[key] !== undefined) visualNumber(layer[key], at + '.' + key, {min, max})
  }
}
function visualValidateDrawing(value, field, options) {
  if (value === undefined) return
  const drawing = visualRecord(value, field, {required: ['backend', 'layers']})
  const backend = visualChoice(drawing.backend, field + '.backend', VISUAL.drawing.backends)
  options.required.add(backend === 'canvas2d' || backend === 'auto' ? 'render.canvas2d' : 'render.webgl2')
  const layers = visualArray(drawing.layers, field + '.layers', {min: 1, max: VISUAL.drawing.limits.layers})
  const ids = new Set()
  layers.forEach((entry, index) => {
    const at = field + '.layers[' + index + ']'
    if (!plain(entry)) visualInvalid(at)
    const raw = entry
    const kind = visualChoice(raw.kind, at + '.kind', VISUAL.drawing.layerKinds)
    const layer = visualRecord(raw, at, visualDrawingLayerSpecs[kind])
    const id = visualLocalId(layer.id, at + '.id')
    if (ids.has(id)) visualInvalid(at + '.id')
    ids.add(id)
    visualDrawingLayerFields(layer, at, {kind, paths: options.paths, required: options.required})
  })
}
function visualValidateEffects(context) {
  const {item, category, manifest, platforms, required} = context
  required.add('visual.keyframes')
  visualEffectMatch(item.match, category + '.match')
  visualEffectDriver(item.driver, category + '.driver', required)
  if (item.fallback !== undefined) visualChoice(item.fallback, category + '.fallback', ['host', 'none'])
  const params = visualParams(item.params, category + '.params')
  const nodes = visualNodeList(item.nodes, category + '.nodes', {params, required})
  const paths = visualPaths(item.paths, category + '.paths')
  if (paths.size) required.add('visual.paths')
  visualValidateDrawing(item.drawing, category + '.drawing', {paths, required})
  const masks = visualMasks(item.masks, category + '.masks', paths)
  if (masks.size) required.add('visual.masks')
  visualStates(item.states, category + '.states', required)
  if (item.tracks === undefined) visualInvalid(category + '.tracks')
  visualTracks(item.tracks, category + '.tracks', {required, nodes, paths, masks})
  visualGestures(item.gestures, category + '.gestures', {manifest, platforms, required})
}
function visualWidgetSurfaces(surface, surfaces, category) {
  const result = []
  if (surface !== undefined) result.push(visualChoice(surface, category + '.surface', visualSurfaceSet))
  if (surfaces !== undefined) {
    const list = visualArray(surfaces, category + '.surfaces', {min: 1, max: visualSurfaceSet.size})
    const seen = new Set()
    list.forEach((entry, index) => {
      const value = visualChoice(entry, category + '.surfaces[' + index + ']', visualSurfaceSet)
      if (seen.has(value)) visualInvalid(category + '.surfaces')
      seen.add(value)
      result.push(value)
    })
  }
  if (!result.length || new Set(result).size !== result.length) visualInvalid(category + '.surface')
}
function visualWidgetRegions(value, category) {
  if (value === undefined) return
  const seen = new Set()
  visualArray(value, category + '.regions', {min: 1, max: 16}).forEach((entry, index) => {
    const region = visualRegionId(entry, category + '.regions[' + index + ']')
    if (seen.has(region)) visualInvalid(category + '.regions')
    seen.add(region)
  })
}
function visualWidgetSize(value, field) {
  const box = visualRecord(value, field, {required: ['width', 'height']})
  return {
    width: visualInteger(box.width, field + '.width', {min: 1, max: 4096}),
    height: visualInteger(box.height, field + '.height', {min: 1, max: 4096})
  }
}
function visualWidgetSizes(item, category) {
  const min = item.minSize === undefined ? undefined : visualWidgetSize(item.minSize, category + '.minSize')
  const ideal = item.idealSize === undefined ? undefined : visualWidgetSize(item.idealSize, category + '.idealSize')
  if (min && ideal && (ideal.width < min.width || ideal.height < min.height)) visualInvalid(category + '.idealSize')
}
function visualValidateWidgets(context) {
  const {item, category, manifest, platforms, required} = context
  required.add('visual.widgets')
  required.add('visual.layout')
  visualWidgetSurfaces(item.surface, item.surfaces, category)
  visualWidgetRegions(item.regions, category)
  visualWidgetSizes(item, category)
  if (item.focusable !== undefined) visualBoolean(item.focusable, category + '.focusable')
  visualText(item.accessibleName, category + '.accessibleName', 160)
  visualParams(item.params, category + '.params')
  const state = {count: 0, ids: new Set(), regions: new Set()}
  visualTree(item.root, category + '.root', {manifest, state, depth: 1})
  visualGestures(item.gestures, category + '.gestures', {manifest, platforms, required})
}
function visualLayoutBreakpoints(value, category, options) {
  if (value === undefined) return
  const seen = new Set()
  visualArray(value, category + '.breakpoints', {min: 1, max: VISUAL.limits.breakpoints}).forEach((entry, index) => {
    const at = category + '.breakpoints[' + index + ']'
    const point = visualRecord(entry, at, {required: ['minWidth', 'root'], optional: ['maxWidth']})
    const minWidth = visualInteger(point.minWidth, at + '.minWidth', {min: 0, max: 10000})
    if (seen.has(minWidth)) visualInvalid(at + '.minWidth')
    seen.add(minWidth)
    if (point.maxWidth !== undefined && visualInteger(point.maxWidth, at + '.maxWidth', {min: minWidth, max: 10000}) < minWidth) visualInvalid(at + '.maxWidth')
    visualTree(point.root, at + '.root', {manifest: options.manifest, state: options.state, depth: 1})
  })
}
// Values are a bounded language. No URLs, escapes, selectors, arbitrary
// variables, at-rules or declarations can be provided by a layout.
function validPartValue(value) {
  if (typeof value !== 'string' || !value.length || value.length > 384 || /[^a-zA-Z0-9 #.,%()+*/-]/.test(value) || value.includes('/*')) return false
  if (/\b(fixed|sticky|revert|inherit|unset|initial)\b/i.test(value)) return false
  return validPresentationTokens(value)
}
function validPresentationTokens(value) {
  const spec = VISUAL.presentation
  let depth = 0
  for (const match of value.matchAll(/--[a-zA-Z0-9-]+|[a-zA-Z-][a-zA-Z0-9-]* *|[()]/g)) {
    const word = match[0].trim()
    if (word !== '(' && word !== ')' && !word.startsWith('--') && value[match.index + match[0].length] !== '(') continue
    if (word === '(') {
      if (++depth > 5) return false
    } else if (word === ')') {
      if (--depth < 0) return false
    } else if (!(word.startsWith('--') ? spec.tokens : spec.functions).some(v => v === word)) return false
  }
  return depth === 0
}
function presentationId(v) {
  if (typeof v !== 'string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(v)) visualInvalid('presentation.id')
}
function validatePresentationRule(raw) {
  const spec = VISUAL.presentation
  const rule = visualRecord(raw, 'rule', {required: ['part', 'set'], optional: ['node', 'shape', 'minWidth', 'maxHeight']})
  visualChoice(rule.part, 'part', spec.parts)
  if (rule.node !== undefined) presentationId(rule.node)
  if (rule.shape !== undefined) presentationId(rule.shape)
  for (const k of ['minWidth', 'maxHeight']) if (rule[k] !== undefined) visualInteger(rule[k], k, {min: 1, max: 10000})
  const set = visualRecord(rule.set, 'set', {required: [], optional: spec.properties})
  if (rule.part === 'node' && rule.node === undefined) visualInvalid('presentation.node')
  if (rule.part === 'surface' && (rule.node !== undefined || rule.shape !== undefined || Object.keys(set).some(k => k !== 'background' && k !== 'color'))) visualInvalid('presentation.surface')
  if (Object.keys(set).length > 24 || !Object.values(set).every(validPartValue)) visualInvalid('presentation.set')
}
function validatePresentationNavigation(value) {
  const spec = VISUAL.presentation
  const n = visualRecord(value, 'navigation', {required: ['display', 'input', 'initial', 'pages'], optional: ['heading', 'label', 'rows', 'step', 'axis']})
  if (n.axis !== undefined) visualChoice(n.axis, 'axis', ['rotate', 'horizontal', 'vertical'])
  presentationId(n.input)
  presentationId(n.display)
  if (n.heading !== undefined) presentationId(n.heading)
  if (n.label !== undefined && (typeof n.label !== 'string' || !/^[a-zA-Z0-9 一-鿿]{1,12}$/.test(n.label))) visualInvalid('navigation.label')
  if (n.rows !== undefined) visualInteger(n.rows, 'rows', {min: 1, max: 12})
  if (n.step !== undefined) visualNumber(n.step, 'step', {min: 0.1, max: 3})
  const pages = visualRecord(n.pages, 'pages', {required: [], optional: spec.pages})
  visualChoice(n.initial, 'initial', Object.keys(pages))
  validatePageActions(pages)
}
function validatePageActions(pages) {
  const spec = VISUAL.presentation
  for (const [name, page] of Object.entries(pages)) {
    const actions = visualRecord(page, name, {required: [], optional: spec.events})
    for (const [event, target] of Object.entries(actions)) {
      if (target === 'confirm' && event === 'select' && name === 'queue') continue
      visualChoice(target, event, [...Object.keys(pages), 'back'])
    }
  }
}
export function parseLayoutPresentation(value) {
  const input = visualRecord(value, 'presentation', {required: ['rules'], optional: ['navigation']})
  for (const raw of visualArray(input.rules, 'rules', {min: 0, max: 96})) validatePresentationRule(raw)
  if (input.navigation !== undefined) validatePresentationNavigation(input.navigation)
  return value
}
function visualValidateLayouts(context) {
  const {item, category, manifest, required} = context
  required.add('visual.layout')
  visualChoice(item.surface, category + '.surface', visualSurfaceSet)
  const state = {count: 0, ids: new Set(), regions: new Set()}
  visualTree(item.root, category + '.root', {manifest, state, depth: 1})
  if (item.presentation !== undefined) {
    if (manifest.minAppVersion !== undefined && !visualVersionAtLeast(manifest.minAppVersion, '0.6.3')) visualInvalid('minAppVersion')
    const presentation = parseLayoutPresentation(item.presentation)
    if (presentation.navigation?.pages.queue) visualActionPermission({manifest, platforms: context.platforms, name: 'player.control', field: 'presentation.navigation'})
  }
  visualLayoutBreakpoints(item.breakpoints, category, {manifest, state})
}
function visualPresetLayout(value, field, manifest) {
  if (value === undefined) return false
  visualRef(value, field, {manifest, categories: ['layouts'], allowHost: false})
  return true
}
function visualPresetBindings(value, field, manifest) {
  if (!plain(value)) visualInvalid(field)
  const entries = Object.entries(value)
  if (entries.length > VISUAL.limits.presetEntries) visualInvalid(field)
  for (const [region, ref] of entries) {
    visualRegionId(region, field)
    visualRef(ref, field + '.' + region, {manifest, categories: ['effects', 'widgets']})
  }
  return entries.length > 0
}
function visualVariantPlatforms(value, field, manifest) {
  const platforms = visualArray(value, field, {min: 1, max: visualPlatformsAll.length})
  const seen = new Set()
  platforms.forEach((platform, position) => {
    const name = visualChoice(platform, field + '[' + position + ']', visualPlatformSet)
    if (seen.has(name) || !manifest.platforms?.includes(name)) visualInvalid(field)
    seen.add(name)
  })
}
function visualVariant(value, field, manifest) {
  const variant = visualRecord(value, field, {required: ['platforms'], optional: ['layout', 'bindings', 'params']})
  visualVariantPlatforms(variant.platforms, field + '.platforms', manifest)
  let selection = visualPresetLayout(variant.layout, field + '.layout', manifest)
  if (variant.bindings !== undefined && visualPresetBindings(variant.bindings, field + '.bindings', manifest)) selection = true
  if (variant.params !== undefined) {
    visualScalarMap(variant.params, field + '.params', VISUAL.limits.presetEntries)
    selection = true
  }
  if (!selection) visualInvalid(field)
}
function visualPresetVariants(value, category, manifest) {
  if (value === undefined) return
  visualArray(value, category + '.variants', {min: 1, max: VISUAL.limits.variants}).forEach((entry, index) => {
    visualVariant(entry, category + '.variants[' + index + ']', manifest)
  })
}
function visualValidatePresets(context) {
  const {item, category, manifest, required} = context
  required.add('visual.presets')
  let hasSelection = visualPresetLayout(item.layout, category + '.layout', manifest)
  if (item.bindings !== undefined && visualPresetBindings(item.bindings, category + '.bindings', manifest)) hasSelection = true
  if (item.params !== undefined) visualScalarMap(item.params, category + '.params', VISUAL.limits.presetEntries)
  visualPresetVariants(item.variants, category, manifest)
  if (item.variants !== undefined) hasSelection = true
  if (!hasSelection) visualInvalid(category)
  if (item.options !== undefined) visualValidateOptions(manifest, item, category, context.platforms, context.documents)
}
const visualOptionSpec = VISUAL.options
function visualOptionDocument(documents, reference) {
  if (!documents) return undefined
  if (documents instanceof Map) return documents.get(reference)
  if (Object.hasOwn(documents, reference)) return documents[reference]
  return undefined
}
// eslint-disable-next-line @typescript-eslint/max-params -- Option binding validation shares one manifest/category helper.
function visualOptionContributionRef(value, field, manifest, categories) {
  visualRef(value, field, {manifest, categories, allowHost: false})
  return value
}
function visualOptionInstancePath(value, field) {
  const path = visualText(value, field, visualOptionSpec.limits.pathLength)
  if (path.includes('|')) visualInvalid(field)
  const segments = path.split('/')
  if (segments.length < 1 || segments.length > visualOptionSpec.limits.pathSegments) visualInvalid(field)
  for (const segment of segments) visualRegionId(segment, field)
  return path
}
function visualOptionParamKey(value, field) {
  const key = visualLocalId(value, field)
  visualScalarKey(key, field)
  return key
}
function visualOptionLayoutTarget(value, field) {
  const target = visualText(value, field, 160)
  if (!target.startsWith('layout:') || !visualSurfaceSet.has(target.slice('layout:'.length))) visualInvalid(field)
  return target
}
function visualOptionOnStep(value, origin, step) {
  const quotient = (value - origin) / step
  return Math.abs(quotient - Math.round(quotient)) <= visualOptionSpec.stepTolerance
}
function visualOptionNumberAllowed(bounds, value) {
  if (!Number.isFinite(value)) return false
  if (bounds.min !== undefined && value < bounds.min) return false
  if (bounds.max !== undefined && value > bounds.max) return false
  return bounds.step === undefined || visualOptionOnStep(value, bounds.min ?? 0, bounds.step)
}
/** Validate the entire range so dragging cannot emit invalid CSS. */
export function visualStyleNumberAllowed(property, bounds) {
  const rules = VISUAL.options.styleNumberRules
  if (!Object.hasOwn(rules, property)) return false
  const rule = rules[property]
  if (!rule.units.includes(bounds.unit ?? 'none')) return false
  if (rule.min !== undefined && (bounds.min === undefined || bounds.min < rule.min)) return false
  if (rule.max !== undefined && (bounds.max === undefined || bounds.max > rule.max)) return false
  return !rule.integer || (Number.isInteger(bounds.min ?? 0) && Number.isInteger(bounds.step) && (bounds.default === undefined || Number.isInteger(bounds.default)))
}
function visualOptionStyleEnumValue(property, value) {
  if (!Object.hasOwn(visualOptionSpec.styleEnumRules, property)) return true
  const rule = visualOptionSpec.styleEnumRules[property]
  return rule.kind === 'values' && rule.values.includes(value)
}
// eslint-disable-next-line @typescript-eslint/max-params -- Option binding parser keeps manifest context for public ref checks.
function visualOptionBinding(raw, field, manifest, permissive = false) {
  if (!plain(raw)) visualInvalid(field)
  const typeValue = raw.type
  if (typeof typeValue !== 'string' || !visualOptionSpec.targetTypes.includes(typeValue)) visualInvalid(field + '.type')
  const type = typeValue
  const fields = {
    component: {required: ['type', 'target', 'instancePath', 'contributionRef', 'param'], categories: ['widgets']},
    effect: {required: ['type', 'target', 'instancePath', 'contributionRef', 'param'], categories: ['effects']},
    style: {required: ['type', 'target', 'instancePath', 'contributionRef', 'part', 'property'], categories: ['layouts']},
    region: {required: ['type', 'target', 'instancePath', 'contributionRef', 'region'], categories: ['layouts']}
  }
  const spec = fields[type]
  const item = visualRecord(raw, field, {required: spec.required})
  const target = visualOptionLayoutTarget(item.target, field + '.target')
  const instancePath = visualOptionInstancePath(item.instancePath, field + '.instancePath')
  let contributionRef
  if (permissive) {
    const ref = visualText(item.contributionRef, field + '.contributionRef', 200)
    const parts = ref.split('/')
    if (parts.length !== 3 || !visualPluginName(parts[0]) || !spec.categories.includes(parts[1]) || !localId(parts[2])) visualInvalid(field + '.contributionRef')
    contributionRef = ref
  } else contributionRef = visualOptionContributionRef(item.contributionRef, field + '.contributionRef', manifest, spec.categories)
  if (type === 'component' || type === 'effect') return Object.freeze({type, target, instancePath, contributionRef, param: visualOptionParamKey(item.param, field + '.param')})
  if (type === 'style') {
    return Object.freeze({
      type,
      target,
      instancePath,
      contributionRef,
      part: visualChoice(item.part, field + '.part', VISUAL.presentation.parts),
      property: visualChoice(item.property, field + '.property', VISUAL.presentation.properties)
    })
  }
  return Object.freeze({type, target, instancePath, contributionRef, region: visualRegionId(item.region, field + '.region')})
}
// eslint-disable-next-line sonarjs/cognitive-complexity, @typescript-eslint/max-params -- One bounded parser validates all option declaration fields and style compatibility.
function visualOptionDeclarationInfo(raw, field, manifest, presetPlatforms, index, permissive = false) {
  if (!plain(raw)) visualInvalid(field)
  const item = visualRecord(raw, field, {
    required: ['id', 'type', 'label', 'bindings'],
    optional: ['default', 'min', 'max', 'step', 'unit', 'values', 'valueLabels', 'maxLength', 'group', 'order', 'advanced', 'platforms', 'when']
  })
  const id = visualOptionParamKey(item.id, field + '.id')
  const type = visualChoice(item.type, field + '.type', visualParamTypeSet)
  const label = visualText(item.label, field + '.label', visualOptionSpec.limits.labelLength)
  let min
  let max
  let step
  let unit
  let values
  let valueLabels
  let maxLength
  let defaultValue
  const forbid = (...keys) => {
    for (const key of keys) if (item[key] !== undefined) visualInvalid(field + '.' + key)
  }
  if (type === 'number') {
    forbid('values', 'valueLabels', 'maxLength')
    min = visualOptionalNumber(item.min, field + '.min', {min: -1e9, max: 1e9})
    max = visualOptionalNumber(item.max, field + '.max', {min: -1e9, max: 1e9})
    if (min !== undefined && max !== undefined && min > max) visualInvalid(field)
    if (item.step !== undefined) step = visualNumber(item.step, field + '.step', {min: 1e-9, max: 1e9})
    if (item.unit !== undefined) unit = visualChoice(item.unit, field + '.unit', visualParamUnitSet)
    if (item.default !== undefined) {
      const fallback = visualNumber(item.default, field + '.default', {min: -1e9, max: 1e9})
      if (!visualOptionNumberAllowed({min, max, step}, fallback)) visualInvalid(field + '.default')
      defaultValue = fallback
    }
  } else if (type === 'color') {
    forbid('min', 'max', 'step', 'unit', 'values', 'valueLabels', 'maxLength')
    if (item.default !== undefined) defaultValue = visualColor(item.default, field + '.default')
  } else if (type === 'boolean') {
    forbid('min', 'max', 'step', 'unit', 'values', 'valueLabels', 'maxLength')
    if (item.default !== undefined) defaultValue = visualBoolean(item.default, field + '.default')
  } else if (type === 'enum') {
    forbid('min', 'max', 'step', 'unit', 'maxLength')
    values = visualArray(item.values, field + '.values', {min: 1, max: 32}).map((entry, position) => visualText(entry, field + '.values[' + position + ']', 64))
    if (new Set(values).size !== values.length) visualInvalid(field + '.values')
    if (item.default !== undefined) {
      const fallback = visualText(item.default, field + '.default', 64)
      if (!values.includes(fallback)) visualInvalid(field + '.default')
      defaultValue = fallback
    }
    if (item.valueLabels !== undefined) {
      if (!plain(item.valueLabels)) visualInvalid(field + '.valueLabels')
      const entries = Object.entries(item.valueLabels)
      if (entries.length > visualOptionSpec.limits.valueLabels) visualInvalid(field + '.valueLabels')
      valueLabels = {}
      for (const [key, textValue] of entries) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype' || !values.includes(key)) visualInvalid(field + '.valueLabels')
        valueLabels[key] = visualText(textValue, field + '.valueLabels.' + key, visualOptionSpec.limits.labelLength)
      }
    }
  } else {
    forbid('min', 'max', 'step', 'unit', 'values', 'valueLabels')
    maxLength = item.maxLength === undefined ? 4096 : visualInteger(item.maxLength, field + '.maxLength', {min: 1, max: 4096})
    if (item.default !== undefined) defaultValue = visualText(item.default, field + '.default', {max: maxLength, min: 0})
  }
  const group = item.group === undefined ? undefined : visualText(item.group, field + '.group', visualOptionSpec.limits.groupLength)
  const order = item.order === undefined ? undefined : visualNumber(item.order, field + '.order', {min: -10000, max: 10000})
  const advanced = item.advanced === undefined ? undefined : visualBoolean(item.advanced, field + '.advanced')
  let platforms = [...presetPlatforms]
  if (item.platforms !== undefined) {
    const list = visualArray(item.platforms, field + '.platforms', {min: 1, max: visualPlatformsAll.length})
    const seen = new Set()
    platforms = list.map((entry, position) => {
      const platform = visualChoice(entry, field + '.platforms[' + position + ']', visualPlatformSet)
      if (seen.has(platform) || !presetPlatforms.includes(platform)) visualInvalid(field + '.platforms')
      seen.add(platform)
      return platform
    })
  }
  let when
  if (item.when !== undefined) {
    const condition = visualRecord(item.when, field + '.when', {required: ['option', 'equals']})
    when = Object.freeze({option: visualLocalId(condition.option, field + '.when.option'), equals: visualScalarValue(condition.equals, field + '.when.equals')})
  }
  const bindings = visualArray(item.bindings, field + '.bindings', {min: 1, max: visualOptionSpec.limits.bindings}).map((entry, position) => visualOptionBinding(entry, field + '.bindings[' + position + ']', manifest, permissive))
  for (const binding of bindings) {
    if (binding.type === 'style') {
      const kind = visualOptionSpec.styleKinds[binding.property]
      if (!kind) visualInvalid(field + '.bindings')
      if (binding.part === 'surface' && binding.property !== 'background' && binding.property !== 'color') visualInvalid(field + '.bindings')
      if (kind === 'color' && type !== 'color') visualInvalid(field + '.bindings')
      if (kind === 'number' && (type !== 'number' || !visualStyleNumberAllowed(binding.property, {min, max, step, unit, default: defaultValue}))) visualInvalid(field + '.bindings')
      if (kind === 'enum' && type !== 'enum') visualInvalid(field + '.bindings')
      if (kind === 'enum' && type === 'enum') {
        if (!Object.hasOwn(visualOptionSpec.styleEnumRules, binding.property)) visualInvalid(field + '.bindings')
        for (const value of values ?? []) if (!validPartValue(value) || !visualOptionStyleEnumValue(binding.property, value)) visualInvalid(field + '.values')
        if (defaultValue !== undefined && (!validPartValue(String(defaultValue)) || !visualOptionStyleEnumValue(binding.property, String(defaultValue)))) visualInvalid(field + '.default')
      }
    }
    if (binding.type === 'region' && type !== 'boolean') visualInvalid(field + '.bindings')
  }
  return Object.freeze({
    id,
    type,
    label,
    ...(defaultValue !== undefined ? {default: defaultValue} : {}),
    ...(min !== undefined ? {min} : {}),
    ...(max !== undefined ? {max} : {}),
    ...(step !== undefined ? {step} : {}),
    ...(unit !== undefined ? {unit: unit} : {}),
    ...(values ? {values: Object.freeze([...values])} : {}),
    ...(valueLabels ? {valueLabels: Object.freeze(valueLabels)} : {}),
    ...(maxLength !== undefined ? {maxLength} : {}),
    ...(group !== undefined ? {group} : {}),
    ...(order !== undefined ? {order} : {}),
    ...(advanced !== undefined ? {advanced} : {}),
    platforms: Object.freeze(platforms),
    ...(when ? {when} : {}),
    bindings: Object.freeze(bindings),
    index
  })
}
function visualOptionAccepts(declaration, value) {
  if (!isVisualOptionScalar(value)) return false
  if (declaration.type === 'number') {
    return visualOptionNumberAllowed(declaration, value)
  }
  if (declaration.type === 'boolean') return typeof value === 'boolean'
  if (declaration.type === 'color') return typeof value === 'string' && visualColorPattern.test(value)
  if (declaration.type === 'enum') return typeof value === 'string' && (declaration.values ?? []).includes(value)
  return typeof value === 'string' && value.length <= (declaration.maxLength ?? 4096)
}
function isVisualOptionScalar(value) {
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value === 'boolean') return true
  return typeof value === 'string' && value.length <= 160 && !/\p{Cc}/u.test(value) && !value.includes('://') && !value.includes('..') && !/[\\/:<>{}]/u.test(value)
}
function visualOptionWriteKey(binding) {
  if (binding.type === 'component' || binding.type === 'effect') return `${binding.type}:${binding.target}:${binding.instancePath}:${binding.contributionRef}:${binding.param}`
  if (binding.type === 'style') return `style:${binding.target}:${binding.instancePath}:${binding.contributionRef}:${binding.part}:${binding.property}`
  return `region:${binding.target}:${binding.instancePath}:${binding.contributionRef}:${binding.region}`
}
function visualOptionIndexLayout(document) {
  const regions = []
  const components = []
  const nodesByPath = new Map()
  const validRegionId = value => {
    if (typeof value !== 'string') return false
    try {
      visualRegionId(value, 'id')
      return true
    } catch {
      return false
    }
  }
  const walk = (value, parentSegments) => {
    if (!plain(value)) return
    const node = value
    const segments = validRegionId(node.id) ? [...parentSegments, node.id] : [...parentSegments]
    const path = segments.join('/')
    if (validRegionId(node.id) && !nodesByPath.has(path)) nodesByPath.set(path, node)
    const type = typeof node.type === 'string' ? node.type : ''
    if (type === 'region') {
      if (validRegionId(node.id)) regions.push({id: node.id, path, node})
      return
    }
    if ((type === 'component' || type === 'widget') && typeof node.ref === 'string' && validRegionId(node.id)) {
      components.push({ref: node.ref, path})
      return
    }
    if (Array.isArray(node.children)) for (const child of node.children) walk(child, segments)
  }
  walk(document.root, [])
  if (Array.isArray(document.breakpoints)) for (const breakpoint of document.breakpoints) if (plain(breakpoint)) walk(breakpoint.root, [])
  const root = document.root
  const rootPath = plain(root) && validRegionId(root.id) ? root.id : undefined
  return {regions, components, nodesByPath, ...(rootPath !== undefined ? {rootPath} : {})}
}
function visualPresetMergedForPlatform(item, platform) {
  const bindings = {}
  const writeBindings = value => {
    if (!plain(value)) return
    for (const [region, reference] of Object.entries(value)) if (typeof reference === 'string') bindings[region] = reference
  }
  writeBindings(item.bindings)
  let layout = typeof item.layout === 'string' ? item.layout : undefined
  if (Array.isArray(item.variants)) {
    const variant = item.variants.find(entry => plain(entry) && Array.isArray(entry.platforms) && entry.platforms.includes(platform))
    if (plain(variant)) {
      const variantRecord = variant
      if (typeof variantRecord.layout === 'string') layout = variantRecord.layout
      writeBindings(variantRecord.bindings)
    }
  }
  return {layout, bindings}
}
// eslint-disable-next-line sonarjs/cognitive-complexity -- Target parameter compatibility checks every closed parameter type in one guard.
function visualOptionParamMatches(option, target) {
  if (option.type !== target.type) return false
  if (option.type === 'number') {
    if (target.min !== undefined && (option.min === undefined || option.min < target.min)) return false
    if (target.max !== undefined && (option.max === undefined || option.max > target.max)) return false
    if (target.step !== undefined) {
      if (option.step === undefined) return false
      const targetOrigin = target.min ?? 0
      if (!visualOptionOnStep(option.min ?? 0, targetOrigin, target.step)) return false
      if (!visualOptionOnStep(option.step, 0, target.step)) return false
    }
    if (option.default !== undefined && !visualOptionNumberAllowed(target, option.default)) return false
    return true
  }
  if (option.type === 'enum') {
    const allowed = target.values ?? []
    return (option.values ?? []).every(value => allowed.includes(value))
  }
  if (option.type === 'string') {
    const targetMax = target.maxLength ?? 4096
    if ((option.maxLength ?? 4096) > targetMax) return false
    if (option.default !== undefined && (typeof option.default !== 'string' || option.default.length > targetMax)) return false
    return true
  }
  return true
}
// eslint-disable-next-line sonarjs/cognitive-complexity, @typescript-eslint/max-params -- Cross-file target validation keeps declaration, layout and package context explicit.
function visualValidateOptionTargets(manifest, item, category, effectivePlatforms, options, documents) {
  const field = category + '.options'
  if (!documents) visualInvalid(field, 'Option declarations require package documents')
  for (const option of options) {
    const optionField = `${field}[${option.index}]`
    for (const binding of option.bindings) {
      const bindingField = `${optionField}.bindings`
      const platformList = [...option.platforms]
      if (!platformList.length) visualInvalid(bindingField)
      for (const platform of platformList) {
        const merged = visualPresetMergedForPlatform(item, platform)
        const layoutRef = merged.layout
        if (typeof layoutRef !== 'string') visualInvalid(bindingField, 'Option binding requires a preset layout')
        const referenceParts = layoutRef.split('/')
        if (referenceParts.length !== 3 || referenceParts[0] !== manifest.id || referenceParts[1] !== 'layouts' || !localId(referenceParts[2])) visualInvalid(bindingField, 'Option binding requires a same-package layout')
        const layoutRaw = visualOptionDocument(documents, layoutRef)
        if (!plain(layoutRaw)) visualInvalid(bindingField, 'Unknown option target layout')
        let layoutDocument
        if (isVisualDerivedLayoutDocument(layoutRaw)) {
          const expanded = expandVisualLayoutDocument(layoutRaw, {reference: layoutRef, manifestPlatforms: manifest.platforms, manifest})
          if (!expanded.ok) visualInvalid(bindingField, 'Invalid option target layout')
          layoutDocument = expanded.document
        } else layoutDocument = layoutRaw
        try {
          validateVisualDocument(manifest, 'layouts', layoutDocument, {documents})
        } catch {
          visualInvalid(bindingField, 'Invalid option target layout')
        }
        const surface = layoutDocument.surface
        if (binding.target !== `layout:${String(surface)}`) visualInvalid(bindingField, 'Option binding target does not match layout surface')
        const index = visualOptionIndexLayout(layoutDocument)
        if (binding.type === 'component' || binding.type === 'effect') {
          if (binding.contributionRef === layoutRef || !binding.contributionRef.startsWith(manifest.id + '/')) visualInvalid(bindingField, 'Option binding must target a same-package contribution')
          const matches = []
          for (const component of index.components) if (component.path === binding.instancePath && component.ref === binding.contributionRef) matches.push(binding.contributionRef)
          for (const region of index.regions) {
            if (region.path === binding.instancePath && merged.bindings[region.id] === binding.contributionRef) matches.push(binding.contributionRef)
          }
          if (matches.length !== 1) visualInvalid(bindingField, 'Unknown or ambiguous option binding instance')
          const expectedCategory = binding.type === 'component' ? 'widgets' : 'effects'
          const refParts = binding.contributionRef.split('/')
          if (refParts.length !== 3 || refParts[0] !== manifest.id || refParts[1] !== expectedCategory) visualInvalid(bindingField, 'Option binding contribution category mismatch')
          const targetDoc = visualOptionDocument(documents, binding.contributionRef)
          if (!plain(targetDoc)) visualInvalid(bindingField, 'Unknown option target contribution document')
          let params
          try {
            params = visualParams(targetDoc.params, expectedCategory + '.params')
          } catch {
            visualInvalid(bindingField, 'Invalid option target contribution document')
          }
          const targetParam = params.get(binding.param)
          if (!targetParam) visualInvalid(bindingField, 'Unknown option target parameter')
          if (!visualOptionParamMatches(option, targetParam)) visualInvalid(bindingField, 'Option declaration mismatch with target parameter')
        } else if (binding.type === 'style') {
          if (binding.contributionRef !== layoutRef) visualInvalid(bindingField, 'Style binding must target the preset layout')
          if (!index.nodesByPath.has(binding.instancePath)) visualInvalid(bindingField, 'Unknown option style instance path')
          if (binding.part === 'surface' && (index.rootPath === undefined || binding.instancePath !== index.rootPath)) visualInvalid(bindingField, 'Surface style binding must target the layout root')
        } else {
          if (binding.contributionRef !== layoutRef) visualInvalid(bindingField, 'Region binding must target the preset layout')
          const regions = index.regions.filter(region => region.path === binding.instancePath && region.id === binding.region)
          if (regions.length !== 1) visualInvalid(bindingField, 'Unknown option region target')
          const node = regions[0].node
          if (node.optional !== true || node.requiredAction !== undefined || node.hidden === true) visualInvalid(bindingField, 'Option region target must be an optional visible region without required action')
        }
      }
    }
  }
}
// eslint-disable-next-line sonarjs/cognitive-complexity, @typescript-eslint/max-params -- Option graph, duplicate write and cross-file checks stay in one bounded pass.
function visualValidateOptions(manifest, item, category, effectivePlatforms, documents) {
  if (item.options === undefined) return
  const field = category + '.options'
  const list = visualArray(item.options, field, {min: 1, max: visualOptionSpec.limits.options})
  const options = list.map((entry, index) => visualOptionDeclarationInfo(entry, `${field}[${index}]`, manifest, effectivePlatforms, index))
  const ids = new Set()
  for (const option of options) {
    if (ids.has(option.id)) visualInvalid(`${field}[${option.index}].id`, 'Duplicate option id')
    ids.add(option.id)
  }
  const byId = new Map(options.map(option => [option.id, option]))
  for (const option of options) {
    if (!option.when) continue
    const target = byId.get(option.when.option)
    if (!target || target.id === option.id) visualInvalid(`${field}[${option.index}].when.option`, 'Unknown or cyclic option condition')
    if (!visualOptionAccepts(target, option.when.equals)) visualInvalid(`${field}[${option.index}].when.equals`, 'Option condition value type or range mismatch')
  }
  const state = new Map()
  const visit = id => {
    const current = state.get(id)
    if (current === 1) visualInvalid(field + '.when', 'Option condition cycle')
    if (current === 2) return
    const option = byId.get(id)
    if (!option) return
    state.set(id, 1)
    if (option.when) visit(option.when.option)
    state.set(id, 2)
  }
  for (const option of options) visit(option.id)
  const writes = new Map()
  for (const option of options) {
    for (const binding of option.bindings) {
      const key = visualOptionWriteKey(binding)
      const owner = writes.get(key)
      if (owner) visualInvalid(`${field}[${option.index}].bindings`, 'Duplicate option binding target')
      writes.set(key, option.id)
    }
  }
  visualValidateOptionTargets(manifest, item, category, effectivePlatforms, options, documents)
}
function visualValidateCategory(context) {
  if (context.category === 'effects') visualValidateEffects(context)
  else if (context.category === 'widgets') visualValidateWidgets(context)
  else if (context.category === 'layouts') visualValidateLayouts(context)
  else visualValidatePresets(context)
}
function visualValidateRequiredCapabilities(required, platforms, field) {
  for (const name of required) {
    const supported = visualCapabilityMap.get(name)
    if (!supported || visualUnsupportedSet.has(name) || !platforms.every(platform => supported.includes(platform))) visualInvalid(field, 'Missing required capability: ' + name)
  }
}
const builtinLayoutCatalog = VISUAL.builtinLayouts
const layoutDerivation = VISUAL.layoutDerivation
const derivationDocumentKeySet = new Set(layoutDerivation.documentKeys)
const derivationBaseKeySet = new Set(layoutDerivation.baseKeys)
const builtinReferencePattern = /^builtin\/([a-z][a-z0-9-]{0,63})@([1-9]\d{0,4})$/
function visualVersionParts(value) {
  if (typeof value !== 'string') return undefined
  const raw = value.split('.')
  if (raw.length !== 3 || raw.some(part => part !== '0' && !/^[1-9]\d{0,8}$/.test(part))) return undefined
  const parts = raw.map(Number)
  if (parts.some(part => !Number.isSafeInteger(part) || part < 0)) return undefined
  return parts
}
export function visualVersionAtLeast(version, minimum) {
  const left = visualVersionParts(version)
  const right = visualVersionParts(minimum)
  if (!left || !right) return false
  return left[0] > right[0] || (left[0] === right[0] && (left[1] > right[1] || (left[1] === right[1] && left[2] >= right[2])))
}
export function visualDocumentMinimumApp(category, document) {
  if (category === 'presets' && plain(document) && own(document, 'options')) return VISUAL_OPTIONS_MIN_APP
  return category === 'layouts' && (isVisualDerivedLayoutDocument(document) || (plain(document) && own(document, 'presentation'))) ? VISUAL_LAYOUT_DERIVATION_MIN_APP : VISUAL_MIN_APP
}
/** Parse and normalize a validated preset's option declarations in display order. */
export function parseVisualPresetOptions(document) {
  if (!plain(document) || !Array.isArray(document.options)) return Object.freeze([])
  const manifest = {id: 'local.option', platforms: [...visualPlatformsAll]}
  const parsed = document.options.map((entry, index) => visualOptionDeclarationInfo(entry, 'options[' + index + ']', manifest, visualPlatformsAll, index, true))
  const ids = new Set()
  for (const option of parsed) {
    if (ids.has(option.id)) visualInvalid('options', 'Duplicate option id')
    ids.add(option.id)
  }
  const sorted = [...parsed].sort((left, right) => {
    const leftGroup = left.group ?? ''
    const rightGroup = right.group ?? ''
    return compareText(leftGroup, rightGroup) || (left.order ?? 0) - (right.order ?? 0) || compareText(left.id, right.id)
  })
  return Object.freeze(
    sorted.map(option =>
      Object.freeze({
        id: option.id,
        type: option.type,
        label: option.label,
        ...(option.default !== undefined ? {default: option.default} : {}),
        ...(option.min !== undefined ? {min: option.min} : {}),
        ...(option.max !== undefined ? {max: option.max} : {}),
        ...(option.step !== undefined ? {step: option.step} : {}),
        ...(option.unit !== undefined ? {unit: option.unit} : {}),
        ...(option.values ? {values: option.values} : {}),
        ...(option.valueLabels ? {valueLabels: option.valueLabels} : {}),
        ...(option.maxLength !== undefined ? {maxLength: option.maxLength} : {}),
        ...(option.group !== undefined ? {group: option.group} : {}),
        ...(option.order !== undefined ? {order: option.order} : {}),
        ...(option.advanced !== undefined ? {advanced: option.advanced} : {}),
        ...(option.platforms !== undefined ? {platforms: option.platforms} : {}),
        ...(option.when ? {when: option.when} : {}),
        bindings: option.bindings
      })
    )
  )
}
function compareText(left, right) {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}
function deepFreezeContract(value) {
  if (Array.isArray(value)) {
    for (const item of value) deepFreezeContract(item)
    return Object.freeze(value)
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) deepFreezeContract(item)
    return Object.freeze(value)
  }
  return value
}
deepFreezeContract(builtinLayoutCatalog)
export const VISUAL_BUILTIN_LAYOUTS = builtinLayoutCatalog
export function visualBuiltinLayoutReference(surface, version) {
  return 'builtin/' + surface + '@' + version
}
function validBuiltinVersion(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= layoutDerivation.maxVersion
}
function validBuiltinSurface(value) {
  return typeof value === 'string' && visualSurfaceSet.has(value)
}
export function parseVisualBuiltinLayoutReference(value) {
  if (typeof value === 'string') {
    const override = value
    return parseBuiltinReferenceString(override)
  }
  if (!plain(value)) return undefined
  for (const key of Object.keys(value)) if (!derivationBaseKeySet.has(key)) return undefined
  if (value.kind !== undefined && value.kind !== 'builtin') return undefined
  if (value.surface === undefined && value.version === undefined) return typeof value.reference === 'string' ? parseBuiltinReferenceString(value.reference) : undefined
  if (!validBuiltinSurface(value.surface) || !validBuiltinVersion(value.version)) return undefined
  const reference = visualBuiltinLayoutReference(value.surface, value.version)
  if (value.reference !== undefined && value.reference !== reference) return undefined
  return Object.freeze({kind: 'builtin', surface: value.surface, version: value.version, reference})
}
function parseBuiltinReferenceString(value) {
  const match = builtinReferencePattern.exec(value)
  if (!match) return undefined
  const surface = match[1]
  const version = Number(match[2])
  if (!validBuiltinSurface(surface) || !validBuiltinVersion(version)) return undefined
  return Object.freeze({kind: 'builtin', surface, version, reference: visualBuiltinLayoutReference(surface, version)})
}
export function listVisualBuiltinLayouts(surface) {
  if (typeof surface !== 'string') return builtinLayoutCatalog
  return Object.freeze(builtinLayoutCatalog.filter(record => record.surface === surface))
}
export function getVisualBuiltinLayout(surface, version) {
  if (version === undefined) return builtinLayoutCatalog.find(record => record.surface === surface && record.default)
  if (!validBuiltinVersion(version)) return undefined
  return builtinLayoutCatalog.find(record => record.surface === surface && record.version === version)
}
export function resolveVisualBuiltinLayout(surface, options = {}) {
  if (!validBuiltinSurface(surface)) return {ok: false, reason: 'not_found'}
  const record = getVisualBuiltinLayout(surface, options.version)
  if (!record) return {ok: false, reason: 'not_found'}
  if (options.platform && !record.platforms.includes(options.platform)) return {ok: false, reason: 'platform_excluded'}
  const builtin = Object.freeze({kind: 'builtin', surface: record.surface, version: record.version, reference: record.reference})
  return {
    ok: true,
    entry: Object.freeze({target: 'layout:' + surface, kind: 'builtin', source: 'builtin', builtin}),
    layout: record.document,
    surface: record.surface,
    version: record.version,
    reference: record.reference,
    record
  }
}
export function isVisualDerivedLayoutDocument(value) {
  return plain(value) && (Object.hasOwn(value, 'base') || Object.hasOwn(value, 'adjustments'))
}
function derivationFailure(reason, field) {
  return {ok: false, reason, ...(field ? {field} : {})}
}
function validDerivationRegionId(value) {
  if (typeof value !== 'string' || value.length > 128) return false
  const parts = value.split('.')
  return parts.length >= 1 && parts.length <= 3 && parts.every(part => part.length <= 64 && visualRegionSegment(part))
}
function validDerivationPlatforms(value, allowed) {
  if (!Array.isArray(value) || value.length < 1 || value.length > visualPlatformsAll.length) return false
  const seen = new Set()
  for (const item of value) {
    if (typeof item !== 'string' || !visualPlatformSet.has(item) || seen.has(item)) return false
    if (allowed && !allowed.includes(item)) return false
    seen.add(item)
  }
  return true
}
// eslint-disable-next-line sonarjs/cognitive-complexity -- Capability declarations map to distinct invalid/capability reasons in one closed check.
function derivationCapabilityReason(value, platforms, required) {
  if (value === undefined) {
    for (const name of required) {
      const supported = visualCapabilityMap.get(name)
      if (!supported || visualUnsupportedSet.has(name) || !platforms.every(platform => supported.includes(platform))) return 'capability_unavailable'
    }
    return undefined
  }
  if (!Array.isArray(value) || value.length > 32) return 'invalid_document'
  const declared = new Set()
  for (const item of value) {
    if (typeof item !== 'string' || item.length < 1 || item.length > 64 || item.includes('\0')) return 'invalid_document'
    if (declared.has(item)) return 'invalid_document'
    declared.add(item)
    const supported = visualCapabilityMap.get(item)
    if (!supported || visualUnsupportedSet.has(item)) return 'capability_unavailable'
    if (!platforms.every(platform => supported.includes(platform))) return 'capability_unavailable'
  }
  for (const name of required) if (!declared.has(name)) return 'capability_unavailable'
  return undefined
}
function derivedReferenceCheck(value, field, manifest) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 200 || value.includes('\0')) return 'invalid_document'
  const parts = value.split('/')
  if (parts.length !== 3) return 'invalid_document'
  const [namespace, category, id] = parts
  if (namespace === 'host') return visualHostCategorySet.has(category) && visualHostControlSet.has(id) ? undefined : 'invalid_document'
  if (!localId(id) || !visualPluginName(namespace) || !visualCategorySet.has(category)) return 'invalid_document'
  if (category !== 'widgets' && category !== 'effects') return 'invalid_document'
  if (!manifest) return undefined
  if (namespace === manifest.id) {
    const section = manifest.contributes?.[category]
    return Array.isArray(section) && section.some(item => plain(item) && item.id === id) ? undefined : 'invalid_document'
  }
  return manifest.dependencies?.some(dependency => dependency.id === namespace) ? undefined : 'invalid_document'
}
// eslint-disable-next-line sonarjs/cognitive-complexity, @typescript-eslint/max-params -- Shared structural node check mirrors the SDK tree rules for pre-expansion validation.
function derivedNodeCheck(value, field, state, depth, manifest) {
  if (depth > VISUAL.limits.depth) return derivationFailure('reference_depth', field)
  state.count++
  if (state.count > VISUAL.limits.layoutNodes) return derivationFailure('unavailable', field)
  if (!plain(value)) return derivationFailure('invalid_document', field)
  const raw = value
  let type
  try {
    type = visualChoice(raw.type, field + '.type', visualLayoutNodeSet)
    const required = visualTreeRequired(type)
    const node = visualRecord(raw, field, {required, optional: visualTreeAllowed[type].filter(key => !required.includes(key))})
    visualTreeNodeId(node, field, {state, type})
    visualTreeSize(node, field)
    visualTreeLayout(node, type, field)
    if (type === 'region') visualTreeRegion(node, field)
    if (type === 'component' || type === 'widget') {
      visualText(node.ref, field + '.ref', 200)
      if (derivedReferenceCheck(node.ref, field + '.ref', manifest)) return derivationFailure('invalid_document', field + '.ref')
      if (node.params !== undefined) visualScalarMap(node.params, field + '.params', VISUAL.limits.presetEntries)
    }
  } catch {
    return derivationFailure('invalid_document', field)
  }
  if (visualTreeNeedsChildren(type, raw)) {
    if (!Array.isArray(raw.children)) return derivationFailure('invalid_document', field + '.children')
    if (raw.children.length > VISUAL.limits.layoutNodes) return derivationFailure('unavailable', field + '.children')
    for (let index = 0; index < raw.children.length; index++) {
      const child = derivedNodeCheck(raw.children[index], field + '.children[' + index + ']', state, depth + 1, manifest)
      if (child) return child
    }
  }
  return undefined
}
function derivedLayoutStructureCheck(document, manifest) {
  const state = {count: 0, ids: new Set(), regions: new Set()}
  const rootFailure = derivedNodeCheck(document.root, 'layout.root', state, 1, manifest)
  if (rootFailure) return rootFailure
  if (document.breakpoints === undefined) return undefined
  if (!Array.isArray(document.breakpoints) || document.breakpoints.length < 1 || document.breakpoints.length > VISUAL.limits.breakpoints) return derivationFailure('invalid_document', 'layout.breakpoints')
  const widths = new Set()
  for (let index = 0; index < document.breakpoints.length; index++) {
    const field = 'layout.breakpoints[' + index + ']'
    const point = document.breakpoints[index]
    if (!plain(point)) return derivationFailure('invalid_document', field)
    try {
      const item = visualRecord(point, field, {required: ['minWidth', 'root'], optional: ['maxWidth']})
      const minWidth = visualInteger(item.minWidth, field + '.minWidth', {min: 0, max: 10000})
      if (widths.has(minWidth)) return derivationFailure('invalid_document', field + '.minWidth')
      widths.add(minWidth)
      if (item.maxWidth !== undefined && visualInteger(item.maxWidth, field + '.maxWidth', {min: minWidth, max: 10000}) < minWidth) return derivationFailure('invalid_document', field + '.maxWidth')
    } catch {
      return derivationFailure('invalid_document', field)
    }
    const nodeFailure = derivedNodeCheck(point.root, field + '.root', state, 1, manifest)
    if (nodeFailure) return nodeFailure
  }
  return undefined
}
function derivationRequiredActionMap(document) {
  const actions = new Map()
  const visit = value => {
    if (!plain(value)) return
    const node = value
    if (node.type === 'region' && typeof node.id === 'string' && typeof node.requiredAction === 'string') actions.set(node.id, node.requiredAction)
    if (Array.isArray(node.children)) for (const child of node.children) visit(child)
  }
  visit(document.root)
  if (Array.isArray(document.breakpoints)) for (const point of document.breakpoints) if (plain(point)) visit(point.root)
  return actions
}
// eslint-disable-next-line sonarjs/cognitive-complexity -- Base normalization keeps denial, missing and self-cycle reasons explicit.
function normalizeDerivedBase(value, currentReference) {
  if (typeof value === 'string') {
    if (currentReference && value === currentReference) return derivationFailure('reference_cycle', 'layout.base')
    const match = builtinReferencePattern.exec(value)
    if (!match) {
      if (value.startsWith('builtin/')) return derivationFailure('reference_missing', 'layout.base')
      return derivationFailure(value.includes('/') ? 'reference_denied' : 'invalid_document', 'layout.base')
    }
    const surface = match[1]
    const version = Number(match[2])
    if (!validBuiltinSurface(surface) || !validBuiltinVersion(version)) return derivationFailure('reference_missing', 'layout.base')
    return {ok: true, value: Object.freeze({kind: 'builtin', surface, version, reference: visualBuiltinLayoutReference(surface, version)})}
  }
  if (!plain(value)) return derivationFailure('invalid_document', 'layout.base')
  for (const key of Object.keys(value)) if (!derivationBaseKeySet.has(key)) return derivationFailure('invalid_document', 'layout.base.' + key)
  if (value.kind !== undefined && value.kind !== 'builtin') return derivationFailure('reference_denied', 'layout.base')
  if (typeof value.reference === 'string' && currentReference && value.reference === currentReference) return derivationFailure('reference_cycle', 'layout.base')
  if (value.surface === undefined && value.version === undefined) {
    if (typeof value.reference !== 'string') return derivationFailure('invalid_document', 'layout.base')
    return normalizeDerivedBase(value.reference, currentReference)
  }
  if (typeof value.surface !== 'string' || typeof value.version !== 'number') return derivationFailure('invalid_document', 'layout.base')
  if (!validBuiltinSurface(value.surface) || !validBuiltinVersion(value.version)) return derivationFailure('reference_missing', 'layout.base')
  const reference = visualBuiltinLayoutReference(value.surface, value.version)
  if (value.reference !== undefined && value.reference !== reference) return derivationFailure('invalid_document', 'layout.base.reference')
  if (currentReference && reference === currentReference) return derivationFailure('reference_cycle', 'layout.base')
  return {ok: true, value: Object.freeze({kind: 'builtin', surface: value.surface, version: value.version, reference})}
}
function derivedRoots(document) {
  const roots = [document.root]
  if (Array.isArray(document.breakpoints)) {
    for (const point of document.breakpoints) if (plain(point) && plain(point.root)) roots.push(point.root)
  }
  return roots
}
function findDerivedRegion(node, id, path) {
  if (node.type === 'region' && node.id === id) return path
  if (!Array.isArray(node.children)) return undefined
  for (let index = 0; index < node.children.length; index++) {
    const child = node.children[index]
    if (!plain(child)) continue
    const found = findDerivedRegion(child, id, [...path, index])
    if (found) return found
  }
  return undefined
}
function findDerivedLocation(document, id) {
  const roots = derivedRoots(document)
  for (let rootIndex = 0; rootIndex < roots.length; rootIndex++) {
    const path = findDerivedRegion(roots[rootIndex], id, [])
    if (!path) continue
    let node = roots[rootIndex]
    for (const index of path) node = node.children[index]
    return {location: {rootIndex, path}, node}
  }
  return undefined
}
function derivedRegionIds(node, result = new Set()) {
  if (node.type === 'region' && typeof node.id === 'string') result.add(node.id)
  if (Array.isArray(node.children)) for (const child of node.children) if (plain(child)) derivedRegionIds(child, result)
  return result
}
function replaceDerivedNode(document, location, node) {
  const roots = derivedRoots(document)
  if (!location.path.length) {
    if (location.rootIndex === 0) document.root = node
    else document.breakpoints[location.rootIndex - 1].root = node
    return
  }
  let parent = roots[location.rootIndex]
  for (let index = 0; index < location.path.length - 1; index++) {
    parent = parent.children[location.path[index]]
  }
  const children = parent.children
  children[location.path[location.path.length - 1]] = node
}
function removeDerivedNode(document, location) {
  if (!location.path.length) return false
  const roots = derivedRoots(document)
  let parent = roots[location.rootIndex]
  for (let index = 0; index < location.path.length - 1; index++) {
    parent = parent.children[location.path[index]]
  }
  const children = parent.children
  children.splice(location.path[location.path.length - 1], 1)
  return true
}
// eslint-disable-next-line sonarjs/cognitive-complexity -- Derived layout expansion validates raw input, adjustments and post-expansion limits in order.
export function expandVisualLayoutDocument(document, options = {}) {
  if (!plain(document)) return derivationFailure('invalid_document', 'layout')
  let bytes
  try {
    bytes = new TextEncoder().encode(JSON.stringify(document)).length
  } catch {
    return derivationFailure('invalid_document', 'layout')
  }
  if (bytes > VISUAL.limits.documentBytes) return derivationFailure('unavailable', 'layout')
  for (const key of Object.keys(document)) if (!derivationDocumentKeySet.has(key)) return derivationFailure('invalid_document', 'layout.' + key)
  if (document.schema !== VISUAL.schema) return derivationFailure('invalid_document', 'layout.schema')
  if (!validBuiltinSurface(document.surface)) return derivationFailure('invalid_document', 'layout.surface')
  if (!Object.hasOwn(document, 'base')) return derivationFailure('invalid_document', 'layout.base')
  if (options.manifest?.minAppVersion !== undefined && !visualVersionAtLeast(options.manifest.minAppVersion, VISUAL_LAYOUT_DERIVATION_MIN_APP)) return derivationFailure('invalid_document', 'minAppVersion')
  const base = normalizeDerivedBase(document.base, options.reference)
  if (!base.ok) return base
  if (base.value.surface !== document.surface) return derivationFailure('surface_mismatch', 'layout.surface')
  const record = getVisualBuiltinLayout(base.value.surface, base.value.version)
  if (!record) return derivationFailure('reference_missing', 'layout.base')
  let declaredPlatforms
  if (options.manifestPlatforms !== undefined && !validDerivationPlatforms(options.manifestPlatforms)) return derivationFailure('invalid_document', 'layout.platforms')
  if (document.platforms !== undefined) {
    if (!validDerivationPlatforms(document.platforms, options.manifestPlatforms)) return derivationFailure('invalid_document', 'layout.platforms')
    declaredPlatforms = document.platforms.filter(platform => record.platforms.includes(platform))
  }
  const effectivePlatforms = declaredPlatforms ?? (options.manifestPlatforms ? options.manifestPlatforms.filter(platform => record.platforms.includes(platform)) : [...record.platforms])
  if (!effectivePlatforms.length) return derivationFailure('invalid_document', 'layout.platforms')
  const capabilityReason = derivationCapabilityReason(document.capabilities, effectivePlatforms, ['visual.layout'])
  if (capabilityReason) return derivationFailure(capabilityReason, 'layout.capabilities')
  if (!Object.hasOwn(document, 'adjustments') || !Array.isArray(document.adjustments)) return derivationFailure('invalid_document', 'layout.adjustments')
  if (document.adjustments.length > VISUAL.limits.layoutNodes) return derivationFailure('unavailable', 'layout.adjustments')
  const baseRegions = new Map(record.regions.map(region => [region.id, region]))
  const baseDocument = JSON.parse(JSON.stringify(record.document))
  let adjustmentNodes = 0
  const prepared = []
  for (let index = 0; index < document.adjustments.length; index++) {
    const field = 'layout.adjustments[' + index + ']'
    const itemValue = document.adjustments[index]
    if (!plain(itemValue)) return derivationFailure('invalid_document', field)
    const item = itemValue
    if (typeof item.op !== 'string' || !Object.hasOwn(layoutDerivation.adjustments, item.op)) return derivationFailure('invalid_document', field + '.op')
    const schema = layoutDerivation.adjustments[item.op]
    for (const key of schema.required) if (!Object.hasOwn(item, key)) return derivationFailure('invalid_document', field + '.' + key)
    for (const key of Object.keys(item)) if (!schema.required.includes(key) && !schema.optional.includes(key)) return derivationFailure('invalid_document', field + '.' + key)
    if (!validDerivationRegionId(item.region)) return derivationFailure('invalid_document', field + '.region')
    const target = baseRegions.get(item.region)
    if (!target) return derivationFailure('reference_denied', field + '.region')
    if (item.op === 'replace') {
      if (target.requiredAction && (!plain(item.node) || item.node.type !== 'region' || item.node.id !== item.region || item.node.requiredAction !== target.requiredAction || item.node.hidden === true)) return derivationFailure('host_protected', field + '.node')
      const nodeState = {count: adjustmentNodes, ids: new Set(), regions: new Set()}
      const nodeFailure = derivedNodeCheck(item.node, field + '.node', nodeState, 1, options.manifest)
      if (nodeFailure) return nodeFailure
      // M11 allowed `replace` sub-trees to add differently named legal regions; base-registered regions stay reserved even after hide/remove.
      for (const regionId of derivedRegionIds(item.node)) if (regionId !== item.region && baseRegions.has(regionId)) return derivationFailure('reference_denied', field + '.node')
      adjustmentNodes = nodeState.count
      prepared.push({op: 'replace', region: item.region, node: JSON.parse(JSON.stringify(item.node))})
      continue
    }
    if (item.op === 'hide' || item.op === 'remove') {
      if (target.requiredAction) return derivationFailure('host_protected', field)
      prepared.push({op: item.op, region: item.region})
      continue
    }
    const before = item.before
    const after = item.after
    if ((before === undefined && after === undefined) || (before !== undefined && after !== undefined)) return derivationFailure('invalid_document', field + '.before')
    const anchorField = field + (before !== undefined ? '.before' : '.after')
    const anchor = before !== undefined ? before : after
    if (!validDerivationRegionId(anchor)) return derivationFailure('invalid_document', anchorField)
    if (anchor === item.region) return derivationFailure('reference_denied', anchorField)
    if (!baseRegions.has(anchor)) return derivationFailure('reference_denied', anchorField)
    const targetLocation = findDerivedLocation(baseDocument, item.region)
    if (!targetLocation || derivedRegionIds(targetLocation.node).has(anchor)) return derivationFailure('reference_denied', anchorField)
    prepared.push({op: 'move', region: item.region, ...(before !== undefined ? {before: anchor} : {after: anchor})})
  }
  const mutable = JSON.parse(JSON.stringify(baseDocument))
  for (let index = 0; index < prepared.length; index++) {
    const adjustment = prepared[index]
    const field = 'layout.adjustments[' + index + ']'
    const located = findDerivedLocation(mutable, adjustment.region)
    if (!located) return derivationFailure('reference_denied', field)
    if (adjustment.op === 'replace') {
      replaceDerivedNode(mutable, located.location, JSON.parse(JSON.stringify(adjustment.node)))
      continue
    }
    if (adjustment.op === 'hide') {
      if (located.node.requiredAction) return derivationFailure('host_protected', field)
      located.node.hidden = true
      continue
    }
    if (adjustment.op === 'remove') {
      if (!removeDerivedNode(mutable, located.location)) return derivationFailure('invalid_document', field)
      continue
    }
    if (!located.location.path.length) return derivationFailure('invalid_document', field)
    removeDerivedNode(mutable, located.location)
    const anchorId = adjustment.before ?? adjustment.after
    const anchor = findDerivedLocation(mutable, anchorId)
    if (!anchor || !anchor.location.path.length) return derivationFailure('reference_denied', field)
    const roots = derivedRoots(mutable)
    let parent = roots[anchor.location.rootIndex]
    for (let depth = 0; depth < anchor.location.path.length - 1; depth++) parent = parent.children[anchor.location.path[depth]]
    const children = parent.children
    const anchorIndex = anchor.location.path[anchor.location.path.length - 1]
    children.splice(anchorIndex + (adjustment.after ? 1 : 0), 0, JSON.parse(JSON.stringify(located.node)))
  }
  const expandedRaw = {
    schema: VISUAL.schema,
    surface: document.surface,
    root: mutable.root,
    ...(mutable.breakpoints !== undefined ? {breakpoints: mutable.breakpoints} : {}),
    platforms: effectivePlatforms,
    ...(document.capabilities !== undefined ? {capabilities: [...document.capabilities]} : {})
  }
  const postFailure = derivedLayoutStructureCheck(expandedRaw, options.manifest)
  if (postFailure) return postFailure
  const baseActions = derivationRequiredActionMap(record.document)
  const expandedActions = derivationRequiredActionMap(expandedRaw)
  for (const [regionId, action] of baseActions) if (expandedActions.get(regionId) !== action) return derivationFailure('host_protected', 'layout.adjustments')
  const postCapabilities = derivationCapabilityReason(document.capabilities, effectivePlatforms, ['visual.layout'])
  if (postCapabilities) return derivationFailure(postCapabilities, 'layout.capabilities')
  return {ok: true, document: expandedRaw, base: base.value, derived: true}
}
// eslint-disable-next-line sonarjs/cognitive-complexity, @typescript-eslint/max-params -- Derived layout pre-validation and optional package document context add checked branches to the closed document validator.
export function validateVisualDocument(manifest, category, document, validation = {}) {
  if (!visualCategorySet.has(category)) visualInvalid('category')
  if (!plain(document)) visualInvalid(category)
  let serialized
  try {
    serialized = JSON.stringify(document)
  } catch {
    visualInvalid(category)
  }
  if (new TextEncoder().encode(serialized).length > VISUAL.limits.documentBytes) visualInvalid(category, 'Visual document exceeds its size limit')
  const raw = document
  if (category === 'layouts' && isVisualDerivedLayoutDocument(raw)) {
    if (manifest.minAppVersion !== undefined && !visualVersionAtLeast(manifest.minAppVersion, VISUAL_LAYOUT_DERIVATION_MIN_APP)) {
      visualInvalid('minAppVersion', 'Derived visual layouts require app ' + VISUAL_LAYOUT_DERIVATION_MIN_APP)
    }
    const expanded = expandVisualLayoutDocument(document, {manifestPlatforms: manifest.platforms, manifest})
    if (!expanded.ok) visualInvalid(expanded.field ?? category, 'Invalid derived visual layout: ' + expanded.reason)
    validateVisualDocument(manifest, 'layouts', expanded.document, validation)
    return document
  }
  const item = visualRecord(raw, category, visualDocumentFields[category])
  if (category === 'presets' && own(item, 'options') && manifest.minAppVersion !== undefined && !visualVersionAtLeast(manifest.minAppVersion, VISUAL_OPTIONS_MIN_APP)) {
    visualInvalid('minAppVersion', 'Visual preset options require app ' + VISUAL_OPTIONS_MIN_APP)
  }
  if (item.schema !== VISUAL.schema) visualInvalid(category + '.schema')
  const effectivePlatforms = visualPlatforms(manifest, item.platforms, category + '.platforms')
  if (!effectivePlatforms.length) visualInvalid(category + '.platforms')
  if (category === 'layouts' && typeof item.surface === 'string' && layoutDerivation.strictSurfacePlatforms.includes(item.surface)) {
    const record = getVisualBuiltinLayout(item.surface, 1)
    if (record && !effectivePlatforms.every(platform => record.platforms.includes(platform))) visualInvalid(category + '.platforms')
  }
  const declaredCapabilities = new Set()
  const declaresCapabilities = item.capabilities !== undefined
  if (declaresCapabilities) visualCapabilities(item.capabilities, category + '.capabilities', {platforms: effectivePlatforms, declared: declaredCapabilities})
  const requiredCapabilities = new Set()
  visualValidateCategory({manifest, category, item, platforms: effectivePlatforms, required: requiredCapabilities, ...(validation.documents ? {documents: validation.documents} : {})})
  visualValidateRequiredCapabilities(requiredCapabilities, effectivePlatforms, category + '.capabilities')
  if (declaresCapabilities) visualRequireCapabilities(declaredCapabilities, requiredCapabilities, category + '.capabilities')
  return document
}
function assertConfiguration(manifest, contributes) {
  const fields = contributes.configuration?.fields
  if (
    fields &&
    (manifest.hostApiVersion !== 2 ||
      !unique(fields.map(field => field.key)) ||
      fields.some(field => {
        const entry = field
        if (entry.type === 'enum') return !unique(entry.values ?? []) || !(entry.values ?? []).includes(entry.default)
        if (entry.type === 'integer') return entry.default < entry.min || entry.default > entry.max
        return entry.type === 'string' && entry.default.length > entry.maxLength
      }))
  )
    throw new PluginError('invalid_argument', 'Invalid plugin configuration', {field: 'contributes.configuration'})
}
export function validateManifest(manifest) {
  if (!manifestShape(manifest)) throw new PluginError('invalid_argument', 'Invalid plugin manifest')
  const typed = manifest
  const {entry, platforms, permissions, contributes = {}} = typed
  assertWebViewRequirement(typed, platforms, permissions, contributes)
  assertUniquePermissionNames(permissions)
  assertPermissionPlatforms(permissions, platforms)
  assertDependencies(typed, platforms)
  assertDeviceLayout(typed, platforms, contributes)
  assertUniqueContributionIds(contributes)
  assertSlotContributions(contributes)
  assertUniqueActivationEvents(contributes)
  assertEntryForExecutableContributions(entry, contributes)
  assertSettingDefaults(contributes)
  assertProviders(typed, entry, contributes)
  assertConfiguration(typed, contributes)
  assertProtocolDeclarations(typed, contributes)
  if (contributes.settings && typed.hostApiVersion === 2) throw new PluginError('invalid_argument', 'Use contributes.configuration for SDK v2', {field: 'contributes.settings'})
  return typed
}
function validSettingDefault(setting) {
  if (setting.type === 'enum') return Boolean(setting.options && unique(setting.options) && setting.options.includes(setting.default))
  if (typeof setting.default !== setting.type || setting.options) return false
  if (setting.type === 'number') return number(setting.min ?? -1e12, setting.max ?? 1e12)(setting.default) && setting.maxLength === undefined
  if (setting.min !== undefined || setting.max !== undefined) return false
  return setting.type === 'string' ? text(setting.maxLength ?? 16_384, 0)(setting.default) : setting.maxLength === undefined
}
export function manifestResources(manifest) {
  const {entry, contributes = {}} = manifest
  return [
    ...new Set(
      [
        entry,
        ...(contributes.commands || []).map(item => item.icon).filter(icon => typeof icon === 'string'),
        ...(contributes.views || []).map(item => (item.renderer === 'standard' ? item.uiEntry : item.entry)),
        ...(contributes.icons || []).map(item => item.entry),
        ...(contributes.themes || []).map(item => item.entry),
        ...(contributes.iconThemes || []).map(item => item.entry),
        ...(contributes.layouts || []).map(item => item.entry),
        ...(contributes.widgets || []).map(item => item.entry),
        ...(contributes.effects || []).map(item => item.entry),
        ...(contributes.presets || []).map(item => item.entry)
      ].filter(Boolean)
    )
  ]
}
