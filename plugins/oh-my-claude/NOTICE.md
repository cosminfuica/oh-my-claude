# Notice

**This is modified software.** Oh My Claude adapts [oh-my-openagent](https://github.com/code-yeongyu/oh-my-openagent) (omo) to Claude Code. It is an independent project. The omo authors did not make it and do not endorse it.

## Which terms apply

| Part | Origin | Terms |
| --- | --- | --- |
| `skills/`, `agents/`, `workflows/`, `output-styles/`, `prompts/` | omo 5.1.188 to 5.1.190, adapted | [Sustainable Use License 1.0](licenses/oh-my-openagent.md) |
| `hooks/`, apart from the three rows below | Written for this repository after omo's behaviour, with omo's rules, patterns and message texts. `hooks/claim-receipt/` and the `hooks/memory-*.ts` files also adapt its code. | [Sustainable Use License 1.0](licenses/oh-my-openagent.md) |
| Checklist rules in `hooks/plans.ts` | omo's `ulw-execute-continuation` component, rewritten | [MIT](licenses/codex-components.txt) |
| `scripts/kill-guard/`, and in `hooks/` the files `ask-user.tsx`, `background.ts`, `collapse.ts`, `files.ts`, `goal.ts`, `goal-text.ts`, `guards.ts`, `handoff.tsx`, `loop-guard.ts`, `output-secrets.ts`, `progress.tsx`, `reply-language.ts`, `resume.ts`, `stop.ts`, `stream-rules.ts`, `todo.ts`, `todo-calls.ts` and `tps.ts` | Rules, limits and message texts of [senpi](https://github.com/code-yeongyu/senpi), the engine of omo, at commit `d04ebecc`. The kill judge is bundled and patched, the rest is rewritten. | [MIT](licenses/senpi.txt) |
| Comment rules and messages in `hooks/comments.ts` | [go-claude-code-comment-checker](https://github.com/code-yeongyu/go-claude-code-comment-checker) 0.8.0, rewritten | [MIT](licenses/comment-checker.txt) |
| `scripts/ulw-loop-engine.mjs` | omo's `ulw-loop` component, bundled and patched | [MIT](licenses/codex-components.txt) |
| `mcp/lsp.mjs` | omo's `lsp-tools-mcp` package, which includes code from pi-lsp-client, bundled with omo's `lsp-core` package | [MIT](licenses/lsp-tools-mcp.txt) for `lsp-tools-mcp`, [Sustainable Use License 1.0](licenses/oh-my-openagent.md) for `lsp-core` |
| `mcp/ast-grep.mjs`, and each `.mjs` file under `skills/` whose first lines name an upstream file | omo at commit `b637f603`, bundled for Node.js | [Sustainable Use License 1.0](licenses/oh-my-openagent.md) |
| Everything else | Written for this repository | [Apache License 2.0](licenses/Apache-2.0.txt) |

The Sustainable Use License allows use for your own internal business purposes and for non-commercial or personal use. It allows sharing only free of charge and for non-commercial purposes. The Apache License covers this repository's own code and does not relicense anything above it in the table.

## Third-party content inside skills

These skills carry material from other projects. Their own notices apply and stay beside the files.

- `skills/ast-grep`: [LICENSE](skills/ast-grep/LICENSE) and [SOURCE](skills/ast-grep/SOURCE).
- `skills/browser`: [ATTRIBUTION.md](skills/browser/ATTRIBUTION.md) and the [omowright licence](skills/browser/runtime/omowright/LICENSE).
- `skills/frontend`: [ATTRIBUTION.md](skills/frontend/ATTRIBUTION.md), [Apache 2.0 text](skills/frontend/LICENSE-Apache-2.0.txt) and the [designpowers licence](skills/frontend/references/designpowers/vendor/LICENSE).
- `skills/programming`: the [oxlint plugin licence](skills/programming/scripts/typescript/oxc/lint/oxlint-plugin/LICENSE).
- `skills/ultimate-browsing`: [ATTRIBUTION.md](skills/ultimate-browsing/ATTRIBUTION.md) and the [insane-search licence](skills/ultimate-browsing/engine/LICENSE).
- `skills/ulw-research`: [ATTRIBUTION.md](skills/ulw-research/ATTRIBUTION.md).
