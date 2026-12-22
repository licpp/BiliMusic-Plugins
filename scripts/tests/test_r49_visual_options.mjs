import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {verifyExecutableManifest} from '../plugins/catalog.mjs'
import {parseVisualPresetOptions, validateManifest, validateVisualDocument, VISUAL_OPTIONS_MIN_APP, visualDocumentMinimumApp} from '../plugins/lib/contract.mjs'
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

test('R49 shared samples publish the 0.6.4 option gate without weakening legacy presets', () => {
  assert.equal(fixture.schemaVersion, 1)
  assert.equal(VISUAL_OPTIONS_MIN_APP, '0.6.4')
  assert.equal(fixture.cases.length, 43)
  assert.equal(fixture.cases.filter(item => item.expected.accepted).length, 2)
  assert.equal(fixture.cases.filter(item => !item.expected.accepted).length, 41)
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
  assert.deepEqual(parseVisualPresetOptions(legacy.files['presets/player.json']), [])
})

test('R49 real positive, negative and legacy archives agree with market verification', async () => {
  for (const candidate of fixture.cases) {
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
