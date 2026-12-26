// Rules and messages from https://github.com/code-yeongyu/senpi (MIT), builtin/loop-guard, for Claude Code's tools.

import type {
  EngineInterface,
  NextOrigin,
  PromptSubmitInput,
  ToolCallInput,
  ToolCallResult,
  TurnCompleteInput,
  TurnStepInput,
} from 'claude-code'
import { isHuman, likeness } from './shared'
import { type NextTurn, noteGuardCut } from './turns'

const CALLS_REMEMBERED = 64
const IDENTICAL_RUN = 3
const DISCOVERY_REPEATS = 3
const SIMILAR_RUN = 5
const SIMILARITY = 0.85
const CYCLE_PERIODS = [2, 3, 4, 5, 6]
const CYCLE_REPEATS = 3
const REMINDERS_BEFORE_REFUSAL = 2
const REFUSALS_BEFORE_TURN_END = 3
const DISCOVERY = 'ListMcpResourcesTool'

type Input = Readonly<Record<string, unknown>>
/** `target` is what the call works on. `likeness` compares the arguments with the call before, 0 after another tool. */
type Call = { toolName: string; argsJson: string; signature: string; target: unknown; likeness: number }

type Repeated = { toolName: string; count: number; fingerprint: string }
export type Detection =
  | ({ kind: 'identical' } & Repeated)
  | ({ kind: 'discovery' } & Repeated)
  | ({ kind: 'similar'; similarity: number } & Repeated)
  | { kind: 'cycle'; period: number; count: number; cycleTools: string[]; fingerprint: string }

/** One repeated call from its first reminder on, until the conversation makes another one. */
type Episode = Repeated & { blocked: number }

/** What one conversation called lately, and the last reminder of each kind while its pattern goes on. */
export type History = {
  calls: Call[]
  reminded: Map<Detection['kind'], { fingerprint: string; count: number }>
  episodes: Map<'identical' | 'discovery', Episode>
}

export const newHistory = (): History => ({ calls: [], reminded: new Map(), episodes: new Map() })

/** The arguments as text, the same for any order of their keys. */
function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const entries = Object.entries(value).filter(([, entry]) => entry !== undefined)
  return `{${entries
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`)
    .join(',')}}`
}

const haveOwnTargets = (calls: readonly Call[]): boolean =>
  calls.every(({ target }) => typeof target === 'string' && target !== '') &&
  new Set(calls.map(({ target }) => target)).size === calls.length

const runLength = (calls: readonly Call[], isSame: (call: Call) => boolean): number =>
  calls.length - 1 - calls.findLastIndex((call) => !isSame(call))

/** Listing the resources of one server and of all servers by turns is one search. */
function findDiscovery(calls: readonly Call[]): Detection | undefined {
  const lists = calls.slice(calls.length - runLength(calls, ({ toolName }) => toolName === DISCOVERY))
  const named = lists.findLast(({ argsJson }) => argsJson !== '{}')
  if (named === undefined || !/^\{"server":"(?:[^"\\]|\\.)+"\}$/.test(named.argsJson)) return undefined
  const run = lists.slice(
    lists.length - runLength(lists, ({ signature, argsJson }) => signature === named.signature || argsJson === '{}'),
  )
  const unnamed = run.filter(({ argsJson }) => argsJson === '{}').length
  const count = Math.min(run.length - unnamed, unnamed)
  if (count < DISCOVERY_REPEATS) return undefined
  return { kind: 'discovery', toolName: DISCOVERY, count, fingerprint: named.signature }
}

function findIdentical(calls: readonly Call[], { toolName, signature }: Call): Detection | undefined {
  const count = runLength(calls, (call) => call.signature === signature)
  return count < IDENTICAL_RUN ? undefined : { kind: 'identical', toolName, count, fingerprint: signature }
}

function findCycle(calls: readonly Call[]): Detection | undefined {
  for (const period of CYCLE_PERIODS) {
    const cycle = calls.slice(-period)
    if (calls.length < period * CYCLE_REPEATS || new Set(cycle.map(({ signature }) => signature)).size < 2) continue
    const start = calls.length - period
    const differs = calls.findLastIndex((call, i) => i < start && call.signature !== calls[i + period]?.signature)
    const count = Math.floor((calls.length - 1 - differs) / period)
    if (count < CYCLE_REPEATS) continue
    const fingerprint = cycle.map(({ signature }) => signature).join('\x01')
    return { kind: 'cycle', period, count, cycleTools: cycle.map(({ toolName }) => toolName), fingerprint }
  }
  return undefined
}

function findSimilar(calls: readonly Call[], { toolName }: Call): Detection | undefined {
  const count = runLength(calls, (call) => call.toolName === toolName)
  const run = calls.slice(calls.length - count)
  if (count < SIMILAR_RUN || new Set(run.map(({ argsJson }) => argsJson)).size === 1) return undefined
  if (haveOwnTargets(run)) return undefined
  const similarity = run.slice(1).reduce((total, call) => total + call.likeness, 0) / (count - 1)
  return similarity < SIMILARITY ? undefined : { kind: 'similar', toolName, count, similarity, fingerprint: toolName }
}

function highestCount(found: Detection): number {
  if (found.kind === 'cycle') return Math.floor(CALLS_REMEMBERED / found.period)
  return found.kind === 'discovery' ? CALLS_REMEMBERED / 2 : CALLS_REMEMBERED
}

/** Whether to speak of a pattern now: when it is new, at twice the last count, and once when the window is full. */
function isDue({ reminded }: History, found: Detection): boolean {
  const before = reminded.get(found.kind)
  const highest = highestCount(found)
  const isNews =
    before === undefined || found.count >= before.count * 2 || (before.count < highest && found.count >= highest)
  if (isNews) reminded.set(found.kind, found)
  return isNews
}

/** Adds a call to its conversation. Answers the pattern to remind of, and how often the call is now refused. */
export function noteCall(
  history: History,
  toolName: string,
  input: Input,
  target?: unknown,
): { found?: Detection; blocked: number } {
  const { calls, reminded, episodes } = history
  const argsJson = canonical(input)
  const before = calls.at(-1)
  const last: Call = {
    toolName,
    argsJson,
    signature: `${toolName}\0${argsJson}`,
    target,
    likeness: before?.toolName === toolName ? likeness(before.argsJson, argsJson) : 0,
  }
  calls.push(last)
  if (calls.length > CALLS_REMEMBERED) calls.shift()
  for (const [kind, { fingerprint }] of episodes) {
    const isSameSearch = kind === 'discovery' && last.signature === `${DISCOVERY}\0{}`
    if (fingerprint !== last.signature && !isSameSearch) episodes.delete(kind)
  }
  const refused = [episodes.get('discovery'), episodes.get('identical')].find(
    (episode) => episode !== undefined && episode.count >= REMINDERS_BEFORE_REFUSAL,
  )
  const patterns = [
    findDiscovery(calls),
    findIdentical(calls, last),
    findCycle(calls),
    findSimilar(calls, last),
  ].filter((pattern) => pattern !== undefined)
  for (const [kind, { fingerprint }] of reminded)
    if (!patterns.some((pattern) => pattern.kind === kind && pattern.fingerprint === fingerprint)) reminded.delete(kind)
  const found = patterns.find((pattern) => isDue(history, pattern))
  if (found?.kind === 'identical' || found?.kind === 'discovery') {
    const episode = episodes.get(found.kind) ?? { ...found, count: 0, blocked: 0 }
    episode.count++
    episodes.set(found.kind, episode)
  }
  if (refused !== undefined) refused.blocked++
  return { ...(found && { found }), blocked: refused?.blocked ?? 0 }
}

const RECOVER =
  'Do not retry any of the blocked arguments. Reuse prior results, or re-plan from the current goal and choose a genuinely different target or tool.'

export function reminder(found: Detection): string {
  if (found.kind === 'cycle') {
    const pattern = found.cycleTools.join(' -> ')
    return `LOOP GUARD - REPEATING TOOL-CALL PATTERN: your recent tool calls repeat the cycle [${pattern}] ${found.count} times (period ${found.period}). A fixed rotation usually means waiting, guessing, or searching without a discriminator:
- if this is a wait/poll rotation (spawn then peek, write then check), replace the rotation with the monitor/watch tool and react to the decisive event instead;
- if this is a search rotation, change ONE axis decisively: broader query, different tool, or a different source - repeating the same rotation at the same parameters will not find new information;
- if the cycle is genuinely progressing (each rotation moves distinct work forward), keep going - but say what each rotation accomplished so the next rotation can end.`
  }
  const { toolName, count } = found
  if (found.kind === 'identical')
    return `LOOP GUARD - IDENTICAL TOOL CALLS: you called \`${toolName}\` ${count} times in a row with the EXACT same arguments. Reuse the result before deciding whether anything has changed:
- reuse the result you already received from this exact call;
- if you were re-checking for new output or state, switch to the monitor/watch tool or change one parameter deliberately (filter, offset, query);
- if nothing is actually changing, stop calling this tool, state what is blocking you, and try a different tool or ask the user.
Do not call \`${toolName}\` again with identical arguments.`
  if (found.kind === 'discovery')
    return `LOOP GUARD - REPEATED RESOURCE DISCOVERY: you called \`${toolName}\` at least ${count} times each with the same named server and with no server filter.
Reuse the listings you already received. Switching between those two scopes is not a new search; if you still need information, choose a genuinely different target or tool.`
  return `LOOP GUARD - NEAR-IDENTICAL TOOL CALLS: your last ${count} calls to \`${toolName}\` had arguments about ${Math.round(found.similarity * 100)}% identical (bigram similarity over canonical args). This may be legitimate batch work - or it may be a lazy loop that only LOOKS like progress. Attention check:
- if these calls target genuinely different inputs (distinct files, queries, offsets), continue deliberately - but consider batching or widening the scope instead of one call per tiny variation;
- if you are scanning output incrementally (reads, peeks, polls), widen the window once or use the monitor/watch tool rather than nudging parameters;
- if the results keep saying the same thing, change strategy now - a different tool, a wider query, or asking the user beats a sixth near-copy.`
}

export function noticeLine(found: Detection): string {
  if (found.kind === 'cycle')
    return `⚠ Loop guard · repeating pattern ×${found.count} (period ${found.period}) · Tool-call cycle [${found.cycleTools.join(' -> ')}]. The agent was told to break the rotation or justify the progress.`
  const { toolName, count } = found
  if (found.kind === 'identical')
    return `⚠ Loop guard · identical calls ×${count} (${toolName}) · Same tool, same arguments, again. The agent was told to reuse the result or change the call.`
  if (found.kind === 'discovery')
    return `⚠ Loop guard · repeated resource discovery (${toolName}) · The agent was told to reuse the scoped and unfiltered listings instead of reissuing them.`
  return `⚠ Loop guard · near-identical calls ×${count} (${toolName}) · Argument similarity ~${Math.round(found.similarity * 100)}%. The agent was told to verify this is distinct work, not a lazy loop.`
}

/** Reading what a background task has written so far is how Claude Code polls. */
export function refusal(toolName: string, input: Input, count: number): string {
  const isPolling = toolName === 'Read' && /\/tasks\/[^/]+\.output$/.test(String(input.file_path))
  const advice = isPolling
    ? 'Stop polling this target. If you need to wait for a change, arm a monitor or rely on a completion notification when this mode supports it; otherwise re-plan or choose a different tool.'
    : 'Reuse the existing result, stop repeating this call, and re-plan from the current goal or choose a different tool.'
  return `Loop guard blocked repeated call ${count} to \`${toolName}\` after two warnings for this loop. ${advice}`
}

const interrupted = ({ tool, blocked }: { tool: string; blocked: number }): string =>
  `Loop guard interrupted the turn after blocking ${blocked} repeated calls to ${tool}.`

/**
 * The argument that names what a call works on. Calls that each name another one are batch work, however alike they
 * look. omo has this rule for its tools that read, poll and send. There one call or script cell can start many agents
 * and edit or read many places. Claude Code sends a call for each, and most of its text is the same path or prompt.
 */
const TARGETS: Record<string, string> = {
  Read: 'file_path',
  Edit: 'file_path',
  Write: 'file_path',
  WebFetch: 'url',
  Agent: 'description',
  SendMessage: 'to',
  TaskUpdate: 'taskId',
  'mcp__plugin_oh-my-claude_lsp__diagnostics': 'filePath',
}

/** For a program of this plugin the whole command counts, since most of it is the program's path. */
const targetOf = (tool: string, input: Input, pluginRoot: string): unknown =>
  tool === 'Bash' && String(input.command).includes(`${pluginRoot}/`) ? input.command : input[TARGETS[tool] ?? '']

/** Tools that wait for what comes next. The model calls them over and over by design, and each answer may be news. */
const WAITS = new Set(['Poll', 'wait', 'Yield', 'ReadNotifications', 'WaitForMcpServers'])

/** Whether a call scrolls or presses a key in a browser or an app. That moves the page on, so the next one is new. */
const movesOn = (tool: string, { action = tool }: Input): boolean =>
  /^mcp__.*computer/.test(tool) && /(?:^|_)(?:scroll|key)$/.test(String(action))

const MAIN = 'main'
const histories = new Map<string, History>()
const turnsToEnd = new Map<string, { tool: string; blocked: number }>()
let recovery: NextTurn | undefined

/**
 * Takes the first look at a call. Answers what the model reads beside its answer, or why it is refused. Calls that a
 * plugin makes by itself do not count.
 */
export async function loopGuardBeforeTool(
  $: EngineInterface,
  e: ToolCallInput,
  origin: NextOrigin,
): Promise<{ note?: string; deny?: string }> {
  const { tool, tool_use_id: _id, agentId, requestMeta: _meta, ...rest } = e
  if (agentId === undefined && origin.plugin !== 'engine') return {}
  const conversation = agentId ?? MAIN
  // The turn is over. What the same message calls after that does not run either.
  const end = turnsToEnd.get(conversation)
  if (end !== undefined) return { deny: interrupted(end) }
  if (WAITS.has(tool) || movesOn(tool, rest)) {
    histories.delete(conversation)
    return {}
  }
  const input: Record<string, unknown> = rest
  // omo's shell call has no such label, and new words for the same command make no new call.
  if (tool === 'Bash') delete input.description
  const history = histories.get(conversation) ?? newHistory()
  histories.set(conversation, history)
  const { found, blocked } = noteCall(history, tool, input, targetOf(tool, input, $.plugin.root))
  if (found !== undefined && agentId === undefined) $.ui.log(noticeLine(found))
  const note = found && { note: reminder(found) }
  if (blocked === 0) return { ...note }
  const deny = refusal(tool, input, blocked)
  if (blocked >= REFUSALS_BEFORE_TURN_END) turnsToEnd.set(conversation, { tool, blocked })
  // What follows is said once for each loop, however often it ends a turn.
  if (blocked !== REFUSALS_BEFORE_TURN_END) return { ...note, deny }
  // Nothing starts a new turn of an agent, so it reads here what the main conversation reads at the start of the next.
  if (agentId !== undefined) return { ...note, deny: `${deny} ${RECOVER}` }
  $.ui.log(
    `! Loop guard · turn interrupted (${tool}) · The agent ignored two warnings and repeated ${blocked} calls after blocking began.`,
  )
  return { ...note, deny }
}

/** Puts a reminder beside the answer of a call. A refused call has room for one text only. */
export function withNote(answer: ToolCallResult, note: string | undefined): ToolCallResult {
  if (note === undefined) return answer
  if (answer.deny !== undefined) return { deny: `${answer.deny}\n\n${note}` }
  return { ...answer, context: [...(answer.context ?? []), note] }
}

/**
 * The person's words begin new work, and so do a prompt they scheduled and an event that wakes the session. Asking for
 * the same thing at each of those is how Claude Code watches something, while a turn of this plugin brings no news.
 */
export function loopGuardPrompt({ origin, turnId }: PromptSubmitInput): void {
  const isWakeUp = turnId === undefined && origin.kind === 'task-notification'
  if (!isHuman(origin) && !isWakeUp && origin.kind !== 'scheduled-trigger') return
  histories.delete(MAIN)
  if (!isHuman(origin)) return
  turnsToEnd.delete(MAIN)
  recovery = undefined
}

/**
 * Ends the turn of a conversation that repeats what was refused, before its next request, so that the refusals are in
 * it. Answers the last words of the turn, which are empty when another turn follows. Only the main turn can be cut off,
 * and no automatic turn follows one that was. An agent goes on once and then ends with those words.
 */
export async function loopGuardStep(
  $: EngineInterface,
  { agentId, turnId }: TurnStepInput,
): Promise<string | undefined> {
  const end = turnsToEnd.get(agentId ?? MAIN)
  if (end === undefined) return undefined
  const isFirst = end.blocked === REFUSALS_BEFORE_TURN_END
  turnsToEnd.delete(agentId ?? MAIN)
  if (agentId !== undefined) return isFirst ? undefined : interrupted(end)
  if (isFirst)
    recovery = {
      shown: interrupted(end),
      hidden: `The loop guard stopped the previous turn because you kept calling \`${end.tool}\` with arguments that had already been blocked. ${RECOVER}`,
    }
  noteGuardCut()
  await $.turn.abort({ turnId })
  return isFirst ? '' : interrupted(end)
}

/** One turn that starts the work afresh after the guard ended one. If it repeats the call too, none follows. */
export function loopGuardTurnEnd({ agentId, reason }: TurnCompleteInput): NextTurn | undefined {
  turnsToEnd.delete(agentId ?? MAIN)
  if (agentId !== undefined) {
    histories.delete(agentId)
    return undefined
  }
  // A turn that Claude Code did not let the guard end has gone on to its own answer.
  const turn = reason === 'aborted' ? recovery : undefined
  recovery = undefined
  return turn
}
