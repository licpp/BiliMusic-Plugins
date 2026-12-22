import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {verifyExecutableManifest} from '../plugins/catalog.mjs'
import {parseLayoutPresentation, parseVisualPresetOptions, validateManifest, validateVisualDocument, VISUAL, VISUAL_OPTIONS_MIN_APP, visualDocumentMinimumApp} from '../plugins/lib/contract.mjs'
import {compareVersions, pluginReleases, releaseIncompatibility, selectCompatibleRelease} from '../plugins/schema.mjs'

const fixture = JSON.parse(await readFile(new URL('./m13-parity.json', import.meta.url), 'utf8'))
const legacyParity = JSON.parse(await readFile(new URL('./m12-parity.json', import.meta.url), 'utf8'))
const crcTable = Uint32Array.from({length: 256}, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value >>> 0
})
function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff]
  return (crc ^ 0xffffffff) >>> 0
}
// The shared samples must remain real archives, so malformed cases are packed
// without running the validating storefront archive builder.
function storedZip(entries) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const [name, content] of entries) {
    const filename = Buffer.from(name, 'utf8')
    const data = Buffer.from(content)
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0x0021, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(filename.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(0x0314, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(0x0021, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(filename.length, 28)
    central.writeUInt32LE((0x81a4 << 16) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    localParts.push(local, filename, data)
    centralParts.push(central, filename)
    offset += local.length + filename.length + data.length
  }
  const central = Buffer.concat(centralParts)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...localParts, central, end])
}
function parityArchive(item) {
  const dropped = new Set(item.archive?.drop ?? [])
  const entries = []
  if (!dropped.has('manifest.json')) entries.push(['manifest.json', JSON.stringify(item.manifest)])
  for (const [path, content] of Object.entries(item.files)) {
    if (!dropped.has(path)) entries.push([path, typeof content === 'string' ? content : JSON.stringify(content)])
  }
  const bytes = storedZip(entries)
  if (item.archive?.tamperByte) bytes[bytes.length - 1] ^= 0xff
  return bytes
}
function parityRelease(manifest, bytes) {
  return {
    format: manifest.format,
    hostApiVersion: manifest.hostApiVersion,
    version: manifest.version,
    minAppVersion: manifest.minAppVersion,
    platforms: manifest.platforms,
    permissions: manifest.permissions,
    ...(manifest.dependencies !== undefined ? {dependencies: manifest.dependencies} : {}),
    ...(manifest.minWebView !== undefined ? {minWebView: manifest.minWebView} : {}),
    changelog: ['R49 parity'],
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length
  }
}
function documentsFor(candidate) {
  const documents = new Map()
  for (const category of ['layouts', 'widgets', 'effects', 'presets']) {
    for (const entry of candidate.manifest.contributes?.[category] ?? []) {
      documents.set(`${candidate.manifest.id}/${category}/${entry.id}`, candidate.files[entry.entry])
    }
  }
  return documents
}
function assertCandidateDocument(candidate) {
  assert.ok(candidate, 'missing parity case')
  const documents = documentsFor(candidate)
  if (candidate.expected.accepted) {
    assert.equal(validateVisualDocument(candidate.manifest, 'presets', candidate.files['presets/player.json'], {documents}), candidate.files['presets/player.json'], candidate.id)
  } else {
    assert.throws(() => validateVisualDocument(candidate.manifest, 'presets', candidate.files['presets/player.json'], {documents}), undefined, candidate.id)
  }
}
function styleOptionPreset(property, value) {
  const positive = fixture.cases.find(item => item.id === 'options-valid-and-basic-all-types')
  const documents = documentsFor(positive)
  const preset = structuredClone(positive.files['presets/player.json'])
  const option = preset.options.find(item => item.id === 'layout_mode')
  option.values = [value]
  option.default = value
  option.bindings[0].property = property
  documents.set('parity.options/presets/player', preset)
  return {preset, documents}
}

test('R49 shared samples publish the 0.6.4 option gate without weakening legacy presets', () => {
  assert.equal(fixture.schemaVersion, 1)
  assert.equal(VISUAL_OPTIONS_MIN_APP, '0.6.4')
  assert.equal(fixture.cases.length, 59)
  assert.equal(fixture.cases.filter(item => item.expected.accepted).length, 4)
  assert.equal(fixture.cases.filter(item => !item.expected.accepted).length, 55)
  assert.equal(fixture.releaseCases.length, 4)
  const positive = fixture.cases.find(item => item.id === 'options-valid-and-basic-all-types')
  const legacy = fixture.cases.find(item => item.id === 'legacy-preset-without-options-valid-min-0-6-3')
  assert.ok(positive && legacy)
  assert.equal(positive.manifest.minAppVersion, '0.6.4')
  assert.equal(legacy.manifest.minAppVersion, '0.6.3')
  assert.equal(positive.expected.accepted, true)
  assert.equal(legacy.expected.accepted, true)
  assert.equal(visualDocumentMinimumApp('presets', positive.files['presets/player.json']), '0.6.4')
  assert.equal(visualDocumentMinimumApp('presets', legacy.files['presets/player.json']), '0.6.0')
  assert.equal(validateManifest(positive.manifest), positive.manifest)
  assert.throws(() => validateVisualDocument(positive.manifest, 'presets', positive.files['presets/player.json']), /package documents/)
  const documents = documentsFor(positive)
  assert.equal(validateVisualDocument(positive.manifest, 'presets', positive.files['presets/player.json'], {documents}), positive.files['presets/player.json'])
  const normalized = parseVisualPresetOptions(positive.files['presets/player.json'])
  assert.equal(normalized.length, 9)
  assert.deepEqual(normalized.filter(option => option.group === '外观').map(option => option.id), ['accent', 'ticks', 'glow'])
  assert.deepEqual(
    (({min, max, step, default: defaultValue}) => ({min, max, step, defaultValue}))(normalized.find(option => option.id === 'ticks')),
    {min: 1, max: 48, step: 2, defaultValue: 3}
  )
  const layoutMode = normalized.find(option => option.id === 'layout_mode')
  assert.deepEqual(layoutMode.values, ['center', 'flex-start'])
  assert.equal(layoutMode.default, 'center')
  const accent = normalized.find(option => option.id === 'accent')
  assert.equal(accent.bindings.length, 4)
  assert.ok(accent.bindings.some(binding => binding.type === 'style' && binding.instancePath === 'root' && binding.part === 'surface' && binding.property === 'color'))
  assert.deepEqual(normalized.find(option => option.id === 'show_extra').when, {option: 'ticks', equals: 3})
  assert.deepEqual(parseVisualPresetOptions(legacy.files['presets/player.json']), [])
})

test('R49 numeric option samples enforce nonzero-origin steps, inherited bounds and target grids', async t => {
  for (const id of [
    'options-valid-narrow-float-grid',
    'options-rejected-number-default-off-step',
    'options-rejected-condition-off-step',
    'options-rejected-number-missing-min-bound',
    'options-rejected-number-missing-max-bound',
    'options-rejected-target-grid-step-misaligned',
    'options-rejected-target-grid-origin-misaligned',
    'options-rejected-target-step-missing-on-option'
  ]) {
    await t.test(id, () => assertCandidateDocument(fixture.cases.find(item => item.id === id)))
  }
})

test('R49 style surface bindings remain scoped to the layout root', async t => {
  for (const id of ['options-valid-and-basic-all-types', 'options-rejected-style-surface-nested']) {
    await t.test(id, () => assertCandidateDocument(fixture.cases.find(item => item.id === id)))
  }
})

test('R49 style enum property samples match SDK, archive and market acceptance', async t => {
  for (const id of [
    'options-rejected-style-enum-invalid-align-items',
    'options-rejected-style-enum-invalid-place-items-modifier',
    'options-rejected-style-enum-invalid-place-items-combo',
    'options-rejected-style-enum-invalid-transform-args',
    'options-rejected-style-enum-invalid-mask-image-args',
    'options-rejected-style-enum-invalid-grid-template-columns-mixed'
  ]) {
    await t.test(id, () => assertCandidateDocument(fixture.cases.find(item => item.id === id)))
  }
})

test('R49 legacy layout presentation keeps bounded static style values without option-only enum rules', () => {
  const candidate = fixture.cases.find(item => item.id === 'legacy-layout-presentation-static-style-valid')
  assert.ok(candidate, 'legacy-layout-presentation-static-style-valid')
  const layout = candidate.files['layouts/player.json']
  assert.doesNotThrow(() => validateVisualDocument(candidate.manifest, 'layouts', layout))
  assert.doesNotThrow(() => parseLayoutPresentation(layout.presentation))
  assert.doesNotThrow(() => parseLayoutPresentation({rules: [{part: 'node', node: 'root', set: {'align-items': 'row'}}]}))
})

test('R49 option style enum bindings use finite values whitelists for valid and invalid values', () => {
  const positive = fixture.cases.find(item => item.id === 'options-valid-and-basic-all-types')
  for (const [property, value] of [
    ['align-items', 'center'],
    ['align-items', 'safe center'],
    ['place-items', 'safe center'],
    ['transform', 'none'],
    ['filter', 'none'],
    ['mask-image', 'none'],
    ['grid-template-columns', 'none'],
    ['grid-column', 'auto'],
    ['grid-row', 'auto'],
    ['overflow', 'hidden']
  ]) {
    const {preset, documents} = styleOptionPreset(property, value)
    assert.doesNotThrow(() => validateVisualDocument(positive.manifest, 'presets', preset, {documents}), `${property}: ${value}`)
  }
  for (const [property, value] of [
    ['align-items', 'row'],
    ['place-items', 'safe'],
    ['place-items', 'safe safe'],
    ['place-items', 'center row'],
    ['transform', 'scale(row)'],
    ['transform', 'scale(.87)'],
    ['filter', 'blur(2px)'],
    ['mask-image', 'linear-gradient(row)'],
    ['grid-template-columns', '1fr none'],
    ['grid-template-columns', '2fr 1fr'],
    ['grid-column', '1 / -1'],
    ['grid-column', '1'],
    ['grid-row', '1'],
    ['overflow', 'hidden auto']
  ]) {
    const {preset, documents} = styleOptionPreset(property, value)
    assert.throws(() => validateVisualDocument(positive.manifest, 'presets', preset, {documents}), undefined, `${property}: ${value}`)
  }
})

test('R49 every enum style property is a finite values whitelist without extra parsers', () => {
  const rules = VISUAL.options.styleEnumRules ?? {}
  const properties = Object.entries(VISUAL.options.styleKinds)
    .filter(([, kind]) => kind === 'enum')
    .map(([property]) => property)
  assert.ok(properties.length > 0)
  assert.deepEqual(Object.keys(rules).sort(), [...properties].sort())
  for (const property of properties) {
    const rule = rules[property]
    assert.ok(rule, property)
    assert.equal(rule.kind, 'values', property)
    assert.deepEqual(Object.keys(rule).sort(), ['kind', 'values'], property)
    assert.ok(Array.isArray(rule.values), property)
    assert.ok(rule.values.length > 0, property)
    assert.equal(new Set(rule.values).size, rule.values.length, property)
  }
  assert.deepEqual(rules.transform, {kind: 'values', values: ['none']})
  assert.deepEqual(rules.filter, {kind: 'values', values: ['none']})
  assert.deepEqual(rules['mask-image'], {kind: 'values', values: ['none']})
  assert.deepEqual(rules['grid-column'], {kind: 'values', values: ['auto']})
  assert.deepEqual(rules['grid-row'], {kind: 'values', values: ['auto']})
  assert.deepEqual(rules['grid-template-columns'], {kind: 'values', values: ['none']})
  assert.deepEqual(rules.overflow, {kind: 'values', values: ['visible', 'hidden', 'clip', 'scroll', 'auto']})
})

test('R49 numeric option runtime checks reject off-grid defaults, conditions and incomplete target bounds', () => {
  const positive = fixture.cases.find(item => item.id === 'options-valid-and-basic-all-types')
  const check = mutate => {
    const files = structuredClone(positive.files)
    mutate(files['presets/player.json'])
    const documents = documentsFor({manifest: positive.manifest, files})
    return () => validateVisualDocument(positive.manifest, 'presets', files['presets/player.json'], {documents})
  }
  assert.throws(check(preset => { preset.options.find(option => option.id === 'ticks').default = 2 }))
  assert.throws(check(preset => { preset.options.find(option => option.id === 'show_extra').when = {option: 'ticks', equals: 2} }))
  assert.throws(check(preset => { delete preset.options.find(option => option.id === 'ticks').min }))
  assert.throws(check(preset => { delete preset.options.find(option => option.id === 'ticks').max }))
  assert.doesNotThrow(check(() => {}))
})

test('R49 real positive, negative and legacy archives agree with market verification', async t => {
  for (const candidate of fixture.cases) {
    await t.test(candidate.id, async () => {
      const bytes = parityArchive(candidate)
      const release = parityRelease(candidate.manifest, bytes)
      const plugin = {id: candidate.manifest.id, releases: [release]}
      if (candidate.expected.accepted) {
        const archive = await verifyExecutableManifest(bytes, plugin, release)
        assert.equal(archive.manifest.id, candidate.manifest.id, candidate.id)
        for (const path of Object.keys(candidate.files)) assert.equal(archive.files.has(path), true, `${candidate.id}: missing ${path}`)
      } else {
        await assert.rejects(() => verifyExecutableManifest(bytes, plugin, release), undefined, candidate.id)
      }
    })
  }
})

test('older R47 parity archives keep their exact accept and reject behavior', async () => {
  assert.equal(legacyParity.schemaVersion, 1)
  assert.ok(legacyParity.cases.length >= 70)
  for (const candidate of legacyParity.cases) {
    const bytes = parityArchive(candidate)
    const release = parityRelease(candidate.manifest, bytes)
    const plugin = {id: candidate.manifest.id, releases: [release]}
    if (candidate.expected.accepted) {
      const archive = await verifyExecutableManifest(bytes, plugin, release)
      assert.equal(archive.manifest.id, candidate.manifest.id, candidate.id)
    } else {
      await assert.rejects(() => verifyExecutableManifest(bytes, plugin, release), undefined, candidate.id)
    }
  }
})

test('R47 and R49 release selection keeps old hosts on legacy packages and enables options on 0.6.4', () => {
  for (const samples of [legacyParity, fixture]) {
    for (const item of samples.releaseCases) {
      const entry = samples.plugins[item.plugin]
      assert.ok(entry, item.id)
      const {catalog, ...snapshot} = item.snapshot
      const options = {...snapshot, revoked: catalog.revoked}
      const selected = pluginReleases(entry, options)
      assert.deepEqual(
        {latest: selected.latest?.version ?? null, installable: selected.installable?.version ?? null, incompatible: selected.incompatible ?? null},
        item.expected,
        item.id
      )
      assert.equal(selectCompatibleRelease(entry, options)?.version ?? null, item.expected.installable, item.id)
      const compatible = entry.releases
        .filter(release => !catalog.revoked.some(revoked => revoked.id === entry.id && revoked.version === release.version))
        .filter(release => !releaseIncompatibility(release, options))
        .map(release => release.version)
        .sort(compareVersions)
      assert.deepEqual(compatible, item.compatibleVersions, item.id)
    }
  }
})
