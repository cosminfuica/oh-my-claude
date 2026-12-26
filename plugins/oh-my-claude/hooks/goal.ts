import type {
  ClassicEventOf,
  CommandRunInput,
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  PromptSubmitInput,
  ToolCallInput,
  TurnCompleteInput,
  TurnUsage,
} from 'claude-code'
import { update } from 'claude-code'
import type { Goal, GoalStreak } from '../types'
import type { Config } from './config'
import {
  CUT_OFF_TEXT,
  cutObjective,
  elapsedText,
  goalLines,
  goalPromptText,
  isGuarded,
  secondsUsed,
  stallText,
  statusText,
} from './goal-text'
import { isHuman, sha256, STATE_DIR } from './shared'
import { asksQuestion, isPrintRun } from './todo'
import { isOpen } from './todo-calls'
import {
  cancelLater,
  type Delay,
  dropTurn,
  endWait,
  isBusy,
  isHeld,
  isOver,
  isPlanMode,
  isStopped,
  isTypedOver,
  isWaiting,
  liveWork,
  type NextTurn,
  planned,
  startLater,
  timesInterrupted,
} from './turns'

export const GOAL_COMMANDS: readonly CommandSpec[] = [
  {
    name: 'goal-wake',
    description: 'Pause periodic Goal monitor turns while task lanes run (session-scoped)',
    argumentHint: '[lanes|default|status]',
    immediate: true,
  },
]

const GOAL = { plugin: 'oh-my-claude', key: 'goal' } as const
const STREAK = { plugin: 'oh-my-claude', key: 'goal_streak' } as const
const WAKE = { plugin: 'oh-my-claude', key: 'goal_wake' } as const
const CONTINUATION = { plugin: 'oh-my-claude', key: 'continuation' } as const
/** The one line the person sees of a turn the goal starts. */
const SHOWN = 'Continue working toward the active goal.'
const NO_STREAK: GoalStreak = {
  idle: 0,
  toolless: 0,
  asked: 0,
  repeated: 0,
  said: '',
  cut: 0,
  stalled: 0,
  started: 0,
  now: '',
}

/** omo's limits for a goal nobody watches, all counted in turns. */
const IDLE_LIMIT = 8
const QUESTION_LIMIT = 2
const REPEAT_LIMIT = 3
const STALLED_LIMIT = 60
const START_LIMIT = 8
const STALL_CHECK_AT = 3
const TYPING_GRACE_MS = 10_000
const BACKGROUND_CHECK_MS = 270_000
const RETRY_MS = 15_000
const RETRY_MAX_MS = 30 * 60_000
const USAGE_LIMIT_RETRIES = 48
/** `claude --continue "text"` sends its prompt at once when the plugin has started. */
const FIRST_PROMPT_MS = 1000
/** Claude Code counts as busy until a command has answered, and a timer that finds it busy waits much longer. */
const AFTER_COMMAND_MS = 300

/** Changes the goal as it stands when it is written: a tool call, a counted answer and a prompt can overlap. */
async function changeGoal($: EngineInterface, change: (goal: Goal) => Goal): Promise<Goal | null> {
  return update($, GOAL, (goal) => (goal ? change(goal) : null), { lasts: 'transcript' })
}

/** Gives the goal a new status. The time it is not active is not time used. */
export async function setGoal(
  $: EngineInterface,
  status: Goal['status'],
  reason?: string,
  stoppedBy: Goal['stoppedBy'] = status === 'paused' && reason !== undefined ? 'stop' : undefined,
): Promise<Goal | null> {
  const now = await $.clock.now()
  return changeGoal($, (goal) => {
    const { reason: _reason, stoppedBy: _stoppedBy, endedAt = now, ...rest } = goal
    const next = { ...rest, status, updatedAt: now, startedAt: goal.startedAt + (now - endedAt) }
    if (status === 'active') return { ...next, unattended: 0 }
    return { ...next, ...(reason && { reason }), ...(stoppedBy && { stoppedBy }), endedAt: now }
  })
}

async function newGoal($: EngineInterface, text: string): Promise<{ goal: Goal; file?: string }> {
  const full = text.trim()
  const file = `${STATE_DIR}/goal/${await $.session.id()}.objective-full.txt`
  const objective = cutObjective(full, file)
  const isCut = objective !== full
  if (isCut) await $.fs.write(`${await $.session.root()}/${file}`, full)
  const now = await $.clock.now()
  const times = { createdAt: now, updatedAt: now, startedAt: now }
  const goal: Goal = { objective, status: 'active', ...times, continuations: 0, unattended: 0, tokens: 0 }
  await forgetTurns($)
  await $.state.set(GOAL, goal, { lasts: 'transcript' })
  isClosing = false
  return isCut ? { goal, file } : { goal }
}

async function goalReport($: EngineInterface, goal: Goal | null): Promise<string> {
  if (goal === null) return JSON.stringify({ goal }, null, 2)
  const { objective, status, reason, tokens, createdAt, updatedAt, endedAt } = goal
  const unix = (at: number) => Math.floor(at / 1000)
  const now = await $.clock.now()
  const report = {
    threadId: await $.session.id(),
    objective,
    status,
    ...(isGuarded(goal) ? { continuationStoppedAt: endedAt } : {}),
    tokensUsed: tokens,
    timeUsedSeconds: secondsUsed(goal, now),
    createdAt: unix(createdAt),
    updatedAt: unix(status === 'active' ? now : updatedAt),
    ...(status === 'blocked' ? { blockedReason: reason, blockedAt: unix(updatedAt) } : {}),
  }
  const continuation = {
    status: 'stale_stopped',
    message: 'The goal stopped because progress was stale. It resumes when the user sends a message or runs /goal resume.',
  }
  return JSON.stringify({ goal: report, ...(isGuarded(goal) ? { continuation } : {}) }, null, 2)
}

/** The model closed the goal in the turn that runs. What the rest of that turn costs still counts. */
let isClosing = false

export async function goalTool(
  $: EngineInterface,
  e: ToolCallInput,
  { disabled_components: off }: Config,
): Promise<{ result: unknown } | { deny: string }> {
  if (e.agentId !== undefined)
    return { deny: 'The goal belongs to the main conversation. Report your result to the agent that started you.' }
  const input: Record<string, unknown> = { ...e }
  const goal = (await $.state.get(GOAL)).value ?? null
  if (e.tool === 'mcp__oh-my-claude__create_goal') {
    if (goal !== null && goal.status !== 'complete')
      return {
        deny: 'cannot create a new goal because this thread already has an unfinished goal; use update_goal only when the existing goal is complete',
      }
    if (typeof input.objective !== 'string' || input.objective.trim() === '')
      return { deny: 'objective must not be empty' }
    const { goal: fresh, file } = await newGoal($, input.objective)
    // The model goes on with a goal it set itself: nobody has to be given time to type.
    if (begunBy === 'person') begunBy = 'goal'
    const notice = file === undefined ? '' : `\nObjective was truncated; full objective saved to ${file}.`
    return { result: (await goalReport($, fresh)) + notice }
  }
  if (e.tool === 'mcp__oh-my-claude__get_goal') return { result: await goalReport($, goal) }
  const { status } = input
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (status !== 'complete' && status !== 'blocked') return { deny: 'status must be complete or blocked' }
  if (status === 'blocked' && reason === '') return { deny: 'reason is required when status is blocked' }
  if (status === 'complete') {
    if (reason !== '') return { deny: 'reason must not be provided when status is complete' }
    const { value: phases = [] } = await $.state.get({ plugin: 'oh-my-claude', key: 'todos' })
    // With the list switched off nobody could close what it still holds.
    const open = off.includes('todo') ? [] : phases.flatMap(({ tasks }) => tasks).filter(isOpen)
    if (open.length > 0) {
      const listed = open.slice(0, 5).map(({ task }) => `"${task}"`)
      const more = open.length > 5 ? ` and ${open.length - 5} more` : ''
      return {
        deny: `cannot mark the goal complete: ${open.length} open todo task(s) remain: ${listed.join(', ')}${more}. Do the remaining work, or drop the tasks that are genuinely no longer needed - closing an unfinished task to clear this gate reports a completion that did not happen. Then run the completion audit again and retry update_goal.`,
      }
    }
  }
  if (goal === null) return { deny: 'cannot update goal: no goal exists' }
  if (goal.status === status) return { result: await goalReport($, goal) }
  const isOpenGoal = goal.status === 'active' || isGuarded(goal)
  if (!isOpenGoal && !(goal.status === 'blocked' && status === 'complete'))
    return { deny: `illegal goal transition: ${goal.status} -> ${status}` }
  dropTurn()
  isClosing = true
  return { result: await goalReport($, await setGoal($, status, reason)) }
}

/** What began the turn that runs: the person, the goal itself, or work that ran in the background. */
let begunBy: 'person' | 'goal' | 'wake' = 'goal'
/** A look at background work is due, and `/goal-wake lanes` holds it back. */
let isParked = false
let hadBackgroundWork = false
let retries = 0

/** Notes who began the turn. The person's words wake the goal. */
export async function goalPrompt($: EngineInterface, e: PromptSubmitInput): Promise<string[]> {
  isParked = isClosing = false
  const isOwn = e.origin.kind === 'plugin' && e.origin.name === $.plugin.name
  begunBy = isHuman(e.origin) ? 'person' : isOwn ? 'goal' : 'wake'
  if (begunBy === 'person') await wakeGoal($)
  return []
}

/** What the person writes or answers wakes a goal that a guard, an error or a stop ended, and starts its counters again. */
export async function wakeGoal($: EngineInterface): Promise<void> {
  const { value: goal } = await $.state.get(GOAL)
  if (!goal || (await $.state.get(CONTINUATION)).value?.stopped) return
  if (goal.stoppedBy !== undefined) await setGoal($, 'active')
  else if (goal.unattended > 0) await changeGoal($, (now) => ({ ...now, unattended: 0 }))
  await forgetTurns($)
}

async function changeStreak($: EngineInterface, change: Partial<GoalStreak>): Promise<void> {
  await update($, STREAK, (streak) => ({ ...(streak ?? NO_STREAK), ...change }), { lasts: 'transcript' })
}

async function forgetTurns($: EngineInterface): Promise<void> {
  await $.state.set(STREAK, { ...NO_STREAK, now: await turnMark($, '') }, { lasts: 'transcript' })
  seenWork = []
  retries = 0
}

/** Adds what one answer of the model cost to the active goal, without what came from or went to the prompt cache. */
export async function goalSpent($: EngineInterface, usage: TurnUsage): Promise<void> {
  const isCounted = (goal: Goal) => goal.status === 'active' || isClosing
  const { value: goal } = await $.state.get(GOAL)
  if (!goal || !isCounted(goal)) return
  const spent = usage.input_tokens + usage.output_tokens
  await changeGoal($, (now) => (isCounted(now) ? { ...now, tokens: now.tokens + spent } : now))
}

/**
 * What differs between two runs of the same command: times, durations, process numbers, ids and hashes. A clock time
 * counts only on its own, so `file.ts:12:30` stays.
 */
const VOLATILE =
  /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?Z?|(?<![\w:.])\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?![\w:])|\b\d+(?:\.\d+)?(?:ns|µs|us|ms|s|m|h)\b|\bpid[ =:]?\d+|\b\d{10,}\b|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{8,}\b/gi
/** Tools whose numbers matter. For the others `sleep 30` and `sleep 60`, or two pages of a file, are the same try. */
const CHANGING_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'mcp__oh-my-claude__todo'])
const WORK_REMEMBERED = 256

let seenWork: string[] = []

/** What the turn did: whether it used tools, whether that was new, and whether there was older work to compare with. */
async function turnWork($: EngineInterface): Promise<{ usedTools: boolean; isNew: boolean; isFirst: boolean }> {
  const isFirst = seenWork.length === 0
  const messages = await $.session.messages({ last: 60 })
  if ('deny' in messages) return { usedTools: true, isNew: true, isFirst }
  const prompt = messages.findLastIndex(({ role, toolResults }) => role === 'user' && !toolResults?.length)
  const calls = messages.slice(prompt + 1).flatMap(({ toolUses }) => toolUses)
  if (calls.every(({ isError }) => isError)) return { usedTools: calls.length > 0, isNew: false, isFirst }
  const work = await sha256(
    JSON.stringify(
      calls.map(({ tool, input, text = '', isError }) => [
        tool,
        CHANGING_TOOLS.has(tool) ? input : JSON.stringify(input).replace(/\b[0-9a-f]{8,}\b|\d+/gi, '#'),
        isError,
        text.replace(VOLATILE, '#'),
      ]),
    ),
  )
  const isNew = !seenWork.includes(work)
  seenWork = [...seenWork, work].slice(-WORK_REMEMBERED)
  return { usedTools: true, isNew, isFirst }
}

/** What a turn left behind, as far as a goal can tell without a tool: the todo counts, and its words. */
async function turnMark($: EngineInterface, reply: string): Promise<string> {
  const { value: phases = [] } = await $.state.get({ plugin: 'oh-my-claude', key: 'todos' })
  const tasks = phases.flatMap((phase) => phase.tasks)
  return `${tasks.filter(isOpen).length}/${tasks.length}:${await sha256(reply)}`
}

/**
 * Counts a turn that ended with an answer, or with one that the output limit cut off. Answers how many reminders of a
 * question may go out: a turn that asks and still finds new work gets more of them, but not for ever, because nobody
 * seems to be there.
 */
async function countTurn($: EngineInterface, answer: string, isCut: boolean): Promise<number> {
  const { usedTools, isNew, isFirst } = await turnWork($)
  const { before, ...last } = (await $.state.get(STREAK)).value ?? NO_STREAK
  const reply = answer.toLowerCase().replace(/\s+/g, ' ').trim()
  const now = await turnMark($, reply)
  const [todos = '', words = ''] = now.split(':')
  const isPerson = begunBy === 'person'
  const hasMovedTodos = before !== undefined && before.split(':')[0] !== todos
  const isProgress = !isPerson && ((isNew && !isFirst) || hasMovedTodos)
  const isOther = !isPerson && before !== undefined && before !== now
  const next: GoalStreak = {
    ...last,
    idle:
      isPerson || isNew || hasMovedTodos ? 0 : usedTools || isCut || begunBy === 'wake' ? last.idle : last.idle + 1,
    toolless: usedTools ? 0 : isPerson ? last.toolless : last.toolless + 1,
    asked: asksQuestion(answer) ? last.asked + 1 : 0,
    ...(usedTools
      ? { repeated: 0 }
      : reply === ''
        ? {}
        : { repeated: words === last.said ? last.repeated + 1 : 1, said: words }),
    cut: isCut ? last.cut + 1 : 0,
    stalled: isProgress ? 0 : last.stalled,
    now,
    ...(isProgress || isOther ? { started: 0 } : { before }),
  }
  await $.state.set(STREAK, next, { lasts: 'transcript' })
  return isNew ? IDLE_LIMIT : QUESTION_LIMIT
}

type Path = 'next' | 'grace' | 'look' | 'retry' | 'limit'
type Stop = { status: 'paused' | 'blocked'; reason: string; notice: string }

const blocked = (reason: string): Stop => ({
  status: 'blocked',
  reason,
  notice: `Goal continuation blocked: ${reason}. Send any message to resume.`,
})

async function stopGoal($: EngineInterface, { status, reason, notice }: Stop): Promise<undefined> {
  await setGoal($, status, reason, 'guard')
  $.ui.log(notice)
}

/** Why the goal must not start another turn, in the order omo's guards have. Waiting out a limit is no stall. */
function guard(path: Path, streak: GoalStreak, reminders: number): Stop | undefined {
  const { idle, asked, repeated, cut, stalled, started, now, before } = streak
  const isPlain = path === 'next' || path === 'grace'
  const isAsking = isPlain && asked > 0
  if (!isAsking && repeated >= REPEAT_LIMIT) return blocked('repeated assistant output')
  if (isAsking && asked > reminders)
    return {
      status: 'paused',
      reason: `a question has stayed unanswered for ${asked - 1} reminders`,
      notice: `Goal paused: a question has stayed unanswered for ${asked - 1} reminders. Answer it, send a message, or run /goal resume.`,
    }
  if (isPlain && idle >= IDLE_LIMIT)
    return {
      status: 'paused',
      reason: `${IDLE_LIMIT} replies in a row made no progress`,
      notice: `Goal paused: ${IDLE_LIMIT} replies in a row made no progress. Send a message or run /goal resume when ready.`,
    }
  if (path !== 'look' && path !== 'limit' && stalled >= STALLED_LIMIT)
    return blocked('no progress across repeated automatic continuations (no new tool result, todo change, or new message)')
  if (path !== 'limit' && started >= START_LIMIT) return blocked('continuation cap reached')
  if (cut > 1) return blocked('output truncation repeated')
  if (isPlain && !isAsking && before === now)
    return {
      status: 'paused',
      reason: 'progress is stale',
      notice:
        'Goal auto-continuation stopped because progress is stale. Send a message or run /goal resume to continue.',
    }
  return undefined
}

async function goalTurn($: EngineInterface, path: Path, reminders = QUESTION_LIMIT): Promise<NextTurn | undefined> {
  if ((await $.state.get(GOAL)).value?.status !== 'active') return undefined
  if (await isPlanMode($)) $.ui.log('Plan mode is on. The goal goes on after your next message outside plan mode.')
  if (await isHeld($)) return undefined
  const streak = (await $.state.get(STREAK)).value ?? NO_STREAK
  const stop = guard(path, streak, reminders)
  if (stop !== undefined) return stopGoal($, stop)
  begunBy = path === 'look' ? 'wake' : 'goal'
  const counted = path === 'look' || path === 'limit' ? 0 : 1
  const { started, stalled, toolless, cut, now } = streak
  const next = { ...streak, started: started + (path === 'limit' ? 0 : 1), stalled: stalled + counted, before: now }
  await $.state.set(STREAK, next, { lasts: 'transcript' })
  const goal = await changeGoal($, (one) => ({
    ...one,
    continuations: one.continuations + 1,
    unattended: one.unattended + counted,
  }))
  if (goal === null) return undefined
  const text =
    cut > 0 ? CUT_OFF_TEXT : goalPromptText(goal.objective, secondsUsed(goal, await $.clock.now()), goal.tokens)
  if (toolless < STALL_CHECK_AT) return { shown: SHOWN, hidden: text }
  const live = [...new Set(await liveWork($, true))].sort()
  const where = live.length > 0 ? `while ${live.join(', ')} channels stayed active` : 'without tool use'
  $.ui.log(`Goal continuation repeated ${toolless} toolless turns ${where} - injected a stall check.`)
  return { shown: SHOWN, hidden: `${stallText(toolless, live)}\n\n${text}` }
}

function goLater($: EngineInterface, kind: Delay, ms: number, path: Path, line?: string): void {
  startLater($, kind, ms, () => goalTurn($, path), () => goalStopped($), line)
}

async function lookLater($: EngineInterface, live: readonly string[]): Promise<void> {
  isParked = live.includes('agent') && (await $.state.get(WAKE)).value === 'lanes'
  if (isParked) cancelLater()
  else goLater($, 'monitor', BACKGROUND_CHECK_MS, 'look')
}

type Failure = { kind: string; text: string }
let failure: string | undefined

/**
 * Remembers the kind of the error that ends the turn, which only `classic.StopFailure` is told, just before the turn
 * ends. On a Team or Enterprise login Claude Code does not run that hook.
 */
export function noteFailure(e: ClassicEventOf['classic.StopFailure']): void {
  if (e.agent_id === undefined) failure = e.error
}

/** Why the turn failed: its kind, and Claude Code's own message, which every login has. */
async function lastFailure($: EngineInterface): Promise<Failure> {
  const messages = await $.session.messages({ last: 1 })
  const text = 'deny' in messages ? '' : (messages.at(-1)?.text ?? '')
  const isLimit = /^You've hit your |temporarily limiting requests|\(429\)/.test(text)
  const kind = failure ?? (isLimit ? 'rate_limit' : 'unknown')
  failure = undefined
  return { kind, text }
}

const REJECTIONS: Record<string, string> = {
  authentication_failed: 'authentication failed',
  cloud_credential_error: 'authentication failed',
  oauth_org_not_allowed: 'access denied',
  account_on_hold: 'access denied',
  verification_required: 'access denied',
  billing_error: 'access denied',
}

/** The turn failed after Claude Code's own retries. The goal stays, and tries again more and more slowly. */
async function goalFailed($: EngineInterface, { kind, text }: Failure): Promise<NextTurn | undefined> {
  const rejection = REJECTIONS[kind]
  if (rejection !== undefined) {
    const reason = `provider rejected the request: ${rejection} (${kind})`
    return stopGoal($, {
      status: 'blocked',
      reason,
      notice: `Goal continuation blocked: ${reason}. Retrying would get the same rejection, so the goal stopped instead of retrying. Run /login to sign in again, or check the API key, the token and your plan, and check any proxy or gateway in front of it. Then send any message to resume.`,
    })
  }
  if (/^(?:Prompt|Input) is too long/.test(text))
    return stopGoal($, blocked('context overflow ended the turn (compaction did not recover)'))
  await changeStreak($, { now: await turnMark($, '') })
  if (await isPrintRun($)) return undefined
  const isLimit = kind === 'rate_limit'
  if (isLimit) {
    const { rateLimits } = await $.session.usage()
    const isUsedUp = rateLimits.some(({ kind: window, percentUsed }) => window !== 'spend_limit' && percentUsed >= 100)
    // Claude Code itself waits until a used-up limit of a claude.ai plan resets, and then goes on.
    if (isUsedUp && text.startsWith("You've hit your ")) return undefined
    if (retries >= USAGE_LIMIT_RETRIES) {
      $.ui.log(
        `Goal paused: the provider kept refusing for a usage limit through ${USAGE_LIMIT_RETRIES} re-checks. It resumes with your next message.`,
      )
      return undefined
    }
  }
  const doublings = isLimit ? retries : retries - 1
  retries++
  if (doublings < 0) return goalTurn($, 'retry')
  const wait = Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** doublings)
  $.ui.log(`provider unavailable · goal retries in ${elapsedText(wait / 1000)}`)
  goLater($, 'providerRetry', wait, isLimit ? 'limit' : 'retry')
  return undefined
}

/** The person stops a turn or says no in it, or nothing starts by itself. The goal waits for them. */
export async function goalStopped($: EngineInterface): Promise<void> {
  if ((await $.state.get(GOAL)).value?.status === 'active') await setGoal($, 'paused', 'the turn was stopped')
}

/** What Claude Code puts back as it takes a message back. What the person has stopped or cleared since stays so. */
export const goalBack = (then: Goal | null, now: Goal | null | undefined): Goal | null =>
  then?.status === 'active' && (now === null || now?.status === 'paused') ? now : then

/** `wasOver`: the turn was over before Claude Code told of it. The person may have said since how the goal goes on. */
export async function goalTurnEnd(
  $: EngineInterface,
  e: TurnCompleteInput,
  wasOver: boolean,
): Promise<NextTurn | undefined> {
  if (e.agentId !== undefined) return undefined
  if (isClosing) {
    isClosing = false
    const now = await $.clock.now()
    await changeGoal($, (goal) => ({ ...goal, endedAt: now }))
  }
  if (wasOver || (await $.state.get(GOAL)).value?.status !== 'active' || isTypedOver(e)) return undefined
  if (e.reason === 'refusal') {
    await setGoal($, 'blocked', 'provider policy rejection ended the turn')
    $.ui.log('Goal blocked: provider policy rejection ended the turn. Run /goal resume to go on.')
  }
  // After /stop-all Claude may set a goal that nothing goes on with.
  if (e.reason === 'aborted' || isWaiting() || (await isStopped($))) await goalStopped($)
  const live = await liveWork($, true)
  // Background work that ended is news in itself.
  if (hadBackgroundWork && live.length === 0) await changeStreak($, { idle: 0, toolless: 0 })
  hadBackgroundWork = live.length > 0
  const failed = e.reason === 'error' ? await lastFailure($) : undefined
  const isCut = failed !== undefined && failed.text.includes('output token maximum')
  if (failed !== undefined && !isCut) return goalFailed($, failed)
  retries = 0
  // An answer that the output limit cut off is still an answer.
  if (!(await isOver($, isCut ? { ...e, reason: 'answer' } : e, true))) return undefined
  const reminders = await countTurn($, e.answer, isCut)
  const isPrint = await isPrintRun($)
  if (live.length > 0) {
    if (!isPrint) await lookLater($, live)
    return undefined
  }
  if (begunBy !== 'person' || isPrint) return goalTurn($, 'next', reminders)
  goLater($, 'userGrace', TYPING_GRACE_MS, 'grace', `goal resumes in ${TYPING_GRACE_MS / 1000}s`)
  return undefined
}

const CLEAR_WORDS = new Set(['clear', 'stop', 'off', 'reset', 'none', 'cancel'])
const REPLACE = 'Replace current goal'
const RESUME = 'Resume goal'

const forPerson = (text: string): CommandRunResult => ({ text, isTextDisplayOnly: true })

/** T3 Code, which draws nothing for a plugin, refuses `/goal resume`. */
export async function forApp($: EngineInterface, text: string): Promise<string> {
  if (!text.includes('/goal resume') || (await $.session.surfaces()).length > 0) return text
  return text.replaceAll('/goal resume', '/goal continue')
}

/** A turn that runs goes on with the goal by itself. */
async function beginGoal($: EngineInterface): Promise<string> {
  const { value: on } = await $.state.get(CONTINUATION)
  if (on?.stopped) await $.state.set(CONTINUATION, { ...on, stopped: false }, { lasts: 'transcript' })
  endWait()
  await forgetTurns($)
  const goal = await setGoal($, 'active')
  // A command may not send a prompt itself, so a timer does it once the command has answered.
  if (!isBusy()) goLater($, 'userGrace', AFTER_COMMAND_MS, 'next')
  return goal === null ? '' : `Goal ${statusText(goal)}\n${goalLines(goal, await $.clock.now())}`
}

/**
 * Claude Code's `/goal` while Claude has set a goal with its own tools, which that command does not know. Undefined
 * leaves the command to Claude Code. It has no pause and no resume, and would take the word for a new goal.
 */
export async function goalCommand($: EngineInterface, e: CommandRunInput): Promise<CommandRunResult | undefined> {
  const args = e.args.trim()
  // During a turn Claude Code shows only one line of what its own command answers.
  const answer = async (text: string) => forPerson(await forApp($, isBusy() ? text.replaceAll('\n', ' · ') : text))
  // T3 Code does not pass `/goal resume` on.
  const word = args.toLowerCase().replace(/^continue$/, 'resume')
  const { value: goal } = await $.state.get(GOAL)
  const isChange = word === 'pause' || word === 'resume'
  if (!goal)
    return isChange
      ? answer(`cannot update goal: no goal exists. A goal you set with /goal has no ${word}: /goal clear ends it.`)
      : undefined
  // `claude --resume <id> "/goal resume"` says itself what becomes of the goal, so nobody is asked. One that Claude Code
  // has not put back yet is asked about.
  const due = cause
  if (word !== '') {
    soon?.cancel()
    cause = undefined
  }
  if (word === 'resume') return answer(await beginGoal($))
  if (word === 'pause') {
    if (goal.status === 'blocked' || goal.status === 'complete')
      return answer(`illegal goal transition: ${goal.status} -> paused`)
    dropTurn()
    const paused = (await setGoal($, 'paused')) ?? goal
    return answer(`Goal paused\n${goalLines(paused, await $.clock.now())}`)
  }
  if (CLEAR_WORDS.has(word)) {
    dropTurn()
    await $.state.set(GOAL, null, { lasts: 'transcript' })
    return goal.status === 'complete' ? undefined : answer('Goal cleared')
  }
  if (goal.status === 'complete') return undefined
  if (args === '') return answer(goalLines(goal, await $.clock.now()))
  const isReplaced =
    (await isPrintRun($)) ||
    (await $.ui.ask(`Replace goal?\nNew objective: ${args}`, [REPLACE, 'Cancel']).catch(() => 'Cancel')) === REPLACE
  if (!isReplaced) {
    // That says nothing about the old one.
    cause = due
    askSoon($)
    return {}
  }
  if (args !== goal.objective) await newGoal($, args)
  return answer(await beginGoal($))
}

let hasStarted = false
let isResuming = false
/** What may have left a goal without its next turn: the plugin loaded again, or the person came back to the session. */
let cause: 'loaded' | 'resumed' | undefined = 'loaded'
let soon: { cancel(): void } | undefined

/** The plugin has started. Until then Claude Code holds the first prompt back, but not always a command. */
export function goalStarted($: EngineInterface): void {
  hasStarted = true
  askSoon($)
}

/** The person's own SessionStart hooks run now. The first prompt waits for them too, but not a command. */
export function goalResuming(e: ClassicEventOf['classic.SessionStart']): void {
  isResuming = true
  soon?.cancel()
  // A fork changes nothing: in a new process the plugin has just loaded, and after /branch the goal goes on.
  if (e.source !== 'fork') cause = e.source === 'resume' ? 'resumed' : undefined
}

export function goalResumed($: EngineInterface): void {
  isResuming = false
  askSoon($)
}

/** A person who came back with a prompt is not asked about the goal. */
function askSoon($: EngineInterface): void {
  if (!hasStarted || isResuming || cause === undefined) return
  const before = timesInterrupted()
  soon?.cancel()
  soon = $.clock.after(FIRST_PROMPT_MS, () => {
    const isBack = cause === 'resumed'
    cause = undefined
    return timesInterrupted() === before ? askToResume($, isBack) : undefined
  })
}

/** A resumed session asks before an unfinished goal goes on: the person may have come back for something else. */
async function askToResume($: EngineInterface, isBack: boolean): Promise<void> {
  const { value: goal } = await $.state.get(GOAL)
  // Without a surface nobody sees a question outside a turn. In such an app the next message says how to go on.
  if (!goal || goal.status === 'complete' || (await $.session.surfaces()).length === 0) return
  // Loading again took only an active goal's timer away, and a turn that runs goes on with the goal at its end.
  if (!isBack && goal.status !== 'active') return
  if ((await $.session.info()).state?.status === 'busy') return
  if (isGuarded(goal)) {
    $.ui.log(
      'Goal auto-continuation stopped because progress is stale. Send a message or run /goal resume to continue.',
    )
    return
  }
  if (goal.status === 'active') await setGoal($, 'paused')
  // To leave it stopped is the person's own word, so their next message does not wake it.
  else await changeGoal($, ({ stoppedBy: _stoppedBy, ...rest }) => rest)
  const status = goal.status === 'blocked' ? 'blocked' : 'paused'
  const choice = await $.ui
    .ask(`Resume ${status} goal?\nGoal: ${goal.objective}`, [RESUME, 'Leave stopped'])
    .catch(() => undefined)
  // The transcript draws one line, and a line break in it as a replacement character.
  if (choice === RESUME) $.ui.log((await beginGoal($)).replaceAll('\n', ' · '))
}

export async function goalWakeCommand($: EngineInterface, e: CommandRunInput): Promise<CommandRunResult> {
  const word = e.args.trim().toLowerCase()
  const { value: mode = 'default' } = await $.state.get(WAKE)
  if (word === '' || word === 'status') return forPerson(await wakeStatus($))
  if (word !== 'lanes' && word !== 'default') return forPerson('Usage: /goal-wake [lanes|default|status]')
  if (word === mode) return forPerson(`Goal wake mode is already ${mode}.\n${await wakeStatus($)}`)
  await $.state.set(WAKE, word, { lasts: 'transcript' })
  if (isParked || planned() === 'monitor') await lookLater($, await liveWork($, true))
  return forPerson(
    word === 'lanes'
      ? 'Goal wake mode: lanes (this session). While child lanes are live, periodic Goal monitor turns are paused; lane deliveries still wake the goal. Prompt cache may expire, so the next resume can cost more.'
      : 'Goal wake mode: default (this session). Periodic Goal monitor turns follow the configured backstop again.',
  )
}

async function wakeStatus($: EngineInterface): Promise<string> {
  const { value: mode = 'default' } = await $.state.get(WAKE)
  const isActive = (await $.state.get(GOAL)).value?.status === 'active'
  const live = await liveWork($, true)
  const agents = live.filter((kind) => kind === 'agent').length
  const lanes = agents === 1 ? '1 child lane' : `${agents} child lanes`
  const isPaused = isActive && mode === 'lanes' && agents > 0
  const effect = !isActive
    ? "no active goal; the mode applies to this session's next goal."
    : isPaused
      ? `periodic Goal monitor turns paused while ${lanes} live.`
      : mode === 'lanes'
        ? 'default scheduling; no live child lanes.'
        : 'default scheduling.'
  const timer = planned()
  return [
    `Goal wake mode: ${mode}`,
    `Effective: ${effect}`,
    live.length === 0
      ? 'Live: no wake sources.'
      : `Live: ${lanes}, ${live.length} wake source${live.length === 1 ? '' : 's'}.`,
    `Monitor timer: ${isParked ? 'parked by /goal-wake lanes' : timer === undefined ? 'not armed' : `armed (${timer})`}.`,
    ...(isPaused
      ? ['Deliveries, questions, provider recovery, pause and Stop are unchanged; prompt cache may expire.']
      : []),
  ].join('\n')
}

export async function goalCompacted($: EngineInterface): Promise<string[]> {
  const { value: goal } = await $.state.get(GOAL)
  if (!goal || goal.status === 'complete') return []
  const reason = goal.reason === undefined ? '' : ` (${goal.reason})`
  return [`The goal of this session is ${goal.status}${reason}. Close it with \`update_goal\`. Objective:\n${goal.objective}`]
}
