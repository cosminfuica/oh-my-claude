import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const plugin = join(import.meta.dirname, '../plugins/oh-my-claude')
const helper = join(plugin, 'skills/ast-grep/scripts/ast_grep_helper.py')
const home = realpathSync(mkdtempSync(join(tmpdir(), 'ast-grep-')))
after(() => rmSync(home, { recursive: true, force: true }))
const file = join(home, 'a.ts')
writeFileSync(file, 'log(1)\nlog(2)\n')
const calls = () => readFileSync(file, 'utf8')

function call(env, ...requests) {
  const lines = [{ method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } }, ...requests]
  const input = lines.map((line, id) => JSON.stringify({ jsonrpc: '2.0', id, ...line })).join('\n')
  const argv = [join(plugin, 'mcp/start.mjs'), 'ast-grep']
  const { stdout } = spawnSync(process.execPath, argv, { cwd: home, env, input, encoding: 'utf8' })
  const answers = stdout.trim().split('\n').map((line) => JSON.parse(line))
  return answers.slice(1).map(({ result }) => result)
}
const tool = (name, args) => ({ method: 'tools/call', params: { name, arguments: args } })
const bare = { HOME: home, PATH: '/usr/bin:/bin' }

const search = tool('search', { pattern: 'log($A)', language: 'typescript', paths: ['.'] })
const [{ tools }, found] = call(process.env, { method: 'tools/list' }, search)
const skip = found.isError && 'ast-grep is not installed'
const result = ({ content }) => JSON.parse(content[0].text)

test('lists its three tools', () => {
  assert.deepEqual(tools.map(({ name }) => name).sort(), ['rewrite', 'scan', 'search'])
})

test('search finds, rewrite previews before it applies, and scan runs one rule', { skip }, () => {
  assert.equal(result(found).counts.totalMatches, 2)
  const change = { pattern: 'log($A)', rewrite: 'info($A)', language: 'typescript', paths: ['.'] }
  const inlineRules = 'id: no-one\nlanguage: TypeScript\nseverity: error\nmessage: no\nrule: { pattern: info(1) }'
  assert.equal(result(call(process.env, tool('rewrite', change))[0]).ok, true)
  assert.equal(calls(), 'log(1)\nlog(2)\n')
  const [applied, scanned] = call(
    process.env,
    tool('rewrite', { ...change, apply: true }),
    tool('scan', { inlineRules, paths: ['.'] }),
  )
  assert.equal(result(applied).ok, true)
  assert.equal(calls(), 'info(1)\ninfo(2)\n')
  assert.match(scanned.content[0].text, /no-one/)
})

test('server and helper find the binary that the installer puts into the cache folder', () => {
  const folder = join(home, '.cache/oh-my-claude-ast-grep/bin')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'sg'), '#!/bin/sh\n[ "$1" != --version ] || echo "ast-grep 0.45.0"\n')
  chmodSync(join(folder, 'sg'), 0o755)
  assert.equal(result(call(bare, search)[0]).counts.totalMatches, 0)
  const doctor = spawnSync('python3', [helper, 'doctor'], { env: bare, encoding: 'utf8' })
  assert.match(doctor.stdout, new RegExp(`ast-grep binary: ${folder}/sg\n {2}version: ast-grep 0\\.45\\.0`))
  rmSync(folder, { recursive: true })
})

test('without a binary the hint names the installer of this plugin', (t) => {
  const { ok, error } = result(call(bare, search)[0])
  if (ok) return t.skip('Homebrew has ast-grep')
  const [, installer] = /Or run this plugin's installer: bash "(.+)"/.exec(error.details.hints.join('\n'))
  assert.equal(installer, join(plugin, 'skills/ast-grep/install.sh'))
  assert.match(readFileSync(installer, 'utf8'), /\/oh-my-claude-ast-grep\/bin/)
})

test('the helper refuses a regular expression before it starts ast-grep', () => {
  const checked = spawnSync('python3', [helper, 'validate', '\\w+', '--lang', 'ts'], { env: bare, encoding: 'utf8' })
  assert.equal(checked.status, 2)
  assert.match(checked.stdout + checked.stderr, /regex syntax, not ast-grep/)
})
