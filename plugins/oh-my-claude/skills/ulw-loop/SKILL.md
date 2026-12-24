---
name: ulw-loop
description: "A goal-like loop that decomposes work into systematic, evidence-bound ultrawork steps. Use when the user wants a goal loop or durable, checkpointed execution."
argument-hint: "<goal>"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/ulw-loop.mjs" *)
metadata:
  short-description: Goal-like ultrawork loop for systematic decomposition
---

# ulw-loop

Use this skill when the user asks for `ulw-loop`, `ulw`, durable goal execution, evidence-led work, manual QA, or checkpointed long-running delivery.

This skill is compact by design: the run contract below is the whole bootstrap. `${CLAUDE_SKILL_DIR}/references/full-workflow.md` and `${CLAUDE_SKILL_DIR}/references/define-goal.md` carry the full doctrine; open a section only when the phase you are in needs it.

## Run contract

1. Create goals with the program below: `ulw-loop createGoals '{"brief":"..."}'`, one bullet of the brief per goal. Every run starts here, however small the task is. If the envelope reports `ULW_LOOP_PLAN_EXISTS_COMPLETE` (this session's aggregate is already complete), unrelated new work needs a fresh session; `"force":true` is only for deliberately overwriting completed evidence.
2. Register the aggregate objective from the returned handoff (`codexObjective`) with `create_goal`, shaped by `references/define-goal.md`. Goal creation is NEVER skipped.
3. Mirror every atomic step into the live `todo` checklist: one granular step per action, exactly one in_progress, transitions marked the instant they happen. Use the ultrawork directive’s Task resources and todo rules; read those sections of `${CLAUDE_PLUGIN_ROOT}/skills/ultrawork/SKILL.md` if absent from context.
4. Treat each goal as a phase: acquire it with `ulw-loop completeGoals`; create its own worktree off the integration base; dispatch its dependency-ordered lanes as ONE `Workflow` run of `oh-my-claude:run-dag` (read the mass-ulw skill first; ordering-free lanes, and every lane when `Workflow` is not available, stay a batch of `Agent` calls); verify every criterion with real-surface evidence; land the worktree on the integration base at `ulw-loop checkpoint '{"goalId":"<g>","status":"complete","evidence":"..."}'` per the repository's flow (direct merge or merged PR); define the next goal's run from what this one proved. The checkpoint of the last goal also needs `qualityGateJson`: follow "Final Quality Gate" in `references/full-workflow.md` before you call it. A refused checkpoint names what is missing: supply that and call it again. Tests alone never prove done. When a mass-ulw pointer accompanies this skill, this contract still owns goals, criteria, evidence, and checkpoints.
5. Stop when the goal's WHEN-TO-STOP line holds with evidence in hand.

When the injected ultrawork directive accompanies this skill, its goal/notepad/todo bootstrap is subsumed by this contract: the loop program owns goal state and the loop ledger is the notepad. Do not create a second one.

## The program: one command, one operation

Every ulw-loop operation is one Bash call of the bundled program. The two paths below are already filled in for this session:

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/ulw-loop.mjs" "${CLAUDE_SESSION_ID}" status
node "${CLAUDE_PLUGIN_ROOT}/scripts/ulw-loop.mjs" "${CLAUDE_SESSION_ID}" createGoals '{"brief":"<brief text>"}'
```

`ulw-loop <operation> '<json>'` in this skill, its references and the program's own answers is short for that full line. There is no `ulw-loop` command on PATH, so always type the full line.

Rules that keep it working:

- The arguments are one JSON object in single quotes. Write a single quote inside it as `\u0027`: `'{"evidence":"it\u0027s seen"}'`. With `-` in place of the object the program reads the JSON from standard input, but Claude Code asks the user about every such call.
- Every call prints one envelope, never a stack trace: `{ ok: true, operation, result, nextActions, warnings? }` or `{ ok: false, operation, error: { code, message, details? } }`, the second with exit code 1. `nextActions` are things to do next; `warnings` are facts to know (a driver objective that differs). Read `nextActions` before deciding the next step, and branch on `error.code`, not on the message text.
- The first argument is this session's id. Never pass another one. State lives under `${CLAUDE_PROJECT_DIR}/.oh-my-claude/ulw-loop/${CLAUDE_SESSION_ID}/`. Create the goals from that project folder. After that the program finds the state from a subfolder or a git worktree of the project too, and `status` shows the folder it bound as `result.binding`.
- The program cannot read this session's goal. Pass the `get_goal` answer as `codexGoalJson` when you want a checkpoint to compare it; without it the answer only reminds you to check the goal.

Operations (argument fields are exact):

| Operation | Args |
|---|---|
| `help` | none; `result.operations[]` carries `method` (the name to call), `args` (field -> type, `?` = optional), `description`, `mutating` — enough to recover every call below after a compaction |
| `status` | none; `result` carries `plan`, `summary`, `nextActions`, `evidenceRoot` (stable plan-level artifact dir), `currentAttemptDir` (moves with the active goal), `binding` (`cwd`, `sessionId`) |
| `createGoals` | `{ brief, codexGoalMode?, force?, validationBatchesJson? }` |
| `completeGoals` | `{ retryFailed? }` or none; acquires the next eligible goal or resumes the in-progress one |
| `criteria` | `{ goalId }` |
| `recordEvidence` | `{ goalId, criterionId, status: "pass" \| "fail" \| "blocked", evidence, notes?, artifacts? }`; every `artifacts` path must exist (resolved against the project folder, `ULW_LOOP_EVIDENCE_ARTIFACT_MISSING` otherwise) and is stored on the criterion and the ledger entry, repo-relative when inside the project |
| `checkpoint` | `{ goalId, status: "complete" \| "failed" \| "blocked", evidence, codexGoalJson?, qualityGateJson? }`, or `{ printTemplate: true, goalId? }` for the quality-gate template |
| `steer` | `{ kind, source: "finding", evidence, rationale, ...kind fields }`; kinds and their fields are in `references/full-workflow.md` |
| `addGoal` | `{ title, objective, successCriteria? }` with `successCriteria: [{ scenario, expectedEvidence, userModel?, essential? }]`; omit it and the three seeded placeholders name the exact `ulw-loop steer` call that replaces each one |
| `recordReviewBlockers` | `{ goalId, title, objective, evidence, codexGoalJson? }` |

A `...Json` field takes the object itself or its JSON text. `qualityGateJson` and `validationBatchesJson` also take the path of a file that holds it.

## Non-Negotiables

- Write loop state only through the program; it lives under `.oh-my-claude/ulw-loop/<session-id>/` and is never hand-edited. Mutations are serialized across processes by the session's `.state.lock`, so parallel `recordEvidence` calls from workers are safe.
- Register goals up front, shaped by `references/define-goal.md` (`createGoals`, then `create_goal` from the returned handoff), and mirror every atomic step into the live `todo` checklist: one ultra-granular step per action, exactly one in_progress, transitions marked the instant they happen.
- After any compaction or context loss, re-read brief + goals + ledger FIRST plus `ulw-loop status` (`help` lists every operation with its argument fields), confirm `result.binding.cwd` is the project folder, then resume; never re-plan from scratch.
- If `createGoals` answers `ULW_LOOP_PLAN_EXISTS_COMPLETE`, this session's aggregate is already done: start unrelated new work in a fresh session instead of steering or forcing the completed state. Use `"force":true` only to intentionally overwrite completed evidence.
- Every success criterion needs observable evidence from a real surface: a channel (terminal/TUI via the xterm.js web terminal, HTTP, browser, computer-use) or, for CLI- or data-shaped criteria, an auxiliary surface (CLI stdout, DB diff, parsed config dump).
- Evidence is bound to the tree it was captured at (`git rev-parse --short "HEAD^{tree}"`); it goes stale only when tracked content changes — a rebase or amend that keeps the tree identical keeps it valid. When the tree differs, re-run at the current HEAD and re-record, never relabel or regenerate. Record only after cleanup receipts exist.
- Delegate code edits, test writes, fixes, and QA execution to right-sized subagents through the `Agent` tool or through `Workflow` nodes when the phase's lanes carry ordering.
- Use `git` for git-tracked edits: inspect recent and touched-path commit history, then commit each verified work unit atomically in the repository's observed language, scope, and message style with only that unit's files staged. Never carry verified units into a later omnibus commit. Then push, open the PR, wait for CI and merge with the `github` skill.

## Team mode: decide it, do not default to it

Solo execution with parallel background `Agent` workers is the default: fan independent units out in one message, each routed to the `subagent_type` that fits it, with scopes cut so no two workers write the same files. A team (named background agents that you relay between) adds per-member briefing, shared-state, and relay overhead, so it must be paid for by the work's shape. Decide ONCE, when the plan's work units are known, and record the verdict plus its reason in the notepad.

Stand up a team when BOTH hold:

1. **The units' scopes overlap in a way you cannot cleanly cut.** They touch the same module, contract, or migration, so one unit's discovery changes what another should do. Fire-and-forget workers cannot exchange that mid-flight; teammates can, because the lead relays it.
2. **Running them at the same time actually finishes sooner.** The units are each substantial and none is merely waiting on another's output. Two units where the second only consumes the first's result are a sequence, not a team.

When the units are genuinely independent — separate files, no shared contract — spawn parallel background `Agent` workers instead and avoid the team coordination overhead entirely. When the work is one cohesive unit, keep it in this session — delegating only the code edits, test writes, fixes, and QA executions the rule above requires. Overlap alone is not enough: near-identical units that would collide on the same lines are faster done in sequence by one worker.

Under team mode, isolate and land per unit:

- **One git worktree per member**, never a shared checkout — concurrent members editing one working tree corrupt each other's diffs and evidence. Give each member its own branch off the base and its own worktree path. Apply the same resource rules when creating member worktrees.
- **Merge per work unit, as each unit is verified.** A member's unit lands when its own evidence is captured and its gates are green; it does not wait for the slowest sibling. Integrate each merged unit back into the base the others branch from, so overlapping members rebase onto real merged work rather than guessing at it.
- **Conflicts are the lead's job.** When two members' units touch the same lines, the lead decides the order they land and tells the later member what changed; members never resolve a sibling's conflict blind.

## Agent contract

Delegate with the `Agent` tool. Do not route delegation through external agent-protocol threads or another harness.

| Intent | Call |
| --- | --- |
| Spawn one worker | `Agent({ description, prompt, subagent_type, run_in_background: true })` |
| Fan out independent workers | one such call per worker, all in one message |
| Send context or correction | `SendMessage({ to, message })` when available (`to` is the agent ID that the `Agent` call returned), otherwise a new agent whose prompt carries the earlier result |
| Inspect one midpoint | read the evidence files the worker writes; its answer arrives by itself |
| Stop a runaway worker | `TaskStop({ task_id })` |
| Coordinate overlapping work | one background agent per member; relay between them with `SendMessage` |

Worker types: `oh-my-claude:quick`, `oh-my-claude:unspecified-low`, `oh-my-claude:unspecified-high`, `oh-my-claude:deep`, `oh-my-claude:visual-engineering`, `oh-my-claude:architect`, and `oh-my-claude:explore` for read-only search.

Every worker prompt starts with `TASK:` and names `DELIVERABLE`, `SCOPE`, `VERIFY`, and `STOP WHEN`. Put requested skills (`First invoke the Skill tool with oh-my-claude:<name>.`) and all required context inside `prompt`; children do not inherit interview context automatically. A worker that records evidence itself needs the full command line of the program in its prompt.

## Driver goal lifecycle

The session goal you create with `create_goal` is a DRIVER the loop instructs, never a gate. A checkpoint accepts an optional driver snapshot, records it verbatim, and never rejects on its status or objective; the advice comes back in `nextActions`. The snapshot is the `get_goal` answer you pass as `codexGoalJson`. If the driver was completed early, the advice tells you to `create_goal` again with the plan's objective verbatim - a completed goal is replaced, not reused. If the driver is paused, the advice tells you that it resumes when the user writes again. A different objective is a warning, not a refusal, and it is reported once: the first checkpoint under that driver records the objective in the plan (`acknowledgedDriverObjectives`) and later calls stay quiet. Without a snapshot the advice is to call `get_goal`, and `create_goal` only when there is no goal. That is the program's behavior only: the loop policy still treats a different active goal as a blocker — stop and surface the conflict (references/full-workflow.md, step 3).
