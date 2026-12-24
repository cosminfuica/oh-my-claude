import type { ToolCallInput, ToolCallResult } from 'claude-code'
import type { Config } from './config'

const REDACTED = '<redacted>'
/** Colours and other terminal codes. They could split a secret, and a model has no use for them. */
const TERMINAL_CODE = /\x1b(?:\][\s\S]*?(?:\x07|\x1b\\|$)|\[[^@-~]*[@-~]|[()*+][\s\S]|[^\][()*+])/g
const PRIVATE_KEY =
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|$)/g
/**
 * A secret-named assignment with its value, a bearer token, another assignment's name, or one word. The first lookahead
 * keeps the search for the name fast on long words.
 */
const PIECE = new RegExp(
  [
    String.raw`(?=[a-z_]\w*=)((?:\w*_)?(?:key|token|secret|auth|authorization)|\w*password\w*)=([ \t]*)(?:(["'])(?:\\[^\r\n]|(?!\3)[^\\\r\n])*(\3?)|([^\s'"]*))`,
    String.raw`(bearer(?:\s+|=\s*))(?=[a-z]*[0-9_./+~=-])[\w./+~=-]{8,}`,
    String.raw`[a-z_]\w*=`,
    String.raw`[\w./+~=-]+`,
  ].join('|'),
  'gi',
)
const KNOWN_TOKEN =
  /(?:^|[^A-Za-z0-9])(?:(?:gh[porsu]_|github_pat_|xox[abprso]-|sk-(?:ant-|proj-)?)[\w./+~=-]+|AKIA[A-Z0-9]{16}|AIza[\w-]{35})/
const JWT = /^([\w-]+)\.[\w-]+\.[\w-]*\.?$/

function isToken(word: string): boolean {
  if (KNOWN_TOKEN.test(word)) return true
  const header = JWT.exec(word)?.[1]
  if (header === undefined) return false
  try {
    const value: unknown = JSON.parse(atob(header.replaceAll('-', '+').replaceAll('_', '/')))
    return typeof value === 'object' && value !== null && 'alg' in value && typeof value.alg === 'string'
  } catch {
    return false
  }
}

/** Replaces what looks like a credential with `<redacted>`. The name in front of it stays. */
export function redactOutput(text: string): string {
  return text
    .replace(TERMINAL_CODE, '')
    .replace(PRIVATE_KEY, REDACTED)
    .replace(PIECE, (word: string, name?: string, space = '', quote = '', end = '', bare = '', bearer?: string) => {
      if (name !== undefined && quote + bare !== '')
        return `${isToken(name) ? REDACTED : name}=${space}${quote}${REDACTED}${end}`
      if (bearer !== undefined) return bearer + REDACTED
      return isToken(word) ? REDACTED : word
    })
}

/** Files that hold the output of a command: one that runs in the background, or one that was too long to show. */
const OUTPUT_FILE = /[\\/](?:tasks[\\/][\w-]+\.output|tool-results[\\/][^\\/]+)$/

const COMMANDS = new Set<string>(['Bash', 'PowerShell'])
/** The fields of a result that hold output. The others are Claude Code's own words, such as the path of a file. */
const OUTPUT_FIELDS = new Set(['stdout', 'stderr', 'content', 'text'])

/** The answer of a command without the credentials in its output. Undefined when it stays as it is. */
export function redactAnswer(e: ToolCallInput, answer: ToolCallResult, config: Config): ToolCallResult | undefined {
  if (!config.tools.bash.redactSecretsInOutput || answer.deny !== undefined) return undefined
  if (!COMMANDS.has(e.tool) && !(e.tool === 'Read' && OUTPUT_FILE.test(e.file_path))) return undefined
  const text = redactOutput(answer.text ?? '')
  if (answer.isError) return text === answer.text ? undefined : { deny: text }
  const record = JSON.stringify(answer.result)
  const result: unknown = JSON.parse(record, (field, value) =>
    typeof value === 'string' && OUTPUT_FIELDS.has(field) ? redactOutput(value) : value,
  )
  if (JSON.stringify(result) === record) return undefined
  // Without its `ref`, Claude Code shows and stores this result, and words what the model reads from it.
  const { ref: _ref, ...rest } = answer
  return { ...rest, text, result }
}
