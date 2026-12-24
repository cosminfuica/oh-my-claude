export default {
  entry: 'packages/shared-skills/skills/programming/scripts/python/new-project.ts',
  outfile: 'skills/programming/scripts/python/new-project.mjs',
  patches: [
    ['python/new-project.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    ['python/new-project.ts', '`Usage: bun run new-project.ts', '`Usage: node "${import.meta.filename}"'],
  ],
}
