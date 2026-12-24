import type { EngineInterface } from 'claude-code'
import { adoptNotes, commitNotes, inTurn, secretRefusal } from './memory-history'
import { AGREEMENTS, parseNote, pointTo } from './memory-store'
import { errorText, sha256, textIfThere } from './shared'

export type Agreement = {
  id: string
  scope: 'global' | 'project'
  by: 'human' | 'agent'
  text: string
  n: number
  since?: string
  last?: string
  status: 'active' | 'needs-human'
  /** The lines written below it, such as why it holds. */
  notes?: string[]
}

const USAGE = 'usage: /agreements [list] | add [--project] <agreement> | ack <id> | drop <id>'
const MAX_CHARS = 240
const PREAMBLE =
  'Standing agreements with your person: [scope] text, who wrote it, and how often it was broken (n). needs-human means it was broken past the threshold: do not break it again; if the task requires it, stop and ask.'

const normal = (text: string): string =>
  text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim().replace(/\p{P}+$/u, '').trim()

/** The first ten hex digits of the text's hash, so the same agreement always has the same id. */
export async function agreementId(text: string): Promise<string> {
  return (await sha256(normal(text))).slice(0, 10)
}

/**
 * Reads the agreements of a file. A line without the trailing comment was added by hand or by the model and counts as
 * the agent's. Lines right below an agreement belong to it, and what else is there is kept in `rest`, so a rewrite
 * loses nothing.
 */
export async function parseAgreements(body: string): Promise<{ items: Agreement[]; rest: string[] }> {
  const items: Agreement[] = []
  const rest: string[] = []
  let above: Agreement | undefined
  for (const written of body.split('\n')) {
    const line = written.trim()
    if (line === '' || line.startsWith('#')) above = undefined
    if (line === '' || line === PREAMBLE) continue
    const match = /^- \[(global|project)\] (.+?)(?:\s*<!--\s*id: ([0-9a-f]{10});(.*?)\s*-->)?$/.exec(line)
    const [, scope, text = '', id, fields = ''] = match ?? []
    const meta = Object.fromEntries(fields.split(';').map((part) => part.split(':').map((one) => one.trim())))
    if (scope === undefined || text.includes('<!--') || (id !== undefined && !/^\d+$/.test(meta.n ?? ''))) {
      if (above === undefined) rest.push(line)
      else above.notes = [...(above.notes ?? []), written.trimEnd()]
    } else {
      above = {
        id: id ?? (await agreementId(text)),
        scope: scope === 'project' ? 'project' : 'global',
        by: meta.by === 'human' ? 'human' : 'agent',
        text,
        n: Number(meta.n ?? 0),
        ...(meta.since ? { since: meta.since } : {}),
        ...(meta.last ? { last: meta.last } : {}),
        status: meta.status === 'needs-human' ? 'needs-human' : 'active',
      }
      items.push(above)
    }
  }
  return { items, rest }
}

const sorted = (items: readonly Agreement[]): Agreement[] =>
  [...items].sort(
    (a, b) =>
      Number(a.by === 'agent') - Number(b.by === 'agent') ||
      (a.since ?? '').localeCompare(b.since ?? '') ||
      a.id.localeCompare(b.id),
  )

export function renderAgreements(items: readonly Agreement[], rest: readonly string[] = []): string {
  const lines = sorted(items).flatMap((item) => {
    const dates = `${item.since ? `; since: ${item.since}` : ''}${item.last ? `; last: ${item.last}` : ''}`
    const line = `- [${item.scope}] ${item.text} <!-- id: ${item.id}; by: ${item.by}; n: ${item.n}${dates}; status: ${item.status} -->`
    return [line, ...(item.notes ?? [])]
  })
  return `---
name: agreements
description: Agreements - standing working agreements with my person, with how often each was broken
metadata:
  type: feedback
---

${[PREAMBLE, '', ...lines, ...(rest.length === 0 ? [] : ['', ...rest])].join('\n')}
`
}

export function listAgreements(items: readonly Agreement[]): string {
  if (items.length === 0) return 'no agreements yet; /agreements add <text> records one in your words'
  const ordered = sorted(items).sort((a, b) => Number(b.status === 'needs-human') - Number(a.status === 'needs-human'))
  return ordered
    .map(
      (item) =>
        `${item.id}  [${item.scope}] [${item.by}] broken x${item.n}${item.status === 'needs-human' ? '  NEEDS-HUMAN' : ''}\n` +
        `  ${item.text}\n  since ${item.since ?? '?'}, last ${item.last ?? 'never'}`,
    )
    .join('\n')
}

/** Why the model may not change the file like this, or nothing. What the person wrote is theirs to change. */
export async function agreementRefusal(before: string, after: string): Promise<string | undefined> {
  const kept = new Map((await parseAgreements(parseNote(AGREEMENTS, after).body)).items.map((item) => [item.id, item]))
  const { items } = await parseAgreements(parseNote(AGREEMENTS, before).body)
  for (const item of items) {
    const now = kept.get(item.id)
    if (item.by === 'human') {
      if (now?.by !== 'human')
        return `memory: agreement ${item.id} was written by your person and cannot be removed by automation`
      if (now.text !== item.text || now.scope !== item.scope)
        return `memory: agreement ${item.id} was written by your person and cannot be reworded by automation`
    }
    if (item.n > 0 && now === undefined)
      return `memory: agreement ${item.id} was broken ${item.n} times; automation cannot remove it and restart that count (/agreements drop)`
    if (now !== undefined && now.n < item.n)
      return `memory: agreement ${item.id} was broken ${item.n} times; automation cannot lower that count (/agreements ack)`
    if (item.status === 'needs-human' && now?.status !== 'needs-human')
      return `memory: agreement ${item.id} is flagged as needing your person; only they can clear it (/agreements ack)`
  }
  const forged = [...kept.values()].find((item) => item.by === 'human' && !items.some(({ id }) => id === item.id))
  return forged && `memory: agreement ${forged.id} is marked by: human, which only /agreements add may write`
}

type Answer = { text: string; context?: string[] }

/** The model reads what changed, the person reads the list. */
export async function agreementsCommand($: EngineInterface, folder: string, args: string): Promise<Answer> {
  const [verb = 'list', ...words] = args.trim().split(/\s+/).filter((word) => word !== '')
  if (verb === 'list' && words.length === 0) return { text: listAgreements((await readAgreements($, folder)).items) }
  // The file is read and written in one turn, so what another session adds meanwhile is not lost.
  return inTurn($, folder, () => changeAgreements($, folder, verb, words))
}

async function readAgreements($: EngineInterface, folder: string): Promise<{ items: Agreement[]; rest: string[] }> {
  return parseAgreements(parseNote(AGREEMENTS, (await textIfThere($, `${folder}/${AGREEMENTS}`)) ?? '').body)
}

async function changeAgreements(
  $: EngineInterface,
  folder: string,
  verb: string,
  words: readonly string[],
): Promise<Answer> {
  const { items, rest } = await readAgreements($, folder)
  let next: Agreement[]
  let reason: string
  if (verb === 'add') {
    const scope = words[0] === '--project' ? 'project' : 'global'
    const text = (scope === 'project' ? words.slice(1) : words).join(' ')
    const problem =
      text === ''
        ? 'text must be non-empty'
        : /<!--|-->/.test(text)
          ? 'text must not contain HTML comment markers'
          : text.length > MAX_CHARS
            ? `text must be at most ${MAX_CHARS} characters`
            : undefined
    if (problem !== undefined) return { text: `${problem}\n${USAGE}` }
    const id = await agreementId(text)
    const since = new Date(await $.clock.now()).toISOString().slice(0, 10)
    const same = items.find((item) => item.id === id || normal(item.text) === normal(text))
    next = [
      ...items.filter((item) => item !== same),
      { id, n: 0, since, status: 'active', ...same, scope, by: 'human', text },
    ]
    reason = 'add agreement'
  } else if ((verb === 'ack' || verb === 'drop') && words.length === 1) {
    const id = words[0]
    if (!items.some((item) => item.id === id)) return { text: `no agreement has id ${id}` }
    next =
      verb === 'drop'
        ? items.filter((item) => item.id !== id)
        : items.map((item) => (item.id === id ? { ...item, n: 0, status: 'active' } : item))
    reason = `${verb} agreement ${id}`
  } else return { text: USAGE }

  const file = renderAgreements(next, rest)
  const refusal = secretRefusal(AGREEMENTS, file, renderAgreements(items, rest))
  if (refusal !== undefined) return { text: refusal }
  // A history that fails must not keep the person from recording an agreement.
  await adoptNotes($, folder).catch(() => undefined)
  await $.fs.write(`${folder}/${AGREEMENTS}`, file)
  await pointTo($, folder, AGREEMENTS, indexLine(next))
  const done = await commitNotes($, folder, { subject: reason, writer: 'human-command' }).then(
    (commit) => (commit === undefined ? 'nothing to change' : `/agreements ${reason} committed locally (${commit}).`),
    (error) => `/agreements ${reason} is saved, but the history could not take it: ${errorText(error)}`,
  )
  return {
    text: `${done}\n${listAgreements(next)}`,
    context: [`The person changed your standing agreements with /agreements. They are now:\n${file.split('---\n\n')[1]}`],
  }
}

/** The line of the index, which Claude Code loads in every session, so the agreements are known from the start. */
function indexLine(items: readonly Agreement[]): string {
  const texts = sorted(items).map((item) => (item.status === 'needs-human' ? `NEEDS-HUMAN: ${item.text}` : item.text))
  const all = texts.join('; ')
  const short = all.length <= 400 ? all : `${all.slice(0, 399)}…`
  return `- [Agreements](${AGREEMENTS}) — standing agreements with your person, read the file before you act: ${short || 'none'}`
}
