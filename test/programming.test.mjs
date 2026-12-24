import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { glob, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const skills = join(import.meta.dirname, '../plugins/oh-my-claude/skills')
const scripts = join(skills, 'programming/scripts')
const cwd = await mkdtemp(join(tmpdir(), 'omc-programming-'))
after(() => rm(cwd, { recursive: true, force: true }))

const run = (command, ...args) =>
  new Promise((resolve) => {
    execFile(command, args, { cwd }, (error, stdout, stderr) =>
      resolve({ code: error ? error.code : 0, stdout, stderr }),
    )
  })
const node = (script, ...args) => run(process.execPath, join(scripts, script), ...args)
const write = (name, text) => writeFile(join(cwd, name), text)

test('every script a skill text names exists', async () => {
  let named = 0
  for (const skill of ['frontend', 'programming', 'data-scientist']) {
    for await (const file of glob('**/*.md', { cwd: join(skills, skill) })) {
      const text = await readFile(join(skills, skill, file), 'utf8')
      for (const [, path] of text.matchAll(/(?:\$\{CLAUDE_SKILL_DIR\}|\$SKILL_DIR)\/([\w./-]+)/g)) {
        named++
        assert.ok(existsSync(join(skills, skill, path)), `${skill}/${file} names ${path}`)
      }
    }
  }
  assert.ok(named > 20)
})

test('the junk test check reports each class by line', async () => {
  await write(
    'a.test.ts',
    'test.only("x", async () => {\n  await new Promise((r) => setTimeout(r, 500))\n  expect(total).toBe(total)\n})\n',
  )
  await write('test_ok.py', 'def test_ok():\n    assert add(1, 2) == 3\n')
  assert.deepEqual(await node('typescript/check-test-junk.mjs', 'a.test.ts', 'test_ok.py'), {
    code: 1,
    stderr: '',
    stdout: `a.test.ts:1 focused focused test: the rest of the suite is skipped silently
a.test.ts:2 fixed-sleep fixed sleep: wait on the event or state change, not on the clock
a.test.ts:3 self-compare the expected value is the value under test; derive it from the input
check-test-junk: 3 finding(s)
`,
  })
  const clean = await node('typescript/check-test-junk.mjs', 'test_ok.py')
  assert.deepEqual(clean, { code: 0, stderr: '', stdout: 'check-test-junk: no findings\n' })
})

test('the TypeScript rule check says which TypeScript it needs', async () => {
  const { code, stderr } = await node('typescript/check-no-excuse-rules.mjs', '.')
  assert.equal(code, 2)
  assert.match(stderr, /^error: cannot resolve "typescript" from the caller project \(.*\)\. This check needs TypeScript 7\.1/)
})

test('the Go and Rust rule checks name rule and line', async () => {
  await write('bad.go', 'package a\n\nfunc F() {\n\tpanic("no")\n}\n')
  await write('bad.rs', 'fn f(x: Option<i32>) {\n    x.unwrap();\n}\n')
  const go = await run('bash', join(scripts, 'go/check-no-excuse-rules.sh'), 'bad.go')
  assert.equal(go.code, 1)
  assert.match(go.stderr, /^::error file=bad\.go,line=4::\[panic-in-lib\] /)
  const rust = await run('bash', join(scripts, 'rust/check-no-excuse-rules.sh'), 'bad.rs')
  assert.equal(rust.code, 1)
  assert.match(rust.stderr, /^::error file=bad\.rs,line=2::\[unwrap\] /)
})

test('mutation-proof tells a real test from a vacuous one and restores the file', async () => {
  const script = 'typescript/mutation-proof.mjs'
  const owner = 'export const add = (a, b) => a + b\n'
  await write('add.mjs', owner)
  await write('real.mjs', 'import { add } from "./add.mjs"\nif (add(1, 2) !== 3) process.exit(1)\n')
  await write('vacuous.mjs', 'import { add } from "./add.mjs"\nif (!add) process.exit(1)\n')
  const edit = ['--file', 'add.mjs', '--find', 'a + b', '--replace', 'a - b']
  const tests = ['--test', 'real=node real.mjs', '--test', 'vacuous=node vacuous.mjs']
  const { code, stdout } = await node(script, ...edit, ...tests)
  assert.equal(code, 0)
  assert.match(stdout, /^real: red \(exit 1\)\nvacuous: green \(exit 0\)\nrestored add\.mjs \(sha256 [0-9a-f]{12}\)\n$/)
  assert.equal(await readFile(join(cwd, 'add.mjs'), 'utf8'), owner)

  const help = await node(script, '--help')
  assert.equal(help.code, 0)
  assert.ok(help.stdout.startsWith(`usage: node "${join(scripts, script)}" --file <path>`))
})

test('the scaffolders that need no other tool write their project', async () => {
  const made = await node('typescript/new-project.mjs', 'my-api')
  assert.equal(made.code, 0)
  assert.match(made.stdout, /^✓ Created: .*my-api\n {2}cd my-api && bun install && bun run check\n$/)
  for (const file of ['package.json', 'tsconfig.json', '.oxlintrc.json', '.oxfmtrc.json', 'src/index.ts', '.gitignore'])
    assert.ok(existsSync(join(cwd, 'my-api', file)), file)
  assert.ok(existsSync(join(cwd, 'my-api/lint/oxlint-plugin/LICENSE')))
  assert.equal((await node('typescript/new-project.mjs', 'my-api')).code, 1)

  assert.equal((await node('python/new-script.mjs', 'tool', '--output', 'tool.py', '--deps', 'rich')).code, 0)
  const script = await readFile(join(cwd, 'tool.py'), 'utf8')
  assert.match(script, /^#!\/usr\/bin\/env -S uv run --script\n[^]*\n# {5}"rich",\n/)
  assert.equal((await stat(join(cwd, 'tool.py'))).mode & 0o111, 0o111)
})

test('the scaffolders that call go, uv and cargo show the command that works', async () => {
  for (const language of ['go', 'python', 'rust', 'typescript']) {
    const script = `${language}/new-project.mjs`
    const { code, stdout } = await node(script, 'x', '--help')
    assert.equal(code, 0)
    assert.ok(stdout.startsWith(`Usage: node "${join(scripts, script)}" <name>`), stdout)
  }
})
