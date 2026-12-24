const INJECTED_BLOCK = /<(omo-[a-z0-9-]+-(?:pointer|mode)|ultrawork-mode|omo-ultrawork-reminder)>[\s\S]*?<\/\1>/gi
/** A paste as Claude Code marks it. Both tags carry its id, so a tag inside the paste does not end it. */
const PASTED = /<pasted_content id="(\w+)"[^>]*>[\s\S]*?<\/pasted_content id="\1">/g
/** Pastes and images, as their placeholders, that open a prompt. */
export const LEAD = String.raw`^\s*(?:\[(?:Image|Pasted text)\b[^\]\n]*\]\s*)*`
const NOTHING_TYPED = new RegExp(`${LEAD}$`)
/**
 * The sender header that opens a message relayed from another session: `[REPORT]`, `[a via b -> c, note]`,
 * `Name (id), recipient:` or `Name (id) to recipient:`. A bracketed prose arrow (`[step 1 -> step 2]`) is none.
 */
const RELAY_HEADER =
  /^\s*(?:\[(?:[A-Z][A-Z0-9_-]{2,}|[\w.:@#-]+(?: via [\w.:@#-]+)* -> [\w.:@#-]+[^\]\n]{0,160})\]|[A-Z][\w.-]{0,30} \([^()\s]{1,40}\)(?:, | to )[\w.-]{1,40}:)/
/** Text that is not its author's own words: code, block quotes, quoted words and links. */
const QUOTED = [
  /^ {0,3}(([`~])\2{2,})[^\n]*(?:\n[\s\S]*?^ {0,3}\1\2*[ \t]*\r?$|[\s\S]*)/gm,
  /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g,
  /^ {0,3}>[^\n]*/gm,
  /"[^"\n]*"|\u201C[^\u201D\n]*\u201D/g,
  // Opens after a non-word character and closes before one, so the apostrophes in "don't" or "it's" never pair up.
  /(?<![\w'])'[^'\n]{1,200}'(?![\w])|\u2018[^\u2019\n]{1,200}\u2019|[\u300C\u300E][^\u300D\u300F\n]*[\u300D\u300F]/g,
  /(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`]+/gi,
]
/** "Do not load a or b": masked up to the next clause. A comma ends no clause; `but`, `then` or a dash does. */
const NEGATED_INVOCATION =
  /\b(?:do\s+not|don['\u2019]t|dont|never)\s+(?:load|use|run|invoke|start|trigger|arm|enable)\b[^.;:!?\n]*?(?=[.;:!?\n]|\s(?:but|then|instead|however)\b|\s[\u2014\u2013-]\s|$)/gi
/** "avoid ulw", "no ultrawork": only the keyword list that is forbidden, so "No ulw-loop, just ulw this" still asks. */
const PROHIBITED_ITEM = String.raw`(?:mass[-\s]?)?(?:ultrawork|ulw)(?:[-_](?:loop|plan|research|execute|mass))?\b`
const PROHIBITED_KEYWORD = new RegExp(
  String.raw`\b(?:avoid(?:ing)?|skip(?:ping)?|without|instead\s+of|no|not|never|do\s+not|don['\u2019]t|dont)\s+(?:(?:using|use\s+of|the|an?)\s+)?` +
    String.raw`${PROHIBITED_ITEM}(?:(?:\s*,\s*${PROHIBITED_ITEM})*\s*,?\s*(?:or|and|nor|\/)\s*${PROHIBITED_ITEM})?`,
  'gi',
)

const NOT_AFTER_IDENTIFIER = String.raw`(?<![A-Za-z0-9][-_.]|[/\\])`
const NOT_BEFORE_PATH = String.raw`(?![-_.]?[A-Za-z0-9]*[/\\])`
const SEGMENT_END = String.raw`(?![-_.]?[A-Za-z0-9])`
/** A chained skill word may follow when it ends there: `mass ulw-loop` counts, `mass-ulw-loop-runner` does not. */
const NOT_INTO_IDENTIFIER = String.raw`(?![-_](?!(?:loop|plan|research|execute|mass)${SEGMENT_END})[A-Za-z0-9]|\.[A-Za-z0-9])`

export const wordPattern = (body: string): RegExp =>
  new RegExp(String.raw`${NOT_AFTER_IDENTIFIER}\b${body}\b${NOT_INTO_IDENTIFIER}${NOT_BEFORE_PATH}`, 'i')

/** Keeps offsets, and keeps the words around a hole apart, so removing text never forms a new name. */
const mask = (region: string): string => region.replace(/[^\r\n]/g, '\0')

/** Blanks what the author of a text only passes on: a message relayed from another session, or what `QUOTED` finds. */
export const maskQuoted = (text: string): string =>
  RELAY_HEADER.test(text) ? mask(text) : QUOTED.reduce((masked, pattern) => masked.replace(pattern, mask), text)

/**
 * Leaves of a prompt only the person's own request: no pastes, injected blocks, relayed or quoted text, and no keywords
 * that are named only to forbid them. A paste that comes with no typed words may be the request, so it stays.
 */
export function stripQuotedRegions(text: string): string {
  const typed = text.replace(PASTED, '\n[Pasted text]\n')
  return maskQuoted((NOTHING_TYPED.test(typed) ? text : typed).replace(INJECTED_BLOCK, mask))
    .replace(NEGATED_INVOCATION, mask)
    .replace(PROHIBITED_KEYWORD, mask)
}
