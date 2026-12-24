import type { SessionMessage } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { say, world } from './world'

const RESUME = '<system-notice>\nContinue.\n\nResume the most recent intent and complete the unfinished work.\n'
const HISTORY: SessionMessage[] = [{ role: 'user', text: 'build it', toolUses: [] }]

test('a single dot goes on with the work, once there is some', async ($, on) => {
  const w = world(on)
  expect(await say($, w, '.')).not.toContain(RESUME)
  w.messages = HISTORY
  expect(await say($, w, ' . ')).toContain(RESUME)
  expect(await say($, w, '..')).not.toContain(RESUME)
  expect(await say($, w, '.', { origin: { kind: 'task-notification' } })).not.toContain(RESUME)
  expect(await say($, w, '.', { attachments: [{ type: 'image', mediaType: 'image/png' }] })).not.toContain(RESUME)
})

test('the dot is no new request to the todo list', async ($, on) => {
  const w = world(on)
  w.messages = HISTORY
  const list = { tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['Write x'] } as const
  const init = async () => (await $.tool.call(list)).result
  await say($, w, 'build it')
  const first = await init()
  expect(first).toContain('build it')
  await say($, w, '.')
  expect(await init()).toBe(first)
})
