import type {
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
  PromptSubmitInput,
  ToolCallInput,
} from 'claude-code'
import { ALIASES, CATEGORIES, LANES, MEMORY_AGENTS, READ_ONLY, type Rung, RUNGS } from './agents'
import { type AgentSettings, type Config, configHome } from './config'
import { writingPart } from './read-only'
import { claudeFolder, errorText, isHuman, readText, skillText, STATE_DIR, type ToolAnswer } from './shared'

const PLAN_FILE = /(^|[\\/])\.oh-my-claude[\\/]plans[\\/][^\\/]+\.md$/i
const PLAN_FILES = /[^\s"'`()[\]]*\.oh-my-claude[\\/]plans[\\/][^\s"'`()[\]/\\]+\.md/gi
const EXECUTE_SKILL = /[\\/]skills[\\/]ulw-execute[\\/]SKILL\.md$/i
const INJECTED = /<(ultrawork-mode|system-reminder)>[\s\S]*?<\/\1>|<skill\s+name="[^"]*"[\s\S]*?(?:<\/skill>|$)/gi
const PLAN_REQUESTS = [
  /\bulw[-_ ]?plan\b/i,
  /\b(?:make|write|create|draw|draft|build)\s+(?:me\s+)?(?:a|an|the)?\s*(?:work|implementation|action)?\s*plan\b/i,
  /\bplan\b[^.!?\n]{0,40}\bbefore\s+(?:you\s+)?(?:cod(?:e|ing)|implement|start|work)/i,
  /\bbefore\s+(?:you\s+)?(?:cod(?:e|ing)|implement|start)\b[^.!?\n]{0,40}\bplan\b/i,
  /\bplan\s+(?:it|this|that|the\s+work)\s+(?:out\s+)?first\b/i,
  /계획(?:서)?(?:부터|을|를|\s)*\s*(?:먼저\s*)?(?:세워|세우|짜|작성해|수립해)/,
  /(?:먼저|우선)\s*계획(?:서)?(?:을|를)?\s*(?:세워|세우|짜|작성해|수립해)/,
]

const ONE_SHOT = `<system-reminder>
The plan reviewer is a one-shot plan-review specialist. The only verbs available are Agent (create), TaskStop (cancel), and reading its output file; SendMessage is refused in every state - while running, while pending, and after completion - because each plan-reviewer session runs a single review to completion without external steering.

The harness already replaced the spawn prompt with the canonical plan-review contract: a single .oh-my-claude/plans/*.md path, analyzed for contradictions and blocking issues only. Any other prompt content the caller supplied was discarded before launch.

Appealing to, briefing, or explaining anything to the plan reviewer is strictly forbidden. The reviewer does not accept context, clarifications, or follow-up instructions; it works solely from the plan document.

To get another review round after editing the plan, spawn a NEW plan-reviewer task. Do not attempt to revive or message the completed session.
</system-reminder>`

const isForMemory = (name: string): boolean => MEMORY_AGENTS.some((agent) => agent === `oh-my-claude:${name}`)

/** Whether an agent exists only because the person's settings name it, under `categories` or `agents`. */
export const isOwn = (name: string): boolean => !Object.hasOwn(RUNGS, name) && !isForMemory(name)

/** The agents that Claude may start: the bundled ones, then the person's own. */
export const agentNames = (config: Config): string[] =>
  [...new Set([RUNGS, config.categories, config.agents].flatMap(Object.keys))].filter((name) => !isForMemory(name))

/** A reviewer takes the model and effort that the person gives its category, as in omo. The gate keeps its own effort. */
function laneOf(config: Config, name: string): AgentSettings {
  const lane = LANES[name]?.map((one) => config.categories[one]).find((one) => one?.model && !one.disable)
  if (!lane?.model || config.agents[name]?.model) return {}
  return { model: lane.model, ...(lane.effort && name !== 'gate-reviewer' && { effort: lane.effort }) }
}

export const settingsOf = (config: Config, name: string): AgentSettings => ({
  ...(CATEGORIES.has(name) || isOwn(name) ? config.categories[name] : laneOf(config, name)),
  ...config.agents[name],
})

/** A text for a regular expression that finds just this text. */
const quoted = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function excludedBy(model: string, patterns: readonly string[]): string | undefined {
  const bare = model.replace(/\[1m\]$/i, '')
  const id = ALIASES[bare] ?? bare
  const names = [model, id, `anthropic/${id}`, ...Object.keys(ALIASES).filter((alias) => ALIASES[alias] === id)]
  return patterns.find((pattern) => {
    const parts = pattern.trim().split('*')
    const wanted = new RegExp(`^${parts.map(quoted).join('.*')}$`, 'i')
    return pattern.trim() !== '' && names.some((name) => wanted.test(name))
  })
}

const OWN_AGENT_BASE = 'unspecified-low'

export function choicesOf(name: string, config: Config): Rung[] {
  const { model } = settingsOf(config, name)
  return [...(model ? [[model] as const] : []), ...(RUNGS[isOwn(name) ? OWN_AGENT_BASE : name] ?? [])]
}

/** The models the settings leave for an agent. `inherit` stands for `parent`, the model of whoever starts it. */
export const rungsOf = (name: string, config: Config, parent: string): Rung[] =>
  choicesOf(name, config).filter(
    ([one]) => excludedBy(one === 'inherit' ? parent : one, config.exclude_models) === undefined,
  )

export const isUsable = (name: string, config: Config, parent: string): boolean =>
  !settingsOf(config, name).disable && rungsOf(name, config, parent).length > 0

const MAX_PROMPT_BYTES = 256 * 1024

/**
 * What `prompt_append` adds: its text, or that of the file a `file://` address names. A project's settings come with
 * its repository, so only files of the project and of the person's settings folder are read, links followed.
 */
async function promptAppend($: EngineInterface, name: string, value: string | undefined): Promise<string | undefined> {
  if (!value?.startsWith('file://')) return value
  const [root, own, home = '~'] = await Promise.all([$.session.root(), configHome($), $.env.get('HOME')])
  let path = value.slice(7)
  try {
    path = decodeURIComponent(path)
  } catch {
    // A bare % is part of the name then.
  }
  path = path.replace(/^~(?=\/)/, () => home)
  const land = async (one: string) => $.fs.stat(one, { resolve: true }).catch(() => undefined)
  const [file, ...folders] = await Promise.all([path.startsWith('/') ? path : `${root}/${path}`, root, own].map(land))
  const isAllowed = folders.some((folder) => folder?.realPath && file?.realPath?.startsWith(`${folder.realPath}/`))
  if (file?.realPath && isAllowed && file.size <= MAX_PROMPT_BYTES) {
    const text = await readText($, file.realPath)
    // A file in another encoding than UTF-8 reads as text full of this sign.
    if (text !== undefined && !text.includes('\ufffd')) return text
  }
  $.ui.log(`prompt_append of "${name}" was not read: ${value}. It takes a UTF-8 file of 256 KB at most in the project or in ${own}.`)
  return undefined
}

/** Registers an agent as its file has it, but on this model and with what the settings change. */
export async function registerAgent(
  $: EngineInterface,
  name: string,
  [model, effort]: Rung,
  settings: AgentSettings = {},
): Promise<void> {
  const file = await $.fs.read(`${$.plugin.root}/agents/${isOwn(name) ? OWN_AGENT_BASE : name}.md`)
  const [, head = '', body = ''] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(file) ?? []
  const field = (key: string) => new RegExp(`^${key}: (.*)$`, 'm').exec(head)?.[1]
  const names = (key: string) => field(key)?.split(', ')
  const description = isOwn(name) ? `Tasks of the kind "${name}".` : JSON.parse(field('description') ?? '""')
  await $.agent.register({
    name,
    description: settings.description ?? (description as string),
    prompt: [settings.prompt ?? body.trim(), await promptAppend($, name, settings.prompt_append)]
      .filter(Boolean)
      .join('\n\n'),
    model,
    effort: settings.effort ?? effort ?? field('effort'),
    ...(field('tools') && { tools: names('tools') }),
    ...(field('disallowedTools') && { disallowedTools: names('disallowedTools') }),
    ...(field('omitClaudeMd') && { omitClaudeMd: true as const }),
  })
}

/** Registers the bundled agents again where the person's settings change them, and adds the person's own. */
export async function delegationStart($: EngineInterface, config: Config): Promise<void> {
  const current = await $.session.model()
  for (const name of agentNames(config)) {
    const settings = settingsOf(config, name)
    const [rung] = rungsOf(name, config, current)
    if (settings.disable || rung === undefined) continue
    if (Object.keys(settings).length === 0 && rung[0] === RUNGS[name]?.[0]?.[0]) continue
    await registerAgent($, name, rung, settings).catch((error) =>
      $.ui.log(`The agent "${name}" of your settings was not added: ${errorText(error)}`),
    )
  }
}

/** A model cannot open the plan gate itself. */
export async function delegationPrompt($: EngineInterface, e: PromptSubmitInput): Promise<string[]> {
  if (!isHuman(e.origin)) return []
  const command = e.command?.name
  if (command === 'oh-my-claude:ulw-execute')
    await $.state.set({ plugin: 'oh-my-claude', key: 'plan_executing' }, true, { lasts: 'transcript' })
  const said = (e.command?.args ?? e.text).replace(INJECTED, '')
  if (command === 'oh-my-claude:ulw-plan' || PLAN_REQUESTS.some((pattern) => pattern.test(said)))
    await $.state.set({ plugin: 'oh-my-claude', key: 'plan_requested' }, true, { lasts: 'transcript' })
  return []
}

export async function isReadOnlyAgent($: EngineInterface, id: string | undefined): Promise<boolean> {
  if (id === undefined) return false
  const type =
    (await $.agent.list()).find((agent) => agent.id === id)?.type ??
    (await $.state.get({ plugin: 'oh-my-claude', key: 'workflow_agents', id })).value
  return type !== undefined && READ_ONLY.has(type)
}

/** Keeps read-only agents read-only, and refuses messages to the plan reviewer. A returned text refuses the call. */
export async function delegationBeforeTool($: EngineInterface, e: ToolCallInput): Promise<string | undefined> {
  if (e.tool === 'SendMessage') {
    const to = String(e.to)
    const agent = (await $.agent.list()).find((one) => [one.id, one.name, one.teammateId].includes(to))
    return agent?.type === 'oh-my-claude:plan-reviewer' ? ONE_SHOT : undefined
  }
  if (e.tool !== 'Bash' || !(await isReadOnlyAgent($, e.agentId))) return undefined
  const part = writingPart(e.command)
  if (part === undefined) return undefined
  return (
    `The curated Bash tool accepts read-only operations only: file and text readers, \`rg\`, \`find\`, git and gh ` +
    `commands that read, and curl GET requests over HTTPS, with no redirection to a file. ` +
    `Refused: \`${part.slice(0, 200)}\`. ` +
    `Get what you need with a command that reads, or report what you could not check.`
  )
}

async function planTouched($: EngineInterface, e: ToolCallInput, answer: ToolAnswer): Promise<string | undefined> {
  if (e.tool === 'Bash' && e.command.includes('scaffold-plan.mjs')) {
    const made = /^\w+: (\.oh-my-claude\/plans\/\S+\.md)$/m.exec(answer.text ?? '')?.[1]
    return made && `${await $.session.cwd()}/${made}`
  }
  if ((e.tool !== 'Read' && e.tool !== 'Write' && e.tool !== 'Edit') || !PLAN_FILE.test(e.file_path)) return undefined
  return e.file_path.replaceAll('\\', '/')
}

async function notePlan($: EngineInterface, path: string): Promise<void> {
  const key = { plugin: 'oh-my-claude', key: 'plans_touched' } as const
  const { value: plans = [], version } = await $.state.get(key)
  const count = (plans.find((plan) => plan.path === path)?.count ?? 0) + 1
  const now = [...plans.filter((plan) => plan.path !== path), { path, count }]
  const { isSet } = await $.state.set(key, now, { ifVersion: version, lasts: 'transcript' })
  // Claude may read two plans at once. Then the other one was noted in between. `update()` does the same, but
  // `npm test` loads this file without the module `claude-code`.
  if (!isSet) await notePlan($, path)
}

export async function delegationAfterTool($: EngineInterface, e: ToolCallInput, answer: ToolAnswer): Promise<void> {
  if (e.agentId !== undefined || answer.isError) return
  if (
    (e.tool === 'Skill' && /^(oh-my-claude:)?ulw-execute$/.test(e.skill)) ||
    (e.tool === 'Read' && EXECUTE_SKILL.test(e.file_path))
  )
    await $.state.set({ plugin: 'oh-my-claude', key: 'plan_executing' }, true, { lasts: 'transcript' })
  const path = await planTouched($, e, answer)
  if (path === undefined) return
  await notePlan($, path)
}

/** Why the plan gate refuses an agent, or undefined when it is open. */
async function planGate($: EngineInterface, name: string): Promise<string | undefined> {
  const executing = await $.state.get({ plugin: 'oh-my-claude', key: 'plan_executing' })
  if (executing.value)
    return (
      `Agent "${name}" is plan-gated and cannot be spawned: the ulw-execute skill was already invoked in this ` +
      `session, so plan review is no longer available. Continue the work directly or choose another agent.`
    )
  const requested = await $.state.get({ plugin: 'oh-my-claude', key: 'plan_requested' })
  if (!requested.value)
    return (
      `Agent "${name}" is plan-gated: it is available only after the user explicitly requests the ulw-plan ` +
      `workflow in this session, and no such request was made. Do not attempt to unlock this gate yourself - ` +
      `retrying this spawn will keep failing. Continue without plan review (self-review instead), or ask the user ` +
      `to start the workflow themselves by running /oh-my-claude:ulw-plan or by asking for a plan in their own words.`
    )
  const plans = await $.state.get({ plugin: 'oh-my-claude', key: 'plans_touched' })
  if (!plans.value?.length)
    return (
      `Agent "${name}" is plan-gated: no plan artifact (${STATE_DIR}/plans/*.md) was touched in this session, ` +
      `so there is no plan to review yet. Complete the ulw-plan workflow so it produces a plan file, then retry.`
    )
  return undefined
}

async function planToReview($: EngineInterface, prompt: string): Promise<{ path: string } | { deny: string }> {
  const { value: touched = [] } = await $.state.get({ plugin: 'oh-my-claude', key: 'plans_touched' })
  const root = await $.session.root()
  // A name may hold what ends the pattern, such as a space, so the plans of this session are looked for whole.
  const whole = touched
    .flatMap(({ path }) => [path, path.replace(`${root}/`, '')])
    .map(quoted)
    .sort((a, b) => b.length - a.length)
  const plans = new RegExp([...whole, PLAN_FILES.source].join('|'), 'gi')
  const named = [...new Set((prompt.match(plans) ?? []).map((path) => path.replaceAll('\\', '/')))]
  if (named.length > 1)
    return {
      deny:
        `plan-reviewer reviews exactly one plan, but the prompt names ${named.length}: ${named.join(', ')}. ` +
        `Pass a single ${STATE_DIR}/plans/*.md path.`,
    }
  const [only] = named
  if (only === undefined) {
    // The plan used most, and of equals the latest.
    const [top] = touched.toReversed().sort((a, b) => b.count - a.count)
    if (top) return { path: top.path }
    return {
      deny:
        `plan-reviewer requires exactly one ${STATE_DIR}/plans/*.md path: include the plan path in the prompt, ` +
        `or touch the plan file in this session first.`,
    }
  }
  const isAbsolute = (path: string) => /^([\\/]|[a-z]:[\\/])/i.test(path)
  const absolute = (path: string) => (isAbsolute(path) ? path : `${root}/${path}`)
  const land = (path: string) => $.fs.stat(absolute(path), { resolve: true }).catch(() => undefined)
  const file = await land(only)
  for (const { path } of touched)
    if (absolute(path) === absolute(only) || (file?.realPath && (await land(path))?.realPath === file.realPath))
      return { path }
  const folder = (await land(`${STATE_DIR}/plans`))?.realPath
  if (folder && file?.kind === 'file' && file.realPath?.replace(/[\\/][^\\/]*$/, '') === folder)
    return { path: file.realPath }
  const shown = isAbsolute(only) ? only : `${only} (resolved against ${root})`
  return {
    deny:
      `plan-reviewer cannot review ${shown}: it is not an existing plan file directly inside this project's ` +
      `${STATE_DIR}/plans directory and no plan touched in this session resolves to it. ` +
      `Pass the path of an existing plan.`,
  }
}

const FABLE = /fable/i
const served = new Map<string, Promise<boolean>>()

/**
 * Whether this account may use a model. A launch on a model it lacks starts and then dies with an API error, so the
 * answer has to come first. Only a clear refusal counts; a busy or unreachable API does not.
 */
async function isServed($: EngineInterface, model: string): Promise<boolean> {
  const known = served.get(model)
  if (known) return known
  const asked = $.model.complete({ model, prompt: 'Reply with: ok', maxTokens: 1, effort: 'low' }).then(
    (answer) =>
      answer.isAnswered ||
      answer.reason !== 'api-error' ||
      !(['model_not_found', 'billing_error'].includes(answer.error) || answer.status === 403),
    () => true,
  )
  served.set(model, asked)
  if (!(await asked) && !FABLE.test(model))
    $.ui.log(
      `The model "${model}" of your settings is not available, so the next one is used. A name looks like haiku or ${ALIASES.haiku}.`,
    )
  return asked
}

/** Not every account has Fable, and a name that the person wrote may be no model, so both are asked for first. */
export const isUnsure = (model: string, chosen: string | undefined): boolean =>
  FABLE.test(model) || (model === chosen && model !== 'inherit' && !Object.hasOwn(ALIASES, model))

/** The first model of an agent that this account may use. The conversation starts it, unless `parent` is given. */
export async function modelFor(
  $: EngineInterface,
  name: string,
  config: Config,
  parent?: string,
): Promise<string | undefined> {
  const { model: chosen } = settingsOf(config, name)
  for (const [model] of rungsOf(name, config, parent ?? (await $.session.model())))
    if (!isUnsure(model, chosen) || (await isServed($, model))) return model
  return undefined
}

/** The model for a question that the plugin asks itself. `inherit` is a word for agents, the API does not know it. */
export async function answerModel($: EngineInterface, config: Config): Promise<string | undefined> {
  const model = await modelFor($, 'quick', config)
  return model === 'inherit' ? $.session.model() : model
}

/** It goes on in the next line only where that names one more skill. */
const SKILL_REQUEST =
  /First invoke the Skill tool with ((?:[^.\n]|\n(?=[ \t]*(?:(?:and|then|with) )*(?:`|oh-my-claude:)))+)\.?\s*/

/**
 * Puts the skills that a prompt names in front of it, as omo does. This is for agents without the Skill tool, which
 * would bring the list of all skills into each of them. The request goes when it opens the prompt and asks for nothing
 * but skills that were found. Otherwise it stays, because it is part of the task.
 */
async function pasteSkills($: EngineInterface, prompt: string, config: Config): Promise<string> {
  const [request = '', list = ''] = SKILL_REQUEST.exec(prompt) ?? []
  const blocks: string[] = []
  let rest = list
  // The plugin's own names also count without backticks.
  for (const [named, prefix, name = ''] of list.matchAll(/(?:`|\b(?=oh-my-claude:))(oh-my-claude:)?([\w:-]+)/g)) {
    const folders = prefix ? [] : [`${await $.session.root()}/.claude/skills`, `${await claudeFolder($)}/skills`]
    if (!config.disabled_skills.includes(name)) folders.push(`${$.plugin.root}/skills`)
    let text: string | undefined
    for (const folder of folders) text ??= await skillText($, `${folder}/${name}`).catch(() => undefined)
    if (text === undefined) continue
    blocks.push(`<skill name="${name}">\n${text}\n</skill>\n\n`)
    rest = rest.replace(named, '')
  }
  const asksMore = /[\p{L}\p{N}]/u.test(rest.replace(/\b(?:and|then|with)\b/g, ''))
  // A dot with no space behind it begins a path, as in `.github`.
  const isSentence = prompt.startsWith(request) && /\s$/.test(request)
  if (blocks.length === 0 || asksMore || !isSentence) return blocks.join('') + prompt
  return blocks.join('') + prompt.slice(request.length)
}

export async function delegationSpawn(
  $: EngineInterface,
  e: AgentSpawnInput,
  config: Config,
): Promise<AgentSpawnInput | { deny: string }> {
  const name = e.subagentType.replace(/^oh-my-claude:/, '')
  const isOurs = name !== e.subagentType && agentNames(config).includes(name)
  if (e.resume) return isOurs && name === 'plan-reviewer' ? { deny: ONE_SHOT } : e
  if (e.model !== undefined) {
    const pattern = excludedBy(e.model, config.exclude_models)
    if (pattern !== undefined)
      return {
        deny:
          `The task model pin "${e.model}" resolves to ${ALIASES[e.model] ?? e.model}, ` +
          `which exclude_models in settings.jsonc keeps out ("${pattern}").`,
      }
  }
  if (!isOurs) return e
  const kind = CATEGORIES.has(name) ? 'category' : 'agent'
  if (settingsOf(config, name).disable)
    return { deny: `${kind === 'category' ? 'Category' : 'Agent'} "${name}" is disabled by settings.jsonc` }
  let { prompt } = e
  if (name === 'plan-consultant' || name === 'plan-reviewer') {
    const closed = await planGate($, name)
    if (closed !== undefined) return { deny: closed }
  }
  if (name === 'plan-reviewer') {
    const plan = await planToReview($, prompt)
    if ('deny' in plan) return plan
    prompt = `Review the work plan at ${plan.path} for contradictions and blocking issues.`
  } else if (READ_ONLY.has(e.subagentType)) prompt = await pasteSkills($, prompt, config)
  if (e.model !== undefined) return { ...e, prompt }
  const model = await modelFor($, name, config, e.parentModel)
  if (model !== undefined) return { ...e, prompt, model }
  const attempted = rungsOf(name, config, e.parentModel).map(([model]) => model)
  return { deny: `No available model for ${kind} "${name}" (attempted ${attempted.join(', ') || 'none'}).` }
}

/** Remembers which agents of a workflow are read-only: `$.agent.list()` does not show a workflow's agents. */
export async function delegationSpawned(
  $: EngineInterface,
  e: AgentSpawnInput,
  spawned: AgentSpawnResult,
): Promise<void> {
  // shortcut: a stalled workflow agent that the engine starts again has an id no hook sees, so its Bash is unchecked.
  if (e.workflow === undefined || spawned.deny !== undefined || spawned.agentId === undefined) return
  if (READ_ONLY.has(e.subagentType))
    await $.state.set({ plugin: 'oh-my-claude', key: 'workflow_agents', id: spawned.agentId }, e.subagentType)
}
