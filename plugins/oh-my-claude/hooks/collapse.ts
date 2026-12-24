/**
 * Finds the point where a streamed reply got stuck in a repetition. The rules, limits and reasons are those of the
 * `ttsr` detectors in omo's engine. They are applied to whole lines and to samples here: a mod runs without a JIT
 * compiler, where comparing every character with the 64 before it costs 35 ms for 1000 characters.
 */

/** Why a reply counts as stuck, and the offset in the stream from which it only repeats itself. */
export type Collapse = { reason: string; keep: number }

/**
 * omo cuts a reply off at the limits below. Real files reach them: a page with a board of 81 equal fields, a table of
 * sixty equal handlers, a list of a hundred nulls. They go on with something new, and a stuck model does not, so it
 * takes this many times as many copies here.
 */
const COPIES = 16
/** The same for paragraphs that restate each other in other words. */
const PATIENCE = 2

const HAS_TEXT = /[^\t-\r ]/

const isBlank = (scalar: string): boolean => scalar === ' ' || (scalar >= '\t' && scalar <= '\r')

/** How often one character may follow itself. Frames, rules and letters may do so without end. */
function runLimit(scalar: string): number {
  if (scalar > '\x7f') return scalar >= '\u2500' && scalar <= '\u259f' ? 0 : 224 * COPIES
  return '!$%&?@'.includes(scalar) ? 256 * COPIES : 0
}

/** One character over and over with few blanks between, or nothing but blanks. */
function watchRuns(): (scalar: string, at: number) => Collapse | undefined {
  let target = ''
  let count = 0
  let gaps = 0
  let start = 0
  let blanks = 0
  let newlines = 0
  let blankStart = 0
  return (scalar, at) => {
    if (isBlank(scalar)) {
      if (blanks === 0) blankStart = at
      blanks++
      if (scalar === '\n') newlines++
      gaps++
      if (gaps > 32 || gaps * 8 > count) target = ''
      if (blanks < 480 * COPIES && (blanks < 320 * COPIES || newlines < 8 * COPIES)) return undefined
      return { reason: `whitespace flood of ${blanks} characters with ${newlines} newlines`, keep: blankStart + 1 }
    }
    blanks = newlines = 0
    const limit = runLimit(scalar)
    if (limit === 0) target = ''
    else if (scalar !== target) {
      target = scalar
      count = 1
      gaps = 0
      start = at
    } else if (++count >= limit) {
      const code = scalar.codePointAt(0)?.toString(16)
      return { reason: `dominant scalar run U+${code} repeated ${count} times`, keep: start + scalar.length }
    }
    return undefined
  }
}

const LONGEST_PERIOD = 64
const PERIOD_SPAN = 256 * COPIES
const PERIOD_TIMES = 8 * COPIES
/** More than twice as long as a run that is not judged yet. */
const TAIL = 3 * PERIOD_TIMES * LONGEST_PERIOD
const SAMPLE = 128

const DECORATIVE = '\\t-\\r "#\'()*+,\\-./:;<=>[\\\\\\]^_`{|}~\\u2500-\\u259f'
/** What long tables, frames, encoded data, numbers and brackets are made of. */
const IS_HARMLESS = new RegExp(
  `^(?:[${DECORATIVE}]*|[0-9A-Za-z+/=]*|[\\t-\\r .,:;\\-/|0-9A-Fa-f]*|[\\t-\\r {}()[\\]<>,;.:=+\\-*/&|^%$#@~\`'"\\\\_]*)$`,
)

/** A unit out of JSON is judged by the text it stands for. It may begin in the middle of an escape. */
function isHarmless(unit: string): boolean {
  if (unit.includes('\\'))
    for (let shift = 0; shift < unit.length; shift++)
      try {
        const text = String(JSON.parse(`"${unit.slice(shift)}${unit.slice(0, shift)}"`))
        return IS_HARMLESS.test(HAS_TEXT.test(text) ? text : unit)
      } catch {}
  return IS_HARMLESS.test(unit)
}

/**
 * The same 2 to 64 characters again and again. Such a run covers a whole sample before it is long enough, so only
 * then it is followed character by character.
 */
function watchPeriods(): (scalars: readonly string[], at: number) => (Collapse & { index: number }) | undefined {
  let tail: string[] = []
  let done = 0
  let untilSample = SAMPLE
  const running = new Map<number, { matched: number; isJudged: boolean }>()
  const repeats = (from: number, to: number, period: number): boolean => {
    for (let i = to - 1; i >= from; i--) if (tail[i] !== tail[i - period]) return false
    return true
  }
  return (scalars, at) => {
    const first = tail.length
    for (const scalar of scalars) tail.push(scalar)
    while (done < tail.length) {
      const end = Math.min(tail.length, done + untilSample)
      let found: { index: number; period: number; matched: number } | undefined
      for (const [period, run] of running)
        for (let i = done; i < (found?.index ?? end); i++) {
          if (tail[i] !== tail[i - period]) {
            running.delete(period)
            break
          }
          run.matched++
          if (run.isJudged || run.matched < PERIOD_SPAN || run.matched < PERIOD_TIMES * period) continue
          run.isJudged = true
          if (!isHarmless(tail.slice(i - period + 1, i + 1).join('')))
            found = { index: i, period, matched: run.matched }
        }
      if (found !== undefined) {
        const { index, period, matched } = found
        const upTo = scalars.slice(0, index + 1 - first).join('').length
        return {
          index: index - first,
          reason: `short-period recurrence with period ${period} spanning ${matched} scalars`,
          keep: at + upTo - tail.slice(index + 1 - matched, index + 1).join('').length,
        }
      }
      untilSample -= end - done
      done = end
      if (untilSample > 0) continue
      untilSample = SAMPLE
      for (let period = 2; period <= LONGEST_PERIOD; period++) {
        let start = done - SAMPLE
        if (running.has(period) || start < period || !repeats(start, done, period)) continue
        while (start > period && tail[start - 1] === tail[start - 1 - period]) start--
        running.set(period, { matched: done - start, isJudged: false })
      }
    }
    if (tail.length > TAIL) {
      tail = tail.slice(-TAIL / 2)
      done = tail.length
    }
    return undefined
  }
}

const COPIED_CHARS = 384 * COPIES

/** The same one to four lines, again and again. The rows of a matrix may be the same. */
function watchLines(): (line: string, start: number) => Collapse | undefined {
  let lines: string[] = []
  const cycles = [1, 2, 3, 4].map((period) => ({ period, matched: 0, chars: 0, keep: 0 }))
  return (line, start) => {
    lines = [...lines.slice(-4), line]
    const counts = !IS_HARMLESS.test(line)
    for (const cycle of cycles) {
      const { period } = cycle
      if (!counts || lines.at(-1 - period) !== line) {
        cycle.matched = 0
        continue
      }
      if (cycle.matched === 0) {
        cycle.keep = start
        cycle.chars = lines.slice(-1 - period).join('').length
      } else cycle.chars += line.length
      cycle.matched++
      if (cycle.matched < (6 * COPIES - 1) * period || cycle.chars < COPIED_CHARS) continue
      const times = Math.floor(cycle.matched / period) + 1
      return {
        reason: `line cycle with period ${period} over ${times} cycles (${cycle.chars} repeated chars)`,
        keep: cycle.keep,
      }
    }
    return undefined
  }
}

/** omo restates the request in every handoff block, up to the part that says how things stand. */
const ASK_CLAUSE = /\bAsk:[\s\S]*?(?=\b(?:For you|You need|Now):)/g

/** A text without what differs between two tellings of the same: case, blanks, numbers and hashes. */
export const normalized = (text: string): string =>
  text
    .replace(ASK_CLAUSE, ' ')
    .toLowerCase()
    .replace(/\b[0-9a-f]{7,}\b/gi, '#')
    .replace(/\d[\d.,:/-]*/g, '#')
    .split(/\s+/)
    .filter((word) => word !== '')
    .join(' ')

export const wordsOf = (text: string): string[] => normalized(text).match(/[\p{L}\p{N}#]+/gu) ?? []

export function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let both = 0
  for (const one of a) if (b.has(one)) both++
  return a.size === 0 || b.size === 0 ? 0 : both / (a.size + b.size - both)
}

/** Remembers what one reply wrote. A counter is nothing new, the name of another recipient is. */
function novelty(): (text: string) => boolean {
  const seen = new Set<string>()
  return (text) => {
    const key = normalized(text)
    if (key === '' || seen.has(key)) return false
    seen.add(key)
    return true
  }
}

const REMEMBERED_CHARS = 512
const lettersIn = (line: string): number => (line.match(/[0-9A-Za-z]|[^\0-\x7f\u2500-\u259f]/gu) ?? []).length
const SHORTEST_PARAGRAPH = 64
const isLong = (chars: number, letters: number): boolean => chars >= SHORTEST_PARAGRAPH && letters >= 24

/** Code repeats one shape with other values, so its lines do not count: indented ones, and those that end like code. */
const IS_CODE = /^(?: {2,}|\t)(?![ \t]*(?:[-*+]|\d+[.)])[ \t])|[{}[\](;,>][\t-\r ]*$/

/** The same paragraph again and again with nothing new between. */
function watchParagraphs(): (line: string, start: number) => Collapse | undefined {
  let text = ''
  let shown = ''
  let letters = 0
  let start = 0
  let lastNew = -1
  let earlier: { text: string; start: number }[] = []
  const isNew = novelty()
  return (line, lineStart) => {
    if (HAS_TEXT.test(line)) {
      if (text === '') start = lineStart
      text += `${line}\n`
      letters += lettersIn(line)
      if (shown.length < REMEMBERED_CHARS) shown += `${line.slice(0, REMEMBERED_CHARS)}\n`
      return undefined
    }
    if (text === '') return undefined
    const paragraph = { text, start }
    if (isNew(shown)) lastNew = start
    const counts = isLong(text.length, letters)
    text = shown = ''
    letters = 0
    if (!counts) return undefined
    const repeated: number[] = []
    for (const one of earlier.toReversed()) {
      if (one.text !== paragraph.text) continue
      repeated.push(one.start)
      if (one.start <= lastNew) break
    }
    earlier = [...earlier.slice(-COPIED_CHARS / SHORTEST_PARAGRAPH), paragraph]
    const keep = repeated.at(-2)
    const times = repeated.length + 1
    if (keep === undefined || times < 6 || times * paragraph.text.length < COPIED_CHARS) return undefined
    return { reason: `paragraph repeated ${times} times within one message (${paragraph.text.length} chars)`, keep }
  }
}

/**
 * Two of three paragraphs of prose tell again what one of the 32 before them said. A word this reply has not used yet
 * makes a paragraph new, which omo does not ask: a list of packages or files has the same sentence for each of them,
 * and a git log the same three lines with another subject below.
 */
function watchEchoes(): (line: string, start: number) => Collapse | undefined {
  let shown = ''
  let chars = 0
  let letters = 0
  let start = 0
  let isFenced = false
  let isInsideFence = false
  let earlier: ReadonlySet<string>[] = []
  const used = new Set<string>()
  const usedInCode = new Set<string>()
  let recent: { isEcho: boolean; start: number }[] = []
  let hasNewCode = false
  const isNew = novelty()
  return (line, lineStart) => {
    if (HAS_TEXT.test(line)) {
      const isFence = /^\s*(?:```|~~~)/.test(line)
      if (isInsideFence || isFence) isFenced = true
      if (isFence) isInsideFence = !isInsideFence
      if (!isFenced && IS_CODE.test(line)) {
        for (const word of wordsOf(line.slice(0, REMEMBERED_CHARS))) {
          if (!used.has(word) && !usedInCode.has(word)) hasNewCode = true
          usedInCode.add(word)
        }
        return undefined
      }
      if (chars === 0) start = lineStart
      chars += line.length + 1
      letters += lettersIn(line)
      if (shown.length < REMEMBERED_CHARS) shown += `${line.slice(0, REMEMBERED_CHARS)}\n`
      return undefined
    }
    if (hasNewCode) recent = []
    hasNewCode = false
    if (chars === 0) return undefined
    const text = shown
    const isProse = !isFenced
    const counts = isProse && isLong(chars, letters)
    shown = ''
    chars = letters = 0
    isFenced = false
    if (!counts) {
      if (isProse && isNew(text)) recent = []
      return undefined
    }
    const words = new Set(wordsOf(text))
    if (words.size === 0) return undefined
    const isEcho = [...words].every((word) => used.has(word)) && earlier.some((one) => overlap(words, one) >= 0.5)
    for (const word of words) used.add(word)
    earlier = [...earlier.slice(-31), words]
    recent = [...recent.slice(1 - 12 * PATIENCE), { isEcho, start }]
    const echoes = recent.filter((one) => one.isEcho)
    if (echoes[0] === undefined || echoes.length < 8 * PATIENCE) return undefined
    return {
      reason: `${echoes.length} of the last ${recent.length} paragraphs restate an earlier paragraph of the same message`,
      keep: echoes[0].start,
    }
  }
}

/** Reads one block of a reply piece by piece, and answers once it is stuck. */
export function watchCollapse(): (delta: string) => Collapse | undefined {
  const runs = watchRuns()
  const periods = watchPeriods()
  const byLine = [watchLines(), watchParagraphs(), watchEchoes()]
  let offset = 0
  let line = ''
  let held = ''
  return (delta) => {
    // Half of a character waits for its other half.
    let text = held + delta
    held = /[\ud800-\udbff]$/.test(text) ? text.slice(-1) : ''
    if (held !== '') text = text.slice(0, -1)
    for (const piece of text.split(/(?<=\n)/)) {
      const scalars = [...piece]
      const period = periods(scalars, offset)
      let at = offset
      for (const scalar of period ? scalars.slice(0, period.index + 1) : scalars) {
        const run = runs(scalar, at)
        if (run !== undefined) return run
        at += scalar.length
      }
      if (period !== undefined) return period
      offset = at
      line += piece
      if (!piece.endsWith('\n')) continue
      const start = offset - line.length
      const whole = line.slice(0, -1)
      line = ''
      for (const watch of byLine) {
        const found = watch(whole, start)
        if (found !== undefined) return found
      }
    }
    return undefined
  }
}
