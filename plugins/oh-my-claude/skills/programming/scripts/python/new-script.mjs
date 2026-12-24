#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/programming/scripts/python/new-script.ts. Do not edit.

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

// packages/shared-skills/skills/programming/scripts/python/new-script.ts
import { chmodSync, mkdirSync, statSync as statSync2, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname as dirname2, join as join2 } from "node:path";
import { parseArgs } from "node:util";

// packages/shared-skills/skills/programming/scripts/shared/run-tool.ts
function assertNever(value) {
  throw new Error(`Unhandled variant: ${JSON.stringify(value)}`);
}

// packages/shared-skills/skills/programming/scripts/python/new-script.ts
var USAGE = `Usage: node "${import.meta.filename}" <name> [--output <path>] [--deps <dep>]... [--py <version>]

Arguments:
  name          Script name (without .py extension)

Options:
  -o, --output  Output path (default: OS temp directory)
  -d, --deps    Dependency to include (repeat --deps for each)
  --py          Minimum Python version (default: 3.13)
  -h, --help    Show this help`;
function parseCli() {
  try {
    const { values, positionals } = parseArgs({
      args: Bun.argv.slice(2),
      options: {
        output: { type: "string", short: "o" },
        deps: { type: "string", short: "d", multiple: true, default: [] },
        py: { type: "string", default: "3.13" },
        help: { type: "boolean", short: "h", default: false }
      },
      allowPositionals: true,
      strict: true
    });
    if (values.help) return { kind: "help" };
    const [name, ...extra] = positionals;
    if (name === void 0 || extra.length > 0) return { kind: "usage", problem: "expected exactly one script name" };
    return { kind: "run", options: { name, output: values.output, deps: values.deps, py: values.py } };
  } catch (error) {
    if (error instanceof TypeError) return { kind: "usage", problem: error.message };
    throw error;
  }
}
function renderScript(pythonVersion, deps, filename) {
  const depsBlock = deps.length > 0 ? deps.map((dep) => `#     "${dep}",
`).join("") : '#     # add deps here, e.g.: "httpx2[http2,brotli,zstd]"\n';
  const argsHint = "";
  return `#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=${pythonVersion}"
# dependencies = [
${depsBlock}# ]
# ///

# \u2500\u2500\u2500 How to run \u2500\u2500\u2500
# 1. Install uv (if not installed):
#      curl -LsSf https://astral.sh/uv/install.sh | sh
# 2. Run directly (no venv, no pip install needed):
#      uv run ${filename} ${argsHint}
# 3. Or make executable and run:
#      chmod +x ${filename} && ./${filename}
# \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

from __future__ import annotations


def main() -> None:
    """TODO: implement."""


if __name__ == "__main__":
    main()
`;
}
function writeScript({ name, output, deps, py }) {
  const filename = name.endsWith(".py") ? name : `${name}.py`;
  const dest = output ?? join2(tmpdir(), "uv-scripts", filename);
  mkdirSync(dirname2(dest), { recursive: true });
  writeFileSync(dest, renderScript(py, deps, filename));
  if (process.platform !== "win32") chmodSync(dest, statSync2(dest).mode | 73);
  console.log(`\u2713 Created: ${dest}`);
  console.log(`  Run: uv run ${dest}`);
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
      writeScript(cli.options);
      return 0;
    default:
      return assertNever(cli);
  }
}
process.exit(main());
