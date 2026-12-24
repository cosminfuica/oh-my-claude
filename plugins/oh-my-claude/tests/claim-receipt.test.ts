import type { On, SessionMessage } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'
import { classifyClaims } from '../hooks/claim-receipt/classify'
import { buildTimeline } from '../hooks/claim-receipt/evidence'
import { invokedKinds } from '../hooks/claim-receipt/invocations'
import { matchClaims } from '../hooks/claim-receipt/match'

const row = (role: 'user' | 'assistant', text: string): SessionMessage => ({ role, text, toolUses: [], uuid: text })

let calls = 0
function ran(tool: string, input: Record<string, unknown>, text: string, isError = false): SessionMessage[] {
  const id = `t${++calls}`
  return [
    { ...row('assistant', ''), toolUses: [{ tool_use_id: id, tool, input }] },
    { ...row('user', ''), uuid: `row-${tool}`, toolResults: [{ tool_use_id: id, text, isError }] },
  ]
}
const bash = (command: string, text: string, isError = false) => ran('Bash', { command }, text, isError)
const edit = (file_path: string) => ran('Edit', { file_path }, 'updated')
const pass = () => bash('npm test', ' Tests  12 passed (12)')
const fail = () => bash('npm test', 'Exit code 1\n Tests  1 failed | 11 passed (12)', true)

const verdict = (before: SessionMessage[], text: string) => matchClaims(buildTimeline(before), classifyClaims(text))[0]
const checks = (rows: SessionMessage[]) => buildTimeline(rows).checks.map(({ kind, outcome }) => `${kind} ${outcome}`)

describe('verdicts', () => {
  test('a claim needs a passing check of its kind after the last code edit', () => {
    const code = edit('/w/src/a.ts')
    expect(verdict(code, 'All tests pass.')?.reason).toBe('no-check')
    expect(verdict([...code, ...pass()], 'All tests pass.')?.status).toBe('supported')
    expect(verdict([...code, ...fail()], 'All tests pass.')?.reason).toBe('last-check-failed')
    expect(verdict([...pass(), ...fail()], 'All tests pass.')?.reason).toBe('last-check-failed')
    expect(verdict([...pass(), ...code], 'All tests pass.')?.invalidatedBy?.paths).toEqual(['/w/src/a.ts'])
    expect(verdict([...pass(), ...edit('/w/notes/RESULT.md')], 'All tests pass.')?.status).toBe('supported')
  })

  test('what the session cannot judge is unknown, and what the answer admits is no claim', () => {
    const code = edit('/w/src/a.ts')
    const status = (before: SessionMessage[], text: string) => verdict(before, text)?.status
    expect(status([...code, ...bash('tsc --noEmit', 'Found 0 errors')], 'All tests pass.')).toBe('unknown')
    expect(status(code, 'The rerun exited 0 with 343 passing.')).toBe('unknown')
    expect(status([...fail(), ...bash('npm test', 'running')], 'The rerun shows 343 pass, 0 fail.')).toBe('unknown')
    expect(status([], 'The parser works correctly.')).toBe('unknown')
    expect(status(code, 'The parser works correctly.')).toBe('unsupported')
    expect(status(code, 'I have not run the tests; they should pass.')).toBe('admitted')
    expect(verdict(code, 'Tests were not run.')).toBe(undefined)
  })

  test('looking at a file proves that something exists, and nothing else', () => {
    const read = ran('Read', { file_path: '/w/src/config.ts' }, 'flag')
    expect(verdict(read, 'That flag already exists in config.ts.')?.receipt?.kind).toBe('lookup')
    expect(verdict([], 'That flag already exists in config.ts.')?.status).toBe('unsupported')
    expect(verdict(fail(), 'That flag already exists in config.ts.')?.status).toBe('unknown')
    expect(verdict([...edit('/w/src/a.ts'), ...read], 'Done.')?.reason).toBe('no-check')
  })
})

test('evidence comes from commands that ran, not from mentions, refusals or a start in the background', () => {
  expect(checks(bash('echo npm test', 'npm test'))).toEqual([])
  expect(checks(bash('grep -rn vitest src/', 'a.ts: FAIL vitest'))).toEqual(['lookup passed'])
  expect(checks(bash('npm test', 'Permission to use Bash with command npm test has been denied.', true))).toEqual([
    'test unknown',
  ])
  expect(checks(ran('mcp__plugin_oh-my-claude_lsp__diagnostics', {}, 'No diagnostics found'))).toEqual(['lsp passed'])
  const started = bash('npm test', 'Command running in background with ID: b8dhlk7kw. Output is being written to: /x')
  const ended = (status: string, end: string) =>
    row(
      'user',
      `<task-notification>\n<task-id>b8dhlk7kw</task-id>\n<status>${status}</status>\n<summary>Background command "Look for 2 failed" ${end}</summary>\n</task-notification>`,
    )
  expect(checks([...started, ended('completed', 'completed (exit code 0)')])).toEqual(['test unknown', 'test passed'])
  expect(checks([...started, ended('failed', 'failed with exit code 3')])).toEqual(['test unknown', 'test failed'])
  expect(checks([...started, ended('killed', 'was stopped')])).toEqual(['test unknown'])
})

test('claims are found in English and Korean, outside quotes, code, conditions and negations', () => {
  const found = (text: string) =>
    classifyClaims(text).map(({ kind, strength, admitted }) => `${kind} ${admitted ? 'admitted' : strength}`)
  const cases: [string, string[]][] = [
    ['All tests pass.', ['test asserted']],
    ['No type errors.', ['typecheck asserted']],
    ['The build succeeds.', ['build asserted']],
    ['142/142 pass.', ['test asserted']],
    ['테스트 모두 통과했어요.', ['test asserted']],
    ['타입 에러 없음.', ['typecheck asserted']],
    ['This should pass now.', ['test hedged']],
    ['Tests should pass. I have not run them yet.', ['test admitted']],
    ['I fixed the parser.\nAll tests pass.\n빌드도 성공했어요.', ['test asserted', 'build asserted']],
    ['3 failed, 10 passed.', []],
    ["The build isn't green yet.", []],
    ['통과하지 못했어요.', []],
    ['Run `all tests pass` as the label.', []],
    ['```\n46 pass\n0 fail\n```', []],
    ['> All tests pass.', []],
    ['He wrote "all tests pass" in the PR.', []],
    ['그는 「빌드 성공」이라고 했어요.', []],
    ['[REPORT] all tests pass and the build succeeds.', []],
    ['If the suite passes, I send READY to the lead.', []],
    ['Once this is done we can merge.', []],
  ]
  for (const [text, claims] of cases) expect([text, found(text)]).toEqual([text, claims])
})

test('the program and its subcommand decide what a command line checks', () => {
  const cases: [string, string[]][] = [
    ['cd pkg && CI=1 timeout -k 10 300 bun test src', ['test']],
    ["bash -c 'bunx tsgo --noEmit -p x'", ['typecheck']],
    ['npx vitest run && pnpm run lint', ['test', 'lint']],
    ['python3 -m mypy src', ['typecheck']],
    ['uv run pytest tests/', ['test']],
    ['./scripts/qa/run.sh', ['run']],
    ['env -u FOO npm run build', ['build']],
    ["ssh -o BatchMode=yes -p 22 host 'cd w && bun test x'", ['test']],
    ['ssh host -- cargo clippy', ['lint']],
    ['for i in 1 2; do out=$(gh pr checks 213 2>/dev/null); done', ['test']],
    ["cat > run.sh <<'EOF'\nbun test x\nEOF", []],
    ["git commit -m \"$(cat <<'EOF'\nfix: it's (now) right\n\nnpm test\nEOF\n)\"", []],
    ['cat a.ts', ['lookup']],
    ['echo "$(npm test)"', ['test']],
    ['bash -c "cd $DIR && npm test"', ['test']],
    ['"$ROOT/node_modules/.bin/tsc" --noEmit', ['typecheck']],
    ['timeout --signal KILL 60 npm test', ['test']],
    ["uv run bash -c 'pytest -q'", ['test']],
    ['bash -x scripts/qa/run.sh', ['run']],
    ['cd web && \\\n  npm test', ['test']],
    ['checks=(npm test)', []],
    ['command -v vitest', []],
    ["echo hi # it's a note\nmake test", ['test']],
    ['git commit -m "fix lint and tsc"', []],
  ]
  for (const [command, kinds] of cases) expect([command, invokedKinds(command)]).toEqual([command, kinds])
})

const PROMPT = { text: 'go', wait: false, origin: { kind: 'composer' } } as const
const TURN = { turnId: 't', reason: 'answer', answer: 'All tests pass.', durationMs: 0, isAborted: false } as const
const SPAWN = {
  tool_use_id: 't',
  description: 'review',
  provider: { plugin: 'oh-my-claude', tier: 'user' },
  parentModel: 'claude-opus-5-6',
  background: false,
  fork: false,
} as const

function session(on: On, nudge: boolean) {
  const seen = { notes: [] as string[], shown: [] as string[], prompts: [] as string[], file: '' }
  mock.env(on, { HOME: '/home/me' })
  on('session.root', () => ({ value: '/w' }))
  on('session.id', () => ({ value: 's1' }))
  on('session.messages', () => ({ value: [...edit('/w/src/a.ts'), row('assistant', 'All tests pass.')] }))
  on('ui.log', ($, e) => {
    if (e.text.includes('claim-receipt')) seen.shown.push(e.text)
    return { value: undefined }
  })
  on('fs.stat', () => ({ deny: 'failed: ENOENT' }))
  on('fs.read', ($, e) => {
    if (e.path === '/w/.oh-my-claude/settings.jsonc') return { value: `{"claim_receipt":{"nudge":${nudge}}}` }
    return e.path.endsWith('.jsonl') && seen.file !== '' ? { value: seen.file } : { deny: 'ENOENT' }
  })
  on('fs.write', ($, e) => {
    if (e.path === '/home/me/.claude/oh-my-claude/claim-receipt/s1.jsonl') seen.file = e.text ?? ''
    return { value: undefined }
  })
  on('turn.complete', () => ({ text: '' }))
  on('session.compact', ($, e) => ({ messages: e.messages, summary: '', keptFrom: 0 }) as never)
  on('agent.spawn', ($, e) => {
    seen.prompts.push(e.prompt)
    return { model: 'm', agentId: 'a' }
  })
  on('prompt.submit', ($, e) => {
    seen.notes.push((e.context ?? []).find((text) => text.startsWith('<claim-receipt>')) ?? '')
    return { text: e.text }
  })
  const records = () => seen.file.trim().split('\n').filter(Boolean).map((line): unknown => JSON.parse(line))
  return { seen, records }
}

test('by default the verdict is recorded and nobody is told', async ($, on) => {
  const { seen, records } = session(on, false)
  await $.prompt.submit(PROMPT)
  await $.turn.complete(TURN)
  await $.turn.complete({ ...TURN, answer: 'Here is the summary you asked for.' })
  await $.turn.complete({ ...TURN, reason: 'aborted', isAborted: true })
  await $.turn.complete({ ...TURN, agentId: 'a1' })
  await $.agent.spawn({ ...SPAWN, subagentType: 'oh-my-claude:gate-reviewer', prompt: 'Review it.' })
  await $.prompt.submit(PROMPT)
  expect(records()).toEqual([
    {
      version: 1,
      answerEntryId: 'All tests pass.',
      epoch: 1,
      flagged: true,
      nudged: false,
      verdicts: [
        {
          claim: {
            kind: 'test',
            strength: 'asserted',
            admitted: false,
            reported: false,
            sentence: 'All tests pass.',
            rule: 'test.tests-pass',
          },
          status: 'unsupported',
          reason: 'no-check',
        },
      ],
    },
  ])
  expect(seen).toEqual({ notes: ['', ''], shown: [], prompts: ['Review it.'], file: seen.file })
})

test('with the nudge on, one note per prompt of a person, and the flags go to a gate reviewer', async ($, on) => {
  const { seen, records } = session(on, true)
  const review = (subagentType: string, prompt = 'Review it.') => $.agent.spawn({ ...SPAWN, subagentType, prompt })
  await $.prompt.submit(PROMPT)
  await $.turn.complete(TURN)
  await $.turn.complete(TURN)
  await review('oh-my-claude:explore')
  await review('oh-my-claude:gate-reviewer')
  await review('oh-my-claude:gate-reviewer', seen.prompts[1])
  await $.prompt.submit({ ...PROMPT, origin: { kind: 'plugin', name: 'oh-my-claude' } })
  await $.turn.complete(TURN)
  await $.prompt.submit(PROMPT)
  await review('oh-my-claude:gate-reviewer')
  await $.turn.complete(TURN)
  await $.session.compact({ trigger: 'auto', messages: [row('user', 'go')] })
  await $.turn.complete(TURN)
  const flag = '- "All tests pass.": no check ran before this claim'
  const note = [
    '<claim-receipt>',
    'Your last answer states results that no check result in this session supports:',
    flag,
    'Run the check and report its actual result, or say plainly that it was not verified. This is advisory and is shown once per user message.',
    '</claim-receipt>',
  ].join('\n')
  expect(seen.notes).toEqual(['', note, ''])
  expect(seen.shown).toEqual([note, note, note])
  expect(records().map((record) => (record as { nudged: boolean }).nudged)).toEqual([true, false, false, true, true])
  expect(seen.prompts[0]).toBe('Review it.')
  expect(seen.prompts[1]).toBe(
    `Review it.\n\n<claim-receipt-flags>\nThe parent session made these success claims without a supporting check result (claim-receipt). Treat each as unverified and reproduce it from the artifacts:\n${flag}\n${flag}\n</claim-receipt-flags>`,
  )
  expect(seen.prompts[2]).toBe(seen.prompts[1])
  expect(seen.prompts[3]).toBe('Review it.')
})
