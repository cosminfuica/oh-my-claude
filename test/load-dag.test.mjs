import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const script = fileURLToPath(new URL('../plugins/oh-my-claude/skills/mass-ulw/scripts/load-dag.mjs', import.meta.url))
const root = await realpath(await mkdtemp(join(tmpdir(), 'load-dag-')))
const [lib, project, home] = ['lib', 'project', 'home'].map((name) => join(root, name))
const dirs = [lib, join(project, '.oh-my-claude/dags'), join(home, '.claude/oh-my-claude/dags')]
for (const dir of dirs) await mkdir(dir, { recursive: true })
const store = (dir, name, definition) => writeFile(join(dir, `${name}.json`), JSON.stringify(definition))

const env = { PATH: process.env.PATH, HOME: home, OH_MY_CLAUDE_DAG_LIBRARY: lib }
const load = async (...args) =>
  JSON.parse((await run(process.execPath, [script, ...args], { cwd: project, env })).stdout)
const refused = (args, message) =>
  assert.rejects(run(process.execPath, [script, ...args], { cwd: project, env }), (error) => message.test(error.stderr))

const NIGHTLY = {
  key: 'nightly-audit',
  name: 'Nightly audit',
  nodes: [
    { id: 'audit', prompt: 'Audit docs for {{key}} on {{date}}', category: 'explore' },
    { id: 'verify', prompt: 'Verify at {{datetime}}', category: 'quick', dependsOn: ['audit'] },
  ],
}

test('a load rotates the key and fills the placeholders', async () => {
  await store(lib, 'nightly', NIGHTLY)
  const given = await load('nightly', '--suffix', '20260818')
  assert.equal(given.key, 'nightly-audit-20260818')
  assert.equal(given.name, 'Nightly audit')
  assert.match(given.nodes[0].prompt, /^Audit docs for nightly-audit-20260818 on \d{8}$/)
  assert.match(given.nodes[1].prompt, /^Verify at \d{8}-\d{6}$/)
  assert.deepEqual(given.nodes[1].dependsOn, ['audit'])
  assert.match((await load('nightly')).key, /^nightly-audit-\d{8}-\d{6}$/)
  assert.equal((await load('nightly', '--suffix', '')).key, 'nightly-audit')
})

test('the first folder that has the name wins', async () => {
  const from = (name) => ({ key: 'k', name, nodes: [{ id: 'a', prompt: 'p', category: 'quick' }] })
  await store(dirs[2], 'only-home', from('home'))
  await store(dirs[2], 'project-wins', from('home'))
  await store(dirs[1], 'project-wins', from('project'))
  await store(dirs[1], 'library-wins', from('project'))
  await store(lib, 'library-wins', from('library'))
  assert.equal((await load('only-home')).name, 'home')
  assert.equal((await load('project-wins')).name, 'project')
  assert.equal((await load('library-wins')).name, 'library')
})

test('a bad name, a missing file and an incomplete definition are refused', async () => {
  await store(lib, 'keyless', { ...NIGHTLY, key: '' })
  await store(lib, 'nodeless', { ...NIGHTLY, nodes: [] })
  await refused(['../nightly'], /dag library: invalid definition name "\.\.\/nightly"/)
  await refused([], /invalid definition name/)
  await refused(['gone'], /definition "gone" not found\. Searched: .*lib, .*project.*dags, .*home.*dags/)
  await refused(['keyless'], /needs a non-empty string key/)
  await refused(['nodeless'], /needs a non-empty nodes array/)
})
