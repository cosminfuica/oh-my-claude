import type { EngineInterface } from 'claude-code'
import { redact } from './memory-secrets'
import { matchScore, parseQuery, parseRow, type Row } from './memory-transcripts'

export type RunKind = 'reflection' | 'dream'

/** What a run should look at. Without conversations a reflection takes this session, and a dream chooses. */
export type RunRequest = {
  trigger: 'manual' | 'step-count' | 'compaction-event' | 'transcript-size' | 'dream'
  focus?: string
  recent?: number
  conversations?: readonly string[]
  /** A transcript file to read instead of a session of this project. */
  from?: string
  /** The one note a dream may change. */
  target?: string
}

export const MAX_CHARS = { reflection: 131_072, dream: 150_000 }
export const MAX_CONVERSATIONS = 5
/** A line longer than this holds an image or a file, not talk. */
const MAX_LINE = 1_000_000

/** One conversation since the last run that covered it. `line` counts the transcript's lines up to an entry's end. */
export type Talk = { id: string; entries: { text: string; line: number }[]; steps: number; chars: number; lastAt: number }

/** How many lines of each transcript earlier runs have covered. */
export type Covered = Record<string, number>

const clipMiddle = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, (max * 3) / 4)}\n[... cut ...]\n${text.slice(-max / 4)}`

/** One message as a run reads it. Tool arguments and results are cut, thinking and secrets are left out. */
export function renderEntry({ role, date, text, tools }: Row): string {
  const calls = tools.map(({ name, args }) => `-> ${name} ${args.slice(0, 300)}`)
  const body = [role === 'toolResult' ? clipMiddle(text, 4096) : text, ...calls].filter((part) => part.trim() !== '')
  return body.length === 0 ? '' : redact(`[${role}] ${date}\n${body.join('\n')}\n\n`)
}

/** The oldest entries that fit, and always the first, so a run makes progress. */
export function oldestThatFit<T extends { text: string }>(entries: readonly T[], max: number): T[] {
  let chars = 0
  const end = entries.findIndex(({ text }, i) => {
    chars += text.length
    return i > 0 && chars > max
  })
  return entries.slice(0, end < 0 ? undefined : end)
}

async function readTalk($: EngineInterface, id: string, path: string, covered: number): Promise<Talk> {
  const cut = 'tail -n "+$2" -- "$1" | LC_ALL=C cut -b "1-$3"'
  const read = await $.process.run(['sh', '-c', cut, 'sh', path, String(covered + 1), String(MAX_LINE)])
  // What follows the last line break is a line that is still being written, or was cut off.
  const rows = read.stdout.split('\n').slice(0, -1).map(parseRow)
  const entries = rows.flatMap((row, i) => {
    const text = row === undefined ? '' : renderEntry(row)
    return text === '' ? [] : [{ text, line: covered + i + 1 }]
  })
  return {
    id,
    entries,
    steps: rows.filter((row) => row?.role === 'assistant' && row.text.trim() !== '').length,
    chars: entries.reduce((sum, { text }) => sum + text.length, 0),
    lastAt: Date.parse(rows.findLast((row) => row !== undefined)?.date ?? '') || 0,
  }
}

async function transcriptsFolder($: EngineInterface): Promise<string> {
  return (await $.session.info()).transcriptPath.replace(/\/[^/]*$/, '')
}

export async function currentTalk($: EngineInterface, covered: Covered): Promise<Talk> {
  const [id, { transcriptPath }] = await Promise.all([$.session.id(), $.session.info()])
  return readTalk($, id, transcriptPath, covered[id] ?? 0)
}

export async function newestTalks($: EngineInterface, covered: Covered, count: number): Promise<Talk[]> {
  const folder = await transcriptsFolder($)
  const files = (await $.fs.list(folder).catch(() => [])).filter(({ name }) => name.endsWith('.jsonl'))
  files.sort((a, b) => (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0))
  const talks = await Promise.all(
    files.slice(0, count).map(({ name }) => {
      const id = name.slice(0, -'.jsonl'.length)
      return readTalk($, id, `${folder}/${name}`, covered[id] ?? 0)
    }),
  )
  return talks.filter(({ entries }) => entries.length > 0)
}

/** Upstream's order for a dream: what matches the focus, then long, recent and small conversations. */
export function dreamScore(talk: Omit<Talk, 'id'>, focus: string, isCurrent: boolean, now: number): number {
  const query = parseQuery(focus)
  const hits = focus === '' ? 0 : talk.entries.filter(({ text }) => matchScore(text, query) !== undefined).length
  const hours = Math.max(0, now - talk.lastAt) / 3_600_000
  return (
    50 * (Math.min(10, hits) / 10) +
    Math.min(50, talk.steps) / 50 +
    Math.exp(-hours / 168) +
    Math.min(200, talk.entries.length) / 200 +
    Math.min(1, MAX_CHARS.dream / MAX_CONVERSATIONS / Math.max(1, talk.chars)) +
    Number(isCurrent)
  )
}

export async function chooseTalks($: EngineInterface, kind: RunKind, request: RunRequest, covered: Covered): Promise<Talk[]> {
  if (request.from !== undefined) {
    const talk = await readTalk($, 'from-transcript', request.from, 0)
    return talk.entries.length > 0 ? [talk] : []
  }
  if (request.conversations !== undefined) {
    const folder = await transcriptsFolder($)
    const talks = await Promise.all(
      request.conversations.map((id) => readTalk($, id, `${folder}/${id}.jsonl`, covered[id] ?? 0)),
    )
    return talks.filter(({ entries }) => entries.length > 0)
  }
  if (request.recent !== undefined)
    return (await newestTalks($, covered, Math.max(8, request.recent * 4))).slice(0, request.recent)
  if (kind === 'reflection') return [await currentTalk($, covered)].filter(({ entries }) => entries.length > 0)
  const [talks, now, current] = await Promise.all([
    newestTalks($, covered, MAX_CONVERSATIONS * 4),
    $.clock.now(),
    $.session.id(),
  ])
  const score = (talk: Talk) => dreamScore(talk, request.focus ?? '', talk.id === current, now)
  return talks.sort((a, b) => score(b) - score(a)).slice(0, MAX_CONVERSATIONS)
}
