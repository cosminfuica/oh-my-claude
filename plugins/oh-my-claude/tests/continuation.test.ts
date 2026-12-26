import type { On } from 'claude-code'
import { describe, type Engine, expect, test } from 'claude-code/testing'
import {
  asksModel,
  command,
  end,
  ending,
  HOUR,
  NO,
  OWN,
  pressEsc,
  queue,
  refusing,
  request,
  result,
  ROOT,
  say,
  SESSION,
  stopper,
  world,
  write,
} from './world'

const PLAN = '.oh-my-claude/plans/p.md'
const BOULDER = '.oh-my-claude/boulder.json'
const GOALS = `.oh-my-claude/ulw-loop/${SESSION}/goals.json`
const NOW = '2026-12-24T11:59:00Z'

const plan = (done: number, total = 3) =>
  `## TODOs\n${Array.from({ length: total }, (_, i) => `- [${i < done ? 'x' : ' '}] ${i + 1}. Task ${i + 1}`).join('\n')}\n`

const boulder = (work: object = {}, more: object = {}) =>
  JSON.stringify({
    schema_version: 2,
    active_work_id: 'p-1',
    works: {
      'p-1': {
        work_id: 'p-1',
        active_plan: PLAN,
        plan_name: 'p',
        status: 'active',
        updated_at: NOW,
        session_ids: [`claude:${SESSION}`],
        ...work,
      },
    },
    ...more,
  })

const loop = (goals: object[], more: object = {}) => JSON.stringify({ revision: 1, updatedAt: NOW, goals, ...more })
const OPEN = { id: 'G001-a', title: 'Say $& \n and `x`', status: 'pending', successCriteria: [{ status: 'pending' }] }

const project = (on: On, work: object = {}, done = 1) => world(on, { [PLAN]: plan(done), [BOULDER]: boulder(work) })

describe('plan continuation', () => {
  test('goes on with the plan: one line for the person, the directive for the model', async ($, on) => {
    const w = project(on, { plan_name: 'a `b` $&' })
    const next = await end($, w)
    expect(next?.text).toBe('Continue the work plan `a `b` $&`: 2 of 3 checkboxes open, next: 2. Task 2')
    const [hidden = ''] = next?.context ?? []
    expect(hidden).toContain('<oh-my-claude-ulw-execute-continuation>\nYou are mid-flight on a ulw-execute work plan;')
    expect(hidden).toContain('- Plan: `a `b` $&`\n')
    expect(hidden).toContain(`- Plan file: \`${ROOT}/${PLAN}\``)
    expect(hidden).toContain('- Remaining top-level checkboxes: 2 of 3\n- [Status: 1/3, next: 2. Task 2]\n')
    expect(hidden).toContain(`- Your session id in boulder.json: claude:${SESSION}\n\n# What to do this turn`)
  })

  test('says nothing twice for the same state, and speaks again after a checked box', async ($, on) => {
    const w = project(on)
    expect(await end($, w)).toBeDefined()
    expect(await end($, w)).toBe(undefined)
    w.disk.set(`${ROOT}/${PLAN}`, { text: plan(2), at: 0 })
    expect((await end($, w))?.text).toContain('1 of 3')
    w.disk.set(`${ROOT}/${PLAN}`, { text: plan(3), at: 0 })
    expect((await end($, w))?.context?.[0]).toContain(
      '\nAll top-level checkboxes are complete. Run the Final Verification Wave and mark the boulder work completed.\n3. ',
    )
    w.disk.set(`${ROOT}/${BOULDER}`, { text: boulder({ status: 'completed' }), at: 0 })
    expect(await end($, w)).toBe(undefined)
  })

  test('stops after eight turns until the person writes', async ($, on) => {
    const w = world(on, { [PLAN]: plan(0, 20), [BOULDER]: boulder() })
    let started = 0
    for (let done = 0; done < 10; done++) {
      w.disk.set(`${ROOT}/${PLAN}`, { text: plan(done, 20), at: 0 })
      if (await end($, w)) started++
    }
    expect(started).toBe(8)
    await say($, w, 'go on')
    expect(await end($, w)).toBeDefined()
  })

  test('leaves works alone that are not this session’s, not open or not readable', async ($, on) => {
    const w = project(on)
    const isSilent = async (text: string) => {
      w.disk.set(`${ROOT}/${BOULDER}`, { text, at: 0 })
      return (await end($, w)) === undefined
    }
    expect(await isSilent(boulder({ session_ids: [`codex:${SESSION}`, SESSION, 'claude:other'] }))).toBe(true)
    expect(await isSilent(boulder({ status: 'completed' }))).toBe(true)
    expect(await isSilent('{')).toBe(true)
    expect(await isSilent(boulder({ active_plan: 'missing.md' }))).toBe(true)
    expect(await isSilent(boulder({ session_ids: [`opencode:claude:${SESSION}`], status: 'paused' }))).toBe(false)
  })

  test('reads the plan in the worktree when it is there', async ($, on) => {
    const w = world(on, { [PLAN]: plan(0), [`wt/${PLAN}`]: plan(2), [BOULDER]: boulder({ worktree_path: 'wt' }) })
    const next = await end($, w)
    expect(next?.text).toContain('1 of 3')
    expect(next?.context?.[0]).toContain('\n- Worktree: `wt` (all edits, tests, and commands run inside this directory)\n')
  })

  test('waits for background work, and never follows an agent, a refusal or an interruption', async ($, on) => {
    const w = project(on)
    const stop = { stop_hook_active: false, permission_mode: 'default' as const }
    const task = { id: 'b', status: 'running', description: '' }
    await $.classic.Stop({ ...stop, background_tasks: [{ ...task, type: 'shell' }] })
    expect(await end($, w)).toBe(undefined)
    await $.classic.Stop({ ...stop, background_tasks: [] })
    w.agents = [{ status: 'running' }]
    expect(await end($, w)).toBe(undefined)
    w.agents = [{ status: 'completed' }]
    expect(await end($, w, '', { agentId: 'a' })).toBe(undefined)
    await request($)
    expect(await end($, w, '', { reason: 'aborted', isAborted: true })).toBe(undefined)
    expect(await result($, w)).toBe(undefined)
    await say($, w, 'go on')
    await request($)
    expect(await end($, w, '', { reason: 'refusal', refusal: { category: null, explanation: null } })).toBe(undefined)
    await $.classic.Stop({ ...stop, background_tasks: [{ ...task, type: 'monitor' }] })
    w.agents = [{ status: 'running', spawnedBy: 'oh-my-claude' }]
    expect(await end($, w)).toBeDefined()
  })
})

describe('a no to a tool call', () => {
  const refused = async ($: Engine, on: On) => {
    const w = project(on)
    refusing(on)
    await request($)
    await write($, w)
    expect(await end($, w)).toBe(undefined)
    expect(await result($, w)).toBe(undefined)
    return w
  }

  test('holds the plan until the person writes, whatever comes in meanwhile', { plugins: [stopper] }, async ($, on) => {
    const w = await refused($, on)
    expect(await result($, w)).toBe(undefined)
    await say($, w, 'go on')
    await request($)
    expect(await end($, w)).toBeDefined()
  })

  test('or until they run a command themselves, which Claude reads', { plugins: [stopper] }, async ($, on) => {
    on('turn.start', (_$, { turnId }) => ({ turnId }))
    const w = await refused($, on)
    await $.turn.start({ turnId: 't', text: '<bash-stdout>done</bash-stdout><bash-stderr></bash-stderr>' })
    await request($)
    expect(await end($, w)).toBeDefined()
  })

  for (const [how, text] of [
    ['answer a question of Claude', 'Your questions have been answered: "Which one?"="A".'],
    ['agree to a plan', 'User has approved your plan. You can now start coding.'],
    ['say no with words', `${NO} To tell you how to proceed, the user said:\nuse b.ts`],
    ['decline with words in T3 Code', 'The user declined this tool call and said:\nuse b.ts'],
  ])
    test(`or until they ${how} in a later dialog`, { plugins: [stopper] }, async ($, on) => {
      // The text alone tells, whatever the tool.
      on('tool.call', { tool: 'Edit' }, () => ({ result: text, text }) as never)
      const w = await refused($, on)
      await $.tool.call({ tool: 'Edit', file_path: '/w/a', old_string: 'x', new_string: 'y' })
      expect(await end($, w)).toBeDefined()
    })

  test('holds it also when words go along with Cancel in T3 Code', { plugins: [stopper] }, async ($, on) => {
    const w = project(on)
    const text = 'The user declined this tool call and said:\nuse b.ts'
    on('tool.call', { tool: 'Write' }, async (_$, _e, next) => {
      await new Promise<void>((stopped) => next.signal.addEventListener('abort', () => stopped()))
      return { result: text, text, isError: true } as never
    })
    await request($)
    await write($, w)
    expect(await end($, w)).toBe(undefined)
  })

  test('holds it also when they tell an agent how to go on', { plugins: [stopper] }, async ($, on) => {
    const text = `${NO} To tell you how to proceed, the user said:\nuse b.ts`
    on('tool.call', { tool: 'Edit' }, () => ({ result: text, text }) as never)
    const w = await refused($, on)
    await $.tool.call({ tool: 'Edit', agentId: 'a', file_path: '/w/a', old_string: 'x', new_string: 'y' })
    expect(await end($, w)).toBe(undefined)
  })

  // Who approves a plan and clears the context gets another conversation. Claude Code stops the call itself for that.
  for (const isTold of [true, false])
    test(`stays behind in the conversation that they leave${isTold ? '' : ', also when its turn is not told to be over'}`, { plugins: [stopper] }, async ($, on) => {
      // The kit has no other conversation to load.
      on('session.load', () => ({ skip: 'on hold' }))
      const w = project(on)
      refusing(on)
      await request($)
      await write($, w)
      if (isTold) await end($, w)
      await $.session.load({ messages: [] })
      await asksModel($, w, 'Implement the following plan', 'first')
      expect(await end($, w, '', { turnId: 'first' })).toBeDefined()
    })

  test('holds it also when they go back to the first message', { plugins: [stopper] }, async ($, on) => {
    on('session.load', () => ({ skip: 'on hold' }))
    const w = await refused($, on)
    await $.session.load({ id: SESSION, messages: [] })
    expect(await result($, w)).toBe(undefined)
  })

  for (const isEsc of [false, true])
    test(`${isEsc ? 'and Esc do not' : 'does not'} end the plan when it cut a turn of the plan short`, { plugins: [stopper] }, async ($, on) => {
      on('turn.start', (_$, { turnId }) => ({ turnId }))
      const w = project(on)
      refusing(on)
      expect(await end($, w)).toBeDefined()
      await request($)
      await (isEsc ? pressEsc($) : write($, w))
      expect(await end($, w, '', isEsc ? { reason: 'aborted', isAborted: true } : {})).toBe(undefined)
      await $.turn.start({ turnId: 't', text: '<bash-stdout>done</bash-stdout><bash-stderr></bash-stderr>' })
      await request($)
      expect(await end($, w)).toBeDefined()
      await request($)
      // That one ran to its end and moved nothing.
      expect(await end($, w)).toBe(undefined)
    })

  test('ends a turn that begins with what the plugin sent before', { plugins: [stopper] }, async ($, on) => {
    const ended = ending(on)
    const w = await refused($, on)
    expect(await asksModel($, w, 'An agent has finished.', 'a result')).toBe(true)
    expect(await asksModel($, w, OWN, 'late')).toBe(false)
    expect(w.logs).toEqual(['The agent reads this with your next message: nothing starts by itself until then.'])
    await say($, w, 'go on')
    expect(await asksModel($, w, OWN, 'after')).toBe(true)
    await command($, 'stop-continuation')
    expect(await asksModel($, w, OWN, 'stopped')).toBe(false)
    expect(ended).toEqual(['late', 'stopped'])
  })

  test('holds nothing up when they had written during that turn', { plugins: [stopper] }, async ($, on) => {
    const w = project(on)
    refusing(on)
    await request($)
    await say($, w, 'use another name', { turnId: 't' })
    await write($, w)
    expect(await end($, w)).toBe(undefined)
    await asksModel($, w, 'use another name', 'theirs')
    expect(await end($, w, 'Done.', { turnId: 'theirs' })).toBeDefined()
  })
})

describe('loop continuation', () => {
  test('names the next goal on one line, once per revision, and gives way to a plan', async ($, on) => {
    const w = world(on, { [GOALS]: loop([OPEN]) })
    const next = await end($, w)
    expect(next?.text).toBe('Continue the active ulw-loop run, next goal: G001-a - Say $& and `x`')
    expect(next?.context?.[0]).toContain(`/scripts/ulw-loop.mjs" "${SESSION}" status\``)
    expect(await end($, w)).toBe(undefined)
    w.disk.set(`${ROOT}/${GOALS}`, { text: loop([OPEN], { revision: 2 }), at: 0 })
    expect(await end($, w)).toBeDefined()
    w.disk.set(`${ROOT}/${PLAN}`, { text: plan(1), at: 0 })
    w.disk.set(`${ROOT}/${BOULDER}`, { text: boulder(), at: 0 })
    expect((await end($, w))?.text).toContain('work plan')
  })

  test('is silent when nothing is left that the model can do', async ($, on) => {
    const w = world(on)
    for (const text of [
      loop([OPEN], { aggregateCompletion: { status: 'complete' } }),
      loop([{ ...OPEN, status: 'needs_user_decision' }]),
      loop([{ ...OPEN, steeringStatus: 'superseded' }]),
      loop([{ ...OPEN, successCriteria: [{ status: 'pass' }] }]),
      '{',
    ]) {
      w.disk.set(`${ROOT}/${GOALS}`, { text, at: 0 })
      expect(await end($, w)).toBe(undefined)
    }
  })
})

describe('the person’s prompts', () => {
  test('a prompt typed over a running turn gets the reminders, an idle one gets none', async ($, on) => {
    const files = { [PLAN]: plan(1), [BOULDER]: boulder(), [GOALS]: loop([OPEN]) }
    const w = world(on, files, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' })
    expect(await say($, w, 'hello')).toBe('')
    const context = await say($, w, 'hello', { turnId: 't' })
    expect(context).toContain('<oh-my-claude-ulw-execute>\nAn active ulw-execute work plan is present')
    expect(context).toContain('<oh-my-claude-ulw-loop>\nAn active ulw-loop run is present')
  })

  test('OMO_ULW_LOOP_STEER runs the program and hands its result to the model', async ($, on) => {
    const w = world(on, {}, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' })
    const audit = { kind: 'annotate_ledger', source: 'user_prompt_submit' }
    w.stdout = JSON.stringify({ ok: true, result: { accepted: true, deduped: false, audit, rejectedReasons: [] } })
    expect(await say($, w, 'please OMO_ULW_LOOP_STEER: {"kind":"annotate_ledger"}')).toBe(
      '{"status":"accepted","kind":"annotate_ledger","source":"user_prompt_submit","deduped":false}',
    )
    expect(w.run[0]?.slice(2)).toEqual([
      SESSION,
      'steer',
      '{"source":"user_prompt_submit","kind":"annotate_ledger"}',
    ])
    expect(await say($, w, 'OMO_ULW_LOOP_STEER: {broken')).toBe('')
    expect(w.run).toHaveLength(1)
    w.stdout = '{"ok":false,"error":{"code":"ULW_LOOP_PLAN_MISSING","message":""}}'
    expect(await say($, w, 'OMO_ULW_LOOP_STEER: {}')).toBe('')
  })

  test('a work without activity for six hours is paused, and unknown fields stay', async ($, on) => {
    const w = project(on, { updated_at: '2026-12-24T06:30:00Z', session_ids: ['claude:dead'], note: 1 })
    const before = w.read(BOULDER)
    await say($, w, 'hi')
    expect(w.read(BOULDER)).toBe(before)
    w.disk.set('/home/me/transcripts/dead.jsonl', { text: '', at: Date.parse(NOW) })
    await w.clock.advance(HOUR)
    await say($, w, 'hi')
    expect(w.read(BOULDER)).toBe(before)
    w.disk.delete('/home/me/transcripts/dead.jsonl')
    await say($, w, 'hi')
    const { works, status } = JSON.parse(w.read(BOULDER) ?? '')
    expect(works['p-1']).toMatchObject({ status: 'paused', stale_since: '2026-12-24T13:00:00.000Z', note: 1 })
    expect(status).toBe('paused')
  })
})

test('/stop-continuation pauses this session’s work and /ulw-execute starts it again', async ($, on) => {
  const w = project(on, { extra: true })
  const answer = await $.command.run({
    command: 'stop-continuation',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect(answer.text).toBe(
    'Automatic continuation is off for this session. Paused: plan `p`. Nothing was deleted. Run /ulw-execute or /ulw-loop to switch it on again. A goal set with Claude Code\'s own /goal goes on until /goal clear.',
  )
  expect(JSON.parse(w.read(BOULDER) ?? '').works['p-1']).toMatchObject({ status: 'paused', extra: true })
  await say($, w, 'hello')
  expect(await end($, w)).toBe(undefined)
  await say($, w, '/ulw-execute', { command: { name: 'oh-my-claude:ulw-execute', args: '' } })
  expect(await end($, w)).toBeDefined()
})

for (const [how, load, isOff] of [
  ['stays when the person goes back to the first message', { id: SESSION, messages: [] }, true],
  ['ends with /clear', { messages: [] }, false],
] as const)
  test(`/stop-continuation ${how}`, async ($, on) => {
    // Nothing was kept there, and Claude Code then drops what is kept now without a word.
    let isGone = false
    on('session.load', () => {
      isGone = true
      return { skip: 'on hold' }
    })
    on('state.get', { plugin: 'oh-my-claude', key: 'continuation' }, (_$, e, next) =>
      isGone ? { value: { value: undefined, version: 0 } } : next(e),
    )
    on('state.set', { plugin: 'oh-my-claude', key: 'continuation' }, (_$, e, next) => {
      isGone = false
      return next(e)
    })
    const w = world(on, { [GOALS]: loop([OPEN]) })
    await command($, 'stop-continuation')
    await $.session.load(load)
    await say($, w, 'hello')
    expect((await end($, w)) === undefined).toBe(isOff)
  })

test('/stop-continuation over a turn says at once that it was taken, for its answer shows only after that turn', async ($, on) => {
  project(on)
  const bar: unknown[] = []
  on('ui.toast', (_$, { text }) => {
    bar.push(text)
    return { value: undefined }
  })
  await command($, 'stop-continuation')
  expect(bar).toEqual([])
  await request($)
  await command($, 'stop-continuation')
  expect(bar).toEqual(['Automatic continuation is off for this session.'])
})

test('a waiting turn carries the newest state, and none once the person wrote', { plugins: [queue] }, async ($, on) => {
  const w = project(on)
  await end($, w)
  expect(w.prompts).toHaveLength(0)
  w.disk.set(`${ROOT}/${PLAN}`, { text: plan(2), at: 0 })
  await end($, w)
  await w.clock.advance(1000)
  expect(w.prompts).toHaveLength(1)
  expect(w.prompts[0]?.context?.[0]).toContain('checkboxes: 1 of 3')

  w.disk.set(`${ROOT}/${PLAN}`, { text: plan(3), at: 0 })
  await end($, w)
  await say($, w, 'wait')
  await w.clock.advance(1000)
  expect(w.prompts.map(({ origin }) => origin.kind)).toEqual(['plugin', 'composer'])
})

for (const [what, tool, input] of [
  ['nothing else', 'get_goal', {}],
  ['a goal', 'create_goal', { objective: 'ship' }],
  ['a todo list', 'todo', { op: 'init', items: ['Write', 'Check'] }],
] as const)
  test(`a turn that waits behind results stays the plan's beside ${what}, and counts once`, { plugins: [queue] }, async ($, on) => {
    const w = project(on)
    on('ui.toast', () => ({ value: undefined }))
    await say($, w, 'go')
    await request($)
    await $.tool.call({ tool: `mcp__oh-my-claude__${tool}`, ...input })
    await end($, w)
    // The plan does not move in the turns of eight agents that report first.
    for (let i = 0; i < 8; i++) await result($, w)
    await w.clock.advance(1000)
    const own = w.prompts.filter(({ origin }) => origin.kind === 'plugin')
    expect(own.map(({ text }) => text)).toEqual(['Continue the work plan `p`: 2 of 3 checkboxes open, next: 2. Task 2'])
    expect(own[0]?.context?.[0]).toStartWith('<oh-my-claude-ulw-execute-continuation>')
    w.disk.set(`${ROOT}/${PLAN}`, { text: plan(2), at: 0 })
    await request($)
    await end($, w)
    await w.clock.advance(1000)
    expect(w.prompts.at(-1)?.text).toStartWith('Continue the work plan `p`: 1 of 3')
  })

describe('evidence retention', () => {
  const start = { cwd: ROOT, surface: null, isInteractive: false }
  const OLD = '.oh-my-claude/evidence'

  test('removes what is older than the limit and what nothing unfinished names', async ($, on) => {
    const w = world(on, {
      [`${OLD}/gone/deep/a.txt`]: '',
      [`${OLD}/mixed/old.txt`]: '',
      [`${OLD}/mixed/new.txt`]: '',
      [`${OLD}/named/a.txt`]: '',
      [`${OLD}/ledger/a.txt`]: '',
      [`${OLD}/ulw/done/a.txt`]: '',
      [`${OLD}/ulw/open/a.txt`]: '',
      [`${OLD}/loose.txt`]: '',
      '.oh-my-claude/ulw-loop/open/goals.json': loop([OPEN]),
      '.oh-my-claude/ulw-loop/done/goals.json': loop([], { aggregateCompletion: { status: 'complete' } }),
      '.oh-my-claude/ulw-execute/ledger.jsonl': `{"plan":"p","artifact":"${OLD}/ledger/a.txt"}\n`,
      [PLAN]: `Proof: \`${OLD}/named/a.txt\``,
      [BOULDER]: boulder(),
    })
    for (const path of [...w.disk.keys()]) if (!path.endsWith('new.txt')) w.age(path.slice(ROOT.length + 1), 31)
    await $.session.start(start)
    await w.clock.settle()
    const left = [...w.disk.keys()].flatMap((path) => path.split('/evidence/').slice(1))
    expect(left).toEqual(['mixed/old.txt', 'mixed/new.txt', 'named/a.txt', 'ledger/a.txt', 'ulw/open/a.txt', 'loose.txt'])
  })

  test('keeps everything while a settings file cannot be read', async ($, on) => {
    const w = world(on, { [`${OLD}/a/x.txt`]: '', '.oh-my-claude/settings.jsonc': '{' })
    w.age(`${OLD}/a/x.txt`, 99)
    await $.session.start(start)
    await w.clock.settle()
    expect(w.read(`${OLD}/a/x.txt`)).toBe('')
  })

  test('keeps everything at 0 days, beside an unreadable plan state and behind a link', async ($, on) => {
    const w = world(on, { [`${OLD}/a/x.txt`]: '', '.oh-my-claude/settings.jsonc': '{"evidence":{"retention_days":0}}' })
    w.age(`${OLD}/a/x.txt`, 99)
    const isKept = async () => {
      await $.session.start(start)
      await w.clock.settle()
      return w.read(`${OLD}/a/x.txt`) !== undefined
    }
    expect(await isKept()).toBe(true)
    w.disk.delete(`${ROOT}/.oh-my-claude/settings.jsonc`)
    w.disk.set(`${ROOT}/${BOULDER}`, { text: '{', at: 0 })
    expect(await isKept()).toBe(true)
    w.disk.delete(`${ROOT}/${BOULDER}`)
    w.link = `${ROOT}/${OLD}`
    expect(await isKept()).toBe(true)
    w.link = ''
    expect(await isKept()).toBe(false)
  })

  test('never sweeps the home folder', async ($, on) => {
    const w = world(on, { [`${OLD}/a/x.txt`]: '' }, { HOME: ROOT })
    w.age(`${OLD}/a/x.txt`, 99)
    await $.session.start(start)
    await w.clock.settle()
    expect(w.read(`${OLD}/a/x.txt`)).toBe('')
  })
})
