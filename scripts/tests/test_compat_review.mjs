import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {pluginReleases, releaseIncompatibility, selectCompatibleRelease, validatePluginEntry} from '../plugins/schema.mjs'

const fixture = JSON.parse(await readFile(new URL('./compat-review.json', import.meta.url), 'utf8'))

function marketOptions(snapshot) {
  return {
    platform: snapshot.platform,
    appVersion: snapshot.appVersion,
    executableHost: snapshot.executableHost,
    executablePermissions: snapshot.executablePermissions,
    webViewVersion: snapshot.webViewVersion,
    revoked: snapshot.catalog?.revoked ?? []
  }
}

test('shared compatibility fixture entries are valid source metadata', () => {
  assert.equal(fixture.schemaVersion, 1)
  assert.ok(Array.isArray(fixture.cases) && fixture.cases.length > 0)
  assert.ok(Array.isArray(fixture.capabilityCases) && fixture.capabilityCases.length > 0)
  for (const [id, entry] of Object.entries(fixture.plugins)) {
    assert.equal(entry.id, id)
    assert.doesNotThrow(() => validatePluginEntry(entry, false, 'source'), id)
  }
  for (const capability of fixture.capabilityCases) {
    const entry = fixture.plugins[capability.plugin]
    assert.ok(entry, capability.id)
    const release = entry.releases.find(item => item.version === capability.release)
    assert.ok(release, capability.id)
    assert.ok(release.permissions.some(permission => permission.name === capability.permission.name), capability.id)
    assert.equal(typeof capability.authorized, 'boolean', capability.id)
  }
})

test('shared compatibility fixture selects the same release for market inputs', () => {
  for (const item of fixture.cases) {
    const entry = fixture.plugins[item.plugin]
    assert.ok(entry, item.id)
    const options = marketOptions(item.snapshot)
    const result = pluginReleases(entry, options)
    const select = selectCompatibleRelease(entry, options)
    assert.equal(result.latest?.version ?? null, item.expected.latest, `${item.id}: latest`)
    assert.equal(result.installable?.version ?? null, item.expected.installable, `${item.id}: installable`)
    assert.equal(result.incompatible ?? null, item.expected.incompatible, `${item.id}: incompatible`)
    assert.equal(select?.version ?? null, item.expected.installable, `${item.id}: selectCompatibleRelease`)
    if (item.expected.installable) {
      const selected = entry.releases.find(release => release.version === item.expected.installable)
      assert.equal(releaseIncompatibility(selected, options), undefined, `${item.id}: selected release`)
    } else if (item.expected.latest) {
      const latest = entry.releases.find(release => release.version === item.expected.latest)
      assert.equal(releaseIncompatibility(latest, options), item.expected.incompatible, `${item.id}: latest incompatibility`)
    }
  }
})
