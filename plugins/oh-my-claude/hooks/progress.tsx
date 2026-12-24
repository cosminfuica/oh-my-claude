import type { EngineInterface, RenderElement, RenderInput, Timer } from 'claude-code'
import type { Goal, TodoPhase, TodoStatus } from '../types'
import type { Config } from './config'
import { elapsedText, isGuarded, secondsUsed, statusText } from './goal-text'
import { isPanelOpen } from './panel'
import { printable } from './panel-rows'
import { currentTask, isOpen, tasksOf } from './todo-calls'
import { liveWork } from './turns'

const MARKS: Record<TodoStatus, string> = { pending: '[ ]', in_progress: '[•]', completed: '[✓]', dropped: '[×]' }
const TASK_ROWS = 8
const RECENT = 2
const REST_MS = 1000

type Row = { text: string; status?: TodoStatus }

const omitted = (count: number, where: string): Row[] =>
  count === 0 ? [] : [{ text: `... (${count} ${where} task${count === 1 ? '' : 's'})` }]

/**
 * The phase in progress with the tasks around the current one, in ten rows. Adapted from senpi's todotools/todo-widget.ts
 * (MIT), whose texts these are. Nothing counts as active while the session rests. In a low terminal the finished tasks
 * give way (`room`), so that the current one is not cut off below them.
 */
export function listRows(phases: readonly TodoPhase[], isWorking: boolean, room = TASK_ROWS): Row[] {
  const current = currentTask(phases)
  const phase = phases.find(({ tasks }) => current !== undefined && tasks.includes(current))
  if (phase === undefined || current === undefined) return []
  const open = tasksOf(phases).filter(isOpen).length
  const title = { text: isWorking ? 'Todo' : `Todo · paused · ${open} open` }
  const titles = [title, { text: phase.phase }]
  const row = ({ task, status }: { task: string; status: TodoStatus }): Row => {
    const shown = status === 'in_progress' && !isWorking ? 'pending' : status
    return { text: `${MARKS[shown]} ${task}`, status: shown }
  }
  if (phase.tasks.length <= room) return [...titles, ...phase.tasks.map(row)]
  if (room < 3) return room < 0 ? [row(current)] : [title, row(current)]
  const at = phase.tasks.indexOf(current)
  const earlier = Math.max(0, at - (room < TASK_ROWS ? 0 : RECENT))
  const recent = phase.tasks.slice(earlier, at + 1)
  const waiting = phase.tasks.slice(at + 1).filter(({ status }) => status === 'pending')
  const left = Math.max(0, room - recent.length - (earlier > 0 ? 1 : 0))
  const next = waiting.slice(0, waiting.length > left ? Math.max(0, left - 1) : left)
  return [
    ...titles,
    ...omitted(earlier, 'earlier'),
    ...[...recent, ...next].map(row),
    ...omitted(waiting.length - next.length, 'later'),
  ]
}

/** What omo's footer says of a goal that is not finished. */
export function goalText(goal: Goal, now: number): string | undefined {
  const seconds = secondsUsed(goal, now)
  if (goal.status === 'active') return seconds < 60 ? 'Pursuing goal' : `Pursuing goal (${elapsedText(seconds)})`
  if (goal.status === 'blocked') return goal.reason ? `Goal blocked: ${goal.reason}` : 'Goal blocked'
  if (goal.status === 'paused') return isGuarded(goal) ? `Goal ${statusText(goal)}` : 'Goal paused (/goal resume)'
  return undefined
}

let tick: Timer | undefined

let wasWorking = false
/** Until when the list still counts as active after a turn. A goal starts its next one in that time, without a flicker. */
let activeUntil = 0

/** Draws the goal and the open todos above the prompt box, below `rest`. The side panel shows them itself while open. */
export async function renderProgress(
  $: EngineInterface,
  e: RenderInput<'AbovePrompt'>,
  rest: RenderElement,
  { side_panel, disabled_components: off }: Config,
): Promise<RenderElement> {
  if (e.props.hasSurvey || e.props.view.agentId !== undefined) return rest
  // A session that is opened again still holds the goal and the todos of a part that is switched off by now.
  const hasGoals = !off.includes('goal')
  const goal = hasGoals ? (await $.state.get({ plugin: 'oh-my-claude', key: 'goal' } as const)).value : undefined
  const wake = hasGoals ? (await $.state.get({ plugin: 'oh-my-claude', key: 'goal_wake' } as const)).value : undefined
  const { value: todos = [] } = await $.state.get({ plugin: 'oh-my-claude', key: 'todos' } as const)
  const phases = off.includes('todo') ? [] : todos
  const [now, live, isInPanel] = await Promise.all([$.clock.now(), liveWork($, true), isPanelOpen($)])
  if (wasWorking && !e.props.isWorking) {
    activeUntil = now + REST_MS
    $.clock.after(REST_MS, () => $.ui.invalidate('ui.render'))
  }
  wasWorking = e.props.isWorking
  const isWorking = wasWorking || now < activeUntil
  const isActive = goal?.status === 'active'
  if (isActive)
    tick ??= $.clock.after(60_000 - ((now - goal.startedAt) % 60_000), () => {
      tick = undefined
      $.ui.invalidate('ui.render')
    })
  const lanes = live.filter((kind) => kind === 'agent').length
  const waitsFor = isActive && !isWorking ? [...new Set(live)].join(', ') : ''
  const signs = [
    goal && !(isInPanel && side_panel.sections.goal) && goalText(goal, now),
    waitsFor && `waiting: ${waitsFor}`,
    wake === 'lanes' && `Goal wake: lanes${isActive ? ` (${lanes === 0 ? 'no lanes' : `${lanes} waiting`})` : ''}`,
  ].filter(Boolean)
  const room = Math.min(TASK_ROWS, e.props.maxRows - (signs.length > 0 ? 3 : 2))
  // A shell may run without end, such as a server, so it alone does not keep the list active.
  const isLive = isWorking || live.some((kind) => kind !== 'shell')
  const rows = isInPanel && side_panel.sections.todo ? [] : listRows(phases, isLive, room)
  if (signs.length + rows.length === 0) return rest
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box flexDirection="column">
      {rest}
      {signs.length > 0 && (
        <Text dimColor wrap="truncate-end">
          {printable(signs.join(' · '))}
        </Text>
      )}
      {rows.map(({ text, status }) => (
        <Text
          color={status === 'in_progress' ? 'claude' : 'text'}
          weight={status === 'in_progress' ? 'bold' : 'regular'}
          dimColor={status === 'completed' || status === 'dropped'}
          strikethrough={status === 'completed'}
          wrap="truncate-end"
        >
          {printable(text)}
        </Text>
      ))}
    </Box>
  )
}
