import { atom, read, update } from 'claude-code'
import type {
  AgentSpawnInput,
  AgentSpawnResult,
  AgentStatus,
  CommandRunInput,
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  Next,
  PromptSubmitInput,
  RenderElement,
  RenderInput,
  Timer,
  ToolCallInput,
  TurnCompleteInput,
} from 'claude-code'
import type { PanelView } from '../types'
import { readChanges } from './changes'
import type { Config } from './config'
import {
  type AgentState,
  agentRows,
  contextRows,
  fileRows,
  goalRows,
  locationRow,
  memoryRows,
  printable,
  type Row,
  sessionRows,
  stacked,
  todoRows,
  toolRows,
  usageRows,
} from './panel-rows'
import { errorText, isHuman } from './shared'

const PANEL = 'oh-my-claude'
const VIEW = 'oh-my-claude-view'
/** What the dock asks for, about a quarter of a wide terminal. A width the person dragged wins. */
const PANEL_COLUMNS = 44
/** Tool calls kept for the count in the heading. */
const TOOLS_KEPT = 24
const GIT_PAUSE_MS = 2000
/** Files and characters one diff view draws. The engine refuses a drawing over 100,000. */
const DIFF_FILES = 50
const DIFF_CHARACTERS = 90_000

export const PANE_IDS = [PANEL, VIEW]

export const PANEL_COMMANDS: readonly CommandSpec[] = [
  {
    name: 'side-panel',
    description: 'Open or close the side panel with the live state of this session.',
    immediate: true,
  },
]

const agents = atom({ plugin: 'oh-my-claude', key: 'panel_agents' } as const, [])
const tools = atom({ plugin: 'oh-my-claude', key: 'panel_tools' } as const, [])

let isGitReadPlanned = false
let gitReadAt = 0
let tick: Timer | undefined

export async function isPanelOpen($: EngineInterface): Promise<boolean> {
  return (await $.ui.panes()).some(({ id, isPlaced }) => id === PANEL && isPlaced)
}

/** Plans one git read, two seconds or more after the last one. The caller does not wait for it. */
async function refreshFiles($: EngineInterface, { side_panel }: Config): Promise<void> {
  if (isGitReadPlanned || !side_panel.sections.files || !(await isPanelOpen($))) return
  isGitReadPlanned = true
  const wait = gitReadAt + GIT_PAUSE_MS - (await $.clock.now())
  $.clock.after(Math.max(0, wait), () => {
    readFiles($).catch((error) => $.ui.log(`side-panel: ${errorText(error)}`, { to: 'debug' }))
  })
}

async function readFiles($: EngineInterface): Promise<void> {
  isGitReadPlanned = false
  gitReadAt = await $.clock.now()
  const cwd = await $.session.cwd()
  // The engine refuses to look at a network folder.
  const [files, copy] = await Promise.all([readChanges($, cwd), $.vcs.detect({ path: cwd }).catch(() => null)])
  // A detached head has no branch, so its commit stands in.
  const branch = copy?.branch ?? copy?.revision?.slice(0, 7)
  await $.state.set(
    { plugin: 'oh-my-claude', key: 'panel_changes' } as const,
    files === undefined ? null : { files, ...(branch === undefined ? {} : { branch }) },
  )
}

async function openPanel($: EngineInterface, config: Config): Promise<string | undefined> {
  const opened = await $.ui.open({ id: PANEL, title: 'Oh My Claude', columns: PANEL_COLUMNS })
  await refreshFiles($, config)
  if (opened.isPlaced) return undefined
  return opened.reason.startsWith('no-surface') ? 'This app cannot show the side panel.' : opened.reason
}

/** Opens the panel as the first surface arrives. Without one, `claude -p` would report a pane nobody can see. */
export async function panelStart($: EngineInterface, config: Config): Promise<void> {
  if (!config.side_panel.enabled || (await $.session.surfaces()).length !== 1) return
  const refusal = await openPanel($, config)
  if (refusal !== undefined) $.ui.log(`side-panel: ${refusal}`)
}

/** Tools belong to one exchange, so a new prompt starts an empty list. */
export async function panelPrompt($: EngineInterface, e: PromptSubmitInput): Promise<void> {
  if (isHuman(e.origin) && (await isPanelOpen($))) await update($, tools, () => [])
}

function toolDetail(e: ToolCallInput): string | undefined {
  const input: Record<string, unknown> = { ...e }
  for (const key of ['file_path', 'path', 'command', 'pattern', 'query', 'url']) {
    const value = input[key]
    if (typeof value === 'string' && value !== '') return value.slice(0, 200)
  }
  return undefined
}

export async function panelBeforeTool($: EngineInterface, e: ToolCallInput): Promise<void> {
  if (e.agentId !== undefined || !(await isPanelOpen($))) return
  const detail = toolDetail(e)
  const call = { name: String(e.tool), ...(detail === undefined ? {} : { detail }) }
  await update($, tools, (list) => [...list, call].slice(-TOOLS_KEPT))
}

export async function panelAfterTool($: EngineInterface, config: Config): Promise<void> {
  await refreshFiles($, config)
}

/** Remembers the agents this session starts itself. A resumed one keeps its row and counts from now. */
export async function panelSpawn($: EngineInterface, e: AgentSpawnInput, spawned: AgentSpawnResult): Promise<void> {
  const id = spawned.agentId
  if (id === undefined || e.parentAgentId !== undefined) return
  const startedAt = await $.clock.now()
  await update($, agents, (list) => {
    const known = list.find((agent) => agent.id === id)
    const name = known?.name ?? (e.description || e.name || e.subagentType)
    return [...list.filter((agent) => agent !== known), { id, name, startedAt, isWorkflow: e.workflow !== undefined }]
  })
}

const END = { answer: 'finished', aborted: 'cancelled', refusal: 'failed', error: 'failed' } as const

export async function panelTurnEnd($: EngineInterface, e: TurnCompleteInput, config: Config): Promise<void> {
  if (e.agentId !== undefined) {
    const endedAt = await $.clock.now()
    const cost = (await $.agent.list()).find(({ id }) => id === e.agentId)?.cost?.usd
    const ended = { endedAt, end: END[e.reason], ...(cost === undefined ? {} : { cost }) }
    await update($, agents, (list) => list.map((agent) => (agent.id === e.agentId ? { ...agent, ...ended } : agent)))
  } else if (e.usage !== undefined) {
    const { input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens } = e.usage
    const tokens = { plugin: 'oh-my-claude', key: 'panel_tokens' } as const
    const { value } = await $.state.get(tokens)
    const prompt = input_tokens + cache_read_input_tokens + cache_creation_input_tokens
    await $.state.set(
      tokens,
      {
        input: (value?.input ?? 0) + input_tokens,
        output: (value?.output ?? 0) + output_tokens,
        cacheHit: prompt === 0 ? 0 : (cache_read_input_tokens / prompt) * 100,
      },
      { lasts: 'transcript' },
    )
  }
  await refreshFiles($, config)
}

export async function panelCommand($: EngineInterface, _e: CommandRunInput, config: Config): Promise<CommandRunResult> {
  if (await isPanelOpen($)) {
    await $.ui.close({ id: PANEL })
    return {}
  }
  const text = await openPanel($, config)
  return text === undefined ? {} : { text, isTextDisplayOnly: true }
}

const LIVE: Record<AgentStatus, AgentState> = {
  pending: 'queued',
  running: 'running',
  waiting: 'parked',
  idle: 'parked',
  completed: 'finished',
  failed: 'failed',
  killed: 'cancelled',
}

/** What `$.agent.list()` says now, over what this module saw at the start and the end of each agent. */
async function agentLines($: EngineInterface) {
  const listed = await $.agent.list()
  return (await read($, agents)).map(({ endedAt, ...agent }) => {
    const live = listed.find(({ id }) => id === agent.id)
    const state = live ? LIVE[live.status] : (agent.end ?? (agent.isWorkflow ? 'running' : 'cancelled'))
    const isEnded = state === 'finished' || state === 'failed' || state === 'cancelled'
    return {
      ...agent,
      state,
      ...(isEnded ? { endedAt: endedAt ?? agent.startedAt } : {}),
      ...(live && live.label !== live.description ? { activity: live.label } : {}),
      cost: live?.cost?.usd ?? agent.cost ?? 0,
    }
  })
}

export async function renderPanel(
  $: EngineInterface,
  e: RenderInput<'Pane'>,
  next: Next<'ui.render', RenderInput<'Pane'>>,
  config: Config,
): Promise<RenderElement> {
  const { Box, Button, Code, Text } = $.ui.resolve(e)
  if (e.requestId === VIEW) {
    const { value } = await $.state.get({ plugin: 'oh-my-claude', key: 'panel_view' } as const)
    if (value === undefined) return next(e)
    if ('text' in value) return <Text>{printable(value.text)}</Text>
    return (
      <Box flexDirection="column">
        {value.files.map(({ path, patch }) => (
          <Box flexDirection="column">
            {value.files.length > 1 && <Text color="inactive">{printable(path)}</Text>}
            <Code source={patch} format="diff" path={path} />
          </Box>
        ))}
        {value.note !== undefined && <Text color="inactive">{printable(value.note)}</Text>}
      </Box>
    )
  }

  const { sections } = config.side_panel
  const isShown = (name: 'goal' | 'todo') => sections[name] && !config.disabled_components.includes(name)
  const width = Math.min(80, e.props.bodyColumns)
  const [now, model, usage, cwd, home, lines] = await Promise.all([
    $.clock.now(),
    $.session.model(),
    $.session.usage(),
    $.session.cwd(),
    $.env.get('HOME'),
    sections.agents || sections.session ? agentLines($) : [],
  ])
  if (sections.agents && tick === undefined && lines.some(({ endedAt, state }) => !endedAt && state !== 'parked'))
    tick = $.clock.after(1000, () => {
      tick = undefined
      $.ui.invalidate('ui.render')
    })
  const { value: git } = await $.state.get({ plugin: 'oh-my-claude', key: 'panel_changes' } as const)
  // Not read yet, or forgotten by /clear.
  if (git === undefined) await refreshFiles($, config)
  const { value: tokens } = await $.state.get({ plugin: 'oh-my-claude', key: 'panel_tokens' } as const)
  const { value: goal } = await $.state.get({ plugin: 'oh-my-claude', key: 'goal' } as const)
  const { value: todos } = await $.state.get({ plugin: 'oh-my-claude', key: 'todos' } as const)
  const { value: memory } = await $.state.get({ plugin: 'oh-my-claude', key: 'memory_activity' } as const)
  const agentCost = lines.reduce((sum, { cost }) => sum + cost, 0)

  const rows = stacked([
    sections.session ? sessionRows(model, usage, tokens, agentCost, now) : [],
    isShown('goal') ? goalRows(goal, now) : [],
    isShown('todo') ? todoRows(todos) : [],
    sections.context ? contextRows(usage.context, width) : [],
    sections.usage ? usageRows(usage.rateLimits, now, width) : [],
    sections.agents ? agentRows(lines, now) : [],
    sections.tools ? toolRows(await read($, tools)) : [],
    sections.files ? fileRows(git?.files) : [],
    sections.memory ? memoryRows(memory, cwd.slice(cwd.lastIndexOf('/') + 1), now) : [],
    [locationRow(cwd, home, git?.branch, width)],
  ])
  return (
    <Box flexDirection="column" mono>
      {rows.map(({ text, color, open }) => {
        const label = printable(text) || ' '
        const line = (
          <Text color={color} wrap="truncate-end">
            {label}
          </Text>
        )
        if (open === undefined) return line
        return (
          <Button key={JSON.stringify(open)} label={label} plain onPress={() => openRow($, open)}>
            {line}
          </Button>
        )
      })}
    </Box>
  )
}

async function openRow($: EngineInterface, open: NonNullable<Row['open']>): Promise<void> {
  if ('agent' in open) {
    const { deny } = await $.ui.view({ agentId: open.agent })
    if (deny !== undefined) $.ui.toast(deny)
    return
  }
  const { value: goal } = await $.state.get({ plugin: 'oh-my-claude', key: 'goal' } as const)
  const view = 'file' in open ? await readDiff($, open.file) : { title: 'goal', text: goal?.objective ?? '' }
  await $.state.set({ plugin: 'oh-my-claude', key: 'panel_view' } as const, view)
  await $.ui.open({ id: VIEW, title: view.title, placement: 'full', focus: true, closeOnEscape: true })
}

/** The changes of one file, or of the files in one untracked folder, against the last commit. */
export async function readDiff($: EngineInterface, path: string): Promise<PanelView> {
  const title = `${path}  (diff, read-only)`
  const paths = [path.replace(/\/$/, '')]
  const diff = await $.vcs.diff({ path: await $.session.cwd(), vcs: 'git', base: 'head', paths })
  if (diff.files === undefined) return { title, text: 'git diff could not be run' }
  if (diff.files.length === 0) return { title, text: `${path} is no longer listed as changed.` }
  let room = DIFF_CHARACTERS
  let hidden = 0
  const files = diff.files.slice(0, DIFF_FILES).flatMap(({ path, patch = '' }) => {
    let shown = ''
    for (const hunk of patch.split(/^(?=@@ )/m)) {
      // shortcut: a hunk is shown whole or not at all, cut long ones when /diff is not enough.
      if (hunk.length > room) hidden += hunk.split('\n').length - 1
      else {
        shown += hunk
        room -= hunk.length
      }
    }
    return shown === '' ? [] : [{ path, patch: shown }]
  })
  const more = diff.files.length - DIFF_FILES
  const note = more > 0 ? `... ${more} more files in ${path}` : hidden > 0 ? `... ${hidden} more lines` : undefined
  if (files.length === 0) return { title, text: note ?? 'no textual change' }
  return { title, files, ...(note === undefined ? {} : { note }) }
}
