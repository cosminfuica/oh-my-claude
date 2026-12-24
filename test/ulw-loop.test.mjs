import assert from 'node:assert/strict'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'

const PROGRAM = join(import.meta.dirname, '../plugins/oh-my-claude/scripts/ulw-loop.mjs')
const SESSION = '7f0c2d1e-1111-4222-8333-444455556666'
const STATE = `.oh-my-claude/ulw-loop/${SESSION}`

const root = realpathSync(mkdtempSync(join(tmpdir(), 'ulw-loop-')))
after(() => rmSync(root, { recursive: true }))
const project = () => mkdtempSync(join(root, 'project-'))

function call(cwd, operation, args, { session = SESSION, input } = {}) {
  const json = args === undefined ? [] : [typeof args === 'string' ? args : JSON.stringify(args)]
  const { stdout, stderr, status } = spawnSync(process.execPath, [PROGRAM, session, operation, ...json], {
    cwd,
    input,
    encoding: 'utf8',
  })
  assert.equal(stderr, '')
  const answer = JSON.parse(stdout)
  assert.equal(status, answer.ok ? 0 : 1)
  return answer
}

function done(cwd, operation, args) {
  const answer = call(cwd, operation, args)
  assert.equal(answer.ok, true, JSON.stringify(answer.error))
  // Every call the program suggests must exist here.
  for (const text of answer.nextActions) assert.doesNotMatch(text, /agentToolkit|omo|senpi|--[a-z]/)
  return answer
}

function refused(cwd, operation, args, code, message, options) {
  const { ok, error } = call(cwd, operation, args, options)
  assert.equal(ok, false)
  assert.equal(error.code, code)
  if (message instanceof RegExp) assert.match(error.message, message)
  else assert.equal(error.message, message)
  return error
}

const read = (cwd, path) => readFileSync(join(cwd, path), 'utf8')
const ledger = (cwd) =>
  read(cwd, `${STATE}/ledger.jsonl`)
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))

function pass(cwd, goalId) {
  for (const { id } of done(cwd, 'criteria', { goalId }).result.criteria)
    done(cwd, 'recordEvidence', { goalId, criterionId: id, status: 'pass', evidence: `saw ${id} work` })
}

function gate(folder, by) {
  const answered = { evidence: 'ran it by hand', status: 'passed' }
  return {
    manualQa: {
      ...answered,
      by: 'main-session',
      surfaceEvidence: [
        {
          id: 's1',
          criterionRef: 'C001',
          surface: 'cli',
          invocation: 'node a.mjs',
          verdict: 'passed',
          artifactRefs: ['a1'],
        },
      ],
      adversarialCases: [
        {
          id: 'x1',
          criterionRef: 'C002',
          scenario: 'empty input',
          expectedBehavior: 'exit code 2',
          verdict: 'passed',
          artifactRefs: ['a1'],
        },
      ],
      artifactRefs: [{ id: 'a1', kind: 'cli-transcript', description: 'transcript', path: `${folder}/run.txt` }],
    },
    gateReview: {
      by,
      recommendation: 'APPROVE',
      reportPath: `${folder}/gate-review.md`,
      evidence: 'approved',
      blockers: [],
    },
    iteration: { ...answered, fullRerun: true, rerunCommands: ['node --test'] },
    criteriaCoverage: {
      totalCriteria: 6,
      passCount: 6,
      originalIntent: 'ship a and b',
      desiredOutcome: 'both work',
      userOutcomeReview: 'both seen working',
      adversarialClassesCovered: ['malformed_input'],
    },
  }
}

test('a whole loop: goals, steering, evidence, checkpoints and the final gate', () => {
  const cwd = project()
  const created = done(cwd, 'createGoals', { brief: '- ship a\n- ship b' })
  assert.equal(created.operation, 'create-goals')
  assert.deepEqual(
    created.result.goals.map(({ id }) => id),
    ['G001-ship-a', 'G002-ship-b'],
  )
  assert.equal(
    created.result.codexObjective,
    `Complete the durable ulw-loop plan in ${STATE}/goals.json, including later accepted/appended stories, under the original brief constraints; use ${STATE}/ledger.jsonl as the audit trail.`,
  )
  assert.match(
    created.result.goals[0].successCriteria[0].expectedEvidence,
    /^Replace via ulw-loop steer '\{"kind":"revise_criterion"/,
  )
  assert.equal(read(cwd, `${STATE}/brief.md`), '- ship a\n- ship b\n')
  assert.equal(JSON.parse(read(cwd, `${STATE}/goals.json`)).version, 1)
  assert.equal(read(cwd, '.oh-my-claude/evidence/.gitignore'), '*\n')

  // Starting. A second start resumes the same goal.
  const started = done(cwd, 'completeGoals').result
  assert.deepEqual([started.goal.id, started.goal.attempt, started.resumed], ['G001-ship-a', 1, false])
  assert.equal(done(cwd, 'complete-goals', {}).result.resumed, true)

  const goalId = 'G001-ship-a'
  const status = done(cwd, 'status')
  assert.equal(status.result.currentAttemptDir, `.oh-my-claude/evidence/ulw/${SESSION}/${goalId}/a1`)
  assert.deepEqual(status.result.binding, { cwd, sessionId: SESSION })
  assert.equal(
    status.nextActions[0],
    `${goalId} has 3 unresolved criterion(s) (C001, C002, C003): record proof with \`ulw-loop recordEvidence '{"goalId":"${goalId}","criterionId":"<id>","status":"pass","evidence":"<observable proof>"}'\`.`,
  )

  // Steering: accepted, then the same key again, then without evidence.
  const steer = {
    kind: 'revise_criterion',
    source: 'finding',
    goalId,
    criterionId: 'C001',
    scenario: 'node a.mjs prints ok',
    expectedEvidence: 'run.txt',
    evidence: 'a.mjs is the entry',
    rationale: 'it is what the user runs',
    idempotencyKey: 'k1',
  }
  assert.equal(done(cwd, 'steer', steer).result.accepted, true)
  const again = done(cwd, 'steer', steer).result
  assert.deepEqual([again.accepted, again.deduped], [true, true])
  const rejected = done(cwd, 'steer', {
    kind: 'annotate_ledger',
    source: 'finding',
    rationale: 'skip the tests',
  }).result
  assert.equal(rejected.accepted, false)
  assert.deepEqual(rejected.rejectedReasons, ['missing evidence', 'weakened completion'])
  assert.deepEqual(
    ledger(cwd).map(({ kind }) => kind),
    ['plan_created', 'goal_started', 'criteria_revised', 'steering_rejected'],
  )
  assert.equal(done(cwd, 'criteria', { goalId }).result.criteria[0].scenario, 'node a.mjs prints ok')

  // Evidence, from standard input too, and the first checkpoint.
  const unproven = refused(
    cwd,
    'checkpoint',
    { goalId, status: 'complete', evidence: 'done' },
    'ulw_loop_criteria_not_all_pass',
    `Goal ${goalId} has unresolved essential success criteria.`,
  )
  assert.equal(unproven.details.goalId, goalId)
  assert.deepEqual(JSON.parse(unproven.details.unresolved).map(({ id }) => id), ['C001', 'C002'])
  writeFileSync(join(cwd, 'proof.txt'), 'ok\n')
  const evidence = { goalId, criterionId: 'C001', status: 'pass', evidence: "it's ok", artifacts: ['proof.txt'] }
  const recorded = call(cwd, 'record-evidence', '-', { input: JSON.stringify(evidence) })
  assert.deepEqual(recorded.result.criterion.artifacts, ['proof.txt'])
  assert.equal(recorded.result.criterion.capturedEvidence, "it's ok")
  pass(cwd, goalId)
  const closed = done(cwd, 'checkpoint', { goalId, status: 'complete', evidence: 'a works' })
  assert.equal(closed.result.goal.status, 'complete')
  assert.match(closed.nextActions[0], /^call get_goal; if none, create_goal with codexObjective "Complete the durable/)

  // The final goal: no gate, a poor gate, an unknown reviewer, then a good one.
  const last = done(cwd, 'completeGoals').result.goal.id
  pass(cwd, last)
  assert.match(done(cwd, 'status').nextActions[0], /passes every criterion and is the final story/)
  const template = done(cwd, 'checkpoint', { printTemplate: true, goalId: last }).result
  assert.equal(template.qualityGateTemplate.gateReview.by, 'oh-my-claude:gate-reviewer')
  // agents/gate-reviewer.md writes its report under this name.
  assert.equal(template.qualityGateTemplate.gateReview.reportPath, `${template.attemptDir}/${last}-gate-review.md`)
  assert.equal(template.qualityGateTemplate.manualQa.by, 'main-session')
  const finish = { goalId: last, status: 'complete', evidence: 'b works' }
  refused(
    cwd,
    'checkpoint',
    finish,
    'ULW_LOOP_QUALITY_GATE_INVALID',
    /^Final quality gate has 25\+ validation defects:\n- /,
  )
  refused(
    cwd,
    'checkpoint',
    { ...finish, qualityGateJson: template.qualityGateTemplate },
    'ULW_LOOP_QUALITY_GATE_INVALID',
    /placeholder|replace/i,
  )
  mkdirSync(join(cwd, template.attemptDir), { recursive: true })
  for (const file of ['run.txt', 'gate-review.md']) writeFileSync(join(cwd, template.attemptDir, file), 'APPROVE\n')
  refused(
    cwd,
    'checkpoint',
    { ...finish, qualityGateJson: gate(template.attemptDir, 'me') },
    'ULW_LOOP_QUALITY_GATE_INVALID',
    /gateReview\.by must be one of oh-my-claude:gate-reviewer, oh-my-claude:unspecified-high, .*category:deep/,
  )
  writeFileSync(join(cwd, 'gate.json'), JSON.stringify(gate(template.attemptDir, 'oh-my-claude:gate-reviewer')))
  const finished = done(cwd, 'checkpoint', { ...finish, qualityGateJson: 'gate.json' })
  assert.equal(finished.result.aggregateCompletion.status, 'complete')
  assert.ok(finished.nextActions.includes('aggregate complete: now update_goal({status:"complete"})'))
  assert.equal(ledger(cwd).at(-1).kind, 'aggregate_completed')
  assert.equal(done(cwd, 'completeGoals').result.done, true)
  const { summary } = done(cwd, 'status').result
  assert.deepEqual([summary.complete, summary.criteria.pass], [2, 6])

  refused(
    cwd,
    'createGoals',
    { brief: 'more' },
    'ULW_LOOP_PLAN_EXISTS_COMPLETE',
    /^Existing ulw-loop aggregate is already complete at /,
  )
  assert.equal(done(cwd, 'createGoals', { brief: 'more', force: true }).result.goals[0].id, 'G001-more')
})

test('a refused reviewer verdict blocks the final goal and appends one that names a call that exists', () => {
  const cwd = project()
  done(cwd, 'createGoals', { brief: 'ship a' })
  const goalId = done(cwd, 'completeGoals').result.goal.id
  const { result } = done(cwd, 'recordReviewBlockers', {
    goalId,
    title: 'Fix',
    objective: 'Fix the race',
    evidence: 'REJECT',
  })
  assert.deepEqual([result.blockedGoal.status, result.newGoal.id], ['review_blocked', 'G002'])
  assert.match(result.newGoal.successCriteria[0].expectedEvidence, /^Replace via ulw-loop steer /)
})

test('the third identical authorization blocker needs the user', () => {
  const cwd = project()
  done(cwd, 'createGoals', { brief: '- a\n- b\n- c\n- d' })
  const block = () => {
    const goalId = done(cwd, 'completeGoals').result.goal.id
    return done(cwd, 'checkpoint', { goalId, status: 'blocked', evidence: 'API token is missing, 401 unauthorized' })
      .result.goal
  }
  assert.deepEqual(
    [block(), block(), block()].map(({ status }) => status),
    ['blocked', 'blocked', 'needs_user_decision'],
  )
})

test('every kind of wrong input is refused with its code, and nothing is written', () => {
  const cwd = project()
  const missing = refused(
    cwd,
    'status',
    undefined,
    'ULW_LOOP_PLAN_MISSING',
    `No ulw-loop plan found at ${STATE}/goals.json.\nRecovery: bootstrap the plan with \`ulw-loop createGoals '{"brief":"<brief>"}'\`.`,
  )
  assert.equal(missing.details, undefined)
  refused(
    cwd,
    'status',
    undefined,
    'ULW_LOOP_SESSION_ID_REQUIRED',
    'ULW_LOOP_SESSION_ID_REQUIRED: sessionId is required.',
    { session: '' },
  )
  refused(
    cwd,
    'status',
    undefined,
    'ULW_LOOP_SESSION_ID_INVALID',
    'ULW_LOOP_SESSION_ID_INVALID: sessionId normalizes to null.',
    { session: '../x' },
  )
  refused(cwd, 'finish', undefined, 'ULW_LOOP_OPERATION_UNKNOWN', 'Unknown operation: finish')
  refused(cwd, 'createGoals', '{', 'ULW_LOOP_JSON_INPUT_INVALID', /^Invalid JSON input: /)
  refused(cwd, 'createGoals', '["x"]', 'ULW_LOOP_JSON_INPUT_INVALID', 'Invalid JSON input: expected an object')
  refused(cwd, 'createGoals', {}, 'ULW_LOOP_ARGUMENT_MISSING', 'Missing brief.')
  refused(
    cwd,
    'createGoals',
    { brief: 'x', mode: 'per_story' },
    'ULW_LOOP_ARGUMENT_INVALID',
    'Unknown field mode; expected brief, codexGoalMode, force, validationBatchesJson.',
  )
  refused(
    cwd,
    'createGoals',
    { brief: 'x', force: 'no' },
    'ULW_LOOP_ARGUMENT_INVALID',
    'Invalid force; expected boolean.',
  )
  refused(
    cwd,
    'createGoals',
    { brief: 'x', codexGoalMode: 'all' },
    'ULW_LOOP_CODEX_GOAL_MODE_INVALID',
    'Invalid codexGoalMode; expected one of aggregate, per_story.',
  )
  assert.equal(existsSync(join(cwd, '.oh-my-claude')), false)

  done(cwd, 'createGoals', { brief: 'ship a' })
  const goalId = done(cwd, 'completeGoals').result.goal.id
  const before = read(cwd, `${STATE}/goals.json`)
  const proof = { goalId, criterionId: 'C001', status: 'pass', evidence: 'seen' }
  refused(
    cwd,
    'createGoals',
    { brief: 'x' },
    'ULW_LOOP_PLAN_EXISTS',
    `Refusing to overwrite existing ${STATE}/goals.json; pass force: true to recreate it.`,
  )
  refused(cwd, 'criteria', { goalId: 'G9' }, 'ULW_LOOP_GOAL_NOT_FOUND', 'Unknown ulw-loop id: G9.')
  refused(
    cwd,
    'recordEvidence',
    { ...proof, criterionId: 'C9' },
    'ULW_LOOP_CRITERION_NOT_FOUND',
    'Success criterion not found: C9.',
  )
  refused(
    cwd,
    'recordEvidence',
    { ...proof, evidence: ' ' },
    'ULW_LOOP_EVIDENCE_REQUIRED',
    'Evidence must be a non-empty string.',
  )
  refused(
    cwd,
    'recordEvidence',
    { ...proof, status: 'done' },
    'ULW_LOOP_CRITERION_STATUS_INVALID',
    'Invalid status; expected one of pass, fail, blocked.',
  )
  refused(
    cwd,
    'recordEvidence',
    { ...proof, artifacts: ['no.txt'] },
    'ULW_LOOP_EVIDENCE_ARTIFACT_MISSING',
    `Evidence artifact does not exist: no.txt (resolved to ${join(cwd, 'no.txt')}).`,
  )
  refused(
    cwd,
    'recordEvidence',
    { ...proof, artifacts: 'no.txt' },
    'ULW_LOOP_ARGUMENT_INVALID',
    'Invalid artifacts; expected string[].',
  )
  refused(
    cwd,
    'checkpoint',
    { goalId, status: 'done', evidence: 'x' },
    'ULW_LOOP_STATUS_INVALID',
    'Invalid status; expected one of complete, failed, blocked.',
  )
  refused(
    cwd,
    'addGoal',
    { title: 't', objective: 'o', successCriteria: [{}] },
    'ULW_LOOP_ARGUMENT_INVALID',
    'Invalid successCriteria: entry 1 needs a non-empty scenario.',
  )
  assert.equal(read(cwd, `${STATE}/goals.json`), before)

  const other = refused(
    cwd,
    'status',
    undefined,
    'ULW_LOOP_PLAN_MISSING',
    /The state belongs to one session; resume the owning session to target its plan\.$/,
    { session: 'other' },
  )
  assert.equal(other.details.existingSessionIds, SESSION)
})

test('help needs no session and lists every operation', () => {
  const answer = JSON.parse(execFileSync(process.execPath, [PROGRAM], { encoding: 'utf8' }))
  assert.deepEqual(
    answer.result.operations.map(({ name }) => name),
    [
      'help',
      'create-goals',
      'status',
      'complete-goals',
      'checkpoint',
      'steer',
      'add-goal',
      'criteria',
      'record-evidence',
      'record-review-blockers',
    ],
  )
  assert.ok(answer.result.usage.command.includes(PROGRAM))
})

test('workers in subfolders and git worktrees write to the same loop, also at the same time', async () => {
  const cwd = join(project(), 'repo')
  mkdirSync(join(cwd, 'src'), { recursive: true })
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'ignore' })
  git('init')
  git('commit', '--allow-empty', '-m', 'first')
  const worktree = join(dirname(cwd), 'repo-wt')
  git('worktree', 'add', worktree)
  done(cwd, 'createGoals', { brief: 'ship a' })
  const goalId = done(cwd, 'completeGoals').result.goal.id
  const record = (folder, criterionId) =>
    new Promise((resolve, reject) => {
      const json = JSON.stringify({ goalId, criterionId, status: 'pass', evidence: `from ${folder}` })
      execFile(process.execPath, [PROGRAM, SESSION, 'recordEvidence', json], { cwd: folder }, (error) =>
        error ? reject(error) : resolve(),
      )
    })
  await Promise.all([record(cwd, 'C001'), record(join(cwd, 'src'), 'C002'), record(worktree, 'C003')])
  assert.equal(done(cwd, 'status').result.summary.criteria.pass, 3)
  assert.equal(ledger(cwd).filter(({ kind }) => kind === 'evidence_captured').length, 3)
  assert.equal(existsSync(join(worktree, '.oh-my-claude')), false)
})
