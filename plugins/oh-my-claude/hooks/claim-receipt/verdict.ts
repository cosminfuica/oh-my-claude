import type { ClaimVerdict, UnsupportedReason } from './match'

export const GATE_FLAGS_TAG = 'claim-receipt-flags'

/** What is kept of one judged answer. */
export type VerdictRecord = {
  version: 1
  answerEntryId: string
  epoch: number
  flagged: boolean
  nudged: boolean
  verdicts: readonly ClaimVerdict[]
}

const REASON_TEXT: Record<UnsupportedReason, string> = {
  'no-check': 'no check ran before this claim',
  'last-check-failed': 'the latest matching check before this claim failed',
  'stale-after-edit': 'code was edited after the last passing check',
}

const quote = (sentence: string): string =>
  JSON.stringify(sentence.length > 200 ? `${sentence.slice(0, 197)}...` : sentence)

/** One line about a claim that no check supports. */
export function describeFlag(verdict: ClaimVerdict): string {
  const reason = verdict.reason === undefined ? 'unsupported' : REASON_TEXT[verdict.reason]
  const check =
    verdict.receipt === undefined
      ? ''
      : ` (check entry ${verdict.receipt.entryId}, ${verdict.receipt.kind} ${verdict.receipt.outcome})`
  const edit =
    verdict.invalidatedBy === undefined
      ? ''
      : ` (edit entry ${verdict.invalidatedBy.entryId}${verdict.invalidatedBy.paths.length > 0 ? `: ${verdict.invalidatedBy.paths.join(', ')}` : ''})`
  return `- ${quote(verdict.claim.sentence)}: ${reason}${check}${edit}`
}

/** The advice after an answer with unsupported claims, from `describeFlag` lines. */
export function nudgeText(flags: readonly string[]): string {
  return [
    '<claim-receipt>',
    'Your last answer states results that no check result in this session supports:',
    ...flags,
    'Run the check and report its actual result, or say plainly that it was not verified. This is advisory and is shown once per user message.',
    '</claim-receipt>',
  ].join('\n')
}

/** The same lines for a gate reviewer's prompt. */
export function gateFlagsBlock(flags: readonly string[]): string {
  return [
    `<${GATE_FLAGS_TAG}>`,
    'The parent session made these success claims without a supporting check result (claim-receipt). Treat each as unverified and reproduce it from the artifacts:',
    ...flags,
    `</${GATE_FLAGS_TAG}>`,
  ].join('\n')
}
