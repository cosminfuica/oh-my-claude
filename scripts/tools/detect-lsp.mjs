export default {
  entry: 'packages/shared-skills/skills/lsp-setup/scripts/detect-lsp.ts',
  outfile: 'skills/lsp-setup/scripts/detect-lsp.mjs',
  patches: [
    ['lsp-setup/scripts/detect-lsp.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    [
      'lsp-setup/scripts/lsp-server-table.ts',
      `  ".codex/lsp-client.json",
  ".opencode/lsp.json",
  ".omo/lsp.json",
  ".omo/lsp-client.json",
  ".pi/lsp-client.json",
`,
      '  ".oh-my-claude/lsp-client.json",\n',
    ],
    [
      'lsp-setup/scripts/detect-lsp.ts',
      "configure your harness's project config (SKILL.md",
      'configure .oh-my-claude/lsp-client.json (SKILL.md',
    ],
  ],
}
