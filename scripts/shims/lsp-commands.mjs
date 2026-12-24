// What mcp/lsp.mjs does besides serving MCP. scripts/tools/lsp-mcp.mjs patches these commands into its cli.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  classifyPostEditFileLocation,
  contextCwd,
  createSpawnCommand,
  createStandaloneMcpRequestContext,
  effectiveExtension,
  findServerForExtension,
  formatServerLookupError,
  getMergedServers,
  loadInstallDecision,
  runWithRequestContext,
} from '@oh-my-opencode/lsp-core'
import { executeLspInstallDecision } from '@oh-my-opencode/lsp-core/install-decision'

const QUIET_MS = 5000

/** Becomes the language server for an extension: the first installed one in upstream's order. */
function launch(extension) {
  const lookup = findServerForExtension(extension)
  if (lookup.status !== 'found') return standIn(formatServerLookupError(lookup))
  const { id, command: words, initialization } = lookup.server
  const { command, args } = createSpawnCommand(words)
  const env = { ...process.env, ...lookup.server.env }
  // TypeScript 7 and these two give a file's diagnostics only to a client that asks. Claude Code never asks.
  const asks = ['kotlin-ls', 'razor'].includes(id) || (id === 'typescript' && words[1] === '--lsp')
  const configured = getMergedServers().some((one) => one.id === id && one.configuredInitialization !== undefined)
  if (asks || configured) return relay(command, args, env, asks, initialization)
  // Windows and Node before 23.11 have no execve.
  if (process.platform !== 'win32' && process.execve) process.execve(command, [command, ...args], env)
  spawn(command, args, { env, stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 1))
}

/**
 * Runs a server behind a relay that adds the `initialization` options of the person's config. With `asks` it also
 * asks for a file's diagnostics after each change and publishes the answer.
 */
function relay(command, args, env, asks, initialization) {
  const server = spawn(command, args, { env, stdio: ['pipe', 'pipe', 'inherit'] })
  const asked = new Map()
  let hasDiagnostics = false
  read(process.stdin, (message) => {
    const { params } = message
    if (message.method === 'initialize')
      params.initializationOptions = { ...params.initializationOptions, ...initialization }
    write(server.stdin, message)
    if (!hasDiagnostics || !['textDocument/didOpen', 'textDocument/didChange'].includes(message.method)) return
    const { uri, version } = params.textDocument
    const id = `diagnostics ${uri} ${version}`
    asked.set(id, { uri, version })
    write(server.stdin, { jsonrpc: '2.0', id, method: 'textDocument/diagnostic', params: { textDocument: { uri } } })
  })
  read(server.stdout, (message) => {
    const document = asked.get(message.id)
    if (document === undefined) {
      hasDiagnostics ||= asks && message.result?.capabilities?.diagnosticProvider !== undefined
      return write(process.stdout, message)
    }
    asked.delete(message.id)
    // An edit that came in between makes the server refuse, and its own question follows.
    if (!message.result?.items) return
    const params = { ...document, diagnostics: message.result.items }
    write(process.stdout, { jsonrpc: '2.0', method: 'textDocument/publishDiagnostics', params })
  })
  process.stdin.on('end', () => server.stdin.end())
  process.on('SIGTERM', () => server.kill())
  server.on('exit', (code) => process.exit(code ?? 1))
}

/**
 * Claude Code shows the person an error for each server that fails to start, so a missing one is replaced by a
 * server that only says why it has no answers. It ends when quiet, and the next edit looks for a real server again.
 */
function standIn(reason) {
  const quiet = setTimeout(() => process.exit(0), QUIET_MS)
  process.stdin.on('end', () => process.exit(0))
  read(process.stdin, ({ id, method }) => {
    quiet.refresh()
    if (method === 'exit') process.exit(0)
    if (id === undefined) return
    const results = { initialize: { capabilities: {} }, shutdown: null }
    const error = { code: -32803, message: reason }
    write(process.stdout, { jsonrpc: '2.0', id, ...(method in results ? { result: results[method] } : { error }) })
  })
}

const write = (stream, message) => {
  const body = JSON.stringify(message)
  stream.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
}

function read(stream, handle) {
  let input = Buffer.alloc(0)
  stream.on('data', (chunk) => {
    input = Buffer.concat([input, chunk])
    for (;;) {
      const start = input.indexOf('\r\n\r\n') + 4
      if (start < 4) return
      const end = start + Number(/content-length: *(\d+)/i.exec(input.toString('latin1', 0, start))[1])
      if (input.length < end) return
      const message = JSON.parse(input.toString('utf8', start, end))
      input = input.subarray(end)
      handle(message)
    }
  })
}

/** Prints the install guidance for an edited file. Exits with 2 when only the file's place keeps it quiet. */
function missing(file) {
  const lookup = findServerForExtension(effectiveExtension(file), file)
  if (lookup.status !== 'not_installed' || loadInstallDecision(lookup.server.id)?.decision === 'declined') return
  const agentDirs = [process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')]
  if (classifyPostEditFileLocation(file, { cwd: contextCwd(), agentDirs }) === 'project')
    process.stdout.write(formatServerLookupError(lookup))
  else process.exitCode = 2
}

async function decide(server_id, decision) {
  const { content, isError } = await executeLspInstallDecision({ server_id, decision })
  console.log(content[0].text)
  if (isError) process.exitCode = 1
}

const commands = { launch, missing, decide }

export async function runCommand(name, ...args) {
  if (!Object.hasOwn(commands, name)) return false
  await runWithRequestContext(createStandaloneMcpRequestContext(), () => commands[name](...args))
  return true
}

const ADD_COMMANDS = {
  'bun.lock': 'bun add -d',
  'bun.lockb': 'bun add -d',
  'pnpm-lock.yaml': 'pnpm add -D',
  'yarn.lock': 'yarn add -D',
}

/** Upstream always says `bun add -d`. This says it with the project's own package manager. */
export function localInstallHint(hint) {
  const lock = Object.keys(ADD_COMMANDS).find((name) => existsSync(join(contextCwd(), name)))
  return hint?.replace(/^bun add -d/, ADD_COMMANDS[lock] ?? 'npm install -D')
}
