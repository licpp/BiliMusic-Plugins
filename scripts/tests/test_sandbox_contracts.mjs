import assert from 'node:assert/strict'
import {test} from 'node:test'
import routes from '../plugins/lib/applicationServiceRoutes.json' with {type: 'json'}
import versions from '../plugins/lib/route-versions.json' with {type: 'json'}
import {sampleResponse, validParameters} from '../plugins/lib/sandbox-routes.mjs'
import {sandboxSmoke} from '../plugins/sandbox-smoke.mjs'

const folder = {id: 'collection', contract: 'bilimusic.content.browse', version: 1}
const resolver = {id: 'lookup', contract: 'bilimusic.content.resolve', version: 1}
const lyrics = {id: 'words', contract: 'catalog.lyrics-search', version: 1}

function probe(code, {commands = ['open'], providers = [folder], permissions = []} = {}) {
  const manifest = {
    hostApiVersion: 2, entry: 'code/main.js',
    contributes: {commands: commands.map(id => ({id})), providers},
    permissions: [
      {name: 'views.open', scope: {renderers: ['standard']}},
      {name: 'extensions.provide', scope: {contracts: providers.map(p => p.contract)}},
      ...permissions
    ]
  }
  return sandboxSmoke({manifest, files: new Map([
    [manifest.entry, Buffer.from('export function activate(sdk) {' + code + '}')],
    ['sdk.mjs', Buffer.from('throw new Error("untrusted replacement")')]
  ])})
}
const directory = body => `
  sdk.commands.bind('open', () => sdk.views.open('collection', {directory:'root'}))
  sdk.extensions.provide(${JSON.stringify(folder)}, async ({input}) => {
    const page = {directory: input.directory, listRevision:'v1', reread:false, items:[]}
    ${body}
  })`

test('service history is exhaustive and only known parameter types are interpreted', () => {
  assert.deepEqual(Object.values(versions).flat().sort(), Object.keys(routes).sort())
  for (const route of Object.values(routes)) {
    if (route.fields) assert.equal(sampleResponse(route).response.status, 200)
  }
  const rule = {paramParameters: {count: {type:'uint', min:1, max:10}}, parameters: {count:'5'}, pageParameters:['page']}
  assert.equal(validParameters(rule, {}), true)
  assert.equal(validParameters(rule, {params:{count:'11'}}), false)
  assert.equal(validParameters(rule, {query:{page:-1}}), false)
  assert.equal(validParameters(rule, {params:{extra:1}}), false)
  assert.equal(validParameters({paramParameters:{a:{type:'future'}}}, {}), undefined)
  assert.equal(validParameters(routes['netease.song-detail'], {params:{c:[{id:1}]}}), true)
  assert.equal(validParameters(routes['netease.song-detail'], {params:{c:'[{"id":1}]'}}), false)
})

test('one failed command does not hide other handlers and plugin text stays private', async () => {
  const result = await probe(`
    sdk.commands.bind('one', () => { throw new Error("secret untrusted text") })
    sdk.commands.bind('two', () => sdk.views.open('collection'))
    sdk.extensions.provide(${JSON.stringify(folder)}, () => ({directory:'collection',listRevision:'a',items:[]}))
  `, {commands:['one','two','three']})
  assert.equal(result.status, 'invalid')
  assert.match(result.failures.join(), /two · collection · BrowseResult/)
  assert.match(result.warnings.join(), /one.*three/)
  assert.doesNotMatch(JSON.stringify(result), /secret/)
})

test('nested directories and cursor pages are validated including revision, counts and forward progress', async () => {
  const body = `
    if (input.directory === 'root') return {...page, items:[{sourceEntryId:'dir',title:'list',directory:'child'}]}
    if (!input.cursor) return {...page, items:[{sourceEntryId:'a',title:'a'}], total:2, next:'p2'}
    if (input.listRevision !== 'v1' || input.cursor !== 'p2') throw Error()
    return {...page, items:[{sourceEntryId:'b',title:'b'}]}`
  const ok = await probe(directory(body))
  assert.equal(ok.status, 'passed')
  assert.match(ok.reason, /目录请求 3/)
  for (const invalid of ["listRevision:'v2'", "total:3", "next:'p2',items:[]"]) {
    const result = await probe(directory(body.replace("items:[{sourceEntryId:'b',title:'b'}]", invalid)))
    assert.match(result.failures.join(), /分页/)
  }
})

test('real SDK checks nested payloads, resolver results and lyrics search independently', async () => {
  const result = await probe(directory(`return {...page,items:[
    {sourceEntryId:'a',title:'a',playback:{kind:'resolve',resolver:'lookup'}}
  ]}`) + `
    sdk.extensions.provide(${JSON.stringify(resolver)}, () => ({kind:'bad'}))
    sdk.extensions.provide(${JSON.stringify(lyrics)}, () => ({not:'lyrics'}))
  `, {providers:[folder, resolver, lyrics]})
  assert.match(result.failures.join(), /ResolveResult/)
  assert.match(result.failures.join(), /歌词搜索/)
  const bad = await probe(directory(`return {...page, items:[{sourceEntryId:'a', title:'a',
    playback:{kind:'match',title:'a',artists:[],unexpected:true}}]}`))
  assert.match(bad.failures.join(), /BrowseResult/)
})

test('unsupported operations, guessed directories and bounded exploration stay review-only', async () => {
  for (const result of [
    await probe(directory("await sdk.workspace.prompt({kind:'confirm',title:'Confirm',detail:''}); return page")),
    await probe(`sdk.extensions.provide(${JSON.stringify(folder)}, () => ({}))`, {commands:[]}),
    await probe(directory(`return {...page,items:[{sourceEntryId:'a',title:'a',directory:input.directory+'a'}]}`))
  ]) {
    assert.equal(result.status, 'partial', JSON.stringify(result))
    assert.deepEqual(result.failures, [])
    assert.ok(result.warnings.length > 0)
  }
})

test('service requests check scope, argument shape and partial projections without real credentials', async () => {
  const options = {permissions: [
    {name:'accounts.connect',scope:{providers:['netease']}},
    {name:'accounts.request',scope:{routes:['netease.playlist-detail','netease.song-detail']}}
  ]}
  const request = body => probe(directory(`
    const [account] = await sdk.accounts.list('netease')
    const connection = account.ref
    ${body}
  `), options)
  const partial = await request(`
    const {data} = await sdk.accounts.request({route:'netease.playlist-detail', connection, params:{id:1}})
    return {...page, items:data.playlist.tracks.map(row => ({sourceEntryId:String(row.id), title:row.name}))}`)
  assert.deepEqual(partial.failures, [])
  assert.match(partial.warnings.join(), /补查/)
  const invalid = await request("await sdk.accounts.request({route:'netease.song-detail', connection, params:{c:'[]'}})")
  assert.match(invalid.failures.join(), /路由参数/)
  const denied = await request("await sdk.accounts.request({route:'netease.daily-songs', connection})")
  assert.match(denied.failures.join(), /权限/)
})

test('a long sequence of review hints cannot displace a later contract failure', async () => {
  const commands = Array.from({length: 36}, (_, i) => 'button-' + i)
  const result = await probe("sdk.commands.bind('button-35', () => sdk.views.open())", {commands, providers:[]})
  assert.match(result.failures.join(), /button-35 · views.open/)
  assert.match(result.warnings.join(), /上限/)
})
