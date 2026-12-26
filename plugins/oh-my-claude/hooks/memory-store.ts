import type { EngineInterface } from 'claude-code'
import type { Config } from './config'
import { claudeFolder, readText, textIfThere } from './shared'

/** One file of the auto memory folder. `path` is relative to the folder. */
export type Note = { path: string; description: string; body: string; hasFrontmatter: boolean }

export const INDEX = 'MEMORY.md'
export const AGREEMENTS = 'agreements.md'
/** How the plugin's own index line for them begins. */
export const AGREEMENTS_LINE = `- [Agreements](${AGREEMENTS}) — standing agreements with your person`

/** True for every spelling of the agreements file that a disk which ignores case takes for it, `ſ` for `s` included. */
export const isAgreements = (path: string): boolean => path.toUpperCase().toLowerCase() === AGREEMENTS

/** Claude Code's folder name for a path: other characters become dashes, and a long name ends in a hash. */
export function folderName(path: string): string {
  const name = path.replace(/[^a-zA-Z0-9]/g, '-')
  if (name.length <= 200) return name
  let hash = 0
  for (let i = 0; i < path.length; i += 1) hash = (hash * 31 + path.charCodeAt(i)) | 0
  return `${name.slice(0, 200)}-${Math.abs(hash).toString(36)}`
}

/** Where Claude Code keeps transcripts and memory, one folder per project. */
export async function projectsFolder($: EngineInterface): Promise<string> {
  return `${await claudeFolder($)}/projects`
}

function normalizePath(path: string): string {
  const parts: string[] = []
  for (const part of path.split('/'))
    if (part === '..') parts.pop()
    else if (part !== '' && part !== '.') parts.push(part)
  return `/${parts.join('/')}`
}

/** A folder that a setting or variable names. Claude Code ignores a relative one and the root, so this does too. */
const namedFolder = (name: unknown): string | undefined =>
  typeof name === 'string' && name.startsWith('/') && normalizePath(name).length > 2 ? normalizePath(name) : undefined

/** The names that `CLAUDE_CODE_PROJECT_DIR_NAME` may give the project's folder. */
const PROJECT_NAME = /^(?!(?:con|prn|aux|nul|com\d|lpt\d)$)[\w-]{1,64}$/i

/**
 * This project's auto memory folder, or nothing when auto memory or this component is off. The rules are those that
 * Claude Code 2.1.358 was seen to follow.
 * shortcut: memories moved to the Claude account are not seen, upgrade when mods can read them.
 */
export async function memoryFolder($: EngineInterface, config: Config): Promise<string | undefined> {
  if (!config.memory.enabled || config.disabled_components.includes('memory')) return undefined
  const off = (await $.env.get('CLAUDE_CODE_DISABLE_AUTO_MEMORY')) ?? ''
  if (/^(?:1|true|yes|on)$/i.test(off)) return undefined
  const isForced = /^(?:0|false|no|off)$/i.test(off)
  if (!isForced && (await $.settings.read({ key: 'autoMemoryEnabled' })) === false) return undefined
  const moved = namedFolder(await $.env.get('CLAUDE_COWORK_MEMORY_PATH_OVERRIDE'))
  if (moved !== undefined) return moved
  const chosen = await $.settings.read({ key: 'autoMemoryDirectory' })
  const home = await $.env.get('HOME')
  const below = typeof chosen === 'string' && chosen.startsWith('~/') ? normalizePath(`${home}/${chosen.slice(2)}`) : ''
  const named = below.startsWith(`${home}/`) ? below : namedFolder(chosen)
  if (named !== undefined) return named
  const project = folderName((await $.session.repo())?.root ?? (await $.session.root()))
  const remote = namedFolder(await $.env.get('CLAUDE_CODE_REMOTE_MEMORY_DIR'))
  if (remote !== undefined) return `${remote}/projects/${project}/memory`
  const name = ((await $.env.get('CLAUDE_CONFIG_DIR')) && (await $.env.get('CLAUDE_CODE_PROJECT_DIR_NAME'))) || ''
  return `${await projectsFolder($)}/${PROJECT_NAME.test(name) ? name : project}/memory`
}

export const projectKey = (folder: string): string =>
  /\/projects\/([^/]+)\/memory$/.exec(folder)?.[1] ?? folderName(folder)

/** The path inside `folder` that `path` leads to, links resolved, or nothing when it is elsewhere. */
export async function pathInside($: EngineInterface, folder: string, path: string): Promise<string | undefined> {
  const plain = normalizePath(path.startsWith('/') ? path : `${await $.session.cwd()}/${path}`)
  if (plain.startsWith(`${folder}/`)) return plain.slice(folder.length + 1)
  const real = async (one: string) => (await $.fs.stat(one, { resolve: true }).catch(() => undefined))?.realPath
  const [home, parent] = await Promise.all([real(folder), real(plain.slice(0, plain.lastIndexOf('/')) || '/')])
  const target = (await real(plain)) ?? `${parent ?? ''}${plain.slice(plain.lastIndexOf('/'))}`
  return home !== undefined && target.startsWith(`${home}/`) ? target.slice(home.length + 1) : undefined
}

/** Reads one key of a note's frontmatter, `metadata` keys included. */
export function frontmatterValue(text: string, key: string): string | undefined {
  const block = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1]
  const lines = block?.split(/\r?\n/) ?? []
  const at = lines.findIndex((line) => line.trimStart().startsWith(`${key}:`))
  if (at < 0) return undefined
  const own = lines[at] ?? ''
  const value = own.slice(own.indexOf(':') + 1).trim()
  if (value !== '' && !/^[>|][+-]?$/.test(value)) return value.replace(/^(["'])([\s\S]*)\1$/, '$2')
  const rest = lines.slice(at + 1)
  const depth = (line: string) => line.search(/\S|$/)
  // A list may stand as deep as its key.
  const end = rest.findIndex((line) => depth(line) <= depth(own) && !line.trimStart().startsWith('- '))
  return (end < 0 ? rest : rest.slice(0, end)).map((line) => line.trim()).join(' ')
}

export function parseNote(path: string, text: string): Note {
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').trim()
  const description = frontmatterValue(text, 'description')
  return {
    path,
    description: description ?? (body.split('\n', 1)[0] ?? '').replace(/^#+\s*/, ''),
    body,
    hasFrontmatter: description !== undefined && description !== '',
  }
}

const parsed = new Map<string, { stamp: string; note: Note }>()

/** Every Markdown note of a memory folder but its index. A folder that is missing holds none. */
export async function readNotes($: EngineInterface, folder: string, below = ''): Promise<Note[]> {
  const entries = await $.fs.list(`${folder}/${below}`).catch(() => [])
  const found = await Promise.all(
    entries.map(async ({ name, kind, isLink, mtimeMs, size }) => {
      const path = below + name
      if (kind === 'dir') return name.startsWith('.') ? [] : readNotes($, folder, `${path}/`)
      if ((kind !== 'file' && !isLink) || !name.endsWith('.md') || path === INDEX) return []
      const stamp = `${mtimeMs}:${size}`
      // A listing does not tell when the file that a link leads to changed.
      const known = isLink ? undefined : parsed.get(`${folder}/${path}`)
      if (known?.stamp === stamp) return [known.note]
      const text = await readText($, `${folder}/${path}`)
      if (text === undefined) return []
      const note = parseNote(path, text)
      parsed.set(`${folder}/${path}`, { stamp, note })
      return [note]
    }),
  )
  return found.flat()
}

export const pointsTo = (text: string, file: string): boolean => text.includes(`](${file})`)

/** A list line of the index with this file as its only link. An agreement may hold more of them. */
const isEntryOf = (line: string, file: string): boolean =>
  (file === AGREEMENTS && line.startsWith(AGREEMENTS_LINE)) ||
  (pointsTo(line, file) && /^[-*] \[[^\]]*\]\([^)]*\)(?!.*\]\()/.test(line))

/** Puts one line for `file` into the index, in place of its entry. What else names the file is the person's own text. */
export async function pointTo($: EngineInterface, folder: string, file: string, line: string): Promise<void> {
  const before = (await textIfThere($, `${folder}/${INDEX}`)) ?? ''
  const lines = before.split('\n')
  const at = lines.findIndex((one) => isEntryOf(one, file))
  const after =
    at >= 0
      ? lines.map((one, i) => (i === at ? line : one)).join('\n')
      : `${before}${before === '' || before.endsWith('\n') ? '' : '\n'}${line}\n`
  if (after !== before) await $.fs.write(`${folder}/${INDEX}`, after)
}

export type Finding = { code: 'frontmatter_invalid' | 'link_dangling' | 'path_orphan' | 'content_duplicate'; path: string; detail: string }

export function auditNotes(notes: readonly Note[], index: string): Finding[] {
  const paths = new Set(notes.map(({ path }) => path))
  const pointers = [...index.matchAll(/\]\(([^)\s]+\.md)\)/g)].map((match) => match[1] ?? '')
  return [
    ...notes.flatMap(({ path, hasFrontmatter }): Finding[] =>
      hasFrontmatter ? [] : [{ code: 'frontmatter_invalid', path, detail: 'description is missing' }],
    ),
    ...pointers.flatMap((path): Finding[] =>
      paths.has(path) || path.includes('://') || path.startsWith('/')
        ? []
        : [{ code: 'link_dangling', path: INDEX, detail: `points to ${path}, which does not exist` }],
    ),
    ...notes.flatMap(({ path }): Finding[] =>
      pointers.includes(path) ? [] : [{ code: 'path_orphan', path, detail: `${INDEX} has no line for it` }],
    ),
    ...notes.flatMap(({ path, body }, i): Finding[] => {
      const first = notes.findIndex((note) => note.body === body)
      return body === '' || first === i
        ? []
        : [{ code: 'content_duplicate', path, detail: `holds the same text as ${notes[first]?.path}` }]
    }),
  ]
}
