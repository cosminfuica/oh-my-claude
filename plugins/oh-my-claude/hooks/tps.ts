import type { EngineInterface, HookStream, TurnCompleteInput, TurnStepChunk, TurnStepResult } from 'claude-code'

/** Below this much writing time a rate is mostly noise, so none is shown. */
const MIN_WRITING_MS = 500

/** One turn of the main conversation. The rate counts `written` tokens over `writingMs`, all in milliseconds. */
export type Run = {
  turnId: string
  answeringMs: number
  writingMs: number
  written: number
  prompt: number
  cached: number
  output: number
}

const freshRun = (turnId: string): Run => ({
  turnId,
  answeringMs: 0,
  writingMs: 0,
  written: 0,
  prompt: 0,
  cached: 0,
  output: 0,
})
let run = freshRun('')

/** Passes one answer of the model on as it arrives, and measures it. For each piece it only reads a clock. */
export async function* timeStep(
  turnId: string,
  stream: HookStream<TurnStepChunk, TurnStepResult>,
  clock = () => performance.now(),
): AsyncGenerator<TurnStepChunk, TurnStepResult> {
  if (run.turnId !== turnId) run = freshRun(turnId)
  const mine = run
  let startedAt: number | undefined
  let firstAt: number | undefined
  let lastAt = 0
  let hasThought = false
  try {
    for await (const piece of stream) {
      const now = clock()
      startedAt ??= now
      if (piece.kind === 'text' || piece.kind === 'thinking' || piece.kind === 'input') {
        // Thinking arrives as a summary or not at all, after the tokens it took. A first piece past block 0 shows it.
        hasThought ||= piece.kind === 'thinking' || (firstAt === undefined && piece.index > 0)
        firstAt ??= now
        lastAt = now
      }
      yield piece
    }
  } finally {
    if (startedAt !== undefined) mine.answeringMs += clock() - startedAt
  }
  const step = await stream.result
  if (step.usage === null) return step
  const { input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens } = step.usage
  mine.prompt += input_tokens + cache_read_input_tokens + cache_creation_input_tokens
  mine.cached += cache_read_input_tokens
  mine.output += output_tokens
  const from = (hasThought ? startedAt : firstAt) ?? Infinity
  if (lastAt > from) {
    mine.writingMs += lastAt - from
    mine.written += output_tokens
  }
  return step
}

/** `TPS 58.3 tok/s. Cache hit 96.1%, 42.0s`, without the rate when too little was streamed to measure one. */
export function runLine({ answeringMs, writingMs, written, prompt, cached, output }: Run): string | undefined {
  if (output <= 0 || answeringMs <= 0) return undefined
  const rate =
    writingMs >= MIN_WRITING_MS && written > 0 ? `TPS ${(written / (writingMs / 1000)).toFixed(1)} tok/s. ` : ''
  const hit = prompt > 0 ? (cached / prompt) * 100 : 0
  return `${rate}Cache hit ${hit.toFixed(1)}%, ${(answeringMs / 1000).toFixed(1)}s`
}

/** Shows the line under a finished turn, in the terminal only. The model does not read a line of `$.ui.log`. */
export async function tpsTurnEnd($: EngineInterface, e: TurnCompleteInput): Promise<void> {
  const line = e.agentId === undefined && e.turnId === run.turnId ? runLine(run) : undefined
  if (line !== undefined && (await $.session.surfaces())[0] === 'terminal') $.ui.log(line)
}
