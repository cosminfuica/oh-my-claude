#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/programming/scripts/typescript/new-project.ts. Do not edit.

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
function* expand(root2, folder, [segment, ...rest], onlyFiles, trail) {
  if (segment === "**") yield* expand(root2, folder, rest, onlyFiles, trail);
  const name2 = new RegExp(
    `^${segment.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`,
    "s"
  );
  let entries = [];
  try {
    entries = readdirSync(join(root2, folder), { withFileTypes: true });
  } catch {
  }
  for (const entry of entries) {
    if (!name2.test(entry.name)) continue;
    const path = join(folder, entry.name);
    if (segment !== "**" && rest.length === 0) {
      if (!onlyFiles || entry.isFile() || isFile(join(root2, path))) yield path;
      continue;
    }
    if (entry.isFile()) continue;
    const real = entry.isDirectory() ? join(trail.at(-1), entry.name) : realFolder(join(root2, path));
    if (real === void 0 || trail.includes(real)) continue;
    yield* expand(root2, path, segment === "**" ? [segment, ...rest] : rest, onlyFiles, [...trail, real]);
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
      exited: new Promise((resolve2, reject) => {
        child.once("error", reject);
        child.once("close", (code) => resolve2(code ?? 1));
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

// packages/shared-skills/skills/programming/scripts/typescript/new-project.ts
import { cpSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join as join2, resolve } from "node:path";
import { parseArgs } from "node:util";
var { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    path: { type: "string", default: "." },
    help: { type: "boolean", short: "h", default: false }
  },
  allowPositionals: true,
  strict: true
});
if (values.help || positionals.length === 0) {
  console.log(`Usage: node "${import.meta.filename}" <name> [--path <dir>]

Arguments:
  name        Project directory name (kebab-case)

Options:
  --path      Parent directory (default: current dir)
  -h, --help  Show this help`);
  process.exit(positionals.length === 0 ? 2 : 0);
}
var name = positionals[0];
if (!name) throw new Error("Project name is required");
var root = resolve(values.path ?? ".", name);
if (existsSync(root)) {
  console.error(`Error: ${root} already exists`);
  process.exit(1);
}
mkdirSync(join2(root, "src"), { recursive: true });
var pkg = {
  name,
  version: "0.0.1",
  private: true,
  type: "module",
  scripts: {
    dev: "bun --hot src/index.ts",
    start: "bun src/index.ts",
    lint: "oxlint --type-aware --deny-warnings",
    fmt: "oxfmt",
    "fmt:check": "oxfmt --check",
    typecheck: "tsc --noEmit",
    check: "bun run lint && bun run fmt:check && bun run typecheck && bun test",
    "check:fix": "oxlint --type-aware --fix && oxfmt",
    test: "bun test"
  },
  dependencies: {
    hono: "^5.0.3",
    zod: "^4.0.0"
  },
  devDependencies: {
    "@types/bun": "latest",
    oxfmt: "0.83.0",
    oxlint: "1.98.0",
    "oxlint-tsgolint": "7.1.2000",
    typescript: "^7.1.2"
  }
};
writeFileSync(join2(root, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
cpSync(join2(import.meta.dirname, "oxc"), root, { recursive: true });
var indexTs = `import { Hono } from "hono";

export const app = new Hono();

app.get("/", (c) => c.json({ status: "ok" }));

export default app;
`;
writeFileSync(join2(root, "src/index.ts"), indexTs);
var indexTestTs = `import { expect, test } from "bun:test";
import { app } from "./index";

test("GET / returns the health response", async () => {
  const response = await app.request("/");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});
`;
writeFileSync(join2(root, "src/index.test.ts"), indexTestTs);
var gitignore = `node_modules/
dist/
*.tsbuildinfo
.env
.env.*
`;
writeFileSync(join2(root, ".gitignore"), gitignore);
console.log(`\u2713 Created: ${root}`);
console.log(`  cd ${name} && bun install && bun run check`);
