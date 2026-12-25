import type { On } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'
import { command, end, queue, request, ROOT, say, SESSION, world } from './world'

// A turn that the plugin decided on before the person last wrote, said no or stopped it asks the model nothing. Each
// title starts with the property of .omo/skills/verify-automatic-turns that the test replays on the real hooks. `queue`
// keeps an automatic prompt waiting for a second of the pretended clock, as a turn or a compaction in front of it does.

const LOOK = 270_000
const PLAN = '.oh-my-claude/plans/p.md'
const BOULDER = '.oh-my-claude/boulder.json'
const NO = `The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.`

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
  on('turn.start', (_$, { turnId }) => ({ turnId }))
  on('turn.abort', (_$, { turnId }) => {
    steps.ended.push(turnId)
    return { value: undefined }
  })
  on('tool.call', { tool: 'Write' }, () => ({ result: NO, text: NO, isError: true }) as never)
  return Object.assign(world(on, { [PLAN]: '## TODOs\n- [ ] 1. One\n- [ ] 2. Two\n' }), { steps })
}
type World = ReturnType<typeof session>
type Act = ($: Engine, w: World) => Promise<unknown>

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
const sayNo: Act = async ($, w) => {
  w.steps.isRefused = true
  await $.tool.call({ tool: 'Write', file_path: '/w/a', content: 'x' })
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

for (const [name, act] of Object.entries({ stop, write, 'say no': sayNo })) {
  const property = (one: string) => (act === sayNo ? 'NoIsHeeded' : one)

  for (const [source, { prepare, decide }] of [['the end of a turn', TURN_END], ['the timer', TIMER]] as const)
    test(`${property('DecisionYields')}: ${name} at every call that ${source} makes`, { plugins: [queue] }, async ($, on) => {
      const w = session(on)
      for (let at = 1, hasActed = true; hasActed; at++) {
        await prepare($, w)
        hasActed = false
        const from = w.prompts.length
        Object.assign(w.steps, { actAt: at, calls: 0, act: async () => ((hasActed = true), act($, w)) })
        await decide($, w)
        w.steps.actAt = 0
        // Once the calls are used up nobody acts, and the turn starts.
        expect(await modelAsked($, w, from), `the person acts at call ${at}`).toBe(hasActed ? 0 : 1)
        if (!hasActed) expect(at).toBeGreaterThan(10)
      }
    })

  test(`${property('WaitingTurnYields')}: ${name} while the turn waits`, { plugins: [queue] }, async ($, on) =>
    expectYields($, session(on), TURN_END, nobody, act),
  )

  test(`${property('WaitingTimerTurnYields')}: ${name} while the timer's turn waits`, { plugins: [queue] }, async ($, on) =>
    expectYields($, session(on), TIMER, nobody, act),
  )

  // No turn runs then, so nobody can say no.
  if (act === sayNo) continue
  for (const [source, from] of [['the turn', TURN_END], ["the timer's turn", TIMER]] as const)
    test(`StartingTurnYields: ${name} after ${source} has left the queue`, { plugins: [queue] }, async ($, on) =>
      expectYields($, session(on), from, late(nobody), late(act)),
    )
}

test('StartingTurnYields: stop after the second of two turns has left the queue', { plugins: [queue] }, async ($, on) => {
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

test('the words of the person are answered, whatever automatic turn was on its way', { plugins: [queue] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await end($, w)
  await late(write)($, w)
  const before = w.requests
  w.messages = [{ role: 'user', text: 'wait', toolUses: [] }]
  await request($)
  expect(w.requests - before).toBe(1)
})

test('a turn that is decided after the person wrote starts with the prompt that still waits', { plugins: [queue] }, async ($, on) => {
  const w = session(on)
  await TURN_END.prepare($, w)
  await end($, w)
  await switchOn($, w)
  movePlan(w)
  const from = w.prompts.length
  await end($, w)
  expect(await modelAsked($, w, from)).toBe(1)
})

test('a turn that is called off leaves the goal and an open question as they were', { plugins: [queue] }, async ($, on) => {
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('ui.notify', () => ({ value: { isSent: true, channel: 'terminal_bell' } }))
  const w = session(on)
  await TIMER.prepare($, w)
  await TIMER.decide($, w)
  const from = w.prompts.length
  await write($, w)
  w.messages = [{ role: 'user', text: 'wait', toolUses: [] }]
  await request($)
  const questions = [{ header: 'Name', question: 'What is it called?', multiSelect: false }]
  await $.tool.call({ tool: 'mcp__oh-my-claude__ask_user_question', tool_use_id: 'q', questions })
  await end($, w)
  expect(await modelAsked($, w, from)).toBe(0)
  const { result } = await $.tool.call({ tool: 'mcp__oh-my-claude__get_goal' })
  expect(JSON.parse(String(result)).goal.status).toBe('active')
  await w.clock.advance(31 * 60_000)
  expect(w.prompts.at(-1)?.text).toContain('did not answer within 30 minutes')
})
