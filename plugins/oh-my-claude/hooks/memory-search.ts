import { scanSecrets } from './memory-secrets'
import type { Note } from './memory-store'

export type Candidate = { path: string; description: string; excerpt: string }

const STOPWORDS = new Set(
  `about after again all also always and any are arent back been before being both but by can cant come could couldnt did
  didnt do does doesnt doing done down each even few for from get gets getting give go going gonna got had hadnt has hasnt
  have havent having her here hers him his how i if im into is isnt it its ive just lets like look looking made make may
  me might more most much must my need next no not now of off on once only or other our out over own per please same see
  shall she should shouldnt so some still such sure than that thats the their them then there these they theyre this those
  through too under until up us use used using very via want was wasnt we well were werent what whats when where which
  while who why will with without wont would yes yet you your youre youve 거기 거야 그거 그게 그냥 그러니까 그러면 그런데 그래서
  그리고 네 누가 뭐 보자 아니 아니야 어디 어떻게 왜 응 이거 이게 이제 있어요 저거 저게 저기 정말 좀 진짜 합니다 하고 했어 했어요
  해줘 해주세요`.split(/\s+/),
)
const NOISE_COMMANDS = new Set(
  `awk bash bun bunx cat cd cp curl echo env eval export false find git grep head jq ls mkdir mv node npm npx pnpm printf
  read rg rm sed set sh sort tail tee timeout true uniq wc xargs zsh`.split(/\s+/),
)
const PATH_LIKE = /\/|\.[a-z0-9]{1,6}$/i
const MAX_TOOL_TEXTS = 32

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
const isTerm = (word: string): boolean => word.length >= (/^[\x00-\x7f]+$/.test(word) ? 3 : 2) && !STOPWORDS.has(word)

/** Terms by how new the text is that names them, then how rare they are, then how long. Texts come newest first. */
function ranked(texts: readonly string[][]): string[] {
  const seen = new Map<string, { first: number; texts: number; at: number }>()
  let at = 0
  texts.forEach((list, first) => {
    for (const word of new Set(list)) {
      const known = seen.get(word)
      if (known) known.texts += 1
      else seen.set(word, { first, texts: 1, at: at + list.indexOf(word) })
    }
    at += list.length
  })
  return [...seen]
    .filter(([word]) => isTerm(word))
    .sort(
      ([a, one], [b, two]) =>
        one.first - two.first || one.texts - two.texts || b.length - a.length || one.at - two.at,
    )
    .map(([word]) => word)
}

function phrases(texts: readonly string[][]): string[] {
  for (const list of texts) {
    const pairs = list.flatMap((word, i) => {
      const next = list[i + 1]
      return next !== undefined && isTerm(word) && isTerm(next) ? [`"${word} ${next}"`] : []
    })
    if (pairs.length > 0) return [...new Set(pairs)].slice(0, 2)
  }
  return []
}

/** Turns the newest prompts and tool arguments, newest first, into at most six short queries. */
export function planQueries(prompts: readonly string[], toolTexts: readonly string[] = []): string[] {
  const texts = prompts.map(words)
  const singles = ranked(texts).slice(0, 2)
  const tools = toolTexts.map(words)
  const fromPaths = new Set(toolTexts.filter((text) => PATH_LIKE.test(text)).flatMap(words))
  const toolSingles = ranked(tools)
    .filter((word) => !singles.includes(word) && !NOISE_COMMANDS.has(word))
    .sort((a, b) => Number(fromPaths.has(b)) - Number(fromPaths.has(a)))
    .slice(0, 2)
  return [...singles, ...toolSingles, ...phrases([...texts, ...tools])]
}

const isUsable = (text: string): boolean => text.length > 0 && text.length <= 120 && scanSecrets(text).length === 0

const pathWords = (path: string): string[] => {
  const name = path.replace(/\/+$/, '').split('/').pop() ?? path
  return [name, ...name.split(/[-_.]/).filter((word) => word.length >= 3)]
}

export function toolTexts(input: Record<string, unknown>): string[] {
  const texts = Object.entries(input).flatMap(([key, value]) => {
    if (typeof value !== 'string') return []
    if (key === 'command')
      return value.split(/\||&&|;|\n+/).flatMap((part) => {
        const tokens = part.split(/\s+/).flatMap((token) => token.replace(/^['"]|['"]$/g, '') || [])
        const plain = tokens.filter((token) => !token.startsWith('-'))
        return [...plain.filter((token) => PATH_LIKE.test(token)).flatMap(pathWords), ...plain.slice(0, 1)]
      })
    if (!['path', 'file_path', 'notebook_path', 'pattern', 'query'].includes(key)) return []
    return PATH_LIKE.test(value) ? pathWords(value) : [value]
  })
  const usable: string[] = []
  // Not all of them: each is searched for secrets, and a script that a command writes has thousands.
  for (const text of texts) if (usable.length < MAX_TOOL_TEXTS && isUsable(text)) usable.push(text)
  return usable
}

/** Folds English endings, so "deploys" and "deployment" meet "deploy". Only has to agree with itself. */
export function stem(word: string): string {
  if (word.length <= 3 || !/^[a-z]+$/.test(word)) return word
  const cut = (text: string, end: string): string | undefined => {
    const rest = text.slice(0, -end.length)
    if (!text.endsWith(end) || rest.length < 3 || !/[aeiouy]/.test(rest)) return undefined
    return /([^aeiouylsz])\1$/.test(rest) ? rest.slice(0, -1) : rest
  }
  let base = word
  if (base.endsWith('ies') && base.length > 4) base = `${base.slice(0, -3)}y`
  else if (/(?:ss|ch|sh|x|z)es$/.test(base)) base = base.slice(0, -2)
  else if (base.endsWith('s') && !/(?:ss|us|is)$/.test(base)) base = base.slice(0, -1)
  base = cut(base, 'ing') ?? cut(base, 'ed') ?? base
  if (base.endsWith('ment') && base.length >= 8) base = base.slice(0, -4)
  else if (cut(base, 'ly') !== undefined) base = cut(base, 'ly') ?? base
  else if (/[ts]ion$/.test(base) && base.length >= 6) base = base.slice(0, -3)
  return base.length > 3 && base.endsWith('e') ? base.slice(0, -1) : base
}

const CJK = '\\p{Script=Hangul}\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\u30fc'
const RUNS = new RegExp(`[${CJK}]+|(?:(?![${CJK}])[\\p{L}\\p{M}\\p{N}])+`, 'gu')
const CJK_RUN = new RegExp(`^[${CJK}]{3,}$`, 'u')

/** Words, and for Chinese, Japanese and Korean also each pair of characters. */
function terms(text: string): string[] {
  return (text.normalize('NFKC').toLowerCase().match(RUNS) ?? []).flatMap((run) => {
    if (!CJK_RUN.test(run)) return [stem(run)]
    const chars = [...run]
    return [run, ...chars.slice(1).map((char, i) => `${chars[i]}${char}`)]
  })
}

/** At most 200 characters of the body around the first word that matched. */
export function excerpt(body: string, query: ReadonlySet<string>): string {
  const flat = body.replace(/\s+/g, ' ').trim()
  const hit = [...flat.matchAll(/[\p{L}\p{N}]+/gu)].find(({ 0: word }) => terms(word).some((term) => query.has(term)))
  const start = Math.max(0, Math.min((hit?.index ?? 0) - 97, flat.length - 200))
  return flat.slice(start, start + 200).trim()
}

/**
 * Ranks notes against the queries with BM25 and answers the best ones, leaving out `known` paths.
 * shortcut: one ranking for every size and language where upstream mixes two, upgrade when recall misses show it.
 */
export function rankNotes(
  notes: readonly Note[],
  queries: readonly string[],
  max: number,
  known: ReadonlySet<string> = new Set(),
): Candidate[] {
  const query = new Set(queries.flatMap(terms))
  const documents = notes.map((note) => ({ note, terms: terms(`${note.description}\n${note.body}`) }))
  const average = documents.reduce((sum, one) => sum + one.terms.length, 0) / (documents.length || 1) || 1
  const holding = new Map(
    [...query].map((term) => [term, documents.filter((one) => one.terms.includes(term)).length] as const),
  )
  return documents
    .map(({ note, terms: list }) => {
      let score = 0
      for (const [term, count] of holding) {
        const times = list.filter((one) => one === term).length
        const rarity = Math.log(1 + (documents.length - count + 0.5) / (count + 0.5))
        score += (rarity * times * 2.5) / (times + 1.5 * (0.25 + (0.75 * list.length) / average))
      }
      return { note, score }
    })
    .filter(({ note, score }) => score > 0 && !known.has(note.path))
    .sort((a, b) => b.score - a.score || a.note.path.localeCompare(b.note.path))
    .slice(0, max)
    .map(({ note }) => ({ path: note.path, description: note.description, excerpt: excerpt(note.body, query) }))
}
