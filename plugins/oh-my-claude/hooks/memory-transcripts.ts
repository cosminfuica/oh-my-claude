import type { EngineInterface } from 'claude-code'
import { redact } from './memory-secrets'
import { projectsFolder } from './memory-store'
import { isTree } from './shared'

export type Row = {
  id: string
  session: string
  date: string
  role: 'user' | 'assistant' | 'toolResult'
  text: string
  thinking: string
  tools: { name: string; args: string }[]
}

const string = (value: unknown): string => (typeof value === 'string' ? value : '')

/**
 * Reads one line of a transcript. Claude Code calls the format its own and changes it, so anything unknown is skipped,
 * and so are the records of `/search` itself.
 */
export function parseRow(line: string): Row | undefined {
  let row: unknown
  try {
    row = JSON.parse(line)
  } catch {
    return undefined
  }
  if (!isTree(row) || (row.type !== 'user' && row.type !== 'assistant') || !isTree(row.message)) return undefined
  const { content } = row.message
  const blocks = Array.isArray(content) ? content.filter(isTree) : [{ type: 'text', text: content }]
  const results = blocks.filter(({ type }) => type === 'tool_result')
  const plain = (value: unknown): string =>
    Array.isArray(value) ? value.filter(isTree).map((one) => string(one.text)).join('\n') : string(value)
  const text = [
    ...blocks.filter(({ type }) => type === 'text').map((one) => string(one.text)),
    ...results.map((one) => plain(one.content)),
  ].join('\n')
  if (/^\s*<(?:command-name>\/search<|local-command-caveat>)/.test(text)) return undefined
  return {
    id: string(row.uuid),
    session: string(row.sessionId),
    date: string(row.timestamp),
    role: results.length > 0 ? 'toolResult' : row.type,
    text,
    thinking: blocks.map((one) => string(one.thinking)).filter((one) => one !== '').join('\n'),
    tools: blocks
      .filter(({ type }) => type === 'tool_use')
      .map((one) => ({ name: string(one.name), args: JSON.stringify(one.input) ?? '' })),
  }
}

/** Splits a query into words and "quoted phrases". With an unclosed quote everything is a word. */
export function parseQuery(query: string): { terms: string[]; phrases: string[] } {
  const parts = query.split('"')
  if (parts.length % 2 === 0) return { terms: query.split(/\s+/).filter((one) => one !== ''), phrases: [] }
  return {
    terms: parts.filter((_, i) => i % 2 === 0).flatMap((part) => part.split(/\s+/).filter((one) => one !== '')),
    phrases: parts.filter((_, i) => i % 2 === 1).map((part) => part.trim()).filter((one) => one !== ''),
  }
}

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim()
export const searchableText = (row: Row): string =>
  flat([row.role, row.text, row.thinking, ...row.tools.flatMap(({ name, args }) => [name, args])].join('\n'))

/** Upstream's score: every word and phrase must occur, an earlier and longer match is better, lower is better. */
export function matchScore(text: string, { terms, phrases }: ReturnType<typeof parseQuery>): number | undefined {
  const body = text.toLowerCase()
  let score = 0
  for (const phrase of phrases) {
    const at = body.indexOf(flat(phrase).toLowerCase())
    if (at < 0) return undefined
    score += at * 0.1
  }
  for (const term of terms) {
    const at = body.indexOf(term.toLowerCase())
    if (at < 0) return undefined
    score += at + Math.max(0, 50 - term.length)
  }
  return score
}

export function snippet(row: Row, needles: readonly string[]): string {
  const text = searchableText(row)
  const found = needles.map((one) => text.toLowerCase().indexOf(one.toLowerCase())).filter((at) => at >= 0)
  const at = Math.min(...found, text.length)
  const start = Math.max(0, at - 60)
  const end = Math.min(text.length, at + 120)
  const marked = needles.reduce(
    (part, one) =>
      part.replace(new RegExp(one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (match) => `**${match}**`),
    text.slice(start, end),
  )
  return `${start > 0 ? '...' : ''}${marked}${end < text.length ? '...' : ''}`
}

const SEARCH_MS = 20_000
const MAX_RESULTS = 100

/**
 * Finds messages in the saved sessions of every project, best first. Subagents' sessions only on request.
 * shortcut: needs find, xargs and grep, and finds an accented capital only as it was written, upgrade for Windows.
 */
export async function searchTranscripts(
  $: EngineInterface,
  query: string,
  hasHidden = false,
): Promise<{ rows: Row[]; isCut: boolean }> {
  const parsed = parseQuery(query)
  const needles = [...parsed.phrases, ...parsed.terms].map((one) => flat(one).toLowerCase())
  const probe = needles.flatMap((one) => one.split(' ')).sort((a, b) => b.length - a.length)[0]
  if (probe === undefined) return { rows: [], isCut: false }
  // A transcript holds the text as JSON, so quotes and backslashes are escaped there.
  const word = JSON.stringify(probe).slice(1, -1)
  const script =
    'find "$1" -name "*.jsonl" $3 -print0 | xargs -0 -P 8 -n 32 grep -liF -e "$2"; true'
  const hide = hasHidden ? '' : '! -path */subagents/*'
  const listed = await $.process.run(['sh', '-f', '-c', script, 'sh', await projectsFolder($), word, hide], {
    timeoutMs: 120_000,
    env: { LC_ALL: 'C' },
  })
  const files = await Promise.all(
    listed.stdout
      .split('\n')
      .filter((path) => path !== '')
      .map(async (path) => ({ path, at: (await $.fs.stat(path).catch(() => undefined))?.mtimeMs ?? 0 })),
  )
  files.sort((a, b) => b.at - a.at)
  if (files.length === 0) return { rows: [], isCut: false }
  let found = new Map<string, { row: Row; score: number }>()
  const best = () =>
    [...found.values()]
      .sort((a, b) => a.score - b.score || b.row.date.localeCompare(a.row.date))
      .slice(0, MAX_RESULTS)
  const deadline = (await $.clock.now()) + SEARCH_MS
  const lines = $.process.spawn({
    argv: ['grep', '-hiF', '-e', word, '--', ...files.map(({ path }) => path)],
    env: { LC_ALL: 'C' },
  })
  let rest = ''
  let isCut = false
  for await (const chunk of lines) {
    if (chunk.stream !== 'stdout') continue
    const parts = (rest + chunk.text).split('\n')
    rest = parts.pop() ?? ''
    for (const line of parts) {
      const row = parseRow(line)
      const score = row && matchScore(searchableText(row), parsed)
      if (row !== undefined && score !== undefined) found.set(row.id, { row, score })
    }
    // A common word matches most of what was ever said, so only the best are kept in memory.
    if (found.size > 5000) found = new Map(best().map((one) => [one.row.id, one]))
    isCut = (await $.clock.now()) > deadline
    if (isCut) break
  }
  return { rows: best().map(({ row }) => row), isCut }
}

export async function searchCommand($: EngineInterface, args: string): Promise<string> {
  const query = args.replace(/(^|\s)--include-hidden(?=\s|$)/g, ' ').trim()
  if (query === '') return 'usage: /search <query> [--include-hidden]'
  const { rows, isCut } = await searchTranscripts($, query, args.includes('--include-hidden'))
  const cut = isCut ? `\n\nThe search stopped after ${SEARCH_MS / 1000} seconds; older sessions may hold more.` : ''
  if (rows.length === 0) return `No matches for "${query}".${cut}`
  const { terms, phrases } = parseQuery(query)
  const results = rows.map(
    (row, i) =>
      `${i + 1}. session ${row.session} · ${row.date} · ${row.role}\n` +
      `   ${redact(snippet(row, [...phrases, ...terms]))}\n   entry ${row.id}`,
  )
  return `# Search: "${query}" - ${rows.length} result${rows.length === 1 ? '' : 's'}\n\n${results.join('\n\n')}${cut}`
}
