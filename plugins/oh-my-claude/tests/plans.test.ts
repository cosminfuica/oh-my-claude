import { describe, expect, test } from 'claude-code/testing'
import { planChecklist } from '../hooks/plans'

const count = (...lines: string[]) => {
  const { completed, remaining, total, next } = planChecklist(lines.join('\n'))
  return [completed, remaining, total, next]
}

describe('plan checklist', () => {
  test('counts labelled rows of the two sections only', () => {
    expect(
      count(
        '# Plan',
        '- [ ] 9. outside',
        '## Todos',
        '- [x] 1. Read',
        '- [~] 2. Blocked',
        '- [ ] 3. Write',
        '  - [ ] 4. nested',
        '- [ ] no label',
        '### Acceptance',
        '- [ ] T5.1a - Check',
        '## Notes',
        '- [ ] 6. outside',
        '## Final verification wave ##',
        '- [X] F1. Review',
        '- [ ] 7. not a final label',
      ),
    ).toEqual([2, 2, 5, '3. Write'])
  })

  test('skips fenced rows, and a longer fence closes only on its own length', () => {
    expect(count('## TODOs', '````md', '- [ ] 1. a', '```', '- [ ] 2. b', '````', '- [ ] 3. c')).toEqual([
      0,
      1,
      1,
      '3. c',
    ])
  })

  test('falls back to every top-level checkbox when the sections hold none', () => {
    expect(count('## TODOs', 'none yet', '## Work', '* [ ] first', '- [x] second')).toEqual([1, 1, 2, 'first'])
    expect(count('- [] a', '-  [ X ] b', '- [~] c')).toEqual([1, 1, 3, 'a'])
    expect(count('## TODOs', 'none yet')).toEqual([0, 0, 0, undefined])
  })
})
