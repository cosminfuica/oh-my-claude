import type { On } from 'claude-code'
import { describe, type Engine, expect, test } from 'claude-code/testing'
import { goalText, listRows } from '../hooks/progress'
import type { Goal, TodoPhase, TodoStatus } from '../types'
import { command, say, world } from './world'

const tasks = (...statuses: TodoStatus[]) => statuses.map((status, i) => ({ task: `T${i + 1}`, status }))
const texts = (phases: readonly TodoPhase[], isWorking = true) => listRows(phases, isWorking).map(({ text }) => text)

describe('the list above the prompt', () => {
  test('shows the phase in progress, and pauses it while the session rests', () => {
    const phases = [
      { phase: 'Done', tasks: tasks('completed') },
      { phase: 'Build', tasks: tasks('completed', 'dropped', 'in_progress', 'pending') },
      { phase: 'Ship', tasks: tasks('pending') },
    ]
    expect(texts(phases)).toEqual(['Todo', 'Build', '[✓] T1', '[×] T2', '[•] T3', '[ ] T4'])
    expect(texts(phases, false)).toEqual(['Todo · paused · 3 open', 'Build', '[✓] T1', '[×] T2', '[ ] T3', '[ ] T4'])
    expect([texts([]), texts([{ phase: 'Done', tasks: tasks('completed', 'dropped') }])]).toEqual([[], []])
  })

  test('keeps a long phase to ten rows around the current task', () => {
    const waiting = Array.from({ length: 9 }, () => 'pending' as const)
    expect(texts([{ phase: 'P', tasks: tasks('completed', 'completed', 'completed', 'in_progress', ...waiting) }])).toEqual([
      ...['Todo', 'P', '... (1 earlier task)', '[✓] T2', '[✓] T3', '[•] T4'],
      ...['[ ] T5', '[ ] T6', '[ ] T7', '... (6 later tasks)'],
    ])
    expect(texts([{ phase: 'P', tasks: tasks('in_progress', ...waiting) }]).length).toBe(10)
  })

  test('keeps the current task in sight in a low terminal', () => {
    const phases = [{ phase: 'P', tasks: tasks('completed', 'completed', 'in_progress', 'pending', 'pending', 'pending') }]
    const inRoom = (room: number) => listRows(phases, true, room).map(({ text }) => text).slice(2)
    expect(inRoom(5)).toEqual(['... (2 earlier tasks)', '[•] T3', '[ ] T4', '[ ] T5', '[ ] T6'])
    expect(inRoom(4)).toEqual(['... (2 earlier tasks)', '[•] T3', '[ ] T4', '... (2 later tasks)'])
    expect([2, 0, -1].map((room) => listRows(phases, true, room).map(({ text }) => text))).toEqual([
      ['Todo', '[•] T3'],
      ['Todo', '[•] T3'],
      ['[•] T3'],
    ])
  })

  test('says how the goal stands until it is reached', () => {
    const goal: Goal = {
      objective: 'x',
      status: 'active',
      createdAt: 0,
      updatedAt: 0,
      startedAt: 0,
      continuations: 0,
      unattended: 0,
      tokens: 0,
    }
    const at = (patch: Partial<Goal>, now = 250_000) => goalText({ ...goal, ...patch }, now)
    expect([at({}, 30_000), at({}), at({ status: 'complete' })]).toEqual(['Pursuing goal', 'Pursuing goal (4m)', undefined])
    expect(at({ status: 'blocked', reason: 'no key' })).toBe('Goal blocked: no key')
    expect(at({ status: 'paused' })).toBe('Goal paused (/goal resume)')
    expect(at({ status: 'paused', stoppedBy: 'guard' })).toBe('Goal stopped: no progress (send a message or /goal resume)')
  })
})

/** The lines above the prompt. */
async function band($: Engine, isWorking = false, maxRows = 20): Promise<string[]> {
  const scroll = { offset: 0, bodyRows: maxRows }
  const props = { hasSurvey: false, isCollapsed: false, isWorking, maxRows, bodyColumns: 100, scroll, view: {} }
  const ui = await $.ui.mount({ plugin: 'oh-my-claude', surface: 'terminal', component: 'AbovePrompt', props })
  const lines = (await ui.findAll({ type: 'Text' })).map(({ text }) => text)
  await ui.unmount()
  return lines
}
/** A session that draws, without the side panel. */
function drawn(on: On) {
  on('ui.panes', () => ({ value: [] }))
  return world(on)
}
const plan = async ($: Engine) => $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['A', 'B'] })
const runs = async ($: Engine, ...types: string[]) =>
  $.classic.Stop({
    stop_hook_active: false,
    background_tasks: types.map((type) => ({ id: type, type, status: 'running', description: type })),
  } as never)
const PAUSED = ['Todo · paused · 2 open', 'Tasks', '[ ] A', '[ ] B']
const ACTIVE = ['Todo', 'Tasks', '[•] A', '[ ] B']

describe('what keeps the list active', () => {
  test('work that ends by itself does, a shell does not, and /stop-all leaves none', async ($, on) => {
    drawn(on)
    on('tool.call', { tool: 'CronList' }, () => ({ result: { jobs: [] } }))
    await plan($)
    expect(await band($)).toEqual(PAUSED)
    await runs($, 'shell')
    expect(await band($)).toEqual(PAUSED)
    await runs($, 'shell', 'workflow')
    expect(await band($)).toEqual(ACTIVE)
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
    expect((await band($))[0]).toBe('Pursuing goal · waiting: shell, workflow')
    await command($, 'stop-all')
    expect(await band($)).toEqual(PAUSED)
  })

  test('it does not flicker between two turns', async ($, on) => {
    const w = drawn(on)
    await plan($)
    expect(await band($, true)).toEqual(ACTIVE)
    expect(await band($, true, 3)).toEqual(['Todo', '[•] A'])
    expect(await band($, true, 1)).toEqual(['[•] A'])
    expect(await band($)).toEqual(ACTIVE)
    await w.clock.advance(1000)
    expect(await band($)).toEqual(PAUSED)
  })

  test('a part that is switched off shows nothing of what it kept', async ($, on) => {
    const w = drawn(on)
    await plan($)
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
    expect(await band($)).toHaveLength(5)
    w.disk.set('/w/.oh-my-claude/settings.jsonc', { text: '{"disabled_components":["goal","todo"]}', at: 0 })
    await say($, w, 'hello')
    expect(await band($)).toEqual([])
  })
})
