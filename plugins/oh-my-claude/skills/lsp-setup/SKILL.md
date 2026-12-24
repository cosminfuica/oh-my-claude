---
name: lsp-setup
description: "Configures a language server so editor/agent tooling (diagnostics, go-to-definition, references, rename) works. Use when a project needs an LSP installed or wired, or a 'no LSP server configured' error appears."
---

# LSP Setup

Configure the right Language Server for a project so Claude Code's `LSP` tool
(definitions, references, symbols), its diagnostics after edits, and the MCP
tools `mcp__plugin_oh-my-claude_lsp__diagnostics`,
`mcp__plugin_oh-my-claude_lsp__prepare_rename` and
`mcp__plugin_oh-my-claude_lsp__rename` actually work. This skill is an index:
detect what a project needs, install the server, write the config, then verify
with a real roundtrip.

`mcp__plugin_oh-my-claude_lsp__status` lists the servers we ship as **builtin**
and whether each one is installed for this project. The per-language references
below mirror it.

---

## PHASE 0 — LANGUAGE GATE (run first)

Identify the language from the file extension, then **read the matching
reference before installing or configuring anything**.

| Extension(s) | Reference |
|---|---|
| `.ts .tsx .js .jsx .mjs .cjs .mts .cts .vue .svelte .astro` | `references/typescript/README.md` |
| `.py .pyi` | `references/python/README.md` |
| `.go` | `references/go/README.md` |
| `.rs` | `references/rust/README.md` |
| `.c .cpp .cc .cxx .c++ .h .hpp .hh .hxx .h++` | `references/c-cpp/README.md` |
| `.java` | `references/java/README.md` |
| `.kt .kts` | `references/kotlin/README.md` |
| `.cs .razor .cshtml` | `references/csharp/README.md` |
| `.swift .m .mm` | `references/swift/README.md` |
| `.rb .rake .gemspec .ru` | `references/ruby/README.md` |
| `.php` | `references/php/README.md` |
| `.dart` | `references/dart/README.md` |
| `.ex .exs` | `references/elixir/README.md` |
| `.zig .zon` | `references/zig/README.md` |
| `.lua` | `references/lua/README.md` |
| `.sh .bash .zsh .ksh` | `references/bash/README.md` |
| `.yaml .yml` | `references/yaml/README.md` |
| `.tf .tfvars` | `references/terraform/README.md` |
| `.hs .lhs` | `references/haskell/README.md` |
| `.jl` | `references/julia/README.md` |

---

## WORKFLOW — detect → install → configure → verify

### 1. Detect

Scan the project to see which languages are present and whether each server is
installed and configured:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/detect-lsp.mjs" <projectDir>      # human report (default: cwd)
node "${CLAUDE_SKILL_DIR}/scripts/detect-lsp.mjs" <projectDir> --json
```

For each detected language it prints the builtin server id, the executable it
needs on `PATH`, whether that executable is installed, an install hint, and
whether a project config file already references it. It checks `PATH` only. The
servers also start from the project's own folders, such as `node_modules/.bin`
and `.venv/bin`, and `mcp__plugin_oh-my-claude_lsp__status` counts those.

### 2. Install

Open `references/<language>/README.md` and run the install command for your OS.
Then confirm the executable resolves:

```bash
command -v <server-executable>   # e.g. typescript-language-server, gopls, rust-analyzer
```

When the user declines the install, record it, so the note about the missing
server does not come back:

```bash
node "${CLAUDE_PLUGIN_ROOT}/mcp/lsp.mjs" decide <server-id> declined   # "allowed" takes it back
```

### 3. Configure

Most builtin servers need **no config** — they are resolved automatically by
file extension. Write config only to: pick between competing servers, set a
`priority`, pass `initialization` options, override `extensions`, set `env`
(user config only), or `disable` a server.

The plugin starts one server per extension: the first candidate that is
installed, in the project's own folders or on `PATH`. These two files change
that choice, for the `LSP` tool, for the diagnostics after edits and for the MCP
tools alike:

| Scope | File |
|---|---|
| Project config | `.oh-my-claude/lsp-client.json` |
| User config | `~/.claude/oh-my-claude/lsp-client.json` (in `$CLAUDE_CONFIG_DIR` when that is set) |

```jsonc
{
  "lsp": {
    "<server-id>": {
      "command": ["<bin>", "<args>"],   // optional for builtin ids (supplied automatically)
      "extensions": [".ext"],            // optional override
      "priority": 100,                    // higher wins when several servers match an extension
      "initialization": { },              // server-specific initializationOptions
      "env": { "KEY": "value" },          // optional
      "disabled": false                   // set true to turn a server off
    }
  }
}
```

Rules:

- In a **project** config an entry whose id is a **builtin** server inherits
  `command` automatically — you only override `extensions` / `priority` /
  `initialization` / `disabled`. Its `env` is dropped, and a non-builtin id in
  a project config is **ignored**.
- To set `env`, or to define a **fully custom** (non-builtin) server with its
  own `command`, put it in the **user** config from the table above, where
  `command` + `extensions` + `env` are honored.
- Project entries win over user entries; both win over builtin defaults. A user
  entry is skipped when an enabled project entry has the same id, so keep an id
  that needs `env` out of the project config.
- A server that already runs keeps its settings. Start a new session to apply a
  change.

Each language reference gives a ready-to-paste snippet.

An extension that no builtin server covers works in the MCP tools with a custom
server from the user config. For the `LSP` tool and the diagnostics after edits
it needs a Claude Code plugin that declares the server: an official one
(`/plugin install <name>@claude-plugins-official`), or your own with an
`.lsp.json` file. When two plugins claim an extension, Claude Code uses the one
it registered first and shows `LSP server "<name>" is not used for <ext> files`
in the **Errors** tab of `/plugin`. Disable the plugin you do not want.

### 4. Verify

Run a real diagnostics roundtrip against a source file. This spawns the server,
opens the file, requests diagnostics, and returns them:

```
mcp__plugin_oh-my-claude_lsp__diagnostics({ "filePath": "<path/to/file.ext>" })
```

A list of problems or `No diagnostics found` = the server started and answered.
`NOT INSTALLED` = go back to step 2. `Timed out waiting for fresh diagnostics` =
the server is still loading the project, so call again.
`OH_MY_CLAUDE_LSP_DIAGNOSTICS_FRESHNESS_TIMEOUT_MS` in the environment raises the
limit of 3000 ms. Other error text comes from the server or from its startup.

---

## Scripts

| Script | Purpose |
|---|---|
| `scripts/detect-lsp.mjs` | Scan a directory; per detected language report server id, install status, install hint, config status. `--json` for machine output. |
