import { join } from 'node:path'

export default {
  entry: 'packages/shared-skills/skills/frontend/scripts/detect/cli.ts',
  outfile: 'skills/frontend/scripts/detect.mjs',
  alias: { 'detect-browser': join(import.meta.dirname, '../shims/webview.mjs') },
  patches: [
    ['detect/cli.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    ['detect/cli.ts', 'usage: cli.ts', 'usage: node "${import.meta.filename}"'],
    // One file is both the command and the SDK that detect.md imports, so it must not run when it is imported.
    // The name keeps this read out of the build's `import.meta.main` define. Node 23 and 24.0 have no such field.
    [
      'detect/cli.ts',
      'try {\n  process.exitCode = await main(',
      'export * from "./index"\n\nconst { main: isCommand } = import.meta\n' +
        'try {\n  if (isCommand !== false) process.exitCode = await main(',
    ],
    [
      'render/webview.ts',
      'import { insertAfterProlog }',
      'import { createBrowser } from "detect-browser"\nimport { insertAfterProlog }',
    ],
    ['render/webview.ts', 'let counter = 0', 'const browser = createBrowser(scratch)\n  let counter = 0'],
    [
      'render/webview.ts',
      'options.backend === "chrome" || (options.backend === undefined && process.platform !== "darwin")',
      'true',
    ],
    ['render/webview.ts', 'new Bun.WebView({', 'browser.view({'],
    ['render/webview.ts', 'rmSync(scratch,', 'await browser.close()\n      rmSync(scratch,'],
  ],
}
