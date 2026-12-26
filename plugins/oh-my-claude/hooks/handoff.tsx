import type {
  ClassicEventOf,
  CommandRunInput,
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  PluginRenderInput,
  PluginState,
  PromptSubmitInput,
  SessionMessage,
  TurnCompleteInput,
} from 'claude-code'
import { update } from 'claude-code'
import type { TodoPhase, TodoStatus } from '../types'
import type { Config } from './config'
import { continuationCompacted } from './continuation'
import { sessionFiles } from './files'
import { redact } from './memory-secrets'
import { findPlan } from './plans'
import { isResume } from './resume'
import { errorText, isHuman, STATE_DIR } from './shared'
import { abortTurn, dropTurn } from './turns'

export const HANDOFF_COMMANDS: readonly CommandSpec[] = [
  {
    name: 'handoff',
    description: 'Start a fresh session seeded with a short handoff brief (`/handoff keep` hides the hint)',
    argumentHint: '[keep]',
    immediate: true,
  },
]

const HANDOFF = { plugin: 'oh-my-claude', key: 'handoff' } as const
const MAX_TEXT = 1500
const MAX_FILES = 20
const MAX_TODOS = 20
const MAX_TODO = 200
/** A session is on screen and has its kept values back only a moment after the hook that tells it opens. */
const OPENING_MS = 2000
const LABEL: Partial<Record<TodoStatus, string>> = { in_progress: 'in progress', pending: 'open' }

/**
 * Dollars for a million tokens written to the prompt cache, from omo's own price list, first match wins. The second
 * price is for a request of up to 100,000 tokens.
 * shortcut: list prices, ask Claude Code once it tells a mod what a model costs.
 */
const WRITE_USD: readonly (readonly [RegExp, number, number?])[] = [
  // A dated id of Fable 5, claude-fable-5-20260601, is no Fable 5.2.
  [/fable-5[.-]2(?!\d)/, 10],
  [/fable/, 12.5],
  [/opus-5[.-][56](?!\d)/, 5],
  [/opus/, 6.25],
  [/sonnet-5/, 2.5],
  [/sonnet/, 3.75],
  [/haiku-5[.-]5(?!\d)/, 0.625, 0.125],
  [/haiku/, 1.25],
]

/**
 * What Claude Code writes in the person's name: commands and their output, notices, the summary after /compact. And a
 * dot, which asks for nothing of its own.
 */
const NOT_TYPED =
  /^\s*(?:<(?:command|local-command|bash|task|system)-|\[Request interrupted by|This session is being continued from a|\.\s*$)/

type Opened = ClassicEventOf['classic.SessionStart']

type Session = {
  transcript: string
  tokens: number
  goal?: string
  phases: readonly TodoPhase[]
  /** Lines about a plan or loop that is under way. */
  runs: readonly string[]
  request?: string
  answer?: string
  files: readonly string[]
  cwd: string
  model: string
}

const isTyped = ({ role, text, toolResults }: SessionMessage): boolean =>
  role === 'user' && toolResults === undefined && text.trim() !== '' && !NOT_TYPED.test(text)

const cut = (text: string, max = MAX_TEXT): string =>
  text.trim().length > max ? `${text.trim().slice(0, max)}...` : text.trim()

/** omo's brief, built from what the session holds, without a call to a model. */
export function handoffBrief(session: Session): string {
  const { transcript, tokens, goal, phases, runs, request, answer, files, cwd, model } = session
  const open = phases.flatMap(({ phase, tasks }) =>
    tasks.flatMap(({ task, status }) => (LABEL[status] ? [`- [${LABEL[status]}] ${phase}: ${cut(task, MAX_TODO)}`] : [])),
  )
  const more = open.length > MAX_TODOS ? [`- and ${open.length - MAX_TODOS} more`] : []
  const lead =
    `Handoff from an earlier session (${transcript}).\n` +
    `That session had grown to about ${Math.round(tokens / 1000)}k tokens, so only this brief carries over. ` +
    'Read the old session file if you need more detail.'
  return [
    lead,
    ...(goal ? [`Goal: ${cut(goal)}`] : []),
    ...(open.length > 0 ? [['Open todos:', ...open.slice(0, MAX_TODOS), ...more].join('\n')] : []),
    ...runs,
    ...(request ? [`Last request:\n${cut(request)}`] : []),
    ...(answer ? [`Last answer:\n${cut(answer)}`] : []),
    ...(files.length > 0 ? [['Files touched, most recent first:', ...files.map((path) => `- ${path}`)].join('\n')] : []),
    `Working directory: ${cwd}. Model: ${model}.`,
  ].join('\n\n')
}

/** omo's hint, or undefined when a fresh session saves too little or the model's price is not known. */
export function hintText(
  model: string,
  { tokens, fresh, isOnPlan }: { tokens: number; fresh: number; isOnPlan: boolean },
  minSavingUsd: number,
): string | undefined {
  const rate = WRITE_USD.find(([id]) => id.test(model))
  if (rate === undefined) return undefined
  const [, price, small = price] = rate
  const usd = (count: number) => (count * (count > 100_000 ? price : small)) / 1_000_000
  if (usd(tokens) - usd(fresh) < minSavingUsd) return undefined
  const shown = (value: number) => (value < 0.01 ? 'under $0.01' : `$${value.toFixed(2)}`)
  const size = tokens >= 1_000_000 ? `${(tokens / 1_000_000).toFixed(1)}M` : `${Math.round(tokens / 1000)}k`
  return (
    `The next reply would cost about ${shown(usd(tokens))}${isOnPlan ? ' at API prices' : ''}; ` +
    `a fresh session about ${shown(usd(fresh))}. ` +
    `This session is ${size} tokens and its cache has expired.` +
    (isOnPlan ? ' On your plan it counts toward your usage limits.' : '')
  )
}

async function keep($: EngineInterface, change: PluginState['oh-my-claude']['handoff']): Promise<void> {
  await update($, HANDOFF, (now) => ({ ...now, ...change }), { lasts: 'transcript' })
}

let timer: { cancel: () => void } | undefined
/** Whether a person started the last turn. Nobody waits for a hint after one that started by itself. */
let isAttended = false
/** Whether the hint was shown since the session grew over the limit or was opened. */
let isHinted = false

export async function handoffPrompt($: EngineInterface, e: PromptSubmitInput): Promise<void> {
  timer?.cancel()
  isAttended = isHuman(e.origin)
  if (isAttended && !e.isMeta && !isResume(e)) await keep($, { request: cut(e.text) })
}

/** Notes what only a reply tells, how long the cache lasts and how the person pays, and waits for the cache to expire. */
export async function handoffTurnEnd($: EngineInterface, e: TurnCompleteInput, config: Config): Promise<void> {
  if (e.agentId !== undefined || !config.handoffHint.enabled) return
  const { promptCache, rateLimits } = await $.session.usage()
  if (promptCache?.expiresAt === undefined) return
  const { expiresAt } = promptCache
  // A gateway has a spend limit without any plan.
  await keep($, { expiresAt, isOnPlan: rateLimits.some(({ kind }) => kind !== 'spend_limit') })
  if (isAttended) await hintAt($, config, expiresAt)
}

/** A session that is opened may get the hint again, before its first reply when its cache has expired meanwhile. */
export async function handoffOpened($: EngineInterface, e: Opened, config: Config): Promise<void> {
  timer?.cancel()
  isHinted = false
  if (e.context_tokens !== undefined && config.handoffHint.enabled)
    await hintAt($, config, (await $.clock.now()) + OPENING_MS, e)
}

/** `opened` tells of a session that has no reply yet. */
async function hintAt($: EngineInterface, config: Config, at: number, opened?: Opened): Promise<void> {
  timer?.cancel()
  timer = $.clock.after(Math.max(0, at - (await $.clock.now())), () =>
    showHint($, config, opened).catch((error) => $.ui.log(`handoff: ${errorText(error)}`, { to: 'debug' })),
  )
}

async function showHint($: EngineInterface, config: Config, opened?: Opened): Promise<void> {
  const { minContextTokens, minSavingUsd } = config.handoffHint
  const { context, promptCache } = await $.session.usage({ breakdown: 'summary' })
  const { value: kept } = await $.state.get(HANDOFF)
  const expiresAt = promptCache?.expiresAt ?? (opened?.prompt_cache_likely_expired ? 0 : kept?.expiresAt)
  if (expiresAt === undefined) return
  // The session was opened before that, or a side request of it read the cache meanwhile and kept it.
  if (expiresAt > (await $.clock.now())) return hintAt($, config, expiresAt, opened)
  const { tokens = opened?.context_tokens, breakdown } = context
  if (tokens === undefined || breakdown === undefined || (await $.session.surfaces()).length === 0) return
  if (tokens < minContextTokens) {
    isHinted = false
    return
  }
  if (kept?.isDismissed || isHinted) return
  const hasGoals = !config.disabled_components.includes('goal')
  if (hasGoals && (await $.state.get({ plugin: 'oh-my-claude', key: 'goal' })).value?.status === 'active') return
  const sizeOf = (wanted: string) =>
    breakdown.categories
      .filter(({ kind, id }) => kind === wanted && id !== 'messages')
      .reduce((sum, category) => sum + category.tokens, 0)
  // The next prompt is compacted first, so it does not send the whole session.
  if (tokens >= breakdown.rawMaxTokens - sizeOf('buffer')) return
  const sizes = { tokens, fresh: sizeOf('used'), isOnPlan: kept?.isOnPlan ?? false }
  const text = hintText(await $.session.model(), sizes, minSavingUsd)
  if (text === undefined) return
  isHinted = true
  $.ui.log(`${text} Start fresh with a handoff: /handoff. Keep going: /handoff keep.`)
}

/** What the model said last. The error row of a failed request is only in the other form of the messages. */
async function lastAnswer($: EngineInterface): Promise<string | undefined> {
  const messages = await $.session.messages({ as: 'api' })
  return messages
    .filter(({ role }) => role === 'assistant')
    .map(({ content }) => content.flatMap(({ type, text }) => (type === 'text' ? [String(text)] : [])).join('\n'))
    .findLast((text) => text.trim() !== '')
}

async function openRuns($: EngineInterface): Promise<string[]> {
  const lines = await continuationCompacted($)
  if (lines.length === 0) return lines
  const plan = await findPlan($, await $.session.root(), await $.session.id())
  const next = plan
    ? `Continue with \`/ulw-execute ${plan.name}\`.`
    : 'Its state belongs to the earlier session, so it does not go on by itself here.'
  return lines.map((line) => `${line} ${next}`)
}

/** A new session that holds nothing but the brief, and no turn until the person writes. */
export async function handoffCommand(
  $: EngineInterface,
  e: CommandRunInput,
  { disabled_components: off }: Config,
): Promise<CommandRunResult> {
  const answer = (text: string): CommandRunResult => ({ text, isTextDisplayOnly: true })
  const argument = e.args.trim()
  if (argument === 'keep') {
    timer?.cancel()
    await keep($, { isDismissed: true })
    return answer('Keep going: the hint stays hidden for the rest of this session.')
  }
  if (argument !== '')
    return answer(`Unknown /handoff argument "${argument}". Use /handoff to start fresh or /handoff keep to keep going.`)
  dropTurn()
  await abortTurn($)
  const goal = off.includes('goal') ? undefined : (await $.state.get({ plugin: 'oh-my-claude', key: 'goal' })).value
  const { value: phases = [] } = await $.state.get({ plugin: 'oh-my-claude', key: 'todos' })
  const { value: kept } = await $.state.get(HANDOFF)
  const messages = await $.session.messages()
  const { context } = await $.session.usage({ breakdown: 'summary' })
  const brief = handoffBrief({
    transcript: (await $.session.info()).transcriptPath,
    tokens: context.tokens ?? context.breakdown?.totalTokens ?? 0,
    goal: goal?.status === 'active' ? goal.objective : undefined,
    phases: off.includes('todo') ? [] : phases,
    runs: await openRuns($),
    // The plugin has not seen a request from before it was installed.
    request: kept?.request ?? messages.findLast(isTyped)?.text,
    answer: await lastAnswer($),
    files: (await sessionFiles($)).slice(0, MAX_FILES).map(([path]) => path),
    cwd: await $.session.cwd(),
    model: await $.session.model(),
  })
  if (!(await $.session.surfaces()).includes('terminal')) return answer(await saveBrief($, brief))
  // The conversation cannot be changed while a command still holds it.
  $.clock.after(0, () => startFresh($, brief))
  return answer('Starting a fresh session.')
}

async function startFresh($: EngineInterface, brief: string): Promise<void> {
  const fresh = { messages: [{ role: 'user' as const, text: brief, toolUses: [] }] }
  let refusal = ''
  // The turn that was just ended or dropped holds the conversation for a moment longer. A prompt that waited behind it
  // starts the next one, and is in the brief.
  for (let tries = 0; tries < 20; tries++) {
    await abortTurn($)
    const { skip } = await $.session.load(fresh).catch((error) => ({ skip: errorText(error) }))
    if (skip === undefined) {
      // The model reads the brief itself. This row shows it to the person.
      const content = [{ type: 'text' as const, text: brief }]
      await $.session.append({ message: { type: 'system', name: 'oh-my-claude.brief', content } })
      return
    }
    refusal = skip
    await $.clock.sleep(250)
  }
  for (const line of [`handoff: ${refusal}`, ...(await saveBrief($, brief)).split('\n')]) $.ui.log(line)
}

/** Draws the brief whole at the top of the new session. By itself Claude Code shows the first line. */
export function drawBrief($: EngineInterface, e: PluginRenderInput) {
  const { Text } = $.ui.resolve(e)
  return <Text dimColor>{String(e.props.text)}</Text>
}

/**
 * Leaves the brief in a file where a session cannot be opened from here, and says how to go on from it. Keys are masked
 * and git does not list the file, because the brief quotes the person and lies in their project.
 */
async function saveBrief($: EngineInterface, brief: string): Promise<string> {
  const folder = `${await $.session.root()}/${STATE_DIR}/handoff`
  const path = `${folder}/${await $.session.id()}.md`
  await $.fs.write(`${folder}/.gitignore`, '*\n', { ifVersion: 0 })
  // A key block that the brief cut off has no end, and `redact` finds whole ones only.
  const masked = redact(brief).replace(/-----BEGIN [A-Za-z0-9 ]{1,64}-----[\s\S]*?\.\.\.$/gm, '***')
  await $.fs.write(path, `${masked}\n`)
  return `Handoff written to ${path}.\nRun \`/clear\`, then send: Read ${path} and continue.`
}
