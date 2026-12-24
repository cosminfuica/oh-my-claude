import { join } from 'node:path'

const TOOLS = 'lsp-core/src/tools/definitions.ts'
const CONTEXT = 'lsp-core/src/request-context.ts'
const STATE_HOME = 'join(env["CLAUDE_CONFIG_DIR"] ?? join(home, ".claude"), "oh-my-claude")'

export default {
  entry: 'packages/lsp-tools-mcp/src/cli.ts',
  outfile: 'mcp/lsp.mjs',
  alias: { 'lsp-commands': join(import.meta.dirname, '../shims/lsp-commands.mjs') },
  packages: { '@oh-my-opencode/lsp-core/install-decision': 'packages/lsp-core/src/tools/install-decision.ts' },
  everywhere: [['OMO_LSP_', 'OH_MY_CLAUDE_LSP_']],
  patches: [
    [
      'lsp-tools-mcp/src/cli.ts',
      'import { runMcpStdioServer } from "./mcp.js";',
      'import { runMcpStdioServer } from "./mcp.js";\nimport { runCommand } from "lsp-commands";',
    ],
    [
      'lsp-tools-mcp/src/cli.ts',
      'const [command = "mcp"] = argv.slice(2);',
      'const [command = "mcp", ...rest] = argv.slice(2);\n\tif (await runCommand(command, ...rest)) return;',
    ],
    [
      'lsp-tools-mcp/src/cli.ts',
      'Usage: omo-lsp [mcp]',
      'Usage: lsp.mjs [mcp | launch <.ext> | missing <file> | decide <server> <declined|allowed>]',
    ],
    // Claude Code's plan mode allows a server's tool only when it is marked as one that reads.
    [
      'lsp-core/src/mcp.ts',
      '    inputSchema: tool.inputSchema,\n  }',
      '    inputSchema: tool.inputSchema,\n    annotations: { readOnlyHint: tool.name !== "rename" },\n  }',
    ],
    // hooks/diagnostics.ts says how long a session may wait. The language server goes on starting for the next call.
    [
      'lsp-core/src/mcp.ts',
      'const result = await executeLspTool(params["name"], coerceToolArguments(params["arguments"]), signal)',
      `const args = coerceToolArguments(params["arguments"])
    const { waitMs } = args
    const answer = executeLspTool(params["name"], args, signal)
    const late = { content: [{ type: "text", text: \`No answer within \${waitMs} ms.\` }], details: {} }
    const result = await (typeof waitMs === "number"
      ? Promise.race([answer, new Promise((resolve) => setTimeout(resolve, waitMs, late).unref())])
      : answer)`,
    ],
    // Commented out: navigation, which Claude Code's own LSP tool has, and `format` and `install_decision`.
    [TOOLS, '  {\n    name: "goto_definition"', '  /* {\n    name: "goto_definition"'],
    [TOOLS, 'execute: executeLspSymbols,\n  },', 'execute: executeLspSymbols,\n  }, */'],
    [TOOLS, '  {\n    name: "format"', '  /* {\n    name: "format"'],
    [TOOLS, 'execute: executeLspInstallDecision,\n  },', 'execute: executeLspInstallDecision,\n  }, */'],
    // Commented out: `bun check` for the folders of a Bun project. This plugin never runs bun.
    ['lsp-core/src/tools/diagnostics.ts', 'const bun = await runBun', '/* const bun = await runBun'],
    [
      'lsp-core/src/tools/diagnostics.ts',
      'return text(bun.output, details)\n      }',
      'return text(bun.output, details)\n      } */',
    ],
    [
      TOOLS,
      ' In a Bun project, a TypeScript directory is typechecked with `bun check`,' +
        ' plus `bun lint` when the installed Bun has it.',
      '',
    ],
    [CONTEXT, 'join(cwd, ".codex", "lsp-client.json")', 'join(cwd, ".oh-my-claude", "lsp-client.json")'],
    [CONTEXT, 'home, ".codex/lsp-client.json"', `${STATE_HOME}, "lsp-client.json"`],
    [
      CONTEXT,
      '    home,\n    ".codex/lsp-install-decisions.json",',
      `    ${STATE_HOME},\n    "lsp-install-decisions.json",`,
    ],
    [CONTEXT, 'installDecisionTool: true', 'installDecisionTool: false'],
    // typescript-language-server publishes the syntax errors first. Upstream took an empty list for a clean file when
    // the type check needed more than 250 ms, as on a cold start. Its own check for a clean file settles it.
    [
      'lsp-core/src/lsp/client-diagnostics.ts',
      'if (push.status === "ready") return',
      `const unproven =
        push.status === "ready" && push.diagnostics.length === 0 && this.supportsTypeScriptServerRequests
      if (push.status === "ready" && (!unproven || (await this.confirmCleanBeforePush(snapshot, deadlineAt, signal))))
        return`,
    ],
    // The same server always publishes, so silence until the deadline means that it is still busy.
    [
      'lsp-core/src/lsp/client-diagnostics.ts',
      'if (!this.isDiagnosticPullSupported() && snapshot.publishGeneration === 0) {',
      `if (
          !this.isDiagnosticPullSupported() &&
          !this.supportsTypeScriptServerRequests &&
          snapshot.publishGeneration === 0
        ) {`,
    ],
    // `npm install -g typescript` now gives TypeScript 7, and typescript-language-server cannot start with it.
    [
      'lsp-core/src/lsp/native-typescript.ts',
      'const found = findProjectTsc(searchDirectory)\n',
      'const found = findProjectTsc(searchDirectory) ?? findGlobalTsc()\n',
    ],
    [
      'lsp-core/src/lsp/native-typescript.ts',
      'function findProjectTsc(',
      `function findGlobalTsc(): { readonly tsc: string; readonly packageDir: string } | null {
  const tsc = resolveServerBinary(["tsc"])
  if (tsc === null) return null
  const packageDir = join(dirname(realpathSync(tsc)), "..")
  return existsSync(join(packageDir, "package.json")) ? { tsc, packageDir } : null
}

function findProjectTsc(`,
    ],
    [
      'lsp-core/src/lsp/native-typescript.ts',
      '  probeWithSuffixes,\n}',
      '  probeWithSuffixes,\n  resolveServerBinary,\n}',
    ],
    // A server that was missing must be found once the person installed it.
    [
      'lsp-core/src/lsp/server-installation.ts',
      '  resolutionCache.set(cacheKey, resolved)',
      '  if (resolved !== null) resolutionCache.set(cacheKey, resolved)',
    ],
    [
      'lsp-core/src/lsp/client-wrapper.ts',
      'import { loadInstallDecision }',
      'import { localInstallHint } from "lsp-commands"\nimport { loadInstallDecision }',
    ],
    [
      'lsp-core/src/lsp/client-wrapper.ts',
      'const localHint = LSP_LOCAL_INSTALL_HINTS[serverId]',
      'const localHint = localInstallHint(LSP_LOCAL_INSTALL_HINTS[serverId])',
    ],
    [
      'lsp-core/src/lsp/client-wrapper.ts',
      '      "Install-decision recording is unavailable in this harness; proceed without LSP if the user declines.",',
      '      `If the user declines, run \\`node "${import.meta.filename}" decide ${server.id} declined\\`' +
        ' and proceed without LSP.`,\n      "Setup guide for this language: /oh-my-claude:lsp-setup",',
    ],
  ],
}
