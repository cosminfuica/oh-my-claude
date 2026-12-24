export default {
  entry: 'packages/shared-skills/skills/frontend/scripts/perfection/check-accent-stripes.ts',
  outfile: 'skills/frontend/scripts/check-accent-stripes.mjs',
  patches: [
    ['perfection/check-accent-stripes.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    [
      'perfection/check-accent-stripes.ts',
      '"usage: check-accent-stripes.ts [--json] <file-or-dir>...\\n"',
      '`usage: node "${import.meta.filename}" [--json] <file-or-dir>...\\n`',
    ],
  ],
}
