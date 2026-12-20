import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash, generateKeyPairSync} from 'node:crypto'
import {cp, mkdir, mkdtemp, readFile, readlink, readdir, rm, symlink, writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {test} from 'node:test'
import {buildDesktopV4, createDesktopTrust, verifyDesktopV4Snapshot} from '../plugins/catalog.mjs'
import {buildPluginArchive} from '../plugins/lib/archive.mjs'
import {runPublication, verifyPublicWebsite} from '../plugins/publish.mjs'
import {getPackagePath} from '../plugins/schema.mjs'

async function fixture(t, withOfficial = false) {
  const root = await mkdtemp(join(tmpdir(), 'plugin-publish-test-'))
  t.after(() => rm(root, {recursive: true, force: true}))
  const keys = async name => {
    const {privateKey, publicKey} = generateKeyPairSync('ed25519')
    const paths = [join(root, name + '.key'), join(root, name + '.pub')]
    await Promise.all([
      writeFile(paths[0], privateKey.export({type: 'pkcs8', format: 'pem'})),
      writeFile(paths[1], publicKey.export({type: 'spki', format: 'pem'}))
    ])
    return paths
  }
  const [[rootPrivate, recoveryPublicKey], [privateKey, signingPublic]] = await Promise.all([keys('recovery'), keys('signing')])
  const source = join(root, 'source')
  const author = {id: 'community', name: 'Community', description: 'Test author'}
  const id = 'community.accent'
  const packages = join(source, 'packages', id)
  await mkdir(packages, {recursive: true})
  await mkdir(join(source, 'authors'))
  await writeFile(join(source, 'authors', 'community.json'), JSON.stringify(author))
  await writeFile(join(source, 'registry.json'), JSON.stringify({schemaVersion: 1, revoked: []}))
  const version = '1.0.0'
  const shared = {version, format: 'bmplugin/1', hostApiVersion: 2, minAppVersion: '0.5.0', platforms: ['macos'], permissions: []}
  const bytes = buildPluginArchive(new Map([['manifest.json', Buffer.from(JSON.stringify({...shared, id, entry: null}))]]))
  await writeFile(join(packages, version + '.bmplugin'), bytes)
  const icon = 'assets/' + id + '/icon.png'
  await mkdir(join(source, 'assets', id), {recursive: true})
  await writeFile(join(source, icon), Buffer.from('89504e470d0a1a0a00', 'hex'))
  await writeFile(join(packages, 'plugin.json'), JSON.stringify({id, icon, author: author.id, name: 'Accent', description: 'Sample', category: 'theme', keywords: [], releases: [{...shared, changelog: ['Initial release']}]}))
  if (withOfficial) {
    const officialId = 'builtin.accent'
    const folder = join(source, 'packages', officialId)
    await mkdir(folder)
    await writeFile(join(source, 'authors', 'builtin.json'), JSON.stringify({...author, id: 'builtin', organization: 'official'}))
    await writeFile(join(source, 'organizations.json'), JSON.stringify({schemaVersion: 1, organizations: [{id: 'official', name: 'Official', official: true, authors: ['builtin']}]}))
    await writeFile(join(folder, version + '.bmplugin'), buildPluginArchive(new Map([['manifest.json', Buffer.from(JSON.stringify({...shared, id: officialId, entry: null}))]])))
    await writeFile(join(folder, 'plugin.json'), JSON.stringify({id: officialId, author: 'builtin', name: 'Official Accent', description: 'Sample', category: 'theme', keywords: [], releases: [{...shared, changelog: ['Initial release']}]}))
  }
  const now = Math.floor(Date.now() / 1000)
  const trust = join(root, 'trust.json')
  await createDesktopTrust({output: trust, recoveryPrivateKey: rootPrivate, publicKey: signingPublic, epoch: 1, notBefore: now - 60})
  const previous = join(root, 'previous')
  await buildDesktopV4({source, output: previous, privateKey, recoveryPublicKey, trust, revision: 1, expiresAt: now + 3600, firstRelease: true})
  const active = await verifyDesktopV4Snapshot({directory: previous, recoveryPublicKey})
  const websiteRoot = join(root, 'website')
  await mkdir(websiteRoot)
  await cp(previous, join(websiteRoot, 'original'), {recursive: true})
  await symlink('original', join(websiteRoot, 'current'))
  const websiteScript = fileURLToPath(new URL('../plugins/publish-website.py', import.meta.url))
  const actions = []
  const server = createServer(async (req, res) => {
    try {
      const bytes = await readFile(join(websiteRoot, 'current', req.url))
      res.end(bytes)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const remote = {
    previous: join(root, 'download'), recoveryPublicKey, privateKey, trust,
    verifyWebsite: async (expected, allowExpired, saveTo) => {
      actions.push('verifyWebsite')
      const seen = await verifyDesktopV4Snapshot({url, allowLoopback: true, recoveryPublicKey, allowExpired, saveTo})
      if (expected) assert.deepEqual(seen, expected)
      return seen
    },
    website: async (action, input) => {
      actions.push(action)
      return JSON.parse(execFileSync('python3', [websiteScript, websiteRoot, action], {input: JSON.stringify(input), stdio: 'pipe'}))
    }
  }
  return {root, source, id, active, remote, websiteRoot, actions, recoveryPublicKey, previous, output: join(root, 'next')}
}

test('dry run builds, independently verifies and checks HTTPS metadata against the website pointer without any write operations', async t => {
  const data = await fixture(t)
  const backup = join(data.root, 'backup')
  const checked = await runPublication({...data, dryRun: true, backup})
  assert.deepEqual(await verifyDesktopV4Snapshot({directory: backup, recoveryPublicKey: data.recoveryPublicKey}), data.active)
  assert.equal(checked.previous_revision, 1)
  assert.equal(checked.revision, 2)
  assert.equal(checked.dry_run, true)
  assert.equal(checked.status, 'verified')
  assert.match(checked.catalog_sha256, /^[a-f0-9]{64}$/u)
  assert.deepEqual(data.actions, ['verifyWebsite', 'check', 'verifyWebsite', 'check'])
  assert.deepEqual((await readdir(data.websiteRoot)).sort(), ['current', 'original'])
  assert.equal(await readlink(join(data.websiteRoot, 'current')), 'original')
  const candidate = await verifyDesktopV4Snapshot({directory: data.output, recoveryPublicKey: data.recoveryPublicKey})
  assert.equal(candidate.catalog.revision, data.active.catalog.revision + 1)
  assert.equal(candidate.catalogDigest, checked.catalog_sha256)
  assert.equal(candidate.fileDigests['catalog-v4.json'], checked.catalog_file_sha256)
  assert.notEqual(checked.catalog_sha256, checked.catalog_file_sha256)
  assert.equal(data.active.fileDigests['catalog-v4.json'], checked.backup_catalog_file_sha256)
  assert.deepEqual(candidate.catalog.plugins, data.active.catalog.plugins)
  assert.deepEqual(await readFile(join(data.previous, 'catalog-v4.json')), await readFile(join(data.websiteRoot, 'original/catalog-v4.json')))
})

test('rollback reserves an exposed revision and recovery only reactivates the identical snapshot', async t => {
  const data = await fixture(t)
  const revoked = {id: data.id, version: '1.0.0'}
  await assert.rejects(runPublication({...data, dryRun: false, revoke: revoked, remote: {...data.remote,
    verifyWebsite: async (snapshot, ...args) => {
      if (snapshot?.catalog.revision === 2) throw new Error('Verification failed')
      return data.remote.verifyWebsite(snapshot, ...args)
    }
  }}), /Verification failed/)
  assert.equal(await readlink(join(data.websiteRoot, 'current')), 'original')
  assert.ok(data.actions.includes('activate'))
  assert.ok(data.actions.includes('rollback'))
  const {website} = data.remote
  const last = JSON.parse(await readFile(join(data.websiteRoot, '.catalog-last-activation.json')))
  await assert.rejects(website('check', {previous: last.previous}), /Restore the last issued snapshot/)
  await assert.rejects(website('recover', {sha256: '0'.repeat(64)}), /Recovery digest/)
  const catalog = await readFile(join(data.output, 'catalog-v4.json'))
  const sha256 = createHash('sha256').update(catalog).digest('hex')
  const plugin = data.active.catalog.plugins[0]
  const file = join(data.websiteRoot, last.target, getPackagePath(plugin, plugin.releases[0]))
  const original = await readFile(file)
  await writeFile(file, 'damaged')
  await assert.rejects(website('recover', {sha256}), /Staged content changed/)
  await writeFile(file, original)
  await website('recover', {sha256})
  const recovered = await data.remote.verifyWebsite()
  assert.equal(recovered.catalog.revision, 2)
  assert.deepEqual(recovered.catalog.revoked, [revoked])
  await website('check', {previous: last.next, hashes: recovered.fileDigests})
  await assert.rejects(website('check', {previous: last.previous}), /Active website catalog changed/)
})

test('a different image with the same valid header fails the website check', async t => {
  const data = await fixture(t)
  const icon = data.active.catalog.plugins[0].icon
  const changed = Buffer.from('89504e470d0a1a0a01', 'hex')
  const remote = {...data.remote, verifyWebsite: async (...args) => {
    const verified = await data.remote.verifyWebsite(...args)
    await writeFile(join(data.websiteRoot, 'original', icon), changed)
    return verified
  }}
  await assert.rejects(runPublication({...data, remote, dryRun: true}), /Staged content changed/)
  await assert.rejects(data.remote.verifyWebsite(data.active), {code: 'ERR_ASSERTION'})
})

test('a public history checksum mismatch stops before staging or backup', async t => {
  const data = await fixture(t)
  const plugin = data.active.catalog.plugins[0]
  await writeFile(join(data.websiteRoot, 'original', getPackagePath(plugin, plugin.releases[0])), 'untrusted')
  await assert.rejects(runPublication({...data, dryRun: false}), /Package integrity/)
  assert.deepEqual(data.actions, ['verifyWebsite'])
  await assert.rejects(readdir(data.remote.previous), {code: 'ENOENT'})
})

test('verified backups include signed history and revocations across renewal and full builds', async t => {
  const data = await fixture(t)
  const revoked = {id: data.id, version: '1.0.0'}
  const backup = join(data.root, 'backup')
  await runPublication({...data, backup, dryRun: false, revoke: revoked})
  assert.deepEqual(await verifyDesktopV4Snapshot({directory: backup, recoveryPublicKey: data.recoveryPublicKey}), await data.remote.verifyWebsite())
  const remote = {...data.remote, previous: join(data.root, 'copy')}
  const next = await runPublication({...data, remote, dryRun: true, output: join(data.root, 'replacement')})
  assert.equal(next.revision, 3)
  const snapshot = await verifyDesktopV4Snapshot({directory: join(data.root, 'replacement'), recoveryPublicKey: data.recoveryPublicKey})
  assert.deepEqual(snapshot.catalog.revoked, [revoked])
  remote.previous = join(data.root, 'renewal-source')
  const retained = await runPublication({...data, remote, mode: 'renew', dryRun: false, output: join(data.root, 'renewal')})
  assert.equal(retained.status, 'current')
  assert.equal(retained.revision, 2)
})

test('content builds retain signed official history missing from the community source', async t => {
  const data = await fixture(t, true)
  await rm(join(data.source, 'packages', 'builtin.accent'), {recursive: true, force: true})
  await runPublication({...data, dryRun: true})
  const candidate = await verifyDesktopV4Snapshot({directory: data.output, recoveryPublicKey: data.recoveryPublicKey})
  assert.deepEqual(candidate.catalog.plugins, data.active.catalog.plugins)
  const official = candidate.catalog.plugins.find(plugin => plugin.id === 'builtin.accent')
  const packagePath = getPackagePath(official, official.releases[0])
  assert.deepEqual(await readFile(join(data.previous, packagePath)), await readFile(join(data.output, packagePath)))
})

test('the publisher and its workflow have no Gitee credentials or mirror transport', async () => {
  for (const path of ['../plugins/publish.mjs', '../../.github/workflows/plugin-publish.yml']) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /gitee|plugin_mirror|git_askpass/iu)
  }
})

test('publication retries only an interrupted file and keeps the verified metadata', async t => {
  const {previous, recoveryPublicKey, active} = await fixture(t)
  const request = {url: 'https://registry.example.org/', recoveryPublicKey}
  const paths = []
  let attempts = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = url.pathname.slice(1)
    paths.push(path)
    assert.equal(options.cache, path.endsWith('.bmplugin') ? 'default' : 'no-cache')
    assert.equal(options.redirect, 'error')
    if (path.endsWith('.bmplugin')) {
      if (++attempts === 1) throw new DOMException('private detail', 'TimeoutError')
      if (attempts === 2) return new Response(null, {status: 503})
    }
    return new Response(await readFile(join(previous, path)))
  })
  assert.deepEqual(await verifyPublicWebsite(request), active)
  assert.deepEqual(paths.filter(path => path.endsWith('.json')), ['trust-desktop.json', 'catalog-v4.json', 'index-v4.json'])
  assert.equal(attempts, 3)
})

test('publication enforces per-file and whole-read limits without revealing network details', async t => {
  const {previous, recoveryPublicKey} = await fixture(t)
  const request = {url: 'https://registry.example.org/', recoveryPublicKey}
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status: 503}))
  await assert.rejects(verifyPublicWebsite(request), {message: 'Website trust-desktop.json read failed: HTTP 503'})
  assert.equal(fetch.mock.callCount(), 3)
  await assert.rejects(verifyPublicWebsite({...request, signal: AbortSignal.abort()}), /deadline exceeded/)
  assert.equal(fetch.mock.callCount(), 3)
  fetch.mock.mockImplementation(async () => new Response('too long', {headers: {'content-length': '10000000'}}))
  await assert.rejects(verifyPublicWebsite(request), /invalid response or size/)
  assert.equal(fetch.mock.callCount(), 4)
  fetch.mock.mockImplementation(async () => {throw new Error('private URL detail')})
  await assert.rejects(verifyPublicWebsite(request), {message: 'Website trust-desktop.json read failed: invalid response or size'})
  assert.equal(fetch.mock.callCount(), 5)
  for (const target of ['catalog-v4.json', '.bmplugin']) {
    let failures = 0
    fetch.mock.mockImplementation(async url => {
      if (url.pathname.endsWith(target)) {
        failures++
        return new Response('corrupt')
      }
      return new Response(await readFile(join(previous, url.pathname.slice(1))))
    })
    await assert.rejects(verifyPublicWebsite(request), /signature or content validation failed/)
    assert.equal(failures, 1)
  }
})

test('an exhausted activation budget discards staging without touching the pointer', async t => {
  const data = await fixture(t)
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const remote = {...data.remote, website: async (action, input) => {
    if (action === 'stage') now = 12 * 60_000
    return data.remote.website(action, input)
  }}
  await assert.rejects(runPublication({...data, remote, dryRun: false, revoke: {id: data.id, version: '1.0.0'}}), /Too little time/)
  assert.equal(await readlink(join(data.websiteRoot, 'current')), 'original')
  assert.ok(data.actions.includes('discard'))
  assert.ok(!data.actions.includes('activate'))
})

test('publication dates follow versions, survive rebuilds and stay outside signed releases', async t => {
  const data = await fixture(t)
  const indexFile = join(data.previous, 'index-v4.json')
  const index = JSON.parse(await readFile(indexFile))
  const old = index.plugins[0].releases[0]
  assert.equal(old.publishedAt, index.issuedAt)
  old.publishedAt -= 3600
  await writeFile(indexFile, JSON.stringify(index))
  const folder = join(data.source, 'packages', data.id)
  const file = join(folder, 'plugin.json')
  const metadata = JSON.parse(await readFile(file))
  const version = '1.0.1'
  const {changelog, ...manifest} = metadata.releases[0]
  metadata.releases.unshift({...manifest, version, changelog})
  await writeFile(file, JSON.stringify(metadata))
  await writeFile(join(folder, version + '.bmplugin'), buildPluginArchive(new Map([['manifest.json', Buffer.from(JSON.stringify({...manifest, version, id: data.id, entry: null}))]])))
  const {trust, privateKey, recoveryPublicKey} = data.remote
  const catalog = await buildDesktopV4({source: data.source, previous: data.previous, output: data.output, trust, privateKey, recoveryPublicKey, revision: 2, expiresAt: index.expiresAt + 10})
  const next = JSON.parse(await readFile(join(data.output, 'index-v4.json')))
  assert.deepEqual(next.plugins[0].releases.map(r => r.publishedAt), [next.issuedAt, old.publishedAt])
  assert.ok(catalog.plugins[0].releases.every(r => !Object.hasOwn(r, 'publishedAt')))
})
