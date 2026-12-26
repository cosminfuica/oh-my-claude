import type {
  CommandRunInput,
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  PromptSubmitInput,
  ToolCallInput,
  TurnCompleteInput,
} from 'claude-code'
import type { MemoryCounts } from '../types'
import type { Config } from './config'
import { agreementRefusal, agreementsCommand } from './memory-agreements'
import { doctorCommand } from './memory-doctor'
import { adoptChanges, adoptNotes, commitNotes, inTurn, saveHistory, secretRefusal } from './memory-history'
import type { Moment } from './memory-kibitzer'
import { isPersonFile, peopleCommand, PERSON_FORMAT } from './memory-people'
import { forgetProjects, projectNotes } from './memory-projects'
import { forgetHints, lookForNotes, markKnown, noteSubject, takeHints } from './memory-recall'
import { dreamCommand, reflectCommand } from './memory-run-commands'
import { dreamWhenDue, finishRun, isRunAgent, reflectWhenDue, sweepRuns } from './memory-runs'
import { redact } from './memory-secrets'
import {
  AGREEMENTS,
  INDEX,
  isAgreements,
  memoryFolder,
  pathInside,
  pointsTo,
  pointTo,
  projectKey,
  readNotes,
} from './memory-store'
import { searchCommand } from './memory-transcripts'
import { isResume } from './resume'
import { errorText, isHuman, readText, type ToolAnswer } from './shared'
import { isPrintRun } from './todo'

export const MEMORY_COMMANDS: readonly CommandSpec[] = [
  { name: 'remember', description: 'Persist text to long-term memory via a memory turn.', argumentHint: '<text>' },
  {
    name: 'search',
    description: 'Search past session transcripts and show scored, numbered results.',
    argumentHint: '<query> [--include-hidden]',
  },
  {
    name: 'agreements',
    description: 'List, add, acknowledge, or drop your standing agreements with the agent.',
    argumentHint: '[list] | add [--project] <text> | ack <id> | drop <id>',
  },
  {
    name: 'people',
    description: "Show the people roster and relationship graph, one person's record, or ask about them.",
    argumentHint: '[<name>] [--all] [--ask "<question>"]',
  },
  {
    name: 'reflect',
    description: 'Request a memory reflection run now, optionally scoped and focused.',
    argumentHint: '[--recent N | --conversation <ids>] [focus]',
  },
  {
    name: 'dream',
    description: 'Request a manual multi-conversation memory dream run.',
    argumentHint: '[--auto | --recent N | --conversation <ids> | --from transcript:<path>] [--to <doc>] [focus]',
  },
  { name: 'memory-doctor', description: 'Run deterministic memory health checks.', argumentHint: '[--json]' },
]

const REMEMBER =
  '[MEMORY REQUEST] Persist this as long-term memory if appropriate. Use your memory tools: ' +
  'choose the most appropriate memory file (create one if no relevant file exists), avoid ' +
  'duplicates, match the existing formatting of the file, then briefly confirm what you ' +
  'remembered and where you stored it.'

const COUNTS = { plugin: 'oh-my-claude', key: 'memory_counts' } as const

async function count($: EngineInterface, change: (now: MemoryCounts) => Partial<MemoryCounts>): Promise<MemoryCounts> {
  const now = (await $.state.get(COUNTS)).value ?? { prompts: 0, savedAt: 0, hasCompacted: false }
  const next = { ...now, ...change(now) }
  await $.state.set(COUNTS, next, { lasts: 'transcript' })
  return next
}

/** Lets the recall advisor look without holding up the prompt or tool that woke it. */
function look($: EngineInterface, config: Config, folder: string, moment: Moment): void {
  $.clock.after(0, () =>
    lookForNotes($, config, folder, moment).catch((error) => $.ui.log(`memory: ${errorText(error)}`, { to: 'debug' })),
  )
}

export async function memoryStart($: EngineInterface, config: Config): Promise<void> {
  const folder = await memoryFolder($, config)
  if (folder === undefined) return
  await sweepRuns($, folder)
  // The side panel may still count a hint that was lost when the session was closed.
  await markKnown($, [])
}

export async function memoryPrompt($: EngineInterface, e: PromptSubmitInput, config: Config): Promise<string[]> {
  idle = {}
  const folder = await memoryFolder($, config)
  if (folder === undefined) return []
  if (e.text.startsWith(REMEMBER)) return [PERSON_FORMAT]
  if (!isHuman(e.origin) || isResume(e)) return []
  const { prompts, savedAt } = await count($, (now) => ({ prompts: now.prompts + 1 }))
  const { enabled, every_user_turns: every } = config.memory.nudge
  const turns = prompts - savedAt
  const notice = `- ${turns} user turns since your last memory save. Save durable facts now, or decide nothing qualifies.`
  const nudge = enabled && every > 0 && turns >= every ? [`<memory_notice>\n${notice}\n</memory_notice>`] : []
  if (!config.memory.recall.enabled) return nudge
  const hints = await takeHints($)
  await noteSubject($, e.text)
  look($, config, folder, { kind: 'prompt', text: e.text })
  return [...nudge, ...hints]
}

/** Keeps credentials out of memory files, and the person's agreements theirs. */
export async function memoryBeforeTool(
  $: EngineInterface,
  e: ToolCallInput,
  config: Config,
): Promise<string | undefined> {
  if (await isRunAgent($, e.agentId)) return undefined
  const folder = await memoryFolder($, config)
  if (folder === undefined) return undefined
  if ((e.tool === 'Write' || e.tool === 'Edit') && typeof e.file_path === 'string') {
    const path = await pathInside($, folder, e.file_path)
    if (path !== undefined) {
      const before = (await readText($, `${folder}/${path}`)) ?? ''
      const after = textAfterEdit(e, before)
      const problem =
        secretRefusal(path, after, before) ?? (isAgreements(path) ? await agreementRefusal(before, after) : undefined)
      if (problem !== undefined) return problem
      await adoptChanges($, folder)
    }
  }
  if (e.agentId !== undefined || !config.memory.recall.enabled) return undefined
  const { tool, tool_use_id: id, agentId: _, ...input } = e
  await noteSubject($, input)
  look($, config, folder, { kind: 'tool_call', tool, id, text: JSON.stringify(input) })
  return undefined
}

export function textAfterEdit(e: ToolCallInput, before: string): string {
  if (e.tool === 'Write') return String(e.content)
  if (e.tool !== 'Edit') return before
  const { old_string: old = '', new_string: text = '' } = e
  if (old === '') return text
  return e.replace_all ? before.replaceAll(old, () => text) : before.replace(old, () => text)
}

/** Commits a note that was written, and hands the model what the recall advisor or a nested project has for it. */
export async function memoryAfterTool(
  $: EngineInterface,
  e: ToolCallInput,
  answer: ToolAnswer,
  config: Config,
): Promise<string[]> {
  const folder = (await isRunAgent($, e.agentId)) ? undefined : await memoryFolder($, config)
  if (folder === undefined) return []
  if (answer.isError) return hintsFor($, e, config)
  const isFileTool = e.tool === 'Read' || e.tool === 'Write' || e.tool === 'Edit'
  const file = isFileTool && typeof e.file_path === 'string' ? e.file_path : undefined
  const path = file === undefined ? undefined : await pathInside($, folder, file)
  if (path !== undefined) {
    if (e.agentId === undefined) await markKnown($, [path])
    if (e.tool !== 'Read') {
      const { prompts } = await count($, (now) => ({ savedAt: now.prompts }))
      const { result } = answer
      const isNew = typeof result === 'object' && result !== null && 'type' in result && result.type === 'create'
      const subject = `${isNew ? 'create' : 'update'} ${path}`
      await saveHistory($, folder, { subject, writer: 'memory-tool', turn: prompts, only: path })
    }
  } else if (file === undefined && e.agentId === undefined) await markMentioned($, folder, e, answer)
  const nested = file === undefined || path !== undefined ? [] : await projectNotes($, folder, file)
  return [...nested, ...(await hintsFor($, e, config))]
}

/** A hint is for the main conversation, so a subagent's call leaves it waiting. */
async function hintsFor($: EngineInterface, e: ToolCallInput, config: Config): Promise<string[]> {
  return e.agentId === undefined && config.memory.recall.enabled ? takeHints($) : []
}

/** Notes that a shell command or search on the memory folder showed count as read. */
async function markMentioned($: EngineInterface, folder: string, e: ToolCallInput, answer: ToolAnswer): Promise<void> {
  const asked = JSON.stringify(e)
  if (!asked.includes(folder)) return
  const text = asked + JSON.stringify(answer.result)
  await markKnown($, (await readNotes($, folder)).map(({ path }) => path).filter((path) => text.includes(path)))
}

/** Stands for the wait since the last turn. A prompt or another turn replaces it, and the dream that waited is off. */
let idle: object = {}

export async function memoryTurnEnd($: EngineInterface, e: TurnCompleteInput, config: Config): Promise<void> {
  if ((await finishRun($, e)) || e.agentId !== undefined) return
  const folder = await memoryFolder($, config)
  if (folder === undefined) return
  await inTurn($, folder, async () => {
    await pointToRecords($, folder)
    await adoptNotes($, folder)
  })
  if (e.isAborted) return
  const { hasCompacted } = await count($, () => ({}))
  const isReflecting = config.memory.reflection.enabled && (await reflectWhenDue($, config, folder, hasCompacted))
  if (isReflecting && hasCompacted) await count($, () => ({ hasCompacted: false }))
  if (!config.memory.dream.enabled) return
  const wait = {}
  idle = wait
  $.clock.after(config.memory.dream.idle_minutes * 60_000, async () => {
    if (idle === wait) await dreamWhenDue($, config, folder)
  })
}

/** Gives agreements and people a line in the index when the model wrote the file and forgot it. Call it in turn. */
async function pointToRecords($: EngineInterface, folder: string): Promise<void> {
  const index = (await readText($, `${folder}/${INDEX}`)) ?? ''
  const forgotten = (await readNotes($, folder)).filter(
    ({ path }) => (path === AGREEMENTS || isPersonFile(path)) && !pointsTo(index, path),
  )
  if (forgotten.length === 0) return
  await adoptNotes($, folder)
  for (const { path, description } of forgotten)
    await pointTo($, folder, path, `- [${description}](${path}) — read before work that involves them`)
  await commitNotes($, folder, { subject: `update ${INDEX}`, writer: 'memory-tool', only: INDEX })
}

export async function memoryCompacted($: EngineInterface): Promise<void> {
  forgetProjects()
  await forgetHints($)
  await count($, () => ({ hasCompacted: true }))
}

export async function memoryCommand($: EngineInterface, e: CommandRunInput, config: Config): Promise<CommandRunResult> {
  const { text, context } = await runCommand($, e, config).catch((error) => ({ text: errorText(error), context: undefined }))
  return { text: redact(text), isTextDisplayOnly: true, ...(context === undefined ? {} : { context }) }
}

async function runCommand(
  $: EngineInterface,
  { command, args }: CommandRunInput,
  config: Config,
): Promise<{ text: string; context?: string[] }> {
  if (command === 'search') return { text: await searchCommand($, args) }
  const folder = await memoryFolder($, config)
  if (folder === undefined)
    return {
      text: 'memory is off; turn on auto memory in /memory, or set memory.enabled to true in ~/.claude/oh-my-claude/settings.jsonc',
    }
  if (command === 'agreements') return agreementsCommand($, folder, args)
  if (command === 'people') return { text: await peopleCommand($, config, folder, args) }
  if (command === 'reflect') return { text: await reflectCommand($, config, folder, args) }
  if (command === 'dream') return { text: await dreamCommand($, config, folder, args) }
  if (command === 'memory-doctor') return { text: await doctorCommand($, folder, args) }
  const text = args.trim()
  if (text === '') return { text: 'usage: /remember <text>' }
  const request = `${REMEMBER}\n\n${text}`
  const refused = (error: unknown) => ({ drop: errorText(error) })
  // `consent` lets a command start a turn, but only where a person typed it. It resolves once the prompt is queued.
  const consent = `Typed /remember ${text}`.slice(0, 4096)
  const { drop } = await $.prompt.submit({ text: request, asUser: true, consent }).catch(refused)
  if (drop !== undefined && (await isPrintRun($)))
    return { text: '/remember needs an interactive session; in `claude -p` ask for it in words: remember that ...' }
  if (drop === undefined) return { text: `memory request sent for ${projectKey(folder)}` }
  // In an app such as T3 Code no command can start a turn. A timer does once this one is over, past the plugin's own hooks.
  $.clock.after(300, async () => {
    const later = await $.prompt.submit({ text: `${request}\n\n${PERSON_FORMAT}`, asUser: true, wait: false }).catch(refused)
    if (later.drop !== undefined) $.ui.log(`memory request not sent: ${later.drop}`)
  })
  return { text: `memory request for ${projectKey(folder)} goes out next, if the session stays open` }
}
