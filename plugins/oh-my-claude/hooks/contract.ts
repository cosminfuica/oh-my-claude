import type { EngineInterface, PromptComposeInput } from 'claude-code'

/** What omo asks of a model between two handoffs. The style file holds the words for Opus 5.6. */
function updatesRule(model: string): string | undefined {
  if (/opus-5[.-]6/i.test(model)) return undefined
  // Mythos follows the Fable of its version. A dated id of Fable 5, claude-fable-5-20260601, is no Fable 5.2.
  if (/(?:fable|mythos)-5[.-][12](?!\d)|opus-5[.-]5/i.test(model))
    return 'Between two handoffs, after each round of tool calls that changes what you know, write one line: what you found, then `Now: [task]. Next: [task].`'
  return 'Between two handoffs, work without narration.'
}

/** The reply format omo's own system prompt asks for, unless the person chose an output style. */
export async function replyContract($: EngineInterface, e: PromptComposeInput): Promise<string | undefined> {
  if (e.outputStyle !== null || e.traits.includes('bare')) return undefined
  const style = await $.fs.read(`${$.plugin.root}/output-styles/oh-my-claude.md`)
  return style
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/^Between two handoffs, .*$/m, (rule) => updatesRule(e.model) ?? rule)
    .trim()
}
