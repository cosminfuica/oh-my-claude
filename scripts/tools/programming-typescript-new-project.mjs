export default {
  entry: 'packages/shared-skills/skills/programming/scripts/typescript/new-project.ts',
  outfile: 'skills/programming/scripts/typescript/new-project.mjs',
  patches: [
    ['typescript/new-project.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    ['typescript/new-project.ts', '`Usage: bun run new-project.ts', '`Usage: node "${import.meta.filename}"'],
  ],
}
