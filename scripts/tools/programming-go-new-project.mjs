export default {
  entry: 'packages/shared-skills/skills/programming/scripts/go/new-project.ts',
  outfile: 'skills/programming/scripts/go/new-project.mjs',
  patches: [
    ['go/new-project.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    ['go/new-project.ts', '`Usage: bun run new-project.ts', '`Usage: node "${import.meta.filename}"'],
  ],
}
