export default {
  entry: 'packages/shared-skills/skills/programming/scripts/typescript/check-test-junk.ts',
  outfile: 'skills/programming/scripts/typescript/check-test-junk.mjs',
  patches: [
    ['typescript/check-test-junk.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    ['typescript/check-test-junk.ts', 'usage: ${basename(import.meta.path)}', 'usage: node "${import.meta.path}"'],
  ],
}
