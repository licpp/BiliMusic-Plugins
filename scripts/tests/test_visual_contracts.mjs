import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {buildPluginArchive, readPluginArchive} from '../plugins/lib/archive.mjs'
import {
  parseLayoutPresentation,
  METHODS,
  PERMISSIONS,
  PROTOCOL_VERSIONS,
  STANDARD_UI_FEATURES,
  VISUAL,
  VISUAL_BUILTIN_LAYOUTS,
  VISUAL_LAYOUT_DERIVATION_MIN_APP,
  VISUAL_MIN_APP,
  VISUAL_OPTIONS_MIN_APP,
  WINDOW_FEATURES,
  isVisualHostControl,
  permissionsForCall,
  validateArgs,
  validateManifest,
  validateVisualDocument,
  visualDocumentMinimumApp,
  visualVersionAtLeast
} from '../plugins/lib/contract.mjs'

const fixture = JSON.parse(await readFile(new URL('./protocols.json', import.meta.url), 'utf8'))
const {visual} = fixture
const invalid = {code: 'invalid_argument'}
const archive = candidate => {
  const files = Object.entries({'manifest.json': JSON.stringify(candidate.manifest), ...candidate.files}).map(([name, content]) => [name, Buffer.from(typeof content === 'string' ? content : JSON.stringify(content))])
  return readPluginArchive(buildPluginArchive(files)).manifest
}
const cloneCase = item => ({
  manifest: structuredClone(item.manifest),
  files: Object.fromEntries(Object.entries(item.files).map(([path, content]) => [path, structuredClone(content)]))
})
const sample = (name, category, contribution) => {
  const source = fixture.visual.samples[name]
  const manifest = structuredClone(source.manifest)
  const file = manifest.contributes[category].find(item => item.id === contribution).entry
  return {manifest, category, document: structuredClone(source.files[file])}
}

test('generated visual contract metadata is the shared sample and advertises no unimplemented runtime protocol', () => {
  assert.deepEqual(visual.metadata, VISUAL)
  assert.equal(VISUAL.schema, 1)
  assert.equal(VISUAL_OPTIONS_MIN_APP, '0.6.4')
  assert.equal(VISUAL.options.minimumApp, '0.6.4')
  assert.deepEqual([...VISUAL.options.targetTypes], ['component', 'effect', 'style', 'region'])
  assert.deepEqual([...VISUAL.options.tiers], ['basic', 'advanced'])
  assert.equal(VISUAL.options.limits.options, 64)
  assert.equal(VISUAL.options.limits.bindings, 16)
  assert.equal(VISUAL.options.styleKinds.color, 'color')
  assert.equal(VISUAL.options.styleKinds.opacity, 'number')
  assert.equal(VISUAL.options.styleKinds.display, 'enum')
  assert.equal(VISUAL.options.stepTolerance, 1e-9)
  const enumProperties = Object.entries(VISUAL.options.styleKinds)
    .filter(([, kind]) => kind === 'enum')
    .map(([property]) => property)
  assert.ok(enumProperties.length > 0)
  for (const property of enumProperties) assert.ok(VISUAL.options.styleEnumRules?.[property], property)
  for (const property of enumProperties) {
    const rule = VISUAL.options.styleEnumRules[property]
    assert.equal(rule.kind, 'values', property)
    assert.deepEqual(Object.keys(rule).sort(), ['kind', 'values'], property)
    assert.ok(rule.values.length > 0, property)
    assert.equal(new Set(rule.values).size, rule.values.length, property)
  }
  assert.deepEqual(VISUAL.options.styleEnumRules.transform, {kind: 'values', values: ['none']})
  assert.deepEqual(VISUAL.options.styleEnumRules.filter, {kind: 'values', values: ['none']})
  assert.deepEqual([...VISUAL.options.styleEnumRules['mask-image'].values], ['none'])
  assert.deepEqual(VISUAL.options.styleEnumRules['grid-column'], {kind: 'values', values: ['auto']})
  assert.deepEqual(VISUAL.options.styleEnumRules['grid-row'], {kind: 'values', values: ['auto']})
  assert.deepEqual(VISUAL.options.styleEnumRules['grid-template-columns'], {kind: 'values', values: ['none']})
  assert.deepEqual(VISUAL.options.styleEnumRules.overflow, {kind: 'values', values: ['visible', 'hidden', 'clip', 'scroll', 'auto']})
  assert.deepEqual(Object.keys(VISUAL.roles), Object.keys(visual.metadata.roles))
  assert.deepEqual(VISUAL.drawing, {backends: ['auto', 'canvas2d', 'pixi', 'three'], layerKinds: ['rect', 'ellipse', 'path', 'bars', 'particles'], limits: {layers: 32, instances: 256, bars: 64}})
  for (const name of ['audio.bands', 'audio.energy', 'audio.peak', 'render.waapi', 'render.canvas2d', 'render.webgl2']) assert.equal(VISUAL.capabilities[name].length, VISUAL.platforms.length, name)
  assert.equal(PROTOCOL_VERSIONS['visual-contributions'], undefined)
  assert.deepEqual([...STANDARD_UI_FEATURES], ['standard-ui.layout', 'standard-ui.display', 'standard-ui.icons', 'standard-ui.input', 'standard-ui.overlay', 'standard-ui.controls', 'standard-ui.menu'])
  for (const name of VISUAL.unsupportedCapabilities) assert.equal(Object.hasOwn(VISUAL.capabilities, name), false, name)
  assert.equal(VISUAL.capabilities['input.wheel'].includes('car'), false)
  assert.deepEqual(Object.keys(visual.samples), ['river', 'luna', 'studio', 'wave', 'derived'])
  assert.equal(visual.cases.length, 137)
})

test('vendored contracts record their source and share the R47 derived-layout rules', async () => {
  const meta = JSON.parse(await readFile(new URL('../plugins/lib/contracts.meta.json', import.meta.url), 'utf8'))
  assert.equal(meta.source, 'https://github.com/licpp/BiliMusic-Desktop')
  assert.equal(meta.baseCommit, '8b1ea4a17894aaaf8937554ba1bbe3e8e8b14ff6')
  assert.match(meta.sdkVersion, /^\d+\.\d+\.\d+$/)
  assert.match(meta.generator, /plugins:contracts.*--market/)
  assert.ok(meta.resync.includes('m12-parity.json'))
  assert.ok(meta.resync.includes('m13-parity.json'))
  assert.deepEqual(
    meta.files.map(item => item.vendored),
    ['scripts/plugins/lib/contract.mjs', 'scripts/tests/protocols.json', 'scripts/tests/m12-parity.json', 'scripts/tests/m13-parity.json']
  )
  const expectedSourceSha256 = {
    'scripts/plugins/lib/contract.mjs': 'ee8907ef95ce238d73b6e583b6155f892197f760cad5b2d8b410c79be046ead8',
    'scripts/tests/protocols.json': '5327a6357ba57c8d23f3cc5b4d915697fc6edbb1b61aa79c659b08f1bfe03691',
    'scripts/tests/m12-parity.json': '93e82de67b2a377998495dfe71bb33ae7e22408f6b2eea2b3e3fe5273c5668bd',
    'scripts/tests/m13-parity.json': 'bd98b22f9a45d86feb9804242ba563a43d61abdc63153eac2fc7a7db1647e839'
  }
  for (const item of meta.files) {
    assert.equal(item.sourceSha256, expectedSourceSha256[item.vendored], item.vendored)
    assert.match(item.sha256, /^[0-9a-f]{64}$/, item.vendored)
    const bytes = await readFile(new URL('../../' + item.vendored, import.meta.url))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256, `resync ${item.vendored} and contracts.meta.json together`)
  }
  assert.equal(VISUAL_MIN_APP, '0.6.0')
  assert.equal(VISUAL_LAYOUT_DERIVATION_MIN_APP, '0.6.3')
  assert.equal(VISUAL_OPTIONS_MIN_APP, '0.6.4')
  assert.equal(VISUAL.minimumApp, '0.6.0')
  assert.equal(VISUAL.layoutDerivation.minimumApp, '0.6.3')
  assert.equal(visualVersionAtLeast('0.6.3', '0.6.3'), true)
  assert.equal(visualVersionAtLeast('0.6.2', '0.6.3'), false)
  assert.equal(visualVersionAtLeast('0.6.3.0', '0.6.3'), false)
  assert.equal(visualDocumentMinimumApp('layouts', {base: 'builtin/player@1', adjustments: []}), '0.6.3')
  assert.equal(visualDocumentMinimumApp('layouts', {root: {type: 'space'}, surface: 'player'}), '0.6.0')
  assert.equal(visualDocumentMinimumApp('effects', {base: 'builtin/player@1'}), '0.6.0')
  assert.equal(VISUAL_BUILTIN_LAYOUTS.length, 10)
  assert.ok(VISUAL_BUILTIN_LAYOUTS.some(record => record.reference === 'builtin/player@1'))
  assert.equal(isVisualHostControl('playPause'), true)
  assert.equal(isVisualHostControl('privateAction'), false)
  assert.ok(VISUAL.hostControls.includes('playPause'))
})

test('generated drawing and desktop window protocols stay wired into SDK validation', () => {
  assert.deepEqual(
    [...WINDOW_FEATURES],
    ['window.create', 'window.update', 'window.setAlwaysOnTop', 'window.setClickThrough', 'window.setPosition', 'window.setTransparent', 'window.close', 'window.floating', 'window.floating.alwaysOnTop', 'window.floating.clickThrough', 'window.floating.position', 'window.floating.transparent']
  )
  assert.equal(PERMISSIONS.includes('window.floating'), true)
  assert.equal(PERMISSIONS.includes('storage.blob'), true)
  assert.equal(PERMISSIONS.includes('mcp.serve'), true)
  for (const method of ['window.create', 'window.update', 'window.setAlwaysOnTop', 'window.setClickThrough', 'window.setPosition', 'window.setTransparent', 'window.close']) {
    assert.equal(METHODS[method].permission, 'window.floating', method)
    assert.deepEqual(permissionsForCall(method, []), ['window.floating'], method)
  }
  const open = fixture.examples.WindowOpenInput
  const frame = fixture.examples.WindowFrame
  assert.doesNotThrow(() => validateArgs('window.create', [open]))
  assert.doesNotThrow(() => validateArgs('window.update', ['handle', frame]))
  assert.doesNotThrow(() => validateArgs('window.setPosition', ['handle', {x: -10, y: 20, width: 720, height: 176}]))
  assert.doesNotThrow(() => validateArgs('window.setAlwaysOnTop', ['handle', true]))
  assert.doesNotThrow(() => validateArgs('window.setClickThrough', ['handle', false]))
  assert.doesNotThrow(() => validateArgs('window.setTransparent', ['handle', true]))
  assert.doesNotThrow(() => validateArgs('window.close', ['handle']))
  const invalid = {code: 'invalid_argument'}
  for (const call of [
    ['window.create', [{area: 'floating-lyrics', url: 'https://example.com/lyrics.html'}]],
    ['window.create', [{area: 'https://example.com'}]],
    ['window.create', [{area: 'floating-lyrics', position: {x: 0, y: 0, width: 10, height: 10}}]],
    ['window.update', ['handle', {...frame, url: 'https://example.com'}]],
    ['window.update', ['handle', {...frame, lines: [{timeMs: 0, text: 'Hi', src: 'https://example.com'}]}]],
    ['window.update', ['handle', {...frame, activeColor: 'red'}]],
    ['window.update', ['handle', {...frame, theme: 'system'}]],
    ['window.update', ['handle', {...frame, position: -1}]],
    ['window.update', ['handle', {...frame, lines: Array.from({length: 401}, (_, index) => ({timeMs: index, text: 'line'}))}]],
    ['window.setPosition', ['handle', {x: 100001, y: 0}]],
    ['window.setAlwaysOnTop', ['handle', 'yes']]
  ])
    assert.throws(() => validateArgs(...call), invalid, call[0])
  const wave = sample('wave', 'effects', 'spectrum-backdrop')
  assert.doesNotThrow(() => validateVisualDocument(wave.manifest, 'effects', wave.document))
  const missingWebgl = structuredClone(wave.document)
  missingWebgl.capabilities = missingWebgl.capabilities.filter(name => name !== 'render.webgl2')
  assert.throws(() => validateVisualDocument(wave.manifest, 'effects', missingWebgl), invalid)
  const missingCanvas = {...structuredClone(missingWebgl), drawing: {...structuredClone(missingWebgl.drawing), backend: 'canvas2d'}}
  assert.throws(() => validateVisualDocument(wave.manifest, 'effects', missingCanvas), invalid)
  const windowCapability = {...structuredClone(sample('studio', 'widgets', 'dial').document), capabilities: [...sample('studio', 'widgets', 'dial').document.capabilities, 'window.floating']}
  assert.throws(() => validateVisualDocument(sample('studio', 'widgets', 'dial').manifest, 'widgets', windowCapability), invalid)
})

test('shared visual positive and negative cases agree across contract and archive validation', () => {
  assert.ok(visual.cases.length >= 60)
  let roles = 0
  for (const item of visual.cases) {
    const candidate = cloneCase(item)
    if (item.id.startsWith('role-')) roles++
    if (item.error) {
      assert.throws(() => archive(candidate), undefined, item.id)
      if (!item.id.startsWith('manifest-')) {
        const declaration = candidate.manifest.contributes[item.category]?.find(entry => candidate.files[entry.entry] !== undefined) ?? candidate.manifest.contributes[item.category]?.[0]
        if (declaration && candidate.files[declaration.entry] !== undefined) {
          assert.throws(() => validateVisualDocument(candidate.manifest, item.category, candidate.files[declaration.entry]), invalid, item.id)
        }
      }
    } else {
      assert.equal(validateManifest(candidate.manifest), candidate.manifest, item.id)
      assert.deepEqual(archive(candidate), candidate.manifest, item.id)
    }
  }
  assert.equal(roles, Object.keys(VISUAL.roles).length)
  const replaceCases = new Map(visual.cases.map(item => [item.id, item.error]))
  assert.equal(replaceCases.has('layout-derived-replace-added-regions'), true)
  assert.equal(replaceCases.get('layout-derived-replace-added-regions'), null)
  for (const id of ['layout-derived-replace-region-id', 'layout-derived-replace-nested-region', 'layout-derived-replace-hidden-base-region']) {
    assert.equal(replaceCases.get(id), 'invalid_argument', id)
  }
})

test('visual samples are data-only packages with the optional four contribution arrays', () => {
  for (const name of ['river', 'luna', 'studio', 'wave', 'derived']) {
    const manifest = visual.samples[name].manifest
    assert.equal(manifest.entry, null)
    assert.equal(manifest.hostApiVersion, 2)
    assert.deepEqual(manifest.permissions, name === 'studio' ? [{name: 'player.control'}] : [])
    assert.equal(validateManifest(manifest), manifest)
    assert.deepEqual(archive({manifest, files: visual.samples[name].files}), manifest)
  }
  const sampleManifest = visual.samples.river.manifest
  assert.ok(sampleManifest.contributes.effects.every(item => Object.keys(item).sort().join(',') === 'entry,id,title'))
  for (const category of ['layouts', 'widgets', 'effects', 'presets']) {
    assert.throws(() => validateManifest({...structuredClone(visual.samples.river.manifest), contributes: {[category]: [{id: 'x', title: 'X', entry: `${category}/../x.json`}]}}), invalid)
    assert.throws(() => validateManifest({...structuredClone(visual.samples.river.manifest), contributes: {[category]: [{id: 'x', title: 'X', entry: `${category}/x.txt`}]}}), invalid)
    assert.throws(() => validateManifest({...structuredClone(visual.samples.river.manifest), contributes: {[category]: [{id: 'x', title: 'X', entry: `${category}/x.json`, style: 'x'}]}}), invalid)
    assert.throws(() => validateManifest({...structuredClone(visual.samples.river.manifest), contributes: {[category]: [{id: 'x', title: 'X', entry: 'wrong/x.json'}]}}), invalid)
  }
  assert.throws(
    () =>
      validateManifest({
        ...structuredClone(visual.samples.river.manifest),
        contributes: {
          effects: [
            {id: 'same', title: 'A', entry: 'effects/a.json'},
            {id: 'same', title: 'B', entry: 'effects/b.json'}
          ]
        }
      }),
    invalid
  )
  assert.throws(() => validateManifest({...structuredClone(visual.samples.river.manifest), hostApiVersion: 1}), invalid)
  assert.throws(() => validateManifest({...structuredClone(visual.samples.river.manifest), minAppVersion: '0.5.4'}), invalid)
  assert.throws(() => validateManifest({...structuredClone(visual.samples.river.manifest), contributes: {effects: []}, permissions: [{name: 'unknown.permission'}]}), invalid)
  assert.throws(() => archive({manifest: visual.samples.river.manifest, files: {}}), /Missing plugin package resource/)
  assert.throws(() => archive({manifest: visual.samples.river.manifest, files: {'effects/depth.json': '{not json'}}), /Invalid visual JSON document/)
  assert.throws(() => archive({manifest: visual.samples.river.manifest, files: {'effects/depth.json': visual.samples.river.files['effects/depth.json'], 'effects/../evil.json': {}}}), /Invalid plugin package path/)
})

test('visual budget boundaries accept the exact maxima and reject one more', () => {
  const base = sample('river', 'effects', 'depth')
  const document = base.document
  assert.doesNotThrow(() => validateVisualDocument(base.manifest, 'effects', {...structuredClone(document), capabilities: undefined}))
  const capabilities = new Set(document.capabilities)
  const make = overrides => ({...structuredClone(document), ...overrides})
  assert.doesNotThrow(() =>
    validateVisualDocument(
      base.manifest,
      'effects',
      make({
        tracks: Array.from({length: VISUAL.limits.tracks}, () => ({
          target: 'destination.content',
          property: 'opacity',
          keys: [
            [0, 0],
            [1, 1]
          ]
        }))
      })
    )
  )
  assert.throws(
    () =>
      validateVisualDocument(
        base.manifest,
        'effects',
        make({
          tracks: Array.from({length: VISUAL.limits.tracks + 1}, () => ({
            target: 'destination.content',
            property: 'opacity',
            keys: [
              [0, 0],
              [1, 1]
            ]
          }))
        })
      ),
    invalid
  )
  assert.doesNotThrow(() => validateVisualDocument(base.manifest, 'effects', make({tracks: [{target: 'destination.content', property: 'opacity', keys: Array.from({length: VISUAL.limits.keyframes}, (_, index) => [index / (VISUAL.limits.keyframes - 1), 0.5])}]})))
  assert.throws(() => validateVisualDocument(base.manifest, 'effects', make({tracks: [{target: 'destination.content', property: 'opacity', keys: Array.from({length: VISUAL.limits.keyframes + 1}, (_, index) => [index / VISUAL.limits.keyframes, 0.5])}]})), invalid)
  const chain = length => Array.from({length}, (_, index) => (index === 0 ? {id: 'n0', op: 'const', value: 0} : {id: `n${index}`, op: 'sin', inputs: [`n${index - 1}`]}))
  const nodeCapabilities = [...new Set([...capabilities, 'visual.keyframes'])]
  assert.doesNotThrow(() => validateVisualDocument(base.manifest, 'effects', make({capabilities: nodeCapabilities, nodes: chain(VISUAL.limits.depth)})))
  assert.throws(() => validateVisualDocument(base.manifest, 'effects', make({capabilities: nodeCapabilities, nodes: chain(VISUAL.limits.depth + 1)})), invalid)
  const flat = Array.from({length: VISUAL.limits.nodes}, (_, index) => ({id: `n${index}`, op: 'const', value: 0}))
  assert.doesNotThrow(() => validateVisualDocument(base.manifest, 'effects', make({capabilities: nodeCapabilities, nodes: flat})))
  assert.throws(() => validateVisualDocument(base.manifest, 'effects', make({capabilities: nodeCapabilities, nodes: [...flat, {id: 'extra', op: 'const', value: 0}]})), invalid)
})

test('visual platform, capability, permission and action negatives are explicit', () => {
  const widget = sample('studio', 'widgets', 'dial')
  const carManifest = {...structuredClone(widget.manifest), platforms: ['car']}
  const wheel = {...structuredClone(widget.document), platforms: ['car'], capabilities: [...widget.document.capabilities, 'input.wheel']}
  assert.throws(() => validateVisualDocument(carManifest, 'widgets', wheel), invalid)
  const noPermission = {...structuredClone(widget.manifest), permissions: []}
  assert.throws(() => validateVisualDocument(noPermission, 'widgets', widget.document), invalid)
  const unknownAction = {...structuredClone(widget.document), gestures: [{id: 'g', kind: 'tap', bindings: [{event: 'tap', action: 'player.destroy'}]}]}
  assert.throws(() => validateVisualDocument(widget.manifest, 'widgets', unknownAction), invalid)
  const outOfRange = {...structuredClone(widget.document), gestures: [{id: 'g', kind: 'drag', axis: 'x', bindings: [{event: 'update', action: 'player.setVolume', mapping: {input: 'progress', inMin: 0, inMax: 1, outMin: 0, outMax: 2}}]}]}
  assert.throws(() => validateVisualDocument(widget.manifest, 'widgets', outOfRange), invalid)
  const unsupportedSurface = {...structuredClone(widget.document), surfaces: ['hologram']}
  assert.throws(() => validateVisualDocument(widget.manifest, 'widgets', unsupportedSurface), invalid)
})

const visualWidget = root => ({
  schema: 1,
  surfaces: ['compact-player'],
  accessibleName: 'Widget',
  capabilities: ['visual.widgets', 'visual.layout'],
  platforms: ['macos'],
  root
})
const visualLayout = (root, breakpoints) => ({
  schema: 1,
  surface: 'player',
  capabilities: ['visual.layout'],
  platforms: ['macos'],
  root,
  ...(breakpoints ? {breakpoints} : {})
})
function visualPackage({widgets = {}, layouts = {}}) {
  const contributes = {}
  const files = {}
  const widgetIds = Object.keys(widgets)
  const layoutIds = Object.keys(layouts)
  if (widgetIds.length) {
    contributes.widgets = widgetIds.map(id => ({id, title: id, entry: `widgets/${id}.json`}))
    for (const id of widgetIds) files[`widgets/${id}.json`] = visualWidget(widgets[id])
  }
  if (layoutIds.length) {
    contributes.layouts = layoutIds.map(id => ({id, title: id, entry: `layouts/${id}.json`}))
    for (const id of layoutIds) {
      const {root, breakpoints, ...rest} = layouts[id]
      files[`layouts/${id}.json`] = {...rest, ...visualLayout(root, breakpoints)}
    }
  }
  return {
    manifest: {
      format: 'bmplugin/1',
      id: 'studio.split',
      version: '1.0.0',
      hostApiVersion: 2,
      minAppVersion: '0.6.0',
      platforms: ['macos'],
      entry: null,
      permissions: [],
      dependencies: [],
      contributes
    },
    files
  }
}
function fanWidgets(levels) {
  const widgets = {base: {type: 'space'}}
  for (let level = 1; level <= levels; level++) {
    const previous = level === 1 ? 'base' : `fan${level - 1}`
    widgets[`fan${level}`] = {
      type: 'row',
      children: [
        {type: 'component', ref: `studio.split/widgets/${previous}`},
        {type: 'widget', ref: `studio.split/widgets/${previous}`}
      ]
    }
  }
  return widgets
}

test('visual reference graphs reject same-package widget/component cycles', () => {
  const selfLoop = visualPackage({widgets: {self: {type: 'widget', ref: 'studio.split/widgets/self'}}})
  assert.throws(() => archive(selfLoop), /Visual reference cycle/)
  const doubleLoop = visualPackage({
    widgets: {
      first: {type: 'widget', ref: 'studio.split/widgets/second'},
      second: {type: 'component', ref: 'studio.split/widgets/first'}
    }
  })
  assert.throws(() => archive(doubleLoop), /Visual reference cycle/)
})

test('visual expansion budgets count every DAG reuse across documents and breakpoints', () => {
  assert.doesNotThrow(() => archive(visualPackage({widgets: fanWidgets(5)})))
  assert.throws(() => archive(visualPackage({widgets: fanWidgets(24)})), /depth exceeds/)
  const reused = {
    base: {type: 'space'},
    wide: {
      type: 'row',
      children: Array.from({length: 127}, () => ({type: 'component', ref: 'studio.split/widgets/base'}))
    },
    reused: {
      type: 'row',
      children: [
        {type: 'component', ref: 'studio.split/widgets/wide'},
        {type: 'widget', ref: 'studio.split/widgets/wide'}
      ]
    }
  }
  assert.throws(() => archive(visualPackage({widgets: reused})), /node limit/)
  const chain = length => {
    const widgets = {}
    for (let index = 1; index < length; index++) widgets[`w${index}`] = {type: 'widget', ref: `studio.split/widgets/w${index + 1}`}
    widgets[`w${length}`] = {type: 'space'}
    return widgets
  }
  assert.doesNotThrow(() => archive(visualPackage({widgets: chain(VISUAL.limits.depth)})))
  assert.throws(() => archive(visualPackage({widgets: chain(VISUAL.limits.depth + 1)})), /depth exceeds/)
  const widgets = {
    base: {type: 'space'},
    block: {
      type: 'row',
      children: Array.from({length: 127}, () => ({type: 'component', ref: 'studio.split/widgets/base'}))
    }
  }
  const reference = {type: 'component', ref: 'studio.split/widgets/block'}
  assert.doesNotThrow(() => archive(visualPackage({widgets, layouts: {exact: {root: reference}}})))
  assert.throws(
    () =>
      archive(
        visualPackage({
          widgets,
          layouts: {over: {root: reference, breakpoints: [{minWidth: 0, root: {type: 'space'}}]}}
        })
      ),
    /layout expansion exceeds its node limit/
  )
})

test('host and cross-package visual references stay leaves during expansion', () => {
  const hostChain = length => {
    const widgets = {}
    for (let index = 1; index < length; index++) widgets[`w${index}`] = {type: 'widget', ref: `studio.split/widgets/w${index + 1}`}
    widgets[`w${length}`] = {type: 'component', ref: 'host/controls/playPause'}
    return widgets
  }
  assert.doesNotThrow(() => archive(visualPackage({widgets: hostChain(VISUAL.limits.depth)})))
  const external = visualPackage({layouts: {external: {root: {type: 'component', ref: 'other.author/widgets/dial'}}}})
  external.manifest.dependencies = [{id: 'other.author', range: '>=1.0.0'}]
  assert.doesNotThrow(() => archive(external))
})

test('layout presentation accepts scoped gradients and rejects selectors and remote styles', () => {
  const style = (node, background) => parseLayoutPresentation({rules: [{node, part: 'node', set: {background}}]})
  assert.equal(style('panel', 'linear-gradient(90deg, #fff, #333)').rules.length, 1)
  assert.throws(() => style('body *', 'red'))
  assert.throws(() => style('panel', 'url(https://example.org/image.png)'))
})

test('legacy layout presentation keeps bounded static style values without option-only enum rules', () => {
  const style = set => parseLayoutPresentation({rules: [{part: 'node', node: 'root', set}]})
  assert.equal(style({transform: 'scale(.87)', 'grid-template-columns': '2fr 1fr', 'font-family': 'Georgia'}).rules.length, 1)
  assert.equal(style({'align-items': 'row'}).rules.length, 1)
  assert.equal(style({display: 'blocky'}).rules.length, 1)
  assert.equal(style({overflow: 'visible hidden visible'}).rules.length, 1)
  assert.throws(() => style({background: 'url(https://example.org/image.png)'}))
  assert.throws(() => style({content: 'x'}))
})
