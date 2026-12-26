import type {
  AgentReportInput,
  AgentStatus,
  CommandRunInput,
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  ToolCallInput,
  ToolSpec,
} from 'claude-code'
import { forgetWork, runningWork, unansweredCalls } from './background'
import { stopContinuation } from './continuation'
import { errorText } from './shared'
import { abortTurn, dropTurn, isBusy, noteBackgroundWork } from './turns'

export const STOP_COMMANDS: readonly CommandSpec[] = [
  {
    name: 'stop-all',
    description: 'Stop everything this session runs: the turn, goal, watches, background commands, workflows, agents',
    immediate: true,
  },
]

export const STOP_TOOLS: readonly ToolSpec[] = [
  {
    name: 'stop_session',
    description:
      'Stop everything this session runs, for good: clears the goal, stops every monitor, background command, workflow, agent and scheduled prompt, and switches automatic turns off. Use it when the user asked to stop after the current step. Returns what was stopped and what could not be.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    searchHint: 'stop all, stop everything, then stop, kill all monitors, clear goal',
  },
]

const GOAL = { plugin: 'oh-my-claude', key: 'goal' } as const
const LABEL_MAX = 60
const AT_WORK: readonly AgentStatus[] = ['pending', 'running', 'waiting']

type Item = { readonly kind: string; readonly label: string }
type Failed = Item & { readonly reason: string }
type Owner = { readonly name: string; readonly stopped: Item[]; readonly failed: Failed[] }

function itemText({ kind, label }: Item): string {
  const line = label.replace(/\s+/g, ' ').trim()
  return `${kind} "${line.length > LABEL_MAX ? `${line.slice(0, LABEL_MAX - 3)}...` : line}"`
}

export function stopReport(owners: readonly Owner[], hasTurn = false): string {
  const stopped = owners.filter((owner) => owner.stopped.length > 0)
  const failed = owners.flatMap(({ name, failed }) =>
    failed.map((item) => `- ${name}: ${itemText(item)}: ${item.reason}`),
  )
  const lines =
    stopped.length === 0
      ? [
          failed.length > 0
            ? `Stopped ${hasTurn ? 'the turn and nothing else' : 'nothing'}.`
            : hasTurn
              ? 'Stopped the turn. Nothing else was running.'
              : 'Stopped: nothing was running.',
        ]
      : [
          `Stopped ${hasTurn ? 'the turn and ' : ''}${stopped.reduce((count, owner) => count + owner.stopped.length, 0)} item(s):`,
          ...stopped.map(({ name, stopped }) => `- ${name}: ${stopped.map(itemText).join(', ')}`),
        ]
  if (failed.length > 0) lines.push(`Could not stop ${failed.length} item(s):`, ...failed)
  return lines.join('\n')
}

/** Agents that were stopped here. Claude Code would start a turn to report each of them. */
const silenced = new Set<string>()

/** Ends one task and notes how that went. A task that had already ended is no news, one that goes on is kept. */
async function stopTask($: EngineInterface, id: string, item: Item, { stopped, failed }: Owner): Promise<void> {
  try {
    const answer = await $.tool.call({ tool: 'TaskStop', task_id: id })
    if (answer.deny === undefined && !answer.isError) stopped.push(item)
    else {
      const reason = (answer.deny ?? answer.text ?? 'unknown reason').replace(/<\/?tool_use_error>/g, '')
      if (!/^No task found|is not running/.test(reason)) {
        failed.push({ ...item, reason })
        return
      }
    }
    forgetWork(id)
  } catch (error) {
    failed.push({ ...item, reason: errorText(error) })
  }
}

async function stopEverything($: EngineInterface, hasTurn = false): Promise<string> {
  const [goals, terminal, agents, schedule] = ['goal', 'terminal', 'agents', 'schedule'].map(
    (name): Owner => ({ name, stopped: [], failed: [] }),
  ) as [Owner, Owner, Owner, Owner]
  dropTurn()
  const { value: goal } = await $.state.get(GOAL)
  if (goal && goal.status !== 'complete') {
    await $.state.set(GOAL, null, { lasts: 'transcript' })
    goals.stopped.push({ kind: 'goal', label: goal.objective })
  }
  const continuation = await stopContinuation($)

  // Workflows and agents first, so that none starts something new while the rest ends.
  const works = runningWork()
  for (const [id, work] of works) if (work.kind === 'workflow') await stopTask($, id, work, agents)
  for (const { id, status, description, spawnedBy } of await $.agent.list()) {
    // A memory writer works for the plugin and ends by itself.
    if (!AT_WORK.includes(status) || spawnedBy === $.plugin.name) continue
    silenced.add(id)
    await stopTask($, id, { kind: 'agent', label: description }, agents)
  }
  for (const [id, work] of works) if (work.kind !== 'workflow') await stopTask($, id, work, terminal)
  for (const [, work] of unansweredCalls())
    terminal.failed.push({ ...work, reason: 'it has not answered yet, run /stop-all again in a moment' })

  noteBackgroundWork({})

  const listed = await $.tool.call({ tool: 'CronList' }).catch(() => undefined)
  const { jobs = [] } = (listed?.result ?? {}) as { jobs?: { id: string; prompt: string; durable?: boolean }[] }
  for (const { id, prompt, durable } of jobs) {
    const item = { kind: 'scheduled prompt', label: prompt }
    if (durable) {
      schedule.failed.push({ ...item, reason: 'it is stored for the project, so another session may own it' })
      continue
    }
    const answer = await $.tool.call({ tool: 'CronDelete', id }).catch((error) => ({ deny: errorText(error) }))
    if (answer.deny === undefined) schedule.stopped.push(item)
    else schedule.failed.push({ ...item, reason: answer.deny })
  }
  return `${stopReport([goals, terminal, agents, schedule], hasTurn)}\n\n${continuation}`
}

/** The running turn ends first, since it could start something right after the rest was stopped. */
export async function stopCommand($: EngineInterface, _e: CommandRunInput): Promise<CommandRunResult> {
  dropTurn()
  const calls = unansweredCalls().map(([callId]) => callId)
  const hasTurn = isBusy()
  await abortTurn($)
  // A turn ends without a command whose shell takes long to start. It starts all the same, and its answer names it.
  const isWaiting = () => unansweredCalls().some(([callId]) => calls.includes(callId))
  for (let tries = 0; isWaiting() && tries < 30; tries++) await $.clock.sleep(500)
  const text = await stopEverything($, hasTurn)
  const note = 'The user stopped everything this session ran with /stop-all. Start none of it again unless they ask.'
  return {
    text,
    context: [`${note}\n${text}`],
    isTextDisplayOnly: true,
  }
}

export async function stopTool($: EngineInterface, e: ToolCallInput): Promise<{ result: unknown } | { deny: string }> {
  if (e.agentId !== undefined)
    return { deny: 'Only the main conversation can stop the session. Report to the agent that started you.' }
  return { result: await stopEverything($) }
}

/** Takes the report of an agent that was stopped here. One that is resumed later reports again. */
export function stopTakesReport({ agentId, status }: AgentReportInput): boolean {
  return silenced.delete(agentId) && status === 'stopped'
}
