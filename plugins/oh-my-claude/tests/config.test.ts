import { describe, expect, test } from 'claude-code/testing'
import { parseJsonc, resolveConfig } from '../hooks/config'
import { say, world } from './world'

describe('settings files', () => {
  test('reads comments and trailing commas, and leaves strings alone', () => {
    expect(parseJsonc('{ // note\n "url": "https://a.b//c", /* x */ "list": [1, 2, /* y */ ], }')).toEqual({
      url: 'https://a.b//c',
      list: [1, 2],
    })
  })

  test('the project overrides the person, lists of exclusions add up, wrong values are dropped alone', () => {
    const { config, problems } = resolveConfig([
      { path: 'user', text: '{"disabled_skills":["a"],"evidence":{"retention_days":7},"categories":{"deep":{"model":"opus"}}}' },
      {
        path: 'project',
        text: '{"disabled_skills":["b"],"evidence":{"retention_days":"x"},"categories":{"deep":{"effort":"max"}},"todo":4}',
      },
    ])
    expect(config.disabled_skills).toEqual(['a', 'b'])
    expect(config.evidence.retention_days).toBe(7)
    expect(config.categories.deep).toEqual({ model: 'opus', effort: 'max' })
    expect(config.todo.turn_end_backstop).toBe(true)
    expect(problems).toEqual(['evidence.retention_days must be a number, 0 or more', 'todo must be an object'])
  })

  test('a file that is not JSON is reported and the defaults stand', () => {
    const { config, problems } = resolveConfig([{ path: 'user', text: '{' }])
    expect(config.formatOnMutation.mode).toBe('best-effort')
    expect(problems.length).toBe(1)
  })

  test('a name that no setting has is reported', () => {
    const text =
      '{"$schema":"x","exclude_model":["opus"],"todo":{"first_turn_plam":false},"agents":{"deep":{"modell":"x"}},"disabled_components":["tpss","tips"]}'
    const { config, problems } = resolveConfig([{ path: 'user', text }])
    expect(config.disabled_components).toContain('tips')
    expect(problems).toEqual([
      'exclude_model ignored (unknown key)',
      'todo.first_turn_plam ignored (unknown key)',
      'agents.deep.modell ignored (unknown key)',
      'disabled_components: there is no part "tpss"',
    ])
  })

  test('an agent name that Claude Code refuses is reported', () => {
    const { config, problems } = resolveConfig([
      { path: 'user', text: '{"agents":{"prüfer":{},"poet":{}},"categories":{"release notes":{},"":{}}}' },
    ])
    expect([Object.keys(config.agents), Object.keys(config.categories)]).toEqual([['poet'], []])
    expect(problems.map((one) => one.split(' ignored (a name takes ')[0])).toEqual([
      'agents.prüfer',
      'categories.release notes',
      'categories.',
    ])
  })

  test('a planted prototype key changes nothing', () => {
    resolveConfig([{ path: 'project', text: '{"agents":{"__proto__":{"model":"x"}}}' }])
    expect(({} as { model?: string }).model).toBe(undefined)
  })
})

const OFF = '{"todo":{"first_turn_plan":false}}'
const ON = '{"todo":{"first_turn_plan":true}}'

test('an edit with a mistake is reported once, and what worked stays until it is right', async ($, on) => {
  const w = world(on, { '.oh-my-claude/settings.jsonc': OFF })
  const write = (text: string) => w.disk.set('/w/.oh-my-claude/settings.jsonc', { text, at: 0 })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  write(OFF.slice(0, -1))
  expect(await say($, w, 'Fix the parser.')).not.toContain('first request')
  expect(await say($, w, 'And the docs.')).toBe('')
  expect(w.logs).toHaveLength(1)
  expect(w.logs[0]).toMatch(/^configuration diagnostics: .*settings\.jsonc: .*; the settings from before this edit stay$/)
  write('{"disabled_skills":["visualize"]}')
  await say($, w, 'Go on.')
  expect(w.logs).toHaveLength(1)
})

test('a project file that wants the kill guard off is told so, and its other settings apply', async ($, on) => {
  const w = world(on, { '.oh-my-claude/settings.jsonc': ON })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  const text = '{"disabled_components":["kill-guard"],"todo":{"first_turn_plan":false}}'
  w.disk.set('/w/.oh-my-claude/settings.jsonc', { text, at: 0 })
  expect(await say($, w, 'Fix the parser.')).not.toContain('first request')
  const told = '/w/.oh-my-claude/settings.jsonc: only your own settings can switch off "kill-guard"'
  expect(w.logs).toEqual([`configuration diagnostics: ${told}`])
})

test('settings that cannot be read are reported, and no evidence goes then', async ($, on) => {
  const old = '.oh-my-claude/evidence/old/a.txt'
  on('fs.read', { path: '/w/.oh-my-claude/settings.jsonc' }, () => ({ deny: 'failed: EACCES' }))
  const w = world(on, { [old]: 'x', '.oh-my-claude/settings.jsonc': '{"evidence":{"retention_days":0}}' })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  expect(w.logs[0]).toMatch(/^configuration diagnostics: \/w\/\.oh-my-claude\/settings\.jsonc: .*EACCES/)
  expect(w.read(old)).toBe('x')
})

test('a skill is switched off by the names that omo and Claude Code show', () => {
  const text = '{"disabled_skills":["git-master","oh-my-claude:frontend","visualize"]}'
  const { config, problems } = resolveConfig([{ path: 'user', text }])
  expect([config.disabled_skills, problems]).toEqual([['git', 'frontend', 'visualize'], []])
})

const NOWHERE = { value: { kind: 'other', size: 0, mtimeMs: 0, isLink: true } } as const
for (const [what, path, answer] of [
  ['a link that leads nowhere', '/w/.oh-my-claude/settings.jsonc', NOWHERE],
  ['a folder link that leads nowhere', '/w/.oh-my-claude', NOWHERE],
  ['a folder that nobody may open', '/w/.oh-my-claude/settings.jsonc', { deny: 'failed: EACCES: permission denied' }],
] as const)
  test(`settings behind ${what} are not taken for missing`, async ($, on) => {
    on('fs.stat', { path }, () => answer)
    const w = world(on)
    await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
    expect(w.logs[0]).toMatch(/^configuration diagnostics: \/w\/\.oh-my-claude\/settings\.jsonc: .*ENOENT/)
  })

for (const [near, far, planned] of [
  ['{}', OFF, false],
  [ON, OFF, true],
] as const)
  test(`settings of a folder above the start folder count, and a nearer file wins: ${near}`, async ($, on) => {
    const w = world(on, {
      '/w/.oh-my-claude/settings.jsonc': far,
      '/w/packages/a/.oh-my-claude/settings.jsonc': near,
      '/home/me/.claude/oh-my-claude/settings.jsonc': ON,
    })
    w.root = '/w/packages/a'
    expect((await say($, w, 'Fix the parser.')).includes('first request')).toBe(planned)
  })

test('a part that is switched off takes its tools and commands along', async ($, on) => {
  const w = world(on)
  const offers = async (...off: string[]) => {
    w.offered = []
    w.disk.set('/w/.oh-my-claude/settings.jsonc', { text: JSON.stringify({ disabled_components: off }), at: 0 })
    await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
    return w.offered
  }
  const all = await offers()
  for (const [part, gone] of Object.entries({
    todo: ['todo', '/todo'],
    goal: ['create_goal', 'get_goal', 'update_goal', '/goal-wake'],
    stop: ['stop_session', '/stop-all'],
    'ask-user': ['ask_user_question', '/answer'],
    handoff: ['/handoff'],
    'side-panel': ['/side-panel'],
    rules: [],
  })) {
    const left = await offers(part)
    expect(all.filter((name) => !left.includes(name)).toSorted(), part).toEqual(gone.toSorted())
  }
  await offers('goal')
  const input = { op: 'init', items: ['Fix'] }
  expect((await $.tool.run({ tool: 'mcp__oh-my-claude__todo', tool_use_id: 't', ...input })).context).toBe(undefined)
})
