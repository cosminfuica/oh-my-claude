const file = 'typescript/mutation-proof.ts'
const jsonOption = 'json: { type: "boolean", default: false },\n    },\n    strict: true,\n  })\n'

export default {
  entry: 'packages/shared-skills/skills/programming/scripts/typescript/mutation-proof.ts',
  outfile: 'skills/programming/scripts/typescript/mutation-proof.mjs',
  patches: [
    [file, '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    [
      file,
      'function usage(): number {\n  console.error(\n    "usage: mutation-proof.ts',
      'const USAGE =\n    `usage: node "${import.meta.filename}"',
    ],
    [file, '[--json]",\n  )\n', '[--json]`\n\nfunction usage(): number {\n  console.error(USAGE)\n'],
    // Upstream throws on --help.
    [
      file,
      jsonOption,
      jsonOption.replace('},\n    },', '},\n      help: { type: "boolean", short: "h", default: false },\n    },') +
        '  if (values.help) {\n    console.log(USAGE)\n    return 0\n  }\n',
    ],
  ],
}
