import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, test } from 'node:test'

const folder = fileURLToPath(new URL('../plugins/oh-my-claude/skills/init-deep/', import.meta.url))
const skill = readFileSync(join(folder, 'SKILL.md'), 'utf8')
/** One of the skill's shell blocks, as Claude Code hands it to the model. */
const block = (start) =>
  skill
    .split('```bash\n')
    .map((text) => text.split('```')[0])
    .find((text) => text.startsWith(start))
    .replaceAll('\\$1', '$1')
const SNAPSHOT = block('# Snapshot')
const TO_COMMITTED = block('EXCLUDE=')

let repo
const put = (path, text = 'x\n') => {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), text)
}
const run = (command, args, env = {}) =>
  execFileSync(command, args, { cwd: repo, encoding: 'utf8', env: { ...process.env, ...env } })
const git = (...args) => run('git', args).trim()
const commit = (message) => git('-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', message)
const snapshot = (choice) => {
  run('bash', ['-c', SNAPSHOT], { USER_MODE_CHOICE: choice })
  return JSON.parse(readFileSync(join(repo, '.oh-my-claude/init-deep.json'), 'utf8'))
}
const exclude = () => readFileSync(join(repo, '.git/info/exclude'), 'utf8')
const importAgents = (...args) => run('node', [join(folder, 'scripts/import-agents.mjs'), ...args], { HOME: '/nowhere' })

beforeEach(() => {
  repo = realpathSync(mkdtempSync(join(tmpdir(), 'init-deep-')))
  git('init', '-q')
  put('src/a.ts', 'export const a = 1\n')
  put('src/line\nbreak.ts', 'export const b = 2\nexport const c = 3\n')
  git('add', '-A')
  commit('source')
  put('AGENTS.md')
})
afterEach(() => rmSync(repo, { recursive: true, force: true }))

test('the snapshot has the five fields that the advisor reads', () => {
  const before = Date.now()
  const { timestamp, ...rest } = snapshot('')
  assert.deepEqual(rest, { commitSha: git('rev-parse', 'HEAD'), fileCount: 2, loc: 3, mode: 'local' })
  assert.ok(timestamp >= before && timestamp <= Date.now())
})

test('the answer decides the mode, and without one a tracked AGENTS.md means committed', () => {
  assert.equal(snapshot('committed').mode, 'committed')
  git('add', 'AGENTS.md')
  commit('agents')
  assert.equal(snapshot('').mode, 'committed')
  assert.equal(snapshot('local').mode, 'local')
})

test('local mode hides the files once, keeps the lines of the person, and can be undone', () => {
  writeFileSync(join(repo, '.git/info/exclude'), 'user-line\n')
  put('src/CLAUDE.local.md', '@AGENTS.md\n')
  snapshot('local')
  snapshot('local')
  assert.equal(exclude().match(/# >>> oh-my-claude init-deep local \(managed\)/g).length, 1)
  assert.equal(git('status', '--short'), '')
  run('bash', ['-c', TO_COMMITTED])
  assert.equal(exclude(), 'user-line\n')
})

test('files that Claude Code loads by itself get no import', () => {
  put('src/AGENTS.md')
  assert.equal(importAgents('committed', 'AGENTS.md', 'src/AGENTS.md'), '')
  assert.equal(existsSync(join(repo, 'CLAUDE.md')), false)
})

test('a CLAUDE.md hides them: each gets an import beside it and no file is changed', () => {
  put('CLAUDE.md', 'mine\n')
  put('src/AGENTS.md')
  const files = ['AGENTS.md', 'src/AGENTS.md']
  assert.equal(importAgents('committed', ...files), 'add the line @AGENTS.md to CLAUDE.md\ncreated src/CLAUDE.md\n')
  assert.equal(readFileSync(join(repo, 'CLAUDE.md'), 'utf8'), 'mine\n')
  assert.equal(readFileSync(join(repo, 'src/CLAUDE.md'), 'utf8'), '@AGENTS.md\n')
  put('CLAUDE.md', 'mine\n@AGENTS.md\n')
  assert.equal(importAgents('committed', ...files), '')
})

test('local mode imports from CLAUDE.local.md, also beside a CLAUDE.md', () => {
  put('.claude/CLAUDE.md', 'mine\n')
  assert.equal(importAgents('local', 'AGENTS.md'), 'created CLAUDE.local.md\n')
  assert.equal(importAgents('local', 'AGENTS.md'), '')
})

test('a CLAUDE.md that is a link to AGENTS.md loads it already', () => {
  symlinkSync('AGENTS.md', join(repo, 'CLAUDE.md'))
  assert.equal(importAgents('committed', 'AGENTS.md'), '')
})
