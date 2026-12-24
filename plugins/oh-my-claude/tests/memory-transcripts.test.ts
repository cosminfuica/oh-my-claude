import { describe, expect, test } from 'claude-code/testing'
import { parseArgs } from '../hooks/memory-run-commands'
import { headline } from '../hooks/memory-runs'
import { dreamScore, oldestThatFit, renderEntry } from '../hooks/memory-talks'
import { matchScore, parseQuery, parseRow, snippet } from '../hooks/memory-transcripts'

const line = (type: string, content: unknown, more: object = {}) =>
  JSON.stringify({ type, uuid: 'u', sessionId: 's', timestamp: '2026-12-01T10:00:00Z', message: { role: type, content }, ...more })

describe('session transcripts', () => {
  test('messages are read, everything else is skipped', () => {
    expect(parseRow(line('user', 'hello'))).toEqual({
      id: 'u',
      session: 's',
      date: '2026-12-01T10:00:00Z',
      role: 'user',
      text: 'hello',
      thinking: '',
      tools: [],
    })
    const used = parseRow(line('assistant', [{ type: 'thinking', thinking: 'hm' }, { type: 'tool_use', name: 'Bash', input: { command: 'ls' } }]))
    expect([used?.thinking, used?.tools]).toEqual(['hm', [{ name: 'Bash', args: '{"command":"ls"}' }]])
    expect(parseRow(line('user', [{ type: 'tool_result', content: [{ type: 'text', text: 'out' }] }]))?.role).toBe('toolResult')
    const skipped = ['', '{', '[]', '{"type":"attachment"}', line('user', '<command-name>/search</command-name>')]
    expect(skipped.map(parseRow)).toEqual(skipped.map(() => undefined))
  })

  test('a query has words and quoted phrases, and all must occur', () => {
    expect(parseQuery('foo "bar baz" qux')).toEqual({ terms: ['foo', 'qux'], phrases: ['bar baz'] })
    expect(parseQuery('foo "bar baz')).toEqual({ terms: ['foo', '"bar', 'baz'], phrases: [] })
    expect(parseQuery('""')).toEqual({ terms: [], phrases: [] })
    expect(matchScore('user_message beta later', parseQuery('beta'))).toBe(13 + 46)
    expect(matchScore('user_message alpha gamma delta beta', parseQuery('beta'))).toBe(31 + 46)
    expect(matchScore('deploy the brown quick fox', parseQuery('deploy "quick brown"'))).toBe(undefined)
  })

  test('the snippet shows 60 characters before and 120 after the first match', () => {
    const row = parseRow(line('user', `${'a'.repeat(100)} Deploy ${'b'.repeat(200)}`))
    if (row === undefined) throw new Error('no row')
    expect(snippet(row, ['deploy'])).toBe(`...${'a'.repeat(59)} **Deploy** ${'b'.repeat(113)}...`)
  })
})

describe('background runs', () => {
  test('an entry has cut tool data and no secrets', () => {
    const row = parseRow(line('assistant', [{ type: 'text', text: 'token=abc123456def' }, { type: 'tool_use', name: 'Write', input: { content: 'x'.repeat(900) } }]))
    const text = row === undefined ? '' : renderEntry(row)
    expect(text.startsWith('[assistant] 2026-12-01T10:00:00Z\n***\n-> Write {"content":"xxx')).toBe(true)
    expect(text.length < 400).toBe(true)
    const result = parseRow(line('user', [{ type: 'tool_result', content: `start${'y'.repeat(9000)}end` }]))
    expect((result === undefined ? '' : renderEntry(result)).length < 4300).toBe(true)
  })

  test('the oldest entries come first, and one is always taken', () => {
    const entries = ['aaaa', 'bbbb', 'cccc'].map((text) => ({ text }))
    expect(oldestThatFit(entries, 9).length).toBe(2)
    expect(oldestThatFit(entries, 1).length).toBe(1)
    expect(oldestThatFit(entries, 99).length).toBe(3)
  })

  test('a dream prefers what matches the focus, then the current and recent talk', () => {
    const now = Date.parse('2026-12-24T12:00:00Z')
    const talk = (text: string, hours: number) => ({ entries: [{ text, line: 1 }], steps: 1, chars: 100, lastAt: now - hours * 3_600_000 })
    expect(dreamScore(talk('about deploys', 900), 'deploys', false, now) > dreamScore(talk('else', 0), 'deploys', true, now)).toBe(true)
    expect(dreamScore(talk('x', 1), '', false, now) > dreamScore(talk('x', 100), '', false, now)).toBe(true)
  })

  test('the row quotes the first sentence of the report', () => {
    expect(headline('## Report\n\n1. **Summary**: Merged two `build` notes. More.\n', ['a.md'])).toBe('Merged two build notes.')
    for (const title of ['**Summary**', '### 1. Summary', '**1. Summary**', '**1. Summary.**'])
      expect(headline(`## Report\n\n${title}\nMerged two notes. More.`, [])).toBe('Merged two notes.')
    expect(headline('', ['a.md', 'b.md'])).toBe('Updated 2 memory files (a.md, b.md).')
  })

  test('flags take a value, with a space or an equals sign', () => {
    const { words, flags } = parseArgs('--recent 5 the --to=a.md focus --auto text', ['auto'])
    expect(words).toEqual(['the', 'focus', 'text'])
    expect([...flags]).toEqual([
      ['recent', '5'],
      ['to', 'a.md'],
      ['auto', ''],
    ])
  })
})
