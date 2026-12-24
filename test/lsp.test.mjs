import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'

const plugin = join(import.meta.dirname, '../plugins/oh-my-claude')
const start = join(plugin, 'mcp/start.mjs')
const home = realpathSync(mkdtempSync(join(tmpdir(), 'lsp-')))
after(() => rmSync(home, { recursive: true, force: true }))

/** Writes files below the temporary home. Whatever lies in a bin folder is executable. */
function write(folder, files) {
  for (const [name, text] of Object.entries(files)) {
    const path = join(home, folder, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text, { mode: path.includes('bin/') ? 0o755 : 0o644 })
  }
  return join(home, folder)
}

const FRAMES = `
export const send = (stream, message) => {
  const body = JSON.stringify({ jsonrpc: '2.0', ...message })
  stream.write('Content-Length: ' + Buffer.byteLength(body) + '\\r\\n\\r\\n' + body)
}
export const receive = (stream, handle) => {
  let input = ''
  stream.setEncoding('latin1').on('data', (chunk) => {
    input += chunk
    for (let found; (found = /^Content-Length: (\\d+)\\r\\n\\r\\n/.exec(input)); ) {
      const end = found[0].length + Number(found[1])
      if (input.length < end) return
      const message = JSON.parse(Buffer.from(input.slice(found[0].length, end), 'latin1').toString())
      input = input.slice(end)
      handle(message)
    }
  })
}`
write('.', { 'frames.mjs': FRAMES })
const { send, receive } = await import(pathToFileURL(join(home, 'frames.mjs')))

/**
 * A language server that names itself in `initialize`. It finds one problem in each file. By default it says so late,
 * after an empty list, like typescript-language-server on a cold start. With `--lsp` it says so only when asked.
 */
const SERVER = `#!/usr/bin/env node
import(${JSON.stringify(pathToFileURL(join(home, 'frames.mjs')).href)}).then(({ send, receive }) => {
  const asked = process.argv.includes('--lsp')
  const at = (line, start) => ({ start: { line, character: start }, end: { line, character: start + 3 } })
  const problem = { range: at(0, 13), severity: 1, source: 'fake', message: 'wrong' }
  const out = (message) => send(process.stdout, message)
  const publish = (uri, diagnostics) => out({ method: 'textDocument/publishDiagnostics', params: { uri, diagnostics } })
  receive(process.stdin, ({ id, method, params }) => {
    const answers = {
      initialize: () => ({
        capabilities: {
          renameProvider: { prepareProvider: true },
          diagnosticProvider: asked ? {} : undefined,
          executeCommandProvider: asked ? undefined : { commands: ['typescript.tsserverRequest'] },
        },
        serverInfo: { name: process.argv.slice(1).join(' '), options: params.initializationOptions },
      }),
      shutdown: () => null,
      'textDocument/diagnostic': () => ({ kind: 'full', items: [problem] }),
      'textDocument/prepareRename': () => at(0, 13),
      'textDocument/rename': () => {
        const edits = [{ range: at(0, 13), newText: params.newName }]
        const uri = params.textDocument.uri
        return { changes: { [uri]: edits, [uri.replace('a.ts', 'b.ts')]: edits } }
      },
      'workspace/executeCommand': () => {
        const command = params.arguments[0]
        return { type: 'response', command, success: true, body: command.startsWith('semantic') ? [problem] : [] }
      },
    }
    if (method === 'exit') process.exit(0)
    if (method === 'textDocument/didOpen' && !asked) {
      publish(params.textDocument.uri, [])
      setTimeout(publish, 700, params.textDocument.uri, [problem])
    }
    if (id !== undefined && method) out({ id, result: answers[method]() })
  })
})
`

// Only Node, so that nothing installed on this machine takes part.
write('path/bin', { '.keep': '' })
symlinkSync(process.execPath, join(home, 'path/bin/node'))
const env = (PATH = '') => ({ HOME: home, PATH: [join(home, 'path/bin'), PATH, '/bin'].filter(Boolean).join(':') })

/** Starts the launcher for an extension the way .lsp.json does, and opens one file. */
async function launch(cwd, extension, path) {
  const child = spawn(process.execPath, [start, 'lsp', 'launch', extension], { cwd, env: env(path) })
  const waiting = []
  receive(child.stdout, (message) => {
    const at = waiting.findIndex(({ fits }) => fits(message))
    if (at >= 0) waiting.splice(at, 1)[0].resolve(message)
  })
  const next = (fits) => new Promise((resolve) => waiting.push({ fits, resolve }))
  const request = (id, method, params) => {
    send(child.stdin, { id, method, params })
    return next((message) => message.id === id)
  }
  const { result } = await request(1, 'initialize', { capabilities: {}, initializationOptions: { given: 1 } })
  const published = next((message) => message.method === 'textDocument/publishDiagnostics')
  const uri = pathToFileURL(join(cwd, `a${extension}`)).href
  send(child.stdin, { method: 'textDocument/didOpen', params: { textDocument: { uri, version: 1, text: '' } } })
  const end = () => new Promise((resolve) => child.on('exit', resolve).stdin.end())
  return { info: result.serverInfo, result, request, published, end }
}

test('the project binary wins over PATH, and the first installed server of the list is taken', async () => {
  const onPath = write('tools/bin', { 'pyright-langserver': SERVER, 'basedpyright-langserver': SERVER })
  const cwd = write('python', { 'pyproject.toml': '' })
  const first = await launch(cwd, '.py', onPath)
  assert.equal(first.info.name, `${onPath}/basedpyright-langserver --stdio`)
  await first.end()
  const lesser = await launch(cwd, '.py', write('lesser/bin', { 'pyright-langserver': SERVER }))
  assert.equal(lesser.info.name, `${home}/lesser/bin/pyright-langserver --stdio`)
  await lesser.end()
  write('python', { '.venv/bin/basedpyright-langserver': SERVER })
  const local = await launch(cwd, '.py', onPath)
  assert.equal(local.info.name, `${cwd}/.venv/bin/basedpyright-langserver --stdio`)
  assert.equal(await local.end(), 0)
})

test('TypeScript 7 serves itself, and its diagnostics arrive although Claude Code never asks', async () => {
  const cwd = write('ts7', {
    'package.json': '{}',
    'node_modules/typescript/package.json': '{"version":"7.1.0"}',
    'node_modules/.bin/tsc': SERVER,
    'node_modules/.bin/typescript-language-server': SERVER,
  })
  const server = await launch(cwd, '.ts')
  assert.equal(server.info.name, `${cwd}/node_modules/.bin/tsc --lsp --stdio`)
  const { params } = await server.published
  assert.deepEqual([params.version, params.diagnostics[0].message], [1, 'wrong'])
  assert.equal(await server.end(), 0)
})

test('a TypeScript 7 for the whole machine serves projects without their own, an older one does not', async () => {
  const cwd = write('no-ts', { 'package.json': '{}' })
  for (const [folder, version, answers] of [['global7', '7.1.0', 'tsc --lsp'], ['global6', '6.1.0', 'typescript-language-server']]) {
    const lib = version[0] === '6' ? { 'lib/typescript/lib/tsserver.js': '' } : {}
    const root = write(folder, {
      'lib/typescript/package.json': JSON.stringify({ version }),
      'lib/typescript/bin/tsc': SERVER,
      'bin/typescript-language-server': SERVER,
      ...lib,
    })
    symlinkSync('../lib/typescript/bin/tsc', join(root, 'bin/tsc'))
    const server = await launch(cwd, '.ts', join(root, 'bin'))
    assert.equal(server.info.name, `${root}/bin/${answers} --stdio`)
    await server.end()
  }
})

test('the config chooses the server and its options, and a project may not name a command', async () => {
  const path = write('both/bin', { 'pyright-langserver': SERVER, 'basedpyright-langserver': SERVER, other: SERVER })
  const pyright = { priority: 5, initialization: { mine: 2 }, command: ['other'] }
  const lsp = { pyright, basedpyright: { disabled: true } }
  const cwd = write('configured', { '.oh-my-claude/lsp-client.json': JSON.stringify({ lsp }) })
  const server = await launch(cwd, '.py', path)
  assert.deepEqual(server.info, { name: `${path}/pyright-langserver --stdio`, options: { given: 1, mine: 2 } })
  await server.end()
})

test('a missing server stays quiet, explains itself when asked, and ends without an error', async () => {
  const server = await launch(write('empty', { 'package.json': '{}' }), '.py')
  assert.deepEqual(server.result, { capabilities: {} })
  const { error } = await server.request(2, 'textDocument/definition', {})
  assert.match(error.message, /^LSP server 'basedpyright' for \.py, \.pyi is NOT INSTALLED\./)
  assert.equal((await server.request(3, 'shutdown')).result, null)
  assert.equal(await server.end(), 0)
})

const run = (cwd, args, input = '') =>
  spawnSync(process.execPath, [start, 'lsp', ...args], { cwd, env: env(), input, encoding: 'utf8' })

test('the note names the install, follows the lock file, and ends when the person declined', () => {
  const cwd = write('notes', { 'package.json': '{}' })
  const note = run(cwd, ['missing', join(cwd, 'a.vue')]).stdout
  assert.match(note, /^LSP server 'vue' for \.vue is NOT INSTALLED\.\n\nCommand not found: vue-language-server\n/)
  assert.match(note, /\n {2}npm install -D @vue\/language-server\n/)
  assert.match(note, /\nACTION REQUIRED: ASK THE USER whether to install this LSP server\.\n/)
  assert.match(note, /\nSetup guide for this language: \/oh-my-claude:lsp-setup$/)
  write('notes', { 'pnpm-lock.yaml': '' })
  assert.match(run(cwd, ['missing', join(cwd, 'a.vue')]).stdout, /\n {2}pnpm add -D @vue\/language-server\n/)
  assert.equal(run(cwd, ['missing', join(cwd, 'a.unknown')]).stdout, '')
  assert.equal(run(cwd, ['missing', join(home, 'elsewhere.vue')]).status, 2)
  const [, bundle] = /node "(.+)" decide vue declined/.exec(note)
  assert.equal(spawnSync(process.execPath, [bundle, 'decide', 'vue', 'declined'], { cwd, env: env() }).status, 0)
  assert.equal(run(cwd, ['missing', join(cwd, 'a.vue')]).stdout, '')
  assert.equal(run(cwd, ['decide', 'nothing', 'declined']).status, 1)
})

function call(cwd, ...requests) {
  const lines = [{ method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } }, ...requests]
  const input = lines.map((line, id) => JSON.stringify({ jsonrpc: '2.0', id, ...line })).join('\n')
  const answers = run(cwd, [], input).stdout.trim().split('\n').map((line) => JSON.parse(line))
  return answers.slice(1).map(({ result }) => result)
}
const tool = (name, args) => ({ method: 'tools/call', params: { name, arguments: args } })

test('the MCP server offers what the native tool lacks, and each tool works', () => {
  const cwd = write('mcp', {
    'package.json': '{}',
    'node_modules/.bin/typescript-language-server': SERVER,
    'src/a.ts': 'export const foo = 1\n',
    'src/b.ts': 'export const foo = 2\n',
  })
  const position = { filePath: 'src/a.ts', line: 1, character: 13 }
  const [{ tools }, status, late, folder, prepared, renamed] = call(
    cwd,
    { method: 'tools/list' },
    tool('status', {}),
    // The empty list that the server publishes first is not an answer yet.
    tool('diagnostics', { filePath: 'src/a.ts' }),
    tool('diagnostics', { filePath: 'src' }),
    tool('prepare_rename', position),
    tool('rename', { ...position, newName: 'bar' }),
  )
  assert.deepEqual(tools.map(({ name }) => name).sort(), ['diagnostics', 'prepare_rename', 'rename', 'status'])
  assert.match(status.content[0].text, /typescript/)
  assert.equal(late.content[0].text, 'error[fake] at 1:13: wrong')
  assert.match(folder.content[0].text, /Files scanned: 2\n[^]*Total diagnostics: 2\n/)
  assert.equal(prepared.content[0].text, 'Rename available at 1:13-1:16')
  assert.equal(
    renamed.content[0].text,
    `Applied 2 edit(s) to 2 file(s):\n  - ${cwd}/src/a.ts\n  - ${cwd}/src/b.ts`,
  )
  assert.equal(readFileSync(join(cwd, 'src/b.ts'), 'utf8'), 'export const bar = 2\n')
})

test('a language server that hangs costs no more than the caller will wait', { timeout: 10_000 }, async () => {
  const cwd = write('hangs', {
    'package.json': '{}',
    'node_modules/.bin/typescript-language-server': '#!/usr/bin/env node\nsetTimeout(process.exit, 5000)\n',
    'a.ts': '',
  })
  const child = spawn(process.execPath, [start, 'lsp'], { cwd, env: env() })
  const request = { jsonrpc: '2.0', id: 1, ...tool('diagnostics', { filePath: 'a.ts', waitMs: 300 }) }
  child.stdin.write(`${JSON.stringify(request)}\n`)
  const [answer] = await once(child.stdout, 'data')
  child.kill('SIGKILL')
  assert.equal(JSON.parse(answer).result.content[0].text, 'No answer within 300 ms.')
})

test('.lsp.json covers each builtin extension once, in groups that share their default server', () => {
  const [{ details }] = call(write('status', { 'package.json': '{}' }), tool('status', {}))
  const { servers } = details
  const first = (extension) => servers.find((one) => one.extensions.includes(extension)).id
  const builtin = [...new Set(servers.flatMap(({ extensions }) => extensions))]
  const covered = Object.values(JSON.parse(readFileSync(join(plugin, '.lsp.json'), 'utf8'))).flatMap((entry) => {
    const extensions = Object.keys(entry.extensionToLanguage)
    assert.ok(extensions.includes(entry.args.at(-1)))
    for (const one of extensions) assert.equal(first(one), first(entry.args.at(-1)), one)
    return extensions
  })
  assert.deepEqual(covered.sort(), builtin.sort())
})

test('an older Node gets a message instead of a syntax error', () => {
  const old = `Object.defineProperty(process, 'versions', { value: { node: '20.19.0' } })`
  const input = '{"jsonrpc":"2.0","id":7,"method":"initialize"}\n'
  const argv = ['--import', `data:text/javascript,${encodeURIComponent(old)}`, start, 'lsp']
  const server = spawnSync(process.execPath, argv, { input, encoding: 'utf8' })
  const { id, error } = JSON.parse(server.stdout)
  assert.equal(id, 7)
  assert.match(error.message, /^Oh My Claude needs Node\.js 22\.18 or newer\. /)
  assert.equal(spawnSync(process.execPath, [...argv, 'missing', 'a.py']).status, 1)
})
