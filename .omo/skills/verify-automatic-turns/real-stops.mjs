#!/usr/bin/env node
// Acts out in the real Claude Code how a person stops automatic turns. The test kit cannot show this: it starts no turn
// while the end of the one before still works, and gives no turn a second try. usage: node real-stops.mjs
import { execFile } from 'node:child_process'
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { JOB_RULES, openLab } from './open-lab.mjs'

/**
 * A plan's turn is on its way behind a turn that writes a file. The end of that one takes 8 seconds, because the
 * plugin asks a language server that never answers.
 */
async function atSlowEnd({ folder, project, lab, answers, asked, startJob }) {
  mkdirSync(join(folder, 'bin'))
  // It reads and never answers, and ends when the session that started it does.
  writeFileSync(join(folder, 'bin/gopls'), '#!/usr/bin/env node\nprocess.stdin.resume()\n', { mode: 0o755 })
  process.env.PATH = `${folder}/bin:${process.env.PATH}`
  lab('start', '--plan', ...JOB_RULES, '--allow', 'Write', '--allow', 'Edit')
  const file_path = join(realpathSync(project), 'main.go')
  await startJob([{ call: 'Write', input: { file_path, content: 'package main' } }, { say: 'written', hold: true }])
  await asked(4)
  lab('release')
  await sleep(1000)
}

/** A plan's turn is on its way behind a turn that asks for a permission. */
async function atQuestion({ lab, startJob }) {
  lab('start', '--plan', ...JOB_RULES)
  await startJob([{ call: 'Bash', input: { command: 'touch refused.txt', description: 'make a file' } }])
  lab('wait', 'Do you want to proceed')
}

/** A goal's turn, which a timer sent, waits for the end of a compaction. */
async function inCompaction({ lab, answers, asked }) {
  lab('start', '--allow', 'Agent')
  answers([{ say: 'agent works', hold: true }], 'agent')
  const agent = { description: 'long job', prompt: 'work', subagent_type: 'general-purpose', run_in_background: true }
  answers([
    { call: 'mcp__oh-my-claude__create_goal', input: { objective: 'ship it' } },
    { call: 'Agent', input: agent },
    { say: 'The agent runs.' },
    { say: 'a summary', hold: true },
  ])
  lab('type', 'ship it')
  lab('wait', 'The agent runs')
  lab('type', '/goal pause')
  lab('wait', 'Goal paused')
  lab('type', '/compact')
  await asked(4)
  lab('type', '/goal resume')
  lab('wait', 'Continue working toward the active goal')
}

const WORDS = 'say hi instead'
const stop = ({ lab }) => lab('type', '/stop-continuation')
/** Where the person is, what they do there, and what the model has to be asked next. */
const CASES = {
  'nobody acts at a slow end': [atSlowEnd, () => {}, 'the automatic turn'],
  '/stop-continuation at a slow end': [atSlowEnd, stop, 'nothing'],
  'a message at a slow end': [atSlowEnd, ({ lab }) => lab('type', WORDS), 'the message'],
  'No to a permission question': [atQuestion, ({ lab }) => lab('key', '4'), 'nothing'],
  '/stop-continuation in a compaction': [inCompaction, (it) => (stop(it), it.lab('release')), 'nothing'],
}

/** Answers what the model is asked next, within the time that a turn is held back and tried a second time. */
async function nextQuestion({ requests }, before) {
  for (const end = Date.now() + 8000; Date.now() < end; await sleep(100)) {
    const { last } = requests().slice(before).find((one) => !one.last.includes('Respond with TEXT ONLY')) ?? {}
    // The prompt of a turn that was called off stands above the message, in the same request.
    if (last !== undefined) return last.includes(WORDS) ? 'the message' : /plugin sent a message/.test(last) ? 'the automatic turn' : last
  }
  return 'nothing'
}

async function play(name) {
  const [prepare, act, expected] = CASES[name]
  const it = openLab()
  try {
    await prepare(it)
    const before = it.requests().length
    await act(it)
    const asked = await nextQuestion(it, before)
    console.log(`${asked === expected ? 'ok    ' : 'BROKEN'} ${name.padEnd(36)} the model is asked: ${asked}`)
    if (asked !== expected) process.exitCode = 1
  } finally {
    it.close()
  }
}

const [name] = process.argv.slice(2)
if (name !== undefined) await play(name)
else {
  // Each case has a process of its own, so that none waits for another.
  const file = fileURLToPath(import.meta.url)
  const run = (one) => new Promise((resolve) => execFile(process.execPath, [file, one], (error, out, problem) => resolve({ error, text: `${out}${problem}`.trimEnd() })))
  const results = await Promise.all(Object.keys(CASES).map(run))
  for (const { text } of results) console.log(text)
  process.exitCode = results.some(({ error }) => error) ? 1 : 0
}
