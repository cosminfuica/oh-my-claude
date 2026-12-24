import type {
  AgentInfo,
  CommandRunResult,
  On,
  PromptSubmitInput,
  SessionMessage,
  TurnStepChunk,
  TurnUsage,
} from 'claude-code'
import { type Engine, mock } from 'claude-code/testing'

export const ROOT = '/w'
export const SESSION = '11111111-1111-4111-8111-111111111111'
export const HOUR = 3_600_000
const START = Date.parse('2026-12-24T12:00:00Z')

type File = { text: string; at: number }

/** A project in memory, and a session whose engine answers what a test sets on the returned object. */
export function world(on: On, files: Record<string, string> = {}, env: Record<string, string> = {}) {
  const disk = new Map<string, File>(
    Object.entries(files).map(([path, text]) => [path.startsWith('/') ? path : `${ROOT}/${path}`, { text, at: START }]),
  )
  const clock = mock.clock(on, { now: START })
  mock.env(on, { HOME: '/home/me', ...env })
  const state = {
    clock,
    disk,
    prompts: [] as PromptSubmitInput[],
    /** The text of a prompt that something beneath the plugin refuses. */
    refused: '',
    logs: [] as string[],
    /** The tools and commands the plugin registered. */
    offered: [] as string[],
    agents: [] as Partial<AgentInfo>[],
    messages: [] as SessionMessage[],
    usage: null as TurnUsage | null,
    /** What the next answers of the model stream, and the tool they call. */
    reply: [] as TurnStepChunk[],
    tool: undefined as string | undefined,
    /** How they arrive: as a stream that comes to its end or breaks off, or all at once. */
    arrives: 'whole' as 'whole' | 'broken' | 'unstreamed',
    requests: 0,
    run: [] as (readonly string[])[],
    stdout: '{}',
    copied: '',
    /** A folder that is a link to another one. */
    link: '',
    root: ROOT,
    status: 'idle' as 'idle' | 'busy' | 'waiting',
    read: (path: string) => disk.get(`${ROOT}/${path}`)?.text,
    age: (path: string, days: number) => {
      const file = disk.get(`${ROOT}/${path}`)
      if (file) file.at = START - days * 24 * HOUR
    },
  }
  const below = (path: string) => [...disk.keys()].filter((name) => name.startsWith(`${path}/`))
  const stat = (path: string) => {
    const file = disk.get(path)
    if (file)
      return { kind: 'file' as const, size: file.text.length, mtimeMs: file.at, isLink: false, realPath: path }
    if (below(path).length === 0 && !folders.has(path)) return undefined
    return { kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: path === state.link, realPath: path }
  }
  const folders = new Set([ROOT, '/home/me'])
  const missing = { deny: 'failed: ENOENT' }
  on('fs.read', (_$, e) => {
    const file = disk.get(e.path)
    return file ? { value: file.text } : missing
  })
  on('fs.write', (_$, e) => {
    disk.set(e.path, { text: e.text, at: clock.now() })
    return { value: undefined }
  })
  on('fs.rename', (_$, e) => {
    const file = disk.get(e.from)
    if (!file) return missing
    disk.delete(e.from)
    disk.set(e.to, file)
    return { value: undefined }
  })
  on('fs.exists', (_$, e) => ({ value: stat(e.path) !== undefined }))
  on('fs.stat', (_$, e) => {
    const value = stat(e.path)
    return value ? { value } : missing
  })
  on('fs.list', (_$, e) => {
    const path = e.path ?? ROOT
    if (stat(path) === undefined) return missing
    const names = [...new Set(below(path).map((name) => name.slice(path.length + 1).split('/')[0] ?? ''))]
    return {
      value: names.map((name) => {
        const { kind = 'other', size = 0, mtimeMs = 0 } = stat(`${path}/${name}`) ?? {}
        return { name, kind, size, mtimeMs, isLink: false }
      }),
    }
  })
  on('fs.remove', (_$, e) => {
    if (below(e.path).length > 0) return { deny: 'failed: ENOTEMPTY' }
    disk.delete(e.path)
    return { value: undefined }
  })
  on('session.root', () => ({ value: state.root }))
  on('session.cwd', () => ({ value: ROOT }))
  on('session.id', () => ({ value: SESSION }))
  on('session.info', () => ({
    value: { transcriptPath: `/home/me/transcripts/${SESSION}.jsonl`, state: { status: state.status } },
  }))
  on('session.messages', () => ({ value: state.messages }))
  on('session.start', () => ({ cwd: ROOT }))
  on('session.compact', (_$, e) => ({ messages: e.messages }))
  on('agent.list', () => ({ value: state.agents as AgentInfo[] }))
  on('tool.register', (_$, e) => {
    state.offered.push(e.name)
    return { value: { tool: e.name } }
  })
  on('command.register', (_$, e) => {
    state.offered.push(`/${e.name}`)
    return { value: { command: e.name } }
  })
  on('ui.log', (_$, e) => {
    if (e.to !== 'debug') state.logs.push(e.text)
    return { value: undefined }
  })
  on('ui.copy', (_$, e) => {
    state.copied = e.text
    return { value: { isCopied: true } }
  })
  on('process.run', (_$, e) => {
    state.run.push(e.argv)
    return { value: { exitCode: 0, stdout: state.stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('classic.Stop', () => ({}))
  on('turn.step', async function* (_$, { turnId, index }) {
    state.requests++
    if (state.arrives !== 'unstreamed') yield* state.reply
    if (state.arrives === 'whole') yield { kind: 'stop', stopReason: 'end_turn', usage: state.usage }
    const answer = state.reply.map((chunk) => (chunk.kind === 'text' ? chunk.text : '')).join('')
    const toolUses = state.tool === undefined ? [] : [{ name: state.tool, input: {} }]
    return { turnId, index, answer, toolUses, stopReason: 'end_turn', usage: state.usage }
  })
  on('turn.complete', () => ({ text: '' }))
  on('prompt.submit', (_$, e) => {
    if (e.text === state.refused) return { drop: 'refused' }
    state.prompts.push(e)
    return { text: e.text }
  })
  return state
}

type World = ReturnType<typeof world>

/** The person writes. Answers what the model reads beside it. */
export async function say($: Engine, w: World, text: string, more: Partial<PromptSubmitInput> = {}): Promise<string> {
  await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' }, ...more })
  return (w.prompts.at(-1)?.context ?? []).join('\n\n')
}

/** The person types a command. Answers what they read. */
export async function command($: Engine, name: string): Promise<CommandRunResult> {
  const presentation = { isFullscreen: false, columns: 80 }
  return $.command.run({ command: name, args: '', origin: { kind: 'composer' }, presentation })
}

/** The model is asked once, by the main conversation or an agent. Answers what the person sees of its reply. */
export async function request($: Engine, agentId?: string): Promise<string> {
  const step = { turnId: 't', index: 0, model: 'm', messageCount: 1, ...(agentId && { agentId }) }
  let shown = ''
  for await (const chunk of $.turn.step(step)) if (chunk.kind === 'text') shown += chunk.text
  return shown
}

/** A turn of the main conversation ends. Answers the plugin's next prompt, if it sent one. */
export async function end(
  $: Engine,
  w: World,
  answer = 'Done.',
  more: object = {},
): Promise<PromptSubmitInput | undefined> {
  const before = w.prompts.length
  await $.turn.complete({ turnId: 't', reason: 'answer', answer, durationMs: 1, isAborted: false, ...more })
  await w.clock.settle()
  return w.prompts[before]
}

/** Holds the plugin's own prompts back for a second, as the queue does while something else runs. */
export const queue = {
  name: 'queue',
  tier: 'prepend' as const,
  register(on: On) {
    on('prompt.submit', async ($, e, next) => {
      if (e.origin.kind === 'plugin') await $.clock.sleep(1000)
      return next(e)
    })
  },
}
