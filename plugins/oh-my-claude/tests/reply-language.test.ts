import type { On } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { requestedLanguage, writtenLanguage } from '../hooks/reply-language'
import { request, say, world } from './world'

const note = (language: string, reason: string) =>
  `Reply language: ${language} (${reason}). The text since the user's last message is tool output, files, notices or a summary; keep writing to the user in ${language}.`
const KOREAN = note('Korean', "the language of the user's messages")
const ASKED = 'the user asked for it'

function session(on: On, language?: string) {
  const state = Object.assign(world(on), { output: 'x'.repeat(4000) })
  on('settings.read', () => ({ value: language === undefined ? {} : { language } }))
  on('tool.call', () => ({ result: {}, text: state.output }))
  return state
}

async function compacted($: Engine): Promise<string[]> {
  const summary = { role: 'user' as const, text: 'Summary.', toolUses: [] }
  const { messages = [] } = await $.session.compact({ trigger: 'auto', messages: [summary] })
  return messages.slice(1).map(({ text }) => text)
}

async function noted($: Engine, more: object = {}): Promise<string[]> {
  const answer = await $.tool.call({ tool: 'Bash', command: 'ls', ...more })
  return (answer.context ?? []).filter((text) => text.startsWith('Reply language:'))
}

describe('after 4000 characters of tool output', () => {
  test('the language is named, once for the calls of one reply', async ($, on) => {
    const w = session(on)
    await say($, w, '빌드 로그 확인하고 실패한 테스트 고쳐줘')
    w.output = 'x'.repeat(3999)
    expect(await noted($)).toEqual([])
    expect(await noted($, { agentId: 'a' })).toEqual([])
    expect(await noted($)).toEqual([KOREAN])
    expect(await noted($)).toEqual([])
    await request($)
    expect(await noted($)).toEqual([])
    expect(await noted($)).toEqual([KOREAN])
  })

  test('the person’s words start the count again, also those in an answer', async ($, on) => {
    const w = session(on)
    await say($, w, '빌드 로그 확인해줘')
    w.output = 'x'.repeat(2500)
    expect(await noted($)).toEqual([])
    await say($, w, '계속 해줘')
    expect(await noted($)).toEqual([])
    expect(await noted($, { tool: 'AskUserQuestion', questions: [] })).toEqual([])
    expect(await noted($)).toEqual([])
    expect(await noted($)).toEqual([KOREAN])
  })

  test('a language the person asked for wins, and stays', async ($, on) => {
    const w = session(on)
    await say($, w, '앞으로 답변은 영어로 해줘')
    await say($, w, '빌드 로그 봐줘')
    expect(await noted($)).toEqual([note('English', ASKED)])
  })

  test('nothing is said to a person who writes with Latin letters, or who set the language', async ($, on) => {
    const w = session(on)
    await say($, w, 'why does this fail?\n파일을 찾을 수 없습니다. 경로를 확인하세요.')
    expect(await noted($)).toEqual([])
    // A notification in another language is not the person.
    await say($, w, '작업이 끝났습니다 확인하세요', { origin: { kind: 'task-notification' } as never })
    expect(await noted($)).toEqual([])
  })

  test('Claude Code’s own setting makes it silent', async ($, on) => {
    const w = session(on, 'french')
    await say($, w, '빌드 로그 확인해줘')
    expect(await noted($)).toEqual([])
    expect(await compacted($)).toEqual([])
  })
})

test('after a compaction the language is named again', async ($, on) => {
  const w = session(on)
  await say($, w, '/model', { command: { name: 'model', args: '' } })
  await say($, w, '日本語で返事を書いてください')
  await say($, w, '/model', { command: { name: 'model', args: '' } })
  expect(await compacted($)).toEqual([note('Japanese', "the language of the user's messages")])
})

test('what a message is written in, and what it asks for', () => {
  const written: [string, string | null | undefined][] = [
    ['修复这个失败的测试', 'Chinese'],
    ['почини этот тест, пожалуйста', 'Cyrillic script'],
    ['fix `빌드 로그` in https://example.com/한글', null],
    ['<environment_context>\nlong English text here\n</environment_context>\n고쳐줘', 'Korean'],
    ['```\nconst a = 1\n```', undefined],
    ['TypeError: x is not a function\n이 오류 고쳐줘', 'Korean'],
    ['README 파일 수정해줘', 'Korean'],
  ]
  for (const [text, language] of written) expect(writtenLanguage(text)).toBe(language)
  const asked: [string, string | undefined][] = [
    ['영어로 답해줘. 아니다, reply in Korean', 'Korean'],
    ['Can you reply in english?', 'English'],
    ['use Korean for your replies', 'Korean'],
    ["don't reply in English", undefined],
    ['Please reply in English — John', undefined],
    ['이거 봐줘\nreply in English', undefined],
    ['she said reply in English', undefined],
    ['영어로 번역해줘', undefined],
  ]
  for (const [text, language] of asked) expect(requestedLanguage(text)).toBe(language)
})
