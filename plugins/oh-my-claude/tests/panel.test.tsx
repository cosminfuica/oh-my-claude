import type { On, RenderSurface } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'
import { parseNumstat, parseStatus } from '../hooks/changes'
import {
  agentRows,
  bar,
  compactCost,
  compactTokens,
  contextRows,
  duration,
  fileRows,
  goalRows,
  locationRow,
  memoryRows,
  resetLabel,
  type Row,
  sessionRows,
  todoRows,
  toolRows,
  usageRows,
} from '../hooks/panel-rows'

const NOW = Date.parse('2026-12-24T12:00:00Z')
const texts = (rows: readonly Row[]) => rows.map(({ text }) => text)

describe('formats', () => {
  test('tokens, durations and costs', () => {
    expect([0, 999, 1234, 999_999, 1_234_567, 1_200_000_000].map(compactTokens)).toEqual(
      ['0', '999', '1.2K', '1M', '1.2M', '1.2B'],
    )
    expect([-5, 12_000, 270_000, 7_500_000].map(duration)).toEqual(['0s', '12s', '4m30', '2h05'])
    expect([0, 0.42, 12.34, 1234.4].map(compactCost)).toEqual(['$0', '$0.42', '$12.3', '$1234'])
  })

  test('bars resolve eighths, never hide a value and mark a point', () => {
    expect(bar(0.23, 16)).toBe('███▋░░░░░░░░░░░░')
    expect(bar(0.0001, 4)).toBe('▏░░░')
    expect(bar(0, 4)).toBe('░░░░')
    expect(bar(7, 4)).toBe('████')
    expect(bar(0.5, 10, 0.6)).toBe('█████░┊░░░')
    expect(bar(0.5, 0)).toBe('')
  })

  test('reset labels count down for a day and then name the time', () => {
    const at = (minutes: number) => resetLabel(NOW + minutes * 60_000, NOW)
    expect([-1, 12, 185].map(at)).toEqual(['now', '12m', '3h05'])
    expect(at(3 * 24 * 60)).toMatch(/^(Sat|Sun|Mon) \d\d:00$/)
  })
})

describe('sections', () => {
  const usage = { startedAt: NOW - 270_000, context: { window: 200_000 }, rateLimits: [], cost: { usd: 0.42 } }

  test('SESSION', () => {
    const tokens = { input: 1200, output: 300, cacheHit: 85.4 }
    expect(texts(sessionRows('anthropic/claude-opus-5-6', usage, tokens, 0.1, NOW))).toEqual([
      'SESSION  $0.42 · 1.5K',
      'model   claude-opus-5-6',
      'elapsed 4m30',
      'tokens  in 1.2K · out 300',
      'cache   85% hit',
      'agents  $0.10',
    ])
    expect(texts(sessionRows('m', { ...usage, cost: { usd: 0 } }, undefined, 0, NOW))).toEqual([
      'SESSION',
      'model   m',
      'elapsed 4m30',
    ])
  })

  test('GOAL', () => {
    const goal = {
      objective: 'Ship the parser and its tests',
      status: 'active',
      createdAt: NOW - 270_000,
      updatedAt: NOW - 270_000,
      startedAt: NOW - 270_000,
      continuations: 3,
      unattended: 1,
      tokens: 1200,
    } as const
    expect(texts(goalRows(goal, NOW))).toEqual([
      'GOAL  active · 4m30',
      'Ship the parser and its tests',
      'tokens  1.2K excl. cache',
      'loops   3 · 1 unattended',
    ])
    expect(goalRows({ ...goal, status: 'blocked' }, NOW)[0]?.color).toBe('warning')
    expect(goalRows(null, NOW)).toEqual([])
  })

  test('TODO folds finished phases and keeps the current task in sight', () => {
    const phases = [
      { phase: 'Investigate', tasks: [{ task: 'Reproduce', status: 'completed' as const }] },
      {
        phase: 'Fix',
        tasks: [
          { task: 'Patch parser', status: 'in_progress' as const },
          { task: 'Add test', status: 'pending' as const },
          { task: 'Rename', status: 'dropped' as const },
        ],
      },
    ]
    expect(texts(todoRows(phases))).toEqual([
      'TODO  2/4',
      'Investigate  1/1',
      'Fix  1/3',
      '● Patch parser',
      '◦ Add test',
      '- Rename',
    ])
    const done = Array.from({ length: 20 }, (_, i) => ({ task: `t${i}`, status: 'completed' as const }))
    const long = todoRows([{ phase: 'Long', tasks: [...done, { task: 'now', status: 'in_progress' }] }])
    expect(long[0]?.text).toBe('TODO  20/21 · +10 more')
    expect(long.length).toBe(13)
    expect(long.at(-1)?.text).toBe('● now')
    expect(todoRows([])).toEqual([])
  })

  test('CONTEXT', () => {
    expect(texts(contextRows({ window: 200_000 }, 40))).toEqual(['CONTEXT', 'window  measuring'])
    expect(texts(contextRows({ window: 200_000, tokens: 45_000, percent: 23 }, 29))).toEqual([
      'CONTEXT  45K/200K',
      'used    ███▋░░░░░░░░░░░░ 23%',
    ])
  })

  test('USAGE lines its columns up and warns from 90 percent', () => {
    const inHours = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString()
    const rows = usageRows(
      [
        { kind: 'five_hour', percentUsed: 62, resetsAt: inHours(2) },
        { kind: 'spend_limit', percentUsed: 95 },
      ],
      NOW,
      40,
    )
    expect(rows.length).toBe(3)
    expect(rows[1]?.text.startsWith('5h      ')).toBe(true)
    expect(rows[1]?.text.includes('┊')).toBe(true)
    expect(rows[1]?.text.endsWith(' 62%  2h00')).toBe(true)
    expect(rows[2]?.text).toMatch(/^spend li█+▏?.*  95%$/)
    expect([rows[1]?.color, rows[2]?.color]).toEqual(['claude', 'warning'])
    expect(usageRows([], NOW, 40)).toEqual([])
  })

  test('AGENTS counts all and drops the oldest finished rows first', () => {
    const agent = { startedAt: NOW - 65_000, isWorkflow: false }
    const rows = agentRows(
      [
        { ...agent, id: 'a', name: 'explore auth', state: 'running', activity: 'Reading login.ts' },
        { ...agent, id: 'b', name: 'write tests', state: 'parked' },
        { ...agent, id: 'c', name: 'map routes', state: 'finished', endedAt: NOW - 23_000 },
        { ...agent, id: 'd', name: 'lint', state: 'failed', endedAt: NOW - 60_000 },
      ],
      NOW,
    )
    expect(texts(rows)).toEqual([
      'AGENTS  1 running · 1 parked · 2 done',
      '● explore auth  1m05  Reading login.ts',
      '‖ write tests',
      '✓ map routes  42s',
      '✗ lint  5s',
    ])
    const many = Array.from({ length: 14 }, (_, i) => ({
      ...agent,
      id: `${i}`,
      name: `n${i}`,
      ...(i === 0 ? { state: 'running' as const } : { state: 'finished' as const, endedAt: NOW - i }),
    }))
    const shown = texts(agentRows(many, NOW))
    expect(shown.length).toBe(13)
    expect(shown[0]).toBe('AGENTS  1 running · 13 done')
    expect(shown[1]).toBe('● n0  1m05')
    expect(shown.some((text) => text.includes('n13') || text.includes('n12'))).toBe(false)
  })

  test('TOOLS shows the last six', () => {
    const tools = Array.from({ length: 9 }, (_, i) => ({ name: 'Read', detail: `f${i}.ts` }))
    expect(texts(toolRows(tools))).toEqual([
      'TOOLS  9 · +3 earlier',
      ...[3, 4, 5, 6, 7, 8].map((i) => `Read  f${i}.ts`),
    ])
    expect(texts(toolRows([{ name: 'Agent' }]))).toEqual(['TOOLS  1', 'Agent'])
    expect(toolRows([])).toEqual([])
  })

  test('FILES, from git output', () => {
    const files = parseStatus(' M src/auth.ts\0R  new.ts\0old.ts\0?? build/\0UU both.ts\0M  two words.ts\0')
    expect(files.map(({ path }) => path)).toEqual(['src/auth.ts', 'new.ts', 'build/', 'both.ts', 'two words.ts'])
    const deltas = parseNumstat('10\t2\tsrc/auth.ts\0-\t-\tlogo.png\x003\t1\t\0old.ts\0new.ts\0')
    expect(deltas.get('src/auth.ts')).toEqual({ added: 10, removed: 2 })
    expect(deltas.get('logo.png')).toEqual({ added: 0, removed: 0 })
    expect(deltas.get('new.ts')).toEqual({ added: 3, removed: 1 })
    const rows = fileRows(files.map((file) => ({ ...file, ...deltas.get(file.path) })))
    expect(texts(rows)).toEqual([
      'FILES  5 changed',
      ' M auth.ts  +10/-2',
      'R  new.ts  +3/-1',
      '?? build/',
      'UU both.ts',
      'M  two words.ts',
    ])
    expect(rows.slice(1).map(({ color }) => color)).toEqual(['text', 'success', 'subtle', 'error', 'success'])
    const many = Array.from({ length: 12 }, (_, i) => ({ xy: '??', path: `f${i}` }))
    expect(fileRows(many)[0]?.text).toBe('FILES  12 changed · +4 more')
    expect(fileRows(many).length).toBe(9)
  })

  test('MEMORY and the location', () => {
    const activity = { wakes: 12, lastWakeAt: NOW - 130_000, waiting: 1, surfaced: 4 }
    expect(texts(memoryRows(activity, 'my-repo', NOW))).toEqual([
      'MEMORY  my-repo',
      'kibitz  12 wakes · 2m10 ago',
      'recall  1 waiting · 4 surfaced',
    ])
    expect(memoryRows({ ...activity, hasFailed: true }, 'my-repo', NOW)[1]).toEqual(
      expect.objectContaining({ text: 'kibitz  12 wakes · failed 2m10 ago', color: 'warning' }),
    )
    expect(memoryRows(undefined, 'my-repo', NOW)).toEqual([])
    expect(locationRow('/home/me/dev/my-repo', '/home/me', 'main', 40).text).toBe('~/dev/my-repo · main')
    expect(locationRow('/home/me/dev/my-repo', '/home/me', 'main', 17).text).toBe('…v/my-repo · main')
    expect(locationRow('/home/meow', '/home/me', undefined, 40).text).toBe('/home/meow')
  })
})

function engine(on: On, settings: string, refusal?: string) {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on)
  mock.env(on, { HOME: '/Users/me' })
  const open = new Set<string>()
  const surfaces: RenderSurface[] = ['terminal']
  const log = { git: 0, closed: [] as string[], viewed: [] as (string | undefined)[], lines: [] as string[] }
  const file = { settings }
  on('ui.log', (_, e) => {
    log.lines.push(JSON.stringify(e))
    return { value: undefined }
  })
  on('session.root', () => ({ value: '/Users/me/demo' }))
  on('session.surfaces', () => ({ value: surfaces }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('session.cwd', () => ({ value: '/Users/me/demo' }))
  on('session.model', () => ({ value: 'claude-haiku-5-5' }))
  on('session.usage', () => ({
    value: { startedAt: NOW - 12_000, context: { window: 200_000 }, rateLimits: [], cost: { usd: 0 } },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.stat', () => ({ deny: 'failed: ENOENT' }))
  on('fs.read', (_, e) =>
    e.path === '/Users/me/demo/.oh-my-claude/settings.jsonc' ? { value: file.settings } : { deny: 'missing' },
  )
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', (_, e) => {
    if (refusal !== undefined) return { value: { isPlaced: false, reason: refusal } }
    open.add(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    open.delete(e.id)
    log.closed.push(e.id)
    return { value: undefined }
  })
  on('ui.panes', () => ({
    value: [...open].map((id) => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })),
  }))
  on('ui.view', (_, e) => {
    log.viewed.push(e.agentId)
    return { value: {} }
  })
  on('agent.list', () => ({ value: [] }))
  on('agent.spawn', () => ({ model: 'haiku', agentId: 'a1' }))
  on('process.run', (_, e) => {
    if (e.argv[0] === 'git') log.git++
    const isStatus = e.argv.includes('status')
    const counts = e.argv.includes('--cached') ? '' : '10\t2\tsrc/auth.ts\0'
    const stdout = isStatus ? ' M src/auth.ts\0?? notes.md\0' : counts
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('vcs.detect', () => ({
    vcs: 'git',
    root: '/Users/me/demo',
    mainRoot: null,
    revision: 'abcdef123',
    branch: 'main',
    defaultBranch: null,
    remote: null,
  }))
  on('vcs.diff', (_, e) => ({
    base: 'HEAD',
    files: [
      {
        path: e.paths?.[0] ?? '',
        renamedFrom: null,
        added: 1,
        removed: 0,
        isBinary: false,
        isUntracked: false,
        patch: '@@ -1 +1,2 @@\n a\n+b\n',
      },
    ],
  }))
  on('tool.call', () => ({ result: {} }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.complete', () => ({ text: '' }))
  return { clock, open, surfaces, log, file }
}

const pane = (surface: RenderSurface, requestId = 'oh-my-claude') =>
  ({
    plugin: 'oh-my-claude',
    surface,
    component: 'Pane',
    requestId,
    props: {
      title: 'Oh My Claude',
      isFocused: false,
      bodyColumns: 42,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 40 },
      view: {},
    },
  }) as const

const TYPED = { origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } } as const
const AGENT = {
  tool_use_id: 'toolu_1',
  prompt: 'x',
  description: 'map routes',
  subagentType: 'Explore',
  provider: { plugin: 'core', tier: 'core' },
  parentModel: 'haiku',
  background: true,
  fork: false,
  workflow: { runId: 'wf_1', agentIndex: 1 },
} as const
const ENABLED = '{ "side_panel": { "enabled": true } }'
const start = { cwd: '/Users/me/demo', surface: 'terminal', isInteractive: true } as const

describe('the pane', () => {
  test('stays closed by default, and /side-panel opens and closes it', async ($, on) => {
    const { clock, open, log } = engine(on, '{}')
    await $.session.start(start)
    await $.tool.call({ tool: 'Bash', command: 'ls' })
    await clock.settle()
    expect([open.size, log.git]).toEqual([0, 0])
    await $.command.run({ command: 'side-panel', args: '', ...TYPED })
    await clock.settle()
    expect([...open]).toEqual(['oh-my-claude'])
    expect(log.git).toBe(3)
    await $.command.run({ command: 'side-panel', args: '', ...TYPED })
    expect([open.size, log.closed]).toEqual([0, ['oh-my-claude']])
  })

  test('claude -p gets no pane until a client that draws attaches', async ($, on) => {
    const { open, surfaces } = engine(on, ENABLED)
    surfaces.length = 0
    await $.session.start({ ...start, surface: null, isInteractive: false })
    expect(open.size).toBe(0)
    surfaces.push('desktop')
    await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
    expect([...open]).toEqual(['oh-my-claude'])
  })

  test('draws its sections in order on every surface', async ($, on) => {
    const { clock } = engine(on, ENABLED)
    await $.session.start(start)
    await $.tool.call({ tool: 'Bash', command: 'ls\n-la' })
    await clock.settle()
    for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
      const ui = await $.ui.mount(pane(surface))
      const lines = (await ui.findAll({ type: 'Text' })).map(({ text }) => text)
      expect(lines).toEqual([
        'SESSION', 'model   claude-haiku-5-5', 'elapsed 12s', ' ',
        'CONTEXT', 'window  measuring', ' ',
        'TOOLS  1', 'Bash  ls -la', ' ',
        'FILES  2 changed', ' M auth.ts  +10/-2', '?? notes.md', ' ',
        '~/demo · main',
      ])
      await ui.unmount()
    }
  })

  test('reads git at most every two seconds and starts a new tool list with each prompt', async ($, on) => {
    const { clock, log } = engine(on, ENABLED)
    await $.session.start(start)
    await clock.settle()
    expect(log.git).toBe(3)
    for (const command of ['a', 'b', 'c']) await $.tool.call({ tool: 'Bash', command })
    await clock.advance(1900)
    expect(log.git).toBe(3)
    await clock.advance(200)
    expect(log.git).toBe(6)
    const ui = await $.ui.mount(pane('terminal'))
    expect(await ui.find({ type: 'Text', text: /TOOLS  3/ })).toBeDefined()
    await $.prompt.submit({ text: 'next', wait: true, origin: TYPED.origin })
    await ui.redraw()
    expect(await ui.find({ type: 'Text', text: /TOOLS/ })).toBeUndefined()
    await ui.unmount()
  })

  test('follows an agent from its start to its end and opens it on a click', async ($, on) => {
    const { clock, log } = engine(on, ENABLED)
    await $.session.start(start)
    await $.agent.spawn(AGENT)
    await clock.advance(5000)
    const ui = await $.ui.mount(pane('terminal'))
    expect((await ui.find({ type: 'Text', text: /map routes/ }))?.text).toBe('● map routes  5s')
    const ended = { answer: 'ok', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as const
    await $.turn.complete({ ...ended, agentId: 'a1' })
    await clock.advance(5000)
    await ui.redraw()
    expect((await ui.find({ type: 'Text', text: /map routes/ }))?.text).toBe('✓ map routes  5s')
    await ui.press({ key: '{"agent":"a1"}' })
    expect(log.viewed).toEqual(['a1'])
    await ui.unmount()
  })

  test('a click on a file shows its diff', async ($, on) => {
    const { clock, open } = engine(on, ENABLED)
    await $.session.start(start)
    await clock.settle()
    const ui = await $.ui.mount(pane('terminal'))
    await ui.press({ key: '{"file":"src/auth.ts"}' })
    expect(open.has('oh-my-claude-view')).toBe(true)
    const view = await $.ui.mount(pane('terminal', 'oh-my-claude-view'))
    expect((await view.find({ type: 'Code' }))?.text).toContain('+b')
    await view.unmount()
    await ui.unmount()
  })

  test('a session that has no room for a panel switched on in the settings says so', async ($, on) => {
    const { log } = engine(on, ENABLED, 'unasked below 144 columns')
    await $.session.start(start)
    expect(log.lines.filter((line) => line.includes('side-panel: unasked below 144 columns')).length).toBe(1)
  })

  test('/side-panel says so in an app that shows none', async ($, on) => {
    engine(on, '{}', 'no-surface: no surface is attached')
    const { text } = await $.command.run({ command: 'side-panel', args: '', ...TYPED })
    expect(text).toBe('This app cannot show the side panel.')
  })

  test('sections can be switched off one by one', async ($, on) => {
    const sections = { files: false, context: false }
    const { clock, log } = engine(on, JSON.stringify({ side_panel: { enabled: true, sections } }))
    await $.session.start(start)
    await clock.settle()
    expect(log.git).toBe(0)
    const ui = await $.ui.mount(pane('terminal'))
    expect(await ui.find({ type: 'Text', text: /FILES|CONTEXT/ })).toBeUndefined()
    await ui.unmount()
  })

  test('a part that is switched off has no section', async ($, on) => {
    const { file } = engine(on, ENABLED)
    on('session.id', () => ({ value: 's' }))
    const seesGoal = async () => {
      const ui = await $.ui.mount(pane('terminal'))
      const goal = await ui.find({ type: 'Text', text: /^GOAL/ })
      await ui.unmount()
      return goal !== undefined
    }
    await $.session.start(start)
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
    expect(await seesGoal()).toBe(true)
    file.settings = '{ "side_panel": { "enabled": true }, "disabled_components": ["goal"] }'
    await $.prompt.submit({ text: 'hi', origin: { kind: 'composer' }, turnId: 't' } as never)
    expect(await seesGoal()).toBe(false)
  })
})
