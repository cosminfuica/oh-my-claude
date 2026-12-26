import type { AgentSpec, ApiContentBlock, ModelCompleteInput, On, PromptSubmitInput, SessionMessage } from 'claude-code'
import { type Engine, mock } from 'claude-code/testing'

export const ROOT = '/w'
/** A made-up key in the form of a real one, in two parts so that no scanner takes it for a secret. */
export const AWS_KEY = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('')
export const MEMORY = '/home/me/.claude/projects/-w/memory'
export const HISTORY = '/home/me/.claude/oh-my-claude/memory-history/-w'
export const RUNS = '/home/me/.claude/oh-my-claude/memory-runs/-w'
export const runFolder = (id: string): string => `${RUNS}/${id}-s1`
const AGENT_FILE = '---\nname: x\ndescription: "Dreams."\ntools: Read, Write\nmodel: sonnet\neffort: low\n---\n\nThe body.\n'

/** A project with an auto memory folder, a pretend git that knows add and commit, and a model that says what a test sets. */
export function memoryWorld(on: On, notes: Record<string, string> = {}, settings: Record<string, unknown> = {}) {
  const disk = new Map(Object.entries(notes).map(([path, text]) => [path.startsWith('/') ? path : `${MEMORY}/${path}`, text]))
  // What a prompt adds in these tests comes from the memory alone.
  disk.set('/home/me/.claude/oh-my-claude/settings.jsonc', '{"todo":{"first_turn_plan":false}}')
  const clock = mock.clock(on, { now: Date.parse('2026-12-24T12:00:00Z') })
  mock.store(on, { onboarding_completed_at: 1 })
  const world = {
    clock,
    disk,
    /** Another id stands for a restart: the module begins anew, and the state of the conversation is still there. */
    id: 's1',
    commits: [] as { subject: string; paths: string[]; author: string }[],
    logs: [] as string[],
    commands: [] as string[],
    removed: [] as string[],
    env: { HOME: '/home/me', PATH: '/bin' } as Record<string, string>,
    prompts: [] as PromptSubmitInput[],
    /** The prompts of the agents the plugin started. */
    spawned: [] as string[],
    agents: [] as { id: string; type: string; model: string }[],
    /** The agents that the plugin registered, each as it was registered last. */
    registered: new Map<string, AgentSpec>(),
    stopped: [] as string[],
    /** When folders were last changed. Others say 1. */
    times: new Map<string, number>(),
    git: [] as (readonly string[])[],
    requests: [] as ModelCompleteInput[],
    links: [] as string[],
    /** Files that a permission rule keeps from Claude. */
    denied: [] as string[],
    /** What `grep` prints. */
    matches: '',
    messages: [] as SessionMessage[],
    transcript: '',
    /** What the model answers, call by call. After the last it says nothing. */
    answers: [] as ApiContentBlock[][],
    /** The API fails. */
    isDown: false,
  }
  const saved = new Map<string, string>()
  const kindOf = (path: string) =>
    disk.has(path) ? ('file' as const) : [...disk.keys(), `${MEMORY}/`, `${ROOT}/`].some((one) => one.startsWith(`${path}/`)) ? ('dir' as const) : undefined
  const changed = () =>
    [...disk.keys()].filter((path) => path.startsWith(`${MEMORY}/`) && saved.get(path) !== disk.get(path)).map((path) => path.slice(MEMORY.length + 1))
  const missing = { deny: 'failed: ENOENT' }

  function run(argv: readonly string[], stdin = ''): string {
    if (argv.includes('git')) world.git.push(argv)
    const files = argv.find((one) => one.startsWith('--work-tree='))?.slice('--work-tree='.length)
    const copy = files === MEMORY ? undefined : files
    if (copy !== undefined && (argv.includes('status') || argv.includes('diff'))) {
      const paths = [...disk.keys()].filter((path) => path.startsWith(`${copy}/`)).map((path) => path.slice(`${copy}/`.length))
      const notes = paths.filter((path) => path !== '.git')
      return notes.map((path) => (argv.includes('diff') ? `${path}\0` : `?? ${path}\0`)).join('')
    }
    if (argv.includes('worktree') && argv.includes('add')) disk.set(`${argv.at(-2)}/.git`, `gitdir: ${HISTORY}/worktrees/memory\n`)
    if (argv[0] === 'rm') {
      disk.delete(argv.at(-1) ?? '')
      world.removed.push(...argv.slice(argv.indexOf('--') + 1))
    }
    if (argv.includes('checkout')) disk.delete(`${copy}/${argv.at(-1)}`)
    if (argv.includes('init')) disk.set(`${HISTORY}/HEAD`, 'ref')
    if (argv.includes('status')) return changed().map((path) => `?? ${path}\0`).join('')
    if (argv.includes('commit')) {
      const paths = argv.slice(argv.indexOf('--') + 1)
      for (const path of paths) saved.set(`${MEMORY}/${path}`, disk.get(`${MEMORY}/${path}`) ?? '')
      world.commits.push({ subject: stdin.split('\n')[0] ?? '', paths, author: argv.find((one) => one.startsWith('GIT_AUTHOR_NAME='))?.split('=')[1] ?? '' })
    }
    if (argv.includes('rev-parse')) return 'abc1234\n'
    if (argv[0] === 'grep') return world.matches
    return argv.includes('sh') ? world.transcript : ''
  }

  on('env.get', (_$, { name }) => ({ value: world.env[name] }))
  on('settings.read', () => ({ value: settings }))
  on('session.repo', () => ({ value: null }))
  on('session.root', () => ({ value: ROOT }))
  on('session.cwd', () => ({ value: ROOT }))
  on('session.id', () => ({ value: world.id }))
  on('session.model', () => ({ value: 'claude-opus-5-6' }))
  on('session.info', () => ({ value: { transcriptPath: '/home/me/.claude/projects/-w/s1.jsonl' } }))
  on('session.messages', () => ({ value: world.messages }))
  on('session.start', () => ({ cwd: ROOT }))
  on('fs.read', (_$, e) => {
    if (e.path.endsWith('/prompts/kibitzer.md')) return { value: 'persona' }
    if (/\/agents\/\w+\.md$/.test(e.path)) return { value: AGENT_FILE }
    const text = disk.get(e.path)
    return text === undefined ? missing : { value: text }
  })
  on('fs.write', (_$, e) => {
    disk.set(e.path, e.text)
    return { value: undefined }
  })
  on('fs.exists', (_$, e) => ({ value: kindOf(e.path) !== undefined }))
  on('fs.stat', (_$, e) => {
    const kind = kindOf(e.path)
    if (kind === undefined) return missing
    const mtimeMs = world.times.get(e.path) ?? 1
    return { value: { kind, size: disk.get(e.path)?.length ?? 0, mtimeMs, isLink: false, realPath: e.path } }
  })
  on('fs.list', (_$, e) => {
    const path = (e.path ?? ROOT).replace(/\/$/, '')
    const names = new Set([...disk.keys()].filter((one) => one.startsWith(`${path}/`)).map((one) => one.slice(path.length + 1).split('/')[0] ?? ''))
    return {
      value: [...names].map((name) => {
        if (world.links.includes(`${path}/${name}`)) return { name, kind: 'other' as const, size: 0, mtimeMs: 0, isLink: true }
        const text = disk.get(`${path}/${name}`)
        const kind = kindOf(`${path}/${name}`) ?? ('other' as const)
        return { name, kind, size: text?.length ?? 0, mtimeMs: text === undefined ? 0 : 1, isLink: false }
      }),
    }
  })
  on('process.run', (_$, e) => ({
    value: { exitCode: 0, stdout: run(e.argv, e.init?.stdin), stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('model.complete', (_$, e) => {
    world.requests.push(e)
    const content = world.answers.shift() ?? []
    const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    if (world.isDown) return { value: { isAnswered: false, reason: 'api-error', error: 'server_error', usage } } as never
    return { value: { isAnswered: true as const, text: '', content, usage } }
  })
  on('agent.spawn', (_$, e) => {
    if (e.model?.startsWith('claude-')) return { deny: 'a launch takes only short names of models' }
    world.spawned.push(e.prompt)
    const agentId = `agent-${world.spawned.length}`
    // The test kit hands on the Agent tool's own names, where the engine says `subagentType`.
    const { subagent_type: type = e.subagentType } = e as { subagent_type?: string }
    // A launch from a timer passes none of the plugin's own hooks. So only what was registered before counts.
    world.agents.push({ id: agentId, type, model: world.registered.get(type)?.model ?? 'sonnet' })
    // The test kit gives a plugin the id from `result`, where the engine gives it from `agentId`.
    return { model: 'sonnet', agentId, result: { agentId } } as never
  })
  on('agent.register', (_$, e) => {
    const agent = `oh-my-claude:${e.name}`
    world.registered.set(agent, e)
    return { value: { agent } } as never
  })
  on('agent.list', () => ({ value: world.agents as never }))
  on('tool.check', (_$, { input }) => {
    const { file_path = '' } = (input ?? {}) as { file_path?: string }
    return { decision: world.denied.includes(file_path) ? 'deny' : 'allow' }
  })
  on('tool.register', () => ({ value: { tool: '' } }))
  on('command.register', (_$, e) => {
    world.commands.push(e.name)
    return { value: { command: '' } }
  })
  on('ui.log', (_$, e) => {
    if (e.to !== 'debug') world.logs.push(e.text)
    return { value: undefined }
  })
  on('turn.complete', () => ({ text: '' }))
  on('prompt.submit', (_$, e) => {
    world.prompts.push(e)
    return { text: e.text }
  })
  on('tool.call', (_$, e) => {
    if (e.tool === 'Write' && typeof e.file_path === 'string') {
      const type = disk.has(e.file_path) ? 'update' : 'create'
      disk.set(e.file_path, String(e.content))
      return { result: { type } }
    }
    if (e.tool === 'TaskStop') world.stopped.push(String(e.task_id))
    return { result: {} }
  })
  return world
}

type World = ReturnType<typeof memoryWorld>

/** The person writes. Answers what the model reads beside it, once everything in the background is done. */
export async function say($: Engine, world: World, text: string): Promise<string> {
  await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
  await world.clock.settle()
  return (world.prompts.at(-1)?.context ?? []).join('\n\n')
}

export async function endTurn($: Engine, world: World, more: object = {}): Promise<void> {
  await $.turn.complete({ turnId: 't', reason: 'answer', answer: 'Done.', durationMs: 1, isAborted: false, ...more })
  await world.clock.settle()
}

/** The person types a command. Answers what it prints. */
export async function typed($: Engine, command: string, args = ''): Promise<string> {
  const presentation = { isFullscreen: false, columns: 80 }
  const { text = '' } = await $.command.run({ command, args, origin: { kind: 'composer' }, presentation })
  return text
}
