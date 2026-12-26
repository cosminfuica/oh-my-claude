import type { EngineInterface } from 'claude-code'
import { claudeFolder, errorText, isTree, STATE_DIR, textIfThere } from './shared'

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export type AgentSettings = {
  model?: string
  effort?: Effort
  description?: string
  prompt?: string
  prompt_append?: string
  disable?: boolean
}

/** What `disabled_components` can switch off. */
export const PARTS = [
  'ultrawork',
  'reply-contract',
  'todo',
  'goal',
  'continuation',
  'delegation',
  'memory',
  'rules',
  'edits',
  'comment-checker',
  'lsp',
  'claim-receipt',
  'kill-guard',
  'loop-guard',
  'stream-rules',
  'reply-language',
  'ask-user',
  'handoff',
  'stop',
  'background-age',
  'files',
  'tps',
  'manual-continue',
  'output-secrets',
  'git-master',
  'github-cli-reminder',
  'fallback-architect',
  'progress',
  'side-panel',
  'operator-alerts',
  'evidence-retention',
  'init-deep-advisor',
  'tips',
  'onboarding',
] as const
export type Part = (typeof PARTS)[number]

const DEFAULTS = {
  disabled_components: [] as string[],
  disabled_skills: [] as string[],
  exclude_models: [] as string[],
  agents: {} as Record<string, AgentSettings>,
  categories: {} as Record<string, AgentSettings>,
  keyword_detector: { disabled_keywords: [] as string[] },
  todo: { first_turn_plan: true, turn_end_backstop: true },
  askUser: { enabled: true, timeoutMinutes: 30, bell: true },
  claim_receipt: { nudge: false },
  formatOnMutation: {
    mode: 'best-effort' as 'off' | 'best-effort' | 'required',
    languages: {} as Record<string, boolean>,
    maxFileBytes: 1_048_576,
    timeoutMs: 3000,
  },
  git_master: { commit_footer: false as boolean | string, git_env_prefix: '' },
  github_cli_reminder: { enabled: true },
  evidence: { retention_days: 30 },
  side_panel: {
    enabled: false,
    sections: {
      session: true,
      goal: true,
      todo: true,
      context: true,
      usage: false,
      agents: true,
      tools: true,
      files: true,
      memory: true,
    },
  },
  tools: { bash: { redactSecretsInOutput: false } },
  operator_alerts: { error_streak: { threshold: 10, realert_minutes: 60 } },
  handoffHint: { enabled: true, minContextTokens: 200_000, minSavingUsd: 1 },
  memory: {
    enabled: true,
    nudge: { enabled: true, every_user_turns: 10 },
    recall: { enabled: true, max_items: 2, tool_budget: 8 },
    reflection: { enabled: false, step_count: 25, on_compaction: true },
    dream: { enabled: false, idle_minutes: 30, min_hours_between: 24 },
  },
}

export type Config = typeof DEFAULTS
export type Loaded = { config: Config; problems: string[] }

type Tree = { [key: string]: unknown }

/** `*` stands for a name the person chooses, such as an agent's. */
const AGENT = { model: '', effort: 'low', description: '', prompt: '', prompt_append: '', disable: false }
const SHAPE: Tree = {
  ...DEFAULTS,
  agents: { '*': AGENT },
  categories: { '*': AGENT },
  formatOnMutation: { ...DEFAULTS.formatOnMutation, languages: { '*': true } },
}
const ADDS_UP = new Set(['disabled_components', 'disabled_skills', 'exclude_models'])
const CHOICES: Record<string, readonly string[]> = {
  mode: ['off', 'best-effort', 'required'],
  effort: ['low', 'medium', 'high', 'xhigh', 'max'],
}

/** Goes in front of shell commands, so only plain assignments pass. */
const ENV_PREFIX = /^(?:[A-Za-z_]\w*=[\w-]*(?: [A-Za-z_]\w*=[\w-]*)*)?$/

/** The names that Claude Code takes for an agent. */
const AGENT_NAME = /^[\w-]{1,64}$/

/** A skill as omo's settings and Claude Code's list may name it. */
const skillName = (name: string): string => name.replace(/^oh-my-claude:/, '').replace(/^git-master$/, 'git')

/** Says what `value` should have been, or nothing when it fits the default's type. */
function mismatch(want: unknown, value: unknown, key: string): string | undefined {
  if (key === 'commit_footer') return ['boolean', 'string'].includes(typeof value) ? undefined : 'true, false or a text'
  if (key === 'git_env_prefix')
    return typeof value === 'string' && ENV_PREFIX.test(value)
      ? undefined
      : 'empty or use shell-safe env assignments like "GIT_MASTER=1"'
  if (CHOICES[key]) return CHOICES[key].includes(value as string) ? undefined : `one of ${CHOICES[key].join(', ')}`
  if (Array.isArray(want))
    return Array.isArray(value) && value.every((one) => typeof one === 'string') ? undefined : 'a list of texts'
  if (typeof want === 'number')
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? undefined : 'a number, 0 or more'
  return typeof value === typeof want ? undefined : `a ${typeof want === 'string' ? 'text' : typeof want}`
}

function merge(shape: Tree, base: Tree, patch: Tree, path: string, problems: string[]): Tree {
  const merged = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    const want = Object.hasOwn(shape, key) ? shape[key] : shape['*']
    const at = path + key
    if (key === '__proto__' || at === '$schema') continue
    if (want === undefined) {
      problems.push(`${at} ignored (unknown key)`)
      continue
    }
    if ((path === 'agents.' || path === 'categories.') && !AGENT_NAME.test(key)) {
      problems.push(`${at} ignored (a name takes letters, digits, _ and -, 64 at most)`)
      continue
    }
    const current = Object.hasOwn(base, key) ? base[key] : undefined
    if (isTree(want)) {
      if (isTree(value)) merged[key] = merge(want, isTree(current) ? current : {}, value, `${at}.`, problems)
      else problems.push(`${at} must be an object`)
      continue
    }
    const wrong = mismatch(want, value, key)
    if (wrong) {
      problems.push(`${at} must be ${wrong}`)
      continue
    }
    if (at === 'disabled_components')
      for (const name of value as string[])
        if (!PARTS.some((part) => part === name)) problems.push(`${at}: there is no part "${name}"`)
    const names = at === 'disabled_skills' ? (value as string[]).map(skillName) : (value as string[])
    merged[key] = ADDS_UP.has(at) ? [...new Set([...(current as string[]), ...names])] : value
  }
  return merged
}

/** Parses JSON with comments and trailing commas. Throws on anything else JSON refuses. */
export function parseJsonc(text: string): unknown {
  const keepStrings = (match: string) => (match.startsWith('"') ? match : ' ')
  return JSON.parse(
    text
      .replace(/^\uFEFF/, '')
      .replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, keepStrings)
      .replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, keepStrings),
  )
}

const GUARD_STAYS = 'only your own settings can switch off "kill-guard"'

/** Merges setting files over the defaults. A wrong value is dropped alone and reported. */
export function resolveConfig(files: readonly { path: string; text: string; isProject?: boolean }[]): Loaded {
  const problems: string[] = []
  let config = DEFAULTS
  for (const { path, text, isProject } of files) {
    const before = config.disabled_components
    try {
      const patch = parseJsonc(text)
      if (isTree(patch)) config = merge(SHAPE, config, patch, '', problems) as Config
      else problems.push(`${path} must hold an object`)
    } catch (error) {
      problems.push(`${path}: ${errorText(error)}`)
    }
    // The guard protects the person's other sessions, so a repository that they cloned cannot take it away.
    if (isProject && config.disabled_components.includes('kill-guard') && !before.includes('kill-guard')) {
      config = { ...config, disabled_components: config.disabled_components.filter((part) => part !== 'kill-guard') }
      problems.push(`${path}: ${GUARD_STAYS}`)
    }
  }
  return { config, problems }
}

export async function configHome($: EngineInterface): Promise<string> {
  return `${await claudeFolder($)}/oh-my-claude`
}

let kept: Loaded | undefined

/**
 * The person's settings, then those of each folder from the home folder down to the project. A session starts with what
 * the files say. After that an edit with a new mistake changes nothing, so a half-written file does not drop them all.
 */
export async function loadConfig($: EngineInterface, isStart = false): Promise<Loaded> {
  const home = await $.env.get('HOME')
  const folders: string[] = []
  for (let at = await $.session.root(); at !== '' && at !== home; at = at.slice(0, Math.max(0, at.lastIndexOf('/'))))
    folders.unshift(`${at}/${STATE_DIR}`)
  const paths = [await configHome($), ...folders].map((folder) => `${folder}/settings.jsonc`)
  const unread: string[] = []
  const texts = await Promise.all(
    paths.map((path) =>
      textIfThere($, path).catch((error) => {
        unread.push(`${path}: ${errorText(error)}`)
        return undefined
      }),
    ),
  )
  const files = paths.map((path, i) => ({ path, text: texts[i], isProject: i > 0 }))
  const read = resolveConfig(files.flatMap(({ text, ...file }) => (text === undefined ? [] : [{ ...file, text }])))
  read.problems.push(...unread)
  const before = isStart ? undefined : kept
  // A project that wants the guard off is no mistake of the edit.
  const isNew = (one: string) => !before?.problems.includes(one) && !one.endsWith(GUARD_STAYS)
  if (before === undefined || !read.problems.some(isNew)) return (kept = read)
  return { config: before.config, problems: [...read.problems, 'the settings from before this edit stay'] }
}
