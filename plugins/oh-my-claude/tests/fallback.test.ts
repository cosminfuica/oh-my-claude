import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const SWITCH = {
  from_model: 'claude-fable-5-2',
  to_model: 'claude-opus-4-8',
  requested_model: null,
  source: 'auto',
  context_tokens: 0,
  prompt_cache_warm: false,
  cache_ttl: '5m',
  estimated_cache_write_usd: 0,
  pricing: 'catalog',
} as const
const PROMPT = { text: 'hi', wait: false, origin: { kind: 'composer' } } as const

function notes(on: On, settings = '{}', model = () => 'claude-opus-4-8') {
  const seen: string[] = []
  mock.env(on, { HOME: '/home/me' })
  on('session.root', () => ({ value: '/w' }))
  on('session.model', () => ({ value: model() }))
  on('fs.stat', () => ({ deny: 'failed: ENOENT' }))
  on('fs.read', ($, e) => (e.path === '/w/.oh-my-claude/settings.jsonc' ? { value: settings } : { deny: 'ENOENT' }))
  on('classic.PostModelSwitch', () => ({}))
  on('prompt.submit', ($, e) => {
    seen.push((e.context ?? []).filter((text) => text.includes('fallback-architect')).join('\n'))
    return { text: e.text }
  })
  return seen
}

test('an automatic switch from Fable brings the full note once, then reminders, until the model is back', async ($, on) => {
  const seen = notes(on)
  await $.prompt.submit(PROMPT)
  await $.classic.PostModelSwitch(SWITCH)
  await $.prompt.submit(PROMPT)
  await $.prompt.submit(PROMPT)
  await $.prompt.submit({ ...PROMPT, origin: { kind: 'task-notification' } })
  // Resuming the session restores the fallback model, which changes nothing.
  await $.classic.PostModelSwitch({ ...SWITCH, from_model: 'claude-sonnet-5-6', source: 'resume' })
  await $.prompt.submit(PROMPT)
  await $.classic.PostModelSwitch({ ...SWITCH, from_model: 'claude-opus-4-8', to_model: 'claude-fable-5-2' })
  await $.prompt.submit(PROMPT)
  expect(seen[0]).toBe('')
  expect(seen[1]).toContain('switched automatically from claude-fable-5-2 to claude-opus-4-8')
  expect(seen[1]).toContain('actively consult the `oh-my-claude:architect` agent with ONE self-contained query per part')
  expect(seen[2]).toContain('Still running on a fallback model after the automatic switch from claude-fable-5-2.')
  expect(seen[3]).toBe('')
  expect(seen[4]).toBe(seen[2])
  expect(seen[5]).toBe('')
})

for (const chosen of ['claude-fable-5-2', 'claude-sonnet-5-6'])
  test(`a session that is resumed on ${chosen} is on no fallback, although no switch is reported`, async ($, on) => {
    let model = 'claude-opus-4-8'
    const seen = notes(on, '{}', () => model)
    await $.classic.PostModelSwitch(SWITCH)
    await $.prompt.submit(PROMPT)
    model = chosen
    await $.prompt.submit(PROMPT)
    model = 'claude-opus-4-8'
    await $.prompt.submit(PROMPT)
    expect(seen.map((text) => text !== '')).toEqual([true, false, false])
  })

test('a second automatic switch does not end the reminders', async ($, on) => {
  let model = 'claude-opus-5'
  const seen = notes(on, '{}', () => model)
  await $.classic.PostModelSwitch({ ...SWITCH, to_model: model })
  await $.prompt.submit(PROMPT)
  model = 'claude-opus-4-8'
  await $.classic.PostModelSwitch({ ...SWITCH, from_model: 'claude-opus-5', to_model: model })
  await $.prompt.submit(PROMPT)
  expect(seen[1]).toContain('after the automatic switch from claude-fable-5-2.')
})

test('a model the person picks, and an automatic switch between other models, bring no note', async ($, on) => {
  const seen = notes(on)
  await $.classic.PostModelSwitch({ ...SWITCH, source: 'command' })
  await $.prompt.submit(PROMPT)
  await $.classic.PostModelSwitch({ ...SWITCH, from_model: 'claude-opus-5-6', to_model: 'claude-sonnet-5-6' })
  await $.prompt.submit(PROMPT)
  await $.classic.PostModelSwitch(SWITCH)
  await $.classic.PostModelSwitch({ ...SWITCH, from_model: 'claude-opus-4-8', to_model: 'claude-opus-5', source: 'picker' })
  await $.prompt.submit(PROMPT)
  expect(seen).toEqual(['', '', ''])
})

test('without the architect agent there is nothing to advise', async ($, on) => {
  const seen = notes(on, '{"categories":{"architect":{"disable":true}}}')
  await $.classic.PostModelSwitch(SWITCH)
  await $.prompt.submit(PROMPT)
  expect(seen).toEqual([''])
})
