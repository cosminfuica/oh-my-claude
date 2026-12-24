import type { PromptComposeInput } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'

const FACTS: PromptComposeInput = {
  model: 'claude-test',
  promptModel: 'claude-test',
  surfaces: ['terminal'],
  tools: [],
  outputStyle: null,
  traits: [],
}

test('the reply format joins the system prompt unless the person chose a style or the bare prompt', async ($, on) => {
  on('session.root', () => ({ value: '/w' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.read', (_$, e) =>
    e.path.endsWith('output-styles/oh-my-claude.md') ? { value: '---\nname: x\n---\n\nFORMAT\n' } : { deny: 'ENOENT' },
  )
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'core', scope: 'shared' }] }))
  const contract = async (engine: Engine, facts: Partial<PromptComposeInput>) => {
    const { sections } = await engine.prompt.compose({ ...FACTS, ...facts })
    return sections.find(({ id }) => id === 'oh-my-claude:reply-contract')?.text
  }
  expect(await contract($, {})).toBe('FORMAT')
  expect(await contract($, { traits: ['lean', 'print'] })).toBe('FORMAT')
  expect(await contract($, { traits: ['bare'] })).toBe(undefined)
  expect(await contract($, { outputStyle: { name: 'Concise', isKeepingCodingInstructions: true } })).toBe(undefined)
})

test('between two handoffs each model keeps the rule omo gives it', async ($, on) => {
  on('session.root', () => ({ value: '/w' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.read', (_$, e) =>
    e.path.endsWith('.md') ? { value: 'Now and Next.\n\nBetween two handoffs, write one line.\n\n## End\n' } : { deny: 'ENOENT' },
  )
  on('prompt.compose', () => ({ sections: [] }))
  const rule = async (model: string) => {
    const { sections } = await $.prompt.compose({ ...FACTS, model })
    return sections[0]?.text.split('\n\n')
  }
  expect(await rule('claude-opus-5-6')).toEqual(['Now and Next.', 'Between two handoffs, write one line.', '## End'])
  expect((await rule('anthropic/claude-opus-5.6'))?.[1]).toBe('Between two handoffs, write one line.')
  for (const model of ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5', 'claude-fable-5-20260601'])
    expect(await rule(model)).toEqual(['Now and Next.', 'Between two handoffs, work without narration.', '## End'])
  for (const model of ['claude-fable-5-2', 'claude-opus-5-5', 'claude-mythos-5-1', 'us.anthropic.claude-fable-5.2-v1:0'])
    expect((await rule(model))?.[1]).toMatch(/^Between two handoffs, after each round of tool calls .* `Now: \[task\]\. Next: \[task\]\.`$/)
})
