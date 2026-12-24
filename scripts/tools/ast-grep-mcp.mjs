export default {
  entry: 'packages/ast-grep-mcp/src/cli.ts',
  outfile: 'mcp/ast-grep.mjs',
  packages: { '@oh-my-opencode/utils': 'packages/utils/src/ast-grep/sg-resolver.ts' },
  everywhere: [['OMO_AST_GREP_', 'OH_MY_CLAUDE_AST_GREP_']],
  patches: [
    ['ast-grep-mcp/src/cli.ts', 'Usage: omo-ast-grep [mcp]', 'Usage: ast-grep.mjs [mcp]'],
    // Claude Code's plan mode allows a server's tool only when it is marked as one that reads.
    [
      'ast-grep-mcp/src/mcp.ts',
      '{ tools: [...AST_GREP_MCP_TOOLS] }',
      '{ tools: AST_GREP_MCP_TOOLS.map((tool) => ({ ...tool, annotations: { readOnlyHint: tool.name === "search" } })) }',
    ],
    // Claude Code marks a stdio server that ends by itself as failed.
    ['ast-grep-mcp/src/mcp.ts', 'IDLE_TIMEOUT_MS = 10 * 60_000', 'IDLE_TIMEOUT_MS = 0'],
    ['ast-grep-mcp/src/tools/rewrite.ts', 'process.env.OMO_AST_GREP_PROJECT_CWD ?? ', ''],
    ['ast-grep-mcp/src/tools/scan.ts', 'process.env.OMO_AST_GREP_PROJECT_CWD ?? ', ''],
    // The skill's installer and this server share one cache folder. omo's own folders are never read.
    [
      'ast-grep/sg-candidates.ts',
      '      ...omoRuntimeCandidates({ arch, env, homeDir, platform, runtimeDir: options.runtimeDir }),\n',
      '',
    ],
    [
      'ast-grep/sg-candidates.ts',
      '  const cacheDir = nonEmptyValue(options.env[AST_GREP_BIN_DIR_ENV_KEY])\n' +
        '  if (cacheDir !== null) directories.push(cacheDir)\n',
      `  const cacheRoot =
    options.platform === "win32"
      ? options.env["LOCALAPPDATA"] || join(userHomeDir(), "AppData", "Local")
      : options.env["XDG_CACHE_HOME"] || join(userHomeDir(), ".cache")
  directories.push(
    nonEmptyValue(options.env[AST_GREP_BIN_DIR_ENV_KEY]) ?? join(cacheRoot, "oh-my-claude-ast-grep", "bin"),
  )
`,
    ],
    ['ast-grep/sg-install-hints.ts', 'env override, OMO runtime, skill', 'env override, skill'],
    [
      'ast-grep/sg-install-hints.ts',
      '  "Start an OMO session so the bundled ast-grep skill provisions the pinned runtime automatically"',
      `  process.platform === "win32"
  ? \`Or run this plugin's installer: pwsh -File "\${resolve(import.meta.dirname, "../skills/ast-grep/install.ps1")}"\`
  : \`Or run this plugin's installer: bash "\${resolve(import.meta.dirname, "../skills/ast-grep/install.sh")}"\``,
    ],
    [
      'ast-grep/sg-install-hints.ts',
      'import { SG_PATH_ENV_KEY } from "./types"',
      'import { resolve } from "node:path"\n\nimport { SG_PATH_ENV_KEY } from "./types"',
    ],
  ],
}
