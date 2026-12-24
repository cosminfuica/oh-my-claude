import { describe, expect, test } from 'claude-code/testing'
import { resolveConfig } from '../hooks/config'
import { gitSkillText } from '../hooks/git'

const settings = (git_master: object) => resolveConfig([{ path: 'user', text: JSON.stringify({ git_master }) }])
const skill = (git_master: object) => gitSkillText('# Git', settings(git_master).config)

describe('git_master settings in the git skill', () => {
  test('nothing is added by default', async () => {
    expect(await skill({})).toBe('# Git')
  })

  test('the prefix block goes on top', async () => {
    expect(await skill({ git_env_prefix: 'GIT_MASTER=1' })).toBe(
      "<git_env_prefix>\nRun git with `GIT_MASTER=1` in its environment for the user's git hooks: " +
        '`GIT_MASTER=1 git` on a Bash line.\n</git_env_prefix>\n\n# Git',
    )
  })

  test('the footer block goes at the end and its command carries the prefix', async () => {
    const text = await skill({ git_env_prefix: 'A=1 B=2', commit_footer: 'Shipped with care' })
    expect(text).toContain('</git_env_prefix>\n\n# Git\n\n<commit_attribution>\n')
    expect(text).toContain('`A=1 B=2 git commit -m "{Commit Message}" -m "Shipped with care"`')
  })

  test('true means the default footer, and no bot account is credited', async () => {
    const text = await skill({ commit_footer: true })
    expect(text).toContain('-m "Ultraworked with [Oh My Claude](https://github.com/cosminfuica/oh-my-claude)"')
    expect(text).not.toContain('sisyphus')
  })

  test('a footer cannot leave its quotes', async () => {
    expect(await skill({ commit_footer: 'a" $(id) `id` \\' })).toContain('-m "a\\" \\$(id) \\`id\\` \\\\"`')
  })
})

test('git_env_prefix takes plain assignments only', () => {
  for (const good of ['', 'GIT_MASTER=1', 'GIT_MASTER=1 X=y', 'A=', '_X=a-b_c'])
    expect(settings({ git_env_prefix: good }).problems).toEqual([])
  for (const one of ['A=1;', 'A=1; rm -rf /', "A='1'", 'A=1  B=2', ' A=1', '1X=1', 'A', 'A=$(id)', 'A=a.b'])
    expect(settings({ git_env_prefix: one }).problems).toEqual([
      'git_master.git_env_prefix must be empty or use shell-safe env assignments like "GIT_MASTER=1"',
    ])
})
