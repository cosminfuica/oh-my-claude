import { surfacePatches } from '../shims/surface.mjs'

export default {
  entry: 'packages/shared-skills/skills/coding-agent-sessions/scripts/cli.ts',
  outfile: 'skills/coding-agent-sessions/scripts/cas.mjs',
  patches: [
    ...surfacePatches,
    ['coding-agent-sessions/scripts/cli.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    // One file is both the command line and the typed client, see github.mjs.
    [
      'coding-agent-sessions/scripts/cli.ts',
      'process.exitCode = await',
      `export { connect } from "./sdk.ts"

const { main } = import.meta
if (main !== false) process.exitCode = await`,
    ],
    ['src/rows.ts', '`bun scripts/cli.ts sessions get', '`node ${JSON.stringify(import.meta.filename)} sessions get'],
    // Claude Code's user rows are more than prompts: tool results, reminders, notices and copies of its requests.
    [
      'src/transcript-fold.ts',
      '    if (map === undefined) continue\n',
      '    if (map === undefined || map["type"] === "tool_result") continue\n',
    ],
    [
      'src/transcript-fold.ts',
      'message: JsonMap): string {\n',
      `message: JsonMap): string {
  if (row["isMeta"] === true || row["promptSource"] === "system" || row["type"] === "api-request-blob") return ""
`,
    ],
    // Claude Code keeps its sessions here when the variable is set.
    ['src/sources/claude.ts', '".claude"),\n', '".claude"),\n    envPath(ctx.env, "CLAUDE_CONFIG_DIR"),\n'],
  ],
}
