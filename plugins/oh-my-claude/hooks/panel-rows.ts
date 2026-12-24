import type { Color, SessionRateLimit, SessionUsage } from 'claude-code'
import type {
  Goal,
  MemoryActivity,
  PanelAgent,
  PanelFile,
  PanelTokens,
  PanelTool,
  TodoPhase,
  TodoStatus,
} from '../types'

export type Row = { text: string; color?: Color; open?: { agent: string } | { file: string } | { goal: true } }

export type AgentState = 'queued' | 'running' | 'parked' | 'finished' | 'failed' | 'cancelled'
export type AgentLine = PanelAgent & { state: AgentState; activity?: string }

const LABEL_WIDTH = 8
const AGENT_ROWS = 12
const TODO_ROWS = 12
const TOOL_ROWS = 6
const FILE_ROWS = 8
const ACCENT = 'claude'
const MUTED = 'inactive'
const DIM = 'subtle'

export function compactTokens(value: number): string {
  const trim = (part: number) => String(Math.round(part * 10) / 10)
  const rounded = Math.round(value)
  if (rounded < 1000) return String(rounded)
  // The rounded value decides the unit, so 999,999 is 1M and never 1000K.
  if (Number(trim(rounded / 1e3)) < 1000) return `${trim(rounded / 1e3)}K`
  if (Number(trim(rounded / 1e6)) < 1000) return `${trim(rounded / 1e6)}M`
  return `${trim(rounded / 1e9)}B`
}

export function duration(milliseconds: number): string {
  const pad = (part: number) => String(part).padStart(2, '0')
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes}m${pad(seconds % 60)}` : `${Math.floor(minutes / 60)}h${pad(minutes % 60)}`
}

export function compactCost(usd: number): string {
  if (usd <= 0) return '$0'
  return `$${usd < 10 ? usd.toFixed(2) : usd < 1000 ? usd.toFixed(1) : Math.round(usd)}`
}

/** A bar of `width` cells. Any value above zero shows at least a sliver, and `marker` draws a thin line. */
export function bar(ratio: number, width: number, marker?: number): string {
  if (width <= 0) return ''
  const clamp = (value: number) => Math.min(1, Math.max(0, value))
  const eighths = Math.round(clamp(ratio) * width * 8)
  const drawn = ratio > 0 ? Math.max(1, eighths) : 0
  const rest = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'][drawn & 7]
  const cells = [...`${'█'.repeat(drawn >> 3)}${rest}`.padEnd(width, '░')]
  if (marker !== undefined) cells[Math.min(width - 1, Math.floor(clamp(marker) * width))] = '┊'
  return cells.join('')
}

const heading = (name: string, summary = '', color: Color = ACCENT): Row => ({
  text: summary === '' ? name : `${name}  ${summary}`,
  color,
})
const field = (label: string, value: string, color: Color = 'text'): Row => ({
  text: label.slice(0, LABEL_WIDTH).padEnd(LABEL_WIDTH) + value,
  color,
})
const joined = (...parts: (string | false)[]) => parts.filter(Boolean).join(' · ')

export function sessionRows(
  model: string,
  usage: SessionUsage,
  tokens: PanelTokens | undefined,
  agentCost: number,
  now: number,
): Row[] {
  const cost = usage.cost?.usd ?? 0
  const spoken = tokens === undefined ? 0 : tokens.input + tokens.output
  const rows = [
    heading('SESSION', cost === 0 && spoken === 0 ? '' : `${compactCost(cost)} · ${compactTokens(spoken)}`),
    field('model', model.slice(model.lastIndexOf('/') + 1)),
    field('elapsed', duration(now - usage.startedAt), MUTED),
  ]
  if (tokens !== undefined && spoken > 0) {
    rows.push(field('tokens', `in ${compactTokens(tokens.input)} · out ${compactTokens(tokens.output)}`, MUTED))
    rows.push(field('cache', `${Math.round(tokens.cacheHit)}% hit`, MUTED))
  }
  if (agentCost > 0) rows.push(field('agents', compactCost(agentCost), MUTED))
  return rows
}

const GOAL_COLOR: Record<Goal['status'], Color> = {
  active: ACCENT,
  paused: MUTED,
  blocked: 'warning',
  complete: 'success',
}

export function goalRows(goal: Goal | null | undefined, now: number): Row[] {
  if (!goal) return []
  const rows: Row[] = [
    heading('GOAL', `${goal.status} · ${duration((goal.endedAt ?? now) - goal.startedAt)}`, GOAL_COLOR[goal.status]),
    { text: goal.objective, color: 'text', open: { goal: true } },
  ]
  if (goal.tokens > 0) rows.push(field('tokens', `${compactTokens(goal.tokens)} excl. cache`, MUTED))
  if (goal.continuations > 0 || goal.unattended > 0)
    rows.push(field('loops', `${goal.continuations} · ${goal.unattended} unattended`, MUTED))
  return rows
}

const TASK: Record<TodoStatus, [glyph: string, color: Color]> = {
  pending: ['◦', DIM],
  in_progress: ['●', 'text'],
  completed: ['✓', MUTED],
  dropped: ['-', DIM],
}

export function todoRows(phases: readonly TodoPhase[] | undefined): Row[] {
  const isClosed = ({ status }: { status: TodoStatus }) => status === 'completed' || status === 'dropped'
  const tasks = (phases ?? []).flatMap((phase) => phase.tasks)
  if (tasks.length === 0) return []
  const rows = (phases ?? []).flatMap(({ phase, tasks }): Row[] => {
    const closed = tasks.filter(isClosed).length
    const title = { text: `${phase}  ${closed}/${tasks.length}`, color: MUTED }
    if (closed === tasks.length) return [title]
    return [title, ...tasks.map(({ task, status }) => ({ text: `${TASK[status][0]} ${task}`, color: TASK[status][1] }))]
  })
  const hidden = Math.max(0, rows.length - TODO_ROWS)
  const current = rows.findIndex(({ text }) => text.startsWith(TASK.in_progress[0]))
  const first = Math.max(0, Math.min(hidden, current - 2))
  const done = `${tasks.filter(isClosed).length}/${tasks.length}`
  return [heading('TODO', joined(done, hidden > 0 && `+${hidden} more`)), ...rows.slice(first, first + TODO_ROWS)]
}

export function contextRows({ tokens, window, percent }: SessionUsage['context'], width: number): Row[] {
  if (tokens === undefined) return [heading('CONTEXT'), field('window', 'measuring', DIM)]
  const used = percent ?? (tokens / window) * 100
  return [
    heading('CONTEXT', `${compactTokens(tokens)}/${compactTokens(window)}`),
    field('used', `${bar(used / 100, width - LABEL_WIDTH - 5)} ${Math.round(used)}%`, ACCENT),
  ]
}

const HOUR = 3_600_000
const WINDOWS: Record<string, { label: string; ms: number }> = {
  five_hour: { label: '5h', ms: 5 * HOUR },
  seven_day: { label: 'week', ms: 7 * 24 * HOUR },
}

export function resetLabel(at: number, now: number): string {
  const pad = (part: number) => String(part).padStart(2, '0')
  const minutes = Math.round((at - now) / 60_000)
  if (at <= now) return 'now'
  if (at - now < 24 * HOUR) return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${pad(minutes % 60)}`
  const date = new Date(at)
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()]
  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** The marker in a bar is where an even pace would be by now. */
export function usageRows(limits: readonly SessionRateLimit[], now: number, width: number): Row[] {
  if (limits.length === 0) return []
  const windows = limits.slice(0, 4).map(({ kind, percentUsed, resetsAt }) => {
    const at = resetsAt === undefined ? undefined : Date.parse(resetsAt)
    const { label, ms } = WINDOWS[kind] ?? { label: kind.replaceAll('_', ' '), ms: 0 }
    const left = (at ?? 0) - now
    const pace = left > 0 && left <= ms ? 1 - left / ms : undefined
    return { label, percentUsed, pace, reset: at === undefined ? '' : resetLabel(at, now) }
  })
  const resetWidth = Math.max(...windows.map(({ reset }) => reset.length))
  const barWidth = width - LABEL_WIDTH - 5 - (resetWidth === 0 ? 0 : resetWidth + 2)
  return [
    heading('USAGE'),
    ...windows.map(({ label, percentUsed, pace, reset }) => {
      const percent = `${Math.round(percentUsed)}%`.padStart(4)
      const value = `${bar(percentUsed / 100, barWidth, pace)} ${percent}  ${reset}`.trimEnd()
      return field(label, value, percentUsed >= 90 ? 'warning' : ACCENT)
    }),
  ]
}

const AGENT: Record<AgentState, [glyph: string, color: Color]> = {
  queued: ['◦', DIM],
  running: ['●', 'text'],
  parked: ['‖', MUTED],
  finished: ['✓', MUTED],
  failed: ['✗', 'error'],
  cancelled: ['-', DIM],
}

/** Oldest first. The oldest finished agents lose their row first, and a running one never does. */
export function agentRows(agents: readonly AgentLine[], now: number): Row[] {
  if (agents.length === 0) return []
  const count = (...states: AgentState[]) => agents.filter(({ state }) => states.includes(state)).length
  const running = count('queued', 'running')
  const parked = count('parked')
  const ended = agents
    .filter(({ endedAt }) => endedAt !== undefined)
    .toSorted((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0))
  const dropped = new Set(ended.slice(0, Math.max(0, agents.length - AGENT_ROWS)))
  return [
    heading(
      'AGENTS',
      joined(
        running > 0 && `${running} running`,
        parked > 0 && `${parked} parked`,
        `${agents.length - running - parked} done`,
      ),
    ),
    ...agents
      .filter((agent) => !dropped.has(agent))
      .map(({ id, name, state, startedAt, endedAt, activity }): Row => {
        const elapsed = state === 'parked' ? '' : `  ${duration((endedAt ?? now) - startedAt)}`
        const doing = state === 'running' && activity ? `  ${activity}` : ''
        return { text: `${AGENT[state][0]} ${name}${elapsed}${doing}`, color: AGENT[state][1], open: { agent: id } }
      }),
  ]
}

export function toolRows(tools: readonly PanelTool[] | undefined): Row[] {
  if (!tools?.length) return []
  const hidden = tools.length - TOOL_ROWS
  return [
    heading('TOOLS', joined(String(tools.length), hidden > 0 && `+${hidden} earlier`)),
    ...tools
      .slice(-TOOL_ROWS)
      .map(({ name, detail }) => ({ text: detail ? `${name}  ${detail}` : name, color: MUTED }) satisfies Row),
  ]
}

function fileColor(xy: string): Color {
  if (xy === '??') return DIM
  if (xy.includes('U') || xy === 'AA' || xy === 'DD') return 'error'
  return xy[1] === ' ' ? 'success' : 'text'
}

export function fileRows(files: readonly PanelFile[] | null | undefined): Row[] {
  if (!files?.length) return []
  const hidden = files.length - FILE_ROWS
  return [
    heading('FILES', joined(`${files.length} changed`, hidden > 0 && `+${hidden} more`)),
    ...files.slice(0, FILE_ROWS).map(({ xy, path, added, removed }): Row => {
      // Git names an untracked folder with a slash at the end, which stays.
      const name = /[^/]*\/?$/.exec(path)?.[0] ?? path
      const delta = added === undefined ? '' : `  +${added}/-${removed ?? 0}`
      return { text: `${xy} ${name}${delta}`, color: fileColor(xy), open: { file: path } }
    }),
  ]
}

export function memoryRows(memory: MemoryActivity | undefined, project: string, now: number): Row[] {
  if (memory === undefined) return []
  const { wakes, lastWakeAt, hasFailed, waiting, surfaced } = memory
  const rows = [heading('MEMORY', project)]
  const last = lastWakeAt === undefined ? 'never' : `${duration(now - lastWakeAt)} ago`
  if (wakes > 0)
    rows.push(field('kibitz', `${wakes} wakes · ${hasFailed ? 'failed ' : ''}${last}`, hasFailed ? 'warning' : MUTED))
  const recall = joined(waiting > 0 && `${waiting} waiting`, surfaced > 0 && `${surfaced} surfaced`)
  if (recall !== '') rows.push(field('recall', recall, MUTED))
  return rows
}

/** `~/dev/my-repo · main`. A long path loses its start, since its end names the project. */
export function locationRow(cwd: string, home: string | undefined, branch: string | undefined, width: number): Row {
  const path = home && (cwd === home || cwd.startsWith(`${home}/`)) ? `~${cwd.slice(home.length)}` : cwd
  const suffix = branch === undefined ? '' : ` · ${branch}`
  const room = Math.max(1, width - suffix.length)
  return { text: (path.length > room ? `…${path.slice(path.length - room + 1)}` : path) + suffix, color: MUTED }
}

export const stacked = (blocks: readonly Row[][]): Row[] =>
  blocks.filter((block) => block.length > 0).flatMap((block, i) => (i === 0 ? block : [{ text: '' }, ...block]))

/** Paths, tool arguments and model text can hold control and direction marks that would break the drawing. */
export const printable = (text: string): string =>
  text.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
