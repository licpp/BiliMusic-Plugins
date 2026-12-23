import assert from 'node:assert/strict'
import {createHash, generateKeyPairSync} from 'node:crypto'
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {buildPluginArchive} from '../plugins/lib/archive.mjs'
import {validateVisualDocument} from '../plugins/lib/contract.mjs'
import {buildDesktopV4, compareVersions, createDesktopTrust, pluginReleases, releaseIncompatibility, selectCompatibleRelease, verifyDesktopV4Snapshot, verifyExecutableManifest} from '../plugins/catalog.mjs'
import {permissionDiff, scanArchive, scanSubmission, submissionReport} from '../plugins/scan-submission.mjs'
import {validatePluginEntry} from '../plugins/schema.mjs'

const fixture = JSON.parse(await readFile(new URL('./protocols.json', import.meta.url), 'utf8'))
const parity = JSON.parse(await readFile(new URL('./m12-parity.json', import.meta.url), 'utf8'))
const optionsParity = JSON.parse(await readFile(new URL('./m13-parity.json', import.meta.url), 'utf8'))
const json = value => JSON.stringify(value, null, 2)
const allPlatforms = ['macos', 'windows', 'linux', 'ios', 'android', 'car', 'harmony']
const author = {id: 'community', name: 'Community maintainer', description: 'Community plugins'}
const plugin = {id: 'community.visual', name: 'Visual', description: 'Visual composition', author: author.id, category: 'tool', keywords: [], repository: 'https://github.com/example/visual'}
const releaseUrl = version => `https://github.com/example/visual/releases/download/v${version}/visual.bmplugin`

const crcTable = Uint32Array.from({length: 256}, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value >>> 0
})
function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff]
  return (crc ^ 0xffffffff) >>> 0
}
// Release assets are untrusted input. Build malformed archives without the
// validating storefront packer so rejection paths can be exercised.
function rawZip(files) {
  const data = []
  const central = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const filename = Buffer.from(name)
    const source = Buffer.from(typeof content === 'string' ? content : json(content))
    const crc = crc32(source)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0x0021, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(source.length, 18)
    local.writeUInt32LE(source.length, 22)
    local.writeUInt16LE(filename.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(0x0314, 4)
    entry.writeUInt16LE(20, 6)
    entry.writeUInt16LE(0x0800, 8)
    entry.writeUInt16LE(0, 10)
    entry.writeUInt16LE(0x0021, 14)
    entry.writeUInt32LE(crc, 16)
    entry.writeUInt32LE(source.length, 20)
    entry.writeUInt32LE(source.length, 24)
    entry.writeUInt16LE(filename.length, 28)
    entry.writeUInt32LE((0x81a4 << 16) >>> 0, 38)
    entry.writeUInt32LE(offset, 42)
    data.push(local, filename, source)
    central.push(entry, filename)
    offset += local.length + filename.length + source.length
  }
  const centralBytes = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  const count = Object.keys(files).length
  end.writeUInt16LE(count, 8)
  end.writeUInt16LE(count, 10)
  end.writeUInt32LE(centralBytes.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...data, centralBytes, end])
}

function parityArchive(item) {
  const drop = new Set(item.archive?.drop ?? [])
  const entries = {}
  if (!drop.has('manifest.json')) entries['manifest.json'] = item.manifest
  for (const [path, content] of Object.entries(item.files)) if (!drop.has(path)) entries[path] = content
  const bytes = rawZip(entries)
  if (item.archive?.tamperByte) bytes[bytes.length - 1] ^= 0xff
  return bytes
}

function parityRelease(item, bytes) {
  const source = item.manifest
  return {
    format: source.format,
    hostApiVersion: source.hostApiVersion,
    version: source.version,
    minAppVersion: source.minAppVersion,
    platforms: source.platforms,
    permissions: source.permissions,
    ...(source.dependencies !== undefined ? {dependencies: source.dependencies} : {}),
    ...(source.minWebView !== undefined ? {minWebView: source.minWebView} : {}),
    changelog: ['R47 parity'],
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length
  }
}

function visualRelease(sampleName, {version = '1.0.0', hosted = true, manifest = {}, documents = {}, files = {}, code, release = {}} = {}) {
  const source = fixture.visual.samples[sampleName]
  const nextManifest = {...structuredClone(source.manifest), id: plugin.id, version, ...structuredClone(manifest)}
  const content = Object.fromEntries(Object.entries(source.files).map(([path, value]) => [path, structuredClone(value)]))
  for (const [path, value] of Object.entries(documents)) content[path] = value
  for (const [path, value] of Object.entries(files)) content[path] = value
  if (code !== undefined) {
    nextManifest.entry = 'code/main.js'
    content['code/main.js'] = code
  }
  const archived = Object.fromEntries(Object.entries({'manifest.json': nextManifest, ...content}).map(([path, value]) => [path, typeof value === 'string' ? value : json(value)]))
  const bytes = buildPluginArchive(Object.entries(archived).map(([path, value]) => [path, Buffer.from(value)]))
  const {id, entry, contributes, ...fields} = nextManifest
  const metadata = {
    ...fields,
    version,
    changelog: ['Visual release'],
    ...(hosted ? {releaseUrl: releaseUrl(version), sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length} : {}),
    ...release
  }
  return {bytes, metadata, manifest: nextManifest, files: archived}
}

async function submissionFixture(t, starting) {
  const root = await mkdtemp(join(tmpdir(), 'plugin-visual-scan-'))
  t.after(() => rm(root, {recursive: true, force: true}))
  const baseline = join(root, 'base')
  const source = join(root, 'head')
  await mkdir(join(baseline, 'authors'), {recursive: true})
  await mkdir(join(baseline, 'packages', plugin.id), {recursive: true})
  await writeFile(join(baseline, 'authors', 'community.json'), json(author))
  if (starting) {
    await writeFile(join(baseline, 'packages', plugin.id, 'plugin.json'), json({...plugin, releases: [starting.metadata]}))
    if (!starting.metadata.releaseUrl) await writeFile(join(baseline, 'packages', plugin.id, `${starting.metadata.version}.bmplugin`), starting.bytes)
  }
  await cp(baseline, source, {recursive: true})
  if (!starting) await rm(join(baseline, 'packages', plugin.id), {recursive: true})
  return {
    baseline,
    source,
    setPlugin: (releases, extra = {}) => writeFile(join(source, 'packages', plugin.id, 'plugin.json'), json({...plugin, ...extra, releases})),
    scan: (next, options = {}) =>
      scanSubmission({
        baseline,
        source,
        checkRepository: async () => true,
        prAuthor: 'Contributor',
        fetchAsset: async asset => (asset.href === next?.metadata.releaseUrl ? new Response(next.bytes) : new Response(null, {status: 404})),
        ...options
      })
  }
}

test('shared visual packages pass submission scanning and remain manual review', async t => {
  const candidate = visualRelease('river')
  const data = await submissionFixture(t)
  await data.setPlugin([candidate.metadata])
  const result = await data.scan(candidate)
  assert.deepEqual(result.failures, [])
  assert.deepEqual(result.warnings, [])
  assert.equal(result.classification, 'new-plugin')
  assert.equal(result.risk_level, 'L1')
  assert.equal(result.auto_merge_eligible, false)
  assert.ok(result.reasons.includes('视觉贡献需要维护者审核'))
  const report = submissionReport(result)
  assert.match(report, /🟡 L1/)
  assert.match(report, /视觉贡献需要维护者审核/)
  assert.match(report, /声明权限 · 无/)
})

test('shared R47 parity archives match market executable archive validation', async () => {
  assert.equal(parity.schemaVersion, 1)
  assert.ok(parity.cases.length >= 70)
  const replaceExpectations = {
    'derived-valid-replace-added-regions': true,
    'derived-rejected-replace-foreign-region': false,
    'derived-rejected-replace-nested-foreign-region': false,
    'derived-rejected-replace-hidden-base-region': false
  }
  for (const [id, accepted] of Object.entries(replaceExpectations)) {
    assert.equal(parity.cases.find(item => item.id === id)?.expected.accepted, accepted, id)
  }
  const ids = new Set()
  for (const item of parity.cases) {
    assert.equal(ids.has(item.id), false, item.id)
    ids.add(item.id)
    const bytes = parityArchive(item)
    const release = parityRelease(item, bytes)
    if (item.expected.accepted) {
      const archive = await verifyExecutableManifest(bytes, {id: item.manifest.id}, release)
      assert.equal(archive.manifest.id, item.manifest.id, item.id)
      for (const path of Object.keys(item.files)) assert.equal(archive.files.has(path), true, `${item.id}: missing ${path}`)
    } else {
      await assert.rejects(() => verifyExecutableManifest(bytes, {id: item.manifest.id}, release), undefined, item.id)
    }
  }
})

test('shared R47 release samples match market package selection and keep legacy packages', () => {
  assert.ok(parity.releaseCases.length >= 8)
  for (const item of parity.releaseCases) {
    const entry = parity.plugins[item.plugin]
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
})

function replaceText(value, from, to) {
  if (typeof value === 'string') return value.split(from).join(to)
  if (Array.isArray(value)) return value.map(item => replaceText(item, from, to))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceText(item, from, to)]))
  return value
}
function optionsRelease(caseId, {version = '1.0.0', minAppVersion} = {}) {
  const source = optionsParity.cases.find(item => item.id === caseId)
  assert.ok(source, caseId)
  const manifest = replaceText(structuredClone(source.manifest), source.manifest.id, plugin.id)
  manifest.version = version
  if (minAppVersion !== undefined) manifest.minAppVersion = minAppVersion
  const files = replaceText(structuredClone(source.files), source.manifest.id, plugin.id)
  const bytes = rawZip(Object.fromEntries([['manifest.json', manifest], ...Object.entries(files)]))
  const metadata = {
    format: manifest.format,
    hostApiVersion: manifest.hostApiVersion,
    version: manifest.version,
    minAppVersion: manifest.minAppVersion,
    platforms: manifest.platforms,
    permissions: manifest.permissions,
    changelog: ['R49 preset options'],
    releaseUrl: releaseUrl(version),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length
  }
  return {bytes, metadata, manifest, files}
}

test('R49 preset option submissions require 0.6.4 while legacy presets remain reviewable', async t => {
  for (const caseId of [
    'options-valid-and-basic-all-types',
    'options-valid-narrow-float-grid',
    'legacy-preset-without-options-valid-min-0-6-3',
    'legacy-layout-presentation-static-style-valid'
  ]) {
    const candidate = optionsRelease(caseId)
    const data = await submissionFixture(t)
    await data.setPlugin([candidate.metadata])
    const result = await data.scan(candidate)
    assert.deepEqual(result.failures, [], caseId)
    assert.deepEqual(result.warnings, [], caseId)
    assert.equal(result.risk_level, 'L1', caseId)
    assert.equal(result.auto_merge_eligible, false, caseId)
    assert.ok(result.reasons.includes('视觉贡献需要维护者审核'), caseId)
  }
  const downgraded = optionsRelease('options-valid-and-basic-all-types', {minAppVersion: '0.6.3'})
  const data = await submissionFixture(t)
  await data.setPlugin([downgraded.metadata])
  const failed = await data.scan(downgraded)
  assert.match(failed.failures.join(), /Invalid Release archive or manifest/)
  assert.equal(failed.auto_merge_eligible, false)
})

test('R49 invalid option archives stay blocked before review without adding a review exception', async t => {
  for (const caseId of [
    'options-rejected-number-default-off-step',
    'options-rejected-condition-off-step',
    'options-rejected-number-missing-min-bound',
    'options-rejected-number-missing-max-bound',
    'options-rejected-target-grid-step-misaligned',
    'options-rejected-target-grid-origin-misaligned',
    'options-rejected-target-step-missing-on-option',
    'options-rejected-style-surface-nested',
    'options-rejected-style-enum-invalid-align-items',
    'options-rejected-style-enum-invalid-place-items-modifier',
    'options-rejected-style-enum-invalid-place-items-combo',
    'options-rejected-style-enum-invalid-transform-args',
    'options-rejected-style-enum-invalid-mask-image-args',
    'options-rejected-style-enum-invalid-grid-template-columns-mixed'
  ]) {
    const candidate = optionsRelease(caseId)
    const data = await submissionFixture(t)
    await data.setPlugin([candidate.metadata])
    const result = await data.scan(candidate)
    assert.match(result.failures.join(), /Invalid Release archive or manifest/, caseId)
    assert.equal(result.auto_merge_eligible, false, caseId)
  }
})

test('derived built-in layout submissions require 0.6.3 while legacy visual releases stay compatible', async t => {
  const accepted = visualRelease('derived', {version: '2.0.0', manifest: {id: plugin.id, minAppVersion: '0.6.3'}})
  const data = await submissionFixture(t)
  await data.setPlugin([accepted.metadata])
  const result = await data.scan(accepted)
  assert.deepEqual(result.failures, [])
  assert.deepEqual(result.warnings, [])
  assert.equal(result.risk_level, 'L1')
  assert.ok(result.reasons.includes('视觉贡献需要维护者审核'))

  const lowFiles = Object.fromEntries(Object.entries(accepted.files).filter(([path]) => path !== 'manifest.json'))
  const lowBytes = rawZip({'manifest.json': {...accepted.manifest, version: '2.0.1', minAppVersion: '0.6.2'}, ...lowFiles})
  const rejected = {
    bytes: lowBytes,
    metadata: {
      ...accepted.metadata,
      version: '2.0.1',
      minAppVersion: '0.6.2',
      releaseUrl: releaseUrl('2.0.1'),
      sha256: createHash('sha256').update(lowBytes).digest('hex'),
      size: lowBytes.length,
      changelog: ['Derived layout below 0.6.3']
    }
  }
  const low = await submissionFixture(t)
  await low.setPlugin([rejected.metadata])
  const failed = await low.scan(rejected)
  assert.match(failed.failures.join(), /Invalid Release archive or manifest/)
  assert.equal(failed.auto_merge_eligible, false)

  const legacy = visualRelease('river', {version: '1.0.0', manifest: {id: plugin.id, minAppVersion: '0.6.0'}})
  const old = await submissionFixture(t)
  await old.setPlugin([legacy.metadata])
  const routine = await old.scan(legacy)
  assert.deepEqual(routine.failures, [])
  assert.equal(routine.risk_level, 'L1')
})

test('drawing and audio visual packages pass submission scanning with manual review', async t => {
  const candidate = visualRelease('wave')
  const data = await submissionFixture(t)
  await data.setPlugin([candidate.metadata])
  const result = await data.scan(candidate)
  assert.deepEqual(result.failures, [])
  assert.deepEqual(result.warnings, [])
  assert.equal(result.risk_level, 'L1')
  assert.equal(result.auto_merge_eligible, false)
  assert.ok(result.reasons.includes('视觉贡献需要维护者审核'))
})

test('platform-specific required and optional visual capabilities stay within declared platforms', () => {
  const source = fixture.visual.samples.studio
  const widget = structuredClone(source.files['widgets/dial.json'])
  const manifestFor = platforms => ({...structuredClone(source.manifest), platforms})
  const withWheel = platforms => ({
    ...structuredClone(widget),
    platforms,
    capabilities: [...new Set([...widget.capabilities, 'input.wheel'])],
    gestures: [{id: 'wheel', kind: 'wheel', bindings: [{event: 'update', action: 'display.next'}]}]
  })
  assert.doesNotThrow(() => validateVisualDocument(manifestFor(['macos', 'windows', 'linux']), 'widgets', withWheel(['macos', 'windows', 'linux'])))
  assert.throws(() => validateVisualDocument(manifestFor(['macos', 'car']), 'widgets', withWheel(['macos', 'car'])), {code: 'invalid_argument'})
  const desktopDocumentOnAllPlatforms = withWheel(['macos', 'windows', 'linux'])
  assert.doesNotThrow(() => validateVisualDocument(manifestFor(allPlatforms), 'widgets', desktopDocumentOnAllPlatforms))
  assert.throws(() => validateVisualDocument(manifestFor(['macos', 'car']), 'widgets', {...withWheel(['macos', 'car']), capabilities: [...widget.capabilities, 'input.keyboard']}), {code: 'invalid_argument'})
  const optionalDeclaration = {...structuredClone(widget), platforms: ['windows'], capabilities: [...widget.capabilities, 'input.keyboard']}
  assert.doesNotThrow(() => validateVisualDocument(manifestFor(['windows']), 'widgets', optionalDeclaration))
  assert.throws(() => validateVisualDocument(manifestFor(['windows', 'car']), 'widgets', {...optionalDeclaration, platforms: ['windows', 'car'], capabilities: [...optionalDeclaration.capabilities, 'input.wheel']}), {code: 'invalid_argument'})
  const requiredPermission = {
    ...structuredClone(widget),
    platforms: ['windows'],
    gestures: [{id: 'toggle', kind: 'tap', bindings: [{event: 'tap', action: 'player.playPause'}]}]
  }
  const windowsManifest = {...structuredClone(source.manifest), platforms: ['windows'], permissions: [{name: 'player.control', platforms: ['windows']}]}
  assert.doesNotThrow(() => validateVisualDocument(windowsManifest, 'widgets', requiredPermission))
  const optionalManifest = {...structuredClone(source.manifest), platforms: allPlatforms, permissions: [{name: 'player.control'}, {name: 'files.write', required: false, platforms: ['windows']}]}
  const desktopWidget = {...structuredClone(widget), platforms: ['macos', 'windows', 'linux']}
  assert.doesNotThrow(() => validateVisualDocument(optionalManifest, 'widgets', desktopWidget))
  const release = {
    format: 'bmplugin/1',
    hostApiVersion: 2,
    version: '1.0.0',
    minAppVersion: '0.6.0',
    platforms: allPlatforms,
    permissions: optionalManifest.permissions,
    changelog: ['Optional platform capability']
  }
  assert.doesNotThrow(() => validatePluginEntry({...plugin, releases: [release]}, false, 'source'))
  assert.throws(() => validatePluginEntry({...plugin, releases: [{...release, platforms: ['macos', 'windows', 'linux'], permissions: [{name: 'files.write', platforms: ['ios']}]}]}, false, 'source'), /permission platform/)
})

test('optional platform-limited permissions are reported as reviewable scope changes', () => {
  const base = {
    platforms: ['macos', 'windows', 'linux'],
    permissions: [{name: 'player.control'}, {name: 'files.write', required: false, platforms: ['windows', 'macos']}]
  }
  const narrowed = {...base, permissions: [{name: 'player.control'}, {name: 'files.write', required: false, platforms: ['windows']}]}
  assert.ok(permissionDiff(base, narrowed).some(row => row.name === 'files.write' && row.change === 'changed / narrowed'))
  const required = {...base, permissions: [{name: 'player.control'}, {name: 'files.write', required: true, platforms: ['windows', 'macos']}]}
  assert.ok(permissionDiff(base, required).some(row => row.name === 'files.write' && row.change === 'expanded'))
  const added = {...base, permissions: [...base.permissions, {name: 'clipboard.read', required: false, platforms: ['windows']}]}
  assert.ok(permissionDiff(base, added).some(row => row.name === 'clipboard.read' && row.change === 'expanded'))
  assert.ok(permissionDiff({...base, platforms: ['macos', 'windows']}, base).some(row => row.name === 'Platforms' && row.change === 'expanded'))
})

test('visual archive validation rejects malicious documents through submission and catalog paths', async t => {
  const data = await submissionFixture(t)
  const maliciousDocument = structuredClone(fixture.visual.samples.wave.files['effects/spectrum-backdrop.json'])
  maliciousDocument.capabilities = maliciousDocument.capabilities.filter(name => name !== 'render.webgl2')
  const manifest = structuredClone(fixture.visual.samples.wave.manifest)
  manifest.id = plugin.id
  const bytes = rawZip({'manifest.json': manifest, 'effects/spectrum-backdrop.json': maliciousDocument})
  const metadata = {
    format: 'bmplugin/1',
    hostApiVersion: 2,
    version: '1.0.0',
    minAppVersion: '0.6.0',
    platforms: allPlatforms,
    permissions: [],
    releaseUrl: releaseUrl('1.0.0'),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length,
    changelog: ['Malicious visual sample']
  }
  const candidate = {bytes, metadata}
  await data.setPlugin([metadata])
  const result = await data.scan(candidate)
  assert.match(result.failures.join(), /Invalid Release archive or manifest|Missing required capability/)
  assert.equal(result.risk_level, 'L2')
  assert.equal(result.auto_merge_eligible, false)
  await assert.rejects(verifyExecutableManifest(bytes, {...plugin, releases: [metadata]}, metadata), /Missing required capability: render\.webgl2/)
  const credential = structuredClone(fixture.visual.samples.river.files['effects/depth.json'])
  credential.match.region = 'token'
  const scan = scanArchive({
    manifest: {...structuredClone(manifest), contributes: manifest.contributes},
    files: new Map([['effects/depth.json', Buffer.from(JSON.stringify({...credential, title: 'ghp_' + 'a'.repeat(30)}))]])
  })
  assert.match(scan.failures.join(), /Potential hardcoded credential/)
})

test('historical visual packages stay immutable while new visual releases are reviewed in the report', async t => {
  const original = visualRelease('river', {hosted: false})
  const data = await submissionFixture(t, original)
  const next = visualRelease('luna', {version: '1.1.0'})
  await data.setPlugin([next.metadata, original.metadata])
  const routine = await data.scan(next)
  assert.deepEqual(routine.failures, [])
  assert.equal(routine.classification, 'routine-update')
  assert.equal(routine.risk_level, 'L1')
  assert.match(submissionReport(routine), /投稿人未匹配/)
  for (const dir of [data.baseline, data.source]) {
    await writeFile(join(dir, 'authors', 'community.json'), json({...author, maintainers: [{name: 'Community', github: 'Contributor'}]}))
  }
  assert.equal((await data.scan(next)).risk_level, 'L0')
  const scripted = visualRelease('luna', {version: '1.1.0', code: 'export function activate() {}'})
  await data.setPlugin([scripted.metadata, original.metadata])
  assert.equal((await data.scan(scripted)).auto_merge_eligible, false)
  await data.setPlugin([next.metadata, original.metadata])

  await writeFile(join(data.source, 'packages', plugin.id, '1.0.0.bmplugin'), 'replaced bytes')
  const changedBytes = await data.scan(next)
  assert.match(changedBytes.failures.join(), /historical package bytes changed/)
  await cp(join(data.baseline, 'packages', plugin.id, '1.0.0.bmplugin'), join(data.source, 'packages', plugin.id, '1.0.0.bmplugin'))

  await data.setPlugin([next.metadata, {...original.metadata, changelog: ['Rewritten history']}])
  const changedMetadata = await data.scan(next)
  assert.match(changedMetadata.failures.join(), /historical release metadata changed/)
})

async function catalogFixture(t, packages) {
  const root = await mkdtemp(join(tmpdir(), 'plugin-visual-catalog-'))
  t.after(() => rm(root, {recursive: true, force: true}))
  const {privateKey, publicKey} = generateKeyPairSync('ed25519')
  const recovery = generateKeyPairSync('ed25519')
  const publishingPrivate = join(root, 'private.pem')
  const publishingPublic = join(root, 'public.pem')
  const recoveryPrivate = join(root, 'recovery-private.pem')
  const recoveryPublic = join(root, 'recovery-public.pem')
  await Promise.all([
    writeFile(publishingPrivate, privateKey.export({type: 'pkcs8', format: 'pem'})),
    writeFile(publishingPublic, publicKey.export({type: 'spki', format: 'pem'})),
    writeFile(recoveryPrivate, recovery.privateKey.export({type: 'pkcs8', format: 'pem'})),
    writeFile(recoveryPublic, recovery.publicKey.export({type: 'spki', format: 'pem'}))
  ])
  const trust = join(root, 'trust.json')
  await createDesktopTrust({output: trust, publicKey: publishingPublic, epoch: 1, recoveryPrivateKey: recoveryPrivate, notBefore: Math.floor(Date.now() / 1000) - 60})
  const source = join(root, 'source')
  await mkdir(join(source, 'authors'), {recursive: true})
  await writeFile(join(source, 'registry.json'), json({schemaVersion: 1, featured: [], revoked: []}))
  await writeFile(join(source, 'authors', 'community.json'), json(author))
  for (const spec of packages) {
    const folder = join(source, 'packages', spec.id)
    await mkdir(folder, {recursive: true})
    await writeFile(
      join(folder, 'plugin.json'),
      json({
        id: spec.id,
        name: spec.name ?? 'Visual plugin',
        description: 'Visual composition sample',
        author: author.id,
        category: 'tool',
        keywords: [],
        repository: 'https://github.com/example/visual',
        releases: spec.releases.map(({bytes, ...metadata}) => metadata)
      })
    )
    for (const release of spec.releases) await writeFile(join(folder, `${release.version}.bmplugin`), release.bytes)
  }
  return {
    root,
    source,
    config: {source, privateKey: publishingPrivate, recoveryPublicKey: recoveryPublic, trust, revision: 1, expiresAt: Math.floor(Date.now() / 1000) + 600, firstRelease: true}
  }
}

test('v4 catalogs retain compatible visual releases for old clients and preserve platform capabilities', async t => {
  const oldManifest = {
    format: 'bmplugin/1',
    id: 'community.visual',
    version: '1.0.0',
    hostApiVersion: 2,
    minAppVersion: '0.5.2',
    entry: null,
    platforms: allPlatforms,
    permissions: [],
    contributes: {themes: [{id: 'colors', title: 'Colors', entry: 'themes/colors.json'}]}
  }
  const oldBytes = buildPluginArchive(
    new Map([
      ['manifest.json', Buffer.from(json(oldManifest))],
      ['themes/colors.json', Buffer.from(json({light: {accent: '#112233'}}))]
    ])
  )
  const oldMetadata = {format: 'bmplugin/1', hostApiVersion: 2, version: '1.0.0', minAppVersion: '0.5.2', platforms: allPlatforms, permissions: [], changelog: ['Legacy theme']}
  const old = {bytes: oldBytes, version: '1.0.0', ...oldMetadata}
  const visualNext = visualRelease('river', {version: '2.0.0', hosted: false, manifest: {id: 'community.visual'}})
  const single = visualRelease('river', {
    version: '3.0.0',
    hosted: false,
    manifest: {id: 'community.visual', platforms: ['windows']},
    documents: {'effects/depth.json': {...structuredClone(fixture.visual.samples.river.files['effects/depth.json']), platforms: ['windows']}}
  })
  const optional = visualRelease('studio', {
    version: '2.0.0',
    hosted: false,
    manifest: {
      id: 'community.optional',
      platforms: allPlatforms,
      permissions: [{name: 'player.control'}, {name: 'files.write', required: false, platforms: ['windows']}]
    },
    documents: Object.fromEntries(Object.entries(fixture.visual.samples.studio.files).map(([path, value]) => [path, JSON.parse(JSON.stringify(value).replaceAll('studio.split', 'community.optional'))]))
  })
  const optionalOld = buildPluginArchive(
    new Map([
      ['manifest.json', Buffer.from(json({...oldManifest, id: 'community.optional', version: '1.0.0'}))],
      ['themes/colors.json', Buffer.from(json({light: {accent: '#223344'}}))]
    ])
  )
  const optionalOldMetadata = {format: 'bmplugin/1', hostApiVersion: 2, version: '1.0.0', minAppVersion: '0.5.2', platforms: allPlatforms, permissions: [], changelog: ['Legacy theme']}
  const workspace = await catalogFixture(t, [
    {id: 'community.visual', releases: [{bytes: single.bytes, ...single.metadata}, {bytes: visualNext.bytes, ...visualNext.metadata}, old]},
    {
      id: 'community.optional',
      releases: [
        {bytes: optional.bytes, ...optional.metadata},
        {bytes: optionalOld, version: '1.0.0', ...optionalOldMetadata}
      ]
    }
  ])
  const output = join(workspace.root, 'v4')
  const catalog = await buildDesktopV4({...workspace.config, output})
  const verified = await verifyDesktopV4Snapshot({directory: output, recoveryPublicKey: workspace.config.recoveryPublicKey})
  assert.deepEqual(verified.catalog, catalog)
  const visualEntry = catalog.plugins.find(item => item.id === 'community.visual')
  assert.deepEqual(
    visualEntry.releases.map(release => release.version),
    ['3.0.0', '2.0.0', '1.0.0']
  )
  const select = (entry, {app, platform}) => selectCompatibleRelease(entry, {appVersion: app, platform})
  assert.equal(select(visualEntry, {app: '0.5.4', platform: 'macos'}).version, '1.0.0')
  assert.equal(select(visualEntry, {app: '0.6.0', platform: 'macos'}).version, '2.0.0')
  assert.equal(select(visualEntry, {app: '0.6.0', platform: 'windows'}).version, '3.0.0')
  assert.equal(select(visualEntry, {app: '0.6.0', platform: 'car'}).version, '2.0.0')
  const optionalEntry = catalog.plugins.find(item => item.id === 'community.optional')
  assert.deepEqual(optionalEntry.releases[0].permissions, [{name: 'player.control'}, {name: 'files.write', required: false, platforms: ['windows']}])
  assert.equal(select(optionalEntry, {app: '0.5.4', platform: 'windows'}).version, '1.0.0')
  assert.equal(select(optionalEntry, {app: '0.6.0', platform: 'windows'}).version, '2.0.0')
  // Reject a tampered visual archive during publication.
  const badManifest = structuredClone(fixture.visual.samples.wave.manifest)
  badManifest.id = 'community.optional'
  badManifest.version = '3.0.0'
  const badDocument = structuredClone(fixture.visual.samples.wave.files['effects/spectrum-backdrop.json'])
  badDocument.capabilities = badDocument.capabilities.filter(name => name !== 'render.webgl2')
  const badBytes = rawZip({'manifest.json': badManifest, 'effects/spectrum-backdrop.json': badDocument})
  const badSource = join(workspace.root, 'bad-source')
  await cp(workspace.source, badSource, {recursive: true})
  const badFolder = join(badSource, 'packages', 'community.optional')
  const badPlugin = JSON.parse(await readFile(join(badFolder, 'plugin.json'), 'utf8'))
  const badMetadata = {format: 'bmplugin/1', hostApiVersion: 2, version: '3.0.0', minAppVersion: '0.6.0', platforms: allPlatforms, permissions: [], changelog: ['Malicious visual upgrade']}
  badPlugin.releases = [badMetadata, optionalOldMetadata]
  await writeFile(join(badFolder, 'plugin.json'), json(badPlugin))
  await writeFile(join(badFolder, '3.0.0.bmplugin'), badBytes)
  await writeFile(join(badFolder, '1.0.0.bmplugin'), optionalOld)
  await assert.rejects(buildDesktopV4({...workspace.config, source: badSource, output: join(workspace.root, 'bad-v4')}), /Missing required capability: render\.webgl2/)
})

function legacyThemeRelease(id, version = '1.0.0') {
  const manifest = {
    format: 'bmplugin/1',
    id,
    version,
    hostApiVersion: 2,
    minAppVersion: '0.5.2',
    entry: null,
    platforms: allPlatforms,
    permissions: [],
    contributes: {themes: [{id: 'colors', title: 'Colors', entry: 'themes/colors.json'}]}
  }
  const bytes = buildPluginArchive(
    new Map([
      ['manifest.json', Buffer.from(json(manifest))],
      ['themes/colors.json', Buffer.from(json({light: {accent: '#112233'}}))]
    ])
  )
  return {bytes, version, format: 'bmplugin/1', hostApiVersion: 2, minAppVersion: '0.5.2', platforms: allPlatforms, permissions: [], changelog: ['Legacy theme']}
}

function visualReleaseFor(id, sampleName, version, manifest = {}) {
  const built = visualRelease(sampleName, {version, hosted: false, manifest: {id, ...manifest}})
  return {bytes: built.bytes, ...built.metadata}
}

test('window.floating permission keeps desktop introduction version and platform requirements', () => {
  const base = {format: 'bmplugin/1', hostApiVersion: 2, version: '1.0.0', minAppVersion: '0.6.2', platforms: ['macos', 'windows', 'linux'], permissions: [{name: 'window.floating'}], changelog: ['Window release']}
  const entry = release => ({...plugin, id: 'community.window', releases: [release]})
  assert.doesNotThrow(() => validatePluginEntry(entry(base), false, 'source'))
  assert.doesNotThrow(() => validatePluginEntry(entry({...base, platforms: ['windows']}), false, 'source'))
  assert.doesNotThrow(() => validatePluginEntry(entry({...base, permissions: [{name: 'window.floating', required: false, platforms: ['macos', 'windows', 'linux']}], platforms: allPlatforms}), false, 'source'))
  assert.throws(() => validatePluginEntry(entry({...base, minAppVersion: '0.6.1'}), false, 'source'), /permission introduced version/)
  assert.doesNotThrow(() => validatePluginEntry(entry({...base, minAppVersion: '0.6.0', permissions: [{name: 'window.floating', required: false, platforms: ['macos', 'windows', 'linux']}], platforms: allPlatforms}), false, 'source'))
  assert.throws(() => validatePluginEntry(entry({...base, platforms: ['windows'], permissions: [{name: 'window.floating', platforms: ['macos']}]}), false, 'source'), /permission platform/)
})

test('actual V4 catalog selects old releases by app version, platform and required capability', async t => {
  const desktop = ['macos', 'windows', 'linux']
  const packages = [
    {
      id: 'community.required-window',
      releases: [visualReleaseFor('community.required-window', 'wave', '2.0.0', {minAppVersion: '0.6.2', permissions: [{name: 'window.floating'}]}), legacyThemeRelease('community.required-window')]
    },
    {
      id: 'community.optional-window',
      releases: [visualReleaseFor('community.optional-window', 'wave', '2.0.0', {minAppVersion: '0.6.0', permissions: [{name: 'window.floating', required: false, platforms: desktop}]}), legacyThemeRelease('community.optional-window')]
    },
    {
      id: 'community.harmony-notify',
      releases: [visualReleaseFor('community.harmony-notify', 'wave', '2.0.0', {minAppVersion: '0.6.2', permissions: [{name: 'notifications.send'}]}), legacyThemeRelease('community.harmony-notify')]
    }
  ]
  const workspace = await catalogFixture(t, packages)
  const output = join(workspace.root, 'v4')
  await buildDesktopV4({...workspace.config, output})
  const verified = await verifyDesktopV4Snapshot({directory: output, recoveryPublicKey: workspace.config.recoveryPublicKey})
  const entry = id => verified.catalog.plugins.find(plugin => plugin.id === id)

  const requiredWindow = entry('community.required-window')
  assert.equal(selectCompatibleRelease(requiredWindow, {appVersion: '0.6.2', platform: 'windows'}).version, '2.0.0')
  assert.equal(selectCompatibleRelease(requiredWindow, {appVersion: '0.6.0', platform: 'windows'}).version, '1.0.0')
  assert.equal(selectCompatibleRelease(requiredWindow, {appVersion: '0.6.2', platform: 'macos'}).version, '2.0.0')
  assert.equal(selectCompatibleRelease(requiredWindow, {appVersion: '0.6.2', platform: 'android'}).version, '1.0.0')
  assert.equal(selectCompatibleRelease(requiredWindow, {appVersion: '0.6.2', platform: 'harmony'}).version, '1.0.0')
  assert.equal(pluginReleases(requiredWindow, {appVersion: '0.6.2', platform: 'windows', revoked: [{id: requiredWindow.id, version: '2.0.0'}]}).installable.version, '1.0.0')
  assert.equal(pluginReleases(requiredWindow, {appVersion: '0.6.2', platform: 'windows', executablePermissions: ['player.read']}).installable.version, '1.0.0')
  assert.equal(pluginReleases(requiredWindow, {appVersion: '0.6.2', platform: 'windows', executablePermissions: ['window.floating']}).installable.version, '2.0.0')
  assert.equal(releaseIncompatibility(requiredWindow.releases[0], {appVersion: '0.6.2', platform: 'android'}), 'capability')
  assert.equal(releaseIncompatibility(requiredWindow.releases[0], {appVersion: '0.6.2', platform: 'ios'}), 'capability')
  assert.equal(releaseIncompatibility(requiredWindow.releases[0], {appVersion: '0.6.0', platform: 'macos'}), 'appVersion')
  assert.equal(releaseIncompatibility(requiredWindow.releases[1], {appVersion: '0.6.2', platform: 'windows'}), undefined)
  assert.equal(releaseIncompatibility({...requiredWindow.releases[0], format: 'declaration/1'}, {appVersion: '0.6.2', platform: 'windows'}), 'format')

  const optionalWindow = entry('community.optional-window')
  assert.equal(selectCompatibleRelease(optionalWindow, {appVersion: '0.6.0', platform: 'android'}).version, '2.0.0')
  assert.equal(selectCompatibleRelease(optionalWindow, {appVersion: '0.6.0', platform: 'car'}).version, '2.0.0')
  assert.equal(selectCompatibleRelease(optionalWindow, {appVersion: '0.6.0', platform: 'macos'}).version, '2.0.0')

  const harmonyNotify = entry('community.harmony-notify')
  assert.equal(selectCompatibleRelease(harmonyNotify, {appVersion: '0.6.2', platform: 'macos'}).version, '2.0.0')
  assert.equal(selectCompatibleRelease(harmonyNotify, {appVersion: '0.6.2', platform: 'harmony'}).version, '1.0.0')
  assert.equal(selectCompatibleRelease(harmonyNotify, {appVersion: '0.6.1', platform: 'macos'}).version, '1.0.0')
})

test('actual V4 catalog keeps legacy visual packages selectable before derived layout support', async t => {
  const packages = [
    {
      id: 'community.derived',
      releases: [
        visualReleaseFor('community.derived', 'derived', '2.0.0', {minAppVersion: '0.6.3'}),
        visualReleaseFor('community.derived', 'river', '1.0.0', {minAppVersion: '0.6.0'})
      ]
    }
  ]
  const workspace = await catalogFixture(t, packages)
  const output = join(workspace.root, 'v4')
  await buildDesktopV4({...workspace.config, output})
  const verified = await verifyDesktopV4Snapshot({directory: output, recoveryPublicKey: workspace.config.recoveryPublicKey})
  const entry = verified.catalog.plugins.find(item => item.id === 'community.derived')
  assert.deepEqual(
    entry.releases.map(release => release.version),
    ['2.0.0', '1.0.0']
  )
  assert.equal(selectCompatibleRelease(entry, {appVersion: '0.6.2', platform: 'macos'}).version, '1.0.0')
  assert.equal(selectCompatibleRelease(entry, {appVersion: '0.6.3', platform: 'macos'}).version, '2.0.0')
  assert.equal(pluginReleases(entry, {appVersion: '0.6.2', platform: 'macos'}).latest.version, '2.0.0')
  assert.equal(releaseIncompatibility(entry.releases[0], {appVersion: '0.6.2', platform: 'macos'}), 'appVersion')
})
