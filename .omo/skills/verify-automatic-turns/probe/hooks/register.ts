import type { EngineInterface, Register } from 'claude-code'

// Sends prompts as the plugin does, and writes down what its own hooks hear. engine-facts.mjs drives it.

const lines: string[] = []
let atEnd: string | undefined
let slowMs = 0
let isAborting = false
let written: Promise<void> = Promise.resolve()

/** One write at a time: of two at once the older could end last, and the newest line would be lost. */
async function note($: EngineInterface, event: string, text = ''): Promise<void> {
  lines.push(JSON.stringify({ at: Date.now(), event, text }))
  written = written.then(async () => $.fs.write(`${await $.session.root()}/probe.log`, `${lines.join('\n')}\n`))
  await written
}

async function send($: EngineInterface, text: string): Promise<void> {
  const answer = $.prompt.submit({ text }).catch((error) => ({ drop: String(error) }))
  // While the command that set the timer still answers, Claude Code refuses the prompt at once.
  const early = await Promise.race([answer, $.clock.sleep(50).then(() => undefined)])
  if (early?.drop?.includes('called from a command.run hook')) {
    $.clock.after(100, () => void send($, text))
    return
  }
  await note($, 'sent', text)
  const { drop } = await answer
  await note($, drop === undefined ? 'entered' : 'dropped', drop === undefined ? text : `${text}: ${drop}`)
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'probe', description: 'timer <ms> <text>, end <text>, slow <ms>, abort or look', immediate: true })
    await note($, 'ready')
    return started
  })
  on('command.run', { command: 'probe' }, async ($, e) => {
    const [what, first = '', ...rest] = e.args.split(' ')
    if (what === 'timer') $.clock.after(Number(first), () => void send($, rest.join(' ')))
    if (what === 'end') atEnd = [first, ...rest].join(' ')
    if (what === 'slow') slowMs = Number(first)
    if (what === 'abort') isAborting = true
    const agents = (await $.agent.list()).filter(({ status }) => status === 'running').length
    await note($, 'command', `${what} status=${(await $.session.info()).state?.status} agents=${agents}`)
    return { text: `probe: ${e.args}` }
  })
  on('prompt.submit', async ($, e, next) => {
    await note($, 'heard', e.text)
    return next(e.origin.kind === 'plugin' ? { ...e, context: ['Only the model reads this.'] } : e)
  })
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await note($, 'turn', e.text)
    return next(e)
  })
  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined && e.index === 0) {
      const messages = await $.session.messages({ last: 1 })
      await note($, 'asks', 'deny' in messages ? messages.deny : messages.at(-1)?.text)
    }
    if (e.agentId !== undefined || !isAborting) return yield* next(e)
    isAborting = false
    await $.turn.abort({ turnId: e.turnId })
    yield { kind: 'stop', stopReason: 'end_turn', usage: null }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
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
    return done
  })
}
