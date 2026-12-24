import type { EngineInterface, PromptSubmitInput, SessionStartInput, TurnCompleteInput } from 'claude-code'

/** The time the first request with the tour offer was answered, kept for the person across sessions. */
const COMPLETED_AT = 'onboarding_completed_at'

const OFFER =
  'Answer fully; greet in their language; offer a one-line tour. On request/acceptance: ' +
  'invoke the Skill tool with `oh-my-claude:onboarding`.'

let isOffered = false

/** When the person was onboarded, in epoch milliseconds, or undefined while that is still open. */
export async function onboardedAt($: EngineInterface): Promise<number | undefined> {
  const at = await $.store.get(COMPLETED_AT)
  return typeof at === 'number' ? at : undefined
}

export async function onboardingStart($: EngineInterface, e: SessionStartInput): Promise<void> {
  if (!e.isInteractive || (await onboardedAt($)) !== undefined) return
  $.ui.log('Welcome to Oh My Claude. Ask anything.')
  $.ui.log('Use ulw for full workflows.')
}

export async function onboardingPrompt($: EngineInterface, e: PromptSubmitInput): Promise<string[]> {
  const isTyped = e.origin.kind === 'composer' || e.origin.kind === 'bridge'
  if (!isTyped || isOffered || (await onboardedAt($)) !== undefined) return []
  isOffered = true
  return e.command?.name === 'oh-my-claude:onboarding' ? [] : [OFFER]
}

/** A turn that failed or was interrupted leaves the offer open for the next session. */
export async function onboardingTurnEnd($: EngineInterface, e: TurnCompleteInput): Promise<void> {
  if (!isOffered || e.agentId !== undefined || e.reason !== 'answer') return
  await $.store.set(COMPLETED_AT, await $.clock.now())
  isOffered = false
}
