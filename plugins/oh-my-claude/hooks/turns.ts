import type {
  EngineInterface,
  PromptSubmitInput,
  ToolCallInput,
  TurnCompleteInput,
  TurnStartInput,
} from 'claude-code'
import { errorText, isHuman } from './shared'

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

/** The turn that the person typed over, until a request takes their words in. */
let typedOver: string | undefined

/** The turn of the main conversation that runs, and whether the person stopped the one before it. */
let running: string | undefined
let wasCut = false
let hasAsked = false
/** The person said no to a tool call without a word. Claude Code then waits for them, but ends the turn as an answer. */
let isRefused = false

export const isBusy = (): boolean => running !== undefined

export function noteTurnStart(e: TurnStartInput): void {
  if (e.agentId === undefined) running = e.turnId
}

/** A request of the main conversation goes out, with what the person typed over the turn so far. */
export function takeTyped(turnId: string): void {
  running = turnId
  typedOver = undefined
  isRefused = false
}

/** The model asks the person something with a tool. That is reason enough to end the turn with work left. */
export function noteAsk(): void {
  hasAsked = true
}

const REFUSED = /^(?:Error: )?The user doesn't want to proceed with this tool use\. [^)]*\)\. STOP /

/** What a tool call answered. Refused with words of the person, the model goes on with those. */
export function noteAnswer(e: ToolCallInput, text = ''): void {
  if (e.agentId !== undefined || !REFUSED.test(text)) return
  isRefused = true
  dropTurn()
}

/**
 * A turn ends. Answers whether the main conversation asked something with a tool in it, and how the turn ended: a no
 * without a word stops it, like Esc.
 */
export function noteTurnEnd(e: TurnCompleteInput): { end: TurnCompleteInput; asked: boolean } {
  if (e.agentId !== undefined) return { end: e, asked: false }
  const end = isRefused && e.reason === 'answer' ? { ...e, reason: 'aborted' as const, isAborted: true } : e
  const asked = hasAsked
  running = undefined
  if (!isCalledOff(e.turnId)) wasCut = end.reason === 'aborted'
  hasAsked = isRefused = false
  return { end, asked }
}

/** Questions the person has time to answer while the work goes on. How each one ends reaches the model by itself. */
let openQuestions = 0

export function noteQuestions(open: number): void {
  openQuestions = open
}

export const isTypedOver = (e: TurnCompleteInput): boolean => typedOver === e.turnId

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
  if (e.agentId !== undefined || e.reason !== 'answer' || isTypedOver(e)) return false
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

/** An automatic prompt, and how often the person had interrupted when its turn was decided. */
type Prompt = { text: string; at: number }
/** The prompt that waits, and the one that has left the queue: its turn is the next to start. */
let queued: Prompt | undefined
let entering: Prompt | undefined
let owed: NextTurn | undefined
let interruptions = 0

/** How often the person wrote, said no or stopped continuation. A turn decided before the last time must not start. */
export const timesInterrupted = (): number => interruptions

type Delay = 'monitor' | 'userGrace' | 'providerRetry'
let later: { kind: Delay; timer: { cancel(): void }; restart: () => void } | undefined

/** What the turn that starts by itself after a while waits for. */
export const planned = (): Delay | undefined => later?.kind

export function cancelLater(): void {
  later?.timer.cancel()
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

/** Decides about a turn after a while, unless a prompt gets in before that. */
export function startLater(
  $: EngineInterface,
  kind: Delay,
  ms: number,
  decide: () => Promise<NextTurn | undefined>,
): void {
  cancelLater()
  const timer = $.clock.after(ms, async () => {
    const isHeldUp = await isOccupied($)
    if (later?.timer !== timer) return
    if (isHeldUp) return startLater($, kind, RECHECK_MS, decide)
    later = undefined
    const before = interruptions
    const turn = await decide()
    if (turn === undefined || interruptions !== before) return
    // Claude Code runs none of the plugin's own `prompt.submit` hooks for a prompt that a timer sends, so what only the
    // model reads goes ahead of it.
    await $.session.append({ message: { type: 'user', content: [{ type: 'text', text: turn.hidden }] } })
    if (interruptions === before) void startTurn($, turn)
  })
  later = { kind, timer, restart: () => startLater($, kind, ms, decide) }
}

/** Starts a turn once the session is idle. One prompt waits at a time, and carries what is owed when it gets in. */
export async function startTurn($: EngineInterface, turn: NextTurn): Promise<void> {
  cancelLater()
  owed = turn
  if (queued !== undefined) {
    queued.at = interruptions
    return
  }
  const prompt = { text: turn.shown, at: interruptions }
  queued = prompt
  const result = await $.prompt.submit({ text: prompt.text }).catch((error) => ({ drop: errorText(error) }))
  const isQueued = queued === prompt
  if (isQueued) queued = undefined
  if (result.drop === undefined) {
    // `ownTurn` has let a prompt in, but never hears one that a timer sent.
    if (isQueued) entering = prompt
    return
  }
  if (entering === prompt) entering = undefined
  $.ui.log(`continuation not started: ${result.drop}`, { to: 'debug' })
}

let answersSent = 0

/**
 * Tells the model how a question ended: with its next request while it works, else in a turn of its own. Where no turn
 * may start, the model reads it with the next one. That is so for a time limit (`isTheirs` false) after the person
 * stopped the work.
 */
export async function sendAnswer($: EngineInterface, text: string, isTheirs: boolean): Promise<void> {
  dropTurn()
  const prompt = { text, ...(isTheirs ? { asUser: true as const } : {}) }
  const refused = (error: unknown) => ({ drop: errorText(error) })
  let drop: string | undefined = 'you stopped the work'
  answersSent++
  // The person's press or command can start a turn that counts as theirs, but only at their own machine.
  if (isTheirs && !isBusy())
    drop = (await $.prompt.submit({ ...prompt, consent: 'Answered a question of the agent' }).catch(refused)).drop
  if (drop !== undefined && (isTheirs || !(wasCut || (await isStopped($))))) {
    // Claude Code takes no such prompt from a command that still runs, so it goes out once /answer is over.
    await new Promise<void>((resolve) => $.clock.after(100, resolve))
    drop = (await $.prompt.submit({ ...prompt, wait: false }).catch(refused)).drop
  }
  answersSent--
  if (drop === undefined) return
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
  const what = isTheirs ? 'Your answer' : 'That a question ran out of time'
  $.ui.log(`${what} reaches the agent with your next message: ${drop}`)
}

/** The turn that `callOff` ended. The person did not stop it, and nothing follows from it. */
let calledOff: string | undefined

export const isCalledOff = (turnId: string): boolean => calledOff === turnId

/**
 * Ends a turn that is about to ask the model for the first time, if the plugin decided on it before the person last did
 * something. Answers whether it did. `turn.start` would be too late: while the hook on `turn.complete` works, Claude
 * Code holds back the one on `turn.start`, but the turn itself for 3 seconds at most.
 */
export async function callOff($: EngineInterface, turnId: string): Promise<boolean> {
  const prompt = entering ?? queued
  entering = undefined
  if (prompt === undefined) return false
  const messages = await $.session.messages({ last: 1 })
  // The last message is what the turn begins with. Claude Code names the plugin there, on a line above its prompt.
  const begins = `The ${$.plugin.name} plugin sent a message:\n${prompt.text}`
  if ('deny' in messages || !messages.at(-1)?.text.startsWith(begins)) return false
  if (queued === prompt) queued = undefined
  if (prompt.at === interruptions) return false
  calledOff = turnId
  // After an empty answer alone Claude Code would try once more.
  await $.turn.abort({ turnId })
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

/** What the model reads beside the plugin's own prompt. Undefined for any other prompt. */
export function ownTurn($: EngineInterface, e: PromptSubmitInput): { hidden: string } | { drop: string } | undefined {
  const heldUp = later
  const before = typedOver
  putBack = () => {
    typedOver = before
    heldUp?.restart()
  }
  cancelLater()
  // The person's words come first: a turn decided before them is no longer owed.
  if (isHuman(e.origin)) {
    dropTurn()
    typedOver = e.turnId
  }
  if (e.origin.kind !== 'plugin' || e.origin.name !== $.plugin.name || e.text !== queued?.text) return undefined
  const turn = owed
  entering = queued
  queued = owed = undefined
  return turn === undefined ? { drop: 'this automatic turn gave way to what you did' } : { hidden: turn.hidden }
}
