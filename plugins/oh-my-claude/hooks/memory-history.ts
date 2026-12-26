import type { EngineInterface, ProcessRunResult } from 'claude-code'
import { configHome } from './config'
import { redact, scanCredentials } from './memory-secrets'
import { projectKey } from './memory-store'
import { errorText, readText } from './shared'

/** Who made a change: the model, the person through a command, a background agent, or something outside this plugin. */
export type Writer = 'memory-tool' | 'human-command' | 'reflection' | 'dream' | 'external'

export type Commit = { subject: string; writer: Writer; turn?: number; only?: string }

/** A copy of the notes that a background run works on: its files, and the folder where git keeps its state. */
export type Copy = { files: string; state: string }

type GitOptions = { stdin?: string; copy?: Copy; author?: string }

export async function historyFolder($: EngineInterface, folder: string): Promise<string> {
  return `${await configHome($)}/memory-history/${projectKey(folder)}`
}

/**
 * Runs git on a memory folder's history, or on a run's copy of it. Every git call of the memory is built here. Both
 * folders are named in full and the environment starts empty, so git looks for no repository, and no setting, ignore
 * file, hook or name of the person's own git takes part.
 */
export async function git(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  { stdin, copy, author = 'oh-my-claude' }: GitOptions = {},
): Promise<ProcessRunResult> {
  const { files, state } = copy ?? { files: folder, state: await historyFolder($, folder) }
  const environment = [
    `PATH=${(await $.env.get('PATH')) ?? '/usr/bin:/bin'}`,
    'GIT_CONFIG_NOSYSTEM=1',
    'GIT_ATTR_NOSYSTEM=1',
    'GIT_LITERAL_PATHSPECS=1',
    'GIT_OPTIONAL_LOCKS=0',
    ...['AUTHOR', 'COMMITTER'].flatMap((who) => [
      `GIT_${who}_NAME=${author}`,
      `GIT_${who}_EMAIL=memory@oh-my-claude.local`,
    ]),
  ]
  const settings = ['core.hooksPath=/dev/null', 'commit.gpgsign=false', 'gc.autoDetach=false', 'core.quotePath=false']
  const place = [`--git-dir=${state}`, `--work-tree=${files}`]
  return $.process.run(
    ['env', '-i', ...environment, 'git', ...settings.flatMap((one) => ['-c', one]), ...place, ...args],
    { cwd: files, ...(stdin === undefined ? {} : { stdin }) },
  )
}

/**
 * Runs git and answers what it printed. Throws git's own words when it fails. Call it in turn: one git at a time writes
 * a history, so a lock file older than a minute was left by one that died.
 */
export async function gitText(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  options: GitOptions = {},
): Promise<string> {
  let ran = await git($, folder, args, options)
  const lock = /Unable to create '([^\n]+\.lock)': File exists/.exec(ran.stderr)?.[1]
  if (lock !== undefined) {
    const { mtimeMs } = await $.fs.stat(lock).catch(() => ({ mtimeMs: 0 }))
    if ((await $.clock.now()) - mtimeMs > DEAD_MS) {
      await $.process.run(['rm', '-f', '--', lock])
      ran = await git($, folder, args, options)
    }
  }
  if (ran.exitCode !== 0) throw new Error(`git ${args[0]}: ${redact(ran.stderr.trim() || ran.stdout.trim())}`)
  return ran.stdout
}

/** Why a file may not be saved in memory, or nothing. Text the file already held is not held against the change. */
export function secretRefusal(path: string, text: string, before = ''): string | undefined {
  const inName = scanCredentials(path)[0]
  if (inName) return `memory: refused: ${redact(path)} is a secret-like file name (${inName.class})`
  const found = scanCredentials(text).find(({ start, end }) => !before.includes(text.slice(start, end)))
  return found && `memory: refused: ${path} contains secret-like content (${found.class}); remove it and retry`
}

export async function hasHistory($: EngineInterface, folder: string): Promise<boolean> {
  return $.fs.exists(`${await historyFolder($, folder)}/HEAD`)
}

export async function ensureHistory($: EngineInterface, folder: string): Promise<void> {
  if (await hasHistory($, folder)) return
  await $.process.run(['mkdir', '-p', folder, await historyFolder($, folder)])
  await gitText($, folder, ['init', '--quiet', '--initial-branch=main', '--template='])
}

/** Paths of files that differ from the last commit, those that an ignore file in the folder names included. */
export async function changedFiles($: EngineInterface, folder: string, copy?: Copy): Promise<string[]> {
  const args = ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all', '--ignored']
  const status = await gitText($, folder, args, copy && { copy })
  return status.split('\0').flatMap((line) => (line === '' ? [] : [line.slice(3)]))
}

/** Paths of notes that differ from the last commit. After a commit these are the ones that may not be saved. */
export async function changedNotes($: EngineInterface, folder: string): Promise<string[]> {
  return (await changedFiles($, folder)).filter((path) => path.endsWith('.md'))
}

const WAIT_MS = 5000
/** Work on a history takes a second or two. A turn or lock file older than this was left by a session that died. */
const DEAD_MS = 60_000

/** The store is one file for all sessions, and a call gives up on its lock within a second. So it gets a few tries. */
export const whenFree = <T>(call: () => Promise<T>, tries = 5): Promise<T> =>
  tries === 1 ? call() : call().catch(() => whenFree(call, tries - 1))

/** Waits until no other session writes this history. Answers the turn's version, which ends it. */
async function takeTurn($: EngineInterface, key: string): Promise<number> {
  const until = (await $.clock.now()) + WAIT_MS
  for (;;) {
    const now = await $.clock.now()
    const { value, version } = await whenFree(() => $.store.get(key, { isVersioned: true }))
    if (typeof value !== 'number' || now - value > DEAD_MS) {
      const taken = await whenFree(() => $.store.set(key, now, { ifVersion: version }))
      if (taken.isSet) return taken.version
    }
    if (now >= until) throw new Error('another session is writing this memory; try again')
    await $.clock.sleep(50)
  }
}

let queue: Promise<unknown> = Promise.resolve()

/**
 * Runs `work` when nothing else writes a history: neither this session nor another one. `work` must not call this
 * again, it would wait for itself.
 */
export function inTurn<T>($: EngineInterface, folder: string, work: () => Promise<T>): Promise<T> {
  const done = queue.then(async () => {
    const key = `memory_turn:${projectKey(folder)}`
    const version = await takeTurn($, key)
    try {
      return await work()
    } finally {
      // The work is done, and a turn that nobody gives back ends by itself after DEAD_MS.
      await whenFree(() => $.store.delete(key, { ifVersion: version })).catch((error) =>
        $.ui.log(`memory: the turn stays taken: ${errorText(error)}`, { to: 'debug' }),
      )
    }
  })
  queue = done.catch(() => undefined)
  return done
}

/**
 * Commits the notes that changed and answers the commit's short id, or nothing when there was nothing to save. Notes
 * that hold a secret stay out of the history.
 */
export async function saveHistory($: EngineInterface, folder: string, commit: Commit): Promise<string | undefined> {
  return inTurn($, folder, () => commitNotes($, folder, commit))
}

export async function trailers($: EngineInterface, writer: Writer, turn?: number): Promise<string> {
  const lines = [`Omc-Writer: ${writer}`, `Omc-Session: ${await $.session.id()}`]
  return [...lines, ...(turn === undefined ? [] : [`Omc-Turn: ${turn}`])].join('\n')
}

/** Why a changed note stays out of the history, or nothing. Only a note that is gone may pass without a look at it. */
async function saveRefusal($: EngineInterface, folder: string, path: string): Promise<string | undefined> {
  const found = await $.fs.stat(`${folder}/${path}`).catch(errorText)
  if (typeof found === 'string' && found.endsWith('ENOENT')) return secretRefusal(path, '')
  const text = typeof found === 'string' || found.isLink ? undefined : await readText($, `${folder}/${path}`)
  if (text !== undefined) return secretRefusal(path, text)
  return `memory: not saved: ${redact(path)} is a link or could not be read, so nothing checked it`
}

/** `saveHistory` without the wait. For work that is already in turn. */
export async function commitNotes(
  $: EngineInterface,
  folder: string,
  { subject, writer, turn, only }: Commit,
): Promise<string | undefined> {
  await ensureHistory($, folder)
  const changed = (await changedNotes($, folder)).filter((path) => only === undefined || path === only)
  const refused = await Promise.all(changed.map((path) => saveRefusal($, folder, path)))
  for (const text of refused) if (text !== undefined) $.ui.log(text, { to: 'debug' })
  const paths = changed.filter((_, i) => refused[i] === undefined)
  if (paths.length === 0) return undefined
  await gitText($, folder, ['add', '--all', '--force', '--', ...paths])
  await gitText($, folder, ['commit', '--quiet', '--file=-', '--', ...paths], {
    stdin: `${subject}\n\n${await trailers($, writer, turn)}\n`,
    ...(writer === 'human-command' ? { author: 'Human' } : {}),
  })
  return (await gitText($, folder, ['rev-parse', '--short=7', 'HEAD'])).trim()
}

/** `adoptChanges` without the wait. For work that is already in turn. */
export async function adoptNotes($: EngineInterface, folder: string): Promise<string | undefined> {
  const isNew = !(await hasHistory($, folder))
  if (isNew && (await $.fs.list(folder).catch(() => [])).length === 0) return undefined
  const subject = isNew ? 'chore: initialize local memory' : 'chore(memory): adopt external edit'
  return commitNotes($, folder, { subject, writer: 'external' })
}

/** Commits what changed outside this plugin, so the next commit holds its own change alone. */
export async function adoptChanges($: EngineInterface, folder: string): Promise<string | undefined> {
  return inTurn($, folder, () => adoptNotes($, folder))
}
