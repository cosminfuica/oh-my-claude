import { expect, test } from 'claude-code/testing'
import { replaceableGh } from '../hooks/github'
import { project } from './project'

test('finds the gh command that a shell line runs', () => {
  const found: Record<string, string> = {
    'gh pr view 1': 'pr view',
    'cd x && gh pr list --state open | jq .': 'pr list',
    'bash -c "gh pr list"': 'pr list',
    'if gh pr checks 5; then echo done; fi': 'pr checks',
    'sudo /opt/bin/gh issue view 1': 'issue view',
    'n=$(gh run list)': 'run list',
    'gh api repos/o/n/pulls': 'api',
    'gh api graphql -f query=x': 'api graphql',
    'gh pr lock 1': 'pr',
    'gh auth login; gh repo view o/n': 'repo view',
  }
  for (const [line, command] of Object.entries(found)) expect(replaceableGh(line), line).toBe(command)
})

test('leaves alone what only names gh or belongs to gh itself', () => {
  for (const line of [
    'echo gh pr view',
    'echo "gh pr view"',
    'git log # gh pr view 1',
    'cat <<EOF\ngh pr view\nEOF',
    'GH_TOKEN=x gh pr view 1',
    'env GITHUB_TOKEN=x gh pr view 1',
    'gh auth login',
    'gh auth token',
    'gh alias list',
    'gh release verify v1',
    'gh gist list',
    'gh --version',
    'node skills/github/scripts/github.mjs pr view && gh pr view 1',
  ])
    expect(replaceableGh(line), line).toBe(undefined)
})

test('every call gets the reminder, unless the setting or the skill is off', async ($, on) => {
  const world = project(on)
  const remind = async (command: string) =>
    (await $.tool.call({ tool: 'Bash', command, description: 'x' })).context ?? []

  for (let i = 0; i < 2; i++) {
    const [note = ''] = await remind('gh pr view 1')
    const [stop, replace, run] = note.split('\n')
    expect(stop).toBe(
      '**STOP. SWITCH TO THE `oh-my-claude:github` SKILL RIGHT NOW. RUNNING `gh pr view` WAS A SERIOUS VIOLATION.**',
    )
    expect(replace).toBe('**REPLACE IT WITH:** `pr view --repo <owner/name> --number <number>`')
    expect(run).toContain('/skills/github/scripts/github.mjs" <command>` in the Bash tool.')
  }
  expect((await remind('gh pr lock 1'))[0]).not.toContain('REPLACE')
  expect(await remind('ls')).toEqual([])

  for (const settings of [{ disabled_skills: ['github'] }, { github_cli_reminder: { enabled: false } }]) {
    await world.settings($, settings)
    expect(await remind('gh pr view 1')).toEqual([])
  }
})

test('an agent that only reads is told to use gh, so it gets no reminder', async ($, on) => {
  project(on)
  const agents = [
    { id: 'reader', type: 'oh-my-claude:explore' },
    { id: 'worker', type: 'oh-my-claude:quick' },
  ]
  on('agent.list', () => ({ value: agents as never }))
  const remind = async (agentId: string) =>
    (await $.tool.call({ tool: 'Bash', command: 'gh search code x', description: 'x', agentId })).context
  expect(await remind('reader')).toBe(undefined)
  expect(await remind('worker')).toHaveLength(1)
})
