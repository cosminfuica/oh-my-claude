import { update } from 'claude-code'
import type {
  CommandRunInput,
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  Next,
  PromptAttachmentInput,
  PromptChangeInput,
  PromptEditInput,
  PromptSubmitInput,
  RenderElement,
  RenderInput,
  Timer,
  ToolCallInput,
  ToolSpec,
  TurnCompleteInput,
} from 'claude-code'
import type { OpenQuestion } from '../types'
import { type Config, loadConfig } from './config'
import { wakeGoal } from './goal'
import { printable } from './panel-rows'
import { errorText, isBackIn, isHuman } from './shared'
import { noteAsk, noteQuestion, noteQuestions, type QuestionEnd, sendAnswer } from './turns'

const HEADER_LENGTH = 12
const MINUTE = 60_000
/** However often the person comes back to a question, it ends after two hours. */
const HARD_LIMIT_MS = 120 * MINUTE

export const ASK_TOOLS: readonly ToolSpec[] = [
  {
    name: 'ask_user_question',
    description:
      "Ask the user one to four concise questions and keep working: the questions stay open above the prompt, and the answer arrives later as a user message. When the work has to pause until the user answers, use AskUserQuestion instead. Without an answer a question times out after 30 idle minutes by default, where any user activity on the question restarts the idle clock, up to a 2-hour cap. Use it only when the answer materially changes the work; if it returns no answers, continue with best judgment instead of asking again, unless you set required true because the answer decides whether you take an action: then no answer means do not take it. Never use it for permission requests; ask those directly in your message. When the user's instructions (in the conversation or their instruction files) say not to ask, or not to ask with choices, do not call it: take the safe default, keep working, and say what you chose. Unavailable to subagents. Users will always be able to type a free-text answer; do not add an Other option.",
    inputSchema: {
      type: 'object',
      properties: {
        questions: {
          type: 'array',
          minItems: 1,
          maxItems: 4,
          description: 'Questions to ask the user (1-4 questions)',
          items: {
            type: 'object',
            properties: {
              question: {
                type: 'string',
                minLength: 1,
                description:
                  'The complete question to ask the user. Should be clear, specific, and end with a question mark. Example: "Which library should we use for date formatting?" If multiSelect is true, phrase it accordingly, e.g. "Which features do you want to enable?"',
              },
              header: {
                type: 'string',
                minLength: 1,
                maxLength: HEADER_LENGTH,
                description:
                  'Very short label displayed as a chip/tag (max 12 chars). Examples: "Auth method", "Library", "Approach".',
              },
              options: {
                type: 'array',
                minItems: 2,
                maxItems: 4,
                description:
                  'The available choices for this question. Must have 2-4 options. Each option should be a distinct, mutually exclusive choice (unless multiSelect is enabled). There should be no Other option, that will be provided automatically. Leave it out for a question the user answers in their own words.',
                items: {
                  type: 'object',
                  properties: {
                    label: {
                      type: 'string',
                      description:
                        'The display text for this option that the user will see and select. Should be concise (1-5 words) and clearly describe the choice.',
                    },
                    description: {
                      type: 'string',
                      description:
                        'Explanation of what this option means or what will happen if chosen. Useful for providing context about trade-offs or implications.',
                    },
                  },
                  required: ['label'],
                },
              },
              multiSelect: {
                type: 'boolean',
                description:
                  'Set to true to allow the user to select multiple options instead of just one. Use when choices are not mutually exclusive.',
              },
            },
            required: ['question', 'header', 'multiSelect'],
          },
        },
        required: {
          type: 'boolean',
          description:
            'Set true when the answer decides whether you take an action (for example, which of two irreversible paths to take, or whether to proceed): with no answer, that action is not taken.',
        },
      },
      required: ['questions'],
    },
    isDeferred: false,
  },
]

export const ASK_COMMANDS: readonly CommandSpec[] = [
  {
    name: 'answer',
    description: 'Answer the open question, or skip it',
    argumentHint: '<text or number> | skip',
    immediate: true,
  },
]

const QUESTIONS = { plugin: 'oh-my-claude', key: 'questions' } as const

const GATED = 'No answer: do not take the action it gates. Keep that action pending and end the turn.'
const REASK = 'The user did not answer the previous question this turn; continue without asking again.'
const REASK_REQUIRED = `The user did not answer the previous question this turn, so this one gets no answer either. ${GATED}`

const JUDGE = '; decide on best judgment.'

type Questions = OpenQuestion['questions']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const trimmed = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** The questions of a call. Throws omo's reason when they cannot be shown. */
export function parseQuestions(input: unknown): Questions {
  if (!Array.isArray(input) || input.length < 1 || input.length > 4)
    throw new Error('questions must contain 1 to 4 items')
  return input.map((one) => {
    if (!isRecord(one)) throw new Error('each question must be an object')
    const header = trimmed(one.header)
    if (header === '') throw new Error('header must be non-empty')
    if (header.length > HEADER_LENGTH) throw new Error('header must be 12 or fewer characters')
    const question = trimmed(one.question)
    if (question === '') throw new Error('question must be non-empty')
    const { options = [], multiSelect } = one
    if (!Array.isArray(options)) throw new Error('options must be an array')
    if (one.options !== undefined && (options.length < 2 || options.length > 4))
      throw new Error('options must contain 2 to 4 items when present')
    const choices = options.map((option) => {
      if (!isRecord(option)) throw new Error('each option must be an object')
      const label = trimmed(option.label)
      if (label === '') throw new Error('option label must be non-empty')
      const description = trimmed(option.description)
      return description === '' ? { label } : { label, description }
    })
    if (typeof multiSelect !== 'boolean') throw new Error('multiSelect is required')
    return { header, question, options: choices, multiSelect }
  })
}

/** Whether a question asks for an approval, by the headers omo's skills give it or by a choice that says so. */
export const isGate = (questions: Questions): boolean =>
  questions.some(
    ({ header, options }) =>
      /^(?:approval|authori[sz]e|승인|권한)$/i.test(header) ||
      options.some(({ label }) => /^(?:approve|authori[sz]e)(?![a-z])/i.test(label)),
  )

const frame = (id: string): string => `[Answer to question ${id}]`

/** What stands in the field answers the question asked now, beside its ticks where it takes several choices. */
const given = ({ questions, answers, at, typed }: OpenQuestion): string[][] => {
  const own = typed.trim()
  if (own === '') return answers
  return answers.with(at, [...(questions[at]?.multiSelect ? (answers[at] ?? []) : []), own])
}

/**
 * What the model reads once a question is over.
 * shortcut: omo puts words the person typed into a block of their own, split them off when a prompt can hold blocks.
 */
export function answerText(one: OpenQuestion, end: 'answered' | 'typed' | 'skipped' | 'late', now: number): string {
  const answers = given(one).map((texts, i) => ({ header: one.questions[i]?.header, text: texts.join(', ') }))
  const lines = answers.filter(({ text }) => text !== '').map(({ header, text }) => `${header}: ${text}`)
  const open = answers.filter(({ text }) => text === '').map(({ header }) => header)
  const rest = open.length > 0 ? [`Unanswered: ${open.join(', ')}`] : []
  const minutes = Math.round((now - one.askedAt) / MINUTE)
  const reason =
    end === 'late'
      ? `The user did not answer within ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
      : 'The user dismissed the question.'
  const selected = (intro: string) => (lines.length === 1 ? [`${intro} ${lines[0]}`] : [intro, ...lines])
  const body = () => {
    if (end === 'answered') return [...lines, ...rest]
    if (end === 'typed') return ['The user responded: (see their message)', ...lines, ...rest]
    if (one.required) {
      const intro = 'Before going idle the user had selected (not an answer):'
      return [reason, ...(lines.length > 0 ? selected(intro) : []), GATED]
    }
    if (end === 'late') {
      const so = lines.length > 0 ? [...selected('Before going idle the user had selected:'), ...rest] : []
      const goOn = 'Continue the work to completion on your best judgment; do not ask this question again this turn.'
      return [reason, ...so, goOn]
    }
    if (lines.length === 0) return [reason]
    return ['The user cancelled the question after answering part of it.', ...lines, ...rest]
  }
  return [frame(one.id), ...body()].join('\n')
}

async function openQuestions($: EngineInterface): Promise<OpenQuestion[]> {
  return ((await $.state.get(QUESTIONS)).value ?? []).filter(({ id }) => !repliesInFlight.has(id))
}

export const isAskOn = ({ disabled_components, askUser }: Config): boolean =>
  askUser.enabled && !disabled_components.includes('ask-user')

/** The question the band shows. A question that ends gives way to the oldest. */
let shown: string | undefined
/** The questions whose time runs. One that a restart brought back waits until the work goes on. */
const running = new Set<string>()
let timer: Timer | undefined
let replyable: string | undefined
/** The question that was on screen when the person began to type: what they send answers that one. */
let replyTo: string | undefined
const repliesInFlight = new Map<string, string>()
/** The last reply that Claude has read, and its question. */
let lastReply: { id: string; text: string } | undefined
/** The field that is drawn. It loses what is typed when its value changes, so it keeps the one it began with. */
let field: { readonly key: string; readonly value: string } | undefined
/** A question ran out of time in this turn: then there is nobody to ask again. */
let isLate = false

const shownOf = (open: readonly OpenQuestion[]): OpenQuestion | undefined =>
  open.find(({ id }) => id === shown) ?? open[0]

/** A question that is over leaves the list and is answered, so it ends only once. */
async function change(
  $: EngineInterface,
  id: string,
  step: (one: OpenQuestion) => OpenQuestion,
  isOver: (one: OpenQuestion) => boolean,
): Promise<OpenQuestion | undefined> {
  const now = await $.clock.now()
  const over: OpenQuestion[] = []
  await update(
    $,
    QUESTIONS,
    (open = []) => {
      over.length = 0
      return open.flatMap((one) => {
        if (one.id !== id) return [one]
        const next = step(one)
        if (isOver(next)) {
          over.push(next)
          return []
        }
        const deadline = Math.min(now + one.idleMs, one.askedAt + HARD_LIMIT_MS)
        return [next === one ? one : { ...next, deadline }]
      })
    },
    { lasts: 'transcript' },
  )
  // A rewind or /resume can bring it back later. It then gets its full time again.
  if (over.length > 0) running.delete(id)
  await wait($)
  return over[0]
}

/**
 * Leaves question number `at` of a call for the one at `to`. `answer` is a list of choices or the person's own words,
 * else what they gave so far counts. Past the last question, all answers go to the model.
 */
async function go($: EngineInterface, id: string, at: number, to: number, answer?: string[] | string): Promise<void> {
  const step = (one: OpenQuestion) => {
    // A second press of a key must not answer the next question.
    if (one.at !== at) return one
    // Where one choice counts it takes the place of what stands in the field.
    const kept = one.questions[at]?.multiSelect ? one.typed : ''
    const answers = Array.isArray(answer)
      ? given({ ...one, answers: one.answers.with(at, answer), typed: kept })
      : given({ ...one, typed: answer ?? one.typed })
    const isChoice = (text: string) => one.questions[to]?.options.some(({ label }) => label === text)
    const typed = answers[to]?.find((text) => !isChoice(text)) ?? ''
    return { ...one, answers: answers.map((texts, i) => (i === to ? texts.filter(isChoice) : texts)), at: to, typed }
  }
  const over = await change($, id, step, (one) => one.at === one.questions.length)
  if (over !== undefined) finish($, answerText(over, 'answered', 0), 'answered')
}

async function skip($: EngineInterface, id: string): Promise<void> {
  const over = await change($, id, (one) => one, () => true)
  if (over === undefined) return
  // What is ticked in a question that decides about an action is no answer until it is sent.
  const hasAnswers = !over.required && given(over).some((texts) => texts.length > 0)
  finish($, answerText(over, 'skipped', 0), hasAnswers ? 'answered' : 'skipped')
}

/** Not awaited by its callers: it settles only once the model gets the answer. */
function finish($: EngineInterface, text: string, end: QuestionEnd): void {
  sendAnswer($, text, end).catch((error) => $.ui.log(`answer not sent: ${errorText(error)}\n${text}`))
  if (end === 'answered') wakeGoal($).catch((error) => $.ui.log(`goal: ${errorText(error)}`, { to: 'debug' }))
}

/** Gives a question its full time again. */
export const askedAnew = (one: OpenQuestion, now: number): OpenQuestion => ({
  ...one,
  askedAt: now,
  deadline: now + one.idleMs,
})

/** Lets the open questions run with their full time, because one of them stood still. */
async function renew($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  await update($, QUESTIONS, (open = []) => open.map((one) => askedAnew(one, now)), { lasts: 'transcript' })
  for (const { id } of await openQuestions($)) running.add(id)
  await wait($)
}

/** Waits for the next change of the countdown: it shows minutes, and seconds for the last five of them. */
async function wait($: EngineInterface): Promise<void> {
  const open = (await openQuestions($)).filter(({ id }) => running.has(id))
  const left = Math.min(...open.map(({ deadline }) => deadline)) - (await $.clock.now())
  noteQuestions(open.length)
  timer?.cancel()
  timer = undefined
  if (open.length === 0) return
  timer = $.clock.after(Math.max(0, Math.min(left, left > 5 * MINUTE ? MINUTE : 1000)), () => {
    tick($).catch((error) => $.ui.log(`ask-user: ${errorText(error)}`, { to: 'debug' }))
  })
}

async function tick($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  for (const { id, deadline } of await openQuestions($)) {
    if (deadline > now || !running.has(id)) continue
    const over = await change($, id, (one) => one, (one) => one.deadline <= now)
    if (over === undefined || !isAskOn((await loadConfig($)).config)) continue
    isLate = true
    finish($, answerText(over, 'late', now), 'late')
  }
  $.ui.invalidate('ui.render')
  await wait($)
}

export async function askTool(
  $: EngineInterface,
  e: ToolCallInput,
  config: Config,
): Promise<{ result: string } | { deny: string }> {
  const input: Record<string, unknown> = { ...e }
  let questions: Questions
  try {
    questions = parseQuestions(input.questions)
    if (input.required !== undefined && typeof input.required !== 'boolean')
      throw new Error('required must be a boolean when present')
  } catch (error) {
    return { deny: errorText(error) }
  }
  const required = input.required === true || isGate(questions)
  if (e.agentId !== undefined)
    return { result: `This session has no user attached (subagent or headless)${required ? `.\n${GATED}` : JUDGE}` }
  noteAsk()
  if (isLate) return { result: required ? REASK_REQUIRED : REASK }
  if (!isAskOn(config) || (await $.session.surfaces()).length === 0) {
    const nowhere = 'This session cannot show an open question. Put it into your answer, where the user can read it'
    return { result: `${nowhere}${required ? `.\n${GATED}` : JUDGE}` }
  }

  const askedAt = await $.clock.now()
  const idleMs = Math.min(120, Math.max(1, Math.floor(config.askUser.timeoutMinutes))) * MINUTE
  const id = e.tool_use_id
  const answers = questions.map((): string[] => [])
  const deadline = askedAt + idleMs
  const one: OpenQuestion = { id, questions, required, answers, at: 0, typed: '', askedAt, idleMs, deadline }
  await update($, QUESTIONS, (open = []) => [...open, one], { lasts: 'transcript' })
  running.add(id)
  noteQuestion(id)
  await wait($)
  const [first] = questions
  if (config.askUser.bell)
    $.ui
      .notify(`${first?.header} - ${first?.question}`, { title: 'Oh My Claude', key: id })
      .catch((error) => $.ui.log(`ask-user: ${errorText(error)}`, { to: 'debug' }))
  return { result: 'Question accepted; the answer will arrive as a user message.' }
}

/** The person begins a message in the empty prompt box. */
export function askEdit({ inputText }: PromptEditInput): void {
  replyTo = /^[^/!]/.test(inputText) ? replyable : undefined
}

/** Not typing but something else changes the prompt box: the history, a long paste, a message taken back. */
export async function askChange($: EngineInterface, { origin, text }: PromptChangeInput): Promise<void> {
  if (origin.kind === 'history') replyTo = undefined
  else if (repliesInFlight.size > 0) await askBack($, text)
  else if (/^\[Pasted text #[^\]]*\]$/.test(text)) replyTo = replyable
  else if (lastReply !== undefined && isBackIn(text, lastReply.text)) {
    // Esc before the first word of Claude's answer. Claude Code puts the question back together with the message.
    replyTo = lastReply.id
    await renew($)
  }
}

/** A message comes back to the person. The question it answers is open again, and the same words still answer it. */
export async function askBack($: EngineInterface, text: string): Promise<void> {
  for (const [id, reply] of repliesInFlight) {
    const isBack = isBackIn(text, reply)
    if (isBack) replyTo = id
    // The box shows a long paste as a placeholder, so nobody can tell which message holds it.
    if (isBack || text.includes('[Pasted text #')) repliesInFlight.delete(id)
  }
  await wait($)
  $.ui.invalidate('ui.render')
}

/**
 * A message that the person began at the terminal with a question on screen answers it, as in omo, and the model reads
 * that beside their words. A command and a prompt that is sent to wait stay what they are. A question from before a
 * restart gets its full time again.
 */
export async function askPrompt($: EngineInterface, e: PromptSubmitInput): Promise<string[]> {
  if (isHuman(e.origin)) isLate = false
  const to = replyTo
  if (e.origin.kind === 'composer') replyTo = undefined
  const open = await openQuestions($)
  if (open.length === 0 || (await $.session.surfaces()).length === 0) {
    // Another conversation may have taken the place of the one that asked.
    if (timer !== undefined) await wait($)
    return []
  }
  // Without a timer nobody looks at the clock of one that /resume has brought back.
  if (timer === undefined || open.some(({ id }) => !running.has(id))) await renew($)
  const one = open.find(({ id }) => id === to)
  if (e.origin.kind !== 'composer' || e.command !== undefined || e.wait || one === undefined) return []
  repliesInFlight.set(one.id, e.text)
  await change($, one.id, (was) => ({ ...was }), () => false)
  return [answerText(one, 'typed', 0)]
}

/** The model reads `text` beside a message. A question that the message answers is over only now. */
export async function askRead($: EngineInterface, { text }: PromptAttachmentInput): Promise<void> {
  for (const { id } of (await $.state.get(QUESTIONS)).value ?? []) {
    if (!text.includes(frame(id))) continue
    await change($, id, (one) => one, () => true)
    lastReply = { id, text: repliesInFlight.get(id) ?? '' }
    repliesInFlight.delete(id)
  }
}

/** Who stops the turn that asked wants no answer to it either. */
export async function askStopped($: EngineInterface, ids: readonly string[]): Promise<void> {
  for (const id of ids) await change($, id, (one) => one, () => true)
}

export async function askTurnEnd($: EngineInterface, e: TurnCompleteInput, dropped: readonly string[]): Promise<void> {
  if (e.agentId !== undefined) return
  isLate = false
  await askStopped($, dropped)
}

/** The time that is left, as omo shows it: minutes above five of them. */
export function countdown(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  if (seconds >= 300) return `${Math.ceil(seconds / 60)}m`
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

const timeLeft = ({ id, deadline }: OpenQuestion, now: number): string =>
  running.has(id) ? ` · ${countdown(Math.max(0, deadline - now))}` : ''

export async function answerCommand($: EngineInterface, e: CommandRunInput): Promise<CommandRunResult> {
  const say = (text: string): CommandRunResult => ({ text, isTextDisplayOnly: true })
  const open = await openQuestions($)
  const one = shownOf(open)
  if (one === undefined) return say('No question is pending.')
  const { header = '', question = '', options = [], multiSelect = false } = one.questions[one.at] ?? {}
  const args = e.args.trim()
  if (args === 'skip') {
    await skip($, one.id)
    return say('The user dismissed the question.')
  }
  if (args === '') {
    const now = await $.clock.now()
    return say(
      [
        `${header} - ${question}${timeLeft(one, now)}`,
        ...options.map(({ label, description }, i) => `  ${i + 1}. ${label}${description ? ` - ${description}` : ''}`),
        `Answer with /answer <text or ${multiSelect ? 'numbers' : 'number'}>, or dismiss it with /answer skip.`,
        ...open.filter((other) => other !== one).map((other) => `Also open: ${headers(other)}${timeLeft(other, now)}`),
      ]
        .map(printable)
        .join('\n'),
    )
  }
  const numbers = /^\d+(?:[\s,]+\d+)*$/.test(args) ? [...new Set(args.split(/[\s,]+/).map(Number))] : []
  const picks = numbers.flatMap((number) => options[number - 1]?.label ?? [])
  const isPick = picks.length > 0 && picks.length === numbers.length && (multiSelect || picks.length === 1)
  await go($, one.id, one.at, one.at + 1, isPick ? picks : args)
  return {}
}

const headers = ({ questions }: OpenQuestion): string => questions.map(({ header }) => header).join(', ')

/** Draws the open question above the prompt box. A digit in an empty prompt box presses the button with that number. */
export async function renderQuestion(
  $: EngineInterface,
  e: RenderInput<'AbovePrompt'>,
  next: Next<'ui.render', RenderInput<'AbovePrompt'>>,
): Promise<RenderElement> {
  const open = await openQuestions($)
  const one = shownOf(open)
  const at = one?.at ?? 0
  const current = one?.questions[at]
  const isShown = one !== undefined && current !== undefined && !e.props.hasSurvey
  const isTerminal = e.surface === 'terminal'
  // The first message after a restart is about the work, not about an old question.
  const takesReply = isTerminal && one !== undefined && running.has(one.id)
  if (isTerminal)
    replyable = isShown && takesReply && !e.props.isCollapsed && e.props.view.agentId === undefined ? one.id : undefined
  if (!isShown) {
    field = undefined
    return next(e)
  }
  const { Box, Button, Input, Text } = $.ui.resolve(e)
  const { header, question, options, multiSelect } = current
  const picked = one.answers[at] ?? []
  const key = `own-${one.id}-${at}`
  if (field?.key !== key) field = { key, value: one.typed }
  const isOneOfMany = one.questions.length > 1
  const unanswered = given(one).filter((texts, i) => i === at || texts.length === 0).length
  const left = one.questions.length - at - 1
  const pick = (label: string) => {
    if (!multiSelect) return go($, one.id, at, at + 1, [label])
    const toggle = (was: OpenQuestion) => {
      const ticked = options.filter((option) => (option.label === label) !== was.answers[at]?.includes(option.label))
      return { ...was, answers: was.answers.with(at, ticked.map((option) => option.label)) }
    }
    return change($, one.id, toggle, () => false)
  }
  const mark = (label: string) => {
    if (multiSelect) return `${picked.includes(label) ? '[x]' : '[ ]'} ${printable(label)}`
    return `${printable(label)}${picked.includes(label) ? ' ✓' : ''}`
  }
  const others = open.length - 1
  return (
    <Box flexDirection="column">
      <Text>
        <Text color="claude" weight="bold">
          ?
        </Text>
        {others > 0 ? ` ${open.length} questions pending` : ` Question pending (${unanswered} unanswered)`}
        <Text dimColor>{timeLeft(one, await $.clock.now())}</Text>
      </Text>
      <Text>
        <Text weight="bold">{printable(header)}</Text>
        <Text dimColor> - </Text>
        {printable(question)}
      </Text>
      {options.map(({ label, description }, i) => (
        <Button key={`option-${i + 1}`} hotkey={String(i + 1)} plain onPress={() => pick(label)}>
          {mark(label)}
          {description !== undefined && <Text dimColor>{`  ${printable(description)}`}</Text>}
        </Button>
      ))}
      {(isOneOfMany || picked.length > 0) && (
        <Button
          key="done"
          label={multiSelect && picked.length > 0 ? 'Done' : 'Next'}
          hotkey="0"
          plain
          onPress={() => go($, one.id, at, at + 1)}
        />
      )}
      <Input
        key={key}
        value={field.value}
        label="own answer"
        placeholder={isTerminal ? `ctrl+x tab, then ${options.length > 0 ? 'tab to this field' : 'type here'}` : 'type here'}
        submitLabel="answer"
        {...(options.length === 0 ? { autoFocus: true as const } : {})}
        onInput={(typed) => change($, one.id, (was) => (was.at === at ? { ...was, typed } : was), () => false)}
        onSubmit={(text) => (text.trim() === '' ? undefined : go($, one.id, at, at + 1, text))}
      />
      <Box gap={1} flexWrap="wrap">
        {at > 0 && <Button key="back" label="Back" hotkey="b" dimColor onPress={() => go($, one.id, at, at - 1)} />}
        <Button key="skip" label="Skip" hotkey="s" dimColor onPress={() => skip($, one.id)} />
        {others > 0 && (
          <Button
            key="next"
            label={`+${others} more · next question`}
            hotkey="n"
            dimColor
            onPress={() => {
              shown = open[(open.indexOf(one) + 1) % open.length]?.id
              $.ui.invalidate('ui.render')
            }}
          />
        )}
        {left > 0 && <Text dimColor>{`+${left} more question${left === 1 ? '' : 's'}`}</Text>}
        <Text dimColor>
          {takesReply
            ? `${options.length > 0 ? 'press a number or ' : ''}just type your reply · ctrl+x enter sends a message`
            : '/answer <text or number>'}
        </Text>
      </Box>
    </Box>
  )
}
