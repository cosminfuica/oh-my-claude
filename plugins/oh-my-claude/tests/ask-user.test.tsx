import type { On, RenderSurface } from 'claude-code'
import { describe, type Engine, expect, test } from 'claude-code/testing'
import type { OpenQuestion } from '../types'
import { answerText, countdown, isGate, parseQuestions } from '../hooks/ask-user'
import {
  asksModel,
  band,
  box,
  command,
  end,
  ending,
  OWN,
  pressEsc,
  promptBox,
  refusing,
  request,
  result,
  say,
  stopper,
  world,
  write,
} from './world'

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
const missed = (id: string, minutes = 30) =>
  `[Answer to question ${id}]\nThe user did not answer within ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.\nContinue the work to completion on your best judgment; do not ask this question again this turn.`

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

/** The questions that the plugin keeps. Claude Code puts them back when it takes a message back. */
function keptQuestions(on: On): { now?: OpenQuestion[]; putBack?: OpenQuestion[] | undefined } {
  const state: { now?: OpenQuestion[]; putBack?: OpenQuestion[] | undefined } = {}
  on('state.set', { plugin: 'oh-my-claude', key: 'questions' }, (_$, e, next) => {
    Object.assign(state, { now: e.value, putBack: undefined })
    return next(e)
  })
  on('state.get', { plugin: 'oh-my-claude', key: 'questions' }, async (_$, e, next) => {
    const got = await next(e)
    if (state.putBack === undefined) return got
    return { value: { value: state.putBack, version: got.value?.version ?? 0 } } as never
  })
  return state
}

const slash = async ($: Engine, args: string) =>
  $.command.run({
    command: 'answer',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 100 },
  })

const begin = async ($: Engine, inputText: string) =>
  promptBox($).edit({ origin: { kind: 'composer' }, text: '', cursor: 0, start: 0, end: 0, inputText })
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

  test('takes own words in place of the one choice, and a number in place of the words', async ($, on) => {
    const { ask, sent, clock } = session(on)
    await ask($, [LIBRARY, NAME])
    const ui = await band($)
    for (const key of ['option-2', 'back']) await ui.press({ key })
    await typeOwnWords(ui, 'moment', 'submit')
    await ui.press({ key: 'done' })
    await clock.settle()
    expect(sent()).toEqual(['[Answer to question q1]\nLibrary: moment\nUnanswered: Name'])
    await ask($, [LIBRARY])
    await typeOwnWords(ui, 'moment', 'change')
    await slash($, '1')
    await clock.advance(100)
    expect(sent()[1]).toBe('[Answer to question q2]\nLibrary: date-fns')
    await ui.unmount()
  })

  test('sends what stands in the field beside the choices that are ticked', async ($, on) => {
    const { ask, sent, clock } = session(on)
    const ui = await band($)
    const press = async (...keys: string[]) => {
      for (const key of keys) await ui.press({ key })
    }
    const ways = [
      async () => (await typeOwnWords(ui, 'and DST', 'change'), await press('option-1', 'done')),
      async () => (await press('option-1'), await typeOwnWords(ui, ' and DST ', 'submit')),
      async () => (await press('option-1'), await slash($, 'and DST')),
      async () => (await typeOwnWords(ui, 'and DST', 'change'), await slash($, '1')),
    ]
    for (const [i, act] of ways.entries()) {
      await ask($, [FEATURES])
      await act()
      await clock.advance(100)
      expect(sent()).toHaveLength(i + 1)
      expect(sent()[i]).toMatch(/\nFeatures: Timezones, and DST$/)
    }
    await ask($, [FEATURES, NAME])
    await typeOwnWords(ui, 'and DST', 'change')
    await press('option-1', 'done', 'back')
    expect((await ui.find({ type: 'Input' }))?.props.value).toBe('and DST')
    await press('option-2', 'done', 'back')
    await typeOwnWords(ui, '', 'change')
    await press('done', 'done')
    await clock.settle()
    expect(sent().at(-1)).toMatch(/\nFeatures: Timezones, Locales\nUnanswered: Name$/)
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
    // After Esc Claude Code lets nothing of a plugin into the turn that runs. The person's press on an answer starts one,
    // but to skip a question is no word on how to go on.
    for (const [key, count] of [['option-1', 1], ['skip', 0]] as const) {
      await request($)
      await ask($, [LIBRARY])
      await end($, w)
      await request($)
      await say($, w, 'use b.ts', { turnId: 't' })
      await pressEsc($)
      await request($)
      ways.length = 0
      await ui.press({ key })
      expect(ways.length).toBe(count)
    }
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

  test('is kept too when a hook refuses it after Claude Code has taken it from the command', async ($, on) => {
    const { ask, w, notes } = session(on)
    const answer = '[Answer to question q1]\nName: b.txt'
    await ask($, [NAME])
    await slash($, 'b.txt')
    await w.clock.advance(100)
    Object.assign(w, { refused: answer, reason: 'operation blocked by hook:\n[ticket.sh]: no ticket is named\n' })
    // Now it leaves the queue.
    await say($, w, answer, { origin: { kind: 'plugin', name: 'oh-my-claude', asUser: true } })
    // The answer is kept once, and nothing is kept of a message that the same hook refuses.
    w.refused = 'use b.ts'
    await say($, w, 'use b.ts')
    expect(notes).toEqual([answer])
    expect(w.logs.at(-1)).toBe('Your answer reaches the agent with your next message: operation blocked by hook')
  })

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
    const state = keptQuestions(on)
    const { ask, w, sent, clock } = session(on, ['terminal'], { askUser: { timeoutMinutes: 1 } })
    await ask($, [{ ...NAME, header: 'Approval' }])
    const ui = await band($)
    const isOpen = async () => (await ui.find({ type: 'Text', text: /^Approval - / })) !== undefined
    await message($, w, 'refused')
    expect(await isOpen()).toBe(true)
    await message($, w, 'yes, go on')
    expect(await isOpen()).toBe(false)
    for (const other of ['', 'see @yes, go on.txt ']) {
      await box($, { kind: 'engine' }, other)
      expect(await isOpen()).toBe(false)
    }
    await box($, { kind: 'engine' }, 'yes, go on\nand what I had begun')
    expect(await isOpen()).toBe(true)
    const context = await say($, w, 'yes, but later')
    expect(context).toContain(`[Answer to question q1]\n${REPLIED}`)
    const before = state.now
    await read($, context)
    await box($, { kind: 'engine' }, 'yes, but later')
    expect(await isOpen()).toBe(false)
    // Esc before the first word of the reply: Claude Code puts the question back together with the message.
    state.putBack = before
    await box($, { kind: 'engine' }, 'yes, but later')
    const again = await say($, w, 'yes, but later')
    expect(again).toContain(`[Answer to question q1]\n${REPLIED}`)
    await read($, again)
    await clock.advance(MINUTE + 100)
    expect(sent()).toEqual([])
    // It has its time again, also when the person writes no more.
    state.putBack = before
    await box($, { kind: 'engine' }, 'yes, but later')
    await clock.advance(MINUTE - 1000)
    expect(sent()).toEqual([])
    await clock.advance(1100)
    expect(sent()[0]).toContain('The user did not answer within 1 minute.')
    // Tab completes a file name in the reply to the next question.
    await say($, w, 'go on')
    await ask($, [LIBRARY])
    expect(await ui.find({ type: 'Text', text: /^Library - / })).toBeDefined()
    await begin($, 's')
    await box($, { kind: 'engine' }, 'see @notes.txt ')
    expect(await say($, w, 'see @notes.txt')).toContain(`[Answer to question q2]\n${REPLIED}`)
    await ui.unmount()
  })
})

describe('the time limit', () => {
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

  test('runs on over a message that does not answer the question', async ($, on) => {
    const { ask, w, clock, sent } = session(on)
    await ask($, [LIBRARY])
    await clock.advance(20 * MINUTE)
    await say($, w, 'what do the others use?', { wait: true })
    await clock.advance(10 * MINUTE)
    expect(sent()).toEqual([missed('q1', 30)])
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
    expect(sent()[0]).toContain('had selected: Features: Timezones, acme 2\nUnanswered: Name')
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
    await say($, w, 'go on')
    await ask($, [LIBRARY])
    await clock.advance(30 * MINUTE + 100)
    await say($, w, 'use dayjs', { turnId: 't' })
    await end($, w, '', { reason: 'aborted', isAborted: true })
    await ask($, [LIBRARY])
    await clock.advance(30 * MINUTE + 100)
    expect(sent()).toEqual([missed('q2'), missed('q3')])
  })

  test('starts none after a no, and does not end the wait for the person', { plugins: [stopper] }, async ($, on) => {
    const { ask, sent, notes, clock, w } = session(on)
    refusing(on)
    await $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['Write', 'Check'] })
    await request($)
    await ask($, [LIBRARY])
    await write($, w)
    await end($, w)
    await result($, w)
    await clock.advance(30 * MINUTE + 100)
    expect(notes).toEqual([missed('q1')])
    await result($, w)
    expect(sent()).toEqual([])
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

  test('a question that a rewind brings back holds back the list, and has its full time again', async ($, on) => {
    const state = keptQuestions(on)
    const { ask, w, clock, sent } = session(on, ['terminal'], { askUser: { timeoutMinutes: 2 } })
    await say($, w, 'go')
    await plan($)
    await ask($, [LIBRARY])
    await ask($, [NAME])
    const before = state.now
    await slash($, '1')
    await clock.advance(MINUTE)
    await request($)
    // One of them is over by then, and one still runs.
    state.putBack = before
    await say($, w, 'and what else')
    await request($)
    expect(await end($, w)).toBe(undefined)
    await clock.advance(1.5 * MINUTE)
    expect(sent()).toHaveLength(1)
    await clock.advance(MINUTE)
    expect(sent().slice(1)).toEqual([missed('q1', 2), missed('q2', 2)])
  })

  test('one that /resume brings back holds it back too, and its time runs', async ($, on) => {
    const state = keptQuestions(on)
    const { ask, w, clock, sent } = session(on, ['terminal'], { askUser: { timeoutMinutes: 2 } })
    await say($, w, 'go')
    await plan($)
    await ask($, [LIBRARY])
    const before = state.now
    // Another conversation stands in its place for a while.
    state.putBack = []
    await say($, w, 'hello')
    state.putBack = before
    await say($, w, 'and what else')
    await request($)
    expect(await end($, w)).toBe(undefined)
    await clock.advance(2 * MINUTE)
    expect(sent()).toHaveLength(1)
    expect(sent()[0]).toContain('The user did not answer within 2 minutes.')
  })

  test('an answer after a no sets the work going again', { plugins: [stopper] }, async ($, on) => {
    const { ask, w, clock } = session(on)
    refusing(on)
    await request($)
    await plan($)
    await ask($, [LIBRARY])
    await write($, w)
    await end($, w)
    await slash($, '1')
    await clock.advance(100)
    await request($)
    expect((await end($, w))?.text).toContain('Continue the open todo work')
  })

  const status = async ($: Engine) =>
    JSON.parse(String((await $.tool.call({ tool: 'mcp__oh-my-claude__get_goal' })).result)).goal.status

  test('an answer wakes a goal that a no stopped, and a question that is skipped does not', { plugins: [stopper] }, async ($, on) => {
    const { ask, w, clock, sent, notes } = session(on)
    refusing(on)
    await request($)
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'ship' })
    await ask($, [LIBRARY])
    await ask($, [NAME])
    await write($, w)
    await end($, w)
    await slash($, 'skip')
    await clock.advance(100)
    expect([await status($), sent()]).toEqual(['paused', []])
    expect(notes).toEqual(['[Answer to question q1]\nThe user dismissed the question.'])
    expect(w.logs.at(-1)).toBe('That you skipped a question reaches the agent with your next message: nothing starts by itself until then')
    expect(await result($, w)).toBe(undefined)
    await slash($, 'acme')
    await clock.advance(100)
    expect(await status($)).toBe('active')
    await request($)
    expect((await end($, w))?.text).toBe('Continue working toward the active goal.')
  })

  test('to skip a question that decides about an action does not wake the goal, whatever is ticked', { plugins: [stopper] }, async ($, on) => {
    const { ask, w, clock, sent } = session(on)
    refusing(on)
    await request($)
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'ship' })
    await ask($, [FEATURES], { required: true })
    await write($, w)
    await end($, w)
    const ui = await band($)
    await ui.press({ key: 'option-1' })
    await ui.press({ key: 'skip' })
    await clock.advance(100)
    expect([await status($), sent()]).toEqual(['paused', []])
    await ui.unmount()
  })

  test('a question that is skipped after a no is told in a turn that runs anyway', { plugins: [stopper] }, async ($, on) => {
    const { ask, w, clock, sent } = session(on)
    refusing(on)
    await request($)
    await ask($, [LIBRARY])
    await write($, w)
    await end($, w)
    await say($, w, 'An agent has finished.', { origin: { kind: 'task-notification' } })
    await request($)
    await slash($, 'skip')
    await clock.advance(100)
    expect(sent()).toEqual(['[Answer to question q1]\nThe user dismissed the question.'])
  })

  test('to answer part of a question and skip the rest is how to go on', { plugins: [stopper] }, async ($, on) => {
    const { ask, w, clock, sent } = session(on)
    refusing(on)
    await request($)
    await plan($)
    await ask($, [LIBRARY, NAME])
    await write($, w)
    await end($, w)
    await slash($, '1')
    await slash($, 'skip')
    await clock.advance(100)
    expect(sent()[0]).toContain('The user cancelled the question after answering part of it.\nLibrary: date-fns')
    await request($)
    expect((await end($, w))?.text).toContain('Continue the open todo work')
  })

  test('an answer begins its turn, also when a late text of the plugin has joined it in the queue', async ($, on) => {
    const { ask, w, clock } = session(on)
    const ended = ending(on)
    await ask($, [LIBRARY])
    await request($)
    await slash($, '1')
    await clock.advance(100)
    await command($, 'stop-continuation')
    // Claude Code names only the last text that a turn begins with.
    expect(await asksModel($, w, OWN, 'both')).toBe(true)
    expect(await asksModel($, w, OWN, 'late')).toBe(false)
    expect(ended).toEqual(['late'])
  })

  const PASTE = '<pasted_content id="1">\nb.ts\n</pasted_content>'
  for (const [what, words, pasted, shown] of [
    ['message', 'use b.ts', '', 'use b.ts'],
    ['long paste', `see ${PASTE} please`, 'see [Pasted text #1 +11 lines]', 'see [Pasted text #1 +11 lines] please'],
    ['long line', PASTE, '[Pasted text #1]', '[Pasted text #1]'],
  ] as const)
    test(`a ${what} typed over the turn counts for nothing once it was taken back`, { plugins: [stopper] }, async ($, on) => {
      const { w } = session(on)
      refusing(on)
      await plan($)
      const typeOver = async () => {
        await request($)
        await box($, { kind: 'engine' }, pasted)
        await say($, w, words, { turnId: 't' })
        await box($, { kind: 'engine' }, shown)
      }
      await typeOver()
      expect((await end($, w))?.text).toContain('Continue the open todo work')
      await typeOver()
      await write($, w)
      await end($, w)
      expect(await result($, w)).toBe(undefined)
    })

  for (const [words, other] of [
    ['use b.ts', '[Pasted text #1 +11 lines]'],
    [PASTE, '[Pasted text #10 +11 lines]'],
    // Tab has completed a file name.
    ['ok', 'look at @notebooks.txt '],
    // The message is an image without a word.
    ['', 'look at\n\n@notebooks.txt '],
  ] as const)
    test(`a text that is not the message takes none back: "${words}"`, async ($, on) => {
      const { w } = session(on)
      await plan($)
      await request($)
      await box($, { kind: 'engine' }, '[Pasted text #1 +11 lines]')
      await say($, w, words, { turnId: 't' })
      await box($, { kind: 'engine' }, other)
      expect(await end($, w)).toBe(undefined)
    })

  for (const isEsc of [true, false])
    test(`${isEsc ? 'Esc' : 'another plugin'} that stops the turn that asked takes the question back`, async ($, on) => {
      const { ask, w, clock, sent, notes } = session(on)
      await request($)
      await ask($, [LIBRARY])
      await end($, w)
      await request($)
      await ask($, [NAME])
      await request($)
      await ask($, [FEATURES])
      if (isEsc) await pressEsc($)
      await end($, w, '', { reason: 'aborted', isAborted: true })
      expect((await slash($, '')).text).toContain('Library - ')
      expect((await slash($, '')).text).not.toMatch(/Name|Features/)
      await clock.advance(30 * MINUTE)
      expect([sent(), notes]).toEqual([[], [missed('q1')]])
    })

  test('a question that Esc took back holds up no goal', async ($, on) => {
    const { ask, w } = session(on)
    on('ui.toast', () => ({ value: undefined }))
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
    await request($)
    await ask($, [LIBRARY])
    await pressEsc($)
    await end($, w, '', { reason: 'aborted', isAborted: true })
    // Nothing of a `!` command but its output reaches the plugin.
    await asksModel($, w, '<bash-stdout>done</bash-stdout><bash-stderr></bash-stderr>', 'bash')
    expect(await end($, w, 'Read.', { turnId: 'bash' })).toBeDefined()
  })
})
