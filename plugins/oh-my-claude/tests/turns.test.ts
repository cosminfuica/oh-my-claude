import type { On } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'
import {
  asksModel,
  band,
  box,
  command,
  deliver,
  end,
  OWN,
  pressEsc,
  queue,
  readsWords,
  refusing,
  request,
  ROOT,
  say,
  SESSION,
  stopper,
  world,
  write as refuse,
} from './world'

// A turn that the plugin decided on before the person last wrote, said no or stopped it asks the model nothing. After a no
// or a stop nothing starts by itself until they say how to go on. A title that starts with a property of
// .omo/skills/verify-automatic-turns replays that one on the real hooks. `queue` keeps an automatic prompt waiting for a
// second of the pretended clock, as a turn or a compaction in front of it does.

const LOOK = 270_000
const PLAN = '.oh-my-claude/plans/p.md'
const BOULDER = '.oh-my-claude/boulder.json'

/** The person acts as the plugin makes its call number `actAt` to Claude Code. */
function session(on: On) {
  const steps = { actAt: 0, calls: 0, act: async () => {}, ended: [] as string[], isRefused: false }
  on('*', async (_$, e, next) => {
    if (next.origin.plugin === 'oh-my-claude' && steps.actAt > 0 && ++steps.calls === steps.actAt) {
      steps.actAt = 0
      await steps.act()
    }
    return next(e as never)
  })
  mock.session(on)
  on('ui.toast', () => ({ value: undefined }))
  on('ui.notify', () => ({ value: { isSent: true, channel: 'terminal_bell' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('prompt.change', (_$, { text }) => ({ text }))
  on('turn.start', (_$, { turnId }) => ({ turnId }))
  on('turn.abort', (_$, { turnId }) => {
    steps.ended.push(turnId)
    return { value: undefined }
  })
  refusing(on)
  return Object.assign(world(on, { [PLAN]: '## TODOs\n- [ ] 1. One\n- [ ] 2. Two\n' }), { steps })
}
type World = ReturnType<typeof session>
type Act = ($: Engine, w: World) => Promise<unknown>

/** For the tests that do a lot: the kit ends a test after 5 seconds, also on a busy machine. */
const LONG = { plugins: [queue, stopper], timeoutMs: 60_000 }

let moves = 0
/** The plan has moved, so the end of a turn goes on with it. */
function movePlan(w: World): void {
  const updated_at = new Date(w.clock.now() + ++moves).toISOString()
  const work = { active_plan: PLAN, plan_name: 'p', status: 'active', updated_at, session_ids: [`claude:${SESSION}`] }
  w.disk.set(`${ROOT}/${BOULDER}`, { text: JSON.stringify({ active_work_id: 'p', works: { p: work } }), at: 0 })
}

/** The person switches automatic turns on, and their turn asks the model. */
const switchOn: Act = async ($, w) => {
  await say($, w, '/ulw-execute', { command: { name: 'oh-my-claude:ulw-execute', args: '' } })
  w.messages = [{ role: 'user', text: '/ulw-execute', toolUses: [] }]
  await request($)
}

/** An active plan: the end of a turn goes on with it. */
const TURN_END = {
  prepare: async ($: Engine, w: World) => {
    movePlan(w)
    await switchOn($, w)
  },
  decide: ($: Engine, w: World): Promise<unknown> => end($, w),
}

/** An active goal: the end of a turn of the person goes on with it after ten seconds. */
const withGoal: Act = async ($, w) => {
  await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
  await switchOn($, w)
}

/** An active goal beside an agent at work: the end of a turn sets a timer, and that looks after the agent. */
const TIMER = {
  prepare: async ($: Engine, w: World) => {
    w.agents = [{ id: 'a', type: 'x', status: 'running' }]
    w.status = 'busy'
    await $.tool.call({ tool: 'mcp__oh-my-claude__update_goal', status: 'complete' })
    await switchOn($, w)
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
    await end($, w)
  },
  decide: (_$: Engine, w: World): Promise<unknown> => w.clock.advance(LOOK),
}

const nobody: Act = async () => {}
const stop: Act = ($) => command($, 'stop-continuation')
const write: Act = ($, w) => say($, w, 'wait')
const PRINTED = '<bash-stdout>x</bash-stdout><bash-stderr></bash-stderr>'
/** Esc, and then a command of their own that says how to go on, so that nothing but the Esc itself keeps a turn away. */
const esc: Act = async ($, w) => {
  await pressEsc($)
  await asksModel($, w, PRINTED, 'bash')
}
const sayNo: Act = async ($, w) => {
  w.steps.isRefused = true
  await refuse($, w)
}
const over = ($: Engine, turnId: string, reason: 'answer' | 'aborted' = 'answer') =>
  $.turn.complete({ turnId, reason, answer: '', durationMs: 1, isAborted: reason === 'aborted' })

/** Acts once the prompt has left the queue. Claude Code then waits up to 3 seconds for the hooks on the last turn's end. */
const late = (act: Act): Act => async ($, w) => {
  await w.clock.advance(1000)
  await act($, w)
}

/** The turn of an automatic prompt starts, as in Claude Code. Answers how often it asked the model. */
async function start($: Engine, w: World, text: string, turnId: string): Promise<number> {
  const before = w.requests
  const frame = 'This is how Claude Code surfaces a prompt a plugin submits between turns.'
  const framed = `The oh-my-claude plugin sent a message:\n${text}\n\n${frame}`
  w.messages = [{ role: 'user', text: framed, toolUses: [] }]
  await $.turn.start({ text: framed, turnId })
  // After an empty answer Claude Code tries once more, but not in a turn that the plugin has ended.
  for (let index = 0; index < 2 && w.requests === before && !w.steps.ended.includes(turnId); index++)
    for await (const _ of $.turn.step({ turnId, index, model: 'm', messageCount: 1 }));
  return w.requests - before
}

/** Runs the turns of the automatic prompts since number `from`. What follows from one that asked nothing counts too. */
async function modelAsked($: Engine, w: World, from: number): Promise<number> {
  const before = w.requests
  await w.clock.advance(1000)
  // A No ends the turn. Claude Code asks about the next prompt first at times, and tells of that end after it.
  if (w.steps.isRefused) await over($, 'refused')
  w.steps.isRefused = false
  for (let at = from; at < w.prompts.length; at++) {
    const { origin, text } = w.prompts[at]!
    const turnId = `automatic ${at}`
    if (origin.kind !== 'plugin' || (await start($, w, text, turnId)) > 0) continue
    await over($, turnId, w.steps.ended.includes(turnId) ? 'aborted' : 'answer')
    await w.clock.advance(1000)
  }
  return w.requests - before
}

/** While nobody acts the turn asks the model, or the test shows nothing. After the act it must not. */
async function expectYields($: Engine, w: World, source: typeof TURN_END, idle: Act, act: Act): Promise<void> {
  for (const [meanwhile, asked] of [[idle, 1], [act, 0]] as const) {
    await source.prepare($, w)
    const from = w.prompts.length
    await source.decide($, w)
    await meanwhile($, w)
    expect(await modelAsked($, w, from)).toBe(asked)
  }
}

/** Each round the person acts at the next call that the decision makes. Once the calls are used up nobody acts. */
async function atEveryCall(
  $: Engine,
  w: World,
  { prepare, decide }: typeof TURN_END,
  act: Act,
  countAsked: (from: number) => Promise<number>,
  whenActed = 0,
): Promise<void> {
  for (let at = 1, hasActed = true; hasActed; at++) {
    await prepare($, w)
    hasActed = false
    const from = w.prompts.length
    Object.assign(w.steps, { actAt: at, calls: 0, act: async () => ((hasActed = true), act($, w)) })
    await decide($, w)
    w.steps.actAt = 0
    expect(await countAsked(from), `the person acts at call ${at}`).toBe(hasActed ? whenActed : 1)
    if (!hasActed) expect(at).toBeGreaterThan(10)
  }
}

for (const [name, act] of Object.entries({ stop, write, 'press Esc': esc, 'say no': sayNo })) {
  const property = (one: string) => (act === sayNo ? 'NoIsHeeded' : one)

  for (const [source, from] of [['the end of a turn', TURN_END], ['the timer', TIMER]] as const)
    test(`${property('DecisionYields')}: ${name} at every call that ${source} makes`, LONG, async ($, on) => {
      const w = session(on)
      await atEveryCall($, w, from, act, (since) => modelAsked($, w, since))
    })

  test(`${property('WaitingTurnYields')}: ${name} while the turn waits`, { plugins: [queue, stopper] }, async ($, on) =>
    expectYields($, session(on), TURN_END, nobody, act),
  )

  test(`${property('WaitingTimerTurnYields')}: ${name} while the timer's turn waits`, { plugins: [queue, stopper] }, async ($, on) =>
    expectYields($, session(on), TIMER, nobody, act),
  )

  // No turn runs then, so nobody can say no. That turn is the next to start, so no turn of theirs comes before it.
  if (act === sayNo) continue
  const now: Act = act === esc ? ($) => pressEsc($) : act
  for (const [source, from] of [['the turn', TURN_END], ["the timer's turn", TIMER]] as const)
    test(`StartingTurnYields: ${name} after ${source} has left the queue`, { plugins: [queue, stopper] }, async ($, on) =>
      expectYields($, session(on), from, late(nobody), late(now)),
    )
}

test('StartingTurnYields: stop after the second of two turns has left the queue', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await end($, w)
  // The turn in front is over. The first prompt leaves the queue while the end of that turn decides on a second one.
  await w.clock.advance(1000)
  const { text } = w.prompts.at(-1)!
  movePlan(w)
  await end($, w)
  expect(await start($, w, text, 'first')).toBe(1)
  await late(stop)($, w)
  expect(w.prompts.filter(({ origin }) => origin.kind === 'plugin').map((prompt) => prompt.text)).toEqual([text, text])
  expect(await start($, w, text, 'second')).toBe(0)
})

/** The person stops the plan or says no in its turn, and then an agent's result has a turn. */
async function stopped($: Engine, w: World, act: Act, isToldLate = false): Promise<void> {
  await TURN_END.prepare($, w)
  await act($, w)
  if (!isToldLate) await over($, 't')
  expect(await asksModel($, w, 'An agent has finished.', 'result')).toBe(true)
  if (isToldLate) await over($, 't')
  w.steps.isRefused = false
}
/** That turn ends too. Answers how often the plan then asks the model. */
async function goesOn($: Engine, w: World): Promise<number> {
  movePlan(w)
  const from = w.prompts.length
  await over($, 'result')
  return modelAsked($, w, from)
}

test('a turn that is told to be over only after the next one has asked holds up no plan that nobody stopped', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await stopped($, w, nobody, true)
  expect(await goesOn($, w)).toBe(1)
})

for (const [name, act] of Object.entries({ stop, 'say no': sayNo }))
  for (const isToldLate of [false, true])
    test(`WaitIsKept: ${name}, and nothing starts until the person switches it on again${isToldLate ? ', when Claude Code tells late of the end' : ''}`, { plugins: [queue, stopper] }, async ($, on) => {
      const w = session(on)
      await stopped($, w, act, isToldLate)
      expect(await goesOn($, w)).toBe(0)
      // Neither does a text that a timer has sent, also when a compaction puts notes behind it.
      expect(await asksModel($, w, OWN, 'late')).toBe(false)
      await $.turn.start({ text: OWN, turnId: 'compacted' })
      expect(await asksModel($, w, 'The todo list as it stands', 'compacted')).toBe(false)
      expect(await asksModel($, w, 'Another agent has finished.', 'next')).toBe(true)
      await switchOn($, w)
      await over($, 't')
      expect(await goesOn($, w)).toBe(1)
    })

test('WaitIsKept: say no, type over a later turn and take it back', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await stopped($, w, sayNo)
  await say($, w, 'use b.ts', { turnId: 'result' })
  await say($, w, 'and c.ts', { turnId: 'result' })
  // A report of the plugin comes into that turn, and what they wrote to an agent into the agent's.
  await deliver($, 'A command still runs.', { origin: { kind: 'plugin', name: 'oh-my-claude' } })
  await deliver($, 'look at d.ts', { agentId: 'a' })
  // Nobody is named as the sender of a notice of Claude Code either.
  const notice = '<system-reminder>\n[MESSAGE FROM NON-USER SOURCE - NOT USER INPUT]\nidle\n</system-reminder>'
  await deliver($, notice, { origin: { kind: 'unclassified' } })
  await box($, { kind: 'engine' }, 'use b.ts\nand c.ts')
  expect(await goesOn($, w)).toBe(0)
  // Not taken back, the same words are how to go on.
  expect(await asksModel($, w, 'Another agent has finished.', 'next')).toBe(true)
  await say($, w, 'use b.ts', { turnId: 'next' })
  // They look for an old prompt that says the same.
  await box($, { kind: 'history' }, 'use b.ts')
  await over($, 'next')
  expect(await asksModel($, w, 'use b.ts', 'result')).toBe(true)
  await box($, { kind: 'engine' }, 'use b.ts')
  expect(await goesOn($, w)).toBe(1)
})

test('WaitIsKept: say no, type over a later turn before it asks, and take it back', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await sayNo($, w)
  await over($, 't')
  w.steps.isRefused = false
  await $.turn.start({ turnId: 'result', text: 'An agent has finished.' })
  await say($, w, 'use b.ts', { turnId: 'result' })
  expect(await asksModel($, w, 'An agent has finished.', 'result')).toBe(true)
  await box($, { kind: 'engine' }, 'use b.ts')
  expect(await goesOn($, w)).toBe(0)
})

test('words that begin a turn say how to go on, whatever the person takes back after them', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await sayNo($, w)
  await typeOver($, w)
  await over($, 't')
  w.steps.isRefused = false
  await $.turn.start({ turnId: 'result', text: 'use b.ts' })
  await say($, w, 'and c.ts', { turnId: 'result' })
  await box($, { kind: 'engine' }, 'and c.ts')
  expect(await asksModel($, w, 'use b.ts', 'result')).toBe(true)
  expect(await goesOn($, w)).toBe(1)
})

test('WaitIsKept: type over a turn, and say no once that has read it', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await typeOver($, w)
  expect(await readsWords($, w, 'use b.ts', 't')).toBe(true)
  await sayNo($, w)
  await over($, 't')
  w.steps.isRefused = false
  expect(await asksModel($, w, 'An agent has finished.', 'result')).toBe(true)
  expect(await goesOn($, w)).toBe(0)
})

test('StartingTurnYields: stop once the turn before has read what the person typed over it', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await typeOver($, w)
  expect(await readsWords($, w, 'use b.ts', 't')).toBe(true)
  const from = w.prompts.length
  await end($, w)
  await late(stop)($, w)
  expect(await modelAsked($, w, from)).toBe(0)
})

test('a goal rests after a no, and again when the person takes back the words that woke it', { plugins: [stopper] }, async ($, on) => {
  const w = session(on)
  const status = async () =>
    JSON.parse(String((await $.tool.call({ tool: 'mcp__oh-my-claude__get_goal' })).result)).goal.status
  await withGoal($, w)
  await sayNo($, w)
  // Claude Code tells late of the end of that turn.
  await asksModel($, w, 'An agent has finished.', 'result')
  await over($, 't')
  expect(await status()).toBe('paused')
  await say($, w, 'use b.ts', { turnId: 'result' })
  expect(await status()).toBe('active')
  await box($, { kind: 'engine' }, 'use b.ts')
  await over($, 'result')
  expect(await status()).toBe('paused')
})

/** Claude Code puts the words back without the spaces around them. */
const typeOver: Act = ($, w) => say($, w, ' use b.ts ', { turnId: 't' })
for (const [name, acts] of [
  ['type over a turn, say no', [typeOver, sayNo]],
  ['say no, type at once', [sayNo, typeOver]],
] as [string, Act[]][])
  test(`WaitIsKept: ${name}, and take the words back once that turn is over`, { plugins: [queue, stopper] }, async ($, on) => {
    const w = session(on)
    await TURN_END.prepare($, w)
    for (const act of acts) await act($, w)
    await over($, 't')
    w.steps.isRefused = false
    await box($, { kind: 'engine' }, 'use b.ts')
    expect(await asksModel($, w, 'An agent has finished.', 'result')).toBe(true)
    expect(await goesOn($, w)).toBe(0)
  })

/** The person types, presses Esc in that turn and types again, while a hook on the end of the last turn still works. */
const toldLate: [string, ($: Engine, w: World) => Promise<unknown>][] = [
  ['before their turn asks', async ($, w) => (await endOfFirst($), asksModel($, w, 'use b.ts', 'second'))],
  ['once it has asked', async ($, w) => (await asksModel($, w, 'use b.ts', 'second'), endOfFirst($))],
]
const endOfFirst = async ($: Engine) => {
  await $.turn.start({ turnId: 'first', text: 'count' })
  await over($, 'first', 'aborted')
  await $.turn.start({ turnId: 'second', text: 'use b.ts' })
}
for (const [when, tell] of toldLate)
  for (const hasAsked of [true, false])
    for (const [what, prepare] of Object.entries({ plan: TURN_END.prepare, goal: withGoal }))
      test(`what the person writes after Esc sets the ${what} going, also when the end of the stopped turn is told ${when}${hasAsked ? '' : ' and it had asked nothing'}`, async ($, on) => {
        const w = session(on)
        await prepare($, w)
        await say($, w, 'count')
        if (hasAsked) await asksModel($, w, 'count', 'first')
        await pressEsc($)
        await say($, w, 'use b.ts')
        await tell($, w)
        const from = w.prompts.length
        await over($, 'second')
        await w.clock.advance(10_000)
        expect(w.prompts.slice(from)).toHaveLength(1)
      })

for (const isToldLate of [false, true])
  for (const [what, prepare] of Object.entries({ plan: TURN_END.prepare, goal: withGoal }))
    test(`words that are sent now, in place of the turn that runs, set the ${what} going${isToldLate ? ', also when that turn is told late to be over' : ''}`, async ($, on) => {
      const w = session(on)
      await prepare($, w)
      await say($, w, 'use b.ts', { turnId: 't' })
      if (!isToldLate) await over($, 't', 'aborted')
      await asksModel($, w, 'use b.ts', 'second')
      if (isToldLate) await over($, 't', 'aborted')
      const from = w.prompts.length
      await over($, 'second')
      await w.clock.advance(10_000)
      expect(w.prompts.slice(from)).toHaveLength(1)
    })

const WORK = {
  plan: { prepare: TURN_END.prepare, shown: 'Continue the work plan `p`: 2 of 2 checkboxes open, next: 1. One' },
  goal: { prepare: withGoal, shown: 'Continue working toward the active goal.' },
}
const goalStatus = async ($: Engine) =>
  JSON.parse(String((await $.tool.call({ tool: 'mcp__oh-my-claude__get_goal' })).result)).goal?.status
/** That turn ends, and nobody acts for as long as the goal waits. Answers the prompts that the plugin sent. */
const sentAfter = async ($: Engine, w: World, turnId: string, answer = ''): Promise<string[]> => {
  const from = w.prompts.length
  await $.turn.complete({ turnId, reason: 'answer', answer, durationMs: 1, isAborted: false })
  await w.clock.advance(10_000)
  return w.prompts.slice(from).map(({ text }) => text)
}
/** The person writes, and the turn of their message ends. */
const goOn = async ($: Engine, w: World): Promise<string[]> => {
  await say($, w, 'go on')
  await asksModel($, w, 'go on', 'theirs')
  return sentAfter($, w, 'theirs')
}

const NOT_STARTED = 'Claude Code did not start the next turn'
for (const [what, { prepare, shown }] of Object.entries(WORK))
  test(`a turn that Claude Code refuses leaves the ${what} waiting for a message, and the person reads that`, async ($, on) => {
    const w = session(on)
    await prepare($, w)
    // After Esc Claude Code refuses it until something that the person sends begins a turn. Words over one do not.
    await pressEsc($)
    await over($, 't', 'aborted')
    await asksModel($, w, 'An agent has finished.', 'result')
    await say($, w, 'use b.ts', { turnId: 'result' })
    await readsWords($, w, 'use b.ts', 'result')
    Object.assign(w, { refused: shown, reason: 'operation blocked by hook:\n[ticket.sh]: no ticket is named\n' })
    expect(await sentAfter($, w, 'result')).toEqual([])
    const told = w.logs.filter((text) => text.startsWith(NOT_STARTED))
    expect(told).toEqual([`${NOT_STARTED}: operation blocked by hook. The work goes on with your next message.`])
    if (what === 'goal') expect(await goalStatus($)).toBe('paused')
    // The plan moves on meanwhile, so only the refusal keeps it waiting.
    else movePlan(w)
    w.refused = undefined
    await asksModel($, w, 'Another agent has finished.', 'next')
    expect(await sentAfter($, w, 'next')).toEqual([])
    expect(await goOn($, w)).toEqual([shown])
  })

for (const [what, { prepare, shown }] of Object.entries(WORK))
  test(`a turn that was refused comes again after a command of the person: ${what}`, async ($, on) => {
    const w = session(on)
    await prepare($, w)
    w.refused = shown
    expect(await sentAfter($, w, 't')).toEqual([])
    w.refused = undefined
    await asksModel($, w, PRINTED, 'bash')
    expect(await sentAfter($, w, 'bash')).toEqual([shown])
  })

/** Whom Claude Code names as the person sends words over a turn, and as these enter it. */
const SENDERS = {
  'at the terminal': [{ kind: 'composer' }, { kind: 'composer' }],
  'in a host on the Agent SDK': [{ kind: 'sdk' }, { kind: 'unclassified' }],
} as const
for (const [what, { prepare, shown }] of Object.entries(WORK))
  for (const [where, [origin, row]] of Object.entries(SENDERS)) {
    test(`the ${what} goes on after a turn that has read words typed over it, ${where}`, async ($, on) => {
      const w = session(on)
      await prepare($, w)
      await say($, w, 'use b.ts', { turnId: 't', origin })
      expect(await readsWords($, w, 'use b.ts', 't', 1, { origin: row })).toBe(true)
      expect(await sentAfter($, w, 't')).toEqual([shown])
    })

    for (const isOff of [false, true])
      test(`WordsAreAnswered: a compaction lets them into the turn of the ${what}${isOff ? ', which is switched off behind them' : ''}, ${where}`, async ($, on) => {
        const w = session(on)
        await prepare($, w)
        expect(await sentAfter($, w, 't')).toEqual([shown])
        await $.turn.start({ turnId: 'automatic', text: `The oh-my-claude plugin sent a message:\n${shown}` })
        await say($, w, 'use b.ts', { turnId: 'automatic', origin })
        if (isOff) await stop($, w)
        expect(await readsWords($, w, 'use b.ts', 'automatic', 0, { origin: row })).toBe(true)
        expect(await sentAfter($, w, 'automatic')).toEqual(isOff ? [] : [shown])
      })
  }

test('WaitIsKept: press Esc once a compaction has let words into an automatic turn', async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  const text = `The oh-my-claude plugin sent a message:\n${await sentAfter($, w, 't')}`
  await $.turn.start({ turnId: 'automatic', text })
  await say($, w, 'use b.ts', { turnId: 'automatic' })
  await deliver($, 'use b.ts')
  await pressEsc($)
  expect(await asksModel($, w, text, 'automatic')).toBe(false)
})

for (const [name, act] of Object.entries({ 'press Esc': ($) => pressEsc($), write, stop } as Record<string, Act>))
  test(`a turn that waits and is refused after all is no news: ${name}`, { plugins: [queue, stopper] }, async ($, on) => {
    const w = session(on)
    await TURN_END.prepare($, w)
    await end($, w)
    await act($, w)
    w.refused = WORK.plan.shown
    await w.clock.advance(1000)
    expect(w.logs.filter((text) => text.startsWith(NOT_STARTED))).toEqual([])
    w.refused = undefined
    if (act !== stop) expect(await goOn($, w)).toHaveLength(1)
  })

/** An open to-do list: the end of a turn that asks nothing brings a reminder. */
const withList: Act = async ($) => $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['a'] })

test('a prompt that waits for one work and then brings another one shows that', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await listGivesWayToPlan($, w)
  const { text, context } = w.prompts.at(-1)!
  expect(text).toBe(WORK.plan.shown)
  expect(context?.join()).toContain('mid-flight on a ulw-execute work plan')
  expect(await start($, w, text, 'automatic')).toBe(1)
})

test('StartingTurnYields: stop after a prompt has left the queue that waited for another work', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await listGivesWayToPlan($, w)
  await pressEsc($)
  await say($, w, 'use c.ts')
  expect(await start($, w, WORK.plan.shown, 'automatic')).toBe(0)
})

/** The prompt of the to-do list waits, and by the time it leaves the queue the plan is due. */
async function listGivesWayToPlan($: Engine, w: World): Promise<void> {
  await TURN_END.prepare($, w)
  await withList($, w)
  await end($, w)
  await w.clock.advance(1000)
  expect(await start($, w, w.prompts.at(-1)!.text, 'plan')).toBe(1)
  // The plan did not move, so the reminder of the list waits. Then the person writes, and the plan is due again.
  await over($, 'plan')
  await say($, w, 'use b.ts')
  await asksModel($, w, 'use b.ts', 'theirs')
  await over($, 'theirs')
  await w.clock.advance(1000)
}

/** A turn of the person that a hook on the end of the last one holds back. Its first request leaves out what they type then. */
const typeEarly = async ($: Engine, w: World, text: string): Promise<void> => {
  await pressEsc($)
  await over($, 't', 'aborted')
  await say($, w, 'count')
  await $.turn.start({ turnId: 'first', text: 'count' })
  await say($, w, text, { turnId: 'first' })
}
for (const [what, prepare] of Object.entries({ plan: TURN_END.prepare, goal: withGoal, list: withList })) {
  test(`words that come before the first request of a turn wait for a turn of their own: ${what}`, async ($, on) => {
    const w = session(on)
    await prepare($, w)
    await typeEarly($, w, 'use b.ts')
    await asksModel($, w, 'count', 'first')
    expect(await sentAfter($, w, 'first')).toEqual([])
    await asksModel($, w, 'use b.ts', 'second')
    expect(await sentAfter($, w, 'second')).toHaveLength(1)
  })

  test(`a turn that is told to be over once the next one asks decides nothing: ${what}`, async ($, on) => {
    const w = session(on)
    await prepare($, w)
    await typeEarly($, w, 'use b.ts')
    await asksModel($, w, 'count', 'first')
    await asksModel($, w, 'use b.ts', 'second')
    expect(await sentAfter($, w, 'first')).toEqual([])
    expect(await sentAfter($, w, 'second', what === 'list' ? 'Shall I drop it?' : '')).toHaveLength(what === 'list' ? 0 : 1)
  })

  test(`words that come before the first request of a turn are in it after a compaction: ${what}`, async ($, on) => {
    const w = session(on)
    await prepare($, w)
    await typeEarly($, w, 'use b.ts')
    await readsWords($, w, 'use b.ts', 'first', 0)
    expect(await sentAfter($, w, 'first')).toHaveLength(1)
  })

  test(`words behind an answer whose end is told late come before the ${what}`, async ($, on) => {
    const w = session(on)
    await prepare($, w)
    await request($)
    // For Claude Code no turn runs any more, so it names none.
    await say($, w, 'only ask me whether to drop it')
    expect(await sentAfter($, w, 't')).toEqual([])
    await asksModel($, w, 'only ask me whether to drop it', 'second')
    expect(await sentAfter($, w, 'second')).toHaveLength(1)
  })
}

/** How the person came to an end with a turn before its end is told, while a hook on the end of the one before works. */
const LEFT: Record<string, Act> = {
  'that Esc stopped': async ($, w) => {
    await say($, w, 'count')
    await asksModel($, w, 'count', 'left')
    await pressEsc($)
  },
  'that gave way': async ($, w) => {
    await end($, w)
    await w.clock.advance(10_000)
    const { text } = w.prompts.at(-1)!
    await write($, w)
    expect(await asksModel($, w, `The oh-my-claude plugin sent a message:\n${text}`, 'left')).toBe(false)
  },
}
const tellLeft: Act = async ($) => {
  await $.turn.start({ turnId: 'left', text: 'count' })
  await over($, 'left', 'aborted')
}
for (const [which, leave] of Object.entries(LEFT)) {
  test(`what the person writes after Esc sets the plan going, also when a turn ${which} before that is told to be over only then`, async ($, on) => {
    const w = session(on)
    await TURN_END.prepare($, w)
    await leave($, w)
    await say($, w, 'count')
    await asksModel($, w, 'count', 'second')
    await pressEsc($)
    await say($, w, 'use b.ts')
    for (const turnId of ['left', 'second']) await over($, turnId, 'aborted')
    await asksModel($, w, 'use b.ts', 'third')
    const from = w.prompts.length
    await over($, 'third')
    await w.clock.settle()
    expect(w.prompts.slice(from)).toHaveLength(1)
  })

  for (const isTold of [false, true])
    for (const [what, prepare] of Object.entries({ plan: TURN_END.prepare, goal: withGoal }))
      test(`WaitIsKept: say no in the next turn ${isTold ? 'after' : 'before'} the turn ${which} is told to be over: ${what}`, { plugins: [stopper] }, async ($, on) => {
        const w = session(on)
        const acts = [sayNo, tellLeft]
        await prepare($, w)
        await leave($, w)
        await say($, w, 'use b.ts')
        await asksModel($, w, 'use b.ts', 'second')
        for (const act of isTold ? acts.reverse() : acts) await act($, w)
        const from = w.prompts.length
        await over($, 'second')
        await w.clock.advance(10_000)
        expect(w.prompts.slice(from)).toEqual([])
      })

  test(`a question stays open when only then the turn ${which} before is told to be over`, async ($, on) => {
    const w = session(on)
    await TURN_END.prepare($, w)
    await leave($, w)
    await say($, w, 'use b.ts')
    await asksModel($, w, 'use b.ts', 'second')
    await ask($)
    await tellLeft($, w)
    expect((await command($, 'answer')).text).toStartWith('Name - What is it called?')
  })
}

test('a question stays open when Esc stops the next turn before the one that asked is told to be over', async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await ask($)
  await say($, w, 'use b.ts')
  await asksModel($, w, 'use b.ts', 'second')
  await pressEsc($)
  expect((await command($, 'answer')).text).toStartWith('Name - What is it called?')
})

test('WaitIsKept: say no in the turn of a `!` command, and only then that turn is told to have begun', { plugins: [stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await asksModel($, w, PRINTED, 'bash')
  await sayNo($, w)
  await $.turn.start({ turnId: 'bash', text: PRINTED })
  const from = w.prompts.length
  await over($, 'bash')
  await w.clock.settle()
  expect(w.prompts.slice(from)).toEqual([])
})

test('WaitIsKept: type over a turn and press Esc, for Claude Code then starts nothing for a plugin', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await typeOver($, w)
  await pressEsc($)
  await over($, 't', 'aborted')
  expect(await asksModel($, w, 'use b.ts', 'result')).toBe(true)
  expect(await goesOn($, w)).toBe(0)
  await switchOn($, w)
  await over($, 't')
  expect(await goesOn($, w)).toBe(1)
})

/** Then no end of a turn is told, for the person has stopped a compaction or a command of their own. */
for (const [name, act] of Object.entries({
  'say no in the next turn': sayNo,
  'another plugin ends a later turn': (async ($, w) => {
    await over($, 't')
    await TURN_END.prepare($, w)
    await over($, 't', 'aborted')
  }) as Act,
}))
  test(`WaitIsKept: press Esc outside a turn, and ${name}`, { plugins: [queue, stopper] }, async ($, on) => {
    const w = session(on)
    await pressEsc($)
    await stopped($, w, act)
    expect(await goesOn($, w)).toBe(0)
  })

test('WaitIsKept: say no, then write what another hook refuses', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await stopped($, w, sayNo)
  w.refused = 'use b.ts'
  await say($, w, w.refused)
  expect(await goesOn($, w)).toBe(0)
})

test('WaitIsKept: say no, and write what another hook refuses before that turn is told to be over', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await sayNo($, w)
  w.refused = 'use b.ts'
  await say($, w, w.refused, { turnId: 't' })
  await over($, 't')
  w.steps.isRefused = false
  expect(await asksModel($, w, 'An agent has finished.', 'result')).toBe(true)
  expect(await goesOn($, w)).toBe(0)
})

test('WaitIsKept: stop at every call that the end of a turn makes, then a message', LONG, async ($, on) => {
  const w = session(on)
  await atEveryCall($, w, TURN_END, stop, async () => {
    await w.clock.advance(1000)
    await say($, w, 'what does line 3 do?')
    expect(await asksModel($, w, 'what does line 3 do?', 'result')).toBe(true)
    return goesOn($, w)
  })
})

test('the plan goes on once, whenever the person writes as a turn ends', LONG, async ($, on) => {
  const w = session(on)
  const count = async (from: number) => {
    const decided = await modelAsked($, w, from)
    expect(await asksModel($, w, 'wait', 'theirs')).toBe(true)
    const next = w.prompts.length
    await over($, 'theirs')
    return decided + (await modelAsked($, w, next))
  }
  await atEveryCall($, w, TURN_END, write, count, 1)
})

for (const isOver of [false, true])
  for (const isToldLate of [false, true])
    for (const [what, prepare] of Object.entries({ plan: TURN_END.prepare, goal: withGoal }))
      test(`what the person writes ${isOver ? 'after' : 'before'} a no sets the ${what} going${isToldLate ? ', also when that turn is told late to be over' : ''}`, { plugins: [stopper] }, async ($, on) => {
        const w = session(on)
        await prepare($, w)
        if (!isOver) await say($, w, 'go on', { turnId: 't' })
        await sayNo($, w)
        if (isOver) await say($, w, 'go on')
        if (!isToldLate) expect(await sentAfter($, w, 't')).toEqual([])
        expect(await asksModel($, w, 'go on', 'theirs')).toBe(true)
        if (isToldLate) expect(await sentAfter($, w, 't')).toEqual([])
        movePlan(w)
        expect(await sentAfter($, w, 'theirs')).toHaveLength(1)
      })

test('a text of a timer goes ahead of an automatic turn that waits, and takes nothing from it', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  const from = w.prompts.length
  await end($, w)
  // The prompt that waits gives way to the person. It still stands for what is decided after that.
  await write($, w)
  expect(await asksModel($, w, OWN, 'late')).toBe(true)
  movePlan(w)
  await end($, w, 'Done.', { turnId: 'late' })
  expect(await modelAsked($, w, from)).toBe(1)
})

test('WordsAreAnswered: whatever automatic turn was on its way', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await end($, w)
  await late(write)($, w)
  const before = w.requests
  w.messages = [{ role: 'user', text: 'wait', toolUses: [] }]
  await request($)
  expect(w.requests - before).toBe(1)
})

test('a turn that is decided after the person wrote starts with the prompt that still waits', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await end($, w)
  await switchOn($, w)
  movePlan(w)
  const from = w.prompts.length
  await end($, w)
  expect(await modelAsked($, w, from)).toBe(1)
})

/** Claude Code starts the turn of a timer's prompt at times before it answers the plugin that the prompt is in. */
const slowAnswer = {
  ...queue,
  register(on: On) {
    on('prompt.submit', async ($, e, next) => {
      const result = await next(e)
      if (e.origin.kind === 'plugin') await $.clock.sleep(1000)
      return result
    })
  },
}

test("the turn of a timer's prompt is known before Claude Code says that the prompt is in", { plugins: [slowAnswer, stopper] }, async ($, on) => {
  const w = session(on)
  await TIMER.prepare($, w)
  await TIMER.decide($, w)
  const { text } = w.prompts.at(-1)!
  expect(await start($, w, text, 'first')).toBe(1)
  await w.clock.advance(1000)
  await stop($, w)
  await over($, 'first')
  await command($, 'goal', 'resume')
  await w.clock.advance(500)
  expect(await start($, w, text, 'second')).toBe(1)
  await over($, 'second')
  await TIMER.decide($, w)
  await write($, w)
  expect(await start($, w, text, 'third')).toBe(0)
})

test('a prompt counts for its own turn alone', { plugins: [slowAnswer, stopper] }, async ($, on) => {
  const w = session(on)
  await switchOn($, w)
  await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
  const begins = async (turnId: string) => {
    // After a turn of the person the goal leaves them ten seconds.
    await w.clock.advance(10_000)
    return start($, w, w.prompts.at(-1)!.text, turnId)
  }
  await end($, w)
  expect(await begins('first')).toBe(1)
  await over($, 'first')
  expect(await begins('second')).toBe(1)
  await write($, w)
  await asksModel($, w, 'wait', 't')
  await end($, w)
  expect(await begins('third')).toBe(1)
})

const ask = ($: Engine) => {
  const options = [{ label: 'a.txt' }, { label: 'b.txt' }]
  const questions = [{ header: 'Name', question: 'What is it called?', multiSelect: false, options }]
  return $.tool.call({ tool: 'mcp__oh-my-claude__ask_user_question', tool_use_id: 'q', questions })
}

test('an answer is how to go on, also right after a no in the same turn', { plugins: [stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await ask($)
  await sayNo($, w)
  await command($, 'answer', 'a.txt')
  const [answer = ''] = await sentAfter($, w, 't')
  expect(answer).toStartWith('[Answer to question q]')
  expect(await asksModel($, w, answer, 'theirs')).toBe(true)
  movePlan(w)
  expect(await sentAfter($, w, 'theirs')).toHaveLength(1)
})

test('an answer is how to go on, also when the person takes back what they typed before it', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await ask($)
  await sayNo($, w)
  await over($, 't')
  w.steps.isRefused = false
  expect(await asksModel($, w, 'An agent has finished.', 'result')).toBe(true)
  await say($, w, 'use b.ts', { turnId: 'result' })
  await command($, 'answer', 'a.txt')
  await box($, { kind: 'engine' }, 'use b.ts')
  await w.clock.advance(1100)
  expect(await asksModel($, w, '[Answer to question q]', 'result', 1)).toBe(true)
  expect(await goesOn($, w)).toBe(1)
})

const skip: Act = async ($) => (await band($)).press({ key: 'skip' })
for (const [what, act] of [
  ['a question runs out of time', (_$, w) => w.clock.advance(30 * 60_000)],
  ['skip a question', skip],
] as [string, Act][])
  test(`WaitIsKept: ${what} during a turn, then say no`, { plugins: [queue, stopper] }, async ($, on) => {
    const w = session(on)
    await TURN_END.prepare($, w)
    await ask($)
    await act($, w)
    await sayNo($, w)
    await w.clock.advance(1100)
    const { text, origin } = w.prompts.at(-1)!
    expect(text).toStartWith('[Answer to question q]')
    // Claude Code puts no line above what counts as the person's own words.
    const frame = 'asUser' in origin ? '' : 'The oh-my-claude plugin sent a message:\n'
    expect(await asksModel($, w, `${frame}${text}`, 'late')).toBe(false)
  })

const giveAnswer: Act = async ($) => (await band($)).press({ key: 'option-1' })
const runOut: Act = (_$, w) => w.clock.advance(500)
for (const [what, answer, { isEarly, isAlone }] of [
  ['an answer', giveAnswer, {}],
  ['an answer that is sent before the turn in front asks', giveAnswer, { isEarly: true }],
  ['a question that is skipped', skip, {}],
  ['a time limit', runOut, {}],
  ['a time limit that is sent before the turn in front asks', runOut, { isEarly: true }],
  ['a time limit with a turn of its own', runOut, { isAlone: true }],
] as [string, Act, { isEarly?: boolean; isAlone?: boolean }][])
  test(`${what} is not lost behind an automatic turn that gives way to it`, LONG, async ($, on) => {
    const w = session(on)
    await TURN_END.prepare($, w)
    await ask($)
    await w.clock.advance(30 * 60_000 - 500)
    await end($, w)
    const from = w.prompts.length
    if (isEarly) await answer($, w)
    // The plan's prompt waits behind the turn of an agent's result.
    expect(await asksModel($, w, 'An agent has finished.', 'result')).toBe(true)
    if (!isEarly) await answer($, w)
    await w.clock.advance(1100)
    // Behind a turn Claude Code makes one of both, and none if the plugin refuses the first.
    const sent = w.prompts.slice(from).map(({ text }) => text)
    expect(sent).toHaveLength(2)
    expect(sent[0]).toBe('this automatic turn gave way to what the user did')
    expect(sent[1]).toStartWith('[Answer to question q]')
    if (isAlone) expect(await start($, w, sent[0]!, 'first')).toBe(0)
    expect(await asksModel($, w, sent[1]!, 'both')).toBe(true)
    // Once that is read, a turn that gives way is refused.
    movePlan(w)
    await over($, 'both')
    await write($, w)
    const later = w.prompts.length
    await w.clock.advance(1000)
    expect(w.prompts).toHaveLength(later)
  })

test('a turn that is called off leaves the goal and an open question as they were', { plugins: [queue, stopper] }, async ($, on) => {
  const w = session(on)
  await TIMER.prepare($, w)
  await TIMER.decide($, w)
  const from = w.prompts.length
  await write($, w)
  w.messages = [{ role: 'user', text: 'wait', toolUses: [] }]
  await request($)
  await ask($)
  await end($, w)
  expect(await modelAsked($, w, from)).toBe(0)
  const { result } = await $.tool.call({ tool: 'mcp__oh-my-claude__get_goal' })
  expect(JSON.parse(String(result)).goal.status).toBe('active')
  await w.clock.advance(31 * 60_000)
  expect(w.prompts.at(-1)?.text).toContain('did not answer within 30 minutes')
})
