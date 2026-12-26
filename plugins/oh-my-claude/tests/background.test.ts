import type { EngineInterface, On, ToolCallInput } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'
import { nextReport, noteStarted, planReports } from '../hooks/background'
import { asksModel, command, end, ending, OWN, refusing, request, say, stopper, world, write } from './world'

const MINUTE = 60_000
const FIRST_REPORT = 10 * MINUTE + 5000
const line = (id: string, what: string, minutes: number, end = 'Nothing stops it automatically') =>
  `Background terminal session ${id} (${what}) has been running for ${minutes} minutes. ${end}; stop it now with TaskStop({ task_id: "${id}" }) if it is no longer needed.`

const shells = (on: On) =>
  on('tool.call', (_$, e) =>
    e.tool === 'Bash' ? { result: { backgroundTaskId: e.command, backgroundOutputPath: '/out' } } : { result: {} },
  )
const start = ($: Engine, line: string, more: object = {}) =>
  $.tool.call({ tool: 'Bash', command: line, run_in_background: true, ...more })
const task = (id: string) => ({ id, type: 'shell', status: 'running', description: id, command: id })

test('ages: 10 minutes, then every 30', () => {
  expect([0, 9.9, 10, 39, 40, 95].map((age) => nextReport(age * MINUTE) / MINUTE)).toEqual([10, 10, 40, 40, 70, 100])
})

test('tells the model of all commands that are due, in one prompt', async ($, on) => {
  const w = world(on)
  shells(on)
  // At once, as the calls of one answer run.
  await Promise.all([
    start($, 'serve', { description: 'dev server' }),
    start($, 'watch'),
    start($, 'agent', { agentId: 'a' }),
  ])
  await w.clock.advance(4000)
  await start($, 'moments later')
  await w.clock.advance(5 * MINUTE)
  await start($, 'late')
  await w.clock.advance(5 * MINUTE + 999)
  expect(w.prompts).toEqual([])
  await w.clock.advance(1)
  expect(w.prompts.map(({ text }) => text)).toEqual([
    `${line('serve', 'dev server: serve', 10)}\n${line('watch', 'watch', 10)}\n${line('moments later', 'moments later', 10)}`,
  ])
  await w.clock.advance(5 * MINUTE + 4000)
  expect(w.prompts[1]?.text).toBe(line('late', 'late', 10))
  await w.clock.advance(25 * MINUTE)
  expect(w.prompts.length).toBe(3)
  expect(w.prompts[2]?.text).toContain('for 40 minutes')
})

test('a command that ended is not reported: named no more, or its output is closed', async ($, on) => {
  const w = world(on)
  shells(on)
  await start($, 'one')
  await start($, 'two')
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [task('two')] })
  await w.clock.advance(FIRST_REPORT)
  expect(w.prompts.map(({ text }) => text)).toEqual([line('two', 'two', 10)])
  w.stdout = 'listening\n\n[killed]\n'
  await w.clock.advance(60 * MINUTE)
  expect(w.prompts.length).toBe(1)
  expect(w.run.at(-1)).toEqual(['tail', '-c', '40', '/out'])
})

test('after a no and after /stop-continuation it starts no turn, but enters one that runs', { plugins: [stopper] }, async ($, on) => {
  const w = world(on)
  ending(on)
  refusing(on)
  shells(on)
  await start($, 'serve')
  await request($)
  await write($, w)
  await end($, w)
  await w.clock.advance(FIRST_REPORT)
  await say($, w, 'go on')
  await command($, 'stop-continuation')
  await w.clock.advance(30 * MINUTE)
  expect(w.logs).toEqual([line('serve', 'serve', 10), line('serve', 'serve', 40)])
  await request($)
  await w.clock.advance(30 * MINUTE)
  expect(w.prompts.map(({ text }) => text)).toEqual(['go on', line('serve', 'serve', 70)])
  expect(await asksModel($, w, OWN, 't', 1)).toBe(true)
  // Where that turn ends before it asks the model again, the report begins one.
  expect(await asksModel($, w, OWN, 'late')).toBe(false)
})

const UNLIMITED = ['claude-desktop', 'claude-desktop-3p', 'claude-vscode', 'local-agent']
for (const [host, texts] of [
  ['sdk-cli', []],
  ...UNLIMITED.map((host): [string, string[]] => [host, [line('serve', 'serve', 10)]]),
  ['t3-code', [line('serve', 'serve', 10, 'Claude Code stops it at its time limit')]],
] as [string, string[]][])
  test(`in a session of ${host}`, async ($, on) => {
    const w = world(on, {}, { CLAUDE_CODE_ENTRYPOINT: host })
    shells(on)
    await start($, 'serve')
    await w.clock.advance(FIRST_REPORT)
    expect(w.prompts.map(({ text }) => text)).toEqual(texts)
  })

test('commands that start together leave one timer, and two reports at once say nothing twice', async () => {
  let now = 0
  const lines: string[] = []
  const timers = new Set<{ dueAt: number; fire: () => void }>()
  const $ = {
    env: { get: async () => undefined },
    clock: {
      now: async () => now,
      after: (ms: number, fire: () => void) => {
        const timer = { dueAt: now + ms, fire, cancel: () => timers.delete(timer) }
        timers.add(timer)
        return timer
      },
    },
    process: { run: async () => ({ stdout: '' }) },
    state: { get: async () => ({}) },
    prompt: { submit: async ({ text }: { text: string }) => ({ sent: lines.push(text) }) },
  } as unknown as EngineInterface
  const run = async (id: string) => {
    const call: ToolCallInput = { tool: 'Bash', tool_use_id: id, command: id }
    await noteStarted($, call, { result: { backgroundTaskId: id, backgroundOutputPath: '/out' } })
    await planReports($)
  }
  const dueAt = () => [...timers].map((timer) => timer.dueAt)
  await Promise.all(['a', 'b', 'c'].map(run))
  expect(dueAt()).toEqual([FIRST_REPORT])
  now = FIRST_REPORT
  const [due] = timers
  timers.clear()
  due?.fire()
  due?.fire()
  await run('d')
  for (let step = 0; step < 100; step++) await undefined
  expect(lines.map((text) => text.split('\n').length)).toEqual([3])
  expect(dueAt()).toEqual([2 * FIRST_REPORT])
})
