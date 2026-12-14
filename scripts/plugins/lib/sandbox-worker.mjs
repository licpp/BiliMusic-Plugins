import {posix} from 'node:path'
import {createContext, runInContext, SourceTextModule} from 'node:vm'

const timeout = 1500
let phase = 'error'
const chunks = []
for await (const chunk of process.stdin) chunks.push(chunk)
try {
  const {entry, sources, trusted, config} = JSON.parse(Buffer.concat(chunks))
  const context = createContext(Object.create(null), {
    codeGeneration: {strings: false, wasm: false},
    microtaskMode: 'afterEvaluate'
  })
  const run = source => runInContext(source, context, {timeout})
  // Everything visible to the guest, including its mock functions and errors,
  // is created in its own realm. No host closures or promises cross into it.
  async function evaluate(files, root) {
    const modules = new Map()
    function load(path) {
      if (!Object.hasOwn(files, path)) throw new Error('Unavailable module')
      if (!modules.has(path)) modules.set(path, new SourceTextModule(files[path], {context, identifier: path}))
      return modules.get(path)
    }
    const main = load(root)
    phase = 'forbidden'
    await main.link((name, from) => {
      if (!/^\.\.?\//u.test(name)) throw new Error('Unavailable module')
      return load(posix.normalize(posix.join(posix.dirname(from.identifier), name)))
    })
    phase = 'error'
    const evaluation = main.evaluate({timeout})
    run('void 0')
    await evaluation
    return main
  }
  // Separate module maps prevent archive paths from replacing or importing the harness.
  const probe = await evaluate(trusted, 'sandbox-probe.mjs')
  context.__prepare = probe.namespace.prepare
  const start = run(`__prepare(JSON.parse(${JSON.stringify(JSON.stringify(config))}))`)
  delete context.__prepare
  const main = await evaluate(sources, entry)
  context.__smokeStart = start
  context.__smokeActivate = main.namespace.activate
  try {
    run('__smokeStart(__smokeActivate)')
  } catch (error) {
    if (run('__smokeResult()') === 'forbidden') phase = 'forbidden'
    throw error
  }
  const result = run('__smokeResult()')
  if (typeof result === 'string') phase = result
} catch (error) {
  if (error?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') phase = 'timeout'
  else if (error?.name === 'ReferenceError') phase = 'forbidden'
}
process.stdout.write(phase)
