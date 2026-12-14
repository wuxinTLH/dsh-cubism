// Read-only compatibility probe: resolve SDK peers from an explicit installed DSH.
// Does not install dependencies, enable the plugin or touch the profile.
import { registerHooks, createRequire } from 'node:module'
import { cp, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const root = process.argv[2]
if (!root) throw new Error('Usage: npm run check:sdk -- <installed-DSH-directory>')
const sdk = createRequire(pathToFileURL(resolve(root, 'package.json')))
const peers = new Map(['@deepseek-ai/dsh-tools', '@deepseek-ai/schemastery'].map(name => [name, pathToFileURL(sdk.resolve(name)).href]))
registerHooks({ resolve(specifier, context, nextResolve) {
  if (peers.has(specifier)) return { url: peers.get(specifier), shortCircuit: true }
  return nextResolve(specifier, context)
} })
const temp = await mkdtemp(join(await realpath(tmpdir()), 'dsh-cubism-sdk-'))
try {
await cp(new URL('../src/', import.meta.url), join(temp, 'src'), { recursive: true })
const plugin = await import(pathToFileURL(join(temp, 'src', 'index.mjs')))
assert.equal(plugin.name, 'cubism')
assert.deepEqual(plugin.inject, ['tools'])
function register(config) {
  const registered = []
  plugin.apply({ tools: { register: definition => registered.push(definition) } }, config)
  return registered
}
const config = plugin.Config({})
assert.equal(config.studioUrl, 'http://127.0.0.1:17823')
assert.equal(config.timeoutMs, 30000)
const originalFetch = globalThis.fetch
globalThis.fetch = async () => new Response('{"status":"ok"}', { headers: { 'content-type': 'application/json' } })
let defaults, registered
try {
  defaults = register(config)
  const workspace = join(temp, 'fixture-workspace')
  await mkdir(join(workspace, 'cmd', 'studio'), { recursive: true })
  await mkdir(join(workspace, 'scripts'))
  await writeFile(join(workspace, 'go.mod'), 'module local/l2dagent\n')
  await writeFile(join(workspace, 'cmd', 'studio', 'main.go'), 'package main\n')
  await writeFile(join(workspace, 'scripts', 'make-face-fixture.go'), 'package main\n')
  registered = register(plugin.Config({ rigWorkspace: workspace }))
  assert.throws(() => register(plugin.Config({ rigWorkspace: temp })), /trusted local l2d_agent checkout/)
}
finally { globalThis.fetch = originalFetch }
assert.equal(defaults.length, 8)
assert.equal(registered.length, 10)
assert.equal(new Set(registered.map(tool => tool.name)).size, 10)
assert.deepEqual(registered.map(tool => tool.name), [...defaults.map(tool => tool.name), 'cubism_build_eye_rig', 'cubism_build_face_rig'])
for (const name of ['cubism_build_eye_rig', 'cubism_build_face_rig']) {
  assert.equal(registered.find(tool => tool.name === name).timeoutMs, 90_000)
  await assert.rejects(registered.find(tool => tool.name === name).execute({ recipe: 'override' }, {}), /takes no arguments/)
}
for (const tool of registered) {
  assert.equal(typeof tool.execute, 'function')
  assert.ok(tool.parameters)
  assert.ok(tool.output)
}
const health = registered.find(tool => tool.name === 'cubism_health')
assert.deepEqual(await health.execute({}, { signal: new AbortController().signal }), { status: 'ok' })
const command = registered.find(tool => tool.name === 'cubism_command')
await assert.rejects(command.execute({ method: 'Eval', data: {} }, { signal: new AbortController().signal }))
const dshVersion = sdk('./package.json').version
const toolsVersion = sdk('@deepseek-ai/dsh-tools/package.json').version
console.log(`PASS: relocated package registers ${defaults.length} tools by default and ${registered.length} with rigWorkspace on real DSH ${dshVersion}, dsh-tools ${toolsVersion}; no profile activation or Editor calls.`)
} finally {
  await rm(temp, { recursive: true, force: true })
}
