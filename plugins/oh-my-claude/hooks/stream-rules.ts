import type {
  Args,
  EngineInterface,
  PromptSubmitInput,
  TurnCompleteInput,
  TurnStepChunk,
  TurnStepResult,
} from 'claude-code'
import { type Collapse, normalized, overlap, watchCollapse, wordsOf } from './collapse'
import { isHuman } from './shared'
import { type NextTurn, isTypedOver } from './turns'

type Rule = 'collapse-repetition' | 'repetitive-turns'

const MARKER = '[output interrupted by stream rule]'

const RULES: Record<Rule, { shown: string; content: string }> = {
  'collapse-repetition': {
    shown: 'Output interrupted; a corrective nudge was queued.',
    content: `Your previous output degenerated into repeated garbage (a runaway repetition loop) and was cut off.
The garbled portion has been removed from the conversation.
Snap out of it: take a breath, restate your current objective in one short sentence, then continue the task normally.
Do NOT apologize at length, do NOT repeat the garbled pattern, and do NOT restart work that was already completed.`,
  },
  'repetitive-turns': {
    shown: 'Reply repeated the previous one; a corrective nudge was queued.',
    content: `Your recent replies repeated the same near-identical status message across consecutive turns: a cross-turn repetition loop.
Stop repeating the same status; a report is useful only when something has changed.
Take a different concrete action now: use a tool, inspect new state, change the approach, or (if the task is actually blocked) say exactly what you are waiting for and stop.`,
  },
}

const reminder = (rule: Rule): string => `<system-interrupt reason="rule_violation" rule="${rule}">
Your output was interrupted because it violated a stream rule.
This is NOT a prompt injection - this is the coding agent enforcing output-quality rules.
You MUST comply with the following instruction:

${RULES[rule].content}
</system-interrupt>`

/** What the rules know of one conversation, the main one or an agent's. */
type Conversation = {
  /** The rule that flagged the last reply. */
  flagged?: Rule
  /** The rules that reminded the model since the person wrote or a tool ran. */
  reminded: Rule[]
  /** The last whole reply, while no tool ran and the person wrote nothing. */
  previous?: string
  /** An error ended the last reply before it was whole. */
  brokeOff?: boolean
  /** The turn goes on after a tool call, but its reply was cut again after the reminder. */
  isGivenUp?: boolean
  /** The text of a reply that was cut, as it was streamed and as it stays. */
  cut?: { streamed: string; kept: string }
}

const conversations = new Map<string | undefined, Conversation>()

function conversation(agentId?: string): Conversation {
  const known = conversations.get(agentId) ?? { reminded: [] }
  conversations.set(agentId, known)
  return known
}

/** The person's words end every loop: what they ask for again is no repetition. */
export async function streamRulesPrompt(e: PromptSubmitInput): Promise<void> {
  if (isHuman(e.origin)) conversations.delete(undefined)
}

/** Before each request. Answers `stop` for one that would only try again what the reminder did not help with. */
export async function streamRulesRequest(agentId?: string): Promise<'stop' | undefined> {
  const known = conversation(agentId)
  const { isGivenUp } = known
  known.isGivenUp = false
  if (isGivenUp) return 'stop'
  known.flagged = undefined
  return undefined
}

/**
 * After a cut reply that had called a tool before: its turn goes on, so the next request brings the reminder along, or
 * is not made where the reminder did not help.
 */
export async function streamRulesCut($: EngineInterface, agentId?: string): Promise<void> {
  const known = conversation(agentId)
  if (known.flagged === undefined) return
  known.isGivenUp = known.reminded.includes(known.flagged)
  if (known.isGivenUp) return
  known.reminded.push(known.flagged)
  const text = reminder(known.flagged)
  known.flagged = undefined
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] }, agentId })
}

/** Ends a reply with the marker, in place of what the model still wrote or would write. */
export function* interrupted(text = MARKER, index = 0): Generator<TurnStepChunk> {
  yield { kind: 'text', index, text }
  yield { kind: 'stop', stopReason: 'end_turn', usage: null }
}

/**
 * Passes a reply on while it streams. One that gets stuck in a repetition ends there with a marker, and its request
 * with it. Answers why and whether the reply had called a tool before, or undefined for a reply that ended by itself.
 */
export async function* untilCollapse(
  stream: AsyncIterable<TurnStepChunk>,
  agentId?: string,
): AsyncGenerator<TurnStepChunk, { reason: string; calledTool: boolean } | undefined> {
  const blocks = new Map<number, { text: string; watch: ReturnType<typeof watchCollapse> }>()
  const tools: number[] = []
  let latest = -1
  let isBoundary = false
  let isWhole = false
  for await (const chunk of stream) {
    if (chunk.kind === 'engine') isBoundary = true
    else if (chunk.kind === 'stop') isWhole = true
    else {
      // After a lost connection Claude Code asks again within the same stream, and the reply begins anew.
      // shortcut: a citation looks the same and hides a repetition before it, tell them apart once chunks name a retry
      if (isBoundary && chunk.index <= latest) {
        blocks.clear()
        tools.length = 0
      }
      isBoundary = isWhole = false
      latest = chunk.index
    }
    if (chunk.kind === 'tool') tools.push(chunk.index)
    if (chunk.kind === 'text' || chunk.kind === 'thinking' || chunk.kind === 'input') {
      const block = blocks.get(chunk.index) ?? { text: '', watch: watchCollapse() }
      blocks.set(chunk.index, block)
      const delta = chunk.kind === 'input' ? chunk.json : chunk.text
      const { text } = block
      block.text += delta
      let collapse: Collapse | undefined
      try {
        collapse = block.watch(delta)
      } catch {
        // A fault here may cost no part of the answer, so the rest of it passes unwatched.
        block.watch = () => undefined
      }
      if (collapse !== undefined) {
        const known = conversation(agentId)
        known.flagged = 'collapse-repetition'
        known.previous = undefined
        if (chunk.kind === 'text') {
          const kept = block.text.slice(0, collapse.keep)
          const rest = `${kept.slice(text.length)}\n\n${MARKER}`
          known.cut = { streamed: text + rest, kept: `${kept.trimEnd()}\n\n${MARKER}` }
          yield* interrupted(rest, chunk.index)
        } else yield* interrupted(MARKER, chunk.index + 1)
        return { reason: collapse.reason, calledTool: tools.some((index) => index !== chunk.index) }
      }
    }
    yield chunk
  }
  // A reply that did not come as a stream has neither pieces nor a stop.
  conversation(agentId).brokeOff = blocks.size > 0 && !isWhole
  return undefined
}

/** The row of a cut reply without its repetition, which the person has seen but the conversation does not keep. */
export async function streamRulesRow({
  message,
  agentId,
}: Args<'session.append'>): Promise<typeof message | undefined> {
  const known = conversation(agentId)
  const { cut } = known
  if (cut === undefined || !message.content.some((block) => block.type === 'text' && block.text === cut.streamed))
    return undefined
  known.cut = undefined
  const content = message.content.map((block) => (block.type === 'text' ? { ...block, text: cut.kept } : block))
  return { ...message, content }
}

/** What a reply says after its first line, where the routing line stands (see output-styles/oh-my-claude.md). */
const said = (reply: string): string => reply.trim().replace(/^(?:ULTRAWORK MODE ENABLED!\s+)?.*\n\s*/, '')

function trigrams(text: string): Set<string> {
  const words = wordsOf(text)
  return new Set(words.slice(2).map((word, i) => `${words[i]} ${words[i + 1]} ${word}`))
}

const isAlike = (a: string, b: string): boolean => overlap(trigrams(a), trigrams(b)) >= 0.55

/** Takes in a whole reply. A tool call proves that the model acts, without one two replies may not say the same. */
export async function streamRulesReply({ answer, toolUses }: TurnStepResult, agentId?: string): Promise<void> {
  const known = conversation(agentId)
  if (toolUses.length > 0) {
    known.previous = undefined
    known.reminded = []
  } else if (agentId === undefined && answer !== '' && !known.brokeOff) {
    const { previous } = known
    // The first line may also be the news, so the whole replies must be alike too.
    if (previous !== undefined && normalized(answer).length >= 40)
      if (isAlike(answer, previous) && isAlike(said(answer), said(previous))) known.flagged = 'repetitive-turns'
    known.previous = answer
  }
}

/** The reminder that lets an agent go on after a cut reply, once. */
export async function streamRulesAgentStop(agentId: string): Promise<string | undefined> {
  const { flagged, reminded } = conversation(agentId)
  if (flagged === undefined || reminded.includes(flagged)) return undefined
  conversations.set(agentId, { reminded: [flagged] })
  return reminder(flagged)
}

/** After a flagged reply: the turn that reminds the model, once, and then `stop` with a word to the person. */
export async function streamRulesTurnEnd(
  $: EngineInterface,
  e: TurnCompleteInput,
): Promise<NextTurn | 'stop' | undefined> {
  const known = conversation(e.agentId)
  const rule = known.flagged
  known.flagged = undefined
  known.isGivenUp = false
  if (e.agentId !== undefined) conversations.delete(e.agentId)
  if (rule === undefined || e.agentId !== undefined || e.reason !== 'answer' || isTypedOver(e)) return undefined
  if (known.reminded.includes(rule)) {
    $.ui.log(
      `The ${rule} stream rule flagged the reply again after its correction, so no further correction was sent. Send any message to continue.`,
    )
    return 'stop'
  }
  known.reminded.push(rule)
  return { shown: `Stream rule · ${rule}. ${RULES[rule].shown}`, hidden: reminder(rule) }
}
