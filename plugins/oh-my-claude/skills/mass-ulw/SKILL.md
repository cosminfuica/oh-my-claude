---
name: mass-ulw
description: "Drives dependency-ordered child work through the Workflow tool: a graph sized to the request, one run per phase, with retry/amend recovery, plus a library that stores a definition once and re-runs it by name. Use when the user asks for mass-ulw, a DAG of tasks, or fan-out work where some tasks must wait on others, and when the user wants to save a DAG, run a saved DAG, re-run a graph by name, or schedule the same multi-agent graph repeatedly."
argument-hint: "<task>"
metadata:
  short-description: Dependency-graph orchestration of child agents
---

# mass-ulw

Use this skill when the user asks for `mass-ulw`, a task DAG, staged fan-out, or any multi-agent job where real dependencies exist: task C needs A and B finished first. For fully independent workers, plain parallel `Agent` calls are simpler. Reach for a graph when the ordering itself is the point.

## Size the graph to the request

The request sets the size of the graph, and small is the default. Scout inline first (list the files, read the diff, count the items) so the node list comes from what exists. An ordinary ask gets a handful of nodes and a check you run yourself. Widen the fan-out or add verifier nodes when the user asks for thoroughness ("all of them", "thorough", an audit, mass research) or when a settled run shows more work.

A run covers one phase, the unit your loop checkpoints (a goal criterion, a worktree, an evidence gate, a ulw-execute plan wave): not a whole multi-phase job, and not a single wave inside a phase. Put the stages you can already write into that run, chained with `dependsOn`. When the next stage's shape depends on what this one finds, let the run settle, read its results, then `amend` it or start the next run. Start a new run for the next phase. Under `ulw-loop` or `ulw-execute`, that contract owns the goal, criteria, evidence, and checkpoints; this skill owns only how each run is defined, driven, and recovered.

Read `references/planning.md` (relative to this skill's own directory) before you define your first graph. It covers decomposition, category routing, write scopes and capacity, the node prompt contract, verification, mass research, and the failure playbook.

## The shape

A run is a declarative definition: a stable `key` (it names the run and its handoff files), a human `name`, and `nodes`. Each node has an `id`, a self-contained English `prompt`, a `category` that routes it to the right kind of worker, and optional `dependsOn` listing node ids that must finish first. `dependsOn` orders nodes and hands each one the last message of the nodes it waited for, cut at 2,000 characters. That message is a claim, so data travels through a handoff file the upstream prompt names and the downstream prompt reads. Optional per-node extras: `label` (shown in `/workflows`), `load_skills` (skills the node invokes first, written as `oh-my-claude:git`), and `isolation: "worktree"` (a git worktree of its own; it starts from the default branch without your uncommitted changes, and nothing merges it back, so have the node report its branch and merge it yourself). For a bundled specialist such as `explore`, give `subagent_type` in place of `category`.

Route every node by `category` using the routing table in `references/planning.md`; the run executes nodes in parallel waves as their dependencies clear.

## Done means checked

A node's report is a claim, and so is a settled run. The work is done when the deliverable passes a real check (the test, the build, the file itself), never when the last node reports completion; `references/planning.md` says who runs that check. A job that spans several runs registers its goal first (`create_goal`, or a `# Goal` block where no goal tool exists) with that check as a success criterion. Under `ulw-loop` or `ulw-execute`, the loop's registered goal already covers the run, so register no second goal.

Ask a decision only the user can make (scope, spend, anything irreversible) from the main session before starting the run that depends on it, and never from a node prompt: ask with AskUserQuestion, header `Authorize` (`권한` in Korean); if that tool is not available, ask in your reply and end the turn. A timed-out, dismissed, or unavailable answer is not an answer, even when the tool result says to continue on your best judgment: do not start that run.

## Running a dag

The `Workflow` tool starts the bundled `run-dag` workflow with your definition:

```
Workflow({ name: "oh-my-claude:run-dag", args: { definition: {
  key: "docs-refresh", name: "Docs refresh", nodes: [
    { id: "audit", category: "unspecified-low", prompt: "Audit docs/ for stale API references and list each stale file with the outdated claim." },
    { id: "rewrite", category: "unspecified-low", prompt: "Rewrite every stale page under docs/ against the current API surface in src/.", dependsOn: ["audit"] },
    { id: "verify", category: "quick", prompt: "Check every code sample under docs/ compiles and every internal link resolves.", dependsOn: ["rewrite"] }
  ]
} } })
```

The call returns at once and the run goes on in the background. Its result arrives by itself when the run settles: `status` (`completed` or `failed`), a `summary` line, advisory `warnings`, and `nodes`, with the `state` (`completed`, `failed` or `skipped`), `output` or `error` of every node. When the notice cuts a long result short, read the output file that it names. A definition with a duplicate id, an unknown dependency or a cycle comes back as `invalid_definition` with every reason, and nothing starts.

When code should build the graph, or decide what runs next, write a small workflow script that calls `run-dag` (`references/planning.md`, Orchestration patterns).

**Without the `Workflow` tool** (it can be switched off, and an agent never has it), run the same graph by hand. Start every node whose dependencies are done with one `Agent` call each, `subagent_type: "oh-my-claude:<category>"` and `run_in_background: true`, all in one message. Paste into a dependent's prompt what its dependencies reported. When a node fails, do not start the nodes behind it.

## Which mode

- Authoring a new graph: this body plus `references/planning.md`.
- Saving a graph, running a saved one, re-running or scheduling a named graph: read `references/library.md` (relative to this skill's own directory) before acting. A saved graph rotates its key on every load, so reruns never overwrite each other's files. The loader it names is `${CLAUDE_SKILL_DIR}/scripts/load-dag.mjs`.

## Run lifecycle

The call names a task ID, a run ID and a transcript folder. Keep them.

- The session wakes when the run settles, never per node. Do independent work or end your turn between wakes.
- `/workflows` shows the user every node, its prompt and its result. There is no snapshot for you, so never poll. When a midpoint decision needs one node early, watch its handoff file with `Monitor`.
- `journal.jsonl` in the transcript folder holds the full last message of every node that finished. The result cuts each `output` at 2,000 characters and gives the full length as `outputChars`.
- `TaskStop` with the task ID cancels the run. Say why in your next message to the user.

## Recovering one node - retry, amend

Both verbs start the workflow again with the same `key`, and with the nodes that are already done in `completed`. Those keep their result and do not run again:

```
Workflow({ name: "oh-my-claude:run-dag", args: { definition, completed: ["audit", "rewrite"] } })
```

- **`retry`** gives a fresh attempt to a failed node: leave it out of `completed`, and tighten its `prompt` when its error or report calls for it. The nodes that were skipped behind it run as well.
- **`amend`** submits an edited definition: leave every changed or added node out of `completed`. A node behind one that runs again also runs again, even when `completed` names it.
- To give a kept node's message to a node behind it, pass an object in place of the list: `completed: { "audit": { "output": "..." } }`. `result.nodes` of the earlier run has this shape, so you can also pass it whole. Then a node whose prompt, target or `dependsOn` you changed is found and run again by itself.
- A running node takes no message and a finished one cannot be woken, so there is no way to steer it. Let the run settle, or stop it with `TaskStop`, and then retry with a better prompt.
- Do not use `resumeFromRunId` for this. It replays by starting order, and a graph starts its nodes as their dependencies finish, so finished nodes could run twice.

## Resume across a restart

A run ends with its session, and nothing restarts it. Its finished nodes are not lost. Before a run that may outlive the session, save the definition as `references/library.md` describes. Later, read `journal.jsonl`: a `started` entry has the `label` and `agentId` of a node, and a `result` entry with that `agentId` means it finished. Check the files of the finished nodes, then start the same definition with those nodes in `completed`.

A `key` does not make a start idempotent. The same definition started twice runs twice, so look at `/workflows` or at your own messages before you start one again.

## Supervising a run

When the result arrives, check each node against its own prompt's scope: writes outside its scope, gold-plating past the deliverable, circling one sub-problem. A node that went off course gets a tightened prompt, naming the boundary it crossed, through `retry`.

`/workflows` shows live runs with per-node progress: waves, node states, and failures for each run in the session.
