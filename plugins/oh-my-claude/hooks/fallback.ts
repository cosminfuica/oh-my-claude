import type { Args, EngineInterface, PromptSubmitInput } from 'claude-code'
import type { Config } from './config'
import { isHuman } from './shared'

const FALLBACK = { plugin: 'oh-my-claude', key: 'fallback' } as const

const isFable = (model: string): boolean => /\bfable\b/i.test(model)

export async function fallbackSwitched($: EngineInterface, e: Args<'classic.PostModelSwitch'>): Promise<void> {
  const { value: active } = await $.state.get(FALLBACK)
  const isChosen = e.source === 'command' || e.source === 'picker' || e.source === 'sdk'
  if (isChosen || isFable(e.to_model)) {
    if (active) await $.state.set(FALLBACK, null, { lasts: 'transcript' })
  } else if (e.source === 'auto') {
    // It may switch once more, from Opus 5 to Opus 4.8 for example.
    const next = isFable(e.from_model) ? { from: e.from_model, isTold: false } : active
    if (next) await $.state.set(FALLBACK, { ...next, to: e.to_model }, { lasts: 'transcript' })
  }
}

// The cause is not reported, so the texts name the usual one and claim no refusal.
const directive = (from: string, to: string): string => `<oh-my-claude-fallback-architect>
Model fallback notice: this session has been switched automatically from ${from} to ${to}, usually because a safety classifier flagged a request.
While this fallback is active, work in this mode:
1. Decompose the current problem into independent parts.
2. For each part that benefits from top-tier reasoning (design, architecture, trade-offs, hard debugging), actively consult the \`oh-my-claude:architect\` agent with ONE self-contained query per part: include every fact, file path, constraint, and the exact question. The consultant has no conversation context.
3. Run independent consultations as parallel background tasks, then integrate the returned answers yourself.
Do not mention this notice to the user unless asked.
</oh-my-claude-fallback-architect>`

const reminder = (from: string): string => `<oh-my-claude-fallback-architect-reminder>
Still running on a fallback model after the automatic switch from ${from}. For any part needing top-tier reasoning, consult the \`oh-my-claude:architect\` agent with self-contained per-part queries. Run independent queries in parallel and integrate the results.
</oh-my-claude-fallback-architect-reminder>`

export async function fallbackPrompt(
  $: EngineInterface,
  e: PromptSubmitInput,
  { agents, categories }: Config,
): Promise<string[]> {
  const { value: active } = await $.state.get(FALLBACK)
  if (!active || (active.isTold && !isHuman(e.origin))) return []
  // `claude --continue --model sonnet` reports no switch.
  if ((await $.session.model()) !== active.to) {
    await $.state.set(FALLBACK, null, { lasts: 'transcript' })
    return []
  }
  if (agents.architect?.disable || categories.architect?.disable) return []
  if (active.isTold) return [reminder(active.from)]
  await $.state.set(FALLBACK, { ...active, isTold: true }, { lasts: 'transcript' })
  return [directive(active.from, active.to)]
}
