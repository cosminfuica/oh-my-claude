import type { ClassicEventOf, EngineInterface, Timer, ToolCallInput } from 'claude-code'
import { errorText, type ToolAnswer } from './shared'
import { isPrintRun } from './todo'
import { isStopped } from './turns'

const MINUTE_MS = 60_000
const FIRST_REPORT_MS = 10 * MINUTE_MS
const REPORT_PAUSE_MS = 30 * MINUTE_MS
/** The calls of one answer start moments apart. A report waits this long, so that they share one turn. */
const GATHER_MS = 5_000

/** What still runs beside the turn. `kind` is the word the stop report uses. */
export type Work = { readonly kind: string; readonly label: string }
/** A command that the main conversation left running. Its age is reported at `dueAt`. */
type Command = Work & { readonly line: string; readonly output: unknown; readonly startedAt: number; dueAt: number }

/** By the id that the TaskStop tool takes. Agents are not here: `$.agent.list()` knows them. */
const works = new Map<string, Work | Command>()

export const runningWork = (): [id: string, work: Work][] => [...works]
export const forgetWork = (id: string): boolean => works.delete(id)

/** Commands of the main conversation without an answer, by the id of their call. Only the answer names the task. */
const unanswered = new Map<string, Work>()

export const unansweredCalls = (): [callId: string, work: Work][] => [...unanswered]

const KINDS: Record<string, string> = {
  Bash: 'background shell',
  PowerShell: 'background shell',
  Monitor: 'monitor',
  McpEvents: 'monitor',
  Workflow: 'workflow',
}
/** The words of `classic.Stop` that differ from ours. */
const TASK_KINDS: Record<string, string> = { shell: 'background shell' }
/** The answer of an MCP call that Claude Code moved to the background. */
const MOVED_CALL = /^MCP tool "(.+?)" [\s\S]*use TaskStop with task_id "([^"]+)"/

/** The first age at which a command is reported again, after `age`: 10 minutes, then every 30 (10, 40, 70, ...). */
export const nextReport = (age: number): number =>
  age < FIRST_REPORT_MS
    ? FIRST_REPORT_MS
    : FIRST_REPORT_MS + (Math.floor((age - FIRST_REPORT_MS) / REPORT_PAUSE_MS) + 1) * REPORT_PAUSE_MS

export async function awaitCall<T>(e: ToolCallInput, answer: Promise<T>): Promise<T> {
  // A command that an agent waits for ends with the agent.
  if (KINDS[e.tool] === 'background shell' && e.agentId === undefined) {
    const { description, command }: Record<string, unknown> = { ...e }
    unanswered.set(e.tool_use_id, { kind: 'background shell', label: String(description ?? command) })
  }
  try {
    return await answer
  } finally {
    unanswered.delete(e.tool_use_id)
  }
}

/** Remembers work that a tool call left running. Answers whether there is some. */
export async function noteStarted($: EngineInterface, e: ToolCallInput, answer: ToolAnswer): Promise<boolean> {
  const [, moved, task] = MOVED_CALL.exec(e.tool.startsWith('mcp__') ? (answer.text ?? '') : '') ?? []
  if (moved !== undefined && task !== undefined) {
    works.set(task, { kind: 'MCP task', label: moved })
    return true
  }
  const kind = KINDS[e.tool]
  if (kind === undefined || typeof answer.result !== 'object' || answer.result === null) return false
  const result = answer.result as Record<string, unknown>
  const id = result.backgroundTaskId ?? result.taskId
  if (typeof id !== 'string') return false
  const input: Record<string, unknown> = { ...e }
  const label = String(input.description ?? input.command ?? result.workflowName ?? input.server ?? id)
  const startedAt = await $.clock.now()
  const line = String(input.command)
  const isCommand = kind === 'background shell' && e.agentId === undefined
  const command = { line, output: result.backgroundOutputPath, startedAt, dueAt: startedAt + nextReport(0) }
  works.set(id, { kind, label, ...(isCommand && command) })
  return true
}

type Ending = Pick<ClassicEventOf['classic.Stop'], 'background_tasks'>

/** Claude Code names all that runs as a turn ends. What is not named has ended. */
export function noteRunning({ background_tasks: tasks }: Ending): void {
  if (tasks === undefined) return
  for (const id of works.keys()) if (!tasks.some((task) => task.id === id)) works.delete(id)
  for (const { id, type, description } of tasks)
    if (!works.has(id) && type !== 'subagent' && type !== 'teammate')
      works.set(id, { kind: TASK_KINDS[type] ?? type, label: description })
}

let timer: Timer | undefined

/** Nobody waits for a report in a one-shot `claude -p` run. */
export async function planReports($: EngineInterface): Promise<void> {
  if (await isPrintRun($)) return
  const now = await $.clock.now()
  // Nothing is awaited from here on, so commands that start together do not leave two timers.
  const dueAt = Math.min(...[...works.values()].flatMap((work) => ('dueAt' in work ? [work.dueAt] : [])))
  timer?.cancel()
  if (dueAt === Infinity) return
  timer = $.clock.after(Math.max(0, dueAt + GATHER_MS - now), () => {
    reportAges($).catch((error) => $.ui.log(`background-age: ${errorText(error)}`, { to: 'debug' }))
  })
}

/** Claude Code closes the output file of a command that ended. A command that the person stops is told nowhere else. */
async function hasEnded($: EngineInterface, output: unknown): Promise<boolean> {
  if (typeof output !== 'string') return false
  const ran = await $.process.run(['tail', '-c', '40', output]).catch(() => undefined)
  return /\n\[(?:killed|exited with code -?\d+)\]\s*$/.test(ran?.stdout ?? '')
}

async function reportAges($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  // All are taken before anything else is awaited, so a second report at the same time finds none of them.
  const due = [...works].flatMap(([id, work]) => {
    if (!('dueAt' in work) || work.dueAt > now) return []
    const age = now - work.startedAt
    work.dueAt = work.startedAt + nextReport(age)
    return [{ id, work, minutes: Math.floor(age / MINUTE_MS) }]
  })
  // The hosts built on the Agent SDK and cloud sessions end a command at a limit of Claude Code's.
  const host = await $.env.get('CLAUDE_CODE_ENTRYPOINT')
  const isLimited = host?.startsWith('sdk-') || (await $.env.get('CLAUDE_CODE_REMOTE')) === 'true'
  const end = isLimited ? 'Claude Code stops it at its time limit' : 'Nothing stops it automatically'
  const lines: string[] = []
  for (const { id, work, minutes } of due) {
    if (await hasEnded($, work.output)) {
      works.delete(id)
      continue
    }
    const what = work.line === work.label ? work.label : `${work.label}: ${work.line}`
    lines.push(
      `Background terminal session ${id} (${what}) has been running for ${minutes} minutes. ${end}; stop it now with TaskStop({ task_id: "${id}" }) if it is no longer needed.`,
    )
  }
  await planReports($)
  if (lines.length === 0) return
  const text = lines.join('\n')
  const sent = (await isStopped($))
    ? { drop: 'continuation is off' }
    : await $.prompt.submit({ text, wait: false }).catch((error) => ({ drop: errorText(error) }))
  // The person reads the prompt. Without one, they still get the line.
  if (sent.drop !== undefined) $.ui.log(text)
}
