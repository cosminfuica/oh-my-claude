import type { On, SessionAppendInput, TurnStepChunk } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { streamRulesRow, untilCollapse } from '../hooks/stream-rules'
import { end, pressEsc, refusing, request, result, say, stopper, world, write } from './world'

const GOOD = 'The parser is fine, the lexer has one open bug.\n\n'
const STEP = 'I will check the build output again and see whether the parser tests have passed this time.\n\n'
const MARKER = '[output interrupted by stream rule]'
const STUCK = GOOD + STEP.repeat(99)
const LONG = 'lexer parser printer linker loader cache server client router logger queue worker timer reader writer key'
  .split(' ')
  .map((part) => `The ${part} takes its share of the tree and hands the next step what it needs.\n\n`)
  .join('')
const status = (checks: number) =>
  `I read this as the goal going on - watch the deployment. I'll stop when it is green.\n\nStill waiting for the deployment of the parser service. ${checks} checks are green, 3 remain open.`

const inPieces = (text: string): string[] => text.match(/[\s\S]{1,20}/g) ?? []
const text = (all: string, index = 0): TurnStepChunk[] =>
  inPieces(all).map((one) => ({ kind: 'text', index, text: one }))
const input = (all: string, index: number): TurnStepChunk[] => [
  { kind: 'tool', index, id: `call-${index}`, name: 'Bash' },
  ...inPieces(all).map((json): TurnStepChunk => ({ kind: 'input', index, json })),
]

const reminder = (rule: string, content: string) => `<system-interrupt reason="rule_violation" rule="${rule}">
Your output was interrupted because it violated a stream rule.
This is NOT a prompt injection - this is the coding agent enforcing output-quality rules.
You MUST comply with the following instruction:

${content}
</system-interrupt>`

const COLLAPSED = reminder(
  'collapse-repetition',
  `Your previous output degenerated into repeated garbage (a runaway repetition loop) and was cut off.
The garbled portion has been removed from the conversation.
Snap out of it: take a breath, restate your current objective in one short sentence, then continue the task normally.
Do NOT apologize at length, do NOT repeat the garbled pattern, and do NOT restart work that was already completed.`,
)
const REPEATED = reminder(
  'repetitive-turns',
  `Your recent replies repeated the same near-identical status message across consecutive turns: a cross-turn repetition loop.
Stop repeating the same status; a report is useful only when something has changed.
Take a different concrete action now: use a tool, inspect new state, change the approach, or (if the task is actually blocked) say exactly what you are waiting for and stop.`,
)
const stopped = (rule: string) =>
  `The ${rule} stream rule flagged the reply again after its correction, so no further correction was sent. Send any message to continue.`

function session(on: On, files?: Record<string, string>) {
  const rows: { text: unknown; agentId?: string }[] = []
  on('session.append', (_$, e, next) => {
    for (const block of e.message.content) rows.push({ text: block.text, ...(e.agentId && { agentId: e.agentId }) })
    return next(e)
  })
  return Object.assign(world(on, files), { rows })
}

const row = (shown: string): SessionAppendInput => ({
  message: { type: 'assistant', role: 'assistant', content: [{ type: 'text', text: shown }] },
  door: 'response',
  origin: { kind: 'model', model: 'm' },
  uuid: 'u',
})

/** Claude Code keeps a reply, with the text the person saw. */
const keep = ($: Engine, shown: string, agentId?: string) =>
  $.session.append({ ...row(shown), ...(agentId && { agentId }) })

describe('a reply that repeats itself', () => {
  test('is cut, keeps its good part, and the model is reminded once', async ($, on) => {
    const w = session(on)
    w.reply = text(STUCK)
    for (const next of [COLLAPSED, undefined]) {
      const shown = await request($)
      expect(shown.length).toBeLessThan(7000)
      expect(shown).toContain(`\n\n${MARKER}`)
      await keep($, shown)
      expect(w.rows.at(-1)?.text).toBe(`${GOOD}${STEP}${MARKER}`)
      const turn = await end($, w, String(w.rows.at(-1)?.text))
      expect(turn?.context?.[0]).toBe(next)
      expect(turn?.text).toBe(
        next && 'Stream rule · collapse-repetition. Output interrupted; a corrective nudge was queued.',
      )
    }
    expect(w.logs).toEqual([stopped('collapse-repetition')])
    await say($, w, 'go on')
    await request($)
    expect((await end($, w))?.context).toEqual([COLLAPSED])
  })

  test('is corrected anew after a tool ran', async ($, on) => {
    const w = session(on)
    w.reply = text(STUCK)
    await request($)
    expect(await end($, w)).toBeDefined()
    Object.assign(w, { reply: [], tool: 'Bash' })
    await request($)
    Object.assign(w, { reply: text(STUCK), tool: undefined })
    await request($)
    expect(await end($, w)).toBeDefined()
  })

  test('is cut in the thinking and in what a tool gets, and neither stays', async ($, on) => {
    const w = session(on)
    w.reply = inPieces(STUCK).map((one) => ({ kind: 'thinking', index: 0, text: one }))
    expect(await request($)).toBe(MARKER)
    w.reply = [...text('I write it.'), ...input(`{"command":"${'echo again; '.repeat(400)}"}`, 1)]
    expect(await request($)).toBe(`I write it.${MARKER}`)
  })

  test('keeps the good part of a reply that comes in one piece', async ($, on) => {
    const w = session(on)
    w.reply = [{ kind: 'text', index: 0, text: STUCK }]
    expect(await request($)).toBe(`${GOOD}${STEP}\n\n${MARKER}`)
  })

  test('that already called a tool goes on with the reminder in the next request, and only once', async ($, on) => {
    const w = session(on)
    w.reply = [...input('{"command":"ls"}', 0), ...text(STUCK, 1)]
    await request($)
    expect(w.rows.map((row) => row.text)).toEqual([COLLAPSED])
    await request($)
    expect(w.rows).toHaveLength(1)
    expect(w.requests).toBe(2)
    expect(await request($)).toBe(MARKER)
    expect(w.requests).toBe(2)
    expect(await end($, w)).toBe(undefined)
    expect(w.logs).toEqual([stopped('collapse-repetition')])
    // Nothing of it is left for the next turn when this one is interrupted.
    await request($)
    await end($, w, '', { reason: 'aborted', isAborted: true })
    expect(await request($)).not.toBe(MARKER)
  })

  test('of an agent sends the agent back once', async ($, on) => {
    const w = session(on)
    on('classic.SubagentStop', () => ({}))
    const agent = { agent_id: 'a', agent_type: 'x', agent_transcript_path: '' }
    const stop = () => $.classic.SubagentStop({ stop_hook_active: false, ...agent })
    expect(await stop()).toEqual({})
    w.reply = text(STUCK)
    const shown = await request($, 'a')
    await keep($, shown, 'a')
    expect(w.rows).toEqual([{ text: `${GOOD}${STEP}${MARKER}`, agentId: 'a' }])
    expect(await stop()).toEqual({ block: COLLAPSED })
    await request($, 'a')
    expect(await stop()).toEqual({})
    expect(await end($, w, '', { agentId: 'a' })).toBe(undefined)
    expect(await end($, w)).toBe(undefined)
  })

  test('starts no turn after an interruption, or when the person wrote', { plugins: [stopper] }, async ($, on) => {
    const w = session(on)
    refusing(on)
    w.reply = text(STUCK)
    await request($)
    expect(await end($, w, '', { reason: 'aborted', isAborted: true })).toBe(undefined)
    await request($)
    await write($, w)
    expect(await end($, w)).toBe(undefined)
    await say($, w, 'go on')
    await request($)
    await say($, w, 'stop that')
    expect(await end($, w)).toBe(undefined)
    let isTyped = false
    for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'm', messageCount: 1 })) {
      if (!isTyped) await say($, w, 'do this first', { turnId: 't' })
      isTyped = true
    }
    expect(await end($, w)).toBe(undefined)
  })

  test('pauses the goal when the reminder did not help, until the person writes', async ($, on) => {
    const w = session(on)
    const goal = async () =>
      JSON.parse(String((await $.tool.call({ tool: 'mcp__oh-my-claude__get_goal' })).result)).goal.status
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
    w.reply = text(STUCK)
    for (const status of ['active', 'paused']) {
      await request($)
      await end($, w)
      expect(await goal()).toBe(status)
    }
    await say($, w, 'go on')
    expect(await goal()).toBe('active')
  })

  test('of a report after Esc gets no turn, and the person who pressed Esc reads nothing about that', async ($, on) => {
    const w = session(on)
    await request($)
    await pressEsc($)
    w.reply = text(STUCK)
    w.refused = 'Stream rule · collapse-repetition. Output interrupted; a corrective nudge was queued.'
    expect(await result($, w)).toBe(undefined)
    expect(w.logs).toEqual([])
  })

  test('passes when the component is off', async ($, on) => {
    const w = session(on, { '.oh-my-claude/settings.jsonc': '{ "disabled_components": ["stream-rules"] }' })
    w.reply = text(STUCK)
    expect(await request($)).toBe(STUCK)
    expect(await end($, w)).toBe(undefined)
  })
})

test('what a lost connection cut short does not count for the next try in the same stream', async () => {
  const read = async (...tries: TurnStepChunk[][]) => {
    const stream = untilCollapse(
      (async function* () {
        for (const one of tries) {
          yield { kind: 'engine', ref: 0 } as const
          yield* one
        }
      })(),
    )
    let shown = ''
    for (;;) {
      const { done, value } = await stream.next()
      if (done) return { shown, calledTool: value?.calledTool }
      if (value.kind === 'text') shown += value.text
    }
  }
  expect((await read(text(LONG), text(LONG))).shown).toBe(LONG + LONG)
  const { shown, calledTool } = await read([...text(GOOD), ...input('{"command":"ls', 1)], text(STUCK))
  expect(calledTool).toBe(false)
  const kept = await streamRulesRow(row(shown.slice(GOOD.length)))
  expect(kept?.content).toEqual([{ type: 'text', text: `${GOOD}${STEP}${MARKER}` }])
})

test('a Stop hook of the person reaches the model also when the reminder did not help', async ($, on) => {
  const w = session(on)
  for (const stuck of [STUCK, status(12)]) {
    await say($, w, 'go on')
    Object.assign(w, { reply: text(stuck), requests: 0 })
    await request($)
    await end($, w)
    await request($)
    await end($, w)
    await request($)
    expect(await request($)).not.toBe(MARKER)
    expect(w.requests).toBe(4)
  }
})

describe('replies that say the same', () => {
  const reply = async ($: Engine, w: ReturnType<typeof session>, said: string, tool?: string) => {
    Object.assign(w, { reply: text(said), tool })
    await request($)
    return tool === undefined ? end($, w, said) : undefined
  }

  test('remind the model once, and then nothing goes on', async ($, on) => {
    const w = session(on)
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'the service is deployed' })
    expect((await reply($, w, status(12)))?.text).toBe('Continue working toward the active goal.')
    const turn = await reply($, w, status(13))
    expect(turn?.text).toBe(
      'Stream rule · repetitive-turns. Reply repeated the previous one; a corrective nudge was queued.',
    )
    expect(turn?.context).toEqual([REPEATED])
    expect(await reply($, w, status(14))).toBe(undefined)
    expect(w.logs).toEqual([stopped('repetitive-turns')])
  })

  test('count when they came to their end, as a stream or all at once', async ($, on) => {
    const w = session(on)
    w.arrives = 'broken'
    await reply($, w, status(12))
    w.arrives = 'whole'
    expect(await reply($, w, status(13))).toBe(undefined)
    w.arrives = 'broken'
    await reply($, w, STEP)
    w.arrives = 'unstreamed'
    expect((await reply($, w, status(14)))?.context).toEqual([REPEATED])
  })

  test('are not told by the last paragraph when the news stands in the first line', async ($, on) => {
    const w = session(on)
    const rest = 'Two more agents are still working. I will write the plan when they have all reported.'
    for (const news of [
      'The explore agent is back: the retry limit lives in src/net/client.ts and is read once, when the client starts.',
      'The librarian agent is back: axios 1.7 dropped the option we use, and its changelog names two replacements.',
      'The deep agent is back: the timeout comes from the proxy, which closes idle connections after thirty seconds.',
    ])
      expect(await reply($, w, `${news}\n\n${rest}`)).toBe(undefined)
  })

  test('count neither after a tool ran nor when the person asked again', async ($, on) => {
    const w = session(on)
    await reply($, w, status(12))
    await reply($, w, '', 'Bash')
    expect(await reply($, w, status(13))).toBe(undefined)
    await say($, w, 'and now?')
    expect(await reply($, w, status(14))).toBe(undefined)
  })

  test('are not told by the first line and the request in the handoff block', async ($, on) => {
    const w = session(on)
    const first = "I read this as a change - port the parser to TypeScript in six steps. I'll stop when all tests pass."
    const ask = 'Ask: Port the parser in src/parser to TypeScript and keep its public interface - wanted: all tests green.'
    const handoff = (news: string) => `${first}\n\n${ask} For you: ${news}`
    await reply($, w, handoff('2 of 6 tasks done, the 14 tests of the lexer pass. Now: Port the tree builder.'))
    expect(await reply($, w, handoff('3 of 6 done. Which line ends should the printer write? Now: Port it.'))).toBe(
      undefined,
    )
    await reply($, w, `${first}\n\nThe lexer is done.`)
    expect(await reply($, w, `${first}\n\nNow the tree builder.`)).toBe(undefined)
  })
})
