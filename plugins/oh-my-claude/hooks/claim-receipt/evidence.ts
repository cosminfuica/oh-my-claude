import type { SessionMessage } from 'claude-code'
import { invokedKinds } from './invocations'
import { isRelevantPath, judgeOutput, judgeStructured } from './signatures'

export type CheckKind = 'test' | 'typecheck' | 'lint' | 'build' | 'run' | 'lsp' | 'lookup'
export type CheckOutcome = 'passed' | 'failed' | 'unknown'

/** A check that ran. `at` is the place in the transcript of the row that holds its result. */
export type CheckEvidence = { at: number; entryId: string; kind: CheckKind; outcome: CheckOutcome }
export type EditEvidence = { at: number; entryId: string; paths: string[]; relevant: boolean }
export type Timeline = { checks: CheckEvidence[]; edits: EditEvidence[] }

const LOOKUP_TOOL = /^(?:Read|Grep|Glob|LSP|mcp__plugin_oh-my-claude_ast_grep__search)$/
const NOTIFICATION =
  /<task-id>([\w-]+)<\/task-id>[\s\S]*?<status>(\w+)<\/status>\s*<summary>[^<]*?(?:exit code (-?\d+)\)?)?<\/summary>/g

/** The checks and edits of the main conversation, in order. Agents have transcripts of their own. */
export function buildTimeline(messages: readonly SessionMessage[]): Timeline {
  const checks: CheckEvidence[] = []
  const edits: EditEvidence[] = []
  const calls = new Map(messages.flatMap(({ toolUses }) => toolUses.map((use) => [use.tool_use_id, use] as const)))
  const background = new Map<string, CheckKind[]>()
  messages.forEach(({ uuid: entryId = '', text, toolResults = [] }, at) => {
    const check = (kinds: readonly CheckKind[], outcome: CheckOutcome) => {
      for (const kind of kinds) checks.push({ at, entryId, kind, outcome })
    }
    for (const result of toolResults) {
      const call = calls.get(result.tool_use_id)
      if (call === undefined) continue
      const { tool, input } = call
      const isFound = !result.isError && result.text.trim() !== ''
      const path = input.file_path ?? input.notebook_path
      if (['Edit', 'Write', 'NotebookEdit'].includes(tool) && typeof path === 'string' && !result.isError)
        edits.push({ at, entryId, paths: [path], relevant: isRelevantPath(path) })
      if (tool.endsWith('_lsp__diagnostics') && !result.isError && judgeOutput(result.text) !== 'unknown')
        check(['lsp'], judgeOutput(result.text))
      if (LOOKUP_TOOL.test(tool) && isFound) check(['lookup'], 'passed')
      if ((tool !== 'Bash' && tool !== 'Monitor') || typeof input.command !== 'string') continue
      const invoked = invokedKinds(input.command)
      const kinds = invoked.filter((kind) => kind !== 'lookup')
      const task = /\brunning in background with ID: ([\w-]+)/.exec(result.text)?.[1]
      if (task !== undefined) background.set(task, kinds)
      // The end of a background check can arrive where no transcript row shows it, so the start alone settles nothing.
      if (task !== undefined || tool === 'Monitor') check(kinds, 'unknown')
      else if (kinds.length > 0) check(kinds, judgeStructured(result.isError, result.text))
      else if (invoked.length > 0 && isFound) check(['lookup'], 'passed')
    }
    for (const [, task = '', status, code] of text.matchAll(NOTIFICATION))
      if (status !== 'killed' && code) check(background.get(task) ?? [], code === '0' ? 'passed' : 'failed')
  })
  return { checks, edits }
}
