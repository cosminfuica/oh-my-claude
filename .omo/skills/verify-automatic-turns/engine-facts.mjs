#!/usr/bin/env node
// Checks on the installed Claude Code what AutomaticTurns.tla takes for granted about it. Drives the real program with
// the lab of the skill verify-oh-my-claude and the plugin in probe/. usage: node engine-facts.mjs
import { execFileSync } from 'node:child_process'
import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { JOB_RULES, openLab } from './open-lab.mjs'

const { folder, lab, read, requests, answers, asked, startJob, close, ...it } = openLab()
// Claude Code writes types into the folder of a plugin that it loads, so it gets a copy.
const PROBE = join(folder, 'probe')
cpSync(fileURLToPath(new URL('probe', import.meta.url)), PROBE, { recursive: true })
const probe = (args) => lab('type', `/probe ${args}`)

let start = 0
const noted = () => read('project/probe.log').slice(start)
/** The first note since the scenario began of that event, with that text if one is given. */
const seen = (event, text) => noted().find((line) => line.event === event && (text === undefined || line.text.includes(text)))
const until = (what, find) =>
  it.until(what, find).catch(({ message }) => {
    throw new Error(`${message}\nThe probe noted:\n${noted().map((line) => JSON.stringify(line)).join('\n')}`)
  })

const facts = []
const fact = (action, text, isTrue) => facts.push({ action, text, isTrue })
const isFramed = (message, text) => message.text.startsWith(`The probe plugin sent a message:\n${text}\n`)
/** Runs one scenario from an idle session. */
async function scenario(play) {
  start = read('project/probe.log').length
  await play(requests().length)
  await sleep(500)
}

try {
  const settings = JSON.stringify({ env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '100000' } })
  lab('start', ...JOB_RULES, '--allow', 'Agent', '--', '--plugin-dir', PROBE, '--settings', settings)
  await until('the probe', () => seen('ready'))

  await scenario(async () => {
    probe('timer 100 T1')
    const asks = await until('the first request of T1', () => seen('asks', 'T1'))
    fact('TimerPromptIsIn', "the plugin's own hook does not hear a prompt that its timer sent", !seen('heard', 'T1'))
    fact('callOff()', "at the first request the last message names the plugin, then its timer's prompt", isFramed(asks, 'T1'))
    const turn = seen('turn', 'T1')
    fact('callOff()', 'turn.start has said the same before that', isFramed(turn, 'T1') && turn.at <= asks.at)
  })

  await scenario(async (before) => {
    probe('end E1')
    await startJob([{ say: 'read', hold: true }])
    await asked(before + 3)
    probe('slow 4500')
    const released = Date.now()
    lab('release')
    await until('the check of E1', () => seen('heard', 'E1'))
    probe('look')
    lab('type', 'words in between')
    const asks = await until('the first request of E1', () => seen('asks', 'E1'))
    const words = await until('the first request of the typed words', () => seen('asks', 'words in between'))
    const done = seen('end is done').at
    fact('callOff()', "at the first request the last message names the plugin, then its hook's prompt", isFramed(asks, 'E1'))
    fact('callOff()', 'in a turn of the person the last message is what they typed', words.text.startsWith('words in between'))
    fact('callOff()', 'a prompt that has left the queue starts the next turn, before words typed since', asks.at < words.at)
    const first = requests().find(({ last }) => last.includes('E1'))
    fact('takeTyped()', 'the first request of a turn leaves out what was typed before it', !first.last.includes('words in between'))
    fact('callOff()', 'turn.start is held back until the hook on the end of the turn before is done', seen('turn', 'E1').at >= done)
    fact('HookHearsOwnPrompt', 'the hook hears a prompt that waits only once the turn in front is over', seen('heard', 'E1').at >= released)
    fact('PersonStops', 'a command runs after that and before the first request', seen('command', 'look').at < asks.at)
    fact('AutomaticTurnStarts', 'a turn does not wait for a hook on the end of the turn before that takes long', asks.at < done)
  })

  await scenario(async () => {
    answers([{ call: 'Bash', input: { command: 'touch refused.txt', description: 'make a file' } }])
    probe('timer 3000 T2')
    lab('type', 'make a file')
    lab('wait', 'Do you want to proceed')
    await until('T2 in the queue', () => seen('sent', 'T2'))
    lab('key', '4')
    const outcome = await until('what becomes of T2', () => seen('turn', 'T2') ?? seen('dropped', 'T2'))
    fact('PersonSaysNo', 'a No leaves a waiting prompt in the queue', outcome.event === 'turn')
    fact('noteRefusal()', 'the signal of the call tells of a No before its turn is over, and session.stop does not', seen('cut')?.at <= seen('end')?.at && !seen('stop'))
  })

  await scenario(async (before) => {
    answers([{ say: 'one', hold: true }])
    lab('type', 'first words')
    await asked(before + 1)
    probe('timer 100 T3')
    await until('T3 in the queue', () => seen('sent', 'T3'))
    lab('type', 'second words')
    const heard = await until('the hook on the typed words', () => seen('heard', 'second words'))
    lab('release')
    const automatic = await until('the turn of T3', () => seen('turn', 'T3'))
    fact('PersonWrites', 'the hook hears typed words while a turn runs', heard.at < seen('end').at)
    fact('TheirPromptLeaves', 'typed words go before a prompt that waited already', seen('turn', 'second words')?.at < automatic.at)
  })

  await scenario(async (before) => {
    answers([{ say: 'one', hold: true }])
    lab('type', 'more words')
    await asked(before + 1)
    probe('timer 100 T7')
    await until('T7 in the queue', () => seen('sent', 'T7'))
    probe('slow 1500')
    lab('release')
    const asks = await until('the first request of T7', () => seen('asks', 'T7'))
    const isIn = await until('the answer to T7', () => seen('entered', 'T7'))
    fact('TimerPromptIsIn', "a timer's prompt leaves the queue before that hook is done", isIn.at < seen('end is done').at)
    fact('AutomaticTurnStarts', 'a turn waits for a hook that takes a second and a half', asks.at >= seen('end is done').at)
  })

  await scenario(async (before) => {
    answers([{ say: 'agent works', hold: true }], 'agent')
    answers([
      { call: 'Agent', input: { description: 'long job', prompt: 'work', subagent_type: 'general-purpose', run_in_background: true } },
      { say: 'started' },
      { say: 'a summary', hold: true },
    ])
    lab('type', 'start an agent')
    await asked(before + 2)
    await until('the end of the turn', () => seen('end'))
    probe('look')
    const alone = await until('the status beside an agent', () => seen('command', 'look'))
    lab('type', '/compact')
    await asked(before + 3)
    const mark = read('project/probe.log').length
    probe('timer 100 T4')
    await until('T4 in the queue', () => seen('sent', 'T4'))
    probe('look')
    const beside = await until('the status in a compaction', () => read('project/probe.log').slice(mark).find(({ event, text }) => event === 'command' && text.startsWith('look')))
    const waits = !seen('turn', 'T4')
    lab('release')
    await until('the turn of T4', () => seen('turn', 'T4'))
    fact('CompactingStarts', 'the hook does not hear /compact, and a prompt waits until it is over', waits && !seen('heard', '/compact'))
    fact('TimerAsks', 'a compaction beside an agent has the status of an agent alone', alone.text === beside.text)
  })

  for (const isRefused of [false, true])
    await scenario(async (before) => {
      const [first, second] = isRefused ? ['refused E3', 'L2'] : ['E2', 'L1']
      answers([{ say: 'one', hold: true }, { say: 'two', hold: true }])
      lab('type', 'turn one')
      await asked(before + 1)
      probe(`end ${first}`)
      lab('type', 'turn two')
      await until('the hook on the typed words', () => seen('heard', 'turn two'))
      lab('release')
      await asked(before + 2)
      // Turn two runs, and the prompt from the end of turn one waits behind it.
      probe(`late 100 ${second}`)
      await until(`${second} in the queue`, () => seen('sent', second))
      lab('release')
      await until(`the answer to ${second}`, () => seen('entered', second))
      await sleep(500)
      const asks = seen('asks', second)
      if (isRefused) return fact('ownTurn()', 'when a hook refuses one of the prompts that wait behind a turn, the others start none', !asks)
      fact('ownTurn()', 'the prompts that wait behind a turn become one turn, named by the last', asks && !seen('asks', first))
      fact('takeTyped()', 'a prompt is in before the request that takes it in', seen('entered', second).at <= asks?.at)
    })

  await scenario(async (before) => {
    probe('abort')
    lab('type', 'never asked')
    const end = await until('the end of that turn', () => seen('end'))
    fact('callOff()', 'a turn that its first step aborts asks the model nothing', end.text === 'aborted' && requests().length === before)
  })

  await scenario(async (before) => {
    answers([{ say: 'never seen', hold: true }, { call: 'Bash', input: { command: 'sleep 1', description: 'short wait' }, hold: true }])
    lab('type', 'work')
    await asked(before + 1)
    probe('timer 100 T5')
    probe('timer 5000 T6')
    await until('T5 in the queue', () => seen('sent', 'T5'))
    lab('type', 'typed before Esc')
    await until('the hook on those words', () => seen('heard', 'typed before Esc'))
    lab('key', 'Escape')
    await asked(before + 2)
    lab('type', 'typed after Esc')
    await until('the hook on those words', () => seen('heard', 'typed after Esc'))
    const released = Date.now()
    lab('release')
    await until('T5 and T6', () => ['T5', 'T6'].every((text) => seen('dropped', text) ?? seen('turn', text)))
    const isHeld = !seen('turn', 'T5') && !seen('turn', 'T6')
    const reads = requests()[before + 2]
    const isRead = reads?.last.includes('typed after Esc')
    const row = seen('row', 'typed after Esc')
    fact('noteDelivery()', 'words typed over a turn come in by a row, just before the request that has them', isRead && row?.at >= released && row.at <= reads.at)
    fact('PersonPressesEsc', 'Esc empties the queue, and Claude Code refuses automatic prompts after it', isHeld)
    fact('noteStop()', 'that is so although words that were typed before Esc have a turn', isHeld && seen('turn', 'typed before Esc'))
    fact('startTurn()', 'and although that turn reads words that were typed after Esc', isHeld && isRead)
  })

  await scenario(async () => {
    probe('slow 2500')
    lab('type', 'turn three')
    await until('the end of turn three', () => seen('end'))
    lab('type', 'turn four')
    await until('the hook on turn four', () => seen('heard', 'turn four'))
    lab('key', 'Escape')
    const { at } = await until('the hook on Esc', () => seen('stop'))
    const [, end] = await until('the end of turn four', () => (noted().filter(({ event }) => event === 'end').length > 1 ? noted().filter(({ event }) => event === 'end') : undefined))
    const done = seen('end is done').at
    fact('noteStop()', 'the hook hears Esc at once, also while one on the end of the turn before works', at < done)
    fact('noteTurnEnd()', 'it hears of the end of the stopped turn only after that', end.at >= done)
    fact('turn.step', 'the first request of a turn that Esc stopped before it is told as over', seen('is over') && !seen('asks', 'turn four'))
    // The message is back in the prompt box.
    lab('key', 'C-u')
  })

  await scenario(async (before) => {
    probe('keep old')
    answers([{ say: 'never seen', hold: true }])
    lab('type', 'turn five')
    await asked(before + 1)
    probe('keep new')
    await until('the second value', () => noted().filter(({ event, text }) => event === 'command' && text.startsWith('keep')).length > 1)
    lab('key', 'Escape')
    const { text } = await until('what Claude Code puts back', () => seen('puts back'))
    fact('state.set', 'with a message that it takes back Claude Code puts back what the plugin kept, and says what stood there', text === 'old over new')
    lab('key', 'C-u')
  })

  await scenario(async (before) => {
    answers([{ say: 'one', tokens: 195_000 }, { say: '<summary>They count lamps.</summary>', hold: true }])
    probe('end E4')
    lab('type', 'turn six')
    await asked(before + 2)
    lab('type', 'typed in the compaction')
    await until('the hook on those words', () => seen('heard', 'typed in the compaction'))
    const isBegun = seen('turn', 'E4') !== undefined && !seen('asks', 'E4')
    lab('release')
    await asked(before + 3)
    const row = seen('row', 'typed in the compaction')
    const reads = requests()[before + 2]
    const isIn = reads.last.includes('E4') && reads.last.includes('typed in the compaction')
    fact('CompactionTakesIn', 'words typed in a compaction before the first request of a turn are in that request', isBegun && isIn)
    fact('noteDelivery()', 'their row comes before the plugin hears of that request', row?.at <= noted().find(({ event, at }) => event === 'asks' && at >= row?.at)?.at)
  })

  console.log(execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim())
  for (const { action, text, isTrue } of facts) console.log(`${isTrue ? 'ok     ' : 'CHANGED'} ${action.padEnd(19)} ${text}`)
  process.exitCode = facts.every(({ isTrue }) => isTrue) ? 0 : 1
} finally {
  close()
}
