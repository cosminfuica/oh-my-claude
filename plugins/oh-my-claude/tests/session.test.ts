import type { On, PromptOrigin, TurnCompleteInput } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'
import { candidateFolders, driftReason, parseLineCounts, parseSnapshot } from '../hooks/advisor'
import { alertLine, observe, type Streak } from '../hooks/alerts'

const NOW = Date.parse('2026-12-24T12:00:00Z')
const DAY = 86_400_000
const ROOT = '/Users/me/demo'
const TIPS = JSON.stringify([
  { id: 'one', text: 'One' },
  { id: 'two', text: 'Two' },
])
const SHA = '0123456789abcdef0123456789abcdef01234567'

describe('advisor measures', () => {
  test('candidate folders are one to three deep with 8 files or 500 lines', () => {
    const counts = parseLineCounts(
      [
        'index.ts\x00900\n',
        ...Array.from({ length: 8 }, (_, i) => `src/many/f${i}.ts\x001\n`),
        ...Array.from({ length: 7 }, (_, i) => `src/few/f${i}.ts\x001\n`),
        'src/long/a.ts\x00500\n',
        'src/dist/a.ts\x00900\n',
        'a/b/c/d/deep.ts\x00900\n',
      ].join(''),
    )
    expect(counts.get('src/long/a.ts')).toBe(500)
    expect(candidateFolders(counts)).toEqual(['src/many', 'src/long'])
  })

  test('drift needs commits and spread, or churn, or age', () => {
    const fresh = { commits: 0, touchedRatio: 0, churnRatio: 0, days: 0 }
    expect(driftReason(fresh)).toBeUndefined()
    expect(driftReason({ ...fresh, commits: 30, touchedRatio: 0.14 })).toBeUndefined()
    expect(driftReason({ ...fresh, commits: 29, touchedRatio: 0.5 })).toBeUndefined()
    expect(driftReason({ ...fresh, commits: 30, touchedRatio: 0.15 })).toMatch(/^30 commits touched 15%/)
    expect(driftReason({ ...fresh, churnRatio: 0.25 })).toMatch(/^25% of the source lines/)
    expect(driftReason({ ...fresh, days: 90.5 })).toMatch(/90 days ago$/)
  })

  test('a snapshot that git could read as an option is refused', () => {
    expect(parseSnapshot(JSON.stringify({ commitSha: SHA, timestamp: 1 }))).toEqual({ commitSha: SHA, timestamp: 1 })
    for (const bad of ['{', 'null', '{"commitSha":"--output=x","timestamp":1}', `{"commitSha":"${SHA}"}`])
      expect(parseSnapshot(bad)).toBeUndefined()
  })
})

type Stub = {
  store?: Record<string, unknown>
  settings?: string
  files?: Record<string, string>
  git?: (args: readonly string[]) => string
}

function engine(on: On, { store = {}, settings = '{}', files = {}, git = () => '' }: Stub) {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on, store)
  mock.env(on, { HOME: '/Users/me' })
  const all: Record<string, string> = { [`${ROOT}/.oh-my-claude/settings.jsonc`]: settings, ...files }
  const said: string[] = []
  const notes: string[] = []
  const contexts: (readonly string[])[] = []
  on('session.root', () => ({ value: ROOT }))
  on('session.cwd', () => ({ value: ROOT }))
  on('session.id', () => ({ value: 'ses_1' }))
  on('session.model', () => ({ value: 'claude-haiku-5-5' }))
  on('session.repo', () => ({ value: null }))
  on('session.usage', () => ({ value: { startedAt: NOW, context: { window: 200_000 }, rateLimits: [] } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.read', (_, e) => {
    const text = all[String(e.path)] ?? (String(e.path).endsWith('/skills/give-me-tips/tips.json') ? TIPS : undefined)
    return text === undefined ? { deny: 'missing' } : { value: text }
  })
  on('fs.stat', () => ({ deny: 'failed: ENOENT' }))
  on('fs.exists', (_, e) => ({ value: all[String(e.path)] !== undefined }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('process.run', (_, e) => ({
    value: {
      exitCode: 0,
      stdout: git(e.argv.slice(2)),
      stderr: '',
      isStdoutTruncated: false,
      isStderrTruncated: false,
    },
  }))
  on('ui.log', (_, e) => {
    if (e.to !== 'debug') said.push(e.text)
    return { value: undefined }
  })
  on('ui.notify', (_, e) => {
    notes.push(e.text)
    return { value: { isSent: true, channel: 'terminal_bell' } }
  })
  on('ui.panes', () => ({ value: [] }))
  on('prompt.submit', (_, e) => {
    contexts.push(e.context ?? [])
    return { text: e.text }
  })
  on('turn.complete', () => ({ text: '' }))
  on('classic.StopFailure', () => ({}))
  on('ui.tip', () => ({ id: 'native', text: 'Native tip' }))
  return { clock, said, notes, contexts }
}

const interactive = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const typed = (text: string, kind: 'composer' | 'sdk' = 'composer') => ({
  text,
  wait: true,
  origin: { kind } as PromptOrigin,
})
const end = (reason: TurnCompleteInput['reason'], answer = 'ok'): TurnCompleteInput =>
  ({ reason, answer, durationMs: 1, isAborted: reason === 'aborted', turnId: 't' }) as TurnCompleteInput
const ONBOARDED = { onboarding_completed_at: NOW - DAY }

describe('advisor', () => {
  const uncovered = (args: readonly string[]) =>
    args[0] === 'rev-parse' ? `${ROOT}\n${SHA}\n` : args[0] === 'grep' ? 'src/a.ts\x00900\nlib/b.ts\x00900\n' : ''
  const advice = (said: string[]) => said.filter((text) => text.startsWith('Init-deep:'))

  test('advises once, then keeps quiet for a week and for the same commit', async ($, on) => {
    let head = SHA
    const { clock, said } = engine(on, {
      store: ONBOARDED,
      git: (args) => uncovered(args).replace(SHA, head),
    })
    await $.session.start(interactive)
    await clock.settle()
    expect(advice(said)).toEqual([
      'Init-deep: 2 of 2 source folders have no AGENTS.md. Run /init-deep to write them. To stop this advice, add ' +
        '"init-deep-advisor" to disabled_components in .oh-my-claude/settings.jsonc for this project, or in ' +
        '~/.claude/oh-my-claude/settings.jsonc for all.',
    ])
    head = SHA.replace('0', 'f')
    await clock.advance(6 * DAY)
    await $.session.start(interactive)
    await clock.settle()
    expect(advice(said).length).toBe(1)
    await clock.advance(2 * DAY)
    head = SHA
    await $.session.start(interactive)
    await clock.settle()
    expect(advice(said).length).toBe(1)
    head = SHA.replace('0', 'f')
    await $.session.start(interactive)
    await clock.settle()
    expect(advice(said).length).toBe(2)
  })

  const quiet: Record<string, [Stub, boolean]> = {
    'in claude -p': [{ store: ONBOARDED, git: uncovered }, false],
    'before the person is onboarded': [{ git: uncovered }, true],
    'when switched off': [
      { store: ONBOARDED, git: uncovered, settings: '{"disabled_components":["init-deep-advisor"]}' },
      true,
    ],
    'when a CLAUDE.md at the root covers all': [
      { store: ONBOARDED, git: uncovered, files: { [`${ROOT}/CLAUDE.md`]: '' } },
      true,
    ],
    'outside a repository': [{ store: ONBOARDED }, true],
  }
  for (const [name, [stub, isInteractive]] of Object.entries(quiet))
    test(`keeps quiet ${name}`, async ($, on) => {
      const { clock, said } = engine(on, stub)
      await $.session.start({ ...interactive, isInteractive })
      await clock.settle()
      expect(advice(said)).toEqual([])
    })

  test('measures drift against the snapshot', async ($, on) => {
    const { clock, said } = engine(on, {
      store: ONBOARDED,
      files: {
        [`${ROOT}/.oh-my-claude/init-deep.json`]: JSON.stringify({ commitSha: SHA, timestamp: NOW - DAY }),
      },
      git: (args) =>
        ({
          'cat-file': 'commit\n',
          'rev-list': '31\n',
          diff: '3\t1\tsrc/a.ts\0',
          'ls-files': 'src/a.ts\0lib/b.ts\0',
        })[args[0] ?? ''] ?? uncovered(args),
    })
    await $.session.start(interactive)
    await clock.settle()
    expect(advice(said)[0]).toMatch(/^Init-deep: 31 commits touched 50% of the files since/)
  })
})

describe('onboarding', () => {
  const offers = (contexts: (readonly string[])[]) =>
    contexts.map((context) => context.some((text) => text.includes('oh-my-claude:onboarding')))

  test('welcomes, offers the tour once, and is done after one answer', async ($, on) => {
    const { said, contexts } = engine(on, {})
    await $.session.start(interactive)
    expect(said).toEqual(['Welcome to Oh My Claude. Ask anything.', 'Use ulw for full workflows.'])
    await $.prompt.submit(typed('hi'))
    await $.prompt.submit(typed('more'))
    expect(offers(contexts)).toEqual([true, false])
    await $.turn.complete(end('answer'))
    await $.session.start(interactive)
    await $.prompt.submit(typed('again'))
    expect(said.length).toBe(2)
    expect(offers(contexts)).toEqual([true, false, false])
  })

  test('a failed first turn leaves the person new', async ($, on) => {
    const { said } = engine(on, {})
    await $.session.start(interactive)
    await $.prompt.submit(typed('hi'))
    await $.turn.complete(end('error'))
    await $.session.start(interactive)
    expect(said.length).toBe(4)
  })

  test('claude -p sees none of it', async ($, on) => {
    const { said, contexts } = engine(on, {})
    await $.session.start({ ...interactive, isInteractive: false })
    await $.prompt.submit(typed('hi', 'sdk'))
    await $.turn.complete(end('answer'))
    expect([said, offers(contexts)]).toEqual([[], [false]])
  })
})

describe('alerts', () => {
  const rules = { threshold: 3, realert_minutes: 60 }
  const minute = 60_000
  const failed = { kind: 'error', errorClass: 'rate_limit' } as const

  function run(ends: ['error' | 'aborted' | 'completed', number][], settings = rules) {
    let streak: Streak | undefined
    return ends.map(([kind, at]) => {
      const seen = observe(streak, kind === 'error' ? failed : { kind }, NOW + at * minute, settings)
      streak = seen.streak
      return seen.alert
    })
  }

  test('one alert at the threshold, one more after the pause, one at the end', () => {
    const failures = [0, 1, 2, 3, 61, 62].map((at): ['error', number] => ['error', at])
    expect(run([...failures, ['completed', 63], ['completed', 64]])).toEqual([
      undefined,
      undefined,
      'failing',
      undefined,
      undefined,
      'still failing',
      'recovered',
      undefined,
    ])
  })

  test('an interrupted turn is neutral and a short streak ends in silence', () => {
    const interrupted = run([
      ['error', 0],
      ['aborted', 1],
      ['error', 2],
      ['error', 3],
    ])
    expect(interrupted).toEqual([undefined, undefined, undefined, 'failing'])
    const short = run([
      ['error', 0],
      ['error', 1],
      ['completed', 2],
      ['error', 3],
    ])
    expect(short).toEqual(Array(4).fill(undefined))
  })

  test('realert_minutes 0 reports a streak once', () => {
    const ends = [0, 1, 2, 999].map((at): ['error', number] => ['error', at])
    expect(run(ends, { ...rules, realert_minutes: 0 })).toEqual([undefined, undefined, 'failing', undefined])
  })

  test('the line names counts, times and the model', () => {
    const streak = { count: 4, classes: { rate_limit: 3, unknown: 1 }, aborted: 0, firstAt: NOW, lastAt: NOW + minute }
    expect(alertLine('failing', streak, 'ses_1', NOW, 'haiku')).toBe(
      'Alert: session (ses_1) on this device ended 4 runs in a row with an error ' +
        '(rate_limit 3, unknown 1); first 2026-12-24T12:00:00.000Z, last 2026-12-24T12:01:00.000Z; model haiku',
    )
  })

  test('a session notifies at the tenth failed turn and when it recovers', async ($, on) => {
    const { notes, said } = engine(on, { store: ONBOARDED })
    const fail = async () => {
      await $.classic.StopFailure({ error: 'overloaded', error_details: 'secret body' })
      await $.turn.complete(end('error', ''))
    }
    for (let i = 0; i < 9; i++) await fail()
    expect(notes).toEqual([])
    await fail()
    await fail()
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('(overloaded 10)')
    expect(notes[0]).not.toContain('secret')
    await $.turn.complete(end('answer'))
    expect(notes.length).toBe(2)
    expect(notes[1]).toContain('recovered')
    expect(said).toEqual(notes)
  })
})

describe('tips', () => {
  const native = { id: 'native', source: 'shipped', priority: 1, sessionsSinceShown: null } as const

  test('every other tip is ours, in order, and the count lasts', async ($, on) => {
    engine(on, {})
    const seen: (string | null)[] = []
    for (let i = 0; i < 6; i++) seen.push((await $.ui.tip({ candidates: [native] })).id)
    expect(seen).toEqual(['one', 'native', 'two', 'native', 'one', 'native'])
  })

  test('native tips stay alone when the component is off', async ($, on) => {
    engine(on, { settings: '{"disabled_components":["tips"]}' })
    expect((await $.ui.tip({ candidates: [native] })).id).toBe('native')
  })
})
