import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { end, request, say, world } from './world'

const ERROR = "error[typescript] (2322) at 1:13: Type 'string' is not assignable to type 'number'."
const edits = (on: On) => on('tool.call', () => ({ result: {} }))
const write = ($: Engine) => $.tool.call({ tool: 'Write', file_path: '/w/a.ts', content: 'const a: number = ""\n' })

test('errors of an edit that ends the turn start one more, and only one', async ($, on) => {
  const answers = [
    'Timed out waiting for fresh diagnostics for /w/a.ts within 3000ms.',
    ERROR,
    'The language server did not republish diagnostics for /w/a.ts within 3000ms.',
    ERROR,
  ]
  const asked: unknown[] = []
  on('mcp.call', (_$, e) => {
    asked.push(e)
    return { value: { content: [{ type: 'text', text: answers.shift() ?? 'No diagnostics found' }], isError: false } }
  })
  edits(on)
  const w = world(on)
  const editLast = async () => {
    await write($)
    await request($)
    return end($, w)
  }
  const next = await editLast()
  expect(next?.text).toBe('Fix the errors that the language server reports.')
  expect(next?.context).toEqual([`LSP errors detected in /w/a.ts, please fix:\n${ERROR}`])
  // The session waits for these answers, so each call says for how long.
  expect(asked).toMatchObject([{ args: { filePath: '/w/a.ts', waitMs: 8000 } }, { args: { waitMs: 4000 } }])
  expect(await editLast()).toBe(undefined)
  expect(asked).toHaveLength(2)
  expect(await editLast()).toBeDefined()
  expect(await editLast()).toBe(undefined)
  expect(await editLast()).toBe(undefined)
  expect(asked).toHaveLength(5)
})

test('an edit of an interrupted turn starts nothing later', async ($, on) => {
  on('mcp.call', () => ({ value: { content: [{ type: 'text', text: ERROR }], isError: false } }))
  edits(on)
  const w = world(on)
  await request($)
  await write($)
  expect(await end($, w, '', { reason: 'aborted', isAborted: true })).toBe(undefined)
  await say($, w, 'Why did you touch a.ts?')
  await request($)
  expect(await end($, w, 'Because the test needs it.')).toBe(undefined)
})

test('the next errors are reported again once the person has written', async ($, on) => {
  on('mcp.call', () => ({ value: { content: [{ type: 'text', text: ERROR }], isError: false } }))
  on('tool.call', (_$, e, next) => (e.tool === 'Write' ? { result: {} } : next(e)))
  const w = world(on)
  await write($)
  await request($)
  expect((await end($, w))?.text).toContain('Fix the errors')
  // The turn that fixes them ends in another continuation, so its own check never ran.
  await $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['Write x'] })
  expect((await end($, w))?.text).toContain('Continue the open todo work')
  await say($, w, 'now change a.ts')
  await $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'done' })
  await write($)
  await request($)
  expect((await end($, w))?.text).toContain('Fix the errors')
})

test('/stop-continuation typed during the check stops the turn it leads to', async ($, on) => {
  on('mcp.call', async () => {
    await $.command.run({
      command: 'stop-continuation',
      args: '',
      origin: { kind: 'composer' },
      presentation: { isFullscreen: false, columns: 80 },
    })
    return { value: { content: [{ type: 'text', text: ERROR }], isError: false } }
  })
  edits(on)
  const w = world(on)
  await write($)
  await request($)
  expect(await end($, w)).toBe(undefined)
})

test('what the person writes during the check comes in place of the turn it leads to', async ($, on) => {
  let isTyped = false
  on('mcp.call', async () => {
    if (!isTyped) await say($, w, 'never mind, explain it')
    isTyped = true
    return { value: { content: [{ type: 'text', text: ERROR }], isError: false } }
  })
  edits(on)
  const w = world(on)
  await write($)
  await request($)
  await end($, w)
  expect(w.prompts.map(({ text }) => text)).toEqual(['never mind, explain it'])
  await write($)
  await request($)
  expect((await end($, w))?.text).toContain('Fix the errors')
})

test('nothing is asked when the model went on after its edit', async ($, on) => {
  on('mcp.call', () => ({ value: { content: [{ type: 'text', text: ERROR }], isError: false } }))
  edits(on)
  const w = world(on)
  await write($)
  await request($)
  await request($)
  expect(await end($, w)).toBe(undefined)
})
