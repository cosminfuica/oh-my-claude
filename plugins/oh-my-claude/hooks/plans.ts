import type { EngineInterface } from 'claude-code'
import { isTree, readText, STATE_DIR, textIfThere } from './shared'

export type Checklist = { completed: number; remaining: number; total: number; next?: string }

/** A plan this session works on. `signature` changes with every checked box and every update of the work. */
export type PlanRun = { name: string; path: string; worktree?: string; checklist: Checklist; signature: string }

/** This session's unfinished ulw-loop: the goal that comes next, and a signature that changes with every commit. */
export type LoopRun = { next: string; signature: string }

type Tree = Record<string, unknown>
type Work = { id: string; tree: Tree }

const STALE_AFTER_MS = 6 * 60 * 60 * 1000

const HEADING = /^#{1,2}(?:[ \t]+|$)/
const ROWS_HEADING = /^##[ \t]+(?:(TODOs)|Final Verification Wave)(?:[ \t]+#+)?[ \t]*$/i
const ROW = /^- \[([ xX~])\] (.+)$/
const LOOSE_ROW = /^[-*][ \t]*\[[ \t]*([xX~]?)[ \t]*\][ \t]+(.+)$/
const TODO_LABEL = /^(?:[1-9]\d*|T[1-9]\d*(?:\.[1-9]\d*[a-z]?)?)(?:\.[ \t]+|[ \t]+(?:[-\u2014][ \t]+)?).+$/i
const FINAL_LABEL = /^[FH][1-9]\d*(?:\.[1-9]\d*[a-z]?)?(?:\.[ \t]+|[ \t]+(?:[-\u2014][ \t]+)?).+$/i

const asText = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)
const asTrees = (value: unknown): Tree[] => (Array.isArray(value) ? value.filter(isTree) : [])
const isAbsolute = (path: string): boolean => /^(?:[\\/]|[A-Za-z]:[\\/])/.test(path)
const under = (folder: string, path: string): string => (isAbsolute(path) ? path : `${folder}/${path}`)

function parseTree(text: string | undefined): Tree | undefined {
  try {
    const value: unknown = JSON.parse(text ?? '')
    return isTree(value) ? value : undefined
  } catch {
    return undefined
  }
}

function withoutFences(markdown: string): string[] {
  let fence = ''
  return markdown.split(/\r?\n/).filter((line) => {
    const [, run = '', rest = ''] = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(line) ?? []
    if (fence !== '') {
      if (run.startsWith(fence) && rest.trim() === '') fence = ''
      return false
    }
    if (run === '' || (run.startsWith('`') && rest.includes('`'))) return true
    fence = run
    return false
  })
}

/** Counts a plan's top-level checkboxes. `[~]` is in the total, but neither done nor open. */
export function planChecklist(markdown: string): Checklist {
  const lines = withoutFences(markdown)
  const labelled: RegExpExecArray[] = []
  let label: RegExp | undefined
  let hasRowsHeading = false
  let hasOtherRows = false
  for (const line of lines) {
    if (HEADING.test(line)) {
      const heading = ROWS_HEADING.exec(line)
      label = heading === null ? undefined : heading[1] === undefined ? FINAL_LABEL : TODO_LABEL
      hasRowsHeading ||= heading !== null
    } else if (label === undefined) {
      hasOtherRows ||= LOOSE_ROW.test(line)
    } else {
      const row = ROW.exec(line)
      if (row !== null && label.test(row[2] ?? '')) labelled.push(row)
    }
  }
  // A plan written by hand can keep its rows under other headings. It must not look empty.
  const rows =
    hasRowsHeading && (labelled.length > 0 || !hasOtherRows)
      ? labelled
      : lines.map((line) => LOOSE_ROW.exec(line)).filter((row) => row !== null)
  const open = rows.filter(([, mark = '']) => mark.trim() === '')
  return {
    completed: rows.filter(([, mark = '']) => mark.toLowerCase() === 'x').length,
    remaining: open.length,
    total: rows.length,
    next: open[0]?.[2],
  }
}

const boulderPath = (root: string): string => `${root}/${STATE_DIR}/boulder.json`

/** The plan state file, or undefined when there is none or it is not JSON. */
async function readBoulder($: EngineInterface, root: string): Promise<Tree | undefined> {
  return parseTree(await readText($, boulderPath(root)))
}

/** The works that name a plan. A file from before the `works` map holds its one work at the root. */
function worksOf(state: Tree): Work[] {
  const works = isTree(state.works) ? Object.entries(state.works) : [['', state] as const]
  return works.flatMap(([id, tree]) => (isTree(tree) && asText(tree.active_plan) ? [{ id, tree }] : []))
}

const sessionsOf = ({ tree }: Work): string[] =>
  Array.isArray(tree.session_ids) ? tree.session_ids.filter((id) => typeof id === 'string') : []

/** omo rewrites an id whose prefix it does not know as `opencode:<id>`. */
const isOwn = (work: Work, session: string): boolean =>
  sessionsOf(work).some((id) => id.replace(/^opencode:/, '') === `claude:${session}`)

const touchedAt = ({ tree }: Work): string => asText(tree.updated_at) ?? asText(tree.started_at) ?? ''

async function planPath($: EngineInterface, root: string, { tree }: Work): Promise<string> {
  const plan = under(root, asText(tree.active_plan) ?? '')
  const worktree = asText(tree.worktree_path)?.trim()
  if (!worktree || !plan.startsWith(`${root}/`)) return plan
  const copy = `${under(root, worktree)}${plan.slice(root.length)}`
  return (await $.fs.exists(copy)) ? copy : plan
}

export async function findPlan($: EngineInterface, root: string, session: string): Promise<PlanRun | undefined> {
  const work = worksOf((await readBoulder($, root)) ?? {})
    .filter((one) => isOwn(one, session))
    .sort((a, b) => (Date.parse(touchedAt(b)) || 0) - (Date.parse(touchedAt(a)) || 0))[0]
  if (work === undefined || (work.tree.status !== 'active' && work.tree.status !== 'paused')) return undefined
  const path = await planPath($, root, work)
  const checklist = planChecklist((await readText($, path)) ?? '')
  if (checklist.total === 0) return undefined
  return {
    name: asText(work.tree.plan_name) ?? path,
    path,
    worktree: asText(work.tree.worktree_path),
    checklist,
    signature: `plan:${work.id}:${touchedAt(work)}:${checklist.completed}/${checklist.total}`,
  }
}

/**
 * Changes works in the plan state file and leaves every field the change does not name as it is.
 * Answers the names of the changed plans. Nothing to change writes nothing.
 */
async function changeWorks(
  $: EngineInterface,
  root: string,
  state: Tree,
  works: readonly Work[],
  change: Tree,
): Promise<string[]> {
  if (works.length === 0) return []
  const changed = Object.fromEntries(works.map(({ id, tree }) => [id, { ...tree, ...change }]))
  const next: Tree = isTree(state.works) ? { ...state, works: { ...state.works, ...changed } } : { ...state, ...change }
  // The root repeats the active work for older readers.
  if (works.some(({ id }) => id === state.active_work_id)) next.status = change.status
  const path = boulderPath(root)
  await $.fs.write(`${path}.tmp`, `${JSON.stringify(next, null, 2)}\n`)
  await $.fs.rename(`${path}.tmp`, path)
  return works.map(({ id, tree }) => asText(tree.plan_name) ?? id)
}

export async function pauseWorks($: EngineInterface, root: string, session: string): Promise<string[]> {
  const state = (await readBoulder($, root)) ?? {}
  const active = worksOf(state).filter((work) => work.tree.status === 'active' && isOwn(work, session))
  return changeWorks($, root, state, active, { status: 'paused' })
}

/** Pauses works that a dead session left active: nothing recorded and no transcript written for six hours. */
export async function pauseStaleWorks($: EngineInterface, root: string): Promise<void> {
  const state = (await readBoulder($, root)) ?? {}
  const now = await $.clock.now()
  const isOld = (at: number) => !(now - at < STALE_AFTER_MS)
  const quiet = worksOf(state).filter(
    ({ tree }) =>
      tree.status === 'active' &&
      isOld(Date.parse(asText(tree.updated_at) ?? '')) &&
      isOld(Date.parse(asText(tree.started_at) ?? '')),
  )
  if (quiet.length === 0) return
  const transcripts = (await $.session.info()).transcriptPath.replace(/[^\\/]*$/, '')
  const stale: Work[] = []
  for (const work of quiet) {
    const files = sessionsOf(work).map((id) => `${transcripts}${id.replace(/^.*:/, '')}.jsonl`)
    const stats = await Promise.all(files.map((file) => $.fs.stat(file).catch(() => undefined)))
    if (stats.every((stat) => stat === undefined || isOld(stat.mtimeMs))) stale.push(work)
  }
  await changeWorks($, root, state, stale, { status: 'paused', stale_since: new Date(now).toISOString() })
}

const loopsPath = (root: string): string => `${root}/${STATE_DIR}/ulw-loop`

const isUnfinishedLoop = (plan: Tree): boolean =>
  !isTree(plan.aggregateCompletion) || plan.aggregateCompletion.status !== 'complete'

const isOpenGoal = (goal: Tree): boolean => {
  if (goal.steeringStatus === 'superseded' || goal.steeringStatus === 'blocked') return false
  if (goal.status !== 'pending' && goal.status !== 'in_progress') return false
  const criteria = asTrees(goal.successCriteria)
  return criteria.length === 0 || criteria.some(({ status }) => status !== 'pass')
}

export async function findLoop($: EngineInterface, root: string, session: string): Promise<LoopRun | undefined> {
  const plan = parseTree(await readText($, `${loopsPath(root)}/${session}/goals.json`))
  if (plan === undefined || !isUnfinishedLoop(plan)) return undefined
  const open = asTrees(plan.goals).filter(isOpenGoal)
  const next = open.find(({ id }) => id === plan.activeGoalId) ?? open[0]
  if (next === undefined) return undefined
  const title = (asText(next.title) ?? '').replace(/\s+/g, ' ').trim()
  return { next: `${next.id} - ${title}`, signature: `loop:${plan.revision}:${plan.updatedAt}` }
}

/** Every text in which an unfinished plan or loop names its evidence. Throws when one of them cannot be read. */
export async function evidenceInUse($: EngineInterface, root: string): Promise<string> {
  const texts: string[] = []
  const state: unknown = JSON.parse((await textIfThere($, boulderPath(root))) || '{}')
  const ledger = ((await textIfThere($, `${root}/${STATE_DIR}/ulw-execute/ledger.jsonl`)) ?? '').split('\n')
  for (const work of worksOf(isTree(state) ? state : {})) {
    if (work.tree.status === 'completed' || work.tree.status === 'abandoned') continue
    const name = asText(work.tree.plan_name) ?? ''
    texts.push((await textIfThere($, await planPath($, root, work))) ?? '', ...ledger.filter((line) => line.includes(name)))
  }
  const loops = (await $.fs.exists(loopsPath(root))) ? await $.fs.list(loopsPath(root)) : []
  for (const { name, kind } of loops) {
    if (kind !== 'dir') continue
    const text = (await textIfThere($, `${loopsPath(root)}/${name}/goals.json`)) ?? ''
    if (isUnfinishedLoop(parseTree(text) ?? {})) texts.push(`evidence/ulw/${name}`, text)
  }
  return texts.join('\n')
}
