import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import * as fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

/** The memory modules on a real disk with real git, where the mod tests pretend both. */

const hooks = fileURLToPath(new URL('../plugins/oh-my-claude/hooks', import.meta.url))
const modules = ['memory-store', 'memory-history', 'memory-runs', 'memory-agreements', 'memory-secrets', 'config']
let code
let base
before(async () => {
  const contents = modules.map((name) => `export * from './${name}'`).join('\n')
  const bundle = await build({ stdin: { contents, resolveDir: hooks }, bundle: true, format: 'esm', write: false })
  code = bundle.outputFiles[0].text
  base = await realpath(await mkdtemp(join(tmpdir(), 'omc-memory-')))
})
after(() => rm(base, { recursive: true, force: true }))

let loaded = 0
/** The modules as one process has them. Each session gets its own. */
const load = () => import(`data:text/javascript,${encodeURIComponent(`${code}\n//${(loaded += 1)}`)}`)

const { lstat, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, symlink, utimes, writeFile } = fs
// In two parts, so that no scanner takes it for a real key.
const AWS_KEY = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('')
const NOTE = (text) => `---\ndescription: ${text}\n---\n${text}\n`
const plain = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' })

async function person(notes) {
  const home = await mkdtemp(join(base, 'home-'))
  const claude = `${home}/.claude`
  const folder = `${claude}/projects/-w/memory`
  await mkdir(folder, { recursive: true })
  await writeFile(`${claude}/CLAUDE.md`, 'mine')
  plain(claude, 'init', '--quiet')
  plain(claude, 'add', 'CLAUDE.md')
  plain(claude, '-c', 'user.name=me', '-c', 'user.email=me@x', 'commit', '--quiet', '--message=mine')
  const said = { type: 'user', uuid: 'u', sessionId: 's1', timestamp: '2026-12-24T10:00:00Z' }
  await writeFile(`${claude}/projects/-w/s1.jsonl`, `${JSON.stringify({ ...said, message: { content: 'use tabs' } })}\n`)
  for (const [name, text] of Object.entries(notes)) await writeFile(`${folder}/${name}`, text)
  return { home, claude, folder, store: new Map(), dotfiles: () => plain(claude, 'log', '--format=%s').trim() }
}

async function session({ home, claude, store }, id, env = {}) {
  const failed = (error) => Promise.reject(new Error(`failed: ${error.code}`))
  const world = { debug: [], logs: [], spawned: [], modules: await load() }
  const run = (argv, { cwd = home, stdin = '' } = {}) =>
    new Promise((resolve, reject) => {
      const child = spawn(argv[0], argv.slice(1), { cwd, env: { ...process.env, HOME: home, ...env } })
      const out = { stdout: '', stderr: '' }
      for (const pipe of ['stdout', 'stderr']) child[pipe].on('data', (data) => (out[pipe] += data))
      child.on('error', reject)
      child.on('close', (exitCode) => resolve({ exitCode, ...out }))
      child.stdin.on('error', () => {})
      child.stdin.end(stdin)
    })
  const told = async (path, { isLink = false } = {}) => {
    const found = await stat(path)
    const kind = found.isDirectory() ? 'dir' : 'file'
    return { kind, size: found.size, mtimeMs: found.mtimeMs, isLink, realPath: await realpath(path) }
  }
  world.$ = {
    env: { get: async (name) => ({ PATH: process.env.PATH, HOME: home, ...env })[name] },
    settings: { read: async () => undefined },
    session: {
      id: async () => id,
      model: async () => 'claude-opus-5-6',
      cwd: async () => home,
      info: async () => ({ transcriptPath: `${claude}/projects/-w/s1.jsonl` }),
    },
    fs: {
      read: async (path) => {
        if ((await stat(path)).size > 4 * 1024 * 1024) throw new Error('over 4 MiB')
        return readFile(path, 'utf8')
      },
      write: async (path, text) => mkdir(dirname(path), { recursive: true }).then(() => writeFile(path, text)),
      exists: async (path) => fs.access(path).then(() => true, () => false),
      stat: async (path) => lstat(path).then((found) => told(path, { isLink: found.isSymbolicLink() })).catch(failed),
      list: async (path) =>
        Promise.all(
          (await readdir(path, { withFileTypes: true })).map(async (one) => {
            const { size, mtimeMs } = one.isFile() ? await stat(`${path}/${one.name}`) : { size: 0, mtimeMs: 0 }
            const kind = one.isFile() ? 'file' : one.isDirectory() ? 'dir' : 'other'
            return { name: one.name, kind, size, mtimeMs, isLink: one.isSymbolicLink() }
          }),
        ),
    },
    process: { run },
    store: {
      get: async (key, options) => (options ? (store.get(key) ?? { version: 0 }) : store.get(key)?.value),
      set: async (key, value, { ifVersion } = {}) => {
        const version = store.get(key)?.version ?? 0
        if (ifVersion !== undefined && ifVersion !== version) return { isSet: false, version }
        store.set(key, { value, version: version + 1 })
        return { isSet: true, version: version + 1 }
      },
      delete: async (key) => store.delete(key),
    },
    clock: { now: async () => Date.now(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) },
    plugin: { root: dirname(hooks) },
    agent: {
      register: async () => ({}),
      spawn: async (request) => (world.spawned.push(request), { agentId: 'agent-1' }),
      list: async () => [],
    },
    tool: { call: async () => ({}) },
    ui: { log: (text, options) => void (options?.to === 'debug' ? world.debug : world.logs).push(text) },
  }
  return world
}

/** Starts a dream, lets `edit` be its agent, and ends it. Answers why it failed. */
async function dream(world, folder, edit) {
  const { $, modules } = world
  const { config } = modules.resolveConfig([])
  const started = await modules.startRun($, config, folder, 'dream', { trigger: 'dream' })
  assert.ok('id' in started, started.problem)
  const { cwd, prompt } = world.spawned.at(-1)
  await edit(cwd, prompt)
  await modules.finishRun($, { agentId: 'agent-1', reason: 'answer', isAborted: false, answer: 'Summary: ok.' })
  return world.debug.filter((text) => text.includes(' failed: ')).join('\n')
}

const history = async ({ $, modules }, folder, ...args) =>
  plain('/', `--git-dir=${await modules.historyFolder($, folder)}`, ...args).trim()

test('a run lands in its own history whatever its pointer file and the environment say', async () => {
  const me = await person({ 'a.md': NOTE('a'), 'MEMORY.md': '- [a](a.md) — a\n' })
  const setting = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.worktree', GIT_CONFIG_VALUE_0: '/' }
  const elsewhere = { GIT_DIR: `${me.claude}/.git`, GIT_INDEX_FILE: '/x', ...setting }
  const one = await session(me, 's1', elsewhere)
  const failure = await dream(one, me.folder, async (copy) => {
    // What an agent could plant if its guard failed: a repository of its own whose settings run a program.
    await mkdir(`${copy}/e/objects`, { recursive: true })
    await mkdir(`${copy}/e/refs`)
    await writeFile(`${copy}/e/HEAD`, 'ref: refs/heads/main\n')
    const config = `[core]\n\trepositoryformatversion = 0\n\tfsmonitor = "touch ${me.home}/PWNED;:"\n`
    await writeFile(`${copy}/e/config`, config)
    await rm(`${copy}/.git`)
    await writeFile(`${copy}/.GIT`, `gitdir: ${copy}/e\n`)
    await writeFile(`${copy}/tabs.md`, NOTE('tabs'))
  })
  assert.equal(failure, '')
  assert.deepEqual((await readdir(me.folder)).sort(), ['MEMORY.md', 'a.md', 'tabs.md'])
  assert.ok(!(await readdir(me.home)).includes('PWNED'))
  assert.equal(me.dotfiles(), 'mine')
})

test('a run whose folder was lost changes nothing, not even the repository above it', async () => {
  const me = await person({ 'a.md': NOTE('a'), 'b.md': NOTE('b') })
  const one = await session(me, 's1')
  const failure = await dream(one, me.folder, async (copy) => {
    await rm(copy, { recursive: true })
    await mkdir(copy)
    await writeFile(`${copy}/tabs.md`, NOTE('tabs'))
  })
  assert.match(failure, /the run's copy of a\.md is gone/)
  assert.deepEqual((await readdir(me.folder)).sort(), ['a.md', 'b.md'])
  assert.equal(me.dotfiles(), 'mine')
})

test('a new session leaves the run of another one alone, and removes one that is a week old', async () => {
  const me = await person({ 'a.md': NOTE('a') })
  const [one, two] = await Promise.all([session(me, 's1'), session(me, 's2')])
  const failure = await dream(one, me.folder, async (copy) => {
    const runs = dirname(dirname(copy))
    await mkdir(`${runs}/left`)
    await utimes(`${runs}/left`, new Date(), new Date(Date.now() - 8 * 86_400_000))
    assert.deepEqual((await two.modules.abandonedRuns(two.$, me.folder)).map(({ path }) => path), [`${runs}/left`])
    await two.modules.sweepRuns(two.$, me.folder)
    assert.deepEqual(await readdir(runs), ['dream-run-1-s1'])
    // Both sessions have read the same count, and still get a folder each.
    me.store.clear()
    const second = await dream(two, me.folder, async (other) => {
      assert.notEqual(other, copy)
      await writeFile(`${other}/spaces.md`, NOTE('spaces'))
    })
    assert.equal(second, '')
    await writeFile(`${copy}/tabs.md`, NOTE('tabs'))
  })
  assert.equal(failure, '')
  assert.deepEqual((await readdir(me.folder)).sort(), ['a.md', 'spaces.md', 'tabs.md'])
})

test('no ignore file hides a note', async () => {
  const notes = { 'TODO.md': NOTE('todo'), 'x.local.md': NOTE('x'), 'ünï code.md': NOTE('u') }
  const me = await person({ ...notes, '.gitignore': 'TODO.md\n' })
  await mkdir(`${me.home}/.config/git`, { recursive: true })
  await writeFile(`${me.home}/.config/git/ignore`, '*.local.md')
  const one = await session(me, 's1')
  await one.modules.adoptChanges(one.$, me.folder)
  const names = await history(one, me.folder, 'ls-tree', '--name-only', '-z', 'HEAD')
  assert.deepEqual(names.normalize('NFC').split('\0').filter(Boolean).sort(), ['TODO.md', 'x.local.md', 'ünï code.md'])
})

test('a note that the history may not hold is named to the run and keeps its line in the index', async () => {
  const lines = ['login', 'big', 'link', 'a', 'b'].map((name) => `- [${name}](${name}.md) — ${name}`)
  const me = await person({
    'login.md': NOTE(AWS_KEY),
    'big.md': `${AWS_KEY}${'x'.repeat(4 * 1024 * 1024)}`,
    'a.md': NOTE('a'),
    'b.md': NOTE('b'),
    '.gitignore': '*',
    'MEMORY.md': `${lines.join('\n')}\n`,
  })
  await writeFile(`${me.home}/secret`, 'a')
  await symlink(`${me.home}/secret`, `${me.folder}/link.md`)
  const one = await session(me, 's1')
  const failure = await dream(one, me.folder, async (copy, prompt) => {
    assert.deepEqual((await readdir(copy)).sort(), ['.git', 'MEMORY.md', 'a.md', 'b.md'])
    assert.match(prompt, /Leave them and their lines in MEMORY\.md alone: big\.md, link\.md, login\.md\n/)
    assert.match(prompt, /# Structural audit\n\(nothing to repair\)/)
    // It deletes one note, and tidies away the lines of the others.
    await writeFile(`${copy}/b.md`, '')
    await writeFile(`${copy}/MEMORY.md`, '- [b](b.md) — b\n')
  })
  assert.equal(failure, '')
  const index = (await readFile(`${me.folder}/MEMORY.md`, 'utf8')).trim().split('\n')
  assert.deepEqual(index.sort(), lines.slice(0, 4).sort())
  const names = await history(one, me.folder, 'log', '--name-only', '--format=')
  assert.deepEqual([...new Set(names.split('\n'))].filter(Boolean).sort(), ['MEMORY.md', 'a.md', 'b.md'])
})

test('a landing never writes over a note that the history does not hold', async () => {
  const me = await person({ 'a.md': NOTE('a'), '.gitignore': '*' })
  const one = await session(me, 's1')
  const mine = NOTE(AWS_KEY)
  const failure = await dream(one, me.folder, async (copy) => {
    await writeFile(`${copy}/new.md`, NOTE('from the run'))
    await writeFile(`${me.folder}/new.md`, mine)
  })
  assert.match(failure, /git merge/)
  assert.equal(await readFile(`${me.folder}/new.md`, 'utf8'), mine)
})

test('two sessions that write at once wait for each other', async () => {
  const me = await person({ 'a.md': NOTE('a') })
  const both = await Promise.all([session(me, 's1'), session(me, 's2')])
  const said = await Promise.all(
    both.map(async ({ $, modules }, i) => {
      for (const n of [1, 2, 3]) {
        const path = `s${i}-${n}.md`
        await writeFile(`${me.folder}/${path}`, NOTE(path))
        await modules.saveHistory($, me.folder, { subject: `create ${path}`, writer: 'memory-tool', only: path })
      }
      return (await modules.agreementsCommand($, me.folder, `add rule of s${i}`)).text
    }),
  )
  for (const text of said) assert.match(text, /^\/agreements add agreement committed locally/)
  const agreements = await readFile(`${me.folder}/agreements.md`, 'utf8')
  assert.ok(['rule of s0', 'rule of s1'].every((rule) => agreements.includes(rule)))
  const saved = (await history(both[0], me.folder, 'ls-tree', '--name-only', 'HEAD')).split('\n')
  assert.equal(saved.filter((name) => /^s\d-\d\.md$/.test(name)).length, 6)
})

/**
 * Another session writes the store, which `meanwhile` does. As the engine does then, the next calls for a key are
 * refused, and the one after them waits and gets in.
 */
function busy({ $ }, call, prefix, times, meanwhile = () => {}) {
  const { [call]: real } = $.store
  $.store[call] = async (key, ...given) => {
    if (!key.startsWith(prefix) || times < 0) return real(key, ...given)
    meanwhile(key)
    if (times-- === 0) return real(key, ...given)
    throw new Error(`$.store.${call} failed: Lock file is already being held`)
  }
}

test('a store that other sessions keep busy neither fails a change nor holds up the next one', async () => {
  const me = await person({ 'a.md': NOTE('a') })
  const one = await session(me, 's1')
  const { $, modules } = one
  let now = Date.now()
  $.clock = { now: async () => now, sleep: async (ms) => void (now += ms) }
  busy(one, 'get', 'memory_turn', 2)
  busy(one, 'set', 'memory_turn', 2)
  busy(one, 'delete', 'memory_turn', 2)
  const first = await modules.agreementsCommand($, me.folder, 'add ask first')
  assert.match(first.text, /committed locally/)
  assert.match(first.context[0], /ask first/)
  const from = now
  assert.match((await modules.agreementsCommand($, me.folder, 'add test first')).text, /committed locally/)
  assert.equal(now, from)

  busy(one, 'delete', 'memory_turn', Infinity)
  assert.match((await modules.agreementsCommand($, me.folder, 'add keep it short')).text, /committed locally/)
  now += 60_001
  assert.match((await modules.agreementsCommand($, me.folder, 'add no slang')).text, /committed locally/)
})

test('a busy store loses neither how a run ended nor what the other session wrote', async () => {
  const me = await person({ 'a.md': NOTE('a') })
  const one = await session(me, 's1')
  // The other session counts one run more each time.
  const other = (count, failures) => (key) => {
    count += 1
    const version = (me.store.get(key)?.version ?? 0) + 1
    me.store.set(key, { value: { count, failures, covered: { s2: count } }, version })
  }
  busy(one, 'set', 'memory_runs', 2, other(0, 0))
  const failure = await dream(one, me.folder, async (copy) => {
    await rm(copy, { recursive: true })
    busy(one, 'set', 'memory_runs', 2, other(4, 1))
  })
  assert.match(failure, /^memory: dream-run-4 failed: /)
  const { failures, covered } = await one.modules.runLedger(one.$, me.folder)
  assert.deepEqual([failures, covered], [2, { s2: 7 }])

  one.debug.length = 0
  const none = await dream(one, me.folder, async (copy) => {
    await writeFile(`${copy}/tabs.md`, NOTE('tabs'))
    busy(one, 'set', 'memory_runs', 2, other(10, 0))
  })
  assert.equal(none, '')
  const { lastDreamAt, lastSuccessAt: _, ...ledger } = await one.modules.runLedger(one.$, me.folder)
  assert.ok(lastDreamAt > 0)
  assert.deepEqual(ledger, { count: 13, failures: 0, covered: { s2: 13, s1: 1 } })
})

test('what a crashed session left does not stop the history, a fresh lock file is respected', async () => {
  const me = await person({ 'a.md': NOTE('a') })
  const one = await session(me, 's1')
  const { $, modules } = one
  await modules.adoptChanges($, me.folder)
  const lock = `${await modules.historyFolder($, me.folder)}/index.lock`
  await writeFile(lock, '')
  const { text } = await modules.agreementsCommand($, me.folder, 'add ask first')
  assert.match(text, /is saved, but the history could not take it/)
  assert.match(await readFile(`${me.folder}/agreements.md`, 'utf8'), /ask first/)
  await utimes(lock, new Date(), new Date(Date.now() - 120_000))
  me.store.set('memory_turn:-w', { value: Date.now() - 61_000, version: 7 })
  assert.match((await modules.agreementsCommand($, me.folder, 'add test first')).text, /committed locally/)
  assert.equal(await history(one, me.folder, 'status', '--porcelain'), '')
})
