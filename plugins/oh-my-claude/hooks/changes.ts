import type { EngineInterface } from 'claude-code'
import type { PanelFile } from '../types'

/** Lines added and removed per path. */
export type Deltas = Map<string, { added: number; removed: number }>

/** Reads `git status --porcelain=v1 -z`: `XY path`, and for a rename the old path as the next field. */
export function parseStatus(output: string): PanelFile[] {
  const fields = output.split('\0')
  const files: PanelFile[] = []
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i] ?? ''
    if (field.length < 4) continue
    const xy = field.slice(0, 2)
    if (/[RC]/.test(xy)) i++
    files.push({ xy, path: field.slice(3) })
  }
  return files
}

/** Reads `git diff --numstat -z`: `added removed path`, or for a rename an empty path and then old and new. */
export function parseNumstat(output: string): Deltas {
  const fields = output.split('\0')
  const deltas: Deltas = new Map()
  for (let i = 0; i < fields.length; i++) {
    const [, added = '', removed = '', path = ''] = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(fields[i] ?? '') ?? []
    if (added === '') continue
    const name = path || fields[(i += 2)]
    // Git writes `-` for a binary file.
    if (name) deltas.set(name, { added: Number(added) || 0, removed: Number(removed) || 0 })
  }
  return deltas
}

/** Runs git in `cwd` without taking the index lock. Undefined when it fails. */
export async function git($: EngineInterface, cwd: string, args: readonly string[]): Promise<string | undefined> {
  const ran = await $.process
    .run(['git', '--no-optional-locks', ...args], { cwd, timeoutMs: 5000 })
    .catch(() => undefined)
  return ran?.exitCode === 0 ? ran.stdout : undefined
}

/** What differs from the last commit, staged or not. Undefined outside a git repository. */
export async function readChanges($: EngineInterface, cwd: string): Promise<PanelFile[] | undefined> {
  const [status, unstaged, staged] = await Promise.all([
    git($, cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=normal']),
    git($, cwd, ['diff', '--numstat', '-z']),
    git($, cwd, ['diff', '--cached', '--numstat', '-z']),
  ])
  if (status === undefined) return undefined
  const sides = [parseNumstat(unstaged ?? ''), parseNumstat(staged ?? '')]
  return parseStatus(status).map((file) => {
    const counts = sides.flatMap((side) => side.get(file.path) ?? [])
    if (counts.length === 0) return file
    const total = (key: 'added' | 'removed') => counts.reduce((sum, count) => sum + count[key], 0)
    return { ...file, added: total('added'), removed: total('removed') }
  })
}
