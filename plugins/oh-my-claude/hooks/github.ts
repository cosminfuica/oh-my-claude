import type { EngineInterface, ToolCallInput } from 'claude-code'
import type { Config } from './config'
import { isReadOnlyAgent } from './delegation'
import { shellCommands } from './guards'

/** What the github skill leaves to `gh` itself. */
const GH_ONLY =
  /^(?:(?:alias|completion|config|extension|skill|copilot|agent-task)\b|auth (?:login|logout|refresh|switch|setup-git|token)$|repo set-default$|codespace (?:ssh|cp|code|jupyter|ports|logs|rebuild)$|attestation verify$|release (?:verify|verify-asset)$)/
const GROUPS = /^(?:pr|issue|run|workflow|release|repo|search|api|label|secret|variable)$/

const REPO = '--repo <owner/name>'
const NUMBER = `${REPO} --number <number>`
const RUN = `${REPO} --run-id <id>`
/** The github program's command for what `gh` was asked. */
export const PROGRAM_COMMANDS: Record<string, string> = {
  'pr view': `pr view ${NUMBER}`,
  'pr checks': `pr checks ${NUMBER}`,
  'pr list': `pr list ${REPO}`,
  'pr create': `pr create ${REPO} --title <title> --head <branch>`,
  'pr merge': `pr merge ${NUMBER} --match-head-sha <sha>`,
  'pr comment': `pr comment ${NUMBER} --body <text>`,
  'pr edit': `pr edit ${NUMBER}`,
  'pr ready': `pr ready ${NUMBER}`,
  'pr diff': `pr diff ${NUMBER}`,
  'pr close': `pr close ${NUMBER}`,
  'pr review': `pr review ${NUMBER} --event <approve|request_changes|comment>`,
  'issue view': `issue view ${NUMBER}`,
  'issue list': `issue list ${REPO}`,
  'issue create': `issue create ${REPO} --title <title>`,
  'issue comment': `issue comment ${NUMBER} --body <text>`,
  'issue edit': `issue edit ${NUMBER}`,
  'issue close': `issue close ${NUMBER}`,
  'run view': `run view ${RUN}`,
  'run list': `run list ${REPO}`,
  'run rerun': `run rerun ${RUN}`,
  'run watch': `run wait ${RUN}`,
  'run cancel': `run cancel ${RUN}`,
  'run download': `run download ${RUN}`,
  'workflow run': `run dispatch ${REPO} --workflow <file>`,
  'release view': `release view ${REPO} --tag <tag>`,
  'release list': `release list ${REPO}`,
  'release create': `release create ${REPO} --tag <tag>`,
  'repo view': `repo view ${REPO}`,
  'repo clone': `repo clone ${REPO} --dir <folder>`,
  'search issues': `search issues ${REPO} --query <query> --type issue`,
  'search prs': `search issues ${REPO} --query <query> --type pr`,
  'search code': `search code ${REPO} --query <query>`,
  api: 'api rest --path <path>',
  'api graphql': 'api graphql --query <query> --variables <json>',
  'label list': `label list ${REPO}`,
  'label create': `label create ${REPO} --name <name>`,
  'secret set': `secret set ${REPO} --name <name> --file <path>`,
  'variable set': `variable set ${REPO} --name <name> --value <value>`,
}

/** The first `gh` command in a shell line that the github skill has an answer for, such as `pr view`. */
export function replaceableGh(line: string): string | undefined {
  if (/(?<![\w-])skills[\\/]github[\\/]/.test(line)) return undefined
  for (const { name, args, assigned } of shellCommands(line)) {
    // A token given on the line picks an identity on purpose, which the skill's program would not keep.
    if (!/^gh(?:\.exe)?$/.test(name) || assigned.some((one) => /^(?:GH_TOKEN|GITHUB_TOKEN)=/.test(one))) continue
    const words = args.map(({ text }) => text).filter((text) => !text.startsWith('-'))
    const command = words.slice(0, 2).join(' ')
    if (GH_ONLY.test(command)) continue
    if (Object.hasOwn(PROGRAM_COMMANDS, command)) return command
    return GROUPS.test(words[0] ?? '') ? words[0] : undefined
  }
  return undefined
}

export async function githubAfterTool(
  $: EngineInterface,
  e: ToolCallInput,
  config: Config,
): Promise<string[]> {
  if (e.tool !== 'Bash' || !config.github_cli_reminder.enabled || config.disabled_skills.includes('github')) return []
  const command = replaceableGh(e.command)
  // The agents that only read are told to use `gh`. They cannot load the skill, and may not run its program.
  if (command === undefined || (await isReadOnlyAgent($, e.agentId))) return []
  const replacement = PROGRAM_COMMANDS[command]
  return [
    [
      `**STOP. SWITCH TO THE \`oh-my-claude:github\` SKILL RIGHT NOW. RUNNING \`gh ${command}\` WAS A SERIOUS VIOLATION.**`,
      ...(replacement === undefined ? [] : [`**REPLACE IT WITH:** \`${replacement}\``]),
      `**RUN IT AS:** \`node "${$.plugin.root}/skills/github/scripts/github.mjs" <command>\` in the Bash tool. \`--help\` lists every command.`,
    ].join('\n'),
  ]
}
