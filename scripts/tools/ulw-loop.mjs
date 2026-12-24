const src = 'components/ulw-loop/src/'

export default {
  entry: 'packages/omo-codex/plugin/components/ulw-loop/src/sdk.ts',
  outfile: 'scripts/ulw-loop-engine.mjs',
  // The bundle runs on upstream's `omo-senpi` surface. The name stays, because the ledger stores it. What changes is
  // the text that tells the model which call to make. There, `ulw-loop` is the short form the skill defines.
  everywhere: [['.omo', '.oh-my-claude']],
  patches: [
    // Upstream prints a list as [object Object], so a refused checkpoint did not name the open criteria.
    [`${src}sdk/factory.ts`, '[key, String(value)]', '[key, String(value).includes("[object ") ? JSON.stringify(value) : String(value)]'],
    [`${src}plan-missing-recovery.ts`, `'agentToolkit.createGoals({ brief: "<brief>" })'`, `\`ulw-loop createGoals '{"brief":"<brief>"}'\``],
    [`${src}plan-missing-recovery.ts`, 'The SDK is bound to the current session;', 'The state belongs to one session;'],
    [
      `${src}status-next-actions.ts`,
      'agentToolkit.recordReviewBlockers({ goalId: "${goal.id}", title: "<title>", objective: "<objective>", evidence: "<verdict>" })',
      `ulw-loop recordReviewBlockers '{"goalId":"\${goal.id}","title":"<title>","objective":"<objective>","evidence":"<verdict>"}'`,
    ],
    [
      `${src}status-next-actions.ts`,
      'agentToolkit.recordEvidence({ goalId: "${active.id}", criterionId: "<id>", status: "pass", evidence: "<observable proof>" })',
      `ulw-loop recordEvidence '{"goalId":"\${active.id}","criterionId":"<id>","status":"pass","evidence":"<observable proof>"}'`,
    ],
    [
      `${src}status-next-actions.ts`,
      'agentToolkit.checkpoint({ goalId: "${active.id}", printTemplate: true })',
      `ulw-loop checkpoint '{"goalId":"\${active.id}","printTemplate":true}'`,
    ],
    [
      `${src}status-next-actions.ts`,
      'agentToolkit.checkpoint({ goalId: "${active.id}", status: "complete", evidence: "<proof>" })',
      `ulw-loop checkpoint '{"goalId":"\${active.id}","status":"complete","evidence":"<proof>"}'`,
    ],
    [`${src}status-next-actions.ts`, 'status().result.currentAttemptDir', 'the currentAttemptDir from status', 2],
    [
      `${src}plan-goal-factory.ts`,
      'agentToolkit.steer({ kind: "revise_criterion", source: "finding", goalId: "${goalId}", criterionId: "${id}", scenario, expectedEvidence, evidence, rationale })',
      `ulw-loop steer '{"kind":"revise_criterion","source":"finding","goalId":"\${goalId}","criterionId":"\${id}","scenario":"<scenario>","expectedEvidence":"<proof>","evidence":"<why>","rationale":"<why>"}'`,
    ],
    // Upstream forgets the surface when it appends a review blocker, so that goal named a command of another edition.
    [`${src}plan-goal-factory.ts`, 'options.surface ?? "lazycodex"', 'options.surface ?? "omo-senpi"'],
    [
      `${src}plan-crud.ts`,
      '"Start a new run under a fresh session id (a new senpi session) or call agentToolkit.createGoals({ brief, force: true }) to recreate."',
      `'Start a new run in a new Claude Code session or call \`ulw-loop createGoals \\'{"brief":"<brief>","force":true}\\'\` to recreate.'`,
    ],
    [`${src}plan-crud.ts`, 'pass --force to recreate it.', 'pass force: true to recreate it.'],
    [`${src}checkpoint.ts`, 'requires --quality-gate-json.', 'requires qualityGateJson.'],
    [`${src}validation-batch.ts`, '--validation-batch-json must be', 'validationBatchesJson must be'],
    [`${src}codex-goal-snapshot.ts`, '"/goal resume or raise the budget"', '"the goal is paused: it resumes when the user writes again"'],
    [
      `${src}state-lock.ts`,
      'If a JS eval kernel was interrupted while writing, wait for its lease to expire (${options.leaseMs ?? DEFAULT_LEASE_MS} ms) or restart the owning senpi process;',
      'Wait for its lease to expire (${options.leaseMs ?? DEFAULT_LEASE_MS} ms) and try again;',
    ],
    [`${src}quality-gate.ts`, 'omo-senpi gate has no codeReview lane.', 'The gate has no codeReview lane.', 2],
    // The reviewer is an agent here. Upstream's category names stay valid for gate files that already use them.
    [
      `${src}surface.ts`,
      'manualQa: ["main-session"],\n\t\tgateReview: [',
      `manualQa: ["main-session"],
\t\tgateReview: [
\t\t\t"oh-my-claude:gate-reviewer",
\t\t\t"oh-my-claude:unspecified-high",
\t\t\t"oh-my-claude:unspecified-low",`,
    ],
    [`${src}checkpoint-template.ts`, '? "category:deep"', '? "oh-my-claude:gate-reviewer"'],
    [`${src}checkpoint-template.ts`, '{"by":"category:deep"', '{"by":"oh-my-claude:gate-reviewer"'],
    [`${src}checkpoint-template.ts`, 'codex-goal-json', 'codexGoalJson', 2],
    // The reviewer names its report after the goal.
    [
      `${src}checkpoint-template.ts`,
      'gateTemplate(surface: UlwLoopToolkitSurface, base: string)',
      'gateTemplate(surface: UlwLoopToolkitSurface, base: string, goalId: string)',
    ],
    [
      `${src}checkpoint-template.ts`,
      'gateTemplate(surface, attemptDir)',
      'gateTemplate(surface, attemptDir, active?.id ?? "<replace:goal id>")',
    ],
    [`${src}checkpoint-template.ts`, 'artifactPath(base, "gate-review.md")', 'artifactPath(base, `${goalId}-gate-review.md`)'],
    [`${src}checkpoint-template.ts`, '<attemptDir>/gate-review.md', '<attemptDir>/<goalId>-gate-review.md'],
    [`${src}checkpoint-template.ts`, 'quality-gate-json', 'qualityGateJson'],
  ],
}
