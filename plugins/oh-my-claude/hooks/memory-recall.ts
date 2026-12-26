import type { ApiMessage, EngineInterface } from 'claude-code'
import { update } from 'claude-code'
import type { MemoryActivity } from '../types'
import type { Config } from './config'
import { answerModel } from './delegation'
import { clip, type Moment, momentsSince, type Nudge, nudgeProblem, renderNudge, renderReseed, renderWake, TOOLS } from './memory-kibitzer'
import { planQueries, rankNotes, toolTexts } from './memory-search'
import { redact } from './memory-secrets'
import { AGREEMENTS, type Note, readNotes } from './memory-store'
import { errorText } from './shared'

const COOLDOWN = { wakes: 2, ms: 600_000 }
const QUIET_MS = 90_000
const WAKE_MS = 300_000
/** 60 percent of upstream's 48000 tokens, at four characters a token. */
const TALK_CHARS = 115_200
/** How long the prompt cache keeps what a call marked. */
const CACHE_MS = 300_000
const READ_CHARS = 6000

const ACTIVITY = { plugin: 'oh-my-claude', key: 'memory_activity' } as const
const KNOWN = { plugin: 'oh-my-claude', key: 'memory_known' } as const

/**
 * What the advisor holds for one session.
 * shortcut: a hint that waits is lost when the session ends, and looked for again after a resume. Keep it with the
 * conversation if that costs too many calls.
 */
const freshMind = (session: string) => ({
  session,
  prompts: [] as string[],
  tools: [] as string[][],
  offered: new Set<string>(),
  held: [] as Nudge[],
  talk: [] as ApiMessage[],
  calledAt: 0,
  cursor: 0,
  shownAt: [] as number[],
  failures: 0,
  quietUntil: 0,
  isAwake: false,
  next: undefined as Moment | undefined,
})
type Mind = ReturnType<typeof freshMind>
let mind = freshMind('')

async function mindOf($: EngineInterface): Promise<Mind> {
  const session = await $.session.id()
  if (mind.session !== session) {
    mind = freshMind(session)
    if ((await $.state.get(ACTIVITY)).value?.waiting) await report($, () => ({ waiting: 0 }))
  }
  return mind
}

async function report($: EngineInterface, change: (now: MemoryActivity) => Partial<MemoryActivity>): Promise<void> {
  const none = { wakes: 0, waiting: 0, surfaced: 0 }
  await update($, ACTIVITY, (now = none) => ({ ...now, ...change(now) }), { lasts: 'transcript' })
}

/** Notes this session has shown or read. They are never a hint again. */
async function knownNotes($: EngineInterface): Promise<ReadonlySet<string>> {
  return new Set((await $.state.get(KNOWN)).value ?? [])
}

/** Call it for each note the model reads or writes itself. */
export async function markKnown($: EngineInterface, paths: readonly string[]): Promise<void> {
  const now = await mindOf($)
  const waiting = now.held.length
  now.held = now.held.filter(({ path }) => !paths.includes(path))
  if (now.held.length < waiting) await report($, () => ({ waiting: now.held.length }))
  const known = await knownNotes($)
  // Claude may read several notes at once.
  if (paths.some((path) => !known.has(path)))
    await update($, KNOWN, (before = []) => [...new Set([...before, ...paths])], { lasts: 'transcript' })
}

/** Remembers what the conversation is about. Call it for every prompt and tool call of the main conversation. */
export async function noteSubject($: EngineInterface, subject: string | Record<string, unknown>): Promise<void> {
  const now = await mindOf($)
  if (typeof subject === 'string') now.prompts = [subject, ...now.prompts].slice(0, 6)
  else now.tools = [toolTexts(subject).reverse(), ...now.tools].slice(0, 8)
}

/** Looks for stored notes that fit the conversation, and wakes the advisor only when there is a new one. */
export async function lookForNotes($: EngineInterface, config: Config, folder: string, moment: Moment): Promise<void> {
  const now = await mindOf($)
  now.next = moment
  if (now.isAwake) return
  now.isAwake = true
  try {
    while (now.next !== undefined) {
      const next: Moment = now.next
      now.next = undefined
      await wake($, config, folder, now, next)
    }
  } finally {
    now.isAwake = false
  }
}

async function wake($: EngineInterface, config: Config, folder: string, now: Mind, moment: Moment): Promise<void> {
  const { max_items: max, tool_budget: budget } = config.memory.recall
  const queries = planQueries(now.prompts, now.tools.flat())
  if (max === 0 || queries.length === 0) return
  const notes = (await readNotes($, folder)).filter((note) => note.path !== AGREEMENTS)
  const known = new Set([...(await knownNotes($)), ...now.held.map(({ path }) => path)])
  const candidates = rankNotes(notes, queries, max, known).filter(({ path }) => !now.offered.has(path))
  const startedAt = await $.clock.now()
  now.shownAt = now.shownAt.filter((at) => at > startedAt - COOLDOWN.ms)
  if (candidates.length === 0 || now.shownAt.length >= COOLDOWN.wakes || startedAt < now.quietUntil) return
  const model = await answerModel($, config)
  if (model === undefined) return

  const { moments, cursor } = momentsSince(await $.session.messages(), now.cursor)
  const isRecorded = moments.some((one) => (moment.id === undefined ? one.text === moment.text : one.id === moment.id))
  if (!isRecorded) moments.push({ ...moment, cursor: cursor + 1 })
  const envelope = { session: now.session, max, budget }
  const task = now.prompts.at(-1) ?? ''
  // Once the cache has let go of it, a long conversation would be paid for in full again to judge one more note.
  const isStale = now.talk.length > 0 && startedAt - now.calledAt > CACHE_MS
  const startsAnew = isStale || JSON.stringify(now.talk).length > TALK_CHARS
  const text = startsAnew
    ? renderReseed(envelope, cursor, task, [...now.offered].filter((path) => !known.has(path)), [...known]) +
      renderWake(envelope, moments, candidates)
    : renderWake(envelope, moments, candidates, now.talk.length === 0 ? task : undefined)
  const before = startsAnew ? [] : now.talk
  now.talk = before
  for (const { path } of candidates) now.offered.add(path)

  const accepted: Nudge[] = []
  const failure = await converse($, config, now, { model, text, notes, known, accepted, startedAt }).catch(errorText)
  // The person has moved on to another conversation meanwhile.
  if (now !== (await mindOf($))) return
  const endedAt = await $.clock.now()
  await report($, ({ wakes }) => ({ wakes: wakes + 1, lastWakeAt: endedAt, hasFailed: failure !== undefined }))
  if (failure !== undefined) {
    now.talk = before
    for (const { path } of candidates) now.offered.delete(path)
    now.failures += 1
    const wait = Math.min(300_000, 1000 * 2 ** (now.failures - 1)) * (0.5 + 0.5 * Math.random())
    now.quietUntil = endedAt + Math.max(1000, wait)
    $.ui.log(`memory: Kibitzer: ${failure}`, { to: 'debug' })
    if (now.failures === 3) $.ui.log(gateFailed(failure))
    return
  }
  now.failures = 0
  now.cursor = cursor
  const readMeanwhile = await knownNotes($)
  const hints = accepted.filter(({ path }) => !readMeanwhile.has(path))
  if (hints.length === 0) return
  now.shownAt.push(startedAt)
  now.held.push(...hints)
  await report($, () => ({ waiting: now.held.length }))
}

/** `$.ui.log` draws one line, so what upstream puts on several is joined by dots here and below. */
const gateFailed = (cause: string): string =>
  `✗ Kibitzer gate failed · ${cause} · ` +
  'Kibitzer failed while judging the recalled memory candidates for the previous turn. · after 3 consecutive ' +
  'failures; set categories.quick.model in ~/.claude/oh-my-claude/settings.jsonc to a model that answers'

type Wake = {
  model: string
  text: string
  notes: readonly Note[]
  known: ReadonlySet<string>
  accepted: Nudge[]
  startedAt: number
}

/** Lets the advisor read and decide. Answers why it failed, or nothing when it ended by itself or at a limit. */
async function converse($: EngineInterface, config: Config, now: Mind, turn: Wake): Promise<string | undefined> {
  const { max_items: max, tool_budget: budget } = config.memory.recall
  const { effort = 'low' } = config.categories.quick ?? {}
  const persona = await $.fs.read(`${$.plugin.root}/prompts/kibitzer.md`)
  now.talk = appendBlocks(now.talk, 'user', [{ type: 'text', text: turn.text }])
  let calls = 0
  while (calls < budget && turn.accepted.length < max) {
    const left = turn.startedAt + WAKE_MS - (await $.clock.now())
    if (left <= 0) return undefined
    const reply = await $.model.complete({
      model: turn.model,
      effort,
      system: [{ text: persona, cache: true }],
      prompt: marked(now.talk),
      tools: TOOLS,
      timeoutMs: Math.min(QUIET_MS, left),
    })
    now.calledAt = await $.clock.now()
    // Saying nothing at all and running out of time are silence, not failure.
    if (!reply.isAnswered) return reply.reason === 'api-error' ? `${reply.error} ${reply.status ?? ''}`.trim() : undefined
    const blocks = reply.content ?? [{ type: 'text', text: reply.text }]
    now.talk = appendBlocks(now.talk, 'assistant', blocks)
    const results: ApiMessage['content'] = []
    for (const use of blocks.filter((block) => block.type === 'tool_use')) {
      calls += 1
      const input: Record<string, unknown> = typeof use.input === 'object' && use.input !== null ? { ...use.input } : {}
      const { text, isError } =
        calls > budget
          ? refused('The tool budget of this turn is used up.')
          : await advisorTool($, turn, max, String(use.name), input).catch((error) => refused(errorText(error)))
      results.push({ type: 'tool_result', tool_use_id: use.id, content: text, is_error: isError })
    }
    if (results.length === 0) return undefined
    now.talk = appendBlocks(now.talk, 'user', results)
  }
  return undefined
}

/** The conversation with its end marked for the prompt cache, so the next call pays in full only for what is new. */
const marked = (talk: readonly ApiMessage[]): ApiMessage[] =>
  talk.map(({ role, content }, i) => ({
    role,
    content: content.map((block, j) =>
      i === talk.length - 1 && j === content.length - 1 ? { ...block, cache_control: { type: 'ephemeral' } } : block,
    ),
  }))

function appendBlocks(talk: readonly ApiMessage[], role: ApiMessage['role'], content: ApiMessage['content']): ApiMessage[] {
  const last = talk.at(-1)
  if (last?.role !== role) return [...talk, { role, content }]
  return [...talk.slice(0, -1), { role, content: [...last.content, ...content] }]
}

/**
 * Whether the person's rules let Claude read a file without a question, since nobody can answer one here. A rule may
 * name the project's folder as it was opened (`start`) or where it really is (`root`).
 */
async function mayRead($: EngineInterface, start: string, root: string, file: string): Promise<boolean> {
  for (const file_path of new Set([file, file.replace(root, () => start)]))
    if ((await $.tool.check({ tool: 'Read', input: { file_path } })).decision !== 'allow') return false
  return true
}

type Answer = { text: string; isError: boolean }
const answered = (text: string): Answer => ({ text, isError: false })
const refused = (text: string): Answer => ({ text, isError: true })

async function advisorTool(
  $: EngineInterface,
  turn: Wake,
  max: number,
  name: string,
  input: Record<string, unknown>,
): Promise<Answer> {
  const text = (key: string) => (typeof input[key] === 'string' ? input[key] : '')
  if (name === 'nudge') {
    const nudge = { path: text('path'), hint: text('hint') }
    const exists = turn.notes.some((note) => note.path === nudge.path)
    const problem = nudgeProblem(nudge, exists, turn.known, turn.accepted, max)
    if (problem !== undefined) return refused(`Nudge rejected: ${problem} Correct the call once, or end the run.`)
    turn.accepted.push(nudge)
    const end = turn.accepted.length < max ? '' : ` The maxItems limit (${max}) is reached; the run ends here.`
    return answered(`Nudge recorded for ${nudge.path}.${end}`)
  }
  if (name === 'memory') {
    if (text('operation') !== 'read')
      return answered(redact(JSON.stringify({ results: rankNotes(turn.notes, [text('query')], 8) })))
    const note = turn.notes.find(({ path }) => path === text('path'))
    if (note === undefined) return refused(`"${text('path')}" is not a stored memory.`)
    return answered(clip(`description: ${note.description}\n\n${note.body}`, READ_CHARS))
  }
  if (name === 'session_entries') {
    const { moments } = momentsSince(await $.session.messages(), Number(input.since) || 0)
    const page = moments.slice(0, 30).map((one) => ({ ...one, id: undefined, text: clip(one.text, 600) }))
    return answered(JSON.stringify(page))
  }
  const start = await $.session.root()
  const root = (await $.fs.stat(start, { resolve: true })).realPath ?? ''
  const path = text('path')
  const target = (await $.fs.stat(path.startsWith('/') ? path : `${root}/${path}`, { resolve: true })).realPath ?? ''
  if (root === '' || !`${target}/`.startsWith(`${root}/`)) return refused(`"${path}" is outside the workspace.`)
  if (name === 'read') {
    if (!(await mayRead($, start, root, target))) return refused(`"${path}" may not be read here.`)
    const from = Math.max(0, (Number(input.offset) || 1) - 1)
    const lines = (await $.fs.read(target)).split('\n').slice(from, from + (Number(input.limit) || Infinity))
    return answered(clip(lines.join('\n'), READ_CHARS))
  }
  if (name !== 'grep') return refused(`There is no tool named "${name}".`)
  const options = ['-rInEH', '--null', '--exclude-dir=.git', '--exclude-dir=node_modules']
  if (text('glob') !== '') options.push(`--include=${text('glob')}`)
  const found = await $.process.run(['grep', ...options, '-e', text('pattern'), '--', target], { timeoutMs: 10_000 })
  const lines = found.stdout.split('\n', 41).flatMap((line) => {
    const [file = '', match] = line.split('\0')
    return match === undefined ? [] : [{ file, match }]
  })
  const files = [...new Set(lines.map(({ file }) => file))]
  const readable = await Promise.all(files.map((file) => mayRead($, start, root, file)))
  const shown = lines
    .slice(0, 40)
    .filter(({ file }) => readable[files.indexOf(file)])
    .map(({ file, match }) => clip(`${file.replace(`${root}/`, '')}:${match}`, 200))
  return answered([...shown, ...(lines.length > 40 ? ['(more matches were left out)'] : [])].join('\n') || 'No matches.')
}

export async function takeHints($: EngineInterface): Promise<string[]> {
  const now = await mindOf($)
  const hints = now.held
  if (hints.length === 0) return []
  now.held = []
  await markKnown($, hints.map(({ path }) => path))
  await report($, ({ surfaced }) => ({ waiting: 0, surfaced: surfaced + hints.length }))
  const lines = [...hints.map(({ hint }) => `recalled memory: ${hint}`), ...hints.map(({ path }) => path)]
  $.ui.log(['✦ Kibitzer !', ...lines].join(' · '))
  return hints.map(renderNudge)
}

/** After a compaction waiting hints are dropped, and the advisor reads the shorter conversation from its start. */
export async function forgetHints($: EngineInterface): Promise<void> {
  const now = await mindOf($)
  now.held = []
  now.cursor = 0
  await report($, () => ({ waiting: 0 }))
}
