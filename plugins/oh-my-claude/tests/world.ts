import type {
  AgentInfo,
  CommandRunResult,
  On,
  PromptChangeInput,
  PromptChangeOrigin,
  PromptEditInput,
  PromptSubmitInput,
  RenderSurface,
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
    /** The text of a prompt that something beneath the plugin refuses, and what it says then. */
    refused: undefined as string | undefined,
    reason: 'refused',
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
    hasClipboard: true,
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
  on('session.stop', (_$, { isTurnRunning }) => ({ isTurnRunning }))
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
    if (!state.hasClipboard) return { value: { isCopied: false, reason: 'no-surface' } }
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
    if (e.text === state.refused) return { drop: state.reason }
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

/** The kit raises the events of the prompt box, but its types leave them out. */
type PromptBox = { edit(e: PromptEditInput): Promise<unknown>; change(e: PromptChangeInput): Promise<unknown> }
export const promptBox = ($: Engine) => $.prompt as Engine['prompt'] & PromptBox
/** The prompt box holds another text, and not because the person typed it. */
export const box = async ($: Engine, origin: PromptChangeOrigin, text: string) =>
  promptBox($).change({ origin, text, cursor: text.length })

/** What the plugin draws above the prompt box. */
export const band = ($: Engine, surface: RenderSurface = 'terminal', isCollapsed = false) =>
  $.ui.mount({
    plugin: 'oh-my-claude',
    surface,
    component: 'AbovePrompt',
    props: {
      hasSurvey: false,
      isCollapsed,
      isWorking: false,
      maxRows: 20,
      bodyColumns: 100,
      scroll: { offset: 0, bodyRows: 20 },
      view: {},
    },
  })

/** The person types a command. Answers what they read. */
export async function command($: Engine, name: string, args = ''): Promise<CommandRunResult> {
  const presentation = { isFullscreen: false, columns: 80 }
  return $.command.run({ command: name, args, origin: { kind: 'composer' }, presentation })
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

/** Claude Code tells of Esc at once. The end of the turn follows. */
export const pressEsc = ($: Engine, isTurnRunning = true) =>
  $.session.stop({ isTurnRunning, source: 'user', via: 'terminal' })

/** How Claude Code tells the model that the person said no to a call. With words the model goes on with those. */
export const NO = `The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file).`

/** The person says no to each Write. A plain no, without words, also stops the turn: see `stopper`. */
export function refusing(on: On, words?: string): void {
  const text = `${NO} ${words ?? 'STOP what you are doing and wait for the user to tell you how to proceed.'}`
  on('tool.call', { tool: 'Write' }, async (_$, _e, next) => {
    if (words === undefined) await new Promise<void>((stopped) => next.signal.addEventListener('abort', () => stopped()))
    return { result: text, text, isError: true } as never
  })
}
/** Stops the turn under a Write, so that the signal of the call aborts. In the kit a hook above that settles first does. */
export const stopper = {
  name: 'stopper',
  tier: 'prepend' as const,
  register(on: On) {
    on('tool.call', { tool: 'Write' }, async ($, e, next) => {
      void next(e)
      await $.clock.sleep(1)
      return { deny: 'stopped' }
    })
  },
}
export async function write($: Engine, w: World, more: object = {}): Promise<void> {
  const call = $.tool.call({ tool: 'Write', file_path: '/w/a', content: 'x', ...more })
  await w.clock.advance(1)
  await call
  await w.clock.settle()
}

/** Notes the turns that the plugin ends as they begin. */
export function ending(on: On): string[] {
  const ended: string[] = []
  on('turn.abort', (_$, { turnId }) => {
    ended.push(turnId)
    return { value: undefined }
  })
  return ended
}
/** Whether a turn asks the model once that text has come in: as it begins, or for a later request (`index`). */
export async function asksModel($: Engine, w: World, text: string, turnId: string, index = 0): Promise<boolean> {
  const before = w.requests
  w.messages = [{ role: 'user', text, toolUses: [] }]
  for await (const _ of $.turn.step({ turnId, index, model: 'm', messageCount: 1 }));
  return w.requests > before
}
/** What the person typed over a turn comes into it, just before the request that has it. Or what others sent (`more`). */
export async function deliver($: Engine, text: string, more: object = {}): Promise<void> {
  const message = { type: 'attachment', name: 'queued_command', role: 'user', content: [{ type: 'text', text }] } as const
  await $.session.append({ message, door: 'delivery', origin: { kind: 'composer' }, uuid: 'd', ...more } as never)
}
/** The model reads what the person typed over a turn. That is with the first request only after a compaction. */
export async function readsWords(
  $: Engine,
  w: World,
  text: string,
  turnId: string,
  index = 1,
  more: object = {},
): Promise<boolean> {
  await deliver($, text, more)
  return asksModel($, w, text, turnId, index)
}
/** What a turn begins with that the plugin's own prompt starts. */
export const OWN = 'The oh-my-claude plugin sent a message:\nThe user did not answer within 30 minutes.'

/** Work in the background has ended, and its result has a turn of its own. Answers like `end`. */
export async function result($: Engine, w: World): Promise<PromptSubmitInput | undefined> {
  await say($, w, 'An agent has finished.', { origin: { kind: 'task-notification' } })
  await request($)
  return end($, w)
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
