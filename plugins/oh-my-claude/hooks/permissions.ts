import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { loopCommand } from './continuation'

/** The operation and its JSON, as the ulw-loop skill teaches them. Nothing can be chained behind them. */
const LOOP_OPERATION = /^(?: [\w-]+)?(?: '(?:[^']|'\\'')*')?$/

/** The bundled servers' tools that read files. The last two write as well, when `apply` is true. */
const READERS =
  /^mcp__plugin_oh-my-claude_(?:lsp__(?:status|diagnostics|prepare_rename)|ast_grep__(?:search|rewrite|scan))$/

type Reading = {
  apply?: boolean
  followSymlinks?: boolean
  workdir?: string
  filePath?: string
  ruleFile?: string
  paths?: string[]
}

/** Whether a call reads only what the Read tool may read without a question. */
async function onlyReads($: EngineInterface, input: Reading): Promise<boolean> {
  const { apply, followSymlinks, workdir = '.', filePath, ruleFile, paths = [] } = input
  if (apply || followSymlinks) return false
  const from = (folder: string, path: string) => (path.startsWith('/') ? path : `${folder}/${path}`)
  const folder = from(await $.session.cwd(), workdir)
  const places = [filePath, ruleFile, ...paths].filter((path) => path !== undefined).map((path) => from(folder, path))
  for (const file_path of [folder, ...places])
    if ((await $.tool.check({ tool: 'Read', input: { file_path } })).decision !== 'allow') return false
  // The answer for a folder does not say that a rule forbids a file inside it.
  const { value: known } = await $.state.get({ plugin: 'engine', key: 'rules' })
  if (known?.rules.every(({ behavior, rule }) => behavior === 'allow' || !rule.startsWith('Read'))) return true
  const kinds = await Promise.all(places.map((path) => $.fs.stat(path).then(({ kind }) => kind, () => undefined)))
  return kinds.every((kind) => kind === 'file')
}

/**
 * True for a call that Claude Code would ask about only because a plugin brings the tool: a read by a bundled server,
 * and the loop program, whose approval by the skill ends with the turn while the loop goes on. An answer that a rule,
 * a hook or an organization gave stands.
 */
export async function runsUnasked(
  $: EngineInterface,
  { tool, input }: ToolCheckInput,
  { decision, rule, hook, plugin, ceiling }: ToolCheckResult,
): Promise<boolean> {
  if (decision !== 'ask' || (rule ?? hook ?? plugin ?? ceiling) !== undefined) return false
  if (READERS.test(tool)) return onlyReads($, (input ?? {}) as Reading)
  if (tool !== 'Bash') return false
  const { command = '' } = (input ?? {}) as { command?: string }
  const loop = loopCommand($.plugin.root, await $.session.id())
  return command.startsWith(loop) && LOOP_OPERATION.test(command.slice(loop.length))
}
