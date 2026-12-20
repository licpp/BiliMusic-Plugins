import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {buildPluginArchive, readPluginArchive} from '../plugins/lib/archive.mjs'
import {validateManifest, validateProtocolPayload} from '../plugins/lib/contract.mjs'

const {manifestCases, resources, examples} = JSON.parse(await readFile(new URL('./protocols.json', import.meta.url), 'utf8'))

test('SDK wire examples are closed to undeclared fields', () => {
  for (const [name, value] of Object.entries(examples)) {
    assert.equal(validateProtocolPayload(name, value), value)
    assert.throws(() => validateProtocolPayload(name, {...value, extra: true}), {code: 'invalid_argument'})
  }
})
for (const {id, manifest, error} of manifestCases) {
  test('host package contract: ' + id, () => {
    const files = Object.entries({...resources, 'manifest.json': JSON.stringify(manifest)}).map(([path, source]) => [path, Buffer.from(source)])
    if (error === 'invalid_argument') assert.throws(() => validateManifest(manifest), {code: error})
    else assert.equal(validateManifest(manifest), manifest)
    if (error) assert.throws(() => buildPluginArchive(files), error === 'invalid_argument' ? {code: error} : /Missing plugin package resource|Unknown vector icon/)
    else assert.deepEqual(readPluginArchive(buildPluginArchive(files)).manifest, manifest)
  })
}

test('standard controls remain available alongside derived player layouts', () => {
  const node = {component: 'Pressable', props: {label: 'test'}}
  assert.equal(validateProtocolPayload('StandardNode', node), node)
  assert.throws(() => validateProtocolPayload('StandardNode', {...node, component: 'UnknownControl'}), {code: 'invalid_argument'})
})
