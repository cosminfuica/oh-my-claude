import { describe, expect, test } from 'claude-code/testing'
import { type Collapse, watchCollapse } from '../hooks/collapse'

function streamUntilCut(text: string, size = 7): (Collapse & { kept: string }) | undefined {
  const watch = watchCollapse()
  for (let i = 0; i < text.length; i += size) {
    const found = watch(text.slice(i, i + size))
    if (found !== undefined) return { ...found, kept: text.slice(0, found.keep) }
  }
  return undefined
}

const START = 'The parser reads the file and gives back a tree.\n\n'
const STEP = 'I will check the build output again and see whether the parser tests have passed this time.'
const LINE = '- Look at the log file of the server and of the worker again now'
const CELL = '<td>✓ (experimental, <a href="https://example.com/docs/mode#requirements">requirements apply</a>)</td>'
const BLOCK = '```ts\nexpect(result.exitCode).toBe(0)\nexpect(fetch).toHaveBeenCalledTimes(1)\n```'
const CARD = '<div class="card">\n  <img src="placeholder.png" alt="">\n  <h3>Product name</h3>\n  <p>Short text about it.</p>\n</div>'
const LICENSE = 'License: MIT, from the file LICENSE in its folder. Nothing was changed in it for this release.'
const VERSES = ['Morning', 'Harbour', 'Winter', 'Lantern', 'Orchard', 'River']
const REFRAIN = `Row, row, row your boat gently down the stream,
merrily, merrily, merrily, life is but a dream.`
const numbers = (count: number, line: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => line(i)).join('')

const permutations = (parts: string[]): string[] =>
  parts.length < 2 ? parts : parts.flatMap((one, i) => permutations(parts.toSpliced(i, 1)).map((rest) => `${one}, ${rest}`))
const WORDS = permutations(['ab', 'cd', 'ef', 'gh', 'ij']).map((order) => order.replaceAll(', ', ''))
const RETOLD = permutations([
  'both messages sent',
  'photos attached to them',
  'the reaction cleared',
  'captions linted',
  'task complete',
])

describe('a reply that is stuck', () => {
  const stuck: [string, string, string, string][] = [
    ['one character', '!'.repeat(9000), 'dominant scalar run U+21 repeated 4096 times', '!'],
    ['one emoji', '👍'.repeat(9000), 'dominant scalar run U+1f44d repeated 3584 times', '👍'],
    ['blank lines', '\n'.repeat(9000), 'whitespace flood of 5120 characters', ''],
    ['a word', 'foo '.repeat(3000), 'short-period recurrence with period 4 spanning 4096 scalars', 'foo '],
    ['a phrase', 'and then we wait, '.repeat(400), 'recurrence with period 18 spanning 4096', 'and then we wait, '],
    ['a line', `${LINE}\n`.repeat(200), 'line cycle with period 1 over 96 cycles', LINE],
    ['two lines', `${STEP}\nNone yet.\n`.repeat(200), 'line cycle with period 2 over 96', `${STEP}\nNone yet.`],
    ['a paragraph', `${STEP}\n\n`.repeat(99), '16 of the last 17 paragraphs restate an earlier', STEP],
    ['a block of code', `${CARD}\n\n`.repeat(99), 'paragraph repeated 53 times within one message (117 chars)', CARD],
  ]
  for (const [name, text, reason, kept] of stuck)
    test(name, () => {
      for (const size of [1, 7, 100_000]) {
        const found = streamUntilCut(START + text, size)
        expect(found?.reason).toContain(reason)
        expect(found?.kept.trimEnd()).toBe((START + kept).trimEnd())
      }
    })

  test('paragraphs that tell the same in other words', () => {
    const found = streamUntilCut(START + RETOLD.map((text) => `${text}.\n\n`).join(''))
    expect(found?.reason).toContain('of the last')
    expect(found?.reason).toContain('paragraphs restate an earlier paragraph of the same message')
  })
})

describe('a good answer that looks alike', () => {
  const good: Record<string, string> = {
    'a long table': `| Name | State |\n| --- | --- |\n${numbers(400, (i) => `| job ${i % 9} | ok | ${i} s |\n`)}`,
    'the same cell in a table row, eight times': `<tr>\n${`${CELL}\n`.repeat(8)}</tr>\n`,
    'a test file that repeats a block five times': `${BLOCK}\n\n`.repeat(5),
    'a page with twelve equal cards': `${CARD}\n\n`.repeat(12),
    'a page with a board of 81 fields': `<div class="board">\n${'  <input type="text" maxlength="1">\n'.repeat(81)}</div>\n`,
    'a written table of handlers': JSON.stringify(`{\n${'    Default_Handler,\n'.repeat(98)}};\n`),
    'a written list of nulls and one of falses': JSON.stringify(`${'    null,\n'.repeat(100)}[${'false, '.repeat(200)}]`),
    'a table to fill in': `| Item | Owner |\n| --- | --- |\n${'| TBD | TBD |\n'.repeat(60)}`,
    'a diff': numbers(200, (i) => `@@ -${i},3 +${i},3 @@\n-  const a${i} = one(${i})\n+  const a${i} = two(${i})\n`),
    'a log': numbers(300, (i) => `2026-12-24T12:00:${i} INFO worker ${i % 4}: request done in ${i * 3} ms\n`),
    'a git log': numbers(
      40,
      (i) => `commit ${'0123abc'.repeat(5)}\nAuthor: Ada <ada@example.com>\nDate: ${LINE}\n\n    Fix ${WORDS[i]}\n\n`,
    ),
    'test output': numbers(300, (i) => `ok ${i} - tests/part-${i}.test.ts (${i % 7}.${i}ms)\n`),
    'numbers and a matrix': `${'0, '.repeat(900)}\n${`${'0 '.repeat(40)}\n`.repeat(40)}`,
    'JSON on one line': numbers(300, (i) => `{"id":${i},"isOpen":${i % 5 === 0},"owner":null,"tags":[]},`),
    'numbers in a file that is written': JSON.stringify(`[\n${'          0,\n'.repeat(400)}]`),
    'a frame': `┌${'─'.repeat(900)}┐\n${`│${' '.repeat(60)}│\n`.repeat(12)}└${'─'.repeat(900)}┘\n`,
    'a drawing': numbers(60, (i) => `${' '.repeat(30 - (i % 30))}/${'\\'.repeat(i % 30)}\n`),
    'lines of one letter': `${'='.repeat(3000)}\n${'A'.repeat(3000)}\n`,
    'a poem with a refrain': numbers(
      12,
      (i) => `${VERSES[i % 6]} number ${'abcdefghijkl'[i]} walked slowly over the hill,\nand on.\n\n${REFRAIN}\n\n`,
    ),
    'a block for each package': numbers(
      40,
      (i) => `**pack-${String.fromCharCode(97 + (i % 26), 97 + (i >> 3))}**\n${LICENSE}\n\n`,
    ),
  }
  for (const [name, text] of Object.entries(good))
    test(name, () => {
      expect(streamUntilCut(START + text)).toBe(undefined)
    })
})
