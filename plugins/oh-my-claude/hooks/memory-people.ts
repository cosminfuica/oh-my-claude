import type { EngineInterface } from 'claude-code'
import type { Config } from './config'
import { rungsOf } from './delegation'
import { changedNotes, hasHistory } from './memory-history'
import { redact } from './memory-secrets'
import { frontmatterValue } from './memory-store'
import { searchableText, searchTranscripts } from './memory-transcripts'
import { readText } from './shared'

type Observation = { date: string; text: string; fields: Record<string, string> }
type Edge = { source: string; predicate: string; target: string }

/** One person file. `slug` is the file name without `person-` and `.md`, and `human` is the person who uses Claude. */
export type Person = {
  slug: string
  path: string
  name: string
  kind: string
  aliases: string[]
  card: string[]
  edges: Edge[]
  observations: { section: string; entries: Observation[] }[]
  problems: string[]
}

const FILE = /^person-(.+)\.md$/
const PREFIXES = ['IDENTITY', 'ATTRIBUTE', 'RELATIONSHIP', 'INSTRUCTION']
const SECTIONS = ['Explicit', 'Deductive', 'Inductive', 'Contradiction']
const MAX_ENTRIES = 40
const MAX_ENTRY_CHARS = 200
const PER_SECTION = 20

export const PERSON_FORMAT =
  'A note about a person goes into its own file, `person-<slug>.md` (`person-human.md` for the person you work for), ' +
  'with `description: Person - <Display Name>` in the frontmatter and an optional `aliases: [...]`. Its body holds one ' +
  'line per fact, `IDENTITY: ...`, `ATTRIBUTE: ...`, `RELATIONSHIP: <predicate>: <slug of the other person>` or ' +
  '`INSTRUCTION: ...`, then dated observations, `- [YYYY-MM-DD] ...`, under `## Explicit`, `## Deductive`, ' +
  '`## Inductive` or `## Contradiction`.'

export const isPersonFile = (path: string): boolean => FILE.test(path)

/** Reads a person file. A line that fits no rule is reported, never fatal. */
export function parsePerson(path: string, text: string): Person {
  const slug = FILE.exec(path)?.[1] ?? path
  const block = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text)?.[0]
  const start = (block?.split('\n').length ?? 1) - 1
  const person: Person = {
    slug,
    path,
    name: /^Person\s+-\s+(.+)$/.exec(frontmatterValue(text, 'description') ?? '')?.[1]?.trim() || slug,
    kind: frontmatterValue(text, 'kind') || 'person',
    aliases: (frontmatterValue(text, 'aliases') ?? '')
      .replace(/^\[|\]$/g, '')
      .split(/,|(?:^|\s)-\s/)
      .map((one) => one.trim().replace(/^(["'])(.*)\1$/, '$2'))
      .filter((one) => one !== ''),
    card: [],
    edges: [],
    observations: [],
    problems: block === undefined ? ['card frontmatter is unreadable'] : [],
  }
  let section: Person['observations'][number] | undefined
  for (const [i, line] of text.slice(block?.length ?? 0).split('\n').entries()) {
    const at = `line ${start + i + 1}`
    const heading = /^##\s+(.+)$/.exec(line)?.[1]?.trim()
    const entry = /^-\s+\[(\d{4}-\d{2}-\d{2})\]\s+(.*?)\s*(?:<!--\s*(.+?)\s*-->)?\s*$/.exec(line)
    const fact = /^\s*([^:]+?)\s*:\s*(.*?)\s*$/.exec(line)
    if (heading !== undefined) {
      if (!SECTIONS.includes(heading))
        person.problems.push(`${at}: unknown observation section '${heading}' (expected: ${SECTIONS.join(', ')})`)
      section = { section: heading, entries: [] }
      person.observations.push(section)
    } else if (line.trim() === '' || line.trimStart().startsWith('#')) continue
    else if (entry) {
      const fields = [...(entry[3] ?? '').matchAll(/(\w+)\s*[:=]\s*([^;]+)/g)].map((one) => [one[1], one[2]?.trim()])
      if (section === undefined) person.problems.push(`${at}: observation entry outside any section`)
      else section.entries.push({ date: entry[1] ?? '', text: entry[2] ?? '', fields: Object.fromEntries(fields) })
    } else if (fact === null) {
      if (section === undefined) person.problems.push(`${at}: unrecognized line format`)
    } else {
      const [, prefix = '', content = ''] = fact
      const [predicate = '', target = ''] = content.split(/:(.*)/s).map((one) => one.trim())
      if (!PREFIXES.includes(prefix))
        person.problems.push(`${at}: invalid prefix '${prefix}' (expected: ${PREFIXES.join(', ')})`)
      else if (content === '') person.problems.push(`${at}: ${prefix} entry has empty content`)
      else {
        person.card.push(`${prefix}: ${content}`)
        if (content.length > MAX_ENTRY_CHARS)
          person.problems.push(`${at}: entry exceeds ${MAX_ENTRY_CHARS} chars (got ${content.length})`)
        if (prefix === 'RELATIONSHIP' && predicate !== '' && target !== '')
          person.edges.push({ source: slug, predicate, target })
        else if (prefix === 'RELATIONSHIP')
          person.problems.push(`RELATIONSHIP entry is not '<predicate>: <target>': ${content}`)
      }
    }
  }
  if (person.card.length > MAX_ENTRIES)
    person.problems.push(`card has ${person.card.length} entries, exceeding max ${MAX_ENTRIES}`)
  person.observations = person.observations.filter(({ entries }) => entries.length > 0)
  return person
}

const counted = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

export function renderRoster(people: readonly Person[]): string {
  if (people.length === 0) return 'No people records yet. They accrue as facts about people are saved.'
  const slugs = new Set(people.map(({ slug }) => slug))
  const lines = people.flatMap(({ slug, name, aliases, edges }) => [
    `${slug}  ${name}${aliases.length === 0 ? '' : ` (${aliases.join(', ')})`}`,
    ...edges.map(
      ({ predicate, target }, i) =>
        `  ${i === edges.length - 1 ? '`-' : '|-'} ${predicate} -> ${target}${slugs.has(target) ? '' : ' (no card)'}`,
    ),
  ])
  const edges = people.flatMap((person) => person.edges)
  const problems = people.flatMap(({ path, problems }) => problems.map((problem) => `! ${path}: ${problem}`))
  const total = `${counted(edges.length, 'relationship')} across ${counted(people.length, 'card')}.`
  // Output is drawn as Markdown, which would take the tree's backticks for code.
  return [`# People (${people.length})`, '', '```', ...lines, '```', '', total, ...problems].join('\n')
}

const newest = (entries: readonly Observation[], hasAll: boolean): Observation[] =>
  [...entries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, hasAll ? undefined : PER_SECTION)

export function renderPerson(person: Person, edges: readonly Edge[], isCommitted: boolean, hasAll: boolean): string {
  const related = edges.filter(({ source, target }) => source === person.slug || target === person.slug)
  const suffix = ({ fields }: Observation) => {
    const parts = [
      ...(fields.n === undefined ? [] : [`n=${fields.n}`]),
      ...['pattern', 'confidence', 'status'].flatMap((key) => (fields[key] ? [`${key}: ${fields[key]}`] : [])),
    ]
    return parts.length === 0 ? '' : `  (${parts.join('; ')})`
  }
  return [
    `# ${person.name} (${person.slug})`,
    `kind: ${person.kind}${person.aliases.length === 0 ? '' : ` | aliases: ${person.aliases.join(', ')}`}`,
    `state: ${isCommitted ? 'committed' : 'uncommitted'} | path: ${person.path}`,
    '',
    '## Card',
    ...(person.card.length === 0 ? ['(empty card)'] : person.card),
    ...(related.length === 0 ? [] : ['', '## Relationships']),
    ...related.map(({ source, predicate, target }) => `${source} ${predicate} -> ${target}`),
    '',
    '## Observations',
    ...(person.observations.length === 0 ? ['(none recorded)'] : []),
    ...person.observations.flatMap(({ section, entries }) => {
      const shown = newest(entries, hasAll)
      return ['', `### ${section} (${shown.length})`, ...shown.map((one) => `- [${one.date}] ${one.text}${suffix(one)}`)]
    }),
  ].join('\n')
}

const collapse = (value: string): string => value.replace(/[^a-z0-9]+/g, '')

export function findPerson(people: readonly Person[], query: string): { hit?: Person; close: string[] } {
  const needle = query.trim().toLowerCase()
  const hit =
    people.find(({ slug }) => slug.toLowerCase() === needle) ??
    people.find(({ name, aliases }) => [name, ...aliases].some((one) => one.toLowerCase() === needle))
  if (hit) return { hit, close: [] }
  const wanted = collapse(needle)
  const scored = people.map(({ slug }) => {
    const flat = collapse(slug.toLowerCase())
    if (slug.toLowerCase().includes(needle) || (wanted !== '' && (flat.includes(wanted) || wanted.includes(flat))))
      return { slug, score: 3 }
    let shared = 0
    while (shared < flat.length && flat[shared] === wanted[shared]) shared += 1
    return { slug, score: shared >= 3 ? 1 + shared / Math.max(flat.length, wanted.length) : 0 }
  })
  const close = scored.filter(({ score }) => score > 0)
  close.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug))
  return { close: close.slice(0, 5).map(({ slug }) => slug) }
}

export async function readPeople($: EngineInterface, folder: string): Promise<Person[]> {
  const names = (await $.fs.list(folder).catch(() => [])).map(({ name }) => name).filter(isPersonFile)
  names.sort((a, b) => Number(b === 'person-human.md') - Number(a === 'person-human.md') || a.localeCompare(b))
  const texts = await Promise.all(names.map((name) => readText($, `${folder}/${name}`)))
  return names.flatMap((name, i) => (texts[i] === undefined ? [] : [parsePerson(name, texts[i])]))
}

const UNKNOWN = "I don't know: the memory holds no evidence that answers this."
const PERSONA = [
  'You answer one question about one person using ONLY the evidence supplied below.',
  'A confident "I don\'t know" is always correct: when the evidence does not settle the question, say so plainly and stop.',
  'Never invent a fact, never infer a trait the evidence does not state, and never speculate about intent.',
  'Cite the evidence you relied on by quoting its line. Keep the answer under 120 words.',
  'Explicit observations are stated facts; deductive, inductive, and contradiction observations are weaker and MUST be labelled as such when used.',
].join('\n')

/** Without evidence no model is asked. */
async function askAbout($: EngineInterface, config: Config, person: Person, question: string): Promise<string> {
  const [model] = rungsOf('quick', config)[0] ?? []
  if (model === undefined) return 'exclude_models in settings.jsonc leaves no model that could answer'
  const hits = new Map<string, string>()
  for (const name of [person.name, ...person.aliases]) {
    if (hits.size >= 10) break
    for (const row of (await searchTranscripts($, `"${name.replaceAll('"', '')}"`)).rows.slice(0, 10)) {
      const text = searchableText(row)
      hits.set(row.id, `${row.date} ${text.length <= 240 ? text : `${text.slice(0, 240)}...`}`)
    }
  }
  const observations = person.observations.flatMap(({ section, entries }) =>
    newest(entries, false).map(({ date, text }) => `[${section}] ${date} ${text}`),
  )
  const evidence = [person.card, observations, [...hits.values()].slice(0, 10)]
  if (evidence.every((lines) => lines.length === 0)) return UNKNOWN
  const sections = ['CARD', 'OBSERVATIONS', 'SEARCH HITS'].flatMap((title, i) => {
    const lines = evidence[i] ?? []
    return ['', title, ...(lines.length === 0 ? ['(none)'] : lines)]
  })
  const { effort } = config.categories.quick ?? {}
  const reply = await $.model.complete({
    model,
    ...(effort === undefined ? {} : { effort }),
    system: PERSONA,
    prompt: redact([`Person: ${person.name} (${person.slug})`, `Question: ${question}`, ...sections].join('\n')),
    timeoutMs: 120_000,
  })
  return reply.isAnswered && reply.text.trim() !== '' ? reply.text.trim() : UNKNOWN
}

export async function peopleCommand(
  $: EngineInterface,
  config: Config,
  folder: string,
  args: string,
): Promise<string> {
  const ask = /--ask(?:=|\s+)("[^"]*"|'[^']*'|\S+)/.exec(args)
  const question = (ask?.[1] ?? '').replace(/^(["'])(.*)\1$/, '$2').trim()
  const words = args.replace(ask?.[0] ?? '', ' ').split(/\s+/).filter((word) => word !== '')
  const name = words.filter((word) => !word.startsWith('--')).join(' ')
  const people = await readPeople($, folder)
  if (name === '') return renderRoster(people)
  const { hit, close } = findPerson(people, name)
  if (hit === undefined) {
    const near = people.length === 0 ? '; no people records exist yet' : ''
    return `no person matches "${name}"${close.length === 0 ? near : `; closest slugs: ${close.join(', ')}`}`
  }
  if (question !== '') return askAbout($, config, hit, question)
  const isCommitted = (await hasHistory($, folder)) && !(await changedNotes($, folder)).includes(hit.path)
  return renderPerson(hit, people.flatMap(({ edges }) => edges), isCommitted, words.includes('--all'))
}
