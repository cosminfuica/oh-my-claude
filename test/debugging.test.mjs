import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const scripts = join(import.meta.dirname, '../plugins/oh-my-claude/skills/debugging/references/scripts')
const fixture = join(scripts, 'fixture-adapter.mjs')

async function repl(...commands) {
  const run = promisify(execFile)(process.execPath, [join(scripts, 'dap.mjs')], { cwd: '/' })
  run.child.stdin.end(`${[...commands, 'quit'].join('\n')}\n`)
  return (await run).stdout.trimEnd().split('\n')
}

test('the debugger says when there is no session', async () => {
  assert.deepEqual(await repl('sessions'), ['ERR: no-session'])
})

test('the debugger stops at a breakpoint and reads the program', async () => {
  const lines = await repl(`launch ${fixture} -- prog.py`, 'break prog.py:12', 'continue', 'eval total', 'terminate')
  assert.deepEqual(lines, [
    'READY: launch',
    'BREAK: prog.py:12',
    'STOP: stopped reason=breakpoint threadId=1 main at /tmp/program.py:12:3',
    'EVAL\t42',
    'EXIT: terminated',
  ])
})

test('the debugger bounds a long table and says what it dropped', async () => {
  const lines = await repl(`launch ${fixture} -- prog.py`, 'vars 7', 'break unverified.py:1')
  assert.equal(lines.filter((line) => line.startsWith('v')).length, 100)
  assert.match(lines.at(-2), /^TRUNCATED: rows dropped=150 bytes dropped=\d+$/)
  assert.equal(lines.at(-1), 'ERR: unverified-breakpoint')
})
