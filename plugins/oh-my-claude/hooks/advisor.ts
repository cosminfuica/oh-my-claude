import type { EngineInterface, SessionStartInput } from 'claude-code'
import { git, parseNumstat } from './changes'
import { onboardedAt } from './onboarding'
import { errorText, readText, STATE_DIR } from './shared'

const DAY = 86_400_000
const COOLDOWN = 7 * DAY
const EXTENSIONS =
  'ts tsx js jsx py go rs java kt swift rb php c cpp cs scala lua ex exs zig dart'.split(' ').map((ext) => `*.${ext}`)
const EXCLUDED = new Set(
  'node_modules .git dist build vendor .next __pycache__ .venv target coverage third_party'.split(' '),
)

/** What init-deep wrote about the state it described. */
type Snapshot = { commitSha: string; timestamp: number }
export type Drift = { commits: number; touchedRatio: number; churnRatio: number; days: number }

/** Source lines per file, from `git grep --count -z`: `path NUL count`, one per line. */
export function parseLineCounts(output: string): Map<string, number> {
  return new Map([...output.matchAll(/([^\0]+)\0(\d+)\n/g)].map(([, path = '', count]) => [path, Number(count)]))
}

export function candidateFolders(lineCounts: ReadonlyMap<string, number>): string[] {
  const folders = new Map<string, { files: number; lines: number }>()
  for (const [path, count] of lineCounts) {
    const parts = path.split('/').slice(0, -1)
    if (parts.length < 1 || parts.length > 3 || parts.some((part) => EXCLUDED.has(part))) continue
    const { files, lines } = folders.get(parts.join('/')) ?? { files: 0, lines: 0 }
    folders.set(parts.join('/'), { files: files + 1, lines: lines + count })
  }
  return [...folders].filter(([, { files, lines }]) => files >= 8 || lines >= 500).map(([folder]) => folder)
}

export function driftReason({ commits, touchedRatio, churnRatio, days }: Drift): string | undefined {
  const percent = (ratio: number) => `${Math.round(ratio * 100)}%`
  const since = 'since the AGENTS.md files were written'
  if (commits >= 30 && touchedRatio >= 0.15)
    return `${commits} commits touched ${percent(touchedRatio)} of the files ${since}`
  if (churnRatio >= 0.25) return `${percent(churnRatio)} of the source lines changed ${since}`
  if (days >= 90) return `the AGENTS.md files were written ${Math.floor(days)} days ago`
  return undefined
}

/** Reads the snapshot. It lies in the project, so a value git would take for an option is refused. */
export function parseSnapshot(text: string): Snapshot | undefined {
  try {
    const { commitSha, timestamp } = JSON.parse(text)
    if (/^[0-9a-f]{7,64}$/.test(commitSha) && typeof timestamp === 'number') return { commitSha, timestamp }
  } catch {}
  return undefined
}

async function countLines($: EngineInterface, root: string): Promise<Map<string, number>> {
  const args = ['grep', '--untracked', '--count', '-I', '-z', '-e', '', '--', ...EXTENSIONS]
  return parseLineCounts((await git($, root, args)) ?? '')
}

/** A CLAUDE.md counts like an AGENTS.md, since Claude Code reads either. */
async function coverageReason($: EngineInterface, root: string): Promise<string | undefined> {
  const folders = candidateFolders(await countLines($, root))
  const documented = new Map<string, Promise<boolean>>()
  const isDocumented = (folder: string): Promise<boolean> => {
    const known = documented.get(folder)
    if (known !== undefined) return known
    const files = ['AGENTS.md', 'CLAUDE.md'].map((name) => $.fs.exists(`${root}/${folder}${folder && '/'}${name}`))
    const checked = Promise.all(files).then((found) => found.includes(true))
    documented.set(folder, checked)
    return checked
  }
  const covered = await Promise.all(
    folders.map(async (folder) => {
      const parts = folder.split('/')
      const parents = ['', ...parts.map((_, i) => parts.slice(0, i + 1).join('/'))]
      return (await Promise.all(parents.map(isDocumented))).includes(true)
    }),
  )
  const missing = covered.filter((isCovered) => !isCovered).length
  if (folders.length === 0 || missing / folders.length < 0.5) return undefined
  return `${missing} of ${folders.length} source folders have no AGENTS.md`
}

async function staleReason($: EngineInterface, root: string, text: string): Promise<string | undefined> {
  const snapshot = parseSnapshot(text)
  const mismatch = `${STATE_DIR}/init-deep.json does not fit this repository`
  if (snapshot === undefined || (await git($, root, ['cat-file', '-t', snapshot.commitSha]))?.trim() !== 'commit')
    return mismatch
  const own = [':(exclude,glob)**/AGENTS.md', `:(exclude)${STATE_DIR}/init-deep.json`]
  const [commits, numstat, tracked, lineCounts, now] = await Promise.all([
    git($, root, ['rev-list', '--count', `${snapshot.commitSha}..HEAD`]),
    git($, root, ['diff', '--numstat', '-z', '--find-renames', snapshot.commitSha, 'HEAD', '--', '.', ...own]),
    git($, root, ['ls-files', '-z']),
    countLines($, root),
    $.clock.now(),
  ])
  const changed = [...parseNumstat(numstat ?? '').values()]
  const churn = changed.reduce((sum, { added, removed }) => sum + added + removed, 0)
  const lines = [...lineCounts.values()].reduce((sum, count) => sum + count, 0)
  return driftReason({
    commits: Number(commits ?? 0),
    touchedRatio: changed.length / Math.max(1, (tracked ?? '').split('\0').length - 1),
    churnRatio: churn / Math.max(1, lines),
    days: (now - snapshot.timestamp) / DAY,
  })
}

async function advise($: EngineInterface): Promise<void> {
  const cwd = await $.session.cwd()
  const [root, head] = ((await git($, cwd, ['rev-parse', '--show-toplevel', 'HEAD'])) ?? '').split('\n')
  if (!root || !head) return
  // Worktrees share the main checkout's record.
  const key = `init_deep:${(await $.session.repo())?.root ?? root}`
  const last = (await $.store.get(key)) as { head: string; at: number } | undefined
  const now = await $.clock.now()
  if (last !== undefined && (last.head === head || now < last.at + COOLDOWN)) return

  const snapshot = await readText($, `${root}/${STATE_DIR}/init-deep.json`)
  const reason = await (snapshot === undefined ? coverageReason($, root) : staleReason($, root, snapshot))
  if (reason === undefined) return
  await $.store.set(key, { head, at: now })
  $.ui.log(
    `Init-deep: ${reason}. Run /init-deep to write them. ` +
      `To stop this advice, add "init-deep-advisor" to disabled_components in ${STATE_DIR}/settings.jsonc ` +
      'for this project, or in ~/.claude/oh-my-claude/settings.jsonc for all.',
  )
}

/** Measures after the first screen. */
export async function advisorStart($: EngineInterface, e: SessionStartInput): Promise<void> {
  if (!e.isInteractive) return
  // The first session belongs to the tour, which carries this proposal itself.
  const onboarded = await onboardedAt($)
  if (onboarded === undefined || onboarded > (await $.session.usage()).startedAt) return
  $.clock.after(0, () => {
    advise($).catch((error) => $.ui.log(`init-deep-advisor: ${errorText(error)}`, { to: 'debug' }))
  })
}
