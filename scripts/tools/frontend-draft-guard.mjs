export default {
  entry: 'packages/shared-skills/skills/frontend/scripts/perfection/check-draft-guard.ts',
  outfile: 'skills/frontend/scripts/check-draft-guard.mjs',
  patches: [
    ['perfection/check-draft-guard.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    [
      'perfection/check-draft-guard.ts',
      '"usage: check-draft-guard.ts [--json] <file-or-dir>...\\n"',
      '`usage: node "${import.meta.filename}" [--json] <file-or-dir>...\\n`',
    ],
  ],
}
