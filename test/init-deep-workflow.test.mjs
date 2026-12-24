import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadWorkflow } from './workflow.mjs'

const plugin = new URL('../plugins/oh-my-claude/', import.meta.url)
const skill = readFileSync(new URL('skills/init-deep/SKILL.md', plugin), 'utf8')
const initDeep = await loadWorkflow('init-deep')

async function run(args, answer) {
  const calls = []
  const result = await initDeep(args, async (prompt, opts) => {
    calls.push({ label: opts.label, type: opts.agentType, prompt })
    return answer(opts.label, prompt, opts)
  })
  return { result, calls, labels: calls.map(({ label }) => label) }
}

const ARGS = {
  repo: '/r',
  chunks: [
    { id: 'c1', dirs: ['src/a', 'src/b'] },
    { id: 'c2', dirs: ['src/c'] },
    { id: 'c3', dirs: ['docs'] },
  ],
  subtrees: [
    { slug: 'src', paths: ['src'], chunks: ['c1', 'c2'] },
    { slug: 'docs', paths: ['./docs/'], chunks: ['c3'] },
  ],
}
const pass = (...paths) => ({ files: paths.map((path) => ({ path, verdict: 'PASS', reason: '' })) })
const good = (label) => (label === 'verify' ? pass('./AGENTS.md', '/r/src/AGENTS.md') : 'done')

test('scanners run before their writer, the root file after every writer, verify last', async () => {
  const { result, calls, labels } = await run(ARGS, good)
  assert.deepEqual(result, { verify: ['PASS AGENTS.md', 'PASS src/AGENTS.md'] })
  const at = (label) => labels.indexOf(label)
  assert.ok(at('write src') > at('scan c1') && at('write src') > at('scan c2') && at('write docs') > at('scan c3'))
  assert.deepEqual(labels.slice(-2), ['root-writer', 'verify'])
  assert.equal(labels.length, 7)
  assert.deepEqual(
    Object.fromEntries(calls.map(({ label, type }) => [label.split(' ')[0], type])),
    {
      scan: 'oh-my-claude:quick',
      write: 'oh-my-claude:unspecified-high',
      'root-writer': 'oh-my-claude:unspecified-high',
      verify: 'oh-my-claude:quick',
    },
  )
})

test('a failed file runs its own writer again, then root and verify', async () => {
  let checks = 0
  const { result, labels, calls } = await run(ARGS, (label) => {
    if (label !== 'verify') return 'done'
    if (checks++ > 0) return pass('AGENTS.md', 'src/AGENTS.md')
    return { files: [{ path: 'src/AGENTS.md', verdict: 'FAIL', reason: '91 lines' }] }
  })
  assert.deepEqual(labels.slice(7), ['write src', 'root-writer', 'verify'])
  assert.match(calls[7].prompt, /REPAIR: [\s\S]*- src\/AGENTS\.md: 91 lines$/)
  assert.doesNotMatch(calls[8].prompt, /REPAIR/)
  assert.deepEqual(result.verify, ['PASS AGENTS.md', 'PASS src/AGENTS.md'])
})

test('a defect of the root file goes to the root writer, and repairs stop after two rounds', async () => {
  const { result, labels, calls } = await run(ARGS, (label) =>
    label === 'verify' ? { files: [{ path: 'AGENTS.md', verdict: 'FAIL', reason: '12 lines' }] } : 'done',
  )
  assert.deepEqual(labels.slice(7), ['root-writer', 'verify', 'root-writer', 'verify'])
  assert.match(calls[7].prompt, /- AGENTS\.md: 12 lines$/)
  assert.deepEqual(result.verify, ['FAIL AGENTS.md: 12 lines'])
})

test('a lost scanner sends its writer to the code, a lost writer is repaired, a silent verify is no pass', async () => {
  let writes = 0
  const { result, calls } = await run(ARGS, (label) => {
    if (label === 'scan c2') throw new Error('stopped')
    if (label === 'write src' && writes++ === 0) return null
    return label === 'verify' ? { files: [] } : 'done'
  })
  const [first, second] = calls.filter(({ label }) => label === 'write src')
  assert.match(first.prompt, /NO REPORT for c2 \(src\/c\): read that code yourself\.$/)
  assert.match(second.prompt, /- src: writer src stopped$/)
  assert.deepEqual(result.verify, ['FAIL AGENTS.md: verify gave no verdict'])
})

test('wrong input starts no agent and names the problem', async () => {
  const cases = [
    [undefined, /repo must be the absolute path.*chunks must be a list.*subtrees must be a list/],
    [{ ...ARGS, repo: 'r' }, /repo must be/],
    [{ ...ARGS, chunks: [{ id: '../x', dirs: ['a'] }] }, /chunks must be/],
    [{ ...ARGS, chunks: [...ARGS.chunks, { id: 'c4', dirs: ['x'] }] }, /no subtree reads chunk c4/],
    [{ ...ARGS, chunks: [...ARGS.chunks, ARGS.chunks[0]] }, /must be unique/],
    [{ ...ARGS, subtrees: [...ARGS.subtrees, { slug: 'x', paths: ['lib'], chunks: ['c9'] }] }, /no chunk has the id c9/],
    [{ ...ARGS, subtrees: [...ARGS.subtrees, { slug: 'x', paths: ['src/a'], chunks: ['c1'] }] }, /x and src own src\/a/],
    [{ ...ARGS, subtrees: [{ slug: 'x', paths: ['../up'], chunks: ['c1', 'c2', 'c3'] }] }, /\.\.\/up is not in the/],
    [{ ...ARGS, chunks: Array.from({ length: 999 }, (_, i) => ({ id: `c${i + 1}`, dirs: ['d'] })) }, /too many nodes/],
  ]
  for (const [args, message] of cases) {
    const { result, calls } = await run(args, good)
    assert.match(result.error, message)
    assert.equal(calls.length, 0)
  }
})

test('the prompts are the ones the skill shows, for when no workflow runs', async () => {
  const { calls } = await run({ ...ARGS, maxDepth: 2 }, good)
  const template = (start, values) => {
    const block = skill.split('```\n').find((text) => text.startsWith(start))
    return Object.entries(values)
      .reduce((text, [name, value]) => text.replaceAll(`<${name}>`, value), block)
      .trimEnd()
  }
  const prompt = (wanted) => calls.find(({ label }) => label === wanted).prompt
  const repo = { 'repo-root': '/r' }
  assert.equal(prompt('scan c1'), template('TASK: Extract', { id: 'c1', dirs: 'src/a, src/b', ...repo }))
  const src = { path: 'src', ids: 'c1,c2', 'subtree-slug': 'src', 'max-depth': '2', ...repo }
  assert.equal(prompt('write src'), template('First invoke the Skill tool', src))
})
