import type {
  CommandRunInput,
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  PromptSubmitInput,
  TurnCompleteInput,
} from 'claude-code'
import { update } from 'claude-code'
import type { Config } from './config'
import {
  evidenceInUse,
  findLoop,
  findPlan,
  type LoopRun,
  pauseStaleWorks,
  pauseWorks,
  type PlanRun,
} from './plans'
import { forApp, setGoal } from './goal'
import { errorText, isHuman, STATE_DIR } from './shared'
import { dropTurn, isBusy, isOwed, mayContinue, type NextTurn } from './turns'

export const CONTINUATION_COMMANDS: readonly CommandSpec[] = [
  {
    name: 'stop-continuation',
    description: 'Stop all continuation mechanisms (plan, ulw-loop, goal, todo) for this session',
    immediate: true,
  },
]

const STATE = { plugin: 'oh-my-claude', key: 'continuation' } as const
const GOAL = { plugin: 'oh-my-claude', key: 'goal' } as const
const FRESH = { stopped: false, count: 0, signature: null }
const LIMIT = 8
const DAY_MS = 86_400_000

export const loopCommand = (pluginRoot: string, session: string): string =>
  `node "${pluginRoot}/scripts/ulw-loop.mjs" "${session}"`

const PLAN_REMINDER = `<oh-my-claude-ulw-execute>
An active ulw-execute work plan is present in this working directory.
Before continuing, read \`${STATE_DIR}/boulder.json\` and the active plan file to determine what remains; use the ledger and plan as the source of truth.
Continue the current work with evidence-bound execution; do not start unrelated work until every top-level checkbox is \`- [x]\`.
</oh-my-claude-ulw-execute>`

const loopReminder = (command: string): string => `<oh-my-claude-ulw-loop>
An active ulw-loop run is present in this working directory.
Before continuing, run \`${command} status\`.
Use the returned plan plus its structured nextActions, and the existing ${STATE_DIR}/ulw-loop ledger, as the source of truth.
Continue the current ulw-loop story with evidence-bound execution; do not start unrelated work until the active run is complete or checkpointed.
</oh-my-claude-ulw-loop>`

function planTurn({ name, path, worktree, checklist }: PlanRun, root: string, session: string): NextTurn {
  const { completed, remaining, total, next = 'none (final gate pending)' } = checklist
  const finalGate =
    remaining === 0
      ? '\nAll top-level checkboxes are complete. Run the Final Verification Wave and mark the boulder work completed.'
      : ''
  return {
    shown: `Continue the work plan \`${name}\`: ${remaining} of ${total} checkboxes open, next: ${next}`,
    hidden: `<oh-my-claude-ulw-execute-continuation>
You are mid-flight on a ulw-execute work plan; this turn is an automatic continuation. Do NOT ask whether to continue: the contract is auto-continue until every top-level checkbox is \`- [x]\`.

# State

- Plan: \`${name}\`
- Plan file: \`${path}\`
- Boulder state: \`${root}/${STATE_DIR}/boulder.json\`
- Remaining top-level checkboxes: ${remaining} of ${total}
- [Status: ${completed}/${total}, next: ${next}]
- Ledger: \`${root}/${STATE_DIR}/ulw-execute/ledger.jsonl\`
- Your session id in boulder.json: claude:${session}${worktree ? `\n- Worktree: \`${worktree}\` (all edits, tests, and commands run inside this directory)` : ''}

# What to do this turn

1. Read the plan file AND the ledger first: they are the only sources of truth for what remains and what evidence exists; do not trust your memory of prior turns.
2. When the remaining count is \`0\`, skip checkbox execution and perform the Final gate now. Otherwise, pick the FIRST unchecked top-level checkbox in \`## TODOs\` or \`## Final Verification Wave\`.${finalGate}
3. Apply the checkbox's tier and verify with real-surface evidence. Decompose and dispatch sub-tasks in parallel via the \`Agent\` tool when safe.
4. Honor the delivery mode recorded in the goal/ledger at session start: \`--make-pr\` finishes through the task-owned worktree and an opened PR, then hands off with the PR URL; \`--ship\` keeps working until that PR is MERGED, then removes the worktree and syncs \`${STATE_DIR}/\` state back.
5. After verification, apply the checkbox, append a durable evidence record to the ledger, and continue.
</oh-my-claude-ulw-execute-continuation>`,
  }
}

function loopTurn({ next }: LoopRun, command: string): NextTurn {
  return {
    shown: `Continue the active ulw-loop run, next goal: ${next}`,
    hidden: `Continue the active ulw-loop run.
The ulw-loop run in this session still has unfinished goals (next: ${next}).
1. Run \`${command} status\` to reload the plan, the active incomplete goals, the structured nextActions and currentAttemptDir.
2. Continue the active goal's remaining success criteria, recording evidence with \`recordEvidence\`.
3. Run \`checkpoint\` when the goal's criteria are proven; a complete checkpoint prints the next goal instruction.
Keep working until the run is complete or safely checkpointed. If the loop is genuinely blocked on the user, checkpoint the goal as blocked with the reason instead.`,
  }
}

export async function continuationStart($: EngineInterface, config: Config): Promise<void> {
  const days = config.evidence.retention_days
  if (days <= 0) return
  $.clock.after(0, () => {
    void sweepEvidence($, days).catch((error) =>
      $.ui.log(`evidence retention skipped: ${errorText(error)}`, { to: 'debug' }),
    )
  })
}

/**
 * Each folder of the evidence folder ages as one, and each session's inside `ulw`. Links are never followed. The home
 * folder and what holds it is no project. What an unfinished plan or loop names stays.
 */
async function sweepEvidence($: EngineInterface, days: number): Promise<void> {
  const root = await $.session.root()
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
  const [realRoot, realHome] = await Promise.all([root, home ?? root].map((path) => $.fs.stat(path, { resolve: true })))
  if (`${realHome?.realPath}/`.startsWith(`${realRoot?.realPath?.replace(/\/$/, '')}/`)) return
  const folder = `${root}/${STATE_DIR}/evidence`
  for (const path of [`${root}/${STATE_DIR}`, folder]) {
    const stat = await $.fs.stat(path).catch(() => undefined)
    if (stat === undefined || stat.isLink || stat.kind !== 'dir') return
  }
  const names = await folderNames($, folder)
  const sessions = names.includes('ulw') ? await folderNames($, `${folder}/ulw`) : []
  const inUse = await evidenceInUse($, root)
  const cutoff = (await $.clock.now()) - days * DAY_MS
  for (const unit of [...names.filter((name) => name !== 'ulw'), ...sessions.map((name) => `ulw/${name}`)]) {
    if (inUse.includes(`evidence/${unit}`)) continue
    const shown = `${STATE_DIR}/evidence/${unit}`
    try {
      if ((await newestChange($, `${folder}/${unit}`)) >= cutoff) continue
      await removeTree($, `${folder}/${unit}`)
      $.ui.log(`evidence retention removed ${shown} (older than ${days} days)`, { to: 'debug' })
    } catch (error) {
      $.ui.log(`evidence retention could not remove ${shown}: ${errorText(error)}`, { to: 'debug' })
    }
  }
}

async function folderNames($: EngineInterface, path: string): Promise<string[]> {
  return (await $.fs.list(path)).filter(({ kind }) => kind === 'dir').map(({ name }) => name)
}

async function newestChange($: EngineInterface, folder: string): Promise<number> {
  let newest = (await $.fs.stat(folder)).mtimeMs
  for (const { name, kind, mtimeMs } of await $.fs.list(folder))
    newest = Math.max(newest, kind === 'dir' ? await newestChange($, `${folder}/${name}`) : mtimeMs)
  return newest
}

async function removeTree($: EngineInterface, folder: string): Promise<void> {
  for (const { name, kind } of await $.fs.list(folder))
    await (kind === 'dir' ? removeTree($, `${folder}/${name}`) : $.fs.remove(`${folder}/${name}`))
  await $.fs.remove(folder)
}

/** Applies `OMO_ULW_LOOP_STEER: {json}` or `omo.ulw-loop.steer: {json}` to this session's loop. Answers upstream's result line. */
async function steerLoop($: EngineInterface, prompt: string, root: string): Promise<string[]> {
  const [, json] = /(?:^|\s)(?:OMO_ULW_LOOP_STEER|omo\.ulw-loop\.steer):\s*([\s\S]+)$/.exec(prompt) ?? []
  if (json === undefined) return []
  let proposal: unknown
  try {
    proposal = JSON.parse(json)
  } catch {
    return []
  }
  if (typeof proposal !== 'object' || proposal === null) return []
  const args = JSON.stringify({ source: 'user_prompt_submit', ...proposal })
  const program = `${$.plugin.root}/scripts/ulw-loop.mjs`
  const { stdout } = await $.process.run(['node', program, await $.session.id(), 'steer', args], { cwd: root })
  const { result } = JSON.parse(stdout) as {
    result?: { accepted: boolean; deduped: boolean; audit: { kind: string; source: string }; rejectedReasons: string[] }
  }
  if (result === undefined) return []
  const { accepted, deduped, audit, rejectedReasons } = result
  const status = accepted ? 'accepted' : 'rejected'
  const reasons = accepted ? {} : { reasons: rejectedReasons }
  return [JSON.stringify({ status, kind: audit.kind, source: audit.source, deduped, ...reasons })]
}

export async function continuationPrompt($: EngineInterface, e: PromptSubmitInput): Promise<string[]> {
  if (!isHuman(e.origin)) return []
  const { stopped } = (await $.state.get(STATE)).value ?? FRESH
  const isRunCommand = /(?:^|:)ulw-(?:execute|loop)$/.test(e.command?.name ?? '')
  await $.state.set(STATE, { ...FRESH, stopped: stopped && !isRunCommand }, { lasts: 'transcript' })
  const root = await $.session.root()
  const session = await $.session.id()
  await pauseStaleWorks($, root)
  const notes = await steerLoop($, e.text, root)
  // Only a prompt typed over a running turn needs the reminder. An idle one may well start something else.
  if (e.turnId === undefined || (stopped && !isRunCommand)) return notes
  if ((await findPlan($, root, session)) !== undefined) notes.push(PLAN_REMINDER)
  if ((await findLoop($, root, session)) !== undefined) notes.push(loopReminder(loopCommand($.plugin.root, session)))
  return notes
}

/** The last turn of a plan or loop, and how often the person had interrupted when it was decided. */
let given: { turn: NextTurn | undefined; at: number } | undefined

/** `now` is how often the person had interrupted as this turn ended. */
export async function continuationTurnEnd(
  $: EngineInterface,
  e: TurnCompleteInput,
  now: number,
): Promise<NextTurn | undefined> {
  if (!(await mayContinue($, e, false))) return undefined
  const { count, signature: last } = (await $.state.get(STATE)).value ?? FRESH
  const root = await $.session.root()
  const session = await $.session.id()
  // A plan that did not move still outranks the loop.
  const plan = await findPlan($, root, session)
  const loop = plan === undefined ? await findLoop($, root, session) : undefined
  const signature = (plan ?? loop)?.signature
  if (signature === undefined) return undefined
  const isWaiting = isOwed(given?.turn)
  // A turn that moved nothing is the last one, but not when it still waits, the person cut it short or it gave way to them.
  const isSame = signature === last && given?.at === now
  if (!isWaiting && (count >= LIMIT || isSame)) return undefined
  const turns = isWaiting ? count : count + 1
  // Not over a stop that has come meanwhile.
  await update($, STATE, (kept = FRESH) => ({ ...kept, count: turns, signature }), { lasts: 'transcript' })
  const turn = plan ? planTurn(plan, root, session) : loop && loopTurn(loop, loopCommand($.plugin.root, session))
  given = { turn, at: now }
  return turn
}

export async function continuationCompacted($: EngineInterface): Promise<string[]> {
  if ((await $.state.get(STATE)).value?.stopped) return []
  const root = await $.session.root()
  const session = await $.session.id()
  const plan = await findPlan($, root, session)
  if (plan !== undefined) {
    const { path, checklist } = plan
    return [
      `Active ulw-execute plan: \`${path}\`, ${checklist.remaining} of ${checklist.total} top-level checkboxes open, next: ${checklist.next ?? 'none (final gate pending)'}. Read it and \`${root}/${STATE_DIR}/ulw-execute/ledger.jsonl\` before you go on.`,
    ]
  }
  const loop = await findLoop($, root, session)
  if (loop === undefined) return []
  return [
    `Active ulw-loop run, next goal: ${loop.next}. Run \`${loopCommand($.plugin.root, session)} status\` before you go on.`,
  ]
}

/** From now on nothing goes on by itself. */
export async function switchOff($: EngineInterface): Promise<void> {
  await $.state.set(STATE, { ...FRESH, stopped: true }, { lasts: 'transcript' })
}

export async function stopContinuation($: EngineInterface, hasGoals = true): Promise<string> {
  dropTurn()
  await switchOff($)
  let unsaved = ''
  // Where the disk takes no note of it, what runs still has to end.
  const works = await pauseWorks($, await $.session.root(), await $.session.id()).catch((error) => {
    unsaved = ` The plan could not be paused: ${errorText(error)}.`
    return []
  })
  const paused = works.map((name) => `plan \`${name}\``)
  const goal = hasGoals ? (await $.state.get(GOAL)).value : undefined
  if (goal?.status === 'active') {
    await setGoal($, 'paused', 'stopped with /stop-continuation')
    paused.push('the goal')
  }
  const what = paused.length > 0 ? ` Paused: ${paused.join(', ')}. Nothing was deleted.` : ''
  const again = goal && goal.status !== 'complete' ? '/ulw-execute, /ulw-loop or /goal resume' : '/ulw-execute or /ulw-loop'
  return forApp(
    $,
    `Automatic continuation is off for this session.${what}${unsaved} Run ${again} to switch it on again. ` +
      `A goal set with Claude Code's own /goal goes on until /goal clear.`,
  )
}

export async function continuationCommand(
  $: EngineInterface,
  _e: CommandRunInput,
  { disabled_components: off }: Config,
): Promise<CommandRunResult> {
  const text = await stopContinuation($, !off.includes('goal'))
  // Claude Code shows the answer of a command only once the running turn is over.
  if (isBusy()) $.ui.toast('Automatic continuation is off for this session.', { place: 'bar' })
  return {
    text,
    context: ['The user switched automatic continuation off for this session with /stop-continuation.'],
    isTextDisplayOnly: true,
  }
}
