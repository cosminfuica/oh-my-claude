import type {
  CommandRunInput,
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  PluginState,
  PromptSubmitInput,
  ToolCallInput,
} from 'claude-code'
import type { Config } from './config'
import { findRules, fitsRule, folderOf, projectOf, readRule, relativeTo, type Rule, sessionProject } from './rule-files'
import type { ToolAnswer } from './shared'

export const RULES_COMMANDS: readonly CommandSpec[] = [
  { name: 'rules', description: 'Inspect loaded rules.', argumentHint: '[status|list|show <rule>|paths]' },
]

/** Characters of one rule, and of all rules in one note. */
const MAX_RULE = 12_000
const MAX_NOTE = 40_000

type Sent = PluginState['oh-my-claude']['rules']

const SENT = { plugin: 'oh-my-claude', key: 'rules' } as const

/**
 * What each conversation got, by agent id. The main one's also lives in `$.state`, for a resume or a rewind,
 * but a tool call that runs beside another cannot see there what the other one has just sent.
 */
const sent = new Map<string, Sent>()

function formatRules(rules: readonly Rule[], intro: string, end: string): { text: string; shown: Rule[] } {
  let text = intro
  const shown: Rule[] = []
  for (const rule of rules) {
    const head = `${shown.length > 0 ? '\n\n' : ''}Instructions from: ${rule.path}\n`
    const room = Math.min(MAX_RULE, MAX_NOTE - text.length - head.length - end.length)
    const notice = `\n\n[Rule truncated. Read full rule: ${rule.name}]`
    if (rule.body.length > room && room <= notice.length) break
    const cut = rule.body.slice(0, room - notice.length).replace(/[\uD800-\uDBFF]$/, '')
    text += head + (rule.body.length > room ? cut + notice : rule.body)
    shown.push(rule)
  }
  return { text: text + end, shown }
}

/** A rule that quotes the block's own marker must not end the block. */
const formatStatic = (rules: readonly Rule[]) => {
  const safe = rules.map((rule) => ({ ...rule, body: rule.body.replace(/<(\/?project_rules)>/g, '&lt;$1&gt;') }))
  return formatRules(safe, '<project_rules>\n## Project Instructions\n', '\n</project_rules>')
}

/** The keys of the texts that Claude Code put into the context itself, imports included. */
async function nativeKeys($: EngineInterface): Promise<Set<string>> {
  const { context } = await $.session.usage({ breakdown: 'summary' })
  const files = await Promise.all((context.breakdown?.memoryFiles ?? []).map(({ path }) => readRule($, path)))
  return new Set(files.flatMap((file) => file?.key ?? []))
}

async function sentTo($: EngineInterface, agentId: string | undefined): Promise<Sent> {
  const kept = agentId === undefined ? (await $.state.get(SENT)).value : undefined
  return { ...kept, ...sent.get(agentId ?? 'main') }
}

async function sendRules(
  $: EngineInterface,
  rules: readonly Rule[],
  agentId: string | undefined,
  format: (rules: readonly Rule[]) => { text: string; shown: Rule[] },
): Promise<string[]> {
  const before = await sentTo($, agentId)
  if (rules.every(({ key }) => key in before)) return []
  const native = await nativeKeys($)
  // From here until a rule is noted nothing may wait: tool calls run side by side, and only one may send it.
  const have = { ...before, ...sent.get(agentId ?? 'main') }
  sent.set(agentId ?? 'main', have)
  for (const { key, name, source } of rules) if (native.has(key)) have[key] = { name, source }
  const missing = rules.filter(({ key }, i) => !(key in have) && rules.findIndex((other) => other.key === key) === i)
  if (missing.length === 0) return []
  const { text, shown } = format(missing)
  for (const { key, name, source } of shown) have[key] = { name, source }
  if (agentId === undefined) await $.state.set(SENT, have, { lasts: 'transcript' })
  return [text]
}

export async function rulesPrompt($: EngineInterface, e: PromptSubmitInput): Promise<string[]> {
  // After a rewind the state knows better than this module what the conversation still holds.
  if (e.turnId === undefined) sent.delete('main')
  const { start, root } = await sessionProject($)
  const rules = await findRules($, start, root)
  return sendRules($, rules.filter((rule) => rule.isAlways && !rule.problem), undefined, formatStatic)
}

/** Rules whose globs match the file the tool touched, and any that always apply and were not sent yet. */
export async function rulesAfterTool($: EngineInterface, e: ToolCallInput, answer: ToolAnswer): Promise<string[]> {
  if ((e.tool !== 'Read' && e.tool !== 'Edit' && e.tool !== 'Write') || answer.isError) return []
  const path = (await $.fs.stat(e.file_path, { resolve: true }).catch(() => undefined))?.realPath
  if (path === undefined) return []
  const session = await sessionProject($)
  const root = await projectOf($, path, session.root)
  const rules = await findRules($, folderOf(path), root)
  const matching = rules.filter((rule) => !rule.problem && (rule.isAlways || fitsRule(rule, path, root)))
  const intro = `Additional project instructions matched for ${relativeTo(session.start, path)}:\n\n`
  return sendRules($, matching, e.agentId, (missing) => formatRules(missing, intro, ''))
}

/** The summary holds no rule texts, so each may be sent again. */
export async function rulesCompacted($: EngineInterface, agentId: string | undefined): Promise<void> {
  sent.delete(agentId ?? 'main')
  if (agentId === undefined) await $.state.set(SENT, {}, { lasts: 'transcript' })
}

function stateOf(rule: Rule, have: Sent, native: Set<string>): string {
  if (rule.problem) return `not loaded, ${rule.problem}`
  if (native.has(rule.key)) return 'not loaded, Claude Code loads the same text itself'
  if (rule.key in have) return 'loaded'
  if (rule.isAlways) return 'not loaded yet, it comes with your next prompt'
  if (rule.globs.length > 0) return 'not loaded yet, no matching file was read, edited or written'
  return 'not loaded, it has neither alwaysApply: true nor globs, paths or applyTo'
}

function originOf(rule: Rule): string {
  if (rule.problem) return rule.source
  if (rule.isAlways) return `${rule.source}, ${rule.path.endsWith(`/${rule.source}`) ? 'single-file' : 'alwaysApply'}`
  return `${rule.source}, ${rule.globs.length > 0 ? `glob:${rule.globs.join(',')}` : 'no-match'}`
}

export async function rulesCommand(
  $: EngineInterface,
  e: CommandRunInput,
  config: Config,
): Promise<CommandRunResult> {
  const answer = (text: string): CommandRunResult => ({ text, isTextDisplayOnly: true })
  if (config.disabled_components.includes('rules')) return answer('rules: switched off by disabled_components')
  const [command = 'status', id] = e.args.trim().split(/\s+/).filter(Boolean)
  const { start, root } = await sessionProject($)
  const rules = await findRules($, start, root)
  if (command === 'show') {
    if (id === undefined) return answer('Rule ID is required')
    const same = rules.filter(({ name }) => name.endsWith(id))
    const rule = same.find(({ name }) => name === id) ?? (same.length === 1 ? same[0] : undefined)
    return answer(rule === undefined ? `Rule not found: ${id}` : (rule.problem ?? rule.body))
  }
  if (command === 'paths') return answer(rules.map(({ path }) => path).join('\n'))
  if (command !== 'status' && command !== 'list') return answer(`Unknown /rules subcommand: ${command}`)
  const have = await sentTo($, undefined)
  const native = await nativeKeys($)
  const loaded = Object.entries(have).filter(([key]) => !native.has(key))
  const deeper = loaded.filter(([key]) => rules.every((rule) => rule.key !== key))
  const lines = [
    ...rules.map((rule) => `${rule.name} [${originOf(rule)}]: ${stateOf(rule, have, native)}`),
    ...deeper.map(([, { name, source }]) => `${name} [${source}]: loaded`),
  ]
  if (command === 'list') return answer(lines.join('\n'))
  const sources = new Set(loaded.map(([, { source }]) => source))
  const problems = rules.filter(({ problem }) => problem).length
  const summary = `rules: ${loaded.length} rules from ${sources.size} sources`
  return answer([summary + (problems > 0 ? `, ${problems} diagnostics` : ''), ...lines].join('\n'))
}
