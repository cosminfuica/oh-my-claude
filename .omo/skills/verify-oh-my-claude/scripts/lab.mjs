#!/usr/bin/env node
// Runs the real Claude Code with this checkout's plugin in a throwaway home, config, project and terminal, against the
// scripted model of model.mjs. usage: lab.mjs <run folder> <command> [args]. SKILL.md explains the commands.
import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const [folder, command, ...args] = process.argv.slice(2)
const commands = { start, doctor, model, release, type, key, wait, screen, requests, save, stop }
if (!folder || !Object.hasOwn(commands, command ?? '')) {
  console.error(`usage: lab.mjs <run folder> <${Object.keys(commands).join('|')}> [args]`)
  process.exit(2)
}
if (command === 'start') mkdirSync(folder, { recursive: true })
if (!existsSync(folder) || (command !== 'start' && !existsSync(join(folder, 'lab.json')))) {
  console.error(`${folder} is no run folder. start makes one.`)
  process.exit(2)
}
const run = realpathSync(folder)
const at = (...names) => join(run, ...names)
const plugin = fileURLToPath(new URL('../../../../plugins/oh-my-claude', import.meta.url))
const tmux = (...words) => execFileSync('tmux', ['-S', at('tmux.sock'), '-f', '/dev/null', ...words], { encoding: 'utf8' })
const textOf = (name) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : '')
const see = (lines = 0) =>
  tmux('capture-pane', '-p', '-S', String(-lines), '-t', 'lab:claude').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()
const isUp = () =>
  /^claude$/m.test(spawnSync('tmux', ['-S', at('tmux.sock'), 'list-windows', '-t', 'lab', '-F', '#{window_name}'], { encoding: 'utf8' }).stdout ?? '')
const mustLoad = (screen) => {
  if (/hooks module did not load/.test(screen)) throw new Error('the hooks of the plugin did not load. The screen says why.')
}
const ask = async (path, body) =>
  (await fetch(`http://127.0.0.1:${textOf('port')}/lab/${path}`, { method: 'POST', body: JSON.stringify(body ?? null) })).json()

async function until(what, seconds, probe) {
  for (const end = Date.now() + seconds * 1000; ; await sleep(100)) {
    if (await probe()) return
    if (Date.now() > end) throw new Error(`timed out after ${seconds}s waiting for ${what}`)
  }
}

async function start() {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { plan: { type: 'boolean' }, host: { type: 'boolean' }, allow: { type: 'string', multiple: true, default: [] } },
  })
  if (readdirSync(run).length > 0) throw new Error(`${run} is not empty. Every run needs a folder of its own.`)
  const session = randomUUID()
  writeFileSync(at('lab.json'), JSON.stringify({ session, plugin, isHost: values.host === true }))
  for (const name of ['home', 'config', 'project', 'tmp']) mkdirSync(at(name))
  execFileSync('git', ['init', '--quiet', at('project')])
  const key = `sk-ant-lab-${'0'.repeat(40)}`
  // The two servers on the internet stay off, so that a run reaches nothing but this machine.
  const disabledMcpServers = ['plugin:oh-my-claude:context7', 'plugin:oh-my-claude:grep_app']
  const project = { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true, disabledMcpServers }
  const known = { hasCompletedOnboarding: true, theme: 'dark', customApiKeyResponses: { approved: [key.slice(-20)], rejected: [] } }
  writeFileSync(at('config', '.claude.json'), JSON.stringify({ ...known, projects: { [at('project')]: project } }))
  writeFileSync(at('config', 'settings.json'), JSON.stringify({ permissions: { allow: values.allow } }))
  if (values.plan) seedPlan(session)

  const script = fileURLToPath(new URL('model.mjs', import.meta.url))
  tmux('new-session', '-d', '-s', 'lab', '-n', 'model', '-x', '160', '-y', '100', 'node', script, at('port'), at('requests.jsonl'))
  await until('the model server', 10, () => textOf('port') !== '')
  const env = {
    HOME: at('home'),
    PATH: process.env.PATH,
    SHELL: '/bin/bash',
    TERM: 'xterm-256color',
    LANG: 'en_US.UTF-8',
    CLAUDE_CONFIG_DIR: at('config'),
    CLAUDE_CODE_TMPDIR: at('tmp'),
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${textOf('port')}`,
    ANTHROPIC_API_KEY: key,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL: '1',
    DISABLE_AUTOUPDATER: '1',
    ...(values.host && { CLAUDE_CODE_ENTRYPOINT: 'lab-host' }),
  }
  const claude = ['claude', '--plugin-dir', plugin, '--debug-file', at('debug.log'), '--session-id', session, '--permission-mode', 'default']
  const words = ['env', '-i', ...Object.entries(env).map(([name, value]) => `${name}=${value}`), ...claude, ...positionals]
  // A host on the Agent SDK, such as T3 Code, draws no prompt box and sends each message as a line of JSON through a pipe.
  const host = ['--print', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio']
  const program = values.host ? ['bash', '-c', 'exec "$@" < <(cat)', 'host', ...words, ...host] : words
  tmux('new-window', '-t', 'lab', '-n', 'claude', '-c', at('project'), ...program)
  await until('the plugin and the prompt box', 30, () => {
    if (!isUp()) throw new Error('Claude Code has exited. Read debug.log.')
    mustLoad(see())
    return /hooks module oh-my-claude@inline loaded/.test(textOf('debug.log')) && (values.host || /^❯/m.test(see()))
  })
  await doctor()
}

/** An active plan of this session with two open tasks, as /ulw-execute leaves it. */
function seedPlan(session) {
  const now = new Date().toISOString()
  const plan = '.oh-my-claude/plans/lab.md'
  const work = { plan_name: 'lab', active_plan: plan, status: 'active', started_at: now, updated_at: now, session_ids: [`claude:${session}`] }
  mkdirSync(at('project', '.oh-my-claude/plans'), { recursive: true })
  writeFileSync(at('project', plan), '# Lab\n\n## TODOs\n- [ ] 1. First task\n- [ ] 2. Second task\n')
  writeFileSync(at('project', '.oh-my-claude/boulder.json'), JSON.stringify({ schema_version: 2, active_work_id: 'lab-1', works: { 'lab-1': work } }, null, 2))
}

/** Reads only. Throws at the first thing that makes this run not worth driving. */
async function doctor() {
  if (!isUp()) throw new Error('Claude Code has exited. Read debug.log.')
  if (!textOf('debug.log').includes(plugin)) throw new Error(`Claude Code did not load the plugin from ${plugin}`)
  mustLoad(see())
  const { held } = await ask('state')
  const version = execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim()
  console.log(`ok: ${version}, plugin from ${plugin}, model on port ${textOf('port')}, held answers: ${held.main} main, ${held.agent} agent`)
}

/** model '<json list of steps>' [agent] */
async function model() {
  console.log(await ask(`steps/${args[1] ?? 'main'}`, JSON.parse(args[0])))
}

/** release [agent] */
async function release() {
  const { released } = await ask(`release/${args[0] ?? 'main'}`)
  if (released === 0) throw new Error('no answer was held')
  console.log({ released })
}

/** type '<text>': types it and presses Enter once the prompt box shows it. */
async function type() {
  const typed = args.join(' ')
  const message = { type: 'user', message: { role: 'user', content: typed }, parent_tool_use_id: null }
  const text = JSON.parse(textOf('lab.json')).isHost ? JSON.stringify(message) : typed
  tmux('send-keys', '-t', 'lab:claude', '-l', text)
  await until('the typed text on the screen', 5, () => see().replace(/\s+/g, '').includes(text.replace(/\s+/g, '').slice(-20)))
  tmux('send-keys', '-t', 'lab:claude', 'Enter')
}

/** key <tmux key name>..., for example Escape, Down or C-c */
function key() {
  tmux('send-keys', '-t', 'lab:claude', ...args)
}

/** wait '<regular expression>' [screen|requests|debug] [seconds] */
async function wait() {
  const [pattern, where = 'screen', seconds = '20'] = args
  const source = { screen: () => see(200), requests: () => textOf('requests.jsonl'), debug: () => textOf('debug.log') }[where]
  await until(`/${pattern}/ in ${where}`, Number(seconds), () => new RegExp(pattern).test(source()))
  console.log(`seen in ${where}: ${pattern}`)
}

function screen() {
  console.log(see(Number(args[0] ?? 0)))
}

/** One line per request to the model: who asked, what is new without reminders and commands, and the scripted answer. */
function requests() {
  const lines = textOf('requests.jsonl').split('\n').filter(Boolean).map((line) => JSON.parse(line))
  const short = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 160)
  lines.forEach(({ who, last, results, step }, i) => {
    const said = last.replace(/<(system-reminder|(?:local-)?command-[\w-]+)>[\s\S]*?<\/\1>/g, '')
    console.log(`${i + 1} ${who}: ${short(said) || short(`[tool result] ${results.join(' ')}`)} -> ${short(JSON.stringify(step))}`)
  })
}

/** save <name>: keeps the screen with its history, the requests and the project's plugin state as evidence. */
function save() {
  const to = at('evidence', args[0] ?? 'proof')
  mkdirSync(to, { recursive: true })
  writeFileSync(join(to, 'screen.txt'), `${see(2000)}\n`)
  writeFileSync(join(to, 'requests.jsonl'), textOf('requests.jsonl'))
  if (existsSync(at('project', '.oh-my-claude'))) cpSync(at('project', '.oh-my-claude'), join(to, 'project-state'), { recursive: true })
  console.log(to)
}

/** What start and the programs it begins write into the run folder. The evidence is not among it. */
const MADE = ['home', 'config', 'project', 'tmp', 'port', 'requests.jsonl', 'debug.log', 'latest', 'tmux.sock', 'lab.json']

/** Ends what start began, by its own terminal server, and removes what it made. */
async function stop() {
  // Claude Code goes on writing for a moment after its terminal is gone. A server that has ended lists no process.
  const panes = spawnSync('tmux', ['-S', at('tmux.sock'), 'list-panes', '-s', '-t', 'lab', '-F', '#{pane_pid}'], { encoding: 'utf8' })
  const pids = panes.status === 0 ? panes.stdout.trim().split('\n') : []
  if (pids.length > 0) tmux('kill-server')
  await until(`the processes ${pids.join(' and ')} to end`, 20, () => pids.every((pid) => spawnSync('ps', ['-p', pid]).status !== 0))
  for (const name of MADE) rmSync(at(name), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  console.log(existsSync(at('evidence')) ? `stopped, evidence kept in ${at('evidence')}` : 'stopped, no evidence was saved')
}

try {
  await commands[command]()
} catch (error) {
  console.error(`${command}: ${error.message}`)
  if (isUp()) console.error(see())
  process.exit(1)
}
