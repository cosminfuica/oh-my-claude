import type { EngineInterface, TurnStepChunk } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { runLine, timeStep, tpsTurnEnd } from '../hooks/tps'
import { end, request, world } from './world'

type Stream = Parameters<typeof timeStep>[1]
const RUN = { turnId: 't', answeringMs: 42_000, writingMs: 2000, written: 100, prompt: 1000, cached: 961, output: 100 }
const USAGE = {
  model: 'm',
  input_tokens: 10,
  output_tokens: 5,
  cache_read_input_tokens: 90,
  cache_creation_input_tokens: 0,
}

test('the line, and its limits', () => {
  expect(runLine(RUN)).toBe('TPS 50.0 tok/s. Cache hit 96.1%, 42.0s')
  expect(runLine({ ...RUN, writingMs: 499 })).toBe('Cache hit 96.1%, 42.0s')
  expect(runLine({ ...RUN, prompt: 0 })).toBe('TPS 50.0 tok/s. Cache hit 0.0%, 42.0s')
  expect(runLine({ ...RUN, output: 0 })).toBe(undefined)
})

test('the rate counts from the first piece, or from the start when thinking came first', async () => {
  const lines: string[] = []
  const $ = { session: { surfaces: async () => ['terminal'] }, ui: { log: (line: string) => lines.push(line) } }
  /** One answer of 100 tokens that begins at 0 ms and whose pieces arrive from 1000 to 3000 ms. */
  const answer = async (turnId: string, piece: TurnStepChunk) => {
    let now = 0
    async function* stream(): AsyncGenerator<TurnStepChunk> {
      yield { kind: 'engine', ref: 1 }
      for (now of [1000, 3000]) yield piece
    }
    const usage = { ...USAGE, output_tokens: 100 }
    const result = Promise.resolve({ turnId, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage })
    const timed = timeStep(turnId, Object.assign(stream(), { result }) as unknown as Stream, () => now)
    for await (const _ of timed);
    const done = { turnId, reason: 'answer', answer: '', durationMs: 1, isAborted: false } as const
    await tpsTurnEnd($ as unknown as EngineInterface, done)
  }
  await answer('plain', { kind: 'text', index: 0, text: 'a' })
  await answer('thought, then wrote', { kind: 'text', index: 1, text: 'a' })
  await answer('thought, then called a tool', { kind: 'input', index: 1, json: '{' })
  const thought = 'TPS 33.3 tok/s. Cache hit 90.0%, 3.0s'
  expect(lines).toEqual(['TPS 50.0 tok/s. Cache hit 90.0%, 3.0s', thought, thought])
})

for (const [name, lines] of [
  ['terminal', ['Cache hit 90.0%']],
  ['desktop', []],
] as const)
  test(`one line under the whole turn: ${name}`, async ($, on) => {
    const w = world(on)
    on('session.surfaces', () => ({ value: [name] }))
    w.usage = USAGE
    w.reply = [{ kind: 'text', index: 0, text: 'a' }]
    await request($)
    await request($)
    await end($, w)
    await end($, w, 'Done.', { turnId: 'other' })
    expect(w.logs.map((line) => line.replace(/, [\d.]+s$/, ''))).toEqual([...lines])
  })
