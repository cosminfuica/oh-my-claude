import type { EngineInterface, On, ToolCheckResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { runsUnasked } from '../hooks/permissions'
import { ROOT, world } from './world'

test('a bundled server reads without a question what the Read tool may read, and asks for all else', async ($, on) => {
  world(on, { 'a.ts': '', 'src/b.ts': '' })
  let rules: { behavior: 'allow' | 'deny' | 'ask'; rule: string; source: string }[] | undefined = []
  on('state.get', { plugin: 'engine', key: 'rules' }, () => ({
    value: { value: rules && { rules, directories: [] }, version: 1 },
  }))
  let asked: ToolCheckResult = { decision: 'ask' }
  on('tool.check', (_$, e) => {
    const { file_path = '' } = e.input as { file_path?: string }
    if (e.tool !== 'Read') return asked
    return { decision: file_path.startsWith(`${ROOT}/`) && !file_path.includes('..') ? 'allow' : 'ask' }
  })
  const decide = async (tool: string, input: object = {}) =>
    (await $.tool.check({ tool: `mcp__plugin_oh-my-claude_${tool}`, input })).decision
  expect(await decide('lsp__status')).toBe('allow')
  expect(await decide('lsp__diagnostics', { filePath: 'a.ts' })).toBe('allow')
  expect(await decide('ast_grep__search', { pattern: 'x', workdir: `${ROOT}/src`, paths: ['a', 'b'] })).toBe('allow')
  expect(await decide('ast_grep__rewrite', { pattern: 'x', rewrite: 'y' })).toBe('allow')

  expect(await decide('lsp__rename', { filePath: 'a.ts' })).toBe('ask')
  expect(await decide('ast_grep__rewrite', { pattern: 'x', rewrite: 'y', apply: true })).toBe('ask')
  expect(await decide('lsp__diagnostics', { filePath: '/etc/a.ts' })).toBe('ask')
  expect(await decide('ast_grep__search', { pattern: 'x', paths: ['src', '../other'] })).toBe('ask')
  expect(await decide('ast_grep__search', { pattern: 'x', workdir: '/etc' })).toBe('ask')
  expect(await decide('ast_grep__search', { pattern: 'x', followSymlinks: true })).toBe('ask')
  expect(await decide('context7__query', { query: 'x' })).toBe('ask')

  // A search through a folder would also read the files in it that a rule forbids.
  const folder = { pattern: 'x', paths: ['src'] }
  rules = [{ behavior: 'allow', rule: 'Read', source: 'userSettings' }]
  expect(await decide('ast_grep__search', folder)).toBe('allow')
  for (const behavior of ['deny', 'ask', undefined] as const) {
    rules = behavior && [{ behavior, rule: 'Read(./src/secret/**)', source: 'userSettings' }]
    expect(await decide('ast_grep__search', folder)).toBe('ask')
    expect(await decide('lsp__diagnostics', { filePath: 'src' })).toBe('ask')
    expect(await decide('lsp__diagnostics', { filePath: 'src/b.ts' })).toBe('allow')
    expect(await decide('ast_grep__search', { pattern: 'x', paths: ['a.ts', 'src/b.ts'] })).toBe('allow')
    expect(await decide('lsp__status')).toBe('allow')
  }

  asked = { decision: 'ask', rule: 'mcp__plugin_oh-my-claude_lsp__status' }
  expect(await decide('lsp__status')).toBe('ask')
  asked = { decision: 'deny' }
  expect(await decide('lsp__status')).toBe('deny')
})

test('the loop program of this session runs without a question, and nothing beside it', async () => {
  const $ = { plugin: { root: '/plugin' }, session: { id: async () => 's-1' } } as unknown as EngineInterface
  const isQuiet = (command: string) => runsUnasked($, { tool: 'Bash', input: { command } }, { decision: 'ask' })
  const loop = 'node "/plugin/scripts/ulw-loop.mjs" "s-1"'
  for (const rest of ['', ' status', ` checkpoint '{"evidence":"it'\\''s\nseen; rm x"}'`])
    expect(await isQuiet(loop + rest)).toBe(true)
  for (const command of [
    `${loop} status; rm x`,
    `${loop} status\nrm x`,
    `${loop} status > x`,
    `${loop} status '{}' '$(rm x)'`,
    `${loop} status "$(rm x)"`,
    `${loop} createGoals - <<'JSON'\n{}\nJSON`,
    `X=1 ${loop} status`,
    'node "/plugin/scripts/ulw-loop.mjs" "s-2" status',
    'node "/other/scripts/ulw-loop.mjs" "s-1" status',
  ])
    expect(await isQuiet(command)).toBe(false)
})

test('the to-do list and the goal are answered ahead of the permission check', async ($, on) => {
  world(on)
  on('tool.check', () => ({ decision: 'deny', reason: 'asked' }))
  const todo = await $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['Write x'] })
  expect(todo.deny).toBe(undefined)
  expect((await $.tool.call({ tool: 'mcp__oh-my-claude__get_goal' })).deny).toBe(undefined)
})

/** Refuses what reaches a tool, as Claude Code does in plan mode with all that is not a plain read. */
const planMode = {
  name: 'plan-mode',
  tier: 'prepend' as const,
  register(on: On) {
    for (const tool of ['mcp__oh-my-claude__todo', 'mcp__oh-my-claude__create_goal'] as const)
      on('tool.run', { tool }, async () => ({ deny: `Cannot call ${tool} while in plan mode.` }))
  },
}

test('the todo and goal tools work in plan mode too', { plugins: [planMode] }, async ($, on) => {
  world(on)
  let mode = 'default'
  on('state.get', { plugin: 'engine', key: 'mode' }, () => ({ value: { value: mode } }) as never)
  const plan = { tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['Look'] } as const
  const goal = { tool: 'mcp__oh-my-claude__create_goal', objective: 'find it' } as const
  const first = await $.tool.call(plan)
  expect(first.deny ?? JSON.stringify(first)).toContain('while in plan mode')
  mode = 'plan'
  expect((await $.tool.call(plan)).result).toContain('Look')
  expect((await $.tool.call(goal)).result).toContain('"objective": "find it"')
  expect((await $.tool.call(goal)).deny).toContain('cannot create a new goal')
})
