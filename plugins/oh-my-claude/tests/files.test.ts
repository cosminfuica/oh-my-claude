import type { SessionMessage } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'
import { command, world } from './world'

const calls = (...uses: [tool: string, path: string, text?: string][]): SessionMessage => ({
  role: 'assistant',
  text: '',
  toolUses: uses.map(([tool, path, text], i) => ({
    tool_use_id: String(i),
    tool,
    input: tool === 'NotebookEdit' ? { notebook_path: path } : { file_path: path },
    ...(text !== undefined && { text }),
  })),
})
const files = async ($: Engine) => (await command($, 'files')).text

test('every file once, newest first, with its letters, also after a compaction', async ($, on) => {
  const w = world(on)
  expect(await files($)).toBe('No files read/written/edited in this session')
  w.messages = [
    calls(['Edit', '/w/a', 'ok'], ['Read', '/w/b', ''], ['Read', '/w/a', 'ok'], ['Read', '/w/running']),
    calls(['Write', '/w/c', 'ok'], ['Grep', '/w/d', 'ok'], ['NotebookEdit', '/w/n', 'ok'], ['Read', '/w/b', 'ok']),
  ]
  expect(await files($)).toBe('R /w/b\nE /w/n\nW /w/c\nRE /w/a')
  await $.session.compact({ messages: w.messages, trigger: 'manual' })
  w.messages = [calls(['Edit', '/w/c', 'ok'])]
  expect(await files($)).toBe('WE /w/c\nR /w/b\nE /w/n\nRE /w/a')
})
