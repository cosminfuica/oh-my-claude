export default {
  entry: 'packages/shared-skills/skills/programming/scripts/rust/new-project.ts',
  outfile: 'skills/programming/scripts/rust/new-project.mjs',
  patches: [
    ['rust/new-project.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    ['rust/new-project.ts', '`Usage: bun run new-project.ts', '`Usage: node "${import.meta.filename}"'],
  ],
}
