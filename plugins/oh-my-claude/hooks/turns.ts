import type {
  EngineInterface,
  PromptSubmitInput,
  SessionAppendInput,
  ToolCallInput,
  TurnCompleteInput,
  TurnStartInput,
} from 'claude-code'
import { errorText, isBackIn, isHuman } from './shared'

/** A turn the plugin starts by itself: one line the person sees, and what only the model reads. */
export type NextTurn = { shown: string; hidden: string }

type BackgroundWork = {
  readonly background_tasks?: readonly { readonly type: string }[]
  readonly session_crons?: readonly { readonly recurring: boolean }[]
}

let background: BackgroundWork = {}

/** Remembers what still runs as a turn stops. Only `classic.Stop` is told, just before the turn ends. */
export function noteBackgroundWork(e: BackgroundWork): void {
  background = e
}

/** Whether the person switched continuation off with /stop-continuation. */
export async function isStopped($: EngineInterface): Promise<boolean> {
  return (await $.state.get({ plugin: 'oh-my-claude', key: 'continuation' })).value?.stopped === true
}

/** What the person typed last, until Claude reads it or a turn begins with it. */
type Typed = {
  /** The turn that they typed it over. */
  readonly turnId: string | undefined
  readonly text: string
  /** How the prompt box showed the last long paste in it. */
  readonly paste: string
  /** The wait that it ended. It begins again when they take the words back. */
  readonly wait: Wait | undefined
}
/** How the person stopped the work. */
type Wait = 'esc' | 'no'
let typed: Typed | undefined
/** The next request has words of theirs in it. */
let hasWords = false
/** How the prompt box shows the last long paste in it. */
let boxPaste = ''

/** What is noted of the turn that runs. */
type Notes = {
  /** The model asked the person something with a tool. That is reason enough to end the turn with work left. */
  hasAsked: boolean
  /** The questions of this plugin among them. Who stops the turn wants no answer to those either. */
  questions: readonly string[]
  /** The person stopped it with a no to a call. Claude Code then waits for them, but ends the turn as an answer. */
  isRefused: boolean
  /** The loop guard ended it, and not the person. */
  isCut: boolean
}
/** The turn of the main conversation that runs, and its notes from the first request on. */
let running: string | undefined
let notes: Notes | undefined
/** The last turn that `turn.start` told of. */
let begun: TurnStartInput | undefined
/** Stands until the person says how to go on, also when a turn ran in between. */
let wait: Wait | undefined
/** An answer of theirs, or what a timer had to say, waits for a request. */
let hasAnswer = false
let hasLate = false

export const isBusy = (): boolean => running !== undefined

function note(what: Partial<Notes>): void {
  if (notes) Object.assign(notes, what)
}
export const noteAsk = (): void => note({ hasAsked: true })
export const noteQuestion = (id: string): void => note({ questions: [...(notes?.questions ?? []), id] })
export const noteGuardCut = (): void => note({ isCut: true })

/**
 * The turn that runs is over. Claude Code may tell of its end only after the next one has begun, and that says nothing
 * new then. Answers what was noted of it.
 */
function leaveTurn(): Notes | undefined {
  const left = notes
  running = notes = undefined
  return left
}

/** The person stopped a turn. What they typed over it begins the next one, unless they take it back. */
function beginWait(turnId: string): void {
  if (typed?.turnId === turnId) typed = { ...typed, wait: typed.wait ?? 'no' }
  else wait ??= 'no'
}

/** The person has said how to go on. */
export function endWait(): void {
  wait = undefined
  if (typed) typed = { ...typed, wait: undefined }
  note({ isRefused: false })
}

/** Whether nothing may start by itself until the person says how to go on. */
export const isWaiting = (): boolean => wait !== undefined

/**
 * The person presses Esc or Stop. Claude Code then starts nothing for a plugin until something that they send after it
 * begins a turn. Returns the ids of the questions that the stopped turn asked: nobody wants an answer to them any more.
 */
export function noteStop(): readonly string[] {
  const questions = leaveTurn()?.questions ?? []
  dropTurn()
  wait = 'esc'
  hasWords = false
  return questions
}

export function noteTurnStart(e: TurnStartInput): void {
  if (e.agentId !== undefined) return
  running ??= e.turnId
  begun = e
}

/** The main conversation is about to ask the model. */
export function noteStep(turnId: string): void {
  // Another one asks, so the turn before is over.
  const before = running
  if (before !== undefined && before !== turnId && leaveTurn()?.isRefused) beginWait(before)
  running = turnId
  // The model may answer again, so a no did not stop this one.
  notes = { hasAsked: false, questions: [], isCut: false, ...notes, isRefused: false }
}

/** The request goes out. What the person typed over another turn has begun this one. */
export function takeTyped(turnId: string): void {
  if (typed?.turnId !== turnId) typed = undefined
  hasWords = false
  // An answer is in before the request that takes it in. One that is still on its way waits behind this turn.
  if (answersSent === 0) hasAnswer = hasLate = false
}

/** What no person has sent begins so in the conversation. */
const NOTICE = /^<system-reminder>\n\[MESSAGE FROM NON-USER SOURCE/

/**
 * What the person typed over a turn enters it with a row of its own, just before the request that takes it in. That is
 * a later request of the turn, and the first one only after a compaction.
 */
export function noteDelivery(e: SessionAppendInput): void {
  // For an app on the Agent SDK, such as T3 Code, the row names nobody. Nor does one with a notice of Claude Code itself.
  const isNotice = e.message.content.some((block) => 'text' in block && NOTICE.test(String(block.text)))
  const isTheirs = isHuman(e.origin) || (e.origin.kind === 'unclassified' && !isNotice)
  if (e.agentId !== undefined || !isTheirs) return
  typed = undefined
  hasWords = true
}

const NO = "The user doesn't want to proceed with this tool use\\. [^)]*\\)\\. "
const NO_IN_T3_CODE = 'The user declined this tool call and said:'
const TOLD = new RegExp(
  `^(?:Error: )?(?:${NO}To tell you |${NO_IN_T3_CODE}|Your questions have been answered|User has approved )`,
)

/** A no without a word to a call stops its turn, and so does Cancel in an app on the Agent SDK. */
export function noteRefusal(e: ToolCallInput): void {
  if (e.agentId !== undefined) return
  note({ isRefused: true })
  dropTurn()
}

/** Whether the person has said with what a tool call answered how to go on. The model then does. */
export function noteAnswer(e: ToolCallInput, text = ''): boolean {
  // After Esc Claude Code does not count a choice in a dialog as something that the person sent.
  const isTold = e.agentId === undefined && wait !== 'esc' && TOLD.test(text)
  if (isTold) endWait()
  return isTold
}

/**
 * A turn ends. Answers how, for a no without a word stops it like Esc, whether the model asked something with a tool in
 * it, which questions nobody wants to answer any more, and whether an aborted turn was over before: it was called off,
 * Esc stopped it, or the next one has begun.
 */
export function noteTurnEnd(e: TurnCompleteInput): {
  end: TurnCompleteInput
  asked: boolean
  dropped: readonly string[]
  wasOver: boolean
} {
  if (e.agentId !== undefined) return { end: e, asked: false, dropped: [], wasOver: false }
  const left = running === e.turnId ? leaveTurn() : undefined
  const isAborted = e.reason === 'aborted'
  const isRefused = left?.isRefused === true
  const isStopped = isAborted && left?.isCut === false
  if (isStopped || isRefused) beginWait(e.turnId)
  return {
    end: isRefused ? { ...e, reason: 'aborted', isAborted: true } : e,
    asked: left?.hasAsked === true,
    dropped: isStopped ? left.questions : [],
    wasOver: isAborted && left === undefined,
  }
}

/** Questions the person has time to answer while the work goes on. How each one ends reaches the model by itself. */
let openQuestions = 0

export function noteQuestions(open: number): void {
  openQuestions = open
}

export const isTypedOver = (e: TurnCompleteInput): boolean => typed?.turnId === e.turnId

/** Claude Code writes into the prompt box. When it is the person's last message, they have taken it back. */
export function noteBoxText(text: string): void {
  if (typed && ((typed.paste !== '' && text.includes(typed.paste)) || isBackIn(text, typed.text))) {
    wait ??= typed.wait
    typed = undefined
  }
  boxPaste = text.match(/\[Pasted text #\d+[ \]]/g)?.at(-1) ?? ''
}

export async function isPlanMode($: EngineInterface): Promise<boolean> {
  return (await $.state.get({ plugin: 'engine', key: 'mode' })).value === 'plan'
}

/** Whether no turn may start by itself: continuation is off, or the person first wants to agree to a plan. */
export async function isHeld($: EngineInterface): Promise<boolean> {
  return (await isStopped($)) || (await isPlanMode($))
}

/**
 * The kind of each piece of work that still runs for the session and wakes it on its own. A goal and a todo list also
 * wait for a monitor or a one-time wake-up (`waits`).
 */
export async function liveWork($: EngineInterface, waits: boolean): Promise<string[]> {
  const { background_tasks: tasks = [], session_crons: crons = [] } = background
  // Agents come from the list below. It knows a teammate that only waits for a message, and the plugin's own agents,
  // such as a memory writer nobody waits for.
  const kinds = tasks
    .map(({ type }) => type)
    .filter((type) => type !== 'subagent' && type !== 'teammate' && (waits || type !== 'monitor'))
  const wakeUps = waits ? crons.filter(({ recurring }) => !recurring) : []
  const agents = (await $.agent.list()).filter(
    ({ status, spawnedBy }) =>
      (status === 'pending' || status === 'running' || status === 'waiting') && spawnedBy !== $.plugin.name,
  )
  return [...kinds, ...wakeUps.map(() => 'wake-up'), ...agents.map(() => 'agent')]
}

/**
 * Whether the main conversation answered, nobody waits for an answer, and turns may start by themselves. A goal and a
 * todo list also wait for a question the person may still answer (`waits`).
 */
export async function isOver($: EngineInterface, e: TurnCompleteInput, waits: boolean): Promise<boolean> {
  if (e.agentId !== undefined || e.reason !== 'answer' || isTypedOver(e) || isWaiting()) return false
  return answersSent === 0 && !(waits && openQuestions > 0) && !(await isHeld($))
}

export async function mayContinue($: EngineInterface, e: TurnCompleteInput, waits: boolean): Promise<boolean> {
  return (await isOver($, e, waits)) && (await liveWork($, waits)).length === 0
}

/** Ends the running turn and waits until it is over. A command it waited for goes to the background. */
export async function abortTurn($: EngineInterface): Promise<void> {
  const turnId = running
  if (turnId === undefined) return
  // Refused when the turn has just ended by itself.
  const isEnding = await $.turn.abort({ turnId }).then(
    () => true,
    () => false,
  )
  for (let tries = 0; isEnding && running === turnId && tries < 50; tries++) await $.clock.sleep(100)
}

/** Why a prompt was refused, on one line. A settings hook adds its own path and the prompt. */
const reasonOf = (drop: string): string => (drop.split('\n')[0] ?? '').replace(/[:.]$/, '')

/** An automatic prompt, and how often the person had interrupted when its turn was decided. */
type Prompt = { text: string; at: number }
/** The prompt that waits, and the one that has left the queue: its turn is the next to start. */
let queued: Prompt | undefined
let entering: Prompt | undefined
let owed: NextTurn | undefined
let interruptions = 0

/** Whether that turn waits behind another one, such as the turn of an agent's result, and has not begun. */
export const isOwed = (turn: NextTurn | undefined): boolean => turn !== undefined && turn === owed

/**
 * How often the person wrote, pressed Esc, said no or stopped continuation. A turn decided before the last time must not
 * start.
 */
export const timesInterrupted = (): number => interruptions

export type Delay = 'monitor' | 'userGrace' | 'providerRetry'
let later: { kind: Delay; timer: { cancel(): void }; restart: () => void; hide: () => void } | undefined

/** What the turn that starts by itself after a while waits for. */
export const planned = (): Delay | undefined => later?.kind

export function cancelLater(): void {
  later?.timer.cancel()
  later?.hide()
  later = undefined
}

const RECHECK_MS = 5000

/**
 * Whether a prompt sent now would have to wait, where nothing could take it back: a turn runs, a dialog is open, or
 * Claude Code compacts the conversation. It is busy then without a turn, and only an agent at work is so too.
 */
async function isOccupied($: EngineInterface): Promise<boolean> {
  if (isBusy()) return true
  const status = (await $.session.info()).state?.status
  if (status !== 'busy') return status === 'waiting'
  return !(await $.agent.list()).some(({ status }) => status === 'pending' || status === 'running')
}

/** Decides about a turn after a while, unless a prompt gets in before that. `line` stands below the prompt box so long. */
export function startLater(
  $: EngineInterface,
  kind: Delay,
  ms: number,
  decide: () => Promise<NextTurn | undefined>,
  onRefused: () => Promise<unknown>,
  line?: string,
): void {
  cancelLater()
  const show = (text: string | undefined) => line && $.ui.toast(text, { place: 'bar', key: 'later', timeoutMs: ms })
  show(line)
  const timer = $.clock.after(ms, async () => {
    const isHeldUp = await isOccupied($)
    if (later?.timer !== timer) return
    if (isHeldUp) return startLater($, kind, RECHECK_MS, decide, onRefused)
    later = undefined
    const before = interruptions
    const turn = await decide()
    if (turn === undefined || interruptions !== before) return
    // Claude Code runs none of the plugin's own `prompt.submit` hooks for a prompt that a timer sends, so what only the
    // model reads goes ahead of it.
    await $.session.append({ message: { type: 'user', content: [{ type: 'text', text: turn.hidden }] } })
    if (interruptions === before) void startTurn($, turn, onRefused)
  })
  const restart = () => startLater($, kind, ms, decide, onRefused, line)
  later = { kind, timer, restart, hide: () => show(undefined) }
}

/**
 * Starts a turn once the session is idle. One prompt waits at a time, and carries what is owed when it gets in. When
 * Claude Code refuses it, nothing goes on until the person writes (`onRefused`).
 */
export async function startTurn($: EngineInterface, turn: NextTurn, onRefused: () => Promise<unknown>): Promise<void> {
  cancelLater()
  owed = turn
  if (queued !== undefined) {
    queued.at = interruptions
    return
  }
  const prompt = { text: turn.shown, at: interruptions }
  queued = prompt
  const failed = (error: unknown) => ({ drop: errorText(error), isLost: true })
  const result = await $.prompt.submit({ text: prompt.text }).catch(failed)
  const isQueued = queued === prompt
  if (isQueued) queued = undefined
  if (result.drop === undefined) {
    // `ownTurn` has let a prompt in, but never hears one that a timer sent.
    if (isQueued) entering = prompt
    return
  }
  if (entering === prompt) entering = undefined
  $.ui.log(`continuation not started: ${result.drop}`, { to: 'debug' })
  // The plugin was unloaded, or the turn gave way to what the person did meanwhile, or they know that it has to wait.
  if ('isLost' in result || prompt.at !== interruptions || isWaiting()) return
  // After Esc Claude Code refuses it until something that the person sends begins a turn. Words over one do not.
  wait = 'esc'
  dropTurn()
  $.ui.log(
    `Claude Code did not start the next turn: ${reasonOf(result.drop)}. The work goes on with your next message.`,
  )
  await onRefused()
}

/** Whether turns may start by themselves: not after Esc, a no or /stop-continuation. */
async function mayStart($: EngineInterface): Promise<boolean> {
  return !isWaiting() && !(await isStopped($))
}

const STOPPED = 'nothing starts by itself until then'

/** Tells the model what a timer has to say: with its next request while it works, else in a turn of its own. */
export async function sendLate($: EngineInterface, text: string): Promise<{ drop?: string }> {
  if (!isBusy() && !(await mayStart($))) return { drop: STOPPED }
  hasLate = true
  return $.prompt.submit({ text, wait: false }).catch((error) => ({ drop: errorText(error) }))
}

/** The same for what the person did about a question. An answer also ends the wait for them, but skipping does not. */
async function sendTheirs($: EngineInterface, text: string, isAnswer: boolean): Promise<{ drop?: string }> {
  // After Esc Claude Code lets nothing of a plugin into the turn that runs.
  const isBarred = isAnswer && wait === 'esc'
  if (isAnswer) {
    endWait()
    hasAnswer = true
  } else {
    if (!isBusy() && !(await mayStart($))) return { drop: STOPPED }
    hasLate = true
  }
  const prompt = { text, ...(isAnswer && { asUser: true as const }) }
  const refused = (error: unknown) => ({ drop: errorText(error) })
  if (!isBusy() || isBarred) {
    // The person's press or command can start a turn that counts as theirs, but only at their own machine.
    const sent = await $.prompt.submit({ ...prompt, consent: 'Answered a question of the agent' }).catch(refused)
    if (sent.drop === undefined) return sent
  }
  // Claude Code takes no such prompt from a command that still runs, so it goes out once /answer is over.
  await new Promise<void>((resolve) => $.clock.after(100, resolve))
  return $.prompt.submit({ ...prompt, wait: false }).catch(refused)
}

let answersSent = 0
/** The last end of a question that Claude Code has taken. */
let taken: { text: string; end: QuestionEnd } | undefined

/** How a question of the plugin ended, and how the person reads that. */
const QUESTION_ENDS = {
  answered: 'Your answer',
  skipped: 'That you skipped a question',
  late: 'That a question ran out of time',
}
export type QuestionEnd = keyof typeof QUESTION_ENDS

/** Tells the model how a question ended. Where no turn may start, the model reads it with the next one. */
export async function sendAnswer($: EngineInterface, text: string, end: QuestionEnd): Promise<void> {
  dropTurn()
  answersSent++
  const { drop } = end === 'late' ? await sendLate($, text) : await sendTheirs($, text, end === 'answered')
  answersSent--
  if (drop === undefined) taken = { text, end }
  else await keepAnswer($, text, end, drop)
}

async function keepAnswer($: EngineInterface, text: string, end: QuestionEnd, drop: string): Promise<void> {
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
  $.ui.log(`${QUESTION_ENDS[end]} reaches the agent with your next message: ${reasonOf(drop)}`)
}

/** A prompt was refused. Claude Code takes one from a command before the hooks of others have seen it. */
export async function answerRefused($: EngineInterface, text: string, drop: string): Promise<void> {
  if (taken?.text === text) await keepAnswer($, text, taken.end, drop)
}

/** What a turn begins with that `turn.start` has not told of yet. */
async function lastText($: EngineInterface): Promise<string> {
  const messages = await $.session.messages({ last: 1 })
  return 'deny' in messages ? '' : (messages.at(-1)?.text ?? '')
}

/**
 * Ends a turn that is about to ask the model for the first time, if the plugin decided on it before the person last did
 * something, or if it begins with what a timer had to say and the person has stopped the work since. Answers whether it
 * did. `turn.start` would be too late: while the hook on `turn.complete` works, Claude Code holds back the one on
 * `turn.start`, but in the terminal the turn itself for 3 seconds at most.
 */
export async function callOff($: EngineInterface, turnId: string): Promise<boolean> {
  const prompt = entering ?? queued
  entering = undefined
  const isHeldBack = !hasAnswer && !(await mayStart($))
  if (prompt === undefined && !isHeldBack) return false
  // Claude Code names the plugin on a line above its prompt.
  const text = begun?.turnId === turnId ? begun.text : await lastText($)
  // What the person's own `!` command printed starts a turn without a prompt. That is how to go on, like a message.
  if (text.startsWith('<bash-')) endWait()
  const begins = `The ${$.plugin.name} plugin sent a message:\n`
  if (!text.startsWith(begins)) return false
  const isDecided = prompt !== undefined && text.startsWith(begins + prompt.text)
  if (isDecided && queued === prompt) queued = undefined
  // Only this turn answers words that a compaction has let into it.
  if (hasWords || (!isHeldBack && !(isDecided && prompt.at !== interruptions))) return false
  leaveTurn()
  // After an empty answer alone Claude Code would try once more.
  await $.turn.abort({ turnId })
  if (isHeldBack) $.ui.log(`The agent reads this with your next message: ${STOPPED}.`)
  return true
}

/** Forgets a turn that was decided, or is being decided, and has not begun. */
export function dropTurn(): void {
  cancelLater()
  owed = undefined
  interruptions++
}

let putBack = (): void => {}

/** The last prompt was refused: what it held up goes on. */
export const promptRefused = (): void => putBack()

const GAVE_WAY = 'this automatic turn gave way to what the user did'

/** The plugin's own prompt as it goes out, and what only the model reads beside it. Undefined for any other prompt. */
export function ownTurn(
  $: EngineInterface,
  e: PromptSubmitInput,
): { text: string; hidden: string | undefined } | { drop: string } | undefined {
  const heldUp = later
  const before = typed
  // Words behind an answer come over no turn for Claude Code, also when the plugin has yet to hear that it is over.
  const turnId = e.turnId ?? running
  // A no counts as soon as it is said, also while its turn is not told to be over.
  const waited = wait ?? (notes?.isRefused ? 'no' : undefined)
  putBack = () => {
    typed = before
    wait ??= waited
    heldUp?.restart()
  }
  cancelLater()
  // The person's words come first: a turn decided before them is no longer owed.
  if (isHuman(e.origin)) {
    dropTurn()
    endWait()
    typed = {
      turnId,
      text: e.text,
      paste: e.text.includes('<pasted_content') ? boxPaste : '',
      // What they typed over the same turn before is taken back together with this.
      wait: waited ?? (before?.turnId === turnId ? before?.wait : undefined),
    }
  }
  if (e.origin.kind !== 'plugin' || e.origin.name !== $.plugin.name || e.text !== queued?.text) return undefined
  const turn = owed
  entering = queued
  queued = owed = undefined
  // Claude Code takes all texts of the plugin that wait into one turn, and starts none when one of them is refused.
  if (turn === undefined && !hasAnswer && !hasLate) return { drop: GAVE_WAY }
  // The prompt may have been sent for another turn than the one that is owed now.
  entering.text = turn?.shown ?? GAVE_WAY
  return { text: entering.text, hidden: turn?.hidden }
}
