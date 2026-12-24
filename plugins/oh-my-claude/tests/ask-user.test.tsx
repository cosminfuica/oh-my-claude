import type { On, PromptChangeInput, PromptChangeOrigin, PromptEditInput, RenderSurface } from 'claude-code'
import { describe, type Engine, expect, test } from 'claude-code/testing'
import type { OpenQuestion } from '../types'
import { answerText, countdown, isGate, parseQuestions } from '../hooks/ask-user'
import { end, request, say, world } from './world'

const MINUTE = 60_000
const LIBRARY = {
  header: 'Library',
  question: 'Which date library?',
  multiSelect: false,
  options: [{ label: 'date-fns', description: 'small functions' }, { label: 'dayjs' }],
}
const FEATURES = {
  header: 'Features',
  question: 'Which features?',
  multiSelect: true,
  options: [{ label: 'Timezones' }, { label: 'Locales' }, { label: 'Durations' }],
}
const NAME = { header: 'Name', question: 'What is it called?', multiSelect: false }
const ACCEPTED = 'Question accepted; the answer will arrive as a user message.'
const GATED = 'No answer: do not take the action it gates. Keep that action pending and end the turn.'

function session(on: On, surfaces: RenderSurface[] = ['terminal'], settings?: object) {
  const w = world(on, settings ? { '.oh-my-claude/settings.jsonc': JSON.stringify(settings) } : {})
  const notes: string[] = []
  const rung: string[] = []
  on('session.surfaces', () => ({ value: surfaces }))
  on('ui.notify', (_, e) => {
    rung.push(e.text)
    return { value: { isSent: true, channel: 'terminal_bell' } }
  })
  on('prompt.edit', (_, { text, inputText }) => ({ text: text + inputText, cursor: 0 }))
  on('prompt.change', (_, { text }) => ({ text }))
  on('prompt.attachment', (_, { type, text }) => ({ type, text }))
  on('session.append', (_, e, next) => {
    const { content } = e.message
    if (e.message.type === 'user' && Array.isArray(content))
      notes.push(content.map((block) => ('text' in block ? block.text : '')).join())
    return next(e)
  })
  let calls = 0
  const ask = async ($: Engine, questions: object[], more: object = {}) =>
    $.tool.call({ tool: 'mcp__oh-my-claude__ask_user_question', tool_use_id: `q${++calls}`, questions, ...more })
  const sent = () => w.prompts.filter(({ origin }) => origin.kind === 'plugin').map(({ text }) => text)
  return { ...w, w, notes, rung, ask, sent }
}

const band = ($: Engine, surface: RenderSurface = 'terminal', isCollapsed = false) =>
  $.ui.mount({
    plugin: 'oh-my-claude',
    surface,
    component: 'AbovePrompt',
    props: {
      hasSurvey: false,
      isCollapsed,
      isWorking: false,
      maxRows: 20,
      bodyColumns: 100,
      scroll: { offset: 0, bodyRows: 20 },
      view: {},
    },
  })
const slash = async ($: Engine, args: string) =>
  $.command.run({
    command: 'answer',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 100 },
  })

/** The kit raises the events of the prompt box, but its types leave them out. */
type PromptBox = { edit(e: PromptEditInput): Promise<unknown>; change(e: PromptChangeInput): Promise<unknown> }
const promptBox = ($: Engine) => $.prompt as Engine['prompt'] & PromptBox
const begin = async ($: Engine, inputText: string) =>
  promptBox($).edit({ origin: { kind: 'composer' }, text: '', cursor: 0, start: 0, end: 0, inputText })
/** The prompt box holds another text, and not because the person typed it. */
const box = async ($: Engine, origin: PromptChangeOrigin, text: string) =>
  promptBox($).change({ origin, text, cursor: text.length })
/** The model reads what a message brought along. */
const read = async ($: Engine, text: string) =>
  $.prompt.attachment({ type: 'hook_additional_context', text, origin: { kind: 'plugin', event: 'prompt.submit' } })
async function typeOwnWords(ui: Awaited<ReturnType<typeof band>>, text: string, kind: 'change' | 'submit') {
  const field = await ui.find({ type: 'Input' })
  await ui.input({ key: String(field?.props.key ?? field?.key), text, kind })
}

describe('texts', () => {
  const one = (more: Partial<OpenQuestion> = {}): OpenQuestion => ({
    id: 'q',
    questions: parseQuestions([LIBRARY, FEATURES]),
    required: false,
    answers: [[], []],
    at: 0,
    typed: '',
    askedAt: 0,
    idleMs: 30 * MINUTE,
    deadline: 30 * MINUTE,
    ...more,
  })
  const late = (more?: Partial<OpenQuestion>) => answerText(one(more), 'late', 30 * MINUTE).split('\n').slice(1)
  const skipped = (more?: Partial<OpenQuestion>) => answerText(one(more), 'skipped', 0).split('\n').slice(1)

  test('how a question ended, in the words of omo', () => {
    expect(answerText(one({ answers: [['dayjs'], ['Timezones', 'Locales']] }), 'answered', 0)).toBe(
      '[Answer to question q]\nLibrary: dayjs\nFeatures: Timezones, Locales',
    )
    expect(answerText(one({ answers: [[], ['Locales']] }), 'answered', 0)).toBe(
      '[Answer to question q]\nFeatures: Locales\nUnanswered: Library',
    )
    const goOn = 'Continue the work to completion on your best judgment; do not ask this question again this turn.'
    expect(late()).toEqual(['The user did not answer within 30 minutes.', goOn])
    expect(late({ answers: [['dayjs'], []] })).toEqual([
      'The user did not answer within 30 minutes.',
      'Before going idle the user had selected: Library: dayjs',
      'Unanswered: Features',
      goOn,
    ])
    expect(skipped()).toEqual(['The user dismissed the question.'])
    expect(skipped({ answers: [['dayjs'], []] })).toEqual([
      'The user cancelled the question after answering part of it.',
      'Library: dayjs',
      'Unanswered: Features',
    ])
    expect(skipped({ required: true })).toEqual(['The user dismissed the question.', GATED])
    expect(late({ required: true, answers: [['dayjs'], ['Locales']] })).toEqual([
      'The user did not answer within 30 minutes.',
      'Before going idle the user had selected (not an answer):',
      'Library: dayjs',
      'Features: Locales',
      GATED,
    ])
  })

  test('a gate is told by its header or a choice, never by its question', () => {
    const gate = (header: string, label = 'Go') =>
      isGate([{ header, question: 'May I approve this?', options: [{ label }, { label: 'No' }], multiSelect: false }])
    expect(['Approval', 'authorize', '승인', '권한'].every((header) => gate(header))).toBe(true)
    expect(gate('Next step', 'Approve plan')).toBe(true)
    expect([gate('Pre-approval'), gate('권한 모델'), gate('Next', 'Approved list')]).toEqual([false, false, false])
  })

  test('the countdown shows seconds for the last five minutes', () => {
    expect([30 * MINUTE, 299_001, 299_000, 61_000, 0].map(countdown)).toEqual(['30m', '5m', '04:59', '01:01', '00:00'])
  })
})

describe('the tool', () => {
  test('refuses what it cannot show', async ($, on) => {
    const { ask, sent } = session(on)
    const option = (count: number) => Array.from({ length: count }, (_, i) => ({ label: `${i}` }))
    for (const [questions, reason] of [
      [[], 'questions must contain 1 to 4 items'],
      [[NAME, NAME, NAME, NAME, NAME], 'questions must contain 1 to 4 items'],
      [[{ ...NAME, header: ' ' }], 'header must be non-empty'],
      [[{ ...NAME, header: 'Thirteen char' }], 'header must be 12 or fewer characters'],
      [[{ ...NAME, question: '' }], 'question must be non-empty'],
      [[{ ...NAME, options: option(1) }], 'options must contain 2 to 4 items when present'],
      [[{ ...NAME, options: option(5) }], 'options must contain 2 to 4 items when present'],
      [[{ ...NAME, options: [{ label: '' }, { label: 'b' }] }], 'option label must be non-empty'],
      [[{ header: 'Name', question: 'What?' }], 'multiSelect is required'],
    ] as const)
      expect((await ask($, [...questions])).deny).toBe(reason)
    expect((await slash($, '')).text).toBe('No question is pending.')
    expect(sent()).toEqual([])
  })

  test('tells an agent, and a session without a screen, that nobody can see the question', async ($, on) => {
    const { ask, rung } = session(on, [])
    expect((await ask($, [LIBRARY], { agentId: 'a' })).result).toBe(
      'This session has no user attached (subagent or headless); decide on best judgment.',
    )
    const nowhere = 'This session cannot show an open question. Put it into your answer, where the user can read it'
    expect((await ask($, [LIBRARY])).result).toBe(`${nowhere}; decide on best judgment.`)
    expect((await ask($, [{ ...NAME, header: 'Approval' }])).result).toBe(`${nowhere}.\n${GATED}`)
    expect((await slash($, '1')).text).toBe('No question is pending.')
    expect(rung).toEqual([])
  })

  for (const settings of [{ askUser: { enabled: false } }, { disabled_components: ['ask-user'] }])
    test(`is not there with ${JSON.stringify(settings)}`, async ($, on) => {
      let isThere = false
      on('tool.register', { name: 'ask_user_question' }, (_, e, next) => {
        isThere = true
        return next(e)
      })
      const { ask } = session(on, ['terminal'], settings)
      await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
      expect(isThere).toBe(false)
      expect((await ask($, [LIBRARY])).result).not.toBe(ACCEPTED)
    })
})

describe('the band', () => {
  for (const surface of ['terminal', 'desktop'] as const)
    test(`takes choices, several choices and own words on ${surface}`, async ($, on) => {
      const { ask, sent, clock, rung } = session(on)
      expect((await ask($, [LIBRARY, FEATURES, NAME])).result).toBe(ACCEPTED)
      expect(rung).toEqual(['Library - Which date library?'])
      const ui = await band($, surface)
      const seen = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
      expect(await seen(/Question pending \(3 unanswered\) · 30m/)).toBe(true)
      expect(await seen(/^Library - Which date library\?$/)).toBe(true)
      await ui.press({ key: 'option-2' })
      expect(await seen(/^Features - Which features\?$/)).toBe(true)
      for (const key of ['option-3', 'option-1', 'option-2', 'option-2', 'done']) await ui.press({ key })
      expect(sent()).toEqual([])
      await typeOwnWords(ui, ' acme utils ', 'submit')
      await clock.settle()
      expect(sent()).toEqual(['[Answer to question q1]\nLibrary: dayjs\nFeatures: Timezones, Durations\nName: acme utils'])
      expect(await ui.find({ type: 'Button', key: 'skip' })).toBeUndefined()
      await ui.unmount()
    })

  test('goes back and on in a call with several questions', async ($, on) => {
    const { ask, sent, clock } = session(on)
    await ask($, [LIBRARY])
    const ui = await band($)
    const texts = async () => (await ui.findAll({ type: 'Button' })).map(({ text }) => text.trim())
    for (const gone of [/^Next$/, /^Back$/]) expect(await ui.find({ type: 'Button', text: gone })).toBeUndefined()
    await ui.press({ key: 'skip' })
    await ask($, [LIBRARY, FEATURES, NAME])
    expect(await ui.find({ type: 'Button', key: 'back' })).toBeUndefined()
    for (const key of ['option-2', 'option-1', 'back']) await ui.press({ key })
    expect(await texts()).toContain('dayjs ✓')
    await ui.press({ key: 'option-1' })
    expect(await texts()).toContain('[x] Timezones')
    await ui.press({ key: 'option-1' })
    await ui.press({ key: 'done' })
    expect(await ui.find({ type: 'Text', text: /Question pending \(2 unanswered\)/ })).toBeDefined()
    await typeOwnWords(ui, 'acme', 'change')
    for (const key of ['back', 'done']) await ui.press({ key })
    expect((await ui.find({ type: 'Input' }))?.props.value).toBe('acme')
    await ui.press({ key: 'done' })
    await clock.settle()
    expect(sent()[1]).toBe('[Answer to question q2]\nLibrary: date-fns\nName: acme\nUnanswered: Features')
    await ui.unmount()
  })

  test('keeps the order of several questions and moves on with a button', async ($, on) => {
    const { ask, sent, clock } = session(on)
    await ask($, [LIBRARY])
    await ask($, [NAME])
    const ui = await band($)
    expect(await ui.find({ type: 'Text', text: /2 questions pending/ })).toBeDefined()
    await ui.press({ key: 'next' })
    expect(await ui.find({ type: 'Text', text: /^Name - What is it called\?$/ })).toBeDefined()
    await typeOwnWords(ui, 'acme', 'change')
    expect((await ui.find({ type: 'Input' }))?.props.value).toBe('')
    for (const key of ['next', 'next']) await ui.press({ key })
    expect((await ui.find({ type: 'Input' }))?.props.value).toBe('acme')
    await typeOwnWords(ui, '', 'change')
    await ui.press({ key: 'skip' })
    expect(await ui.find({ type: 'Text', text: /^Library - / })).toBeDefined()
    await ui.press({ key: 'option-1' })
    await clock.settle()
    expect(sent()).toEqual([
      '[Answer to question q2]\nThe user dismissed the question.',
      '[Answer to question q1]\nLibrary: date-fns',
    ])
    await ui.unmount()
  })
})

test('/answer takes a number, several numbers, words and skip', async ($, on) => {
  const { ask, sent, clock, w } = session(on)
  for (const questions of [[LIBRARY], [FEATURES], [LIBRARY], [LIBRARY, NAME]]) await ask($, questions)
  expect((await slash($, '')).text).toBe(
    [
      'Library - Which date library? · 30m',
      '  1. date-fns - small functions',
      '  2. dayjs',
      'Answer with /answer <text or number>, or dismiss it with /answer skip.',
      'Also open: Features · 30m',
      'Also open: Library · 30m',
      'Also open: Library, Name · 30m',
    ].join('\n'),
  )
  for (const args of ['2', '1, 3', '7', '1']) await slash($, args)
  expect((await slash($, 'skip')).text).toBe('The user dismissed the question.')
  await clock.advance(100)
  expect(w.logs).toEqual([])
  expect(sent()).toEqual([
    '[Answer to question q1]\nLibrary: dayjs',
    '[Answer to question q2]\nFeatures: Timezones, Durations',
    '[Answer to question q3]\nLibrary: 7',
    '[Answer to question q4]\nThe user cancelled the question after answering part of it.\nLibrary: date-fns\nUnanswered: Name',
  ])
})

describe('the answer', () => {
  test('goes into the running turn, and starts one after it', async ($, on) => {
    const ways: unknown[] = []
    on('prompt.submit', { origin: { kind: 'plugin' } }, (_, e, next) => {
      ways.push(e.origin)
      return next(e)
    })
    const { ask, w, clock } = session(on)
    await request($)
    await ask($, [LIBRARY])
    await ask($, [LIBRARY])
    const ui = await band($)
    await ui.press({ key: 'option-1' })
    expect(ways.length).toBe(0)
    await clock.advance(100)
    expect(ways).toEqual([{ kind: 'plugin', name: 'oh-my-claude', asUser: true }])
    await end($, w)
    await ui.press({ key: 'option-1' })
    expect(ways.length).toBe(2)
    await ui.unmount()
  })

  test('is kept for the next message when no turn may start', async ($, on) => {
    on('prompt.submit', { origin: { kind: 'plugin' } }, () => ({ drop: 'a limit' }))
    const { ask, notes, logs, clock } = session(on)
    await ask($, [LIBRARY])
    await slash($, '1')
    await clock.advance(100)
    expect(notes).toEqual(['[Answer to question q1]\nLibrary: date-fns'])
    expect(logs).toEqual(['Your answer reaches the agent with your next message: a limit'])
  })

  const REPLIED = 'The user responded: (see their message)'
  const message = async ($: Engine, w: ReturnType<typeof world>, text: string, more?: object) => {
    await begin($, text)
    return say($, w, text, more)
  }

  test('is what the person types while they see the question', async ($, on) => {
    const { ask, w } = session(on)
    await ask($, [LIBRARY, NAME])
    const collapsed = await band($, 'terminal', true)
    expect(await message($, w, 'unseen')).not.toContain(REPLIED)
    await collapsed.unmount()
    const ui = await band($)
    await ui.press({ key: 'option-1' })
    expect(await message($, w, 'later', { wait: true })).not.toContain(REPLIED)
    expect(await message($, w, '/x', { command: { name: 'x', args: '' } })).not.toContain(REPLIED)
    await begin($, 'pick a short name')
    await say($, w, 'a task ended', { origin: { kind: 'task-notification' } })
    const context = await say($, w, 'pick a short name')
    expect(context).toContain(`[Answer to question q1]\n${REPLIED}\nLibrary: date-fns\nUnanswered: Name`)
    await read($, context)
    expect(await message($, w, 'more')).not.toContain(REPLIED)
    await ui.unmount()
  })

  test('is no message that began before the question was on screen', async ($, on) => {
    const { ask, w, clock } = session(on, ['terminal'], { askUser: { timeoutMinutes: 1 } })
    await begin($, 'fix the typo')
    await ask($, [LIBRARY])
    const ui = await band($)
    expect(await say($, w, 'fix the typo')).not.toContain(REPLIED)
    await begin($, 'h')
    await box($, { kind: 'history' }, 'an old prompt')
    expect(await say($, w, 'an old prompt')).not.toContain(REPLIED)
    await begin($, 'dayjs')
    await clock.advance(30_000)
    await ask($, [{ ...NAME, header: 'Approval' }])
    await clock.advance(30_100)
    expect(await ui.find({ type: 'Text', text: /^Approval - / })).toBeDefined()
    expect(await say($, w, 'dayjs')).not.toContain(REPLIED)
    await box($, { kind: 'engine' }, '[Pasted text #1 +12 lines]')
    expect(await say($, w, 'a long text')).toContain(`[Answer to question q2]\n${REPLIED}`)
    await ui.unmount()
  })

  test('comes back with a message that is refused or taken back', async ($, on) => {
    on('prompt.submit', { text: 'refused' }, () => ({ drop: 'blocked by a hook' }))
    const { ask, w, sent, clock } = session(on, ['terminal'], { askUser: { timeoutMinutes: 1 } })
    await ask($, [{ ...NAME, header: 'Approval' }])
    const ui = await band($)
    const isOpen = async () => (await ui.find({ type: 'Text', text: /^Approval - / })) !== undefined
    await message($, w, 'refused')
    expect(await isOpen()).toBe(true)
    await message($, w, 'yes, go on')
    expect(await isOpen()).toBe(false)
    await box($, { kind: 'engine' }, '')
    expect(await isOpen()).toBe(false)
    await box($, { kind: 'engine' }, 'yes, go on')
    expect(await isOpen()).toBe(true)
    const context = await say($, w, 'yes, but later')
    expect(context).toContain(`[Answer to question q1]\n${REPLIED}`)
    await read($, context)
    await box($, { kind: 'engine' }, 'yes, but later')
    expect(await isOpen()).toBe(false)
    await clock.advance(MINUTE + 100)
    expect(sent()).toEqual([])
    await ui.unmount()
  })
})

describe('the time limit', () => {
  const missed = (id: string, minutes = 30) =>
    `[Answer to question ${id}]\nThe user did not answer within ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.\nContinue the work to completion on your best judgment; do not ask this question again this turn.`

  test('ends a question after 30 idle minutes, and nothing more is asked in that turn', async ($, on) => {
    const { ask, sent, clock, w } = session(on)
    await ask($, [LIBRARY])
    await end($, w)
    await clock.advance(30 * MINUTE - 1)
    expect(sent()).toEqual([])
    await clock.advance(101)
    expect(sent()).toEqual([missed('q1')])
    const again = 'The user did not answer the previous question this turn'
    expect((await ask($, [LIBRARY])).result).toBe(`${again}; continue without asking again.`)
    expect((await ask($, [LIBRARY], { required: true })).result).toBe(
      `${again}, so this one gets no answer either. ${GATED}`,
    )
    await end($, w)
    expect((await ask($, [LIBRARY])).result).toBe(ACCEPTED)
  })

  test('starts again with each thing the person does, up to two hours', async ($, on) => {
    const { ask, sent, clock } = session(on, ['terminal'], { askUser: { timeoutMinutes: 100 } })
    await ask($, [FEATURES])
    await clock.advance(90 * MINUTE)
    const ui = await band($)
    await ui.press({ key: 'option-1' })
    await ui.unmount()
    await clock.advance(30 * MINUTE - 1)
    expect(sent()).toEqual([])
    await clock.advance(101)
    expect(sent()[0]).toContain('within 120 minutes.\nBefore going idle the user had selected: Features: Timezones')
  })

  test('starts again with each key in the field, and keeps the words', async ($, on) => {
    const { ask, sent, clock } = session(on, ['terminal'], { askUser: { timeoutMinutes: 1 } })
    await ask($, [FEATURES, NAME])
    const ui = await band($)
    await ui.press({ key: 'option-1' })
    await clock.advance(40_000)
    await typeOwnWords(ui, 'acme 2', 'change')
    await clock.advance(40_000)
    expect(sent()).toEqual([])
    await clock.advance(20_100)
    expect(sent()[0]).toContain('had selected: Features: acme 2\nUnanswered: Name')
    await ui.unmount()
  })

  test('comes from the settings, from one minute to two hours', async ($, on) => {
    const { ask, sent, clock } = session(on, ['terminal'], { askUser: { timeoutMinutes: 0, bell: false } })
    await ask($, [LIBRARY])
    await clock.advance(MINUTE + 100)
    expect(sent()[0]).toContain('The user did not answer within 1 minute.')
  })

  test('starts no turn after the person stopped the work', async ($, on) => {
    const { ask, sent, notes, clock, w } = session(on)
    await ask($, [LIBRARY])
    await end($, w)
    await request($)
    await end($, w, '', { reason: 'aborted', isAborted: true })
    await clock.advance(30 * MINUTE)
    expect(sent()).toEqual([])
    expect(notes).toEqual([missed('q1')])
  })

  test('waits after a restart until the work goes on', async ($, on) => {
    const { sent, clock, w } = session(on)
    const stored: OpenQuestion = {
      id: 'old',
      questions: parseQuestions([LIBRARY]),
      required: false,
      answers: [[]],
      at: 0,
      typed: '',
      askedAt: 0,
      idleMs: MINUTE,
      deadline: MINUTE,
    }
    on('state.get', { plugin: 'oh-my-claude', key: 'questions' }, async (_, e, next) => {
      const got = await next(e)
      return got.value?.value === undefined ? { value: { value: [stored], version: got.value?.version ?? 0 } } : got
    })
    await clock.advance(300 * MINUTE)
    expect(sent()).toEqual([])
    expect((await slash($, '')).text?.split('\n')[0]).toBe('Library - Which date library?')
    const ui = await band($)
    await begin($, 'go on')
    expect(await say($, w, 'go on')).not.toContain('Answer to question')
    await ui.unmount()
    await clock.advance(MINUTE - 1)
    expect(sent()).toEqual([])
    await clock.advance(101)
    expect(sent()).toEqual([missed('old', 1)])
  })
})

describe('the automatic turns', () => {
  const plan = ($: Engine) => $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['Write', 'Check'] })

  test('a goal waits for the answer and goes on after its turn', async ($, on) => {
    const { ask, w, clock, sent } = session(on)
    await say($, w, 'go')
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'ship' })
    await ask($, [LIBRARY])
    expect(await end($, w)).toBe(undefined)
    await slash($, '1')
    await clock.advance(100)
    expect(sent()).toEqual(['[Answer to question q1]\nLibrary: date-fns'])
    await request($)
    expect((await end($, w))?.text).toBe('Continue working toward the active goal.')
  })

  test('open todos start no turn after one that asked, and none while a question is open', async ($, on) => {
    const { ask, w, clock } = session(on)
    on('tool.call', { tool: 'AskUserQuestion' }, () => ({ result: {} }))
    await say($, w, 'go')
    await plan($)
    await ask($, [LIBRARY])
    await say($, w, 'more', { wait: true })
    expect(await end($, w)).toBe(undefined)
    expect(await end($, w)).toBe(undefined)
    await request($)
    await slash($, '1')
    await clock.advance(100)
    expect((await end($, w))?.text).toContain('Continue the open todo work')
    await request($)
    await $.tool.call({ tool: 'AskUserQuestion', questions: [] })
    expect(await end($, w)).toBe(undefined)
  })

  test('who stops the turn that asked takes the question back', async ($, on) => {
    const { ask, w, clock, sent, notes } = session(on)
    await ask($, [LIBRARY])
    await end($, w)
    await ask($, [NAME])
    await end($, w, '', { reason: 'aborted', isAborted: true })
    expect((await slash($, '')).text).toContain('Library - ')
    expect((await slash($, '')).text).not.toContain('Name')
    await clock.advance(30 * MINUTE)
    expect([sent(), notes]).toEqual([[], [missedText]])
  })
  const missedText =
    '[Answer to question q1]\nThe user did not answer within 30 minutes.\nContinue the work to completion on your best judgment; do not ask this question again this turn.'
})
