#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/programming/scripts/go/new-project.ts. Do not edit.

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

// packages/shared-skills/skills/programming/scripts/go/new-project.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname as dirname2, join as join2 } from "node:path";
import { parseArgs } from "node:util";

// packages/shared-skills/skills/programming/scripts/shared/run-tool.ts
import { spawnSync } from "node:child_process";
function runTool(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  if (result.error !== void 0) return { kind: "unavailable", reason: result.error.message };
  if (result.status === 0) return { kind: "ok" };
  return { kind: "failed", status: result.status, stderr: result.stderr };
}
function assertNever(value) {
  throw new Error(`Unhandled variant: ${JSON.stringify(value)}`);
}

// packages/shared-skills/skills/programming/scripts/go/new-project.ts
var USAGE = `Usage: node "${import.meta.filename}" <name> [--path <dir>] [--module <path>] [--purpose <text>]

Arguments:
  name          Project directory and default module name

Options:
  --path        Parent dir (default: current dir)
  --module      Go module path (default: <name>)
  --purpose     Short purpose for AGENTS.md (default: HTTP)
  -h, --help    Show this help`;
var TEMPLATES_DIR = join2(import.meta.dirname, "templates");
var LAYOUT = [
  "cmd/server",
  "internal/cmd",
  "internal/config",
  "internal/api",
  "internal/domain",
  "internal/obs",
  ".github/workflows"
];
var FILES = [
  { template: ".golangci.yml", output: ".golangci.yml", substitute: false },
  { template: "Taskfile.yml", output: "Taskfile.yml", substitute: false },
  { template: ".editorconfig", output: ".editorconfig", substitute: false },
  { template: "gitignore", output: ".gitignore", substitute: false },
  { template: "ci.yml", output: ".github/workflows/ci.yml", substitute: false },
  { template: "run.go", output: "internal/cmd/run.go", substitute: false },
  { template: "config.go", output: "internal/config/config.go", substitute: false },
  { template: "main.go.tmpl", output: "cmd/server/main.go", substitute: true },
  { template: "AGENTS.md.tmpl", output: "AGENTS.md", substitute: true },
  { template: "README.md.tmpl", output: "README.md", substitute: true }
];
var PLACEHOLDER = /\$(?:(\$)|([_a-z][_a-z0-9]*)|\{([_a-z][_a-z0-9]*)\}|())/gi;
var ScaffoldError = class extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
    this.name = "ScaffoldError";
  }
  kind;
};
function parseCli() {
  try {
    const { values, positionals } = parseArgs({
      args: Bun.argv.slice(2),
      options: {
        path: { type: "string", default: "." },
        module: { type: "string", default: "" },
        purpose: { type: "string", default: "HTTP" },
        help: { type: "boolean", short: "h", default: false }
      },
      allowPositionals: true,
      strict: true
    });
    if (values.help) return { kind: "help" };
    const [name, ...extra] = positionals;
    if (name === void 0 || extra.length > 0) return { kind: "usage", problem: "expected exactly one project name" };
    const options = { name, path: values.path, module: values.module || name, purpose: values.purpose };
    return { kind: "run", options };
  } catch (error) {
    if (error instanceof TypeError) return { kind: "usage", problem: error.message };
    throw error;
  }
}
function substitute(template, file, values) {
  return template.replace(
    PLACEHOLDER,
    (match, escaped, named, braced) => {
      if (escaped !== void 0) return "$";
      const key = named ?? braced;
      if (key === void 0) throw new ScaffoldError("template", `${file}: invalid placeholder near "${match}"`);
      const value = values.get(key);
      if (value === void 0) throw new ScaffoldError("template", `${file}: unknown placeholder $${key}`);
      return value;
    }
  );
}
function initGoModule(projectDir, module) {
  const init = runTool("go", ["mod", "init", module], projectDir);
  switch (init.kind) {
    case "ok":
      console.error(`  ran go mod init ${module}`);
      return;
    case "unavailable":
    case "failed": {
      const detail = init.kind === "unavailable" ? init.reason : `exit ${init.status}: ${init.stderr.trim()}`;
      console.error(`  warn go mod init failed (${detail}); writing fallback go.mod`);
      writeFileSync(join2(projectDir, "go.mod"), `module ${module}

go 1.26
`);
      return;
    }
    default:
      return assertNever(init);
  }
}
function writeFiles(projectDir, { name, module, purpose }) {
  const values = /* @__PURE__ */ new Map([
    ["name", name],
    ["module", module],
    ["short_purpose", purpose]
  ]);
  for (const { template, output, substitute: render } of FILES) {
    const raw = readFileSync(join2(TEMPLATES_DIR, template), "utf8").replace(/\r\n/g, "\n");
    const outPath = join2(projectDir, output);
    mkdirSync(dirname2(outPath), { recursive: true });
    writeFileSync(outPath, render ? substitute(raw, template, values) : raw);
    console.error(`  wrote ${output}`);
  }
}
function scaffold(options) {
  const projectDir = join2(options.path, options.name);
  if (existsSync(projectDir)) throw new ScaffoldError("exists", `\u2717 ${projectDir} already exists`);
  mkdirSync(projectDir, { recursive: true });
  for (const dir of LAYOUT) mkdirSync(join2(projectDir, dir), { recursive: true });
  initGoModule(projectDir, options.module);
  writeFiles(projectDir, options);
  console.error(`
Done! cd ${projectDir}`);
  console.error("  go get github.com/caarlos0/env/v11");
  console.error("  task        # fmt + lint + test");
}
function main() {
  const cli = parseCli();
  switch (cli.kind) {
    case "help":
      console.log(USAGE);
      return 0;
    case "usage":
      console.error(`Error: ${cli.problem}

${USAGE}`);
      return 2;
    case "run":
      break;
    default:
      return assertNever(cli);
  }
  try {
    scaffold(cli.options);
    return 0;
  } catch (error) {
    if (error instanceof ScaffoldError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
}
process.exit(main());
