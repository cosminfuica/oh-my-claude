import type { CommandSpec, EngineInterface } from 'claude-code'
import { CATEGORIES } from './agents'
import type { Config, Loaded } from './config'
import { agentNames, choicesOf, excludedBy, isOwn, isUnsure, settingsOf } from './delegation'
import { errorText } from './shared'

export const DOCTOR_COMMANDS: readonly CommandSpec[] = [
  { name: 'omc-doctor', description: 'Check what this plugin needs and show which model each of its agents gets.' },
]

const NODE = [22, 18] as const

async function version($: EngineInterface, program: 'node' | 'git' | 'gh'): Promise<string | undefined> {
  const run = await $.process.run([program, '--version']).catch(() => undefined)
  return run?.exitCode === 0 ? run.stdout.split('\n', 1)[0] : undefined
}

function searchFault(answer: string): string {
  const [, message = answer.split('\n', 1)[0]] = /"message":"([^"]*)"/.exec(answer) ?? []
  const [, hint] = /"hints":\["([^"]*)"/.exec(answer) ?? []
  return hint === undefined ? `${message}` : `${message} Install it with \`${hint}\`.`
}

async function programLines($: EngineInterface): Promise<string[]> {
  const [node, git, gh] = await Promise.all([version($, 'node'), version($, 'git'), version($, 'gh')])
  const [major = 0, minor = 0] = (node?.match(/\d+/g) ?? []).map(Number)
  const isNewEnough = major > NODE[0] || (major === NODE[0] && minor >= NODE[1])
  const search = await $.mcp
    .call('plugin:oh-my-claude:ast_grep', 'search', {
      pattern: 'export const $A = $B',
      language: 'typescript',
      paths: [`${$.plugin.root}/hooks/shared.ts`],
    })
    .then(({ content }) => content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n'), errorText)
  return [
    isNewEnough
      ? `PASS node ${node}`
      : `FAIL node: ${node ?? 'not found'}; the bundled programs and servers need Node.js ${NODE.join('.')} or newer`,
    git === undefined ? 'FAIL git: not found; the history of the memory needs it' : `PASS ${git}`,
    /STATE_DIR/.test(search)
      ? 'PASS ast-grep'
      : `WARN ast-grep: structural search does not work: ${searchFault(search)}`,
    gh === undefined ? 'WARN gh: not found; the github skill can take its login from it' : `PASS ${gh}`,
  ]
}

function modelLines(name: string, config: Config, current: string): string[] {
  const { model: chosen, effort: own, disable } = settingsOf(config, name)
  if (disable) return [`  ${name}: disabled by settings.jsonc`]
  let first: string | undefined
  let isOpen = true
  let fallbacks = 0
  const lines = choicesOf(name, config).map(([model, effort], i) => {
    const pattern = excludedBy(model === 'inherit' ? current : model, config.exclude_models)
    const state =
      pattern !== undefined
        ? `excluded by exclude_models \`${pattern}\``
        : !isOpen
          ? 'not reached'
          : first === undefined
            ? 'runs first'
            : `fallback ${++fallbacks}`
    if (pattern === undefined && isOpen) {
      first ??= model
      isOpen = isUnsure(model, chosen)
    }
    const level = own ?? effort
    return `    ${i + 1}. ${model}${level === undefined ? '' : ` (${level})`}, ${i === 0 && chosen ? 'settings.jsonc' : 'built-in'}: ${state}`
  })
  return [`  ${name}: ${first ?? 'no model left, so Claude is not offered this agent'}`, ...lines]
}

export async function omcDoctor($: EngineInterface, { config, problems }: Loaded): Promise<{ text: string }> {
  const names = agentNames(config)
  const current = await $.session.model()
  const isCategory = (name: string) => CATEGORIES.has(name) || (isOwn(name) && Object.hasOwn(config.categories, name))
  return {
    text: [
      ...(problems.length === 0 ? ['PASS settings'] : problems.map((problem) => `WARN settings: ${problem}`)),
      ...(await programLines($)),
      '',
      'The model each agent starts on. Whether your account has Fable, or a model that you named in full, is asked at the start of an agent.',
      `exclude_models: ${config.exclude_models.join(', ') || 'none'}`,
      '',
      'categories',
      ...names.filter(isCategory).flatMap((name) => modelLines(name, config, current)),
      '',
      'agents',
      ...names.filter((name) => !isCategory(name)).flatMap((name) => modelLines(name, config, current)),
    ].join('\n'),
  }
}
