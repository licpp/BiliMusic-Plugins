import assert from 'node:assert/strict'
import {test} from 'node:test'
import {buildPluginArchive, readPluginArchive} from '../plugins/lib/archive.mjs'
import {declarationOnly} from '../plugins/scan-submission.mjs'

const entry = 'themes/glass.json'
function pack(text, minAppVersion = '0.6.2') {
  const manifest = {
    format: 'bmplugin/1', id: 'example.glass', version: '1.0.0', hostApiVersion: 1, minAppVersion,
    platforms: ['android'], entry: null, permissions: [],
    contributes: {themes: [{id: 'glass', title: 'Glass', entry}]}
  }
  const files = new Map([['manifest.json', Buffer.from(JSON.stringify(manifest))], [entry, Buffer.from(text)]])
  return readPluginArchive(buildPluginArchive(files))
}

test('old themes and bounded recipes qualify for the same declarative review', () => {
  const text = JSON.stringify({values: {edge: 1}, recipes: {glass: {radius: 20, stroke: {width: '$edge', color: 'surface'}}}, bindings: {surface: 'glass'}})
  assert.equal(declarationOnly(pack('{"material":{"panel":{"opacity":0.6}}}', '0.6.0')), true)
  assert.equal(declarationOnly(pack(text)), true)
  assert.throws(() => pack(text, '0.6.1'), /0\.6\.2/)
  for (const invalid of ['{"bindings":{"*":{"radius":4}}}', '{"light":{},"light":{}}', '{"recipes":{"x":{"use":"x"}}}', '{"bindings":{"chrome":{"fill":[{"type":"solid","color":"url(a)"}]}}}']) {
    assert.throws(() => pack(invalid), /Invalid plugin theme/)
  }
})

test('host glass optics accept bounded numeric roles, not custom filters', () => {
  const chrome = {glass: {rim: 0.8, refraction: true}}
  const bindings = {chrome, surface: {radius: 12}, 'surface.featured': {radius: 26}, 'surface.tile': {glass: {rim: 0.5}}}
  assert.equal(declarationOnly(pack(JSON.stringify({bindings}))), true)
  for (const glass of [{rim: 2}, {rim: 1, refraction: 'url(test)'}, {rim: 1, css: 'blur(3px)'}]) {
    assert.throws(() => pack(JSON.stringify({bindings: {chrome: {glass}}})), /Invalid plugin theme/)
  }
})
