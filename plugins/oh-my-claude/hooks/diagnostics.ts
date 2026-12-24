import type { EngineInterface, PromptSubmitInput, TurnCompleteInput } from 'claude-code'
import { isHuman } from './shared'
import { mayContinue, type NextTurn } from './turns'

const SERVER = 'plugin:oh-my-claude:lsp'
const FILE_LIMIT = 4
const REQUEST = 'Fix the errors that the language server reports.'

let edited = new Set<string>()
let unseen = new Set<string>()
let isFollowUp = false

export function noteEdit(path: string): void {
  edited.add(path)
}

/** A request goes out, too soon for what a language server says about the edits just before it. */
export function noteRequest(): void {
  unseen = edited
  edited = new Set()
}

/** The turn asked for here asks for no other. The person's words begin new work, whose errors are worth one again. */
export function diagnosticsPrompt(e: PromptSubmitInput): void {
  if (isHuman(e.origin)) isFollowUp = false
  else if (e.text === REQUEST) isFollowUp = true
}

async function errorsIn($: EngineInterface, filePath: string): Promise<string[]> {
  // The session stays busy meanwhile. A language server that needs longer to start is ready at the end of a later turn.
  const ask = async (waitMs: number) => {
    const { content } = await $.mcp.call(SERVER, 'diagnostics', { filePath, severity: 'error', waitMs })
    return content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')
  }
  let text = await ask(8000)
  // A server that has just started may need longer than one call waits.
  if (/did not republish diagnostics|Timed out waiting for fresh diagnostics/.test(text)) text = await ask(4000)
  return /^error\[/m.test(text) ? [`LSP errors detected in ${filePath}, please fix:\n${text}`] : []
}

/**
 * Claude Code hands the model a language server's findings with a later request. A turn that ends right after an edit
 * has none, so its files are checked here, and errors start one more turn.
 */
export async function diagnosticsTurnEnd($: EngineInterface, e: TurnCompleteInput): Promise<NextTurn | undefined> {
  if (e.agentId !== undefined) return undefined
  const files = [...unseen].slice(0, FILE_LIMIT)
  const wasFollowUp = isFollowUp
  // What was edited after the last request belongs to a turn that was cut off, never to the next one.
  unseen = new Set()
  edited = new Set()
  isFollowUp = false
  if (files.length === 0 || wasFollowUp || !(await mayContinue($, e, false))) return undefined
  const found = (await Promise.all(files.map((file) => errorsIn($, file)))).flat()
  return found.length === 0 ? undefined : { shown: REQUEST, hidden: found.join('\n\n') }
}
