import { surfacePatches } from '../shims/surface.mjs'

export default {
  entry: 'packages/shared-skills/skills/github/scripts/cli.ts',
  outfile: 'skills/github/scripts/github.mjs',
  patches: [
    ...surfacePatches,
    ['github/scripts/cli.ts', '#!/usr/bin/env bun', '#!/usr/bin/env node'],
    // One file is both the command line and the typed client. Read through a variable, because the build
    // replaces `import.meta.main` with true.
    [
      'github/scripts/cli.ts',
      'process.exitCode = await runCli(surface, Bun.argv.slice(2), {\n  cli: "github",\n});',
      `import http from "node:http";
export { client, createClient, parseRepo, surface } from "./sdk.ts";

// Bun's fetch follows HTTPS_PROXY and NO_PROXY by itself. Node's needs this call, which Node 24.14 added.
http.setGlobalProxyFromEnv?.();
const { main } = import.meta;
if (main !== false) process.exitCode = await runCli(surface, Bun.argv.slice(2), { cli: "github" });`,
    ],
    [
      'src/wait.ts',
      'For waits longer than a few minutes, run it from a monitor (references/waiting.md).',
      'For waits longer than a few minutes, run it in the background (references/waiting.md).',
    ],
  ],
}
