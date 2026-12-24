import type { EngineInterface, ToolCallInput } from 'claude-code'
import { commentMessage, newComments } from './comments'
import type { Config } from './config'
import { noteEdit } from './diagnostics'
import { formatFile } from './format'
import { missingServer } from './servers'
import { errorText, readText, type ToolAnswer } from './shared'

type FileEdit = Extract<ToolCallInput, { tool: 'Write' | 'Edit' }>

/** The call that last reported a file's comments, by agent and path. */
const reported = new Map<string, string>()

async function areFromOneResponse($: EngineInterface, agentId: string | undefined, ids: string[]): Promise<boolean> {
  const messages = await $.session.messages({ as: 'api', last: 2, agentId })
  if (!Array.isArray(messages)) return false
  const response = messages.findLast(({ role }) => role === 'assistant')?.content ?? []
  return ids.every(
    (id) => typeof response !== 'string' && response.some((block) => block.type === 'tool_use' && block.id === id),
  )
}

/** A file is reported once per model response. */
async function checkComments($: EngineInterface, e: FileEdit, config: Config): Promise<string | undefined> {
  if (config.disabled_components.includes('comment-checker')) return undefined
  const path = e.file_path
  const comments = e.tool === 'Write' ? newComments(path, e.content) : newComments(path, e.new_string, e.old_string)
  if (comments.length === 0 || (await readText($, path))?.includes('comment-checker-disable-file')) return undefined
  const key = `${e.agentId ?? ''} ${path}`
  const earlier = reported.get(key)
  if (earlier !== undefined && (await areFromOneResponse($, e.agentId, [earlier, e.tool_use_id]))) return undefined
  reported.set(key, e.tool_use_id)
  return `comment-checker found issues in ${path}:\n${commentMessage(path, comments)}`
}

export async function editsAfterTool(
  $: EngineInterface,
  e: ToolCallInput,
  answer: ToolAnswer,
  config: Config,
): Promise<string[]> {
  if ((e.tool !== 'Write' && e.tool !== 'Edit') || answer.isError) return []
  if (e.agentId === undefined) noteEdit(e.file_path)
  const notes: string[] = []
  for (const step of [
    () => checkComments($, e, config),
    () => formatFile($, e.file_path, config.formatOnMutation),
    () => missingServer($, e.file_path),
  ]) {
    // One step that fails must not hide what the others found.
    const note = await step().catch((error: unknown) => $.ui.log(`edits: ${errorText(error)}`, { to: 'debug' }))
    if (note !== undefined) notes.push(note)
  }
  return notes
}
