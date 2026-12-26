import type { ApiMessage, On, SessionMessage, SessionRateLimit } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'
import { handoffBrief, hintText } from '../hooks/handoff'
import { end, HOUR, queue, ROOT, say, SESSION, world } from './world'

const MINUTE = 60_000
const FILE = `.oh-my-claude/handoff/${SESSION}.md`
const used = (tool: string, input: Record<string, unknown>) => ({ tool_use_id: tool, tool, input, text: 'done' })
const MESSAGES: SessionMessage[] = [
  { role: 'user', text: 'fix the parser', toolUses: [] },
  { role: 'assistant', text: '', toolUses: [used('Read', { file_path: 'src/parse.ts' })] },
  { role: 'assistant', text: '', toolUses: [used('Edit', { file_path: 'src/lex.ts' }), used('Bash', { command: 'x' })] },
  { role: 'assistant', text: 'Parser fixed, test pending.', toolUses: [] },
]
const BRIEF = `Handoff from an earlier session (/home/me/transcripts/${SESSION}.jsonl).
That session had grown to about 412k tokens, so only this brief carries over. Read the old session file if you need more detail.

Goal: A parser that works

Open todos:
- [in progress] Fix: Write test
- [open] Fix: Ship

Last request:
fix the parser

Last answer:
Parser fixed, test pending.

Files touched, most recent first:
- src/lex.ts
- src/parse.ts

Working directory: ${ROOT}. Model: claude-opus-5-6.`

test('the brief has the form and the limits of omo', async () => {
  const facts = {
    transcript: `/home/me/transcripts/${SESSION}.jsonl`,
    tokens: 412_345,
    runs: [],
    answer: 'Parser fixed, test pending.',
    files: ['src/lex.ts', 'src/parse.ts'],
    cwd: ROOT,
    model: 'claude-opus-5-6',
  }
  const tasks = [
    { task: 'Read', status: 'completed' as const },
    { task: 'Write test', status: 'in_progress' as const },
    { task: 'Ship', status: 'pending' as const },
  ]
  const goal = 'A parser that works'
  expect(handoffBrief({ ...facts, goal, request: 'fix the parser', phases: [{ phase: 'Fix', tasks }] })).toBe(BRIEF)
  const many = Array.from({ length: 30 }, () => ({ task: 'x'.repeat(300), status: 'pending' as const }))
  const long = handoffBrief({ ...facts, answer: undefined, files: [], request: 'y'.repeat(2000), phases: [{ phase: 'Work', tasks: many }] })
  expect(long.split(`- [open] Work: ${'x'.repeat(200)}...\n`)).toHaveLength(21)
  expect(long).toMatch(/\n- and 10 more\n\nLast request:\ny{1500}\.\.\.\n\nWorking directory/)
})

test('the hint names both prices, and stays away when little is saved or no price is known', async () => {
  const sizes = { tokens: 512_000, fresh: 94_000, isOnPlan: false }
  expect(hintText('claude-opus-5-6', sizes, 1)).toBe(
    'The next reply would cost about $2.56; a fresh session about $0.47. This session is 512k tokens and its cache has expired.',
  )
  expect(hintText('claude-opus-5-6', { ...sizes, isOnPlan: true }, 1)).toBe(
    'The next reply would cost about $2.56 at API prices; a fresh session about $0.47. This session is 512k tokens and its cache has expired. On your plan it counts toward your usage limits.',
  )
  expect(hintText('claude-haiku-5-5', sizes, 1)).toBe(undefined)
  expect(hintText('some-other-model', sizes, 1)).toBe(undefined)
})

test('each model has the price omo knows for it', async () => {
  const sizes = { tokens: 1_000_000, fresh: 80_000, isOnPlan: false }
  const prices = (model: string) => hintText(model, sizes, 0)?.match(/\$[\d.]+\d/g)?.join(' ')
  expect(
    Object.fromEntries(
      [
        'claude-fable-5-2',
        'claude-fable-5-1',
        'claude-fable-5-20260601',
        'us.anthropic.claude-opus-5-6-v1:0',
        'anthropic/claude-opus-5.5',
        'claude-opus-5',
        'claude-opus-4-8',
        'claude-sonnet-5-6',
        'claude-sonnet-4-6',
        'claude-haiku-5-5',
        'claude-haiku-4-5-20251001',
      ].map((model) => [model, prices(model)]),
    ),
  ).toEqual({
    'claude-fable-5-2': '$10.00 $0.80',
    'claude-fable-5-1': '$12.50 $1.00',
    'claude-fable-5-20260601': '$12.50 $1.00',
    'us.anthropic.claude-opus-5-6-v1:0': '$5.00 $0.40',
    'anthropic/claude-opus-5.5': '$5.00 $0.40',
    'claude-opus-5': '$6.25 $0.50',
    'claude-opus-4-8': '$6.25 $0.50',
    'claude-sonnet-5-6': '$2.50 $0.20',
    'claude-sonnet-4-6': '$3.75 $0.30',
    'claude-haiku-5-5': '$0.63 $0.01',
    'claude-haiku-4-5-20251001': '$1.25 $0.10',
  })
})

/**
 * A session on Opus 5.6 whose cache lasts five minutes after a turn. A test can only refuse a new conversation: `loads`
 * holds the text of each that was asked for.
 */
function session(on: On, tokens: number | undefined, surfaces: 'terminal'[] = ['terminal'], files = {}) {
  on('session.messages', { as: 'api' }, () => ({ value: live.api }))
  on('fs.write', { ifVersion: 0 }, (_$, e) => {
    const isSet = !live.disk.has(e.path)
    if (isSet) live.disk.set(e.path, { text: e.text, at: 0 })
    return { value: { isSet, version: 1 } }
  })
  const w = world(on, files)
  const loads: (string | undefined)[] = []
  const aborted: string[] = []
  const live = { ...w, tokens, expiresAt: 0, loads, aborted, rateLimits: [] as SessionRateLimit[], api: [] as ApiMessage[] }
  const row = { name: '', color: 'x', isDeferred: false }
  on('classic.SessionStart', () => ({}))
  on('session.model', () => ({ value: 'claude-opus-5-6' }))
  on('session.surfaces', () => ({ value: surfaces }))
  on('session.load', (_$, e) => {
    loads.push(e.messages?.[0]?.text)
    return { skip: 'on hold' }
  })
  on('turn.start', (_$, { turnId }) => ({ turnId }))
  on('turn.abort', (_$, { turnId }) => {
    aborted.push(turnId)
    return { value: undefined }
  })
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      rateLimits: live.rateLimits,
      ...(live.expiresAt > 0 && {
        promptCache: { isWarm: live.expiresAt > w.clock.now(), expiresAt: live.expiresAt, ttl: '5m' as const },
      }),
      context: {
        ...(live.tokens === undefined ? {} : { tokens: live.tokens }),
        window: 1_000_000,
        breakdown: {
          categories: [
            { ...row, id: 'system_tools' as const, kind: 'used' as const, tokens: 20_000 },
            { ...row, id: 'messages' as const, kind: 'used' as const, tokens: (live.tokens ?? 412_345) - 20_000 },
            { ...row, id: 'autocompact_buffer' as const, kind: 'buffer' as const, tokens: 33_000 },
          ],
          totalTokens: live.tokens ?? 412_345,
          maxTokens: 1_000_000,
          rawMaxTokens: 1_000_000,
          autocompactSource: 'model-default' as const,
          percentage: 0,
          gridRows: [],
          model: '',
          memoryFiles: [],
          mcpTools: [],
          agents: [],
          isAutoCompactEnabled: true,
          apiUsage: null,
        },
      },
    },
  }))
  const turn = async ($: Engine, text = 'go', more = {}) => {
    await say($, live, text, more)
    live.expiresAt = w.clock.now() + 5 * MINUTE
    await end($, live)
  }
  return { live, turn, hints: () => w.logs.filter((line) => line.startsWith('The next reply would cost')) }
}

const handoff = ($: Engine, args: string) =>
  $.command.run({
    command: 'handoff',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })

test('an idle, large session gets the hint once its cache has expired, once per growth', async ($, on) => {
  const { live, turn, hints } = session(on, 412_345)
  await turn($)
  await live.clock.advance(4 * MINUTE)
  live.expiresAt += MINUTE
  await live.clock.advance(MINUTE)
  expect(hints()).toEqual([])
  await live.clock.advance(MINUTE)
  expect(hints()).toEqual([
    'The next reply would cost about $2.06; a fresh session about $0.10. This session is 412k tokens and its cache has expired. Start fresh with a handoff: /handoff. Keep going: /handoff keep.',
  ])
  await turn($)
  await live.clock.advance(6 * MINUTE)
  expect(hints()).toHaveLength(1)
  live.tokens = 50_000
  await turn($)
  await live.clock.advance(6 * MINUTE)
  live.tokens = 412_345
  await turn($)
  await live.clock.advance(6 * MINUTE)
  expect(hints()).toHaveLength(2)
})

/** The session is closed and opened again. Until the first reply Claude Code tells nothing of its cache. */
async function reopen($: Engine, live: ReturnType<typeof session>['live'], isExpired: boolean, source: 'resume' | 'fork' = 'resume') {
  live.expiresAt = 0
  live.rateLimits = []
  const facts = { context_tokens: live.tokens ?? 412_345, prompt_cache_likely_expired: isExpired }
  live.tokens = undefined
  await $.classic.SessionStart({ source, ...facts })
}

test('a session opened after its cache expired gets the hint once it is on screen, before the first reply', async ($, on) => {
  const { live, hints } = session(on, undefined)
  await reopen($, live, false)
  await live.clock.advance(HOUR)
  expect(hints()).toEqual([])
  await reopen($, live, true)
  await live.clock.settle()
  expect(hints()).toEqual([])
  await live.clock.advance(2000)
  expect(hints()[0]).toMatch(/^The next reply would cost about \$2\.06; .* its cache has expired\. Start fresh/)
})

test('a session opened with a warm cache waits for the rest of its time, and may hint again', async ($, on) => {
  const { live, turn, hints } = session(on, 412_345)
  live.rateLimits = [{ kind: 'five_hour', percentUsed: 3 }]
  await turn($)
  await live.clock.advance(5 * MINUTE)
  expect(hints()).toHaveLength(1)
  live.tokens = 412_345
  await turn($)
  await live.clock.advance(MINUTE)
  await reopen($, live, false, 'fork')
  await live.clock.advance(4 * MINUTE - 1000)
  expect(hints()).toHaveLength(1)
  await live.clock.advance(1000)
  expect(hints()).toHaveLength(2)
  // Only the last reply told that a plan pays.
  expect(hints()[1]).toMatch(/ \$2\.06 at API prices; .* counts toward your usage limits\./)
})

test('the spend limit of a gateway is no plan', async ($, on) => {
  const { live, turn, hints } = session(on, 412_345)
  live.rateLimits = [{ kind: 'spend_limit', percentUsed: 3 }]
  await turn($)
  await live.clock.advance(5 * MINUTE)
  expect(hints()[0]).not.toContain('plan')
})

test('no hint for a small or nearly full session, an automatic turn, or after /handoff keep', async ($, on) => {
  const { live, turn, hints } = session(on, 199_999)
  await turn($)
  await live.clock.advance(6 * MINUTE)
  live.tokens = 970_000
  await turn($)
  await live.clock.advance(6 * MINUTE)
  live.tokens = 412_345
  await turn($, 'go on', { origin: { kind: 'plugin', name: 'other' } })
  await live.clock.advance(6 * MINUTE)
  await handoff($, 'keep')
  await turn($)
  await live.clock.advance(6 * MINUTE)
  expect(hints()).toEqual([])
})

test('/handoff opens a new session that holds the brief alone', async ($, on) => {
  const { live, turn } = session(on, 412_345)
  live.messages.push(...MESSAGES, { role: 'assistant', text: 'Credit balance is too low', toolUses: [] })
  live.api.push(
    { role: 'assistant', content: [{ type: 'text', text: 'Parser fixed, test pending.' }] },
    { role: 'user', content: [{ type: 'text', text: 'go on' }] },
  )
  await turn($, 'fix the parser')
  const wrong = await handoff($, 'now')
  expect(wrong.text).toMatch(/^Unknown \/handoff argument "now"\./)
  await live.clock.settle()
  expect(live.loads).toEqual([])
  expect((await handoff($, '')).text).toBe('Starting a fresh session.')
  // Something may hold the conversation for a moment longer.
  await live.clock.advance(1000)
  expect(live.loads.length).toBeGreaterThan(2)
  expect(live.loads[0]).toBe(BRIEF.replace(/\nGoal[\s\S]*?\n(?=\nLast request)/, ''))
  await live.clock.advance(MINUTE)
  expect(live.logs.slice(-3)).toEqual([
    'handoff: on hold',
    `Handoff written to ${ROOT}/${FILE}.`,
    `Run \`/clear\`, then send: Read ${ROOT}/${FILE} and continue.`,
  ])
})

test('/handoff ends the running turn first, and the one that a waiting prompt starts', async ($, on) => {
  const { live } = session(on, 412_345)
  let text: string | undefined
  await $.turn.start({ text: 'go', turnId: 'first' })
  void handoff($, '').then((answer) => (text = answer.text))
  await live.clock.settle()
  expect([live.aborted, text]).toEqual([['first'], undefined])
  await end($, live, '', { turnId: 'first', reason: 'aborted' })
  await live.clock.advance(100)
  expect([live.loads.length, text]).toEqual([1, 'Starting a fresh session.'])
  await $.turn.start({ text: 'and this', turnId: 'second' })
  await live.clock.advance(250)
  expect([live.loads.length, live.aborted]).toEqual([1, ['first', 'second']])
  await end($, live, '', { turnId: 'second', reason: 'aborted' })
  await live.clock.advance(100)
  expect(live.loads).toHaveLength(2)
})

test('/handoff comes in place of the automatic turn that waits', { plugins: [queue] }, async ($, on) => {
  const { live, turn } = session(on, 412_345)
  await $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['Write x'] })
  await turn($)
  await handoff($, '')
  await live.clock.advance(1000)
  expect(live.prompts.map(({ origin }) => origin.kind)).toEqual(['composer'])
  await turn($)
  await live.clock.advance(1000)
  expect(live.prompts.map(({ origin }) => origin.kind)).toEqual(['composer', 'composer', 'plugin'])
})

test('outside the terminal /handoff leaves the brief in a file, without keys and out of git', async ($, on) => {
  const { live, turn } = session(on, 412_345, [])
  const key = `-----BEGIN PRIVATE KEY-----\n${'MIIEvQ'.repeat(300)}`
  live.api.push({ role: 'assistant', content: [{ type: 'text', text: key }] })
  await turn($, `use the token ${['ghp', 'x1'.repeat(18)].join('_')} here`)
  const { text } = await handoff($, '')
  expect(text).toBe(`Handoff written to ${ROOT}/${FILE}.\nRun \`/clear\`, then send: Read ${ROOT}/${FILE} and continue.`)
  expect(live.read(FILE)).toMatch(/\n\nLast request:\nuse the token \*\*\* here\n\nLast answer:\n\*\*\*\n\nWorking directory/)
  expect(live.read('.oh-my-claude/handoff/.gitignore')).toBe('*\n')
  expect(live.loads).toEqual([])
})

test('the brief passes over a dot, which only asks to go on', async ($, on) => {
  const { live, turn } = session(on, 412_345, [])
  const said = (text: string) => ({ role: 'user' as const, text, toolUses: [] })
  live.messages.push(said('fix the parser'), said('.'))
  await turn($, '.')
  await handoff($, '')
  expect(live.read(FILE)).toContain('\n\nLast request:\nfix the parser\n')
  await turn($, 'rename it')
  await turn($, '.')
  await handoff($, '')
  expect(live.read(FILE)).toContain('\n\nLast request:\nrename it\n')
})

test('the brief has the newest request, however long, and the files from before a compaction', async ($, on) => {
  const { live, turn } = session(on, 412_345, [])
  await turn($, 'small request')
  await turn($, `why?${' line'.repeat(30_000)}`)
  await $.session.compact({ trigger: 'manual', messages: MESSAGES })
  live.messages.push({ role: 'assistant', text: '', toolUses: [used('Read', { file_path: 'src/parse.ts' })] })
  await handoff($, '')
  const brief = live.read(FILE) ?? ''
  expect(brief).toMatch(/\n\nLast request:\nwhy\?( line){299} \.\.\.\n\nFiles/)
  expect(brief).toContain('Files touched, most recent first:\n- src/parse.ts\n- src/lex.ts\n\n')
})

test('the brief leaves out the goal and the todos of a part that is switched off', async ($, on) => {
  const { live, turn } = session(on, 412_345, [])
  await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'Old goal' })
  await $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['Old task'] })
  await turn($)
  await handoff($, '')
  expect(live.read(FILE)).toMatch(/Old goal[\s\S]*Old task/)
  live.disk.set('/w/.oh-my-claude/settings.jsonc', { text: '{"disabled_components":["goal","todo"]}', at: 0 })
  await turn($)
  await handoff($, '')
  expect(live.read(FILE)).not.toMatch(/Old/)
})

test('a request from before the plugin came is found, and not mistaken for what Claude Code wrote', async ($, on) => {
  const { live } = session(on, 412_345, [])
  const user = (text: string, more = {}): SessionMessage => ({ role: 'user', text, toolUses: [], ...more })
  live.messages.push(
    user('fix the lexer'),
    user('', { toolResults: [] }),
    user('This session is being continued from a previous conversation that ran out of context.'),
    user('[Request interrupted by user]'),
    user('<command-name>/model</command-name>'),
    user('<local-command-stdout>Set model to Opus</local-command-stdout>'),
  )
  await handoff($, '')
  expect(live.read(FILE)).toContain('\n\nLast request:\nfix the lexer\n\n')
})

test('the brief says how a plan or a loop goes on in the new session', async ($, on) => {
  const goals = [{ id: 'G1', title: 'Parse', status: 'pending' }]
  const GOALS = `.oh-my-claude/ulw-loop/${SESSION}/goals.json`
  const { live } = session(on, 412_345, [], { [GOALS]: JSON.stringify({ revision: 1, goals }) })
  await handoff($, '')
  expect(live.read(FILE)).toMatch(
    /next goal: G1 - Parse\. Run `[^`]+` before you go on\. Its state belongs to the earlier session, so it does not go on by itself here\.\n/,
  )
  const work = { active_plan: 'p.md', plan_name: 'parser', status: 'active', session_ids: [`claude:${SESSION}`] }
  live.disk.set(`${ROOT}/.oh-my-claude/boulder.json`, { text: JSON.stringify({ works: { p: work } }), at: 0 })
  live.disk.set(`${ROOT}/p.md`, { text: '## TODOs\n- [ ] 1. Parse\n', at: 0 })
  await handoff($, '')
  expect(live.read(FILE)).toMatch(/before you go on\. Continue with `\/ulw-execute parser`\.\n/)
})
