const file = 'typescript/check-no-excuse-rules.ts'

export default {
  entry: 'packages/shared-skills/skills/programming/scripts/typescript/check-no-excuse-rules.ts',
  outfile: 'skills/programming/scripts/typescript/check-no-excuse-rules.mjs',
  patches: [
    [file, '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    [
      file,
      '"usage: check-no-excuse-rules.ts <file-or-dir>..."',
      '`usage: node "${import.meta.filename}" <file-or-dir>...`',
    ],
    // Below 7.1 it lacks the entry points this program loads. Upstream's advice would raise the project's compiler.
    [
      file,
      '"Install it in the project being checked (e.g. `bun add -d typescript`) and re-run."',
      `"This check needs TypeScript 7.1 or later. Do not upgrade the project for it: " +
      "run it from a scratch folder that has typescript@^7.1, with absolute paths."`,
    ],
    // TypeScript 7.1 has neither function, so upstream crashes on the first `: any`. The kinds are in every version.
    [file, 'ts.isParameter(parent)', 'parent.kind === ts.SyntaxKind.Parameter'],
    [file, 'ts.isPropertySignature(parent)', 'parent.kind === ts.SyntaxKind.PropertySignature'],
  ],
}
