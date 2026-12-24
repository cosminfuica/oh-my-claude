import { describe, expect, test } from 'claude-code/testing'
import { secretRefusal } from '../hooks/memory-history'
import { redact, scanSecrets } from '../hooks/memory-secrets'
import { AWS_KEY } from './memory-world'

const REFERENCES = [
  'Authorization: Bearer <key>',
  'client_secret=[FILTERED]',
  'JSON.stringify({ password: process.env.TH_PASSWORD || "" })',
  'password: os.environ',
  'token: $GITHUB_TOKEN',
  'token = ${GITHUB_TOKEN}',
  'api_key: {{ api_key }}',
  'secret: REDACTED',
  'password: null',
  'secret: example',
  'Authorization: Bearer',
  'token: process.env.GITHUB_TOKEN',
  'secret: os.environ["SECRET"]',
  'api_key: env.API_KEY',
]
const SECRETS = [
  'password: hunter2Abrx9',
  'token=nullable-9fQ2xK7',
  'secret: exampleValue123',
  'api_key: $ecretValue9!x',
  'client_secret=abcDEF123456',
  'a p i _ k e y : hunter2Abrx9',
  'sk-proj-AbCdEf123456',
  AWS_KEY,
  ['ghp', 'Ab3dEf5hJ7kL9mN1pQ3rS5tU7vW9xY1zB3C5'].join('_'),
  'password=process.env.X||hunter2real',
  'token={{x}}realsecretvalue',
  'secret: os.environDEFAULT9xQ',
  'token: ${FOO}realsecret',
  'token: [FILTERED]realsecret',
  '-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----',
]

/** Words about a secret. They are masked in doubt, and never a reason to refuse a note. */
const WORDS = [
  "The user's locale is sk-SK and prices use EUR.",
  'Use sk-learn pipelines for the ranking model.',
  'Deploy token: stored in 1Password, vault "Infra".',
  'Staging login password: see .env.local',
  'Password: never commit it.',
  'the primary color token: brand-500',
  'Prefer `token: string` over `t: string`.',
  'token: `CI_TOKEN` in GitHub Actions',
  'Set `api_key=process.env.X`',
]

describe('credentials in memory', () => {
  test('a name of a secret is no secret, a value is', () => {
    expect(REFERENCES.filter((text) => scanSecrets(text).length > 0)).toEqual([])
    expect(SECRETS.filter((text) => scanSecrets(text).length === 0)).toEqual([])
    expect([...REFERENCES, ...WORDS].filter((text) => secretRefusal('n.md', text) !== undefined)).toEqual([])
    const passed = [...SECRETS, 'password: ghp_ABCDEFGHIJKLMNOP'].filter((text) => secretRefusal('n.md', text) === undefined)
    expect(passed.filter((text) => /\d/.test(text))).toEqual([])
  })

  test('only the value is masked', () => {
    expect(redact('connect({ password: "hunter2Abrx9", user: "bob" })')).toBe('connect({ ***, user: "bob" })')
    expect(redact('{"apiKey":"sk-proj-abcDEF123_456","url":"https://example.com/x"}')).toBe(
      '{"apiKey":"***","url":"https://example.com/x"}',
    )
    expect(redact('https://alice:s3cr3t-pat@gitlab.example.com/a.git')).toBe('https://***:***@gitlab.example.com/a.git')
    expect(redact('git@github.com:acme/memory.git')).toBe('***@github.com:acme/memory.git')
  })

  test('an invisible character does not hide a secret', () => {
    const tag = String.fromCodePoint(0xe0020)
    expect(redact(`before to${tag}ken=abc123456def after`)).toBe('before *** after')
    expect(redact('before x\u200bghp_AAAABBBBCCCCDDDD1111 after')).toBe('before x\u200b*** after')
  })

  test('a file is refused for new secrets, not for those it already held', () => {
    expect(secretRefusal('aws.md', `key ${AWS_KEY}`)).toBe(
      'memory: refused: aws.md contains secret-like content (aws_access_key); remove it and retry',
    )
    expect(secretRefusal('aws.md', `key ${AWS_KEY} and more`, `key ${AWS_KEY}`)).toBe(undefined)
    expect(secretRefusal(`${AWS_KEY}.md`, 'x')).toBe(
      'memory: refused: ***.md is a secret-like file name (aws_access_key)',
    )
  })
})
