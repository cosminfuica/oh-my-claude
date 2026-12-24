#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/lsp-setup/scripts/detect-lsp.ts. Do not edit.

// scripts/shims/bun.mjs
import { spawn as spawnChild } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, createReadStream, readdirSync, realpathSync, statSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, dirname, extname, join, matchesGlob } from "node:path";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { crc32 } from "node:zlib";
var TYPES = {
  ".7z": "application/x-7z-compressed",
  ".apk": "application/vnd.android.package-archive",
  ".asc": "application/pgp-signature",
  ".bz2": "application/x-bzip2",
  ".deb": "application/x-debian-package",
  ".dmg": "application/x-apple-diskimage",
  ".exe": "application/x-msdownload",
  ".gz": "application/gzip",
  ".html": "text/html;charset=utf-8",
  ".jar": "application/java-archive",
  ".jpg": "image/jpeg",
  ".json": "application/json;charset=utf-8",
  ".md": "text/markdown",
  ".msi": "application/x-msdownload",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".rpm": "application/x-redhat-package-manager",
  ".sig": "application/pgp-signature",
  ".svg": "image/svg+xml",
  ".tar": "application/x-tar",
  ".txt": "text/plain;charset=utf-8",
  ".wasm": "application/wasm",
  ".xml": "application/xml",
  ".xz": "application/x-xz",
  ".zip": "application/zip"
};
var isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};
var realFolder = (path) => {
  try {
    return statSync(path).isDirectory() ? realpathSync(path) : void 0;
  } catch {
    return void 0;
  }
};
function* expand(root, folder, [segment, ...rest], onlyFiles, trail) {
  if (segment === "**") yield* expand(root, folder, rest, onlyFiles, trail);
  const name = new RegExp(
    `^${segment.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`,
    "s"
  );
  let entries = [];
  try {
    entries = readdirSync(join(root, folder), { withFileTypes: true });
  } catch {
  }
  for (const entry of entries) {
    if (!name.test(entry.name)) continue;
    const path = join(folder, entry.name);
    if (segment !== "**" && rest.length === 0) {
      if (!onlyFiles || entry.isFile() || isFile(join(root, path))) yield path;
      continue;
    }
    if (entry.isFile()) continue;
    const real = entry.isDirectory() ? join(trail.at(-1), entry.name) : realFolder(join(root, path));
    if (real === void 0 || trail.includes(real)) continue;
    yield* expand(root, path, segment === "**" ? [segment, ...rest] : rest, onlyFiles, [...trail, real]);
  }
}
var Bun = {
  argv: process.argv,
  hash: { crc32: (data) => crc32(data) },
  sleep: (ms) => sleep(ms),
  stdin: { stream: () => Readable.toWeb(process.stdin) },
  file: (path) => ({
    type: TYPES[extname(path).toLowerCase()] ?? "application/octet-stream",
    text: () => readFile(path, "utf8"),
    bytes: () => readFile(path),
    arrayBuffer: async () => new Uint8Array(await readFile(path)).buffer,
    stream: () => createReadStream(path),
    exists: async () => isFile(path)
  }),
  async write(path, data) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  },
  which(command) {
    for (const folder of (process.env.PATH ?? "").split(delimiter)) {
      const path = join(folder, command);
      try {
        accessSync(path, constants.X_OK);
        if (isFile(path)) return path;
      } catch {
      }
    }
    return null;
  },
  spawn(argv, { cwd, env, timeout, stdout, stderr }) {
    const pipe = (option) => option === "pipe" ? "pipe" : "ignore";
    const child = spawnChild(argv[0], argv.slice(1), {
      cwd,
      env,
      timeout,
      stdio: ["ignore", pipe(stdout), pipe(stderr)]
    });
    return {
      stdout: child.stdout && Readable.toWeb(child.stdout),
      stderr: child.stderr && Readable.toWeb(child.stderr),
      get signalCode() {
        return child.signalCode;
      },
      exited: new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", (code) => resolve(code ?? 1));
      })
    };
  },
  CryptoHasher: class {
    constructor(algorithm) {
      this.hash = createHash(algorithm);
    }
    update(data) {
      this.hash.update(data);
      return this;
    }
    digest(encoding) {
      return this.hash.digest(encoding);
    }
  },
  Glob: class {
    constructor(pattern) {
      this.pattern = pattern;
    }
    // Node's globSync skips hidden names and linked folders, and upstream's scan asks for both.
    *scanSync({ cwd, onlyFiles }) {
      yield* expand(cwd, "", this.pattern.split("/"), onlyFiles, [realpathSync(cwd)]);
    }
    match(path) {
      return matchesGlob(path, this.pattern);
    }
  }
};

// packages/shared-skills/skills/lsp-setup/scripts/detect-lsp.ts
import { existsSync, readFileSync, readdirSync as readdirSync2, statSync as statSync2 } from "node:fs";
import { delimiter as delimiter2, extname as extname2, join as join2, sep } from "node:path";
import process2 from "node:process";

// packages/shared-skills/skills/lsp-setup/scripts/lsp-server-table.ts
var LANGUAGES = [
  {
    language: "typescript",
    serverId: "typescript",
    command: ["typescript-language-server", "--stdio"],
    extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"],
    installHint: "npm install -g typescript-language-server typescript"
  },
  {
    language: "python",
    serverId: "basedpyright",
    command: ["basedpyright-langserver", "--stdio"],
    extensions: [".py", ".pyi"],
    installHint: "pip install basedpyright (or: uv tool install basedpyright)"
  },
  {
    language: "go",
    serverId: "gopls",
    command: ["gopls"],
    extensions: [".go"],
    installHint: "go install golang.org/x/tools/gopls@latest"
  },
  {
    language: "rust",
    serverId: "rust",
    command: ["rust-analyzer"],
    extensions: [".rs"],
    installHint: "rustup component add rust-analyzer"
  },
  {
    language: "c-cpp",
    serverId: "clangd",
    command: ["clangd", "--background-index", "--clang-tidy"],
    extensions: [".c", ".cpp", ".cc", ".cxx", ".c++", ".h", ".hpp", ".hh", ".hxx", ".h++"],
    installHint: "macOS: brew install llvm | Linux: apt install clangd | https://clangd.llvm.org/installation"
  },
  {
    language: "java",
    serverId: "jdtls",
    command: ["jdtls"],
    extensions: [".java"],
    installHint: "macOS: brew install jdtls | https://github.com/eclipse-jdtls/eclipse.jdt.ls"
  },
  {
    language: "kotlin",
    serverId: "kotlin-ls",
    command: ["kotlin-lsp", "--stdio"],
    extensions: [".kt", ".kts"],
    installHint: "https://github.com/Kotlin/kotlin-lsp"
  },
  {
    language: "csharp",
    serverId: "csharp",
    command: ["csharp-ls"],
    extensions: [".cs"],
    installHint: "dotnet tool install -g csharp-ls"
  },
  {
    language: "razor",
    serverId: "razor",
    command: ["roslyn-language-server", "--stdio"],
    extensions: [".razor", ".cshtml"],
    installHint: "dotnet tool install -g roslyn-language-server --prerelease (see references/csharp/README.md)"
  },
  {
    language: "swift",
    serverId: "sourcekit-lsp",
    command: ["sourcekit-lsp"],
    extensions: [".swift", ".m", ".mm"],
    installHint: "Included with Xcode (xcode-select --install) or the Swift toolchain"
  },
  {
    language: "ruby",
    serverId: "ruby-lsp",
    command: ["rubocop", "--lsp"],
    extensions: [".rb", ".rake", ".gemspec", ".ru"],
    installHint: "gem install ruby-lsp (builtin runs `rubocop --lsp`; gem install rubocop)"
  },
  {
    language: "php",
    serverId: "php",
    command: ["intelephense", "--stdio"],
    extensions: [".php"],
    installHint: "npm install -g intelephense"
  },
  {
    language: "dart",
    serverId: "dart",
    command: ["dart", "language-server", "--lsp"],
    extensions: [".dart"],
    installHint: "Included with the Dart/Flutter SDK"
  },
  {
    language: "elixir",
    serverId: "elixir-ls",
    command: ["elixir-ls"],
    extensions: [".ex", ".exs"],
    installHint: "https://github.com/elixir-lsp/elixir-ls"
  },
  {
    language: "zig",
    serverId: "zls",
    command: ["zls"],
    extensions: [".zig", ".zon"],
    installHint: "https://github.com/zigtools/zls (match zls version to your zig version)"
  },
  {
    language: "lua",
    serverId: "lua-ls",
    command: ["lua-language-server"],
    extensions: [".lua"],
    installHint: "macOS: brew install lua-language-server | https://github.com/LuaLS/lua-language-server"
  },
  {
    language: "bash",
    serverId: "bash",
    command: ["bash-language-server", "start"],
    extensions: [".sh", ".bash", ".zsh", ".ksh"],
    installHint: "npm install -g bash-language-server"
  },
  {
    language: "yaml",
    serverId: "yaml-ls",
    command: ["yaml-language-server", "--stdio"],
    extensions: [".yaml", ".yml"],
    installHint: "npm install -g yaml-language-server"
  },
  {
    language: "terraform",
    serverId: "terraform",
    command: ["terraform-ls", "serve"],
    extensions: [".tf", ".tfvars"],
    installHint: "macOS: brew install hashicorp/tap/terraform-ls | https://github.com/hashicorp/terraform-ls"
  },
  {
    language: "dockerfile",
    serverId: "dockerfile",
    command: ["docker-langserver", "--stdio"],
    extensions: [".dockerfile"],
    installHint: "npm install -g dockerfile-language-server-nodejs"
  },
  {
    language: "haskell",
    serverId: "haskell-language-server",
    command: ["haskell-language-server-wrapper", "--lsp"],
    extensions: [".hs", ".lhs"],
    installHint: "ghcup install hls"
  },
  {
    language: "julia",
    serverId: "julials",
    command: ["julia", "--startup-file=no", "--history-file=no", "-e", "using LanguageServer; runserver()"],
    extensions: [".jl"],
    installHint: `julia -e 'using Pkg; Pkg.add("LanguageServer")' (see references/julia/README.md)`
  }
];
var PROJECT_CONFIG_FILES = [
  ".oh-my-claude/lsp-client.json"
];

// packages/shared-skills/skills/lsp-setup/scripts/detect-lsp.ts
var SKIP_DIRECTORIES = /* @__PURE__ */ new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  "out",
  "target",
  ".venv",
  "venv",
  "vendor",
  ".cache",
  "__pycache__",
  ".turbo",
  "coverage"
]);
var MAX_FILES = 5e4;
var BASENAME_EXTENSIONS = {
  Dockerfile: ".dockerfile",
  Containerfile: ".dockerfile"
};
function collectExtensions(root) {
  const found = /* @__PURE__ */ new Set();
  const stack = [root];
  let visited = 0;
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === void 0) break;
    let entries;
    try {
      entries = readdirSync2(current);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (visited >= MAX_FILES) return found;
      const fullPath = join2(current, entry);
      let kind = "other";
      try {
        const stat = statSync2(fullPath);
        kind = stat.isDirectory() ? "dir" : stat.isFile() ? "file" : "other";
      } catch {
        continue;
      }
      if (kind === "dir") {
        if (!SKIP_DIRECTORIES.has(entry)) stack.push(fullPath);
      } else if (kind === "file") {
        visited += 1;
        const ext = (BASENAME_EXTENSIONS[entry] ?? extname2(entry)).toLowerCase();
        if (ext.length > 0) found.add(ext);
      }
    }
  }
  return found;
}
function pathDirectories() {
  return (process2.env["PATH"] ?? "").split(delimiter2).filter((dir) => dir.length > 0);
}
function resolveExecutable(command) {
  const extensions = process2.platform === "win32" ? process2.env["PATHEXT"]?.split(";") ?? [".EXE", ".CMD", ".BAT"] : [""];
  const bases = command.includes("/") || command.includes(sep) ? [command] : pathDirectories().map((dir) => join2(dir, command));
  for (const base of bases) {
    for (const ext of extensions) {
      const candidate = ext.length > 0 ? `${base}${ext}` : base;
      try {
        if (existsSync(candidate) && statSync2(candidate).isFile()) return candidate;
      } catch {
        continue;
      }
    }
  }
  return null;
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseConfiguredServerIds(path) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, "utf-8"));
  } catch {
    return [];
  }
  if (!isRecord(parsed)) return [];
  const lsp = parsed["lsp"];
  return isRecord(lsp) ? Object.keys(lsp) : [];
}
function readConfigState(root) {
  return PROJECT_CONFIG_FILES.map((relative) => {
    const path = join2(root, relative);
    if (!existsSync(path)) return { path: relative, exists: false, serverIds: [] };
    return { path: relative, exists: true, serverIds: parseConfiguredServerIds(path) };
  });
}
function detect(root, configState) {
  const extensions = collectExtensions(root);
  const results = [];
  for (const server of LANGUAGES) {
    if (!server.extensions.some((ext) => extensions.has(ext))) continue;
    const executable = server.command[0] ?? server.serverId;
    const resolvedPath = resolveExecutable(executable);
    const configuredIn = configState.filter((state) => state.serverIds.includes(server.serverId)).map((state) => state.path);
    results.push({ server, executable, installed: resolvedPath !== null, resolvedPath, configuredIn });
  }
  return results;
}
function renderReport(root, results, configState) {
  const lines = [`LSP setup scan: ${root}`];
  const configSummary = configState.map((state) => `${state.path} (${state.exists ? `present: ${state.serverIds.length} server(s)` : "absent"})`).join(", ");
  lines.push(`Config files: ${configSummary}`, "");
  if (results.length === 0) {
    lines.push("No languages with a builtin LSP server were detected here.");
    return lines.join("\n");
  }
  lines.push("DETECTED LANGUAGES (primary builtin server per language)");
  for (const result of results) {
    const mark = result.installed ? "OK  " : "MISS";
    const state = result.installed ? `installed (${result.resolvedPath})` : "NOT installed";
    const config = result.configuredIn.length > 0 ? `configured in ${result.configuredIn.join(", ")}` : "builtin-default";
    lines.push(
      `[${mark}] ${result.server.language.padEnd(12)} server=${result.server.serverId}  exe=${result.executable}  ${state}  ${config}`
    );
    if (!result.installed) lines.push(`        install: ${result.server.installHint}`);
  }
  const missing = results.filter((result) => !result.installed);
  lines.push(
    "",
    missing.length === 0 ? `All ${results.length} detected server(s) installed.` : `${missing.length}/${results.length} server(s) NOT installed: ${missing.map((m) => m.server.language).join(", ")}`,
    "Next: read references/<language>/README.md, then configure .oh-my-claude/lsp-client.json (SKILL.md, Configure step)."
  );
  return lines.join("\n");
}
function main() {
  const args = process2.argv.slice(2);
  const wantsJson = args.includes("--json");
  const root = args.find((arg) => !arg.startsWith("--")) ?? process2.cwd();
  if (!existsSync(root)) {
    process2.stderr.write(`detect-lsp: target directory does not exist: ${root}
`);
    process2.exit(2);
  }
  const configState = readConfigState(root);
  const results = detect(root, configState);
  if (wantsJson) {
    process2.stdout.write(`${JSON.stringify({ root, configState, results }, null, 2)}
`);
    return;
  }
  process2.stdout.write(`${renderReport(root, results, configState)}
`);
}
main();
