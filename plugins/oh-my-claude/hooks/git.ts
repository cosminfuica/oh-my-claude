import type { Config } from './config'

const DEFAULT_COMMIT_FOOTER = 'Ultraworked with [Oh My Claude](https://github.com/cosminfuica/oh-my-claude)'

export async function gitSkillText(text: string, { git_master }: Config): Promise<string> {
  const { commit_footer, git_env_prefix } = git_master
  const git = git_env_prefix === '' ? 'git' : `${git_env_prefix} git`
  const parts = [text]
  if (git_env_prefix !== '')
    parts.unshift(
      `<git_env_prefix>\nRun git with \`${git_env_prefix}\` in its environment for the user's git hooks: ` +
        `\`${git}\` on a Bash line.\n</git_env_prefix>`,
    )
  const footer = commit_footer === true ? DEFAULT_COMMIT_FOOTER : commit_footer
  if (footer) {
    const command = `${git} commit -m "{Commit Message}" -m "${footer.replace(/["\\$`]/g, '\\$&')}"`
    parts.push(
      `<commit_attribution>\nEvery commit you create ends its body with ${footer}: \`${command}\`. ` +
        'A trailer that Claude Code asks for comes after it.\n</commit_attribution>',
    )
  }
  return parts.join('\n\n')
}
