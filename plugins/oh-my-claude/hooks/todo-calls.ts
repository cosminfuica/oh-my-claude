// How a call of the `todo` tool is read and applied. Adapted from senpi's builtin/todotools (MIT): todo-call-*.ts,
// todo-near-match.ts and todo-query.ts. Every form of input, note and refusal is the engine's.
import type { TodoPhase, TodoStatus } from '../types'
import { isTree, likeness } from './shared'

export const OPS = ['init', 'append', 'start', 'done', 'drop', 'rm', 'view'] as const
export type Op = (typeof OPS)[number]
type Task = TodoPhase['tasks'][number]
type Input = Record<string, unknown>
type Batch = { phase: string; items: readonly string[] }
export type Change = { op: Op; phases: TodoPhase[]; notes: string[] }

export const DEFAULT_PHASE = 'Tasks'

export const isOpen = ({ status }: Task): boolean => status === 'pending' || status === 'in_progress'
export const tasksOf = (phases: readonly TodoPhase[]): Task[] => phases.flatMap(({ tasks }) => tasks)
export const currentTask = (phases: readonly TodoPhase[]): Task | undefined =>
  tasksOf(phases).find(({ status }) => status === 'in_progress') ??
  tasksOf(phases).find(({ status }) => status === 'pending')

/** Keeps one task in progress while any waits. */
export function settle(phases: readonly TodoPhase[]): void {
  const [current, ...others] = tasksOf(phases).filter(({ status }) => status === 'in_progress')
  for (const task of others) task.status = 'pending'
  const next = tasksOf(phases).find(({ status }) => status === 'pending')
  if (current === undefined && next !== undefined) next.status = 'in_progress'
}

const quoted = (text: unknown): string => JSON.stringify(text)
const listed = (texts: readonly string[]): string => texts.map(quoted).join(', ')
const unique = (texts: readonly string[]): string[] => [...new Set(texts)]

/** Refuses a call. The text ends with a call that works, by default one that shows the list. */
const refusal = (reason: string, call: Input = { op: 'view' }): Error => new Error(`${reason} Run: ${quoted(call)}`)

/** What one field of a call holds: `empty` is a list left empty on purpose, `taskless` one that names no task. */
type Field =
  | { kind: 'absent' | 'empty' | 'taskless' }
  | { kind: 'texts'; texts: readonly string[] }
  | { kind: 'phases'; texts: readonly string[]; phases: readonly Batch[] }
  | { kind: 'invalid'; reason: string }

const ABSENT: Field = { kind: 'absent' }
const invalid = (reason: string): Field => ({ kind: 'invalid', reason })
const textsOf = (field: Field): readonly string[] => ('texts' in field ? field.texts : [])
const phasesOf = (field: Field): readonly Batch[] | undefined => (field.kind === 'phases' ? field.phases : undefined)
const flatOf = (field: Field): readonly string[] | undefined => (field.kind === 'texts' ? field.texts : undefined)

const isBlank = (value: unknown): boolean => typeof value === 'string' && value.trim() === ''
const isMissing = (value: unknown): boolean => value === undefined || value === null || isBlank(value)
const taskIn = (entry: Input): string | undefined =>
  [entry.content, entry.task, entry.text].find((value) => typeof value === 'string')
const isPhase = (value: unknown): value is Input =>
  isTree(value) && ('items' in value || (typeof value.phase === 'string' && taskIn(value) === undefined))
const isListWrapper = (value: unknown): value is { list: unknown } =>
  isTree(value) && Object.keys(value).length === 1 && 'list' in value

function parseJson(text: string): unknown {
  if (!/^\s*[[{"]/.test(text)) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** One task, sent as a text or as an object with one. `text` is missing for a blank one, and the answer for no task. */
function readTask(entry: unknown): { text?: string; isObject: boolean } | undefined {
  const isObject = isTree(entry) && !isPhase(entry)
  const text = isObject ? taskIn(entry) : entry
  if (typeof text !== 'string') return undefined
  return isBlank(text) ? { isObject } : { text, isObject }
}

function readTasks(entries: readonly unknown[], name: string, notes: string[]): Field {
  const texts: string[] = []
  let objects = 0
  for (const entry of entries) {
    const task = readTask(entry)
    if (task === undefined) return invalid(`"${name}" holds a value that is not a task text.`)
    if (task.isObject) objects++
    if (task.text !== undefined) texts.push(task.text)
  }
  if (objects > 0) notes.push(`DECODED ${objects} "${name}" OBJECT ENTRIES AS TASK TEXT.`)
  return texts.length === 0 ? ABSENT : { kind: 'texts', texts }
}

function readTaskField(value: unknown, notes: string[]): Field {
  if (isMissing(value)) return ABSENT
  if (typeof value === 'string') return { kind: 'texts', texts: [value] }
  if (typeof value === 'object') return readTasks([value].flat(), 'task', notes)
  return invalid('"task" must hold task text or a list of task texts.')
}

function readItemsField(value: unknown, name: string, notes: string[]): Field {
  if (isMissing(value)) return ABSENT
  const given = (typeof value === 'string' ? parseJson(value) : undefined) ?? value
  if (Array.isArray(given) && given.some(isPhase))
    return given.every(isPhase)
      ? readPhases(given, name, notes)
      : invalid(`"${name}" mixes task texts with phase entries.`)
  if (isPhase(given)) return readPhases([given], name, notes)
  if (isListWrapper(given)) return readPhases(given, name, notes)
  if (Array.isArray(given)) return readTasks(given, name, notes)
  if (isTree(given) && taskIn(given) !== undefined) return readTasks([given], name, notes)
  if (typeof given !== 'string') return invalid(`"${name}" must hold task texts.`)
  if (isBlank(given)) return ABSENT
  const parsed = parseJson(given)
  notes.push(Array.isArray(parsed) ? `DECODED JSON "${name}" STRING AS AN ARRAY.` : `DECODED "${name}" STRING AS ONE TASK.`)
  return Array.isArray(parsed) ? readTasks(parsed, name, notes) : { kind: 'texts', texts: [given] }
}

/** A list of phases: as JSON text, inside extra arrays or a `{list}` object, nested, or without their names. */
function readPhases(value: unknown, name: string, notes: string[]): Field {
  let given = value
  if (typeof given === 'string') {
    given = parseJson(given)
    if (given === undefined) return invalid(`"${name}" is a string that is not JSON.`)
    notes.push(`DECODED JSON "${name}" STRING.`)
  }
  let isWrapped = false
  for (let depth = 0; depth < 3; depth++) {
    if (Array.isArray(given) && given.length > 0 && given.every(Array.isArray)) {
      given = given.flat()
      notes.push(`DECODED WRAPPED "${name}" ARRAY.`)
    } else if (isListWrapper(given)) {
      given = given.list
      notes.push(`DECODED "${name}" OBJECT WRAPPER.`)
    } else break
    isWrapped = true
  }
  if (!Array.isArray(given)) return invalid(`"${name}" must be an array of phases.`)
  if (given.length === 0) return isWrapped ? invalid(`"${name}" wrapper holds an empty list.`) : { kind: 'empty' }

  const hasPhases = given.some(isPhase)
  const found: { phase?: string; items: string[] }[] = []
  const loose: string[] = []
  const queue: unknown[] = [...given]
  const count = { promoted: 0, objects: 0, strays: 0, dropped: 0 }
  let isMixed = false
  for (let entry = queue.shift(); entry !== undefined || queue.length > 0; entry = queue.shift()) {
    if (!isPhase(entry)) {
      const task = readTask(entry)
      if (task === undefined) return invalid(`"${name}" holds an entry that is neither a phase nor a task.`)
      if (hasPhases) count.strays += task.text === undefined ? 0 : 1
      else {
        if (task.isObject) count.objects++
        if (task.text === undefined) continue
        if (loose.length === 0) found.push({ items: loose })
        loose.push(task.text)
      }
      continue
    }
    const label = `"${name}" phase "${entry.phase ?? ''}"`
    let { items = [] } = entry
    if (typeof items === 'string') {
      items = parseJson(items)
      if (!Array.isArray(items)) return invalid(`${label} has unreadable items.`)
      notes.push(`DECODED JSON "${name}" PHASE ITEMS.`)
    }
    if (!Array.isArray(items)) return invalid(`${label} has items that are not an array.`)
    const nested = items.filter(isPhase)
    if (nested.length > 0) {
      if (nested.length < items.length) isMixed = true
      else {
        count.promoted += nested.length
        queue.unshift(...nested)
      }
      continue
    }
    const texts: string[] = []
    for (const item of items) {
      const task = readTask(item)
      if (task === undefined) return invalid(`${label} holds an item that is not a task text.`)
      if (task.isObject) count.objects++
      if (task.text !== undefined) texts.push(task.text)
    }
    if (texts.length === 0) count.dropped++
    else
      found.push({
        phase: typeof entry.phase === 'string' && !isBlank(entry.phase) ? entry.phase : undefined,
        items: texts,
      })
  }
  if (isMixed) return invalid(`"${name}" mixes task texts with nested phase entries in one phase.`)

  const used = new Set(given.filter(isPhase).map(({ phase }) => phase))
  const nameless = found.filter(({ phase }) => phase === undefined).length
  const phases = found.map(({ phase = unusedName(used), items }) => ({ phase, items }))
  const entries = (n: number) => (n === 1 ? 'ENTRY' : 'ENTRIES')
  if (count.promoted > 0) notes.push(`DECODED ${count.promoted} NESTED "${name}" PHASES TO TOP LEVEL.`)
  if (count.objects > 0) notes.push(`DECODED ${count.objects} "${name}" OBJECT ENTRIES AS TASK TEXT.`)
  if (count.strays > 0)
    notes.push(`IGNORED ${count.strays} STRAY "${name}" ${entries(count.strays)} BESIDE PHASES. PUT TASKS IN A PHASE'S items.`)
  if (count.dropped > 0) notes.push(`DROPPED ${count.dropped} EMPTY "${name}" ${count.dropped === 1 ? 'PHASE' : 'PHASES'}.`)
  if (nameless > 0) notes.push(`NAMED ${nameless} "${name}" ${entries(nameless)} WITHOUT phase: "${DEFAULT_PHASE}". PASS phase.`)
  return phases.length === 0
    ? { kind: 'taskless' }
    : { kind: 'phases', phases, texts: phases.flatMap(({ items }) => items) }
}

function unusedName(used: Set<unknown>): string {
  let name = DEFAULT_PHASE
  for (let n = 2; used.has(name); n++) name = `${DEFAULT_PHASE} ${n}`
  used.add(name)
  return name
}

type Call = {
  op?: Op
  opProblem?: string
  phase?: string
  phaseProblem?: string
  /** The targets that were sent as blank texts. */
  blank: { task: boolean; phase: boolean }
  task: Field
  items: Field
  list: Field
  /** Tasks sent under the name of the op, as in `{"append": ["a"]}`. */
  alias?: { name: 'init' | 'append'; value: Field }
  aliasProblem?: string
  notes: string[]
}

const isOp = (value: string): value is Op => (OPS as readonly string[]).includes(value)

function readCall(raw: Input): Call {
  const notes: string[] = []
  let input = raw
  // Some models send the whole call, or the quoted name of the op, as JSON text in "op".
  for (let op = typeof raw.op === 'string' ? parseJson(raw.op) : undefined; op !== undefined; ) {
    if (typeof op === 'string') notes.push('DECODED JSON "op" STRING. PASS op AS A PLAIN STRING.')
    else if (isTree(op)) notes.push('DECODED JSON "op" INTO ARGUMENTS. PASS FIELDS AS PLAIN ARGUMENTS.')
    else break
    const { op: _op, ...others } = input
    const sent = Object.fromEntries(Object.entries(others).filter(([, value]) => value !== undefined))
    input = typeof op === 'string' ? { ...others, op } : { ...(op as Input), ...sent }
    op = isTree(op) && typeof input.op === 'string' ? parseJson(input.op) : undefined
  }
  const task = readTaskField(input.task, notes)
  const items = readItemsField(input.items, 'items', notes)
  const list = isMissing(input.list) ? ABSENT : readPhases(input.list, 'list', notes)
  const [init, append] = (['init', 'append'] as const).map((name) => ({
    name,
    value: readItemsField(input[name], name, notes),
  }))
  const aliases = [init, append].flatMap((one) => (one && !['absent', 'empty'].includes(one.value.kind) ? [one] : []))
  const { op, phase } = input
  const call: Call = { task, items, list, notes, blank: { task: isBlank(input.task), phase: isBlank(phase) } }
  if (aliases.length === 2) call.aliasProblem = 'both "init" and "append" were supplied as items aliases.'
  else if (aliases[0] !== undefined) call.alias = aliases[0]
  if (!isMissing(phase)) {
    if (typeof phase === 'string') call.phase = phase
    else call.phaseProblem = '"phase" must be a string.'
  }
  if (isMissing(op)) return call
  if (typeof op !== 'string') return { ...call, opProblem: '"op" must be one of init, start, done, rm, drop, append, view.' }
  if (isOp(op)) return { ...call, op }
  const bare = op.replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, '')
  const fields = [task, items, list, ...[init, append].flatMap((one) => (one ? [one.value] : []))]
  const hasTarget =
    call.phase !== undefined ||
    ['empty', 'taskless'].includes(list.kind) ||
    fields.some((field) => textsOf(field).length > 0)
  if (isOp(bare) && (['init', 'append', 'view'].includes(bare) || hasTarget)) {
    notes.push(`DECODED "op" ${quoted(op)} AS ${bare}.`)
    return { ...call, op: bare }
  }
  return { ...call, opProblem: `Invalid "op" ${quoted(op)}: use init, start, done, rm, drop, append or view.` }
}

/** How alike two names must be to count as the same, and how far behind the best one a name still competes with it. */
const NEAR = 0.9
const MARGIN = 0.2
/** The least that still earns a suggestion. */
const HINT = 0.5

const ANSI = /\u001B\][\s\S]*?(?:\u0007|\u001B\\|\u009C)|[\u001B\u009B][[\]()#;?]*(?:\d{1,4}(?:[;:]\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]/g
export const withoutColor = (text: string): string => text.replace(ANSI, '')
const plain = (text: string): string => withoutColor(text).trim()

/** A name without the marks a printed list puts around it, which a model copies along. */
const bareName = (text: string): string =>
  plain(text)
    .replace(/^(?:[-*]\s+)?\[(?:\s|x|X|✓|•|×)\]\s+/, '')
    .replace(/\s+\[(?:pending|in_progress|completed|abandoned|cancelled)\](?:\s+\([^()]*\))?$/, '')
    .replace(/\s+\((?:in progress|dropped)\)$/, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()

function similarity(left: string, right: string): number {
  const [a, b] = [bareName(left), bareName(right)]
  if (!a || !b) return 0
  if (a === b) return 1
  return a.length < 2 || b.length < 2 ? 0 : likeness(a, b)
}

function suggest(names: readonly string[], query: string): string | undefined {
  const wanted = bareName(query)
  const score = (name: string) => {
    const bare = bareName(name)
    return bare && wanted && (bare.includes(wanted) || wanted.includes(bare)) ? 1 : similarity(name, query)
  }
  const best = Math.max(HINT, ...names.map(score))
  return names.find((name) => score(name) >= best)
}

/** The names that `query` may stand for when none is equal to it: one, several that are too close to tell, or none. */
function nearest(names: readonly string[], query: string): readonly string[] {
  const wanted = bareName(query)
  const same = names.filter((name) => wanted !== '' && bareName(name) === wanted)
  if (same.length > 0) return same
  const scores = names.map((name) => ({ name, score: similarity(name, query) })).sort((a, b) => b.score - a.score)
  const [best, second] = scores
  if (best === undefined || best.score < NEAR) return []
  if (second === undefined || second.score < NEAR) return [best.name]
  return names.filter((name) => best.score - similarity(name, query) < MARGIN)
}

type Problem = { problem: string; call?: Input }

/** The task that `text` names. `rm` takes no guess, and `start` none that would open a closed task again. */
function findTask(phases: readonly TodoPhase[], op: Op, text: string, notes: string[]): string | Problem {
  const all = phases.flatMap(({ phase, tasks }) => tasks.map((one) => ({ ...one, phase })))
  const exact = all.filter(({ task }) => plain(task) === plain(text))
  if (exact.length > 1)
    return {
      problem: `Task ${quoted(text)} is ambiguous: duplicate task text exists in phases ${listed(unique(exact.map(({ phase }) => phase)))}. Use /todo edit to make the task text unique.`,
    }
  if (exact[0] !== undefined) return exact[0].task
  const names = all.map(({ task }) => task)
  const near = op === 'rm' ? [] : nearest(op === 'start' ? all.filter(isOpen).map(({ task }) => task) : names, text)
  if (near.length > 1)
    return {
      problem: `Task ${quoted(text)} is close to several tasks (${listed(near)}); pass the exact text.`,
      call: { op, task: near[0] },
    }
  if (near[0] !== undefined) {
    notes.push(`MATCHED ${quoted(near[0])} (NEAR). COPY EXACT TEXT.`)
    return near[0]
  }
  const guess = suggest(names, text)
  const call = guess === undefined ? {} : { call: { op, task: guess } }
  if (/^task-\d+$/.test(text))
    return {
      problem: `Task ${quoted(text)} not found. Tasks are referenced by content, not by IDs: pass the task's full text from the previous result.`,
      ...call,
    }
  const hint = all.length === 0 ? ' (todo list is empty: was it replaced or not yet created?)' : ''
  const question = guess === undefined ? '' : ` Did you mean ${quoted(guess)}?`
  return { problem: `Task ${quoted(text)} not found${hint}.${question}`, ...call }
}

function findPhase(phases: readonly TodoPhase[], op: Op, name: string, notes: string[]): string {
  const names = phases.map(({ phase }) => phase)
  const exact = names.filter((one) => plain(one) === plain(name))
  if (exact.length > 1)
    throw refusal(`Phase ${quoted(name)} is ambiguous: duplicate phase names exist (${listed(exact)}). Use /todo edit to make the phase name unique.`)
  if (exact[0] !== undefined) return exact[0]
  const near = op === 'rm' ? [] : nearest(names, name)
  if (near.length > 1)
    throw refusal(`Phase ${quoted(name)} is close to several phases (${listed(near)}); pass the exact name.`, {
      op,
      phase: near[0],
    })
  if (near[0] !== undefined) {
    notes.push(`MATCHED PHASE ${quoted(near[0])} (NEAR). COPY EXACT NAME.`)
    return near[0]
  }
  const guess = suggest(names, name)
  if (guess === undefined) throw refusal(`Phase ${quoted(name)} not found.`)
  throw refusal(`Phase ${quoted(name)} not found. Did you mean ${quoted(guess)}?`, { op, phase: guess })
}

/** What a call asks for, with every name resolved. */
export type Command =
  | { op: 'view' }
  | { op: 'init' | 'append'; batches: readonly Batch[] }
  | { op: 'start' | 'done' | 'drop' | 'rm'; tasks?: readonly string[]; phase?: string }

function inferOp(phases: readonly TodoPhase[], call: Call): Op {
  const { list, items, task, alias, phase, phaseProblem, notes } = call
  const read = (op: Op): Op => {
    notes.push(`OP OMITTED: READ AS ${op}. PASS op.`)
    return op
  }
  if (call.aliasProblem !== undefined) throw refusal(`Missing "op" and ${call.aliasProblem}`)
  if (list.kind === 'invalid') throw refusal(list.reason)
  if (list.kind !== 'absent') return read('init')
  if (items.kind === 'phases')
    throw refusal('Missing "op": phased "items" can be an init list or phases to append; pass "op" explicitly.')
  if (alias !== undefined) return read(alias.name)
  for (const field of [task, items]) if (field.kind === 'invalid') throw refusal(field.reason)
  const texts = [...textsOf(task), ...textsOf(items)]
  if (texts.length > 0) {
    if (phase !== undefined || phaseProblem !== undefined) return read('append')
    if (tasksOf(phases).length === 0) return read('init')
    const names = tasksOf(phases).map((one) => one.task)
    const known = texts
      .map((text) => names.find((name) => plain(name) === plain(text)) ?? nearest(names, text)[0])
      .find((name) => name !== undefined)
    if (known === undefined) return read('append')
    throw refusal(
      'Missing "op": the task texts name existing tasks, so start, done and drop differ. Pass "op" explicitly.',
      { op: 'done', task: known },
    )
  }
  if (phase !== undefined)
    throw refusal('Missing "op": a "phase" target needs an explicit op (start, done, drop or rm).')
  if (phaseProblem !== undefined) throw refusal(phaseProblem)
  return read('view')
}

/** Phases with one name become one, and a task that is named twice stays where it stood first. */
function mergeBatches(batches: readonly Batch[], notes: string[], name: string): Batch[] {
  const merged = new Map<string, string[]>()
  const seen = new Set<string>()
  for (const { phase, items } of batches) {
    const kept = merged.get(phase) ?? []
    if (merged.has(phase)) notes.push(`MERGED DUPLICATE PHASE ${quoted(phase)} IN "${name}".`)
    merged.set(phase, kept)
    for (const task of items) {
      if (seen.has(task)) notes.push(`KEPT FIRST DUPLICATE TASK ${quoted(task)} IN "${name}".`)
      else kept.push(task)
      seen.add(task)
    }
  }
  return [...merged].flatMap(([phase, items]) => (items.length > 0 ? [{ phase, items }] : []))
}

function readInit(phases: readonly TodoPhase[], call: Call): Command {
  const { list, items, task, phase, phaseProblem, alias, aliasProblem, notes } = call
  const { name = 'alias', value = ABSENT } = alias ?? {}
  if (list.kind === 'invalid') throw refusal(list.reason)
  if (aliasProblem !== undefined) throw refusal(`"init" got ${aliasProblem}`)
  if (name === 'append' && textsOf(value).length > 0)
    throw refusal('"op" is init but the "append" items alias was supplied; use one shape.')
  const strays = (...fields: [string, boolean][]) =>
    fields.flatMap(([field, isSent]) => (isSent ? [field] : [])).join(', ')
  const hasTask = textsOf(task).length > 0
  const hasAlias = textsOf(value).length > 0
  if (list.kind === 'phases') {
    const hasItems = textsOf(items).length > 0
    const extra = strays(['task', hasTask], ['phase', phase !== undefined], ['items', hasItems], [name, hasAlias])
    if (extra !== '') notes.push(`IGNORED STRAY ${extra} ON init: USED "list". PASS "list" ONLY.`)
    return { op: 'init', batches: mergeBatches(list.phases, notes, 'list') }
  }
  for (const field of [items, task, value]) if (field.kind === 'invalid') throw refusal(field.reason)
  if (phaseProblem !== undefined) throw refusal(phaseProblem)
  if (hasAlias && (items.kind === 'phases' || (items.kind === 'texts' && value.kind === 'texts')))
    throw refusal('"init" received tasks in both "items" and an items alias; use one.')
  if (items.kind === 'phases') {
    if (hasTask) notes.push('IGNORED STRAY task ON init: USED "items" PHASES.')
    notes.push('READ "items" PHASE RECORDS AS PHASES. PASS "list".')
    return { op: 'init', batches: mergeBatches(items.phases, notes, 'items') }
  }
  if (value.kind === 'phases') {
    if (hasTask) notes.push(`IGNORED STRAY task ON init: USED "${name}" ALIAS.`)
    notes.push(`"${name}" READ AS PHASES ALIAS. PASS "list".`)
    return { op: 'init', batches: mergeBatches(value.phases, notes, 'alias') }
  }
  const flat = flatOf(items) ?? flatOf(value) ?? flatOf(task)
  if (flat === undefined) {
    if (list.kind === 'empty') return { op: 'init', batches: [] }
    if (list.kind === 'taskless')
      throw refusal('"list" has no tasks. Pass at least one task in "items" or put tasks in "list".')
    if (phase !== undefined) throw refusal('"init" got only "phase"; pass a non-empty "list" or tasks in "items"/"task".')
    throw refusal('init needs a non-empty "list" or at least one task in "items" or "task".')
  }
  if (list.kind === 'empty') notes.push('IGNORED EMPTY "list" PAD.')
  const source = items.kind === 'texts' ? 'items' : value.kind === 'texts' ? name : 'task'
  if (source !== 'items' && source !== 'task') notes.push(`"${source}" READ AS ITEMS ALIAS. PASS "items".`)
  if (source !== 'task' && hasTask) notes.push(`IGNORED STRAY task ON init: USED "${source}". PASS "${source}" ONLY.`)
  if (source === 'task') {
    if (tasksOf(phases).some(isOpen))
      throw refusal(
        '"init" with only "task" needs a list with no open task; open tasks remain. Pass a non-empty "list" or "items" to replace the list, or append the task.',
        { op: 'append', ...(phase === undefined ? {} : { phase }), items: flat },
      )
    notes.push('"task" READ AS LIST. PASS "list".')
  }
  return { op: 'init', batches: [{ phase: phase ?? DEFAULT_PHASE, items: unique(flat) }] }
}

function readAppend(phases: readonly TodoPhase[], call: Call): Command {
  const { list, items, task, phase, phaseProblem, alias, aliasProblem, notes } = call
  const { name = 'alias', value = ABSENT } = alias ?? {}
  if (aliasProblem !== undefined) throw refusal(`"append" got ${aliasProblem}`)
  for (const field of [list, items, task, value]) if (field.kind === 'invalid') throw refusal(field.reason)
  if (name === 'init' && textsOf(value).length > 0)
    throw refusal('"op" is append but the "init" items alias was supplied; use one shape.')
  if (phaseProblem !== undefined) throw refusal(phaseProblem)
  const named = phasesOf(list) ?? phasesOf(items) ?? phasesOf(value)
  if (named !== undefined) {
    const fields = [['items', items], ['task', task], [name, value]] as const
    const flat = fields.flatMap(([field, { kind }]) => (kind === 'texts' ? [field] : []))
    if (flat.length > 0)
      throw refusal(`"append" got both a phased list and flat tasks from ${flat.join(', ')}; use one shape.`)
    if (list.kind === 'phases') notes.push('"list" READ AS PHASES FOR append. PASS "items".')
    else if (items.kind === 'phases') notes.push('READ "items" PHASE RECORDS AS PHASES.')
    else notes.push(`"${name}" READ AS PHASES ALIAS. PASS "items".`)
    if (phase !== undefined) notes.push('IGNORED STRAY phase ON append: USED "list". PASS "list" ONLY.')
    return { op: 'append', batches: named }
  }
  if (items.kind === 'texts' && value.kind === 'texts')
    throw refusal('"append" received tasks in both "items" and an items alias; use one.')
  const flat = flatOf(items) ?? flatOf(value) ?? flatOf(task)
  if (flat === undefined)
    throw refusal(
      `append needs at least one task in "items", "list" or "task"; got none${phase === undefined ? '' : ' ("phase" alone adds nothing)'}.`,
    )
  if (items.kind !== 'texts')
    notes.push(value.kind === 'texts' ? `"${name}" READ AS ITEMS ALIAS. PASS "items".` : '"task" READ AS ITEMS. PASS "items".')
  else if (task.kind === 'texts') notes.push('IGNORED STRAY task ON append: USED "items". PASS "items" ONLY.')
  const current = currentTask(phases)
  const at = phases.find(({ tasks }) => current !== undefined && tasks.includes(current)) ?? phases.at(-1)
  return { op: 'append', batches: [{ phase: phase ?? at?.phase ?? DEFAULT_PHASE, items: flat }] }
}

function targetTexts(call: Call, op: Op): string[] {
  const { task, items, list, alias, phase, phaseProblem, notes } = call
  const others = ([['items', items], ['list', list], [alias?.name ?? 'alias', alias?.value ?? ABSENT]] as const).filter(
    ([, field]) => textsOf(field).length > 0,
  )
  const names = others.map(([name]) => name)
  const isTask = textsOf(task).length > 0
  const used = isTask ? 'task' : names.join(', ')
  const strays = [...(phase === undefined && phaseProblem === undefined ? [] : ['phase']), ...(isTask ? names : [])]
  if (used === '') return []
  if (strays.length > 0) notes.push(`IGNORED STRAY ${strays.join(', ')} ON ${op}: USED ${used}. PASS ${used} ONLY.`)
  if (isTask) return unique(textsOf(task))
  for (const name of names) notes.push(`"${name}" READ AS TASKS. PASS "task".`)
  return unique(others.flatMap(([, field]) => textsOf(field)))
}

function readTargets(phases: readonly TodoPhase[], op: 'start' | 'done' | 'drop' | 'rm', call: Call): Command {
  const { phase, phaseProblem, blank, notes } = call
  const texts = targetTexts(call, op)
  const [first] = texts
  if (op === 'start' && first === undefined)
    throw refusal(
      phase === undefined && phaseProblem === undefined
        ? 'start needs one task text in "task".'
        : 'start takes one task; "phase" alone cannot start a task. Pass the task text in "task".',
    )
  if (op === 'start' && first !== undefined && texts.length > 1) {
    const exact = tasksOf(phases).filter(({ task }) => plain(task) === plain(first))
    throw refusal(
      `start takes exactly one task; the call names ${texts.length} tasks.`,
      exact.length === 1 ? { op, task: exact[0]?.task } : undefined,
    )
  }
  if (first !== undefined) {
    const found = texts.map((text) => findTask(phases, op, text, notes))
    const problems = found.filter((one) => typeof one !== 'string')
    const tasks = unique(found.filter((one) => typeof one === 'string'))
    if (problems.length === 0) return { op, tasks }
    const usable = tasks[0] === undefined ? undefined : { op, task: tasks[0] }
    throw refusal(problems.map(({ problem }) => problem).join(' '), problems.find((one) => one.call)?.call ?? usable)
  }
  if (phaseProblem !== undefined) throw refusal(phaseProblem)
  if (phase !== undefined) return { op, phase: findPhase(phases, op, phase, notes) }
  if (op === 'rm') {
    // One blank target is a target the model failed to fill. Both blank is how some clients pad a call without one.
    if (blank.task === blank.phase) return { op }
    throw refusal(
      `rm got a blank "${blank.task ? 'task' : 'phase'}" and no other target; nothing was removed. Name the task or phase to remove, or send rm with no target to clear the whole list.`,
    )
  }
  const current = currentTask(phases)
  if (current === undefined)
    throw refusal(`No open task for ${op}: every task is completed, dropped or removed. Pass an exact task in "task" or a "phase".`)
  return { op, tasks: [current.task] }
}

/** Applies what a call asks for. The list that was passed stays as it is. */
export function applyCommand(before: readonly TodoPhase[], command: Command): TodoPhase[] {
  const copy = () => before.map(({ phase, tasks }): TodoPhase => ({ phase, tasks: tasks.map((task) => ({ ...task })) }))
  const phases = command.op === 'init' ? [] : copy()
  if (command.op === 'view') return phases
  if ('batches' in command) {
    const known = new Set(tasksOf(phases).map(({ task }) => task))
    let isChanged = false
    for (const { phase, items } of command.batches) {
      const fresh = unique(items).filter((task) => !known.has(task))
      if (fresh.length === 0) continue
      isChanged = true
      let target = phases.find((one) => one.phase === phase)
      if (target === undefined) phases.push((target = { phase, tasks: [] }))
      for (const task of fresh) target.tasks.push({ task, status: 'pending' })
      for (const task of fresh) known.add(task)
    }
    if (isChanged) settle(phases)
    return phases
  }
  const { op, tasks, phase } = command
  const isChosen = (task: Task, at: TodoPhase) =>
    tasks?.includes(task.task) ?? (phase === undefined || at === phases.find((one) => one.phase === phase))
  if (op === 'rm') for (const at of phases) at.tasks = at.tasks.filter((task) => !isChosen(task, at))
  else {
    const status: TodoStatus = ({ start: 'in_progress', done: 'completed', drop: 'dropped' } as const)[op]
    const chosen = phases.flatMap((at) => at.tasks.filter((task) => isChosen(task, at)))
    if (op === 'start') for (const task of tasksOf(phases)) if (task.status === 'in_progress') task.status = 'pending'
    for (const task of op === 'start' ? chosen.slice(0, 1) : chosen) task.status = status
  }
  settle(phases)
  return phases
}

/** Applies one call of the `todo` tool to a list. Throws the refusal the model reads. */
export function changeTodos(before: readonly TodoPhase[], input: Input): Change {
  const call = readCall(input)
  if (call.opProblem !== undefined) throw refusal(call.opProblem)
  // What reading a field noted comes before what the op makes of it.
  const op = call.op ?? inferOp(before, call)
  const command: Command =
    op === 'view'
      ? { op }
      : op === 'init'
        ? readInit(before, call)
        : op === 'append'
          ? readAppend(before, call)
          : readTargets(before, op, call)
  return { op, phases: applyCommand(before, command), notes: unique(call.notes) }
}
