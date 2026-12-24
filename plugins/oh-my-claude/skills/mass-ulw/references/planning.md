---
name: mass-ulw
description: Planning reference for the mass-ulw skill. Covers sizing and decomposition, category routing, write scopes and the capacity model, orchestration patterns, dag-or-team selection, mass research, the node prompt contract, verification, and the failure playbook.
metadata:
  short-description: How to plan a dag - sizing, categories, node prompts, verification
---

# mass-ulw planning reference

Before you start a run, say the plan in a few lines: the nodes and the file each one writes, a reason for every category above `quick`, and the check that will prove the deliverable. When results change the picture, replan out loud instead of drifting node by node.

## Sizing and decomposition

**Scale to the ask.** "Look into X" or "fix these" gets a few nodes and a check you run yourself. "Thorough", "all of them", an audit, or mass research gets a wider fan-out and one of the heavier verification patterns below. When unsure, start small: a settled run shows whether more is needed, and `amend` adds it without redoing what finished.

**One node per independent piece.** Trace each node to a part of the request that can succeed or fail on its own, and invent no parts the request does not have. Parallel `quick` nodes beat one big node when the work divides into pieces with disjoint write scopes that can each be checked alone. Keep work in one node when the pieces would share a write scope you cannot untangle, when it is one coherent judgment that needs the whole problem in view (a design decision, a root-cause diagnosis), or when briefing a piece would cost more than doing it. Two unordered nodes are not a dag: use plain parallel `Agent` calls.

**One node owns one deliverable end to end:** the change and its proof. A node that only writes code and a node that only tests it serialize on the same files and double the coordination cost.

**Chain per item; hold a wave only for cross-item work.** When item i's next stage needs only item i's result, chain `a-i -> b-i` so each item moves on the moment it is ready and a slow item delays only itself. Make a stage wait for a whole wave only when it needs every result together: dedup or merge across the set, an early exit when nothing was found, a comparison between items. One fan-in node then carries n + m edges instead of n x m.

**Fan in through files.** A fan-in or synthesis node reads the bounded report each producer wrote, never N raw outputs, and starts cheap (`quick` or `unspecified-low`) unless the merge itself needs judgment.

**Mass harvests shard items into nodes.** When a scan must cover thousands of files or sources, each `quick` node owns a batch of ~50-200 items and writes ONE bounded file report (<= 5k tokens), so `N_nodes = ceil(total_items / items_per_node)`.

## Category routing

`category` routes the node to a model and a worker profile. Start every node at `quick` and climb only as far as the work's difficulty demands, with a one-line reason you could say out loud ("touches six files across three packages"):

1. **`quick`** - the default: mechanical, single-file, or pattern-following work.
2. **`unspecified-low`** - small but not mechanical: a few files, or a judgment call a template cannot make.
3. **`unspecified-high`** - a standard multi-file feature or fix with real integration surface.

Specialty categories are chosen by the kind of work, never by difficulty:

| Category | Route a node here when |
| --- | --- |
| `visual-engineering` | Frontend, UI, styling, animation. |
| `unspecified-low` | Docs, prose, technical writing. |
| `quick` | Git operations with the `git` skill. |
| `deep` | Hairy debugging or cross-module reasoning a ladder rung could not hold, where the mechanism must be traced before it changes. |
| `architect` | System design or a decision that cuts across several modules. |

A graph whose every node is `deep` pays the most expensive worker for mechanical lanes.

## Write scopes and capacity

- **`dependsOn` orders; files carry the data.** B gets the last message of A, but as a claim cut at 2,000 characters. So when B needs what A found, A's prompt names the absolute path it writes (for example `<session-dir>/waves/<run-key>/<node-id>.md`, pasted, never a variable the node cannot resolve) and B's prompt names the same path to read. The edge guarantees A finished, not that it wrote the file, so B's prompt treats a missing file as FAIL. Add the edge only when B consumes what A writes or says; a fact you already know goes into B's prompt with no edge.
- **Disjoint write scopes or serialize.** No two nodes that can run in parallel may edit the same file: chain them with `dependsOn` or merge them into one node, and declare each node's read/write scope inside its prompt.
- **Self-check before you start:** every `dependsOn` id exists in the graph, there are no cycles, and no node depends on something it does not consume.
- **Capacity.** At most five nodes of one category or agent run at a time, and Claude Code limits the agents of one workflow as well (16 or fewer, depending on the machine). Nodes past the limit queue in order and start as slots free, so width costs queue time, never correctness. A run takes at most 64 nodes, and nodes added by `amend` count. A phase that needs more splits into several runs, and a reducer that reads several runs is its own run, started once they settle.

## Orchestration patterns

A workflow script can call `run-dag` as a step, so plain JavaScript is the orchestrator around runs. Pass the script inline: `Workflow({ script: "...", args })`. A script has no files, no clock and no shell. Scout first, then hand it what you found in `args`.

**Build the graph from data,** so what exists decides the width:

```js
export const meta = { name: 'repo-audit', description: 'Audits every package and merges the findings' }
// args: { targets: ["packages/a/src/index.ts", ...], date: "20260818" }
const auditId = (path) => `audit-${path.split('/')[1]}`
const nodes = args.targets.map((path) => ({
  id: auditId(path),
  category: 'quick',
  prompt: `TASK: Audit ${path} for stale API references. DELIVERABLE: ... VERIFY: ... STOP WHEN: ...`,
}))
nodes.push({ id: 'synthesize', category: 'unspecified-low', prompt: '...', dependsOn: args.targets.map(auditId) })
return workflow('oh-my-claude:run-dag', { definition: { key: `audit-${args.date}`, name: 'Repo audit', nodes } })
```

**Compose runs.** Chain runs between phases, and wherever the next graph's shape depends on what a run found: read its result or handoff files, then start the next run or `amend` the settled one. Inside a script, branching is plain JavaScript; the graph itself has no branch construct:

```js
const probe = await workflow('oh-my-claude:run-dag', { definition: probeGraph, preview: 100000 })
const findings = probe.nodes.probe.output
if (!findings.includes('critical')) return probe
const fix = { id: 'fix', category: 'deep', prompt: `TASK: ... FINDINGS:\n${findings}` }
return workflow('oh-my-claude:run-dag', { definition: { key: `fix-${args.date}`, name: 'Fix', nodes: [fix] } })
```

- **Outputs are cut at 2,000 characters.** `preview` raises that for a run whose outputs your script reads. Without it, quote the handoff file.
- **Concurrent runs.** Independent graphs can run at the same time. Start them with several `Workflow` calls in one message, or with `parallel` in one script.
- **Triggers.** A `Monitor` event, a goal continuation, or a completion notice can start the next graph; a run does not need a user turn.
- **Settle wakes drive you.** Start the run and end your turn or do other work: the session wakes when a run settles, never on a single node's completion. To act on part of a run early, give that part its own run, or watch the handoff file its last node writes with `Monitor`; a running graph takes no `amend` and no `retry`.

## Dag or team

- **A dag** when the work is stage-shaped: stages hand off through files, and per-node recovery and the `/workflows` view come free.
- **A team of background agents** when workers must talk during the work: broadcasting leads the moment they surface, multi-round debate, or members accumulating context across re-tasking. You start each with `Agent`, keep the agent ID it returns, and pass messages on to that ID with SendMessage when available, otherwise with a new agent whose prompt carries the earlier result. A dag node takes one prompt at dispatch and no message after it, and nodes never talk to each other.
- **A plain ulw-research request goes to the team path.** Cross-critique and expand loops are team mechanics; use a dag for the independent harvest stages only.
- **A mass research request** ("mass ulw research", "mulw research", "ulw mass research") runs its harvest as dag runs under the next section and keeps a team only for the debate rounds the claim graph needs. Either path inherits ulw-research's delivery gates in order - static gates, fidelity gate, layout gates, rendered-page visual QA, then the proofread pass - for any report or PDF deliverable.

## Mass research

Mass research is the heavy end of the scale: the user asked for breadth that no single pass and no team of 8 produces. Read `ulw-research`'s SKILL.md for the epistemic contract it owns - the journal, claim graph, EXPAND markers, convergence rules, delivery gates. This section covers only the graph.

**Open with the angles the topic has, then grow until dry.** Enumerate the distinct angles you can name - source territory, sub-question, entity, time window, competing approach, adjacent field - and give each angle one harvest node. A broad topic has dozens and a narrow one a handful; padding the list buys queue time, not coverage. When a run settles, read the leads its nodes left open, deduplicate them against every lead already seen (not only the confirmed ones, or rejected leads return every round), and `amend` the run with one harvest node per new lead, every finished node in `completed`. Stop when a round adds nothing new under ulw-research's convergence rules. A run that stops after its first harvest collected breadth and no depth.

**Each harvest node**, angle or lead, writes `<session-dir>/waves/<run-key>/harvest-<a>.md`, where `<a>` is the node's index in the run: every claim tagged `OBSERVED: <URL | file:line | command>`, and anything the node only remembers listed as a LEAD in its EXPAND tail. Route broad sweeps and per-item batches to `quick`, angles needing a judgment call to `unspecified-low`, cross-territory angles to `unspecified-high`, and keep `deep` for the few contradictions that need them. Honor a user's literal routing words ("quick", "deep", "all quick") exactly; a bare "deep" means `deep`.

**Verify what the deliverable rests on.** One verify node per cluster of related angles re-opens the `OBSERVED:` sources behind the claims the synthesis will use, runs the counter-search on them, and fails any claim whose observation it cannot reproduce. Give every angle its own verify node only when the user asked for claim-by-claim rigor.

**Reduce in two steps when one context cannot hold the result.** Group the angles into cluster runs of at most 32 nodes, half the cap, since amended nodes count against it; a cluster that would cross the cap continues as a new run. Each cluster ends in a slice reducer (an `architect` node) reading its own run's files, and one final `architect` reducer, started as its own run once every cluster has converged, merges the slices into the deliverable. When the claim set fits one context, a single reducer is enough. When `architect` cannot run on this account or is disabled, `unspecified-high` takes the final reducer and the slice reducers drop to `deep`.

## Node prompt contract

A node sees only its prompt: no conversation history, no way to ask you anything. Paste the exact paths and facts it needs, and nothing it cannot act on. Every node prompt carries, in this order:

1. **TASK** - one imperative sentence naming the deliverable.
2. **DELIVERABLE** - the concrete artifact returned: files changed, the exact report shape, the evidence produced.
3. **SCOPE** - what the node may read and what it may write, with exact paths. Name what is out of scope when a neighboring node owns it.
4. **VERIFY** - the check the node runs on its own work before reporting: the literal command and its expected result. A conclusion comes from probing a source, reading the file, or running a tool, never from plausibility or recall.
5. **STOP WHEN** - the single observable condition that ends the node's run.

Make PASS/FAIL decidable from the prompt alone ("exit code 0 and `dist/index.js` exists", never "check it works"), and say what to do rather than what to avoid.

The result may carry advisory `warnings` about the definition. They never block the run. Act on one when it points at a real gap; a graph whose check you run yourself needs no verification node.

## Verification

Node outputs are claims. Before you report done, prove the deliverable with a real check: the test command, the build, the endpoint call, the file itself. Run it yourself when it is one command. Give it a verification node only when the check is long, splits into parallel parts, or needs a fresh context; that node's prompt names the exact invocation and the binary observable that decides PASS vs FAIL. A node that builds on an upstream result re-checks the specific facts it depends on (the file exists, the symbol is exported) before trusting them.

A paginated deliverable - PDF, DOCX, deck, print HTML - is verified by its rendered pages, not by file size, keyword grep, or page count. Render EVERY page to an image and inspect each one for blank or near-empty pages, wrong page breaks, orphaned keep-together blocks, split tables, and clipped text, then fix and re-render until the pages are clean. Sampling a few pages is not verification: the defect sits on the page nobody opened.

Heavier patterns, for when the user asked for thoroughness or a wrong answer is expensive:

- **Adversarial verify** - a few independent skeptics per claim, each prompted to refute it and to answer "refuted" when unsure. Keep the claim only if most of them fail.
- **Perspective-diverse verify** - give each verifier a different lens (correctness, security, does-it-reproduce) instead of identical refuters.
- **Judge panel** - several independent attempts at a hard design, scored by parallel judges, then synthesized from the winner.
- **Loop until dry** - for discovery of unknown size, keep adding finders until two consecutive rounds return nothing new, deduplicating against everything seen.
- **Completeness critic** - one last node that asks what was not covered: a modality not run, a claim unverified, a source unread.

When you bound coverage (top-N, sampling, no retry), say what was dropped.

## Failure playbook

SKILL.md describes `retry` and `amend`; this is when to reach for which.

- **A failed node blocks only its dependents.** Read its error first (`nodes[id].error` in the result), then recover that node in place: `retry` for a fresh attempt, `amend` when the definition itself was wrong. Keep the key and name every finished node in `completed`; without `completed` the whole graph runs again.
- **A completed node may not have done the work.** A node counts as completed when its child returns a response, including a response that reports being blocked. Read the node's output before building on it, and `retry` it (leave it out of `completed`) when the report shows it never ran.
- **A chain node that fails while its siblings still run** would otherwise wait for the slowest sibling. You see it only when you watch the chain's handoff files with `Monitor`; no wake fires per node. In order: 1) start that node and the rest of its own chain at once as a separate run, with the same handoff paths (fix a node's prompt if its error calls for it) and with every `dependsOn` on a node left in the first run removed; 2) if that run fails, `retry` it; 3) never `retry` the first run for this chain; 4) once the first run settles `failed` and the new run has completed, `amend` it to drop the failed chain's nodes and every `dependsOn` on them, and the rest of the first run continues on the files the new run wrote.
- **A quiet progress view is not a stall.** Nodes past the slot limit wait for a slot, and Claude Code restarts an agent that stalls by itself. Look at the running agents in `/workflows` before concluding anything.
- **Many nodes failing at start within seconds** means the model route is erroring or a plan-gated agent was refused - read the error, your prompts may be fine. Stop launching, fix the cause, then `retry` the run: the failed nodes get fresh attempts and anything that finished is left alone.
- **Cancel is for abandoning the goal**, not for impatience. A running node is alive; elapsed time alone never justifies cancelling. When you do cancel, tell the user why.
