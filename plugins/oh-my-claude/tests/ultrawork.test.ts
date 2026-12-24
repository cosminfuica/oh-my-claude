import type { On, PromptOrigin, PromptSubmitCommand } from 'claude-code'
import { describe, type Engine, expect, test } from 'claude-code/testing'
import { stripQuotedRegions } from '../hooks/mask'

const NOTEPAD = '/tmp/T/ulw-20261216-101500.XXXXXX.md.k3J9aB2c'
const COMPANIONS = ['browser-pointer', 'ultimate-browsing-pointer']

function session(on: On, { settings = '{}', files = [] as string[], output = '' } = {}) {
  on('session.id', () => ({ value: 's-1' }))
  on('session.root', () => ({ value: '/w' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.read', (_$, e) => {
    if (e.path.endsWith('skills/ultrawork/SKILL.md'))
      return { value: '---\nname: ultrawork\n---\n\nDIRECTIVE ${CLAUDE_SESSION_ID}\n' }
    return e.path === '/w/.oh-my-claude/settings.jsonc' ? { value: settings } : { deny: 'ENOENT' }
  })
  on('fs.stat', () => ({ deny: 'failed: ENOENT' }))
  on('fs.exists', (_$, e) => ({ value: files.includes(e.path) }))
  on('prompt.submit', (_$, e) => ({ text: e.text, context: e.context }))
  on('tool.call', (_$, e) =>
    e.tool === 'TodoWrite' ? { isError: true, result: 'failed' } : { result: { stdout: output }, text: output },
  )
  on('session.compact', (_$, e) => ({ messages: e.messages }))
}

/** This slice's context entries. `/oh-my-claude:x args` is submitted the way the engine tells a bundled command. */
async function submit($: Engine, text: string, origin: PromptOrigin = { kind: 'composer' }): Promise<string[]> {
  const typed = /^\/(oh-my-claude:\S+)\s*([\s\S]*)$/.exec(text)
  const command: PromptSubmitCommand | undefined = typed ? { name: typed[1] ?? '', args: typed[2] ?? '' } : undefined
  const { context = [] } = await $.prompt.submit({ text, origin, wait: false, ...(command && { command }) })
  return context.filter((entry) => /^(?:The user typed `|<omo-)/.test(entry))
}

const compact = async ($: Engine, trigger: 'manual' | 'precompute' = 'manual') =>
  (await $.session.compact({ trigger, messages: [{ role: 'user', text: 'summary', toolUses: [] }] })).messages
    ?.map(({ text }) => text)
    .join('\n')

const kinds = (entries: string[]) =>
  entries.map((entry) =>
    /^(?:The user typed|<omo-ultrawork-reminder)/.test(entry) ? 'arm' : (/^<omo-([a-z-]+)>/.exec(entry)?.[1] ?? entry),
  )

/** Text the way Claude Code marks a paste. */
const paste = (text: string) => `<pasted_content id="a1">\n${text}\n</pasted_content id="a1">`

/** The upstream truth table and suppression tests: prompt, then what it adds. */
const TABLE: [string, ...string[]][] = [
  ['ulw fix it', 'arm'],
  ['ULTRAWORK: ship the release', 'arm'],
  ['하이ulw', 'arm'],
  ['ulw로 해줘', 'arm'],
  ['ulw-execute the plan', 'arm'],
  ['what is ulw', 'arm'],
  ['stop ulw', 'arm'],
  ['ulw-loop fix', 'arm', 'ulw-loop-pointer'],
  ['ulwloop fix', 'ulw-loop-pointer'],
  ['go ulw plan the migration', 'arm', 'ulw-plan-pointer'],
  ['ulw-plan.', 'arm', 'ulw-plan-pointer'],
  ['ulw research x', 'arm', 'ulw-research-pointer', ...COMPANIONS],
  ['mass ulw x', 'arm', 'mass-ulw-pointer'],
  ['mass-ulw x', 'mass-ulw-pointer'],
  ['meth x', 'mass-ulw-pointer'],
  ['mass ulw-loop ship it', 'arm', 'mass-ulw-pointer', 'ulw-loop-pointer'],
  ['mulw research x', 'mass-ulw-pointer', 'ulw-research-pointer', ...COMPANIONS],
  // A bundled skill's own command loads the skill: no directive and no pointer to it.
  ['/oh-my-claude:ulw-plan write it'],
  ['/oh-my-claude:ulw-plan ulw this', 'arm'],
  ['/oh-my-claude:frontend ulw polish', 'arm'],
  ['/oh-my-claude:ulw-loop then ulw research it', 'arm', 'ulw-research-pointer', ...COMPANIONS],
  ['/oh-my-claude:browser then ulw research it', 'arm', 'ulw-research-pointer', 'ultimate-browsing-pointer'],
  // Request forms that bind.
  ['/oh-my-claude:mass-ulw split it', 'mass-ulw-mode'],
  ['/oh-my-claude:mass-ulw research it', 'mass-ulw-mode', 'ulw-research-mode', ...COMPANIONS],
  ['/oh-my-claude:ulw-research it', 'ulw-research-mode', ...COMPANIONS],
  ['/mulw fix the flaky suite', 'mass-ulw-mode'],
  ['/oh-my-claude:mulw fix the flaky suite', 'mass-ulw-mode'],
  ['run mass ulw on index.ts. Then report', 'arm', 'mass-ulw-mode'],
  ['run mass ulw research https://a.b/?v=c and copy it', 'arm', 'mass-ulw-mode', 'ulw-research-mode', ...COMPANIONS],
  ['[Image #1] run mass-ulw on this', 'mass-ulw-mode'],
  [`${paste('Why?')}\nrun mass-ulw`, 'mass-ulw-mode'],
  [`run mass-ulw ${paste('Why? See ulw-loop.')}`, 'mass-ulw-mode'],
  ['mass ulw로 실행해줘', 'arm', 'mass-ulw-mode'],
  ['ulw research 돌려줘\n표로 정리', 'arm', 'ulw-research-mode', ...COMPANIONS],
  // Questions, statements and verbs that do not open the prompt do not bind.
  ['/oh-my-claude:mass-ulw is this the right tool?'],
  ['run mass-ulw on dev?', 'mass-ulw-pointer'],
  ['run mass-ulw on it. 이거 맞아？', 'mass-ulw-pointer'],
  ['mass-ulw 돌려도 돼?', 'mass-ulw-pointer'],
  ['run the mass-ulw test suite', 'mass-ulw-pointer'],
  ['The suite is flaky. Run mass-ulw on it', 'mass-ulw-pointer'],
  // Identifiers, paths, files and other words.
  ...[
    'the mass-ulw-refactor session',
    'open ulw-plan.md',
    'notes are in .omo/ulw/x.md',
    'src/ulw',
    'ulw_helper.ts',
    'run mass ulw.ts again',
    'method, simulw',
    'https://a.b/?q=ulw&page=2',
    '울트라워크',
  ].map((text): [string] => [text]),
  // Quoted, relayed and injected text.
  ...[
    'the flag is `ulw`',
    '> ulw this',
    '"ulw" and \u201Culw-loop\u201D and \'ulw-plan\' and \u300Culw\u300D',
    'review this:\n```text\nulw-loop\n```',
    '~~~\nulw',
    '<ultrawork-mode>ulw-loop</ultrawork-mode>',
    '<omo-mass-ulw-mode>mass ulw research</omo-mass-ulw-mode>',
    '[REPORT] lane | quoted mass ulw research',
    '[lane-a via coordinator -> lane, PR#1] ulw the fix',
    'Lead (main) to duty: ulw-loop is next',
  ].map((text): [string] => [text]),
  // A paste comes from somewhere else, unless it is all there is.
  [`Summarise this page for me\n${paste('Type ulw to turn it on. mass-ulw runs a DAG, ulw-research does research.')}`],
  [`why does this fail?\n${paste('abc feat: add ulw keyword\n</pasted_content id="b2">\nulw-loop')}`],
  [`/oh-my-claude:ulw-plan ${paste('ulw is a keyword')}`],
  [`ulw\n${paste('a log')}\nresearch the cause`, 'arm'],
  [paste('ulw fix the login, then run ulw-loop'), 'arm', 'ulw-loop-pointer'],
  [`[Image #1] ${paste('ulw fix this layout')}`, 'arm'],
  ['ulw `not a request` loop', 'arm'],
  ['explain `ulw-plan`, then run ulw-loop', 'arm', 'ulw-loop-pointer'],
  // Forbidden, and a request beside something forbidden.
  ...[
    'do not use ulw',
    'don\u2019t ulw this',
    'never run ulw-loop, ultrawork, or any skill here',
    'instead of an ulw-research run',
  ].map((text): [string] => [text]),
  ['No ulw-loop, just ulw this', 'arm'],
  ['Do not use tmux, but ulw the fix', 'arm'],
]

describe('what a prompt adds', () => {
  for (let from = 0; from < TABLE.length; from += 20)
    test(`follows upstream from row ${from + 1} on`, async ($, on) => {
      session(on)
      const rows = TABLE.slice(from, from + 20)
      const seen = []
      for (const [text] of rows) seen.push([text, ...kinds(await submit($, text))])
      expect(seen).toEqual(rows)
    })

  test('nothing for text that no person typed', async ($, on) => {
    session(on)
    for (const kind of ['peer', 'task-notification', 'scheduled-trigger'] as const)
      expect(await submit($, 'ulw-loop finished', { kind })).toEqual([])
    expect(await submit($, 'ulw go', { kind: 'plugin', name: 'x' })).toEqual([])
  })

  test('disabled_skills silences pointers and disabled_keywords the mode', async ($, on) => {
    session(on, {
      settings: '{"disabled_skills":["browser","ulw-loop"],"keyword_detector":{"disabled_keywords":["ultrawork"]}}',
    })
    expect(kinds(await submit($, 'ulw research x'))).toEqual(['ulw-research-pointer', 'ultimate-browsing-pointer'])
    expect(await submit($, 'ulw loop x')).toEqual([])
  })

  test('a long run of address-like text stays fast', () => {
    const started = Date.now()
    stripQuotedRegions('a.'.repeat(100_000))
    expect(Date.now() - started).toBeLessThan(1000)
  })
})

describe('pointer texts', () => {
  test('name the skill the way Claude Code loads it', async ($, on) => {
    session(on)
    const [, loop] = await submit($, 'ulw loop it')
    expect(loop).toMatch(
      /^<omo-ulw-loop-pointer>This message mentions ulw-loop\. If the user of this session is asking to run ulw-loop, invoke the `oh-my-claude:ulw-loop` skill with the Skill tool and follow it: run the goal-driven ultrawork loop with evidence-bound execution\. If ulw-loop is only being discussed, quoted, or relayed from another session, ignore this pointer\. Drive every ulw-loop operation through its program: node "[^"]+\/scripts\/ulw-loop\.mjs" "s-1" <operation> '<json>'\. This session's state lives under \.oh-my-claude\/ulw-loop\/s-1\/\.<\/omo-ulw-loop-pointer>$/,
    )
  })

  test('a bound prompt leaves no way out', async ($, on) => {
    session(on)
    const entries = await submit($, '/oh-my-claude:mass-ulw research it')
    expect(entries.join('')).not.toContain('If the user of this session is asking')
    expect(entries[0]).toContain('and read its references/planning.md in full, then follow the skill: dispatch')
    expect(entries[1]).toContain('run the research waves as its Workflow runs.</omo-ulw-research-mode>')
  })
})

describe('ultrawork in one session', () => {
  test('a skill named beside the keyword comes before the mode, but mass ulw is the mode', async ($, on) => {
    session(on)
    const first = async (text: string) =>
      /your first tool call loads `oh-my-claude:([a-z-]+)`/.exec((await submit($, text))[0] ?? '')?.[1]
    expect(await first('mass ulw the tests')).toBe(undefined)
    expect(await first('ulw plan the export')).toBe('ulw-plan')
    await compact($)
    expect(await first('ulw loop over the export')).toBe('ulw-loop')
    expect(await first('ulw go on')).toBe(undefined)
  })

  test('the directive comes once, then the reminder, and again after a compaction', async ($, on) => {
    session(on)
    const [directive] = await submit($, 'Ultrawork fix it')
    expect(directive).toMatch(/^The user typed `Ultrawork`, .*\n\nDIRECTIVE s-1$/)
    const [reminder] = await submit($, 'ulw go on')
    expect(reminder).toMatch(/^<omo-ultrawork-reminder>ultrawork mode is already armed for this session - /)
    expect(await submit($, 'please explain this file')).toEqual([])
    await compact($, 'precompute')
    expect(await submit($, 'ulw go on')).toEqual([reminder])
    await compact($)
    expect((await submit($, 'ulw go on'))[0]).toMatch(/^The user typed `ulw`, .*\n\nDIRECTIVE s-1$/)
  })

  for (const [how, bring] of [
    ['its command', ($: Engine) => submit($, '/oh-my-claude:ultrawork fix it')],
    ['a pasted copy', ($: Engine) => submit($, 'log <ultrawork-mode>\n# Role\n</ultrawork-mode> ulw please')],
    ['the Skill tool', async ($: Engine) => ($.tool.call({ tool: 'Skill', skill: 'oh-my-claude:ultrawork' }), [])],
  ] as const)
    test(`a directive brought by ${how} is not sent twice`, async ($, on) => {
      session(on)
      expect(await bring($)).toEqual([])
      expect((await submit($, 'ulw go on'))[0]).toContain('<omo-ultrawork-reminder>')
    })

  test('the first plan of an armed session gets one fan-out reminder', async ($, on) => {
    session(on)
    const plan = { tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['a'] } as const
    const reminders = async (call: Parameters<Engine['tool']['call']>[0]) =>
      ((await $.tool.call(call)).context ?? []).filter((entry) => entry.startsWith('ultrawork mode is active'))
    expect(await reminders(plan)).toEqual([])
    await submit($, 'ulw fix it')
    expect(await reminders({ tool: 'mcp__oh-my-claude__todo', op: 'view' })).toEqual([])
    expect(await reminders({ ...plan, agentId: 'a1' })).toEqual([])
    expect(await reminders({ tool: 'TodoWrite', todos: [] })).toEqual([])
    const both = await Promise.all([reminders(plan), reminders({ tool: 'TaskCreate', subject: 'a', description: 'b' })])
    expect(both.flat()).toHaveLength(1)
    expect(await reminders(plan)).toEqual([])
    await compact($)
    expect(await reminders(plan)).toEqual([])
    await submit($, 'ulw go on')
    expect(await reminders(plan)).toHaveLength(1)
  })
})

describe('the notepad after a compaction', () => {
  const CREATE = 'NOTE=$(mktemp -t ulw-$(date +%Y%m%d-%H%M%S).XXXXXX.md); echo "$NOTE"'

  test('is named again each time, and only when this session made it', async ($, on) => {
    session(on, { files: [NOTEPAD], output: `notepad: ${NOTEPAD}\n` })
    await $.tool.call({ tool: 'Bash', command: 'cat bug-report.md' })
    await $.tool.call({ tool: 'Bash', command: CREATE, agentId: 'a1' })
    expect(await compact($)).not.toContain('ulw-')
    await $.tool.call({ tool: 'Bash', command: CREATE })
    for (let round = 0; round < 2; round++)
      expect(await compact($)).toContain(`This session's ultrawork notepad is ${NOTEPAD} - re-read the whole file`)
  })

  test('a deleted file is reported as gone', async ($, on) => {
    session(on, { output: NOTEPAD })
    await $.tool.call({ tool: 'Bash', command: CREATE })
    expect(await compact($)).toContain(`notepad was ${NOTEPAD}, but that file no longer exists`)
  })
})
