import type { EngineInterface, Register } from 'claude-code'

// Sends prompts as the plugin does, and writes down what its own hooks hear. engine-facts.mjs drives it.

declare module 'claude-code' {
  interface PluginState {
    probe: { kept: string }
  }
}

const lines: string[] = []
let atEnd: string | undefined
let slowMs = 0
let readMs = 0
let isAborting = false
let written: Promise<void> = Promise.resolve()

/** One write at a time: of two at once the older could end last, and the newest line would be lost. */
async function note($: EngineInterface, event: string, text = ''): Promise<void> {
  lines.push(JSON.stringify({ at: Date.now(), event, text }))
  written = written.then(async () => $.fs.write(`${await $.session.root()}/probe.log`, `${lines.join('\n')}\n`))
  await written
}

async function send($: EngineInterface, text: string, more: { wait?: false } = {}): Promise<void> {
  const answer = $.prompt.submit({ text, ...more }).catch((error) => ({ drop: String(error) }))
  // While the command that set the timer still answers, Claude Code refuses the prompt at once.
  const early = await Promise.race([answer, $.clock.sleep(50).then(() => undefined)])
  if (early?.drop?.includes('called from a command.run hook')) {
    $.clock.after(100, () => void send($, text, more))
    return
  }
  await note($, 'sent', text)
  const { drop } = await answer
  await note($, drop === undefined ? 'entered' : 'dropped', drop === undefined ? text : `${text}: ${drop}`)
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'probe', description: 'timer or late <ms> <text>, end or keep <text>, slow or read <ms>, abort or look', immediate: true })
    await note($, 'ready')
    return started
  })
  on('command.run', { command: 'probe' }, async ($, e) => {
    const [what, first = '', ...rest] = e.args.split(' ')
    if (what === 'timer') $.clock.after(Number(first), () => void send($, rest.join(' ')))
    if (what === 'late') $.clock.after(Number(first), () => void send($, rest.join(' '), { wait: false }))
    if (what === 'end') atEnd = [first, ...rest].join(' ')
    if (what === 'keep') await $.state.set({ plugin: 'probe', key: 'kept' }, first, { lasts: 'transcript' })
    if (what === 'slow') slowMs = Number(first)
    if (what === 'read') readMs = Number(first)
    if (what === 'abort') isAborting = true
    const agents = (await $.agent.list()).filter(({ status }) => status === 'running').length
    await note($, 'command', `${what} status=${(await $.session.info()).state?.status} agents=${agents}`)
    return { text: `probe: ${e.args}` }
  })
  on('prompt.submit', async ($, e, next) => {
    await note($, 'heard', e.text)
    if (e.text.startsWith('refused ')) return { drop: 'the probe refuses it' }
    return next(e.origin.kind === 'plugin' ? { ...e, context: ['Only the model reads this.'] } : e)
  })
  on('state.set', { plugin: 'probe', key: 'kept' }, async ($, e, next) => {
    if (next.origin.plugin === 'engine') await note($, 'puts back', `${e.value} over ${e.previous}`)
    return next(e)
  })
  on('session.append', { door: 'delivery' }, async ($, e, next) => {
    const text = e.message.content.map((block) => ('text' in block ? block.text : '')).join()
    if (e.agentId === undefined && e.origin.kind === 'composer') await note($, 'row', text)
    return next(e)
  })
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    next.signal.addEventListener('abort', () => void note($, 'cut'))
    return next(e)
  })
  on('session.stop', async ($, e, next) => {
    await note($, 'stop')
    return next(e)
  })
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await note($, 'turn', e.text)
    return next(e)
  })
  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined && e.index === 0) {
      const messages = await $.session.messages({ last: 1 })
      const text = 'deny' in messages ? messages.deny : messages.at(-1)?.text
      await note($, next.signal.aborted ? 'is over' : 'asks', text)
    }
    if (e.agentId !== undefined || !isAborting) return yield* next(e)
    isAborting = false
    await $.turn.abort({ turnId: e.turnId })
    yield { kind: 'stop', stopReason: 'end_turn', usage: null }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
  })
  // The plugin reads this file as it decides what follows from a turn.
  on('fs.read', async ($, e, next) => {
    const ms = e.path.endsWith('/boulder.json') ? readMs : 0
    if (ms > 0) {
      readMs = 0
      await $.clock.sleep(ms)
    }
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined) return done
    await note($, 'end', e.reason)
    const [text, ms] = [atEnd, slowMs]
    atEnd = undefined
    slowMs = 0
    if (ms > 0) await $.clock.sleep(ms)
    if (ms > 0) await note($, 'end is done')
    if (text !== undefined) void send($, text)
    // As in register.ts of the plugin: without one more call its own hook would miss some of these prompts.
    await $.session.info()
    return done
  })
}
