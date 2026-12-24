export type SecretClass =
  | 'aws_access_key'
  | 'credential_assignment'
  | 'authorization_header'
  | 'openai_key'
  | 'vendor_token'
  | 'pem_block'
  | 'split_credential_assignment'

export type SecretMatch = { class: SecretClass; start: number; end: number }

const VALUE_CHAR = '[^\\s"\'`<>,}\\])]'
/** Values that only refer to a secret. Each must be the whole value: `${FOO}secret` is still a secret. */
const REFERENCE = [
  'process\\.env\\.[A-Za-z_][A-Za-z0-9_]*',
  'os\\.environ(?:\\.get\\(|\\[)?',
  'env\\.[A-Za-z_][A-Za-z0-9_]*',
  '\\$\\{[A-Za-z_][A-Za-z0-9_]*\\}',
  '\\$[A-Za-z_][A-Za-z0-9_]*',
  '\\{\\{[^}\\n]*\\}\\}',
  '\\[(?:redacted|filtered)\\]',
  '(?:redacted|filtered)',
  '(?:bearer|changeme|placeholder|example|none|null|undefined|true|false)',
].join('|')
const NOT_REFERENCE = `(?!(?:${REFERENCE})(?!${VALUE_CHAR}))`

const quoted = (quote: string, min: number) =>
  `${quote}(?!(?:${REFERENCE})${quote})(?=[^\\s<${quote}])(?:\\\\[^\\r\\n]|[^${quote}\\\\\\r\\n]){${min},256}${quote}`
const assigned = (min: number) =>
  `(?:${quoted('"', min)}|${quoted("'", min)}|["']${NOT_REFERENCE}${VALUE_CHAR}{${Math.max(1, min - 1)},256}|${NOT_REFERENCE}${VALUE_CHAR}{${min},256})`

const PATTERNS: readonly (readonly [SecretClass, string, string])[] = [
  ['aws_access_key', '\\bAKIA[0-9A-Z]{16}\\b', 'g'],
  [
    'credential_assignment',
    `\\b(?:bearer|token|api[_-]?key|secret|password|passwd|pwd)["']?\\s*[=:]\\s*${assigned(1)}`,
    'gi',
  ],
  ['authorization_header', `\\bAuthorization\\s*:\\s*Bearer\\s+${NOT_REFERENCE}${VALUE_CHAR}{1,256}`, 'gi'],
  ['openai_key', '\\bsk-(?:proj-)?[-_A-Za-z0-9]+\\b', 'g'],
  ['vendor_token', '\\b(?:ghp|github_pat|glpat|xox[baprs])[-_][-_A-Za-z0-9]+\\b', 'g'],
  ['pem_block', '-----BEGIN ([A-Za-z0-9 ]{1,64})-----[\\s\\S]*?-----END \\1-----', 'g'],
  [
    'split_credential_assignment',
    `(?:${['authorization', 'password', 'passwd', 'secret', 'token', 'api_key', 'apikey']
      .map((word) => [...word].join('\\s*').replace('_', '[_-]'))
      .join('|')})["']?\\s*[:=]\\s*${assigned(6)}`,
    'gi',
  ],
]

/** The text without invisible characters, which could split a secret, and where each character came from. */
function shadowOf(text: string, stand: '' | ' '): { shadow: string; from: number[] } {
  let shadow = ''
  const from: number[] = []
  let at = 0
  for (const char of text) {
    const kept = char === '\u00a0' ? ' ' : /[\p{Cf}\u0000-\u0008\u000b-\u001f]/u.test(char) ? stand : char
    shadow += kept
    for (let unit = 0; unit < kept.length; unit += 1) from.push(at + unit)
    at += char.length
  }
  return { shadow, from }
}

/** The shortest text of a class that is a credential. Shorter ones are words, such as "password: see the vault". */
const LEAST: Partial<Record<SecretClass, number>> = {
  credential_assignment: 8,
  split_credential_assignment: 8,
  openai_key: 20,
}

/** True when a match holds a credential and not a word about one: long enough, with letters and digits in one piece. */
function isCredential(name: SecretClass, match: string): boolean {
  const least = LEAST[name]
  if (least === undefined) return true
  const value = name === 'openai_key' ? match : match.replace(/^[^:=]*[:=]\s*["']?/, '')
  return value.length >= least && value.split(/[^a-z0-9]+/i).some((part) => /[a-z]/i.test(part) && /\d/.test(part))
}

/** The credentials of a text, without the doubtful matches that `scanSecrets` finds. For what gets refused. */
export const scanCredentials = (text: string): SecretMatch[] => scanSecrets(text, isCredential)

/**
 * Finds text that looks like a credential, in doubt too, so it fits for masking. Only the class and the span are
 * reported, never the value.
 * shortcut: a secret glued to a word by an invisible character is found up to that character, upgrade when text from
 * strangers is screened.
 */
export function scanSecrets(
  text: string,
  counts: (name: SecretClass, match: string) => boolean = () => true,
): SecretMatch[] {
  const found: SecretMatch[] = []
  for (const stand of ['', ' '] as const) {
    const { shadow, from } = shadowOf(text, stand)
    for (const [name, source, flags] of PATTERNS)
      for (const match of shadow.matchAll(new RegExp(source, flags))) {
        if (!counts(name, match[0])) continue
        const start = from[match.index] ?? 0
        const end = (from[match.index + match[0].length - 1] ?? 0) + 1
        if (!found.some((one) => one.start <= start && one.end >= end)) found.push({ class: name, start, end })
      }
  }
  return found.sort((a, b) => a.start - b.start || a.end - b.end)
}

/** Keeps `"key": "` and the closing quote around a masked value, so JSON stays JSON. */
const maskOf = (span: string): string => {
  const [, key, quote] = /^([^"'\r\n]*["']\s*[:=]\s*)(["'])[^\r\n]*\2$/.exec(span) ?? []
  return key === undefined ? '***' : `${key}${quote}***${quote}`
}

/** Masks credentials and the user part of URLs with `***`. */
export function redact(text: string): string {
  const bare = text
    .replace(/\b([a-z][a-z0-9+.-]{0,30}:\/\/)([^/@\s:]{1,256})(:[^/@\s]{0,256})?@/gi, (_all, scheme, _user, password) =>
      password === undefined ? `${scheme}***@` : `${scheme}***:***@`,
    )
    .replace(/(^|[\s'"(<])[^\s:/@]{1,256}@([^\s:/@]{1,256}):/g, '$1***@$2:')
  let masked = ''
  let at = 0
  for (const { start, end } of scanSecrets(bare)) {
    if (start >= at) masked += bare.slice(at, start) + maskOf(bare.slice(start, end))
    at = Math.max(at, end)
  }
  return masked + bare.slice(at)
}
