import type { On, ToolCallInput, ToolCallResult } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'
import { redactOutput } from '../hooks/output-secrets'
import { world } from './world'

const GITHUB = `ghp${'_'}${'a1B2'.repeat(9)}`
const ANTHROPIC = `sk${'-'}ant-${'x9'.repeat(12)}`
const JWT = `${btoa('{"alg":"HS256"}').replaceAll('=', '')}.${btoa('{"sub":"1"}').replaceAll('=', '')}.c2ln`
const key = (body: string) => `-----BEGIN RSA ${'PRIVATE'} KEY-----\n${body}\n-----END RSA ${'PRIVATE'} KEY-----`

describe('what is masked', () => {
  for (const [name, text, masked] of [
    ['an assignment', 'export API_KEY=abc123 USER=me', 'export API_KEY=<redacted> USER=me'],
    ['a quoted one with spaces', 'db_password="a b\\" c" x', 'db_password="<redacted>" x'],
    ['a bearer token', 'Authorization: Bearer abc.def-123', 'Authorization: Bearer <redacted>'],
    ['known tokens', `a ${GITHUB} b ${ANTHROPIC}`, 'a <redacted> b <redacted>'],
    ['a token in colours', `\x1b[31m${GITHUB.slice(0, 9)}\x1b[0m${GITHUB.slice(9)}`, '<redacted>'],
    ['a JSON web token', `jwt ${JWT}`, 'jwt <redacted>'],
    ['a private key', `a\n${key('b')}\nc`, 'a\n<redacted>\nc'],
    ['a private key that is cut off', key('b').slice(0, 40), '<redacted>'],
  ] as const)
    test(name, () => expect(redactOutput(text)).toBe(masked))

  test('plain output stays', () => {
    const text = 'src/token.ts:3: const key = next()\nmonkey=1 KEY=\ncommit 3f786850e387550fdab836ed7e6dc881de23001b\n'
    expect(redactOutput(text)).toBe(text)
  })

  test('long hostile output takes no time', () => {
    const startedAt = performance.now()
    for (const word of ['password', '\x1b]', 'key="', 'a.', '-----BEGIN PRIVATE KEY'])
      redactOutput(word.repeat(50_000))
    expect(performance.now() - startedAt).toBeLessThan(2000)
  })
})

const ON = { '.oh-my-claude/settings.jsonc': '{"tools": {"bash": {"redactSecretsInOutput": true}}}' }
const SECRET = 'API_KEY=abc123'
const BASH = { tool: 'Bash', command: 'env' } as const
const answerWith = (on: On, answer: ToolCallResult) => on('tool.call', () => answer)
const shell = { result: { stdout: SECRET, stderr: '', interrupted: false }, text: SECRET }
const KEY_LIKE_FOLDER = '/tmp/-w-my-sk-tools'

describe('the setting', () => {
  test('is off by default', async ($, on) => {
    world(on)
    answerWith(on, shell)
    expect(await $.tool.call(BASH)).toMatchObject(shell)
  })

  test('masks what the model reads and what is shown of a command', async ($, on) => {
    world(on, ON)
    answerWith(on, shell)
    const { result, text } = await $.tool.call(BASH)
    expect(text).toBe('API_KEY=<redacted>')
    expect(result).toEqual({ stdout: 'API_KEY=<redacted>', stderr: '', interrupted: false })
  })

  test('masks a command that failed', async ($, on) => {
    world(on, ON)
    answerWith(on, { result: {}, isError: true, text: `Exit code 1\n${SECRET}` })
    expect((await $.tool.call(BASH)).deny).toBe('Exit code 1\nAPI_KEY=<redacted>')
  })

  test('leaves the path of the output file alone', async ($, on) => {
    world(on, ON)
    const paths = { backgroundOutputPath: `${KEY_LIKE_FOLDER}/tasks/b1.output`, persistedOutputPath: `${KEY_LIKE_FOLDER}/tool-results/t` }
    answerWith(on, { result: { ...shell.result, ...paths }, text: `${SECRET} is in ${paths.persistedOutputPath}` })
    expect((await $.tool.call(BASH)).result).toEqual({ ...shell.result, stdout: 'API_KEY=<redacted>', ...paths })
  })

  for (const [path, content] of [
    [`${KEY_LIKE_FOLDER}/tasks/b1.output`, 'API_KEY=<redacted>'],
    ['C:\\Temp\\claude\\x\\tasks\\b1.output', 'API_KEY=<redacted>'],
    ['C:\\Users\\me\\.claude\\projects\\x\\tool-results\\toolu_1.txt', 'API_KEY=<redacted>'],
    ['/w/.env', SECRET],
  ] as const)
    test(`Read of ${path}`, async ($, on) => {
      world(on, ON)
      answerWith(on, { result: { file: { filePath: path, content: SECRET } }, text: SECRET })
      const read: ToolCallInput = { tool: 'Read', tool_use_id: 't', file_path: path }
      expect((await $.tool.call(read)).result).toEqual({ file: { filePath: path, content } })
    })
})
