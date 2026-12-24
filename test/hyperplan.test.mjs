import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { loadWorkflow } from './workflow.mjs'

const hyperplan = await loadWorkflow('hyperplan-debate')
const NAMES = ['skeptic', 'validator', 'researcher', 'architect', 'creative']
const EMPTY = { title: 'Login', constraints: [], decisions: [], risks: [], questions: [] }

/** A fake agent. `answers` replaces what `<member> <round>` says; the default is agreement with everything. */
function debate(answers = {}) {
  const calls = []
  const agent = async (prompt, { label, phase, agentType }) => {
    calls.push({ prompt, label, phase, agentType })
    const answer = answers[`${label.replace(' (again)', '')} ${phase}`]
    if (answer !== undefined) return typeof answer === 'function' ? answer(label) : answer
    if (phase === 'Round 1') return { findings: [1, 2, 3].map((number) => `${label} claim ${number}`) }
    if (phase === 'Round 2') return { attacks: [] }
    return phase === 'Round 3' ? { replies: [] } : EMPTY
  }
  return { agent, calls, of: (phase) => calls.filter((call) => call.phase === phase) }
}

test('three rounds keep what was not attacked, defended or refined, and sort only that', async () => {
  const attack = (member, finding) => ({ member, finding, verdict: 'ATTACK', reason: `weak ${member} ${finding}` })
  const { agent, calls, of } = debate({
    'validator Round 2': {
      attacks: [
        ...[1, 2, 3].map((finding) => attack('skeptic', finding)),
        attack('validator', 1),
        attack('creative', 1),
        attack('nobody', 1),
        { member: 'architect', finding: 1, verdict: 'STANDS', reason: 'solid' },
      ],
    },
    'skeptic Round 3': {
      replies: [
        { finding: 1, verdict: 'DEFEND', explanation: 'proof' },
        { finding: 2, verdict: 'REFINE', explanation: 'sharper' },
        { finding: 3, verdict: 'CONCEDE', explanation: 'fair' },
      ],
    },
    'distiller Distillation': {
      ...EMPTY,
      constraints: [{ constraint: 'Keep it small', survived: 'skeptic, defended' }],
      questions: [{ question: 'Which store?', contention: 'two views', unresolved: 'no data' }],
    },
  })
  const { members, bundle } = await hyperplan({ request: ' Plan the login ' }, agent)
  assert.deepEqual(members, NAMES)
  assert.deepEqual(
    calls.slice(0, 5).map(({ agentType }) => agentType),
    ['unspecified-low', 'unspecified-high', 'deep', 'unspecified-high', 'visual-engineering'].map(
      (category) => `oh-my-claude:${category}`,
    ),
  )
  assert.match(of('Round 1')[0].prompt, /<user-request>\nPlan the login\n<\/user-request>/)
  assert.match(of('Round 2')[0].prompt, /\[creative\]:\n1\. creative claim 1/)

  // Only the members under attack answer, each about its own findings.
  assert.deepEqual(of('Round 3').map(({ label }) => label), ['skeptic', 'creative'])
  assert.match(of('Round 3')[0].prompt, /skeptic's Finding #2: skeptic claim 2\n  - validator said: weak skeptic 2/)
  assert.doesNotMatch(of('Round 3')[0].prompt, /creative claim/)

  const [{ prompt }] = of('Distillation')
  assert.match(prompt, /validator ATTACK: weak skeptic 2\n  - skeptic REFINE: sharper/)
  assert.match(prompt, /architect claim 1\n  - validator STANDS: solid/)
  assert.doesNotMatch(prompt, /skeptic claim 3|creative claim 1/)
  assert.equal(
    bundle,
    `# Hyperplan Insight Bundle: Login

## Original User Request
Plan the login

## Hard Constraints (Survived Adversarial Review)
- Keep it small — skeptic, defended

## Decisions (Converged Through Debate)
- None

## Risks & Mitigations
- None

## Open Questions (Unresolved Debate)
- Which store? — two views — no data

## Adversarial Provenance
- skeptic findings that survived: 2
- validator findings that survived: 3
- researcher findings that survived: 3
- architect findings that survived: 3
- creative findings that survived: 2
- Total findings filtered out (conceded/destroyed): 2`,
  )
})

test('a member is asked twice, only the researcher may be missing, and silence is logged', async () => {
  const refuse = () => {
    throw new Error('disabled')
  }
  const { agent, of } = debate({
    'researcher Round 1': refuse,
    'creative Round 1': (label) => (label === 'creative' ? null : { findings: ['late'] }),
    'architect Round 2': null,
  })
  const logs = []
  const { members, bundle } = await hyperplan('Plan it', agent, (line) => logs.push(line))
  assert.deepEqual(members, ['skeptic', 'validator', 'architect', 'creative'])
  assert.doesNotMatch(bundle, /researcher/)
  assert.doesNotMatch(of('Round 2')[0].prompt, /researcher/)
  assert.deepEqual(logs, [
    'Round 1: no answer from researcher: disabled',
    'Round 2: no answer from architect: the agent was stopped or failed',
    '10 of 10 findings survived the debate',
  ])
  await assert.rejects(hyperplan('Plan it', debate({ 'skeptic Round 1': refuse }).agent), /skeptic: disabled/)
  await assert.rejects(hyperplan({}, debate().agent), /needs args.request/)
})

test('what a member could not defend because its agent died stays open', async () => {
  const { agent, of } = debate({
    'validator Round 2': { attacks: [{ member: 'skeptic', finding: 1, verdict: 'ATTACK', reason: 'weak' }] },
    'skeptic Round 3': null,
  })
  const { bundle } = await hyperplan('Plan it', agent)
  assert.match(of('Distillation')[0].prompt, /validator ATTACK: weak\n  - skeptic UNANSWERED: its agent stopped/)
  assert.match(bundle, /skeptic findings that survived: 3/)
})

test('the members speak the system prompts that the skill shows', async () => {
  const skill = await readFile(new URL('../plugins/oh-my-claude/skills/hyperplan/SKILL.md', import.meta.url), 'utf8')
  const shown = [...skill.matchAll(/\*\*System prompt\*\*:\n```\n([\s\S]*?)\n```/g)].map(([, prompt]) => prompt)
  const { agent, of } = debate()
  await hyperplan('Plan it', agent)
  assert.equal(shown.length, 5)
  of('Round 1').forEach(({ prompt }, at) => assert.ok(prompt.startsWith(`${shown[at]}\n\n`), NAMES[at]))
})
