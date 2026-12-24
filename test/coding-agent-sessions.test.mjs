import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { connect } from '../plugins/oh-my-claude/skills/coding-agent-sessions/scripts/cas.mjs'

const program = join(import.meta.dirname, '../plugins/oh-my-claude/skills/coding-agent-sessions/scripts/cas.mjs')
const at = '2026-06-10T06:56:20.048Z'
const user = (content, more) => ({
  type: 'user',
  timestamp: at,
  cwd: '/tmp/work',
  message: { role: 'user', content },
  ...more,
})
const session = (id) => ({ type: 'session', id, timestamp: at, cwd: '/tmp/work' })
const tasks = (extension) => `.config/Code/User/globalStorage/${extension}/tasks/t1/api_conversation_history.json`
const messages = (table, column, value) => [
  `CREATE TABLE ${table} (session_id TEXT, role TEXT, ${column} TEXT, created_at INTEGER)`,
  `INSERT INTO ${table} VALUES ('s1', 'user', '${value}', 1770983426420)`,
]

const samples = {
  codex: {
    '.codex/sessions/2026/06/10/rollout-1-thread-1.jsonl': [
      { type: 'session_meta', timestamp: at, payload: { id: 'thread-1', cwd: '/tmp/work' } },
      { type: 'response_item', payload: { role: 'user', content: [{ type: 'input_text', text: 'zebra codex' }] } },
    ],
  },
  claude: { '.claude/projects/-tmp-work/main-1.jsonl': [user('zebra claude', { sessionId: 'main-1' })] },
  senpi: { '.omo/agent/sessions/-tmp-work/1_s1.jsonl': [session('s1'), user('zebra senpi')] },
  'oh-my-pi': { '.omp/agent/sessions/-tmp-work/1_s1.jsonl': [session('s1'), user('zebra omp')] },
  'gajae-code': { '.gjc/agent/sessions/-tmp-work/1_s1.jsonl': [session('s1'), user('zebra gjc')] },
  opencode: {
    '.local/share/opencode/storage/session/hash/ses_1.json': {
      id: 'ses_1',
      title: 'zebra',
      time: { created: 1781200000000 },
    },
  },
  openclaw: { '.openclaw/sessions/o1.jsonl': [session('o1'), user('zebra openclaw')] },
  droid: { '.factory/sessions/-tmp-work/d1.jsonl': [{ ...session('d1'), type: 'session_start' }, user('zebra droid')] },
  amp: {
    '.local/share/amp/threads/T-1.json': {
      id: 'T-1',
      created: 1771748797025,
      messages: [{ role: 'user', content: 'zebra amp' }],
    },
  },
  gemini: {
    '.gemini/tmp/hash/chats/session-1.json': {
      sessionId: 'g1',
      startTime: at,
      messages: [{ type: 'user', content: 'zebra gemini' }],
    },
  },
  kimi: {
    '.kimi/sessions/project/k1/wire.jsonl': [
      { type: 'TurnBegin', timestamp: 1781300000, payload: { user_input: 'zebra kimi' } },
    ],
  },
  qwen: { '.qwen/projects/project/chats/q1.jsonl': [user('zebra qwen', { sessionId: 'q1' })] },
  codebuff: {
    '.config/manicode/projects/p/chats/c1/chat-messages.json': [{ role: 'human', content: 'zebra codebuff' }],
  },
  'roo-code': { [tasks('rooveterinaryinc.roo-cline')]: [{ role: 'user', content: 'zebra roo' }] },
  'kilo-code': { [tasks('kilocode.kilo-code')]: [{ role: 'user', content: 'zebra kilo' }] },
  cline: { [tasks('saoudrizwan.claude-dev')]: [{ role: 'user', content: 'zebra cline' }] },
  kodu: {
    '.config/Code/User/globalStorage/kodu-ai.claude-dev-experimental/db/Azad.db': [
      `CREATE TABLE tasks (id TEXT, created_at INTEGER, updated_at INTEGER, name TEXT, dir_absolute_path TEXT,
        tokens_in INTEGER, tokens_out INTEGER, cache_writes INTEGER, cache_reads INTEGER, cost INTEGER)`,
      `CREATE TABLE messages (task_id TEXT, role TEXT, content TEXT, model_id TEXT, started_at INTEGER,
        finished_at INTEGER, tokens_in INTEGER, tokens_out INTEGER, cache_reads INTEGER, cache_writes INTEGER,
        cost INTEGER)`,
      "INSERT INTO tasks VALUES ('k1', 1781400000000, 1781400300000, 'title', '/tmp/work', 1, 2, 3, 4, 5)",
      "INSERT INTO messages VALUES ('k1', 'user', 'zebra kodu', 'model', 1781400100000, 0, 0, 0, 0, 0, 0)",
    ],
  },
  'cursor-cli': {
    '.cursor/chats/hash/cursor-1/store.db': [
      'CREATE TABLE blobs (id TEXT, data BLOB)',
      'CREATE TABLE meta (key TEXT, value TEXT)',
      `INSERT INTO blobs VALUES ('b1', CAST('{"role":"user","content":"zebra cursor"}' AS BLOB))`,
    ],
  },
  aider: {
    'local-workspaces/repo/.aider.chat.history.md': '# aider chat started at 2026-06-10 00:00:00\n\n#### zebra aider\n',
  },
  'kilo-cli': { '.local/share/kilo/kilo.db': messages('message', 'data', 'zebra kilo cli') },
  hermes: { '.hermes/state.db': messages('messages', 'data', 'zebra hermes') },
  goose: { '.local/share/goose/sessions/sessions.db': messages('messages', 'data', 'zebra goose') },
  crush: { '.local/share/crush/crush.db': messages('messages', 'parts', '[{"type":"text","text":"zebra crush"}]') },
  zed: {
    'Library/Application Support/Zed/threads/threads.db': [
      'CREATE TABLE threads (id TEXT, data_type TEXT, data BLOB, updated_at TEXT)',
      `INSERT INTO threads VALUES ('z1', 'json', CAST('{"messages":[{"role":"user","content":"zebra zed"}]}' AS BLOB),
        '${at}')`,
    ],
  },
  kiro: {
    '.kiro/sessions/cli/k1.json': {
      session_id: 'k1',
      cwd: '/tmp/work',
      session_state: { conversation_metadata: { user_turn_metadatas: [{ message_ids: ['p1'] }] } },
    },
    '.kiro/sessions/cli/k1.jsonl': [
      {
        kind: 'Prompt',
        data: { message_id: 'p1', content: [{ kind: 'text', data: 'zebra kiro' }], meta: { timestamp: 1770983426 } },
      },
    ],
  },
  aside: {
    '.aside/u/0/sessions/2026-06-10_a1/messages.jsonl': [
      { role: 'user', content: 'zebra aside', timestamp: 1785295598204 },
    ],
  },
  agy: {
    '.gemini/antigravity-cli/brain/agy-1/.system_generated/logs/transcript_full.jsonl': [
      { type: 'USER_INPUT', created_at: at, content: 'zebra agy' },
    ],
  },
  'omo-harness': {
    '.local/state/omo-harness/threads/h1/thread.json': {
      thread: 'h1',
      harness: 'claude',
      surface: 'sdk',
      created_at: at,
    },
    '.local/state/omo-harness/threads/h1/turns/t0001/request.json': { message: 'zebra harness' },
  },
}

let home
const write = (name, value) => {
  const path = join(home, name)
  mkdirSync(dirname(path), { recursive: true })
  if (/\.db$/.test(name)) {
    const database = new DatabaseSync(path)
    value.forEach((sql) => database.exec(sql))
    database.close()
  } else if (typeof value === 'string') writeFileSync(path, value)
  else
    writeFileSync(
      path,
      name.endsWith('.jsonl') ? value.map((row) => `${JSON.stringify(row)}\n`).join('') : JSON.stringify(value),
    )
  return path
}

const cas = (args, env) =>
  new Promise((resolve) =>
    execFile(process.execPath, [program, ...args], { env: { HOME: home, PATH: '', ...env } }, (error, stdout, stderr) =>
      resolve({
        code: error?.code ?? 0,
        stdout,
        stderr,
        answer: stdout.startsWith('{') ? JSON.parse(stdout) : undefined,
      }),
    ),
  )

before(() => {
  home = mkdtempSync(join(tmpdir(), 'cas-'))
  for (const files of Object.values(samples)) for (const [name, value] of Object.entries(files)) write(name, value)
})
after(() => rmSync(home, { recursive: true, force: true }))

test('one search finds the sample session of every source, and nothing goes to standard error', async () => {
  const [found, listed] = await Promise.all([
    cas(['sessions', 'search', '--query', 'zebra', '--limit', '100']),
    cas(['sources', 'list']),
  ])
  const sources = listed.answer.sources.map(({ source }) => source).sort()
  assert.deepEqual(found.answer.results.map((row) => row.platform).sort(), sources)
  assert.deepEqual(sources, Object.keys(samples).sort())
  assert.equal(found.stderr, '')
})

test('a Claude Code session: its prompts only, its subagents, and a hint that runs', async () => {
  const folder = '.claude-work/projects/-tmp-work'
  const own = { sessionId: 'now-1', promptSource: 'typed' }
  write(`${folder}/now-1.jsonl`, [
    { type: 'queue-operation', operation: 'enqueue', timestamp: at, sessionId: 'now-1', content: 'first ask' },
    user('first ask', own),
    { type: 'attachment', attachment: { type: 'date' }, sessionId: 'now-1', timestamp: at },
    {
      type: 'api-request-blob',
      sessionId: 'now-1',
      message: { role: 'user', content: [{ type: 'text', text: 'reminder text' }] },
    },
    {
      type: 'assistant',
      sessionId: 'now-1',
      timestamp: at,
      message: { role: 'assistant', model: 'claude-x', content: [] },
    },
    user([{ type: 'tool_result', tool_use_id: 't1', content: 'tool output' }], { sessionId: 'now-1' }),
    user('second ask', own),
    user('reminder text', { sessionId: 'now-1', isMeta: true }),
    user('<task-notification>', { sessionId: 'now-1', promptSource: 'system' }),
  ])
  write(`${folder}/now-1/subagents/agent-abc.jsonl`, [user('look around', { sessionId: 'now-1', agentId: 'abc' })])
  write(`${folder}/now-1/subagents/agent-abc.meta.json`, { agentType: 'Explore', description: 'Survey' })
  write(`${folder}/now-1/subagents/workflows/wf_1/journal.jsonl`, [{ type: 'journal', sessionId: 'now-1' }])
  const env = { CLAUDE_CONFIG_DIR: join(home, '.claude-work') }

  const { answer } = await cas(['sessions', 'list', '--source', 'claude', '--cwd', '/tmp/work'], env)
  const row = answer.results.find(({ id }) => id === 'now-1')
  assert.deepEqual(
    [row.first_user_message, row.last_user_message, row.model, row.subagent_count],
    ['first ask', 'second ask', 'claude-x', 1],
  )
  for (const query of ['reminder text', 'tool output', 'task-notification'])
    assert.equal((await cas(['sessions', 'search', '--source', 'claude', '--query', query], env)).answer.count, 0)

  const detail = JSON.parse(
    execFileSync('/bin/sh', ['-c', row.detail_hint], { env: { HOME: home, PATH: dirname(process.execPath), ...env } }),
  )
  assert.deepEqual(
    detail.results[0].subagents.map(({ id, agent }) => [id, agent]),
    [['abc', 'Explore']],
  )
  assert.equal(detail.results[0].events.length, 9)
})

test('a linked project folder is scanned, and a folder linked into itself ends', async () => {
  const real = join(home, 'elsewhere')
  write('elsewhere/linked-1.jsonl', [user('through a link', { sessionId: 'linked-1' })])
  symlinkSync(real, join(home, '.claude/projects/-linked'))
  mkdirSync(join(home, '.omo/agent/sessions/deep'), { recursive: true })
  symlinkSync(join(home, '.omo/agent/sessions'), join(home, '.omo/agent/sessions/deep/loop'))
  const { answer } = await cas([
    'sessions',
    'search',
    '--source',
    'claude',
    '--source',
    'senpi',
    '--query',
    'link',
    '--query',
    'zebra senpi',
  ])
  assert.deepEqual(answer.results.map(({ id }) => id).sort(), ['linked-1', 's1'])
})

test('transcript read cuts whole events and needs no scan', async () => {
  const path = write('loose/export.jsonl', [user('one'), user('two'), user('three')])
  const tail = await cas(['transcript', 'read', '--path', path, '--max-bytes', '200'])
  assert.deepEqual(
    tail.answer.events.map(({ record }) => record.message.content),
    ['three'],
  )
  assert.equal(tail.answer.truncated, true)
  const head = await cas(['transcript', 'read', '--path', path, '--from', 'head'])
  assert.equal(head.answer.events.length, 3)
})

test('refusals keep their text, their exit code and their code', async () => {
  const unknown = await cas(['sessions', 'list', '--source', 'nope'])
  assert.equal(unknown.code, 2)
  assert.equal(
    unknown.stderr,
    'error: usage: unknown source nope\nhint: Call sources.list for the source ids and aliases.\n',
  )
  const missing = await cas(['transcript', 'read', '--source', 'claude', '--session', 'nope'])
  assert.deepEqual([missing.code, missing.stderr.split('\n')[0]], [1, 'error: not_found: no session nope'])

  const client = connect({ env: { home, get: () => undefined } })
  const codes = await Promise.all([
    client.sessions.list({ source: ['nope'] }),
    client.sessions.list({ since: 'soon' }),
    client.sessions.search({ source: ['claude'], query: [' '] }),
    client.transcript.read({}),
  ])
  assert.deepEqual(
    codes.map(({ error }) => error.code),
    ['unknown_source', 'invalid_input', 'empty_query', 'invalid_input'],
  )
})

test('every command the skill names exists and takes the flags it is shown with', async () => {
  const files = globSync(join(program, '../../**/*.md')).map((file) => readFileSync(file, 'utf8'))
  const named = files.flatMap((text) => [
    ...text.matchAll(/(?:`|cas\.mjs" )((?:sources|sessions|transcript) [a-z]+)([^`\n]*)/g),
  ])
  const operations = [...new Set(named.map(([, operation]) => operation))].sort()
  assert.deepEqual(operations, ['sessions get', 'sessions list', 'sessions search', 'sources list', 'transcript read'])
  const help = new Map()
  for (const operation of operations) {
    const { code, stdout } = await cas([...operation.split(' '), '--help'])
    assert.equal(code, 0)
    help.set(operation, stdout)
  }
  for (const [, operation, rest] of named)
    for (const [flag] of rest.matchAll(/--[a-z-]+/g))
      assert.ok(help.get(operation).includes(`  ${flag} <`), `${operation} ${flag}`)
})
