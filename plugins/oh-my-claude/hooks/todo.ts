import type {
  CommandRunInput,
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  PromptSubmitInput,
  ToolCallInput,
  ToolSpec,
  TurnCompleteInput,
} from 'claude-code'
import type { TodoPhase, TodoStatus } from '../types'
import type { Config } from './config'
import { isGuarded } from './goal-text'
import { isResume } from './resume'
import { errorText, isHuman, textIfThere } from './shared'
import {
  applyCommand,
  type Change,
  changeTodos,
  type Command,
  currentTask,
  DEFAULT_PHASE,
  isOpen,
  OPS,
  settle,
  tasksOf,
  withoutColor,
} from './todo-calls'
import { dropTurn, isOwed, mayContinue, type NextTurn } from './turns'

type Task = TodoPhase['tasks'][number]

export const TODO_TOOLS: readonly ToolSpec[] = [
  {
    name: 'todo',
    description: `Plan and track work as a phased task list. No field is required; the tool infers the rest and says so.

## Calls
- Plan: {"op":"init","list":[{"phase":"Investigate","items":["Reproduce bug"]},{"phase":"Fix","items":["Patch parser"]}]} replaces the list. One phase: "items" instead of "list".
- Finish: {"op":"done"} completes the current task and starts the next; add "task" (text or array) for others.
- Add: {"op":"append","items":["Fix lint"]}, optional "phase".
- Also: start, drop (no longer needed), rm, view; "task" targets a task, "phase" a whole phase.

## Rules
- Work that changes or runs something gets a list before the first edit or command. A question answered without changing anything gets none.
- One checkable outcome per task, 5–10 words, in the user's language; never a task that restates the request. Every item the user listed is its own task: never merge, sample, or drop one.
- Mark a task done when its result is proved, in the same response as the next action. Never end a turn with todo as its only tool call.
- New instructions mid-task: append what they add, drop what they cancel; init again only on a redirect.
- Task and phase names are their identifiers (never generated IDs like "task-1"): keep them unique and unchanged; use view when lost.`,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: OPS },
        list: {
          type: 'array',
          description: 'init: phases in order',
          items: {
            type: 'object',
            properties: { phase: { type: 'string' }, items: { type: 'array', items: { type: 'string' } } },
            required: ['items'],
          },
        },
        items: { type: 'array', description: 'init or append: task texts', items: { type: 'string' } },
        task: {
          description: 'task text(s); omit for the current task',
          anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
        },
        phase: { type: 'string' },
      },
    },
    isDeferred: false,
  },
]

export const TODO_COMMANDS: readonly CommandSpec[] = [
  {
    name: 'todo',
    description: 'Show or edit the todo list (edit/copy/export/import/append/start/done/drop/rm)',
    argumentHint: '[edit|copy|export|import|append|start|done|drop|rm|help]',
    immediate: true,
  },
]

const TODOS = { plugin: 'oh-my-claude', key: 'todos' } as const
const ASK = { plugin: 'oh-my-claude', key: 'todo_ask' } as const
const NUDGES = { plugin: 'oh-my-claude', key: 'todo_nudges' } as const
const NO_NUDGES = { count: 0, isTold: false, open: [] as string[] }
const NUDGE_LIMIT = 2
const ASK_LENGTH = 200

function askLine(text: string): string {
  const line = [...withoutColor(text).replace(/[\s\u0000-\u001F\u007F-\u009F]+/g, ' ').trim()]
  const rest = line.length - ASK_LENGTH
  return rest > 0 ? `${line.slice(0, ASK_LENGTH).join('')}… (+${rest} chars)` : line.join('')
}

function anchors(phases: readonly TodoPhase[], ask = '(no user request captured)') {
  const all = phases.flatMap(({ phase, tasks }) => tasks.map((task) => ({ task, label: `${task.task} (${phase})` })))
  const current = currentTask(phases)
  const next = all.find(({ task }) => task !== current && task.status === 'pending')
  const none = `none - ${all.length === 0 ? 'no todo list' : 'all tasks closed'}`
  return { ask, now: all.find(({ task }) => task === current)?.label ?? none, next: next?.label ?? 'none' }
}

const header = (phases: readonly TodoPhase[], ask: string | undefined): string => {
  const at = anchors(phases, ask)
  return `Ask: ${at.ask}\nNow: ${at.now}\nNext: ${at.next}\n\n`
}

const MARKS: Record<TodoStatus, string> = { pending: ' ', in_progress: '/', completed: 'x', dropped: '-' }

export function todoMarkdown(phases: readonly TodoPhase[]): string {
  if (phases.length === 0) return `# ${DEFAULT_PHASE}`
  const row = ({ task, status }: Task) => `- [${MARKS[status]}] ${task}`
  return phases.map(({ phase, tasks }) => [`# ${phase}`, ...tasks.map(row)].join('\n')).join('\n\n')
}

const STATUSES: Record<string, TodoStatus> = {
  ' ': 'pending',
  '': 'pending',
  '/': 'in_progress',
  '>': 'in_progress',
  x: 'completed',
  X: 'completed',
  '-': 'dropped',
  '~': 'dropped',
}

/** Reads a Markdown checklist. Headings are phases. Every line that is neither a heading nor a task is an error. */
export function parseTodoMarkdown(markdown: string): { phases: TodoPhase[]; errors: string[] } {
  const errors: string[] = []
  const phases: TodoPhase[] = []
  for (const [at, raw] of markdown.split(/\r?\n/).entries()) {
    const line = raw.trim()
    if (line === '') continue
    const [, phase] = /^#{1,6}\s+(.+)$/.exec(line) ?? []
    if (phase !== undefined) {
      phases.push({ phase, tasks: [] })
      continue
    }
    const [, mark = '', task] = /^[-*+]\s*\[(.?)\]\s+(.+)$/.exec(line) ?? []
    if (task === undefined) {
      errors.push(`Line ${at + 1}: unrecognized syntax "${line}"`)
      continue
    }
    if (phases.length === 0) phases.push({ phase: DEFAULT_PHASE, tasks: [] })
    const status = STATUSES[mark]
    if (status === undefined)
      errors.push(`Line ${at + 1}: unknown status marker "[${mark}]" (use [ ], [x], [/], [-])`)
    else phases.at(-1)?.tasks.push({ task, status })
  }
  settle(phases)
  return { phases, errors }
}

/** What the last export wrote. A file that still holds it is no work of the person's. */
let exported: string | undefined

/** Whether a file holds a person's own notes or headings, or a list with something left to do that is not in `ours`. */
function isTheirs(text: string, ours: readonly TodoPhase[]): boolean {
  const { phases, errors } = parseTodoMarkdown(text)
  const tasks = new Set(tasksOf(ours).map(({ task }) => task))
  return (
    errors.length > 0 ||
    phases.some((one) => one.tasks.length === 0 && !ours.some(({ phase }) => phase === one.phase)) ||
    tasksOf(phases).some((one) => isOpen(one) && !tasks.has(one.task))
  )
}

const AHEAD =
  ': earliest phase with open tasks; the in-progress pointer auto-advances to the earliest open task on each completion, so it can sit behind out-of-order work (nothing was un-completed).'
const TAGS: Record<TodoStatus, string> = {
  pending: '',
  in_progress: ' (in progress)',
  completed: '',
  dropped: ' (dropped)',
}

/** The whole list as the person reads it, and in short as the model does, which wrote it. */
function listing(phases: readonly TodoPhase[]): { full: string; short: string } {
  const all = tasksOf(phases)
  const closed = (tasks: readonly Task[]) => tasks.filter((task) => !isOpen(task)).length
  const firstOpen = phases.findIndex(({ tasks }) => tasks.some(isOpen))
  const at = firstOpen === -1 ? phases.length - 1 : firstOpen
  const { phase: active = '', tasks: its = [] } = phases[at] ?? {}
  const isAhead = phases.slice(at + 1).some(({ tasks }) => closed(tasks) > 0)
  const open = all.length - closed(all)
  const full = [
    open === 0 ? 'Remaining items: none.' : `Remaining items (${open}):`,
    ...phases.flatMap(({ phase, tasks }) =>
      tasks.filter(isOpen).map(({ task, status }) => `  - ${task} [${status}] (${phase})`),
    ),
    `Overall: ${closed(all)}/${all.length} done, ${open} open.`,
    `Active phase ${at + 1}/${phases.length} "${active}" (${closed(its)}/${its.length})${isAhead ? AHEAD : '.'}`,
    ...phases.flatMap(({ phase, tasks }) => [
      `  ${phase}:`,
      ...tasks.map(({ task, status }) => `    - [${status === 'completed' ? 'X' : ' '}] ${task}${TAGS[status]}`),
    ]),
  ]
  const phase = `PHASE ${at + 1}/${phases.length} "${active}" ${closed(its)}/${its.length}`
  return {
    full: full.join('\n'),
    short: `${closed(all)}/${all.length} DONE · ${phase}${isAhead ? ' (pointer rewound)' : ''}`,
  }
}

const isEmpty = (phases: readonly TodoPhase[]): boolean => tasksOf(phases).length === 0

const WRITE_BLOCK = 'Before your next tool call, write the Ask / For you / Now / Next block.'

/** Tells the model that the person should hear where the work stands now, if they should. */
function handoffDue(before: readonly TodoPhase[], after: readonly TodoPhase[], isNewList: boolean): string | undefined {
  const isAnyOpen = (phases: readonly TodoPhase[]) => tasksOf(phases).some(isOpen)
  if (tasksOf(after).length < 2) return undefined
  if (isNewList) return `Handoff due: the plan exists. ${WRITE_BLOCK}`
  if (!isAnyOpen(after))
    return isAnyOpen(before)
      ? 'Handoff due: every task is closed. Your final message is the Ask / For you / Now / Next block, with Now and Next saying no task remains; any other report an instruction asks for (a self-review, a checklist, a summary) goes inside For you.'
      : undefined
  const isClosedNow = ({ phase, tasks }: TodoPhase) =>
    tasks.length > 0 && !tasks.some(isOpen) && before.find((one) => one.phase === phase)?.tasks.some(isOpen)
  return after.some(isClosedNow) ? `Handoff due: a phase closed. ${WRITE_BLOCK}` : undefined
}

async function todos($: EngineInterface): Promise<TodoPhase[]> {
  return (await $.state.get(TODOS)).value ?? []
}

/**
 * Each agent keeps its own list, so that none can overwrite the session's.
 * shortcut: in memory, move it to `$.state` when an agent's list has to survive a reload of the plugin.
 */
const agentTodos = new Map<string, { phases: TodoPhase[]; ask?: string }>()

/** The task an agent's first list is for, and for a later one the newest message it got. */
async function agentAsk($: EngineInterface, agentId: string, isFirst: boolean): Promise<string | undefined> {
  const messages = await $.session.messages({ agentId })
  if ('deny' in messages) return undefined
  const requests = messages.flatMap(({ role, text, toolResults }) =>
    role === 'user' && !toolResults?.length && askLine(text) !== '' ? [askLine(text)] : [],
  )
  return isFirst ? requests[0] : requests.at(-1)
}

const GOAL_HINT =
  'Register one with create_goal only when the work must outlive this turn - it waits on external state or needs more than one verify-and-fix round'
const NO_GOAL = `New todo tasks were added, but this thread has no goal registered.\n${GOAL_HINT}.\nOtherwise continue without a goal.`
const OLD_GOAL = `New todo tasks were added, but the registered goal is already complete (stale), so the new work is untracked.\n${GOAL_HINT}; a new goal archives the completed one.\nOtherwise continue without a goal.`

let isGoalHinted = false

/** A request of the main conversation goes out, with the hint about a goal if its last answer got one. */
export function takeGoalHint(): void {
  isGoalHinted = false
}

type TodoAnswer = { result: string; content?: { type: 'text'; text: string }[]; context?: string[] } | { deny: string }

/** Answers a call. The person sees the whole list, and the model a short form of it, as in omo. */
export async function todoTool($: EngineInterface, e: ToolCallInput, config: Config): Promise<TodoAnswer> {
  const { agentId } = e
  const stored = agentId === undefined ? (await $.state.get(TODOS)).value : agentTodos.get(agentId)?.phases
  const before = stored ?? []
  const asked = agentId === undefined ? (await $.state.get(ASK)).value : undefined
  let ask = agentId === undefined ? asked?.serves : agentTodos.get(agentId)?.ask
  let change: Change
  try {
    change = changeTodos(before, { ...e })
  } catch (error) {
    const problem = `Errors: ${errorText(error)}`
    return { deny: `${header(before, ask)}${isEmpty(before) ? problem : `${problem}\n${listing(before).full}`}` }
  }
  const { op, phases, notes } = change
  const isNewList = op === 'init' || (op === 'append' && isEmpty(before))
  // The first list is for the session's first request. A list made anew is for the newest one.
  if (isNewList && agentId !== undefined) ask = (await agentAsk($, agentId, stored === undefined)) ?? ask
  if (isNewList && asked !== undefined) ask = stored === undefined ? asked.first : asked.newest
  if (agentId !== undefined) agentTodos.set(agentId, { phases, ...(ask === undefined ? {} : { ask }) })
  else if (op !== 'view') {
    if (asked !== undefined && ask !== undefined)
      await $.state.set(ASK, { ...asked, serves: ask }, { lasts: 'transcript' })
    await $.state.set(TODOS, phases, { lasts: 'transcript' })
  }

  const lead = notes.length > 0 ? `${notes.map((note) => `**${note}**`).join('\n')}\n\n` : ''
  if (op === 'view') {
    const list = isEmpty(phases) ? 'Todo list is empty.' : listing(phases).full
    return { result: `${lead}${header(phases, ask)}${list}` }
  }
  // Agents have no reply block that a cue could ask for.
  const due = agentId === undefined ? handoffDue(before, phases, isNewList) : undefined
  const { full, short } = isEmpty(phases) ? { full: 'Todo list cleared.', short: 'Todo list cleared.' } : listing(phases)
  const at = anchors(phases, ask)
  const cue = due === undefined ? '' : `\n\n${due}`
  const text = `${lead}${due === undefined ? '' : `Ask: ${at.ask}\n`}NOW: ${at.now}\nNEXT: ${at.next}\n${short}${cue}`
  const answer = { result: `${lead}${header(phases, ask)}${full}${cue}`, content: [{ type: 'text' as const, text }] }
  if (agentId !== undefined || (op !== 'init' && op !== 'append') || !tasksOf(phases).some(isOpen)) return answer
  const { value: goal } = await $.state.get({ plugin: 'oh-my-claude', key: 'goal' })
  const hasGoals = !config.disabled_components.includes('goal')
  if (isGoalHinted || !hasGoals || (goal && goal.status !== 'complete')) return answer
  isGoalHinted = true
  return { ...answer, context: [goal ? OLD_GOAL : NO_GOAL] }
}

const FIRST_TURN =
  'This is the first request of the session. Use the available tools to do the requested work. For work that changes or runs something, call the todo tool with op "init" and a phased list covering the whole request end to end, with only the phases this request needs; a question answered without changing anything gets no todo. Batch init with other available tools or run them immediately afterward in this same turn. Planning does not restrict tool access. If blocked, describe the specific blocker based on the tools actually offered.'

/** A one-shot `claude -p` run. The hosts built on the Agent SDK name themselves here, and a person sits before them. */
export async function isPrintRun($: EngineInterface): Promise<boolean> {
  return (await $.env.get('CLAUDE_CODE_ENTRYPOINT')) === 'sdk-cli'
}

export async function todoPrompt($: EngineInterface, e: PromptSubmitInput, config: Config): Promise<string[]> {
  if (!isHuman(e.origin)) return []
  await $.state.set(NUDGES, NO_NUDGES, { lasts: 'transcript' })
  if (isResume(e)) return []
  const newest = askLine(e.text)
  if (newest === '') return []
  const { value: ask } = await $.state.get(ASK)
  await $.state.set(ASK, { first: newest, ...ask, newest }, { lasts: 'transcript' })
  if (ask !== undefined || !config.todo.first_turn_plan) return []
  // A question or an exclamation is no work, also when a quote or a bracket closes it.
  if (/[?!？！][\s"'`‘’“”)\]}]*$/.test(e.text) || (await isPrintRun($)) || (await hasAnswered($))) return []
  return [FIRST_TURN]
}

/** Whether Claude has answered in this conversation. It may be older than the plugin, and `/clear` begins a new one. */
async function hasAnswered($: EngineInterface): Promise<boolean> {
  const messages = await $.session.messages()
  return 'deny' in messages || messages.some(({ role }) => role === 'assistant')
}

export function asksQuestion(answer: string): boolean {
  const last = answer.trim().split(/\n\s*\n/).at(-1) ?? ''
  return /[?？]["'`*_)\]}’”]*(?:\s|$)/.test(last)
}

/** The last reminder. */
let reminder: NextTurn | undefined

export async function todoTurnEnd(
  $: EngineInterface,
  e: TurnCompleteInput,
  config: Config,
): Promise<NextTurn | undefined> {
  const phases = await todos($)
  const open = tasksOf(phases).filter(isOpen).map(({ task }) => task)
  if (open.length === 0 || !config.todo.turn_end_backstop || asksQuestion(e.answer)) return undefined
  const { value: goal } = await $.state.get({ plugin: 'oh-my-claude', key: 'goal' })
  const hasGoals = !config.disabled_components.includes('goal')
  // A goal at work continues by itself, and one that a guard stopped has said so.
  if (hasGoals && goal && (goal.status === 'active' || isGuarded(goal))) return undefined
  if (await isPrintRun($)) return undefined
  if (!(await mayContinue($, e, true))) return undefined
  const { ask, now, next } = anchors(phases, (await $.state.get(ASK)).value?.serves)
  const last = (await $.state.get(NUDGES)).value ?? NO_NUDGES
  // A task that is no longer open is progress, so only turns that closed none count in a row. New tasks are not.
  const { count, isTold } = last.open.some((task) => !open.includes(task)) ? NO_NUDGES : last
  // One that still waits behind another turn was no try yet.
  const tried = isOwed(reminder) ? Math.max(0, count - 1) : count
  if (tried >= NUDGE_LIMIT) {
    if (isTold) return undefined
    await $.state.set(NUDGES, { ...last, isTold: true }, { lasts: 'transcript' })
    $.ui.log(
      `Agent stopped with ${open.length} open todo ${open.length === 1 ? 'task' : 'tasks'} (Now: ${now}): ${tried} automatic continuations in a row ended without closing a task. Reply to resume it, or close the work with /todo done or /todo drop.`,
    )
    return undefined
  }
  await $.state.set(NUDGES, { count: tried + 1, isTold: false, open }, { lasts: 'transcript' })
  const final = tried + 1 === NUDGE_LIMIT ? 'Second and final reminder. ' : ''
  reminder = {
    shown: `Continue the open todo work: ${now}`,
    hidden: `${final}The turn ended with open todo work and no question to the user. Ask: ${ask}. Now: ${now}. Next: ${next}. Either continue the next open task now with real tool calls, or mark it done/dropped via the todo tool and tell the user in one sentence why you stopped. Do not restate the plan.`,
  }
  return reminder
}

export async function todoCompacted($: EngineInterface): Promise<string[]> {
  const phases = await todos($)
  if (!tasksOf(phases).some(isOpen)) return []
  return [`The todo list as it stands ([/] is in progress, [-] was dropped):\n${todoMarkdown(phases)}`]
}

const USAGE = `Usage: /todo <verb> [args]
  /todo                              Show current todos
  /todo edit                         Edit todos as Markdown in the prompt
  /todo copy                         Copy todos as Markdown to clipboard
  /todo export [<path>]              Write todos to file (default: TODO.md)
  /todo import [<path>]              Replace todos from file (default: TODO.md)
  /todo append [<phase>] <task...>   Append a task; phase fuzzy-matched or created
  /todo start  <task>                Mark task in_progress (fuzzy match)
  /todo done   [<task|phase>]        Mark task/phase/all completed
  /todo drop   [<task|phase>]        Mark task/phase/all abandoned
  /todo rm     [<task|phase>]        Remove task/phase/all`

/** Splits at spaces. Double quotes hold a phase of several words together, and a backslash keeps the next character. */
function words(text: string): string[] {
  const found: string[] = []
  let word = ''
  let isQuoted = false
  for (const [, escaped, char = ''] of text.matchAll(/\\([\s\S])|([\s\S])/g)) {
    if (escaped !== undefined) word += escaped
    else if (char === '"') isQuoted = !isQuoted
    else if (isQuoted || /\S/.test(char)) word += char
    else if (word !== '') {
      found.push(word)
      word = ''
    }
  }
  return word === '' ? found : [...found, word]
}

function guessPhase(phases: readonly TodoPhase[], query: string): string | undefined {
  const names = phases.map(({ phase }) => phase)
  const wanted = query.trim().toLowerCase()
  if (wanted === '') return undefined
  const only = (fits: (name: string) => boolean) => {
    const found = names.filter((name) => fits(name.toLowerCase()))
    return found.length === 1 ? found[0] : undefined
  }
  return (
    names.find((name) => name.toLowerCase() === wanted) ??
    only((name) => name.startsWith(wanted)) ??
    only((name) => name.includes(wanted))
  )
}

function guessTask(phases: readonly TodoPhase[], query: string): string | undefined {
  const all = tasksOf(phases)
  const wanted = query.trim().toLowerCase()
  const exact = all.find(({ task }) => task.toLowerCase() === wanted)
  const near = all.filter(({ task }) => task.toLowerCase().includes(wanted))
  const open = near.filter(isOpen)
  return exact?.task ?? (near.length === 1 ? near[0]?.task : open.length === 1 ? open[0]?.task : undefined)
}

const capitalized = (text: string): string => text.slice(0, 1).toUpperCase() + text.slice(1)

function userEdit(action: string, phases: readonly TodoPhase[], isRemoval: boolean): string {
  const removed =
    phases.length === 0
      ? 'The user intentionally cleared the todo list. Do NOT recreate or re-populate it unless the user explicitly asks; continue the current request without a todo list.'
      : 'The user intentionally removed the entries no longer shown below. Do NOT re-add them unless the user explicitly asks.'
  return [
    `The user manually modified the todo list (${action}).`,
    ...(isRemoval ? [removed] : []),
    'Current todo list:',
    '',
    phases.length === 0 ? '(empty)' : todoMarkdown(phases),
  ].join('\n')
}

/** The answer is for the screen, and the model reads what changed. */
export async function todoCommand($: EngineInterface, e: CommandRunInput): Promise<CommandRunResult> {
  const [, verb = '', rest = ''] = /^\s*(\S*)\s*([\s\S]*?)\s*$/.exec(e.args) ?? []
  const name = verb.toLowerCase()
  const before = await todos($)
  const say = (text: string): CommandRunResult => ({ text, isTextDisplayOnly: true })
  const commit = async (phases: TodoPhase[], action: string, text: string, isRemoval = false) => {
    await $.state.set(TODOS, phases, { lasts: 'transcript' })
    // An app such as T3 Code runs a command only after the turn, and then the next reminder waits already.
    if (isOwed(reminder) && !tasksOf(phases).some(isOpen)) dropTurn()
    return { ...say(text), context: [userEdit(`/todo ${action}`, phases, isRemoval)] }
  }
  const count = (phases: readonly TodoPhase[]) => `${phases.length} phase(s), ${tasksOf(phases).length} task(s)`
  // The path without quotes around it. The commands name the whole path, so that the person sees where the file is.
  const file = async () => {
    const path = rest.replace(/^["']|["']$/g, '') || 'TODO.md'
    return /^(?:[/\\]|[A-Za-z]:[/\\])/.test(path) ? path : `${await $.session.cwd()}/${path}`
  }

  switch (name) {
    case '': {
      const { value: ask } = await $.state.get(ASK)
      const list = before.length === 0 ? 'No todos. Use /todo append <task> to start one.' : todoMarkdown(before)
      return say(`${header(before, ask?.serves)}${list}`)
    }
    case 'edit': {
      const current = before.length === 0 ? `# ${DEFAULT_PHASE}\n- [ ] (replace this with your tasks)` : todoMarkdown(before)
      if (rest === '') {
        const { isFilled } = await $.prompt.fill({ text: `/todo edit\n${current}` })
        return say(
          isFilled
            ? 'Edit the list in the prompt and press Enter.'
            : `Put the whole list after the command:\n\n/todo edit\n${current}`,
        )
      }
      if (rest === current) return say('Todos unchanged.')
      const { phases, errors } = parseTodoMarkdown(rest)
      if (errors.length > 0) return say(`Could not parse Markdown:\n  ${errors.join('\n  ')}`)
      return commit(phases, name, `Todos updated: ${count(phases)}.`)
    }
    case 'copy': {
      if (before.length === 0) return say('No todos to copy.')
      const copied = await $.ui.copy({ text: `${todoMarkdown(before)}\n` })
      if (copied.isCopied) return say('Copied todos as Markdown to clipboard.')
      const reason = copied.reason === 'no-surface' ? 'this app has no clipboard for it. /todo export writes a file' : copied.reason
      return say(`Not copied: ${reason}`)
    }
    case 'export': {
      if (before.length === 0) return say('No todos to export.')
      const path = await file()
      try {
        const there = (await textIfThere($, path)) ?? ''
        if (there !== exported && isTheirs(there, before))
          return say(`${path} holds other text. Name another file: /todo export <path>`)
        exported = `${todoMarkdown(before)}\n`
        await $.fs.write(path, exported)
        return say(`Wrote todos to ${path}`)
      } catch (error) {
        return say(`Failed to write todos: ${errorText(error)}`)
      }
    }
    case 'import': {
      const path = await file()
      let text: string
      try {
        text = await $.fs.read(path)
      } catch (error) {
        return say(`Failed to read todos: ${errorText(error)}`)
      }
      const { phases, errors } = parseTodoMarkdown(text)
      if (errors.length > 0) return say(`Could not parse ${path}:\n  ${errors.join('\n  ')}`)
      return commit(phases, `import ${path}`, `Imported ${count(phases)} from ${path}.`)
    }
    case 'help':
    case '?':
      return say(USAGE)
    case 'append': {
      const [first, ...others] = words(rest)
      if (first === undefined) return say('Usage: /todo append [<phase>] <task...>')
      const phases = applyCommand(before, { op: 'view' })
      const named = others.length === 0 ? undefined : first.split(/\s+/).filter(Boolean).map(capitalized).join(' ')
      const phase =
        named === undefined ? (phases.at(-1)?.phase ?? DEFAULT_PHASE) : (guessPhase(phases, first) ?? named)
      let target = named === undefined ? phases.at(-1) : phases.find((one) => one.phase === phase)
      if (target === undefined) phases.push((target = { phase, tasks: [] }))
      const task = capitalized((others.length === 0 ? first : others.join(' ')).trim())
      target.tasks.push({ task, status: 'pending' })
      return commit(phases, `append → ${phase}`, `Appended to ${phase}: ${task}`)
    }
    case 'start': {
      if (rest === '') return say('Usage: /todo start <task>')
      const task = guessTask(before, rest)
      if (task === undefined) return say(`No task matched "${rest}". Use /todo to list current tasks.`)
      return commit(applyCommand(before, { op: 'start', tasks: [task] }), `start ${task}`, `Started: ${task}`)
    }
    case 'done':
    case 'drop':
    case 'rm': {
      const isRemoval = name === 'rm'
      const status = name === 'done' ? 'completed' : 'abandoned'
      if (rest === '')
        return isRemoval
          ? commit([], 'rm (all)', 'Cleared all todos.', true)
          : commit(applyCommand(before, { op: name }), `${name} (all)`, `Marked all tasks ${status}.`)
      const task = guessTask(before, rest)
      const phase = task === undefined ? guessPhase(before, rest) : undefined
      if (task === undefined && phase === undefined) return say(`No task or phase matched "${rest}".`)
      const command: Command = task === undefined ? { op: name, phase } : { op: name, tasks: [task] }
      const told = isRemoval
        ? task === undefined ? `Removed phase: ${phase}` : `Removed: ${task}`
        : task === undefined ? `Marked phase ${phase} ${status}.` : `Marked ${status}: ${task}`
      return commit(applyCommand(before, command), `${name} ${task ?? phase}`, told, isRemoval)
    }
    default:
      return say(`Unknown /todo verb "${name}".\n${USAGE}`)
  }
}
