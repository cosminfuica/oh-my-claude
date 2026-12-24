export default {
  entry: 'packages/shared-skills/skills/programming/scripts/python/new-script.ts',
  outfile: 'skills/programming/scripts/python/new-script.mjs',
  patches: [
    ['python/new-script.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    ['python/new-script.ts', '`Usage: bun run new-script.ts', '`Usage: node "${import.meta.filename}"'],
  ],
}
