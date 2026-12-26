#!/usr/bin/env node
// Acts out in the real Claude Code how a person stops automatic turns. The test kit cannot show this: it starts no turn
// while the end of the one before still works, and gives no turn a second try. usage: node real-stops.mjs
import { execFile } from 'node:child_process'
import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { JOB_RULES, openLab } from './open-lab.mjs'

/** The arguments that load the plugin in probe/. Claude Code writes types into the folder of a plugin, so it gets a copy. */
function withProbe({ folder }) {
  const probe = join(folder, 'probe')
  cpSync(fileURLToPath(new URL('probe', import.meta.url)), probe, { recursive: true })
  return ['--', '--plugin-dir', probe]
}

/** A plan's turn is on its way behind a turn whose end takes 8 seconds, for a hook of the other plugin works that long. */
async function atSlowEnd(it) {
  const { lab, asked, startJob } = it
  lab('start', '--plan', ...JOB_RULES, ...withProbe(it))
  await startJob([{ say: 'read', hold: true }])
  await asked(3)
  lab('type', '/probe slow 8000')
  lab('release')
  await sleep(1000)
}

const ASKS_FIRST = { call: 'Bash', input: { command: 'touch refused.txt', description: 'make a file' } }
/** A plan's turn is on its way behind a turn that asks for a permission. */
async function atQuestion({ lab, startJob }) {
  lab('start', '--plan', ...JOB_RULES)
  await startJob([ASKS_FIRST])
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

const SHORT_JOB = { call: 'Bash', input: { command: 'sleep 0.1', description: 'short wait' } }
/** The conversation is full as a plan's turn begins, so Claude Code compacts it before the first request of that turn. */
const inFullConversation = (...options) => async ({ lab, answers, asked }) => {
  const settings = JSON.stringify({ env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '100000' } })
  lab('start', '--plan', ...options, ...JOB_RULES, '--', '--settings', settings)
  // Claude Code compacts nothing that is too short.
  answers([SHORT_JOB, { say: 'One step.', tokens: 195_000 }, { say: '<summary>They count lamps.</summary>', hold: true }])
  lab('type', 'go on')
  await asked(3)
}

/** The model is asked by the person's own turn, in a host without a terminal. The plan would go on after it. */
const inHost = (...steps) => async ({ lab, answers, asked }) => {
  lab('start', '--plan', '--host', ...JOB_RULES)
  answers(steps)
  lab('type', 'go on')
  await asked(1)
}

/** Claude has set a goal in a turn that still runs. */
async function inGoal({ lab, answers, asked }, ...more) {
  lab('start', ...more)
  answers([{ call: 'mcp__oh-my-claude__create_goal', input: { objective: 'ship it' } }, { say: 'It is set.', hold: true }])
  lab('type', 'ship it')
  await asked(2)
}

/** The person has paused that goal, and the end of the turn takes 8 seconds. */
async function atSlowEndOfGoal(it) {
  const { lab } = it
  await inGoal(it, ...withProbe(it))
  lab('type', '/goal pause')
  lab('wait', 'Goal paused')
  lab('type', '/probe slow 8000')
  lab('release')
  await sleep(1000)
}

/** The person has had one answer. */
async function atFirstMessage({ lab, asked }) {
  lab('start', '--allow', 'mcp__oh-my-claude__todo')
  lab('type', 'say hi')
  await asked(1)
  await sleep(500)
}

/** The model works on a plan's turn. */
async function inPlanTurn({ lab, answers, asked }, ...more) {
  lab('start', '--plan', ...more)
  answers([{ say: 'One step.' }, { say: 'Two steps.', hold: true }])
  lab('type', 'go on')
  await asked(2)
}

/** That turn is over, and the plugin needs 8 seconds to decide what follows, for the other one holds up what it reads. */
async function atSlowDecision(it) {
  await inPlanTurn(it, ...withProbe(it))
  it.lab('type', '/probe read 8000')
  it.lab('release')
  await sleep(1000)
}

const WORDS = 'say hi instead'
const stop = ({ lab }) => lab('type', '/stop-continuation')
/** Esc comes before the first word, so the message is back in the prompt box. The person writes another one. */
async function escapeAndWrite(it, before, pause = 0) {
  it.lab('key', 'Escape')
  await sleep(500)
  it.lab('key', 'C-u')
  await sleep(pause)
  it.lab('type', WORDS)
  await untilRead(it, before)
}
/** What the model is asked from then on counts. */
async function untilRead(it, before) {
  it.since = await it.until('the request of the message', () => it.requests().findIndex(({ last }, i) => i >= before && last.includes(WORDS)) + 1)
}
/** Claude Code tells of the end of the turn that Esc stops only after the second message. */
async function escape(it) {
  const before = it.requests().length
  it.answers([{ say: 'never seen', hold: true }])
  it.lab('type', 'say something long')
  await it.asked(before + 1)
  await escapeAndWrite(it, before)
}
/** The turn that Esc stops has not asked yet. Claude Code raises its first request all the same. After a `pause` it tells
 * of its end before the second message has asked, and else after that. */
const escapeAtOnce = (pause) => async (it) => {
  const before = it.requests().length
  it.lab('type', 'say something long')
  // Claude Code holds the turn back for 3 seconds. Right after Enter Esc could still come before it.
  await sleep(1000)
  await escapeAndWrite(it, before, pause)
}
/** The compaction puts the words into the request that the plan's turn begins with. */
async function writeInCompaction({ lab }) {
  lab('type', WORDS)
  await sleep(500)
  lab('release')
}
async function resumeAfterEscape({ lab }) {
  lab('type', 'say something long')
  await sleep(1000)
  lab('key', 'Escape')
  await sleep(500)
  lab('key', 'C-u')
  lab('type', '/goal resume')
}
/** The model reads the words in the turn that runs, right after the tool. */
async function writeOverTurn(it) {
  it.lab('type', WORDS)
  await sleep(500)
  it.lab('release')
  await untilRead(it, 0)
}
/** Cancel in T3 Code refuses the call that asks for a permission, and also stops the turn. */
async function cancel({ lab, until }) {
  // The edge of the screen cuts a line of JSON in two.
  const asks = () => /"request_id":"([^"]+)","request":{"subtype":"can_use_tool"/.exec(lab('screen').replaceAll('\n', ''))
  const [, id] = await until('the question', asks)
  const response = { behavior: 'deny', message: 'User cancelled tool execution.', interrupt: true }
  lab('key', '-l', JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: id, response } }))
  lab('key', 'Enter')
}
/** With the message Claude Code also takes back what the plugin has kept since. */
const escapeAfter = (command) => async (it) => {
  const before = it.requests().length
  it.answers([{ say: 'never seen', hold: true }])
  it.lab('type', 'say something long')
  it.lab('release')
  await it.asked(before + 1)
  it.lab('type', command)
  await sleep(500)
  await escapeAndWrite(it, before)
}
/** Back to the first message, where the plugin had kept nothing yet, and then the model has open work again. */
async function rewindAndWrite(it) {
  const { lab, answers, asked } = it
  stop(it)
  lab('wait', 'Automatic continuation is off')
  lab('type', '/rewind')
  lab('wait', 'Restore the code')
  lab('key', 'Up')
  lab('key', 'Enter')
  await sleep(1000)
  lab('key', 'Enter')
  await sleep(1000)
  lab('key', 'C-u')
  answers([{ call: 'mcp__oh-my-claude__todo', input: { op: 'init', items: ['Light it', 'Move it'] } }, { say: 'It is made.' }])
  // An automatic turn repeats what the person wrote, and with WORDS it would pass for their message.
  lab('type', 'make a list')
  await asked(3)
  it.since = 3
}
/** Where the person is, what they do there, and what the model has to be asked next, within 8 seconds or this time. */
const CASES = {
  'nobody acts at a slow end': [atSlowEnd, () => {}, 'the automatic turn'],
  '/stop-continuation at a slow end': [atSlowEnd, stop, 'nothing'],
  'a message at a slow end': [atSlowEnd, ({ lab }) => lab('type', WORDS), 'the message'],
  'a message, Esc and a message at a slow end': [atSlowEnd, escape, 'the automatic turn'],
  'a message, Esc at once and a message': [atSlowEnd, escapeAtOnce(0), 'the automatic turn'],
  'a message, Esc at once, later a message': [atSlowDecision, escapeAtOnce(2500), 'the automatic turn'],
  'a message, Esc at once and /goal resume': [atSlowEndOfGoal, resumeAfterEscape, 'the automatic turn'],
  '/stop-continuation, Esc and a message': [inPlanTurn, escapeAfter('/stop-continuation'), 'nothing'],
  '/stop-continuation and back to the start': [atFirstMessage, rewindAndWrite, 'nothing'],
  // A goal that is back would go on ten seconds after the message.
  '/goal clear, Esc and a message': [inGoal, escapeAfter('/goal clear'), 'nothing', 12_000],
  'a message in the compaction of a turn': [inFullConversation(), writeInCompaction, 'the message'],
  'the same in a host such as T3 Code': [inFullConversation('--host'), writeInCompaction, 'the message'],
  'a message over a turn in such a host': [
    inHost({ ...SHORT_JOB, hold: true }, { say: 'One step.' }),
    writeOverTurn,
    'the automatic turn',
  ],
  'Cancel in a permission question there': [inHost(ASKS_FIRST), cancel, 'nothing'],
  'No to a permission question': [atQuestion, ({ lab }) => lab('key', '4'), 'nothing'],
  '/stop-continuation in a compaction': [inCompaction, (it) => (stop(it), it.lab('release')), 'nothing'],
}

/** Answers what the model is asked next. In 8 seconds a turn that is held back starts, and is tried a second time. */
async function nextQuestion({ requests }, before, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const { last } = requests().slice(before).find((one) => !one.last.includes('Respond with TEXT ONLY')) ?? {}
    // The prompt of a turn that was called off stands above the message, in the same request.
    if (last !== undefined) return last.includes(WORDS) ? 'the message' : /plugin sent a message/.test(last) ? 'the automatic turn' : last
  }
  return 'nothing'
}

async function play(name) {
  const [prepare, act, expected, ms] = CASES[name]
  const it = openLab()
  try {
    await prepare(it)
    it.since = it.requests().length
    await act(it)
    const asked = await nextQuestion(it, it.since, ms)
    console.log(`${asked === expected ? 'ok    ' : 'BROKEN'} ${name.padEnd(42)} the model is asked: ${asked}`)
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
