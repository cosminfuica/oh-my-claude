import type { EngineInterface, PromptSubmitInput } from 'claude-code'
import { isHuman } from './shared'

const DIRECTIVE = `<system-notice>
Continue.

Resume the most recent intent and complete the unfinished work.
If you were interrupted mid-step, resume exactly where you stopped.
Never pause to summarize progress, re-confirm the plan, or ask whether to proceed; continue.
</system-notice>`

/** A prompt of a single dot asks to go on. With an image it is the image that the person sends. */
export const isResume = (e: PromptSubmitInput): boolean =>
  isHuman(e.origin) && e.text.trim() === '.' && !e.attachments?.length

/** What the model reads beside the dot. In an empty session there is nothing to go on with. */
export async function resumePrompt($: EngineInterface, e: PromptSubmitInput): Promise<string[]> {
  if (!isResume(e)) return []
  const messages = await $.session.messages({ last: 1 })
  return 'deny' in messages || messages.length > 0 ? [DIRECTIVE] : []
}
