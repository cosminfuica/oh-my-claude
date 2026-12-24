# Saved graphs: store a definition once, re-run it by name

Read this when the user wants to KEEP a dag definition and run it again later (save it, run a saved one, re-run it by name, schedule the same graph). The graph is an asset, not a one-off. Authoring the graph itself follows `SKILL.md` and `references/planning.md`; this file covers the storage-and-rerun half.

## The shape

A stored definition is a plain dag definition JSON file named `<name>.json` in one of the library dirs. First hit wins:

1. `$OH_MY_CLAUDE_DAG_LIBRARY` (multiple dirs, separated by `:`, or by `;` on Windows so drive-letter paths survive)
2. `$PWD/.oh-my-claude/dags`
3. `$HOME/.claude/oh-my-claude/dags`, or `$CLAUDE_CONFIG_DIR/oh-my-claude/dags` when that variable is set

```json
{
  "key": "nightly-audit",
  "name": "Nightly audit",
  "nodes": [
    { "id": "audit", "category": "unspecified-low", "prompt": "TASK: Audit docs/ for stale claims. DELIVERABLE: /tmp/audit-{{key}}.md listing each stale claim with its file and line. SCOPE: read docs/ and src/; write only /tmp/audit-{{key}}.md. VERIFY: test -s /tmp/audit-{{key}}.md. STOP WHEN: the findings file is written." },
    { "id": "verify", "category": "quick", "prompt": "TASK: Verify each finding in /tmp/audit-{{key}}.md against src/. DELIVERABLE: one CONFIRMED or REFUTED line per finding, citing the src/ file and line. SCOPE: read /tmp/audit-{{key}}.md and src/; write nothing. VERIFY: every finding in the file has exactly one verdict line; a missing file is FAIL. STOP WHEN: every finding has a verdict.", "dependsOn": ["audit"] }
  ]
}
```

String values may carry placeholders, filled at load time: `{{key}}` (the final rotated key; use it in file paths so reruns never clobber each other), `{{date}}` (UTC YYYYMMDD), `{{datetime}}` (UTC YYYYMMDD-HHmmss). Node prompts must still stand alone: a node gets only a cut last message from the nodes it waited for, so pass data between nodes through files, exactly as in any other graph. A stored prompt follows the node prompt contract in `references/planning.md` (`TASK:`, `DELIVERABLE:`, `SCOPE:`, `VERIFY:`, `STOP WHEN:`), because the run returns advisory `warnings` for a prompt missing its `TASK:`/`STOP WHEN` markers.

## Running it: two calls

SKILL.md names the loader, `load-dag.mjs`. It needs Node 22.18 or newer. Print the filled definition with Bash:

```bash
node "<path from SKILL.md>/load-dag.mjs" nightly-audit
```

Then pass the printed JSON unchanged as the definition:

```
Workflow({ name: "oh-my-claude:run-dag", args: { definition: <the printed JSON> } })
```

The loader starts nothing. When the `Workflow` tool is not available, run the printed graph by hand as SKILL.md describes.

## Key rotation: the one rule that matters

The key names the run, and through `{{key}}` its files. The loader treats the stored `key` as a BASE key and rotates it on every load:

- `load-dag.mjs nightly-audit` makes the key `nightly-audit-<UTC YYYYMMDD-HHmmss>`: every load is a fresh run with fresh files. This is the default because wanting a fresh run is the common case.
- `load-dag.mjs nightly-audit --suffix 20260818` makes the key `nightly-audit-20260818`: the same logical run gets the same key and the same files, while a new day gets a new run. Use it to load a run again that you want to recover, then name its finished nodes in `completed` (SKILL.md, retry and amend).
- `load-dag.mjs nightly-audit --suffix ""` keeps the key `nightly-audit`: every run writes the same files; only reach for this when that is exactly what you want.

A repeated key does not reuse an old run. Without `completed`, every node runs again.

## Scheduling

Schedule a prompt that names the graph, such as "Run the saved graph nightly-audit with mass-ulw", with `/loop` in an open session or `/schedule` in the cloud. A cloud run needs this plugin, and it sees only project-level graphs that are in git.

## Saving a new definition

When the user asks to save the current graph: write it as `<name>.json` into `$HOME/.claude/oh-my-claude/dags`, or `$CLAUDE_CONFIG_DIR/oh-my-claude/dags` when that variable is set (user-level, survives cwd changes) or `<repo>/.oh-my-claude/dags` (project-level, shareable through git if the team commits it), then confirm by loading it and running it once. Names are letters, digits, dot, dash, underscore; the loader rejects path-shaped names.
