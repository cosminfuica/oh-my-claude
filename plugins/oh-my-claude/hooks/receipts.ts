import type { AgentSpawnInput, EngineInterface, PluginState, PromptSubmitInput, TurnCompleteInput } from 'claude-code'
import { classifyClaims } from './claim-receipt/classify'
import { buildTimeline } from './claim-receipt/evidence'
import { isFlagged, matchClaims } from './claim-receipt/match'
import { describeFlag, GATE_FLAGS_TAG, gateFlagsBlock, nudgeText, type VerdictRecord } from './claim-receipt/verdict'
import { type Config, configHome } from './config'
import { isHuman, readText } from './shared'

const RECEIPT = { plugin: 'oh-my-claude', key: 'claim_receipt' } as const
const NOTHING: PluginState['oh-my-claude']['claim_receipt'] = { epoch: 0, nudgedEpoch: -1, flags: [] }
const MAX_GATE_FLAGS = 20

/**
 * Compares the success claims in the final answer with the checks that really ran, and records the verdict.
 * With `claim_receipt.nudge` on, the person sees unsupported claims now and the model with the next prompt.
 */
export async function receiptsTurnEnd($: EngineInterface, e: TurnCompleteInput, config: Config): Promise<void> {
  if (e.agentId !== undefined || e.reason !== 'answer') return
  const claims = classifyClaims(e.answer)
  if (claims.length === 0) return
  const { value: state = NOTHING, version } = await $.state.get(RECEIPT)
  const messages = await $.session.messages({ last: 4096 })
  if (!Array.isArray(messages)) return
  const verdicts = matchClaims(buildTimeline(messages), claims)
  const flags = verdicts.filter(isFlagged).map(describeFlag)
  let nudged = false
  if (flags.length > 0) {
    const isDue = config.claim_receipt.nudge && state.nudgedEpoch !== state.epoch
    const next = { ...state, flags: [...state.flags, ...flags].slice(-MAX_GATE_FLAGS) }
    const note = { nudgedEpoch: state.epoch, note: nudgeText(flags) }
    // A prompt that arrived meanwhile has moved the state on. It neither inherits these flags nor loses its own note.
    const written = await $.state.set(RECEIPT, isDue ? { ...next, ...note } : next, {
      ifVersion: version,
      lasts: 'transcript',
    })
    nudged = isDue && written.isSet
    if (nudged) $.ui.log(note.note)
  }
  const record: VerdictRecord = {
    version: 1,
    answerEntryId: messages.findLast(({ role }) => role === 'assistant')?.uuid ?? '',
    epoch: state.epoch,
    flagged: flags.length > 0,
    nudged,
    verdicts,
  }
  // shortcut: one small file per session that is never removed, prune them when they add up.
  const file = `${await configHome($)}/claim-receipt/${await $.session.id()}.jsonl`
  await $.fs.write(file, `${(await readText($, file)) ?? ''}${JSON.stringify(record)}\n`)
}

export async function receiptsPrompt($: EngineInterface, e: PromptSubmitInput, config: Config): Promise<string[]> {
  const { note, ...state } = (await $.state.get(RECEIPT)).value ?? NOTHING
  const next = isHuman(e.origin) ? { ...state, epoch: state.epoch + 1, flags: [] } : state
  if (next !== state || note !== undefined) await $.state.set(RECEIPT, next, { lasts: 'transcript' })
  return note !== undefined && config.claim_receipt.nudge ? [note] : []
}

/** After a compaction the model may be told again. */
export async function receiptsCompacted($: EngineInterface): Promise<void> {
  const { value } = await $.state.get(RECEIPT)
  if (value) await $.state.set(RECEIPT, { ...value, nudgedEpoch: -1 }, { lasts: 'transcript' })
}

export async function receiptsSpawn($: EngineInterface, e: AgentSpawnInput, config: Config): Promise<AgentSpawnInput> {
  if (!config.claim_receipt.nudge || !/(?:^|[-:])gate-reviewer$/.test(e.subagentType)) return e
  const { flags } = (await $.state.get(RECEIPT)).value ?? NOTHING
  if (flags.length === 0 || e.prompt.includes(`<${GATE_FLAGS_TAG}>`)) return e
  return { ...e, prompt: `${e.prompt}\n\n${gateFlagsBlock(flags)}` }
}
