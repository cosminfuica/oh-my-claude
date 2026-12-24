// Rules and messages from https://github.com/code-yeongyu/go-claude-code-comment-checker (MIT), rewritten.

export type Comment = { text: string; line: number }

/** A string literal: what opens and closes it, and what embeds code in it. Only `raw` ones have no escapes. */
type Quote = { open: string; close?: string; embeds?: string[]; raw?: boolean; multiline?: boolean }

/** How a language writes comments. `skip` names literals that hide comment marks and embed no code. */
type Syntax = { comment: RegExp; skip?: RegExp; strings?: Quote[]; kind?: 'js' | 'jsx' | 'python' | 'php' }

const DOUBLE: Quote = { open: '"' }
const SINGLE: Quote = { open: "'" }
const TRIPLE: Quote = { open: '"""', multiline: true }
const TRIPLE_SINGLE: Quote = { open: "'''", multiline: true }

/** shortcut: block comments nest one level deep, count the marks if a language needs more. */
const NESTED = String.raw`\/\*(?:\/\*[\s\S]*?\*\/|(?!\/\*)[\s\S])*?\*\/`
/** A `//` right after a colon is a web address, not a comment. */
const LINE = String.raw`(?<!:)\/\/[^\n]*`
const SLASHES = new RegExp(String.raw`${LINE}|\/\*[\s\S]*?\*\/`, 'y')
const HASH = /#[^\n]*/y
/** For languages where `#` also has other uses: only at the start of a word. */
const HASH_WORD = /(?<=^|[\s;])#(?!\{)[^\n]*/my
const CHARACTER = String.raw`'(?:\\[^\n'][^'\n]*|\\'|[^'\\\n])'`
/** A heredoc with its body. One that never ends, as in a fragment, takes the rest of the text. */
const heredoc = (open: string, name = String.raw`[A-Za-z_]\w*`): string =>
  String.raw`${open}(["'\`]?)(${name})\1[^\n]*\n(?:(?:[\s\S]*?\n)??[ \t]*\2\b|[\s\S]*$)`
const HEREDOC = heredoc(String.raw`(?<!<)<<-?[ \t]*`)
/** A text between brackets that may hold one more pair of the same. */
const BRACKETED = [
  [String.raw`\(`, String.raw`\)`],
  [String.raw`\[`, String.raw`\]`],
  [String.raw`\{`, String.raw`\}`],
  ['<', '>'],
]
  .map(([open, close]) => {
    const other = String.raw`[^${open}${close}]`
    return String.raw`${open}(?:\\[\s\S]|(?!\\)${other}|${open}${other}*${close})*${close}`
  })
  .join('|')

const C: Syntax = {
  comment: SLASHES,
  // Upstream's grammar reads a `//` after `#define` as part of the value.
  skip: /R"([^(\s"]*)\([\s\S]*?\)\1"|#[ \t]*define\b(?:\\[\s\S]|\/(?!\*)|[^\\\n/])*/y,
  strings: [DOUBLE, SINGLE],
}
const JS: Syntax = {
  comment: SLASHES,
  strings: [DOUBLE, SINGLE, { open: '`', embeds: ['${'], multiline: true }],
  kind: 'js',
}
const JSX: Syntax = { ...JS, kind: 'jsx' }
const JAVA: Syntax = { comment: SLASHES, strings: [TRIPLE, DOUBLE, SINGLE] }
const SHELL: Syntax = {
  comment: HASH_WORD,
  skip: new RegExp(HEREDOC, 'y'),
  strings: [
    { open: "$'", close: "'", multiline: true },
    { open: "'", raw: true, multiline: true },
    { open: '"', embeds: ['$(', '${'], multiline: true },
  ],
}
const HCL: Syntax = {
  comment: new RegExp(String.raw`(?<=^|[\s;])#[^\n]*|${LINE}|\/\*[\s\S]*?\*\/`, 'my'),
  skip: new RegExp(HEREDOC, 'y'),
  strings: [{ open: '"', embeds: ['${'] }],
}
const YAML: Syntax = {
  comment: /(?<=^|\s)#[^\n]*/my,
  // Block scalars, then quoted scalars: a quote inside a plain scalar opens nothing.
  skip: /(?<=^( *))(?:- +)*(?:[^\n#]*:)?[ \t]*(?:[&!]\S+[ \t]+)*[|>][-+\d]*[ \t]*(?:#[^\n]*)?\n(?:(?:\1 +[^\n]*|[ \t]*)(?:\n|$))*|(?<=^|[\s[{,])(?:"(?:\\[\s\S]|[^"\\])*"|'[^']*')/my,
}
const MARKUP: Syntax = {
  comment: /<!--[\s\S]*?-->/y,
  skip: /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|=\s*(?:"[^"]*"|'[^']*')/iy,
}

const BY_EXTENSION: Record<string, Syntax> = {
  py: { comment: HASH, strings: [TRIPLE, TRIPLE_SINGLE, DOUBLE, SINGLE], kind: 'python' },
  js: JSX,
  jsx: JSX,
  tsx: JSX,
  ts: JS,
  go: { comment: SLASHES, strings: [DOUBLE, SINGLE, { open: '`', raw: true, multiline: true }] },
  java: JAVA,
  kt: {
    comment: new RegExp(`${LINE}|${NESTED}`, 'y'),
    strings: [{ open: '"""', embeds: ['${'], raw: true, multiline: true }, { open: '"', embeds: ['${'] }, SINGLE],
  },
  scala: {
    comment: new RegExp(LINE, 'y'),
    skip: new RegExp(`${NESTED}|${CHARACTER}`, 'y'),
    strings: [
      { open: '"""', embeds: ['${'], raw: true, multiline: true },
      { open: '"', embeds: ['${'] },
    ],
  },
  c: C,
  h: C,
  cpp: C,
  cc: C,
  cxx: C,
  hpp: C,
  rs: {
    comment: new RegExp(`${LINE}|${NESTED}`, 'y'),
    skip: new RegExp(String.raw`(?<!\w)b?r(#*)"[\s\S]*?"\1|${CHARACTER}`, 'y'),
    strings: [{ open: '"', multiline: true }],
  },
  rb: {
    comment: /^=begin\b[\s\S]*?^=end\b[^\n]*|(?<=^|[\s;])#(?!\{)[^\n]*/my,
    skip: new RegExp(
      [
        heredoc('<<[-~]?', String.raw`[A-Z_]\w*`),
        String.raw`(?<=[(,=~|&!{]\s*)\/(?![ =])(?:\\[\s\S]|[^\/\\])+\/|(?<=\s)\/(?![ =])(?:\\.|[^\/\\\n])+\/`,
        String.raw`(?<=[\s(,=[{|&])%[qQwWiIrsx]?(?:${BRACKETED}|([|!/])[^\n]*?\3)|\?['"#]`,
      ].join('|'),
      'y',
    ),
    strings: [
      { open: '"', embeds: ['#{'], multiline: true },
      { open: '`', embeds: ['#{'] },
      { ...SINGLE, multiline: true },
    ],
  },
  sh: SHELL,
  bash: SHELL,
  cs: {
    comment: SLASHES,
    skip: /("{3,})[\s\S]*?\1|(?:\$@|@\$|@)"(?:""|[^"])*"/y,
    strings: [DOUBLE, SINGLE],
  },
  swift: {
    comment: new RegExp(LINE, 'y'),
    skip: new RegExp(String.raw`${NESTED}|(#+)"[\s\S]*?"\1`, 'y'),
    strings: [
      { ...TRIPLE, embeds: ['\\('] },
      { open: '"', embeds: ['\\('] },
    ],
  },
  ex: {
    comment: HASH_WORD,
    skip: new RegExp(
      String.raw`\?\\?.|~[a-zA-Z]+(?:("""|''')[\s\S]*?\1|([/|"'])(?:\\.|(?!\2)[^\\])*\2|${BRACKETED})`,
      'y',
    ),
    strings: [{ ...TRIPLE, embeds: ['#{'] }, TRIPLE_SINGLE, { open: '"', embeds: ['#{'], multiline: true }, SINGLE],
  },
  lua: {
    comment: /--(?:\[(=*)\[[\s\S]*?\]\1\]|[^\n]*)/y,
    skip: /\[(=*)\[[\s\S]*?\]\1\]/y,
    strings: [DOUBLE, SINGLE],
  },
  php: {
    comment: new RegExp(String.raw`#(?!\[)[^\n]*|${LINE}|\/\*[\s\S]*?\*\/`, 'y'),
    skip: new RegExp(heredoc('<<<[ \t]*'), 'y'),
    strings: [
      { open: '"', embeds: ['{$'], multiline: true },
      { ...SINGLE, multiline: true },
    ],
    kind: 'php',
  },
  ml: {
    comment: /\(\*(?:\(\*[\s\S]*?\*\)|(?!\(\*)[\s\S])*?\*\)/y,
    skip: new RegExp(String.raw`\{(\w*)\|[\s\S]*?\|\1\}|${CHARACTER}`, 'y'),
    strings: [{ open: '"', multiline: true }],
  },
  sql: {
    comment: /--[^\n]*/y,
    skip: /\/\*[\s\S]*?\*\/|(\$\w*\$)[\s\S]*?\1/y,
    strings: [
      { open: "'", raw: true, multiline: true },
      { open: '"', raw: true },
      { open: '`', raw: true },
    ],
  },
  html: MARKUP,
  svelte: MARKUP,
  css: { comment: /\/\*[\s\S]*?\*\//y, skip: /url\([^)"']*\)/y, strings: [DOUBLE, SINGLE] },
  yaml: YAML,
  toml: {
    comment: HASH,
    strings: [TRIPLE, { ...TRIPLE_SINGLE, raw: true }, DOUBLE, { open: "'", raw: true }],
  },
  tf: HCL,
  dockerfile: { comment: /(?<=^[ \t]*)#[^\n]*/my, skip: new RegExp(HEREDOC, 'y') },
  proto: { comment: SLASHES, strings: [DOUBLE, SINGLE] },
  cue: {
    comment: new RegExp(LINE, 'y'),
    skip: /(#+)"[\s\S]*?"\1/y,
    strings: [
      { ...TRIPLE, embeds: ['\\('] },
      { open: '"', embeds: ['\\('] },
    ],
  },
}
const ALIASES: Record<string, string> = {
  mjs: 'js',
  cjs: 'js',
  mts: 'ts',
  cts: 'ts',
  exs: 'ex',
  mli: 'ml',
  htm: 'html',
  yml: 'yaml',
  hcl: 'tf',
}

/** What may stand before a value: there a `/` starts a regular expression and a `<` an element. */
const BEFORE_VALUE =
  /(?:[(,=:[!&|?{};*%^~<>]|(?<!\+)\+|(?<!-)-|\b(?:return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await|instanceof))$/
const REGEX_LITERAL = /\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\/[a-z]*/y
const ELEMENT = /<(?![\w$]+(?:\s*,|\s+extends\b))(?:[A-Za-z_$]|>)/y
const CLOSING_TAG = /<\/[^<>]*>/y
/** After one of these a text at the start of a line is a value, not a docstring. */
const PYTHON_VALUE = /[=(,[{+%\\]$/

function syntaxOf(path: string): Syntax | undefined {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const extension = name.slice(name.lastIndexOf('.') + 1)
  const language = ALIASES[extension] ?? extension
  return Object.hasOwn(BY_EXTENSION, language) ? BY_EXTENSION[language] : undefined
}

/** Every comment of a source text, then every docstring, as upstream lists them. Unclear text yields nothing. */
export function findComments(path: string, source: string): Comment[] {
  const syntax = syntaxOf(path)
  if (syntax === undefined) return []
  const { kind, strings = [] } = syntax
  const lines = source.replaceAll('\r\n', '\n')
  const text =
    kind === 'php'
      ? lines.replace(/(?:^|\?>)[\s\S]*?(?:<\?(?:php\b|=)|$)/g, (html) => html.replace(/[^\n]/g, ' '))
      : lines
  const found: { text: string; at: number }[] = []
  const docstrings: typeof found = []
  const match = (pattern: RegExp | undefined, at: number): string => {
    if (pattern === undefined) return ''
    pattern.lastIndex = at
    return pattern.exec(text)?.[0] ?? ''
  }

  /** Reads a string from `at` and answers where it ends. One left open hides the rest of its line. */
  const readString = (at: number, { open, close = open, embeds = [], raw, multiline }: Quote): number => {
    let i = at + open.length
    while (i < text.length && !text.startsWith(close, i)) {
      const embed = embeds.find((mark) => text.startsWith(mark, i))
      if (embed !== undefined) i = readCode(i + embed.length, embed.at(-1) === '(' ? ')' : '}')
      else if (!raw && text[i] === '\\') i += 2
      else if (!multiline && text[i] === '\n') return i
      else i++
    }
    return i + close.length
  }

  /** Reads one JSX element, whose own text may hold any comment mark. */
  const readElement = (at: number): number => {
    let i = at + 1
    while (i < text.length && text[i] !== '>') {
      if (text.startsWith('/>', i)) return i + 2
      if (text[i] === '{') i = readCode(i + 1, '}')
      else if (text[i] === '"' || text[i] === "'") i = readString(i, { open: text[i]!, raw: true, multiline: true })
      else i++
    }
    i++
    while (i < text.length) {
      const closing = match(CLOSING_TAG, i)
      if (closing !== '') return i + closing.length
      if (text[i] === '{') i = readCode(i + 1, '}')
      else if (match(ELEMENT, i) !== '') i = readElement(i)
      else i++
    }
    return i
  }

  const readCode = (at: number, close?: '}' | ')'): number => {
    const open = close === ')' ? '(' : '{'
    let depth = 0
    let i = at
    let end = at
    while (i < text.length) {
      const char = text[i]!
      if (/\s/.test(char)) {
        i++
        continue
      }
      const comment = match(syntax.comment, i)
      if (comment !== '') {
        found.push({ text: comment, at: i })
        i += comment.length
        continue
      }
      if (close !== undefined && char === open) depth++
      if (char === close && depth-- === 0) return i + 1
      const start = i
      const quote = strings.find((one) => text.startsWith(one.open, i))
      const skipped = match(syntax.skip, i)
      if (skipped !== '') i += skipped.length
      else if (quote !== undefined) i = readString(i, quote)
      else if (char === '\\') i += 2
      else if (kind === 'js' || kind === 'jsx') {
        const isValue = end === at || BEFORE_VALUE.test(text.slice(Math.max(at, end - 12), end))
        if (isValue && kind === 'jsx' && match(CLOSING_TAG, i) !== '') i += match(CLOSING_TAG, i).length
        else if (isValue && kind === 'jsx' && match(ELEMENT, i) !== '') i = readElement(i)
        else i += (isValue && match(REGEX_LITERAL, i).length) || 1
      } else i++
      if (kind === 'python' && quote?.multiline) pushDocstring(start, i, text.slice(at, end))
      end = i
    }
    return i
  }

  /** A docstring counts by the lines that open and close it, as upstream lists them. */
  const pushDocstring = (start: number, end: number, before: string): void => {
    const lineAt = (at: number) => text.lastIndexOf('\n', at - 1) + 1
    if (text.slice(lineAt(start), start).trim() !== '' || PYTHON_VALUE.test(before)) return
    const mark = text.slice(start, start + 3)
    for (const at of new Set([start, end - 3]))
      if (text.startsWith(mark, at) && text.slice(lineAt(at), at).trim() === '')
        docstrings.push({ text: text.slice(at).split('\n', 1)[0]!, at })
  }

  readCode(0)
  return [found, docstrings].flatMap((list) => {
    let line = 1
    let counted = 0
    return list.map(({ text: comment, at }) => {
      for (; counted < at; counted++) if (text[counted] === '\n') line++
      return { text: comment, line }
    })
  })
}

const BDD = /^(?:given|when|then|arrange|act|assert|when & then|when&then)$/i
const DIRECTIVE =
  /^(?:type:|noqa|pyright:|ruff:|mypy:|pylint:|flake8:|pyre:|pytype:|eslint-disable|eslint-ignore|prettier-ignore|ts-ignore|ts-expect-error|clippy:|allow|deny|warn|forbid)/i
const MEMO = new RegExp(
  [
    'add|after this|before this|delete|here we|implement|note:|previously|refactor|replace|remove',
    String.raw`(?:changed?|convert(?:ed)?|modified|modify|moved?|migrated?|renamed?|switch(?:ed)?|updated?)\s*(?:from|to)`,
    String.raw`now\s*(?:we|this|it)|this\s*(?:implement|add|remove|change|fix)|was\s*changed|[a-z]+\s*->\s*[a-z]`,
  ]
    .map((words) => `^(?:${words})`)
    .join('|'),
  'i',
)

const isExempt = (text: string): boolean =>
  text.startsWith('#!') ||
  BDD.test(text.replace(/^(?:#|\/\/|--)/, '').trim()) ||
  DIRECTIVE.test(
    text
      .replace(/^(?:#|\/\/|\/\*|--)/, '')
      .trim()
      .replace(/^@\s*/, ''),
  )

const isMemo = (text: string): boolean =>
  MEMO.test(
    ['#', '//', '/*', '--', '*'].reduce(
      (rest, mark) => (rest.startsWith(mark) ? rest.slice(mark.length).trim() : rest),
      text,
    ),
  )

export function newComments(path: string, after: string, before = ''): Comment[] {
  const key = ({ text }: Comment) => text.trim().toLowerCase()
  const known = new Set(findComments(path, before).map(key))
  return findComments(path, after).filter((comment) => !isExempt(comment.text.trim()) && !known.has(key(comment)))
}

const MEMO_ALERT = `🚨 AGENT MEMO COMMENT DETECTED - CODE SMELL ALERT 🚨

⚠️  AGENT MEMO COMMENTS DETECTED - THIS IS A CODE SMELL  ⚠️

You left "memo-style" comments that describe WHAT you changed or HOW you implemented something.
These are typically signs of an AI agent leaving notes for itself or the user.

Examples of agent memo patterns detected:
  - "Changed from X to Y", "Modified to...", "Updated from..."
  - "Added new...", "Removed...", "Refactored..."
  - "This implements...", "Here we...", "Now this..."
  - "Note:", "Implementation of..."
WHY THIS IS BAD:
  1. Code should be self-documenting - if you need to explain what changed, the code isn't clear enough
  2. These comments become outdated instantly and mislead future readers
  3. Git history already tracks what changed - comments duplicate this poorly
  4. It's a sign of rushing without proper refactoring

ACTION REQUIRED:
  -> REMOVE these memo comments immediately
  -> If the code needs explanation, refactor it to be clearer instead
  -> Use meaningful variable/function names that explain intent
  -> Let git commit messages document the "what" and "why"

Detected agent memo comments:
`
const GUIDE = `Your recent changes contain comments or docstrings, which triggered this hook.
You need to take immediate action. You must follow the conditions below.
(Listed in priority order - you must always act according to this priority order)

CRITICAL WARNING: This hook message MUST NEVER be ignored, even if you receive it multiple times.
You MUST provide corresponding explanation or action for EACH occurrence of this message.
Ignoring this message or failing to respond appropriately is strictly prohibited.

PRIORITY-BASED ACTION GUIDELINES:

1. This is a comment/docstring that already existed before
	-> Explain to the user that this is an existing comment/docstring and proceed (justify it)

2. This is a newly written comment: but it's in given, when, then format
	-> Tell the user it's a BDD comment and proceed (justify it)
	-> Note: This applies to comments only, not docstrings

3. This is a newly written comment/docstring: but it's a necessary comment/docstring
	-> Tell the user why this comment/docstring is absolutely necessary and proceed (justify it)
	-> Examples of necessary comments: complex algorithms, security-related, performance optimization, regex, mathematical formulas
	-> Examples of necessary docstrings: public API documentation, complex module/class interfaces
	-> IMPORTANT: Most docstrings are unnecessary if the code is self-explanatory. Only keep truly essential ones.

4. This is a newly written comment/docstring: but it's an unnecessary comment/docstring
	-> Apologize to the user and remove the comment/docstring.
	-> Make the code itself clearer so it can be understood without comments/docstrings.
	-> For verbose docstrings: refactor code to be self-documenting instead of adding lengthy explanations.

MANDATORY REQUIREMENT: You must acknowledge this hook message and take one of the above actions.
Review in the above priority order and take the corresponding action EVERY TIME this appears.

REMINDER: These rules apply to ALL your future code, not just this specific edit. Always be deliberate and cautious when writing comments - only add them when absolutely necessary.

Detected comments/docstrings:
`

export function commentMessage(path: string, comments: readonly Comment[]): string {
  const memos = comments.map((one) => ({ ...one, text: one.text.trim() })).filter(({ text }) => isMemo(text))
  const heading =
    memos.length === 0
      ? 'COMMENT/DOCSTRING DETECTED - IMMEDIATE ACTION REQUIRED\n\n'
      : `${MEMO_ALERT}${memos.map(({ line, text }) => `  - Line ${line}: ${text}\n`).join('')}\n---\n\n`
  const list = comments.map(({ line, text }) => `\t<comment line-number="${line}">${text}</comment>\n`).join('')
  return `${heading}${GUIDE}<comments file="${path}">\n${list}</comments>`
}
