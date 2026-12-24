import type { EngineInterface } from 'claude-code'
import { configHome } from './config'
import { matchesGlob } from './globs'
import { claudeFolder, readText, sha256, STATE_DIR } from './shared'

type RuleText = {
  /** Applies to all work, not only to files that fit `globs`. */
  isAlways: boolean
  globs: string[]
  body: string
}

export type Rule = RuleText & {
  path: string
  /** Relative to the project, or the full path of one of the person's own rules. */
  name: string
  source: string
  /** The folder the rule was written for. The person's own rules have none. */
  scope?: string
  /** Stands for the text, so that a copy, a link or another worktree brings no text twice. */
  key: string
  /** Why this plugin never sends the file. */
  problem?: string
}

type RuleFile = { path: string; stamp: string; problem?: string }

/** What Claude Code does not read itself, the most important first. */
const RULE_FOLDERS = [`${STATE_DIR}/rules`, '.claude/rules', '.cursor/rules', '.github/instructions']
const ALWAYS_FILES = ['.github/copilot-instructions.md', 'AGENTS.override.md']
const SKIPPED_FOLDERS = ['node_modules', '.git', 'dist', 'build', '.turbo', '.next', 'coverage']
/** Bounds for a project that comes from a stranger. */
const MAX_DEPTH = 10
/** Rule files and folders looked at below one rule folder. */
const MAX_FILES = 500
const MAX_BYTES = 65_536

/** Files read before, by path. An unchanged file is not read again at every tool call. */
const known = new Map<string, { stamp: string; rule: RuleText & { key: string } }>()

const isInside = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`)

const isRuleName = (name: string): boolean => /\.mdc?$/.test(name)

const loadsNatively = (path: string): boolean => /\/\.claude\/rules\/.*\.md$|\/CLAUDE(?:\.local)?\.md$/.test(path)

export const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/'))

export const relativeTo = (folder: string, path: string): string =>
  path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : path

/** The folder and every folder above it, the nearest first. */
function upFrom(folder: string): string[] {
  const names = folder.split('/')
  return names.slice(1).map((_, i) => names.slice(0, names.length - i).join('/'))
}

/** Reads the keys Cursor, Copilot, Claude Code and omo use. Their values are often not valid YAML. */
export function parseRule(text: string): RuleText {
  const head = /^\uFEFF?---\r?\n([\s\S]*?\r?\n)?---\r?(?:\n|$)/.exec(text)
  if (head === null) return { isAlways: false, globs: [], body: text }
  const globs: string[] = []
  let isAlways = false
  let isGlobs = false
  for (const line of (head[1] ?? '').split(/\r?\n/)) {
    const [, key, value] = /^(\w+)\s*:(.*)$/.exec(line) ?? []
    if (key !== undefined) isGlobs = ['globs', 'paths', 'applyTo'].includes(key)
    if (key === 'alwaysApply') isAlways = /^\s*true\b/.test(value ?? '')
    const list = value ?? /^\s*-\s+(.*)$/.exec(line)?.[1]
    if (!isGlobs || list === undefined) continue
    const items = list.replace(/(^|\s)#.*$/, '').trim().replace(/^\[(.*)\]$/, '$1')
    // A comma inside `{ts,tsx}` belongs to the pattern.
    for (const item of items.split(/,(?![^{}]*\})/)) {
      const glob = item.trim().replace(/^["']|["']$/g, '')
      if (glob !== '') globs.push(glob)
    }
  }
  return { isAlways, globs, body: text.slice(head[0].length) }
}

export async function readRule($: EngineInterface, path: string): Promise<(RuleText & { key: string }) | undefined> {
  const text = await $.fs.read(path, { length: MAX_BYTES }).catch(() => undefined)
  if (text === undefined) return undefined
  const rule = parseRule(text)
  return { ...rule, key: await sha256(rule.body.trim()) }
}

/** The rule files at or below a path. Links are followed while they stay inside `boundary`. */
async function ruleFilesAt(
  $: EngineInterface,
  path: string,
  boundary: string | undefined,
  seen: Set<string>,
  depth = 0,
): Promise<RuleFile[]> {
  const at = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (at?.realPath === undefined || seen.has(at.realPath) || (at.kind === 'file' && !isRuleName(path))) return []
  const stamp = `${at.size}:${at.mtimeMs}`
  if (boundary !== undefined && !isInside(at.realPath, boundary))
    return [{ path, stamp, problem: 'Rule file resolves outside project root' }]
  seen.add(at.realPath)
  const native = { problem: 'Claude Code loads it itself' }
  if (at.kind === 'file') return [{ path, stamp, ...(loadsNatively(at.realPath) && native) }]
  if (depth > MAX_DEPTH) return []
  const files: RuleFile[] = []
  const entries = await $.fs.list(path).catch(() => [])
  for (const { name, kind, size, mtimeMs } of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (files.length + seen.size > MAX_FILES) break
    if (kind !== 'file' && !SKIPPED_FOLDERS.includes(name))
      files.push(...(await ruleFilesAt($, `${path}/${name}`, boundary, seen, depth + 1)))
    if (kind === 'file' && isRuleName(name))
      files.push({
        path: `${path}/${name}`,
        stamp: `${size}:${mtimeMs}`,
        ...(loadsNatively(`${at.realPath}/${name}`) && native),
      })
  }
  return files
}

/** Every rule file for work in `folder`: the project's up to `root`, the nearest first, then the person's own. */
export async function findRules($: EngineInterface, folder: string, root: string | undefined): Promise<Rule[]> {
  const scopes = root === undefined ? [] : upFrom(folder).filter((at) => isInside(at, root))
  const places: { source: string; at: string; scope?: string }[] = scopes.flatMap((scope) =>
    [...RULE_FOLDERS, ...ALWAYS_FILES].map((source) => ({ source, at: `${scope}/${source}`, scope })),
  )
  places.push({ source: '~/.claude/oh-my-claude/rules', at: `${await configHome($)}/rules` })
  places.push({ source: '~/.claude/rules', at: `${await claudeFolder($)}/rules` })
  const found = await Promise.all(
    places.map(async ({ source, at, scope }) => {
      const files = await ruleFilesAt($, at, scope && root, new Set())
      // Claude Code reads its own rule folders, but only the files that end in `.md`.
      const rest = source.endsWith('.claude/rules') ? files.filter(({ path }) => path.endsWith('.mdc')) : files
      return Promise.all(
        rest.map(async ({ path, stamp, problem }): Promise<Rule> => {
          const place = { path, name: scope && root ? relativeTo(root, path) : path, source, ...(scope && { scope }) }
          const none = { isAlways: false, globs: [], body: '', key: '' }
          if (problem) return { ...place, ...none, problem }
          const before = known.get(path)
          const rule = before?.stamp === stamp ? before.rule : await readRule($, path)
          if (rule === undefined) return { ...place, ...none, problem: 'Unable to read rule file' }
          known.set(path, { stamp, rule })
          return { ...place, ...rule, isAlways: rule.isAlways || ALWAYS_FILES.includes(source) }
        }),
      )
    }),
  )
  return found.flat()
}

/** The nearest repository or worktree around a folder. A home folder kept in git does not count. */
async function repositoryAt($: EngineInterface, folder: string): Promise<string | undefined> {
  const home = await $.env.get('HOME')
  for (const at of upFrom(folder)) {
    if (at === home) return undefined
    if (await $.fs.exists(`${at}/.git`).catch(() => false)) return at
  }
  return undefined
}

/** The `.git` folder that a checkout and its worktrees share. */
async function sharedGitFolder($: EngineInterface, repository: string): Promise<string | undefined> {
  const link = await readText($, `${repository}/.git`)
  return link === undefined ? `${repository}/.git` : /^gitdir: (.*)\/worktrees\/[^/\n]+\s*$/.exec(link)?.[1]
}

export async function sessionProject($: EngineInterface): Promise<{ start: string; root: string }> {
  const given = await $.session.root()
  const start = (await $.fs.stat(given, { resolve: true }).catch(() => undefined))?.realPath ?? given
  return { start, root: (await repositoryAt($, start)) ?? start }
}

/**
 * The root of the project a file belongs to: a worktree of the session's repository, or the session's project for all
 * that lies in it, submodules included. A file from elsewhere brings no rules: they could be a stranger's.
 */
export async function projectOf($: EngineInterface, path: string, root: string): Promise<string | undefined> {
  const repository = await repositoryAt($, folderOf(path))
  if (repository === undefined || repository === root) return isInside(path, root) ? root : undefined
  const shared = await sharedGitFolder($, repository)
  if (shared !== undefined && shared === (await sharedGitFolder($, root))) return repository
  return isInside(repository, root) ? root : undefined
}

/** Whether a file fits one of the rule's globs and none of those that start with `!`. */
export function fitsRule({ globs, scope }: Rule, path: string, root: string | undefined): boolean {
  const bases = [root, scope, folderOf(path)].flatMap((from) => (from ? relativeTo(from, path) : []))
  const fits = (glob: string): boolean => bases.some((base) => matchesGlob(glob, base))
  return (
    globs.some((glob) => !glob.startsWith('!') && fits(glob)) &&
    !globs.some((glob) => glob.startsWith('!') && fits(glob.slice(1)))
  )
}
