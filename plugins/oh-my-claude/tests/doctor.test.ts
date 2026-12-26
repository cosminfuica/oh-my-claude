import { type Engine, expect, test } from 'claude-code/testing'
import { say, world } from './world'

const doctor = async ($: Engine) => {
  const presentation = { isFullscreen: false, columns: 80 }
  const { text = '' } = await $.command.run({ command: 'omc-doctor', args: '', origin: { kind: 'composer' }, presentation })
  return text.split('\n')
}

test('the doctor checks the programs and says what becomes of each model', async ($, on) => {
  const answer = { content: [{ type: 'text' as const, text: "export const STATE_DIR = '.oh-my-claude'" }], isError: false }
  on('mcp.call', () => ({ value: answer }))
  const settings = {
    exclude_models: ['claude-fable-*'],
    agents: { deep: { model: 'sonnet', effort: 'high' } },
    categories: { quick: { disable: true }, 'unspecified-high': { model: 'inherit' } },
  }
  let model = 'claude-opus-5-6'
  on('session.model', () => ({ value: model }))
  const w = world(on, { '.oh-my-claude/settings.jsonc': JSON.stringify(settings) })
  w.stdout = 'v22.17.1\n'
  await say($, w, 'hi')
  const lines = await doctor($)
  expect(lines.slice(0, 5)).toEqual([
    'PASS settings',
    'FAIL node: v22.17.1; the bundled programs and servers need Node.js 22.18 or newer',
    'PASS v22.17.1',
    'PASS ast-grep',
    'PASS v22.17.1',
  ])
  const text = lines.join('\n')
  expect(text).toContain(`  architect: no model left, so Claude is not offered this agent
    1. fable, built-in: excluded by exclude_models \`claude-fable-*\`
    2. claude-fable-5-1, built-in: excluded by exclude_models \`claude-fable-*\`
`)
  expect(text).toContain(`  deep: sonnet
    1. sonnet (high), settings.jsonc: runs first
    2. opus (high), built-in: not reached
`)
  expect(text).toContain('  quick: disabled by settings.jsonc\n')
  expect(text).toContain(`  unspecified-high: inherit
    1. inherit, settings.jsonc: runs first
    2. opus, built-in: not reached
`)
  model = 'claude-fable-5-1'
  expect((await doctor($)).join('\n')).toContain(`  unspecified-high: opus
    1. inherit, settings.jsonc: excluded by exclude_models \`claude-fable-*\`
    2. opus, built-in: runs first
`)
})

test('only Fable has a next model at the start of an agent', async ($, on) => {
  const text = '{"ok":false,"error":{"message":"No ast-grep.","details":{"hints":["brew install x","y"]}}}'
  on('mcp.call', () => ({ value: { content: [{ type: 'text', text }], isError: true } }))
  on('session.model', () => ({ value: 'claude-opus-5-6' }))
  const w = world(on)
  w.stdout = 'v22.18.0\n'
  await say($, w, 'hi')
  const lines = (await doctor($)).join('\n')
  expect(lines).toContain('PASS node v22.18.0\n')
  expect(lines).toContain('WARN ast-grep: structural search does not work: No ast-grep. Install it with `brew install x`.\n')
  expect(lines).toContain(`  plan-consultant: fable
    1. fable, built-in: runs first
    2. claude-fable-5-1, built-in: fallback 1
    3. opus, built-in: fallback 2
    4. claude-opus-5-5, built-in: not reached`)
})
