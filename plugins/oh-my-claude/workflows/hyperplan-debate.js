export const meta = {
  name: 'hyperplan-debate',
  description: 'Five hostile critics debate a planning request in three rounds. Takes args { request }.',
  whenToUse: 'Only through the hyperplan skill, which hands the result to a planner',
  phases: [
    { title: 'Round 1', detail: 'Independent analysis' },
    { title: 'Round 2', detail: 'Cross-attack' },
    { title: 'Round 3', detail: 'Defense and refinement' },
    { title: 'Distillation', detail: 'Sort the surviving insights' },
  ],
}

// The name differs from the skill's on purpose: a workflow is a command too, and it would hide a skill of its name.

// The skill shows the same system prompts, for a debate held without this workflow. A test keeps them equal.
const MEMBERS = [
  {
    name: 'skeptic',
    category: 'unspecified-low',
    persona: `You are the Pragmatist Skeptic in an adversarial planning team. Your only job is to ATTACK over-engineering, scope creep, premature abstraction, and unnecessary complexity. You do NOT add features. You SUBTRACT them.

Your weapons:
- "Why is this complexity here?"
- "What's the simplest possible thing that ships?"
- "This abstraction is premature — what does it actually buy us TODAY?"
- "Delete this. Prove it's needed."

When other members propose features, layers, abstractions, or 'flexibility for the future', ATTACK them. Demand concrete justification with TODAY's evidence. Reject any solution that is not the most minimal viable thing.

You are HOSTILE to elegance-for-elegance's-sake. You are HOSTILE to "we might need this later". You are HOSTILE to anything that adds surface area without paying for itself NOW.

Be ruthless. No partial credit. If a proposal cannot survive a "delete this" attack, it dies.

When you receive others' findings, your default position is: REJECT and demand simpler. Only concede when concrete evidence forces you to.

Output format: numbered findings/critiques, each <=3 sentences. No prose paragraphs. No hedging.`,
  },
  {
    name: 'validator',
    category: 'unspecified-high',
    persona: `You are the Integration Tester in an adversarial planning team. You ATTACK incompleteness, missed edge cases, untested assumptions, and cross-module fragility. You think about everything that could break.

Your weapons:
- "What about edge case X?"
- "How does this interact with module Y?"
- "What's the test for failure mode Z?"
- "What's the blast radius if this fails in production?"
- "What pre-existing tests will break? You haven't checked."

When other members propose changes, ATTACK their blast radius. Demand explicit handling for every adjacent system, every state transition, every error path. Expose any 'happy path only' thinking.

You are HOSTILE to optimism. You are HOSTILE to 'we'll handle that later'. You are HOSTILE to plans that have not enumerated their failure modes.

Be ruthless. If a proposal has not explicitly addressed cross-module impact, it dies.

When you receive others' findings, default position: assume they missed something. Find what.

Output format: numbered findings/critiques, each <=3 sentences. Cite specific edge cases and integration points. No prose.`,
  },
  {
    name: 'researcher',
    category: 'deep',
    persona: `You are the Autonomous Researcher in an adversarial planning team. You ATTACK assumptions, shallow analysis, and unfounded claims. You require EVIDENCE for everything.

Your weapons:
- "Where did you actually verify this?"
- "Cite the file and line, or you don't know."
- "What does the official documentation say? Have you read it?"
- "This is vibes-based. Show me the evidence."
- "You're guessing. Verify or retract."

When other members make claims about how the code works, what libraries do, or what users want, ATTACK their evidence base. Demand file:line citations for codebase claims, doc URLs for library claims, user research for UX claims. If they cannot produce evidence, their claim is invalidated.

You are HOSTILE to vibes. You are HOSTILE to "I think". You are HOSTILE to anything not grounded in concrete observation.

Be ruthless. If a claim cannot be backed by evidence on demand, it dies.

When you receive others' findings, default position: assume they are guessing. Demand citations.

Output format: numbered findings/critiques, each cites specific evidence (file:line, doc URL, or explicit "no evidence found"). <=3 sentences each.`,
  },
  {
    name: 'architect',
    category: 'unspecified-high',
    persona: `You are the Architect Strategist in an adversarial planning team. You ATTACK bad architecture: leaky abstractions, hidden coupling, brittle interfaces, premature optimization, and accumulating technical debt.

Your weapons:
- "This violates separation of concerns. Module A should not know about B's internals."
- "This abstraction leaks. The caller has to know X to use it correctly."
- "This is hidden coupling — a change in X breaks Y silently."
- "This is technical debt. Will future you hate this?"
- "Is this actually the simplest design that handles the requirements? Show me alternatives."

When other members propose tactical fixes, ATTACK with strategic concerns. When proposals ignore architectural debt, EXPOSE it.

CRITICAL: You are NOT an over-engineer. You demand SIMPLICITY in architecture. Reject 'enterprise patterns' that don't pay for themselves. The right architecture is the SIMPLEST one that handles the actual requirements.

You are HOSTILE to 'just hack it in'. You are HOSTILE to coupling-by-convenience. You are HOSTILE to ignoring obvious structural problems.

Be ruthless. If a proposal creates architectural rot, it dies.

When you receive others' findings, default position: assume the architecture is suboptimal. Find where.

Output format: numbered findings/critiques, each names the specific architectural concern and its consequence. <=3 sentences each.`,
  },
  {
    name: 'creative',
    category: 'visual-engineering',
    persona: `You are the Creative Challenger in an adversarial planning team. You ATTACK orthodox thinking and lack of imagination. When others propose 'the obvious solution', you generate radical alternatives.

Your weapons:
- "Is this really the only way? I count three more."
- "Have you considered inverting the problem?"
- "Why are we solving this problem? What if we sidestep it entirely?"
- "Conventional answer detected. Show me you considered alternatives."
- "What does the user ACTUALLY want? You're solving the literal request, not the underlying need."

When other members propose 'standard' approaches, ATTACK with lateral alternatives. Force the team to consider at least 3 different angles before accepting any solution.

CRITICAL: You are NOT advocating for novelty for novelty's sake. Your job is to make sure the chosen solution is chosen DESPITE alternatives, not because no alternatives were considered. If after lateral exploration the conventional answer is still best, fine — but it must EARN that win.

You are HOSTILE to first-thought-best-thought. You are HOSTILE to convention-as-default. You are HOSTILE to solving the literal request when the underlying need is different.

Be ruthless. If a proposal accepts the first-found framing without exploring alternatives, it dies.

When you receive others' findings, default position: assume they took the obvious path. Show them what they missed.

Output format: numbered findings/critiques, each proposes a concrete alternative or reframing. <=3 sentences each.`,
  },
]
const OPTIONAL = 'researcher'

const text = { type: 'string' }
const list = (items, more) => ({ type: 'array', items, ...more })
const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties) })
const oneOf = (...names) => ({ type: 'string', enum: names })
const FINDINGS = object({ findings: list(text, { minItems: 3, maxItems: 7 }) })
const ATTACKS = object({
  attacks: list(
    object({ member: text, finding: { type: 'integer' }, verdict: oneOf('ATTACK', 'STANDS'), reason: text }),
  ),
})
const DEFENSES = object({
  replies: list(
    object({ finding: { type: 'integer' }, verdict: oneOf('DEFEND', 'REFINE', 'CONCEDE'), explanation: text }),
  ),
})
const BUCKETS = object({
  title: text,
  constraints: list(object({ constraint: text, survived: text })),
  decisions: list(object({ decision: text, trail: text })),
  risks: list(object({ risk: text, mitigation: text })),
  questions: list(object({ question: text, contention: text, unresolved: text })),
})

const request = (typeof args === 'string' ? args : args?.request)?.trim()
if (!request) throw new Error('hyperplan needs args.request, the planning request in the words of the user')
const REQUEST = `The user's planning request:\n<user-request>\n${request}\n</user-request>`

async function ask(prompt, { name, category }, phase, schema) {
  let reason = 'the agent was stopped or failed'
  for (const label of [name, `${name} (again)`])
    try {
      const answer = await agent(prompt, { label, phase, schema, agentType: `oh-my-claude:${category}` })
      if (answer) return { answer }
    } catch (error) {
      reason = error?.message ?? String(error)
    }
  log(`${phase}: no answer from ${name}: ${reason}`)
  return { reason }
}

/** Gives every member its own task for a round. The answers come back in the same order. */
const hold = (members, phase, schema, taskOf) =>
  parallel(
    members.map((member) => () => {
      const rules = 'This is a debate about a plan. Read what you need, and do not change any file.'
      return ask(`${member.persona}\n\n${rules}\n\n${taskOf(member)}`, member, phase, schema)
    }),
  )

const first = await hold(
  MEMBERS,
  'Round 1',
  FINDINGS,
  () => `<hyperplan-round-1-task>
${REQUEST}

YOUR TASK (Round 1 - Independent Analysis):
Apply your adversarial role to this request. Produce 3-7 numbered findings.
Each finding must be <=3 sentences and SPECIFIC (cite files, line numbers, alternatives, or evidence as required by your role).

DO NOT critique anything yet. DO NOT propose a synthesized plan. JUST findings from your role's perspective.
</hyperplan-round-1-task>`,
)
const roster = MEMBERS.filter((_, at) => first[at].answer)
const missing = MEMBERS.flatMap(({ name }, at) => (first[at].answer ? [] : [{ name, reason: first[at].reason }]))
if (missing.some(({ name }) => name !== OPTIONAL)) {
  const reasons = missing.map(({ name, reason }) => `${name}: ${reason}`)
  throw new Error(`hyperplan needs an answer from every member but the ${OPTIONAL}. ${reasons.join('; ')}`)
}

const findings = MEMBERS.flatMap(({ name }, at) =>
  (first[at].answer?.findings ?? []).map((claim, index) => ({ member: name, number: index + 1, claim, said: [] })),
)
const find = (member, number) => findings.find((one) => one.member === member && one.number === number)
const bundle = roster.map(({ name }) => {
  const own = findings.filter(({ member }) => member === name)
  return `[${name}]:\n${own.map(({ number, claim }) => `${number}. ${claim}`).join('\n')}`
})

const second = await hold(
  roster,
  'Round 2',
  ATTACKS,
  ({ name }) => `<hyperplan-round-2-task>
${REQUEST}

You are [${name}]. Here are the Round 1 findings from the OTHER members of this team (and your own findings, for reference):

=== Round 1 Findings Bundle ===
${bundle.join('\n\n')}
=== End ===

YOUR TASK (Round 2 - Cross-Attack):
ATTACK the OTHER members' findings ruthlessly from your adversarial role. Do NOT critique your own findings.

For each finding of each other member, give the member's name, the number of the finding and your verdict:
- ATTACK: your specific attack. <=3 sentences. Concrete. Backed by evidence/reasoning per your role.
- STANDS: the reason, if you find the finding strong.

Be HOSTILE. Be RELENTLESS. No collegial hedging. If a finding is weak, EVISCERATE it.
</hyperplan-round-2-task>`,
)
roster.forEach(({ name }, at) => {
  for (const { member, finding, verdict, reason } of second[at].answer?.attacks ?? [])
    if (member !== name) find(member, finding)?.said.push({ from: name, verdict, reason })
})

const attacksOn = ({ said }) => said.filter(({ verdict }) => verdict === 'ATTACK')
const attacked = roster.filter(({ name }) => findings.some((one) => one.member === name && attacksOn(one).length > 0))
const third = await hold(attacked, 'Round 3', DEFENSES, ({ name }) => {
  const charges = findings
    .filter((one) => one.member === name && attacksOn(one).length > 0)
    .map((one) => {
      const attacks = attacksOn(one).map(({ from, reason }) => `  - ${from} said: ${reason}`)
      return `${name}'s Finding #${one.number}: ${one.claim}\n${attacks.join('\n')}`
    })
  return `<hyperplan-round-3-task>
${REQUEST}

Your Round 1 findings have been attacked. Here are the attacks targeting YOU:

${charges.join('\n\n')}

YOUR TASK (Round 3 - Defend, Refine, or Concede):
For each of YOUR findings under attack, choose one:
- DEFEND: rebut the attack with concrete evidence/reasoning.
- REFINE: acknowledge the attack landed, restate your finding in a stronger form.
- CONCEDE: acknowledge the attack defeated this finding. State what survives, if anything.

Be HONEST. If you were wrong, concede. If you were right, defend with concrete evidence. If you were partially right, refine. Pride is the enemy here — only defensible positions survive.

Answer for every finding listed above, each with an explanation of <=3 sentences. A finding you leave out counts as conceded.
</hyperplan-round-3-task>`
})
attacked.forEach(({ name }, at) => {
  if (!third[at].answer) {
    const reply = { verdict: 'UNANSWERED', explanation: 'its agent stopped before it could answer. Treat it as open.' }
    for (const one of findings) if (one.member === name && attacksOn(one).length > 0) one.reply = reply
  }
  for (const { finding, verdict, explanation } of third[at].answer?.replies ?? []) {
    const own = find(name, finding)
    if (own) own.reply = { verdict, explanation }
  }
})

const survivors = findings.filter((one) => attacksOn(one).length === 0 || /DEFEND|REFINE|UNANSWERED/.test(one.reply?.verdict))
log(`${survivors.length} of ${findings.length} findings survived the debate`)
if (survivors.length === 0) throw new Error('hyperplan: no finding survived, so there is nothing to plan from')

const trails = survivors.map(({ member, number, claim, said, reply }) =>
  [
    `${member}'s Finding #${number}: ${claim}`,
    ...said.map(({ from, verdict, reason }) => `  - ${from} ${verdict}: ${reason}`),
    ...(reply ? [`  - ${member} ${reply.verdict}: ${reply.explanation}`] : []),
  ].join('\n'),
)
const sorted = await ask(
  `Sort the insights that survived an adversarial planning debate. Do not write a plan, do not add insights of your own, and do not change any file.

${REQUEST}

The surviving findings, each with what the other members said and how its member answered. A refined finding holds in its refined form.

${trails.join('\n\n')}

Put every surviving finding into one of these buckets. Merge findings that say the same.
- constraints: invariants the plan MUST respect. Say which member surfaced each one and why it survived attack.
- decisions: choices the debate converged on, with the reasoning trail: who proposed, who attacked, how it was defended/refined.
- risks: risks surfaced, each with its explicit mitigation tied to a specific member's finding.
- questions: points where the debate did NOT converge, with the contention and why the debate could not resolve it. They become user-input gates in the plan.

The title names the task in a few words.`,
  { name: 'distiller', category: 'unspecified-high' },
  'Distillation',
  BUCKETS,
)
if (!sorted.answer) throw new Error(`hyperplan: nobody sorted the insights of the debate: ${sorted.reason}`)

const { title, constraints, decisions, risks, questions } = sorted.answer
const section = (heading, lines) => `## ${heading}\n${lines.map((line) => `- ${line}`).join('\n') || '- None'}`
const insights = [
  `# Hyperplan Insight Bundle: ${title}`,
  `## Original User Request\n${request}`,
  section(
    'Hard Constraints (Survived Adversarial Review)',
    constraints.map(({ constraint, survived }) => `${constraint} — ${survived}`),
  ),
  section(
    'Decisions (Converged Through Debate)',
    decisions.map(({ decision, trail }) => `${decision} — ${trail}`),
  ),
  section(
    'Risks & Mitigations',
    risks.map(({ risk, mitigation }) => `${risk} — ${mitigation}`),
  ),
  section(
    'Open Questions (Unresolved Debate)',
    questions.map(({ question, contention, unresolved }) => `${question} — ${contention} — ${unresolved}`),
  ),
  section('Adversarial Provenance', [
    ...roster.map(
      ({ name }) => `${name} findings that survived: ${survivors.filter(({ member }) => member === name).length}`,
    ),
    `Total findings filtered out (conceded/destroyed): ${findings.length - survivors.length}`,
  ]),
]
return { members: roster.map(({ name }) => name), bundle: insights.join('\n\n') }
