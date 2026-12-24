#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/programming/scripts/typescript/mutation-proof.ts. Do not edit.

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

// packages/shared-skills/skills/programming/scripts/typescript/mutation-proof.ts
import { createHash as createHash2 } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import process2 from "node:process";
import { parseArgs } from "node:util";
var MutationError = class extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
    this.name = "MutationError";
  }
  kind;
};
var sha256 = (bytes) => createHash2("sha256").update(bytes).digest("hex");
async function runCaptured(command, cwd) {
  const child = Bun.spawn([...command], { cwd, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited
  ]);
  const lines = `${stdout}${stderr}`.trimEnd().split("\n");
  return { exitCode, outputTail: lines.slice(-30).join("\n") };
}
async function runMutation(options) {
  if (options.find.length === 0) throw new MutationError("FIND_EMPTY", `${options.file}: find text is empty`);
  const full = resolve(options.cwd, options.file);
  const original = readFileSync(full);
  const text = original.toString("utf8");
  const occurrences = text.split(options.find).length - 1;
  if (occurrences !== 1) {
    throw new MutationError("FIND_NOT_UNIQUE", `${options.file}: find matched ${occurrences} times (need exactly 1)`);
  }
  const originalSha256 = sha256(original);
  const outcomes = [];
  const restoreOnSignal = (signal) => {
    writeFileSync(full, original);
    process2.exit(signal === "SIGINT" ? 130 : 143);
  };
  process2.on("SIGINT", restoreOnSignal);
  process2.on("SIGTERM", restoreOnSignal);
  try {
    writeFileSync(
      full,
      text.replace(options.find, () => options.replace)
    );
    for (const test of options.tests) {
      const run = await runCaptured(test.command, options.cwd);
      outcomes.push({
        label: test.label,
        command: test.command,
        exitCode: run.exitCode,
        verdict: run.exitCode === 0 ? "green" : "red",
        outputTail: run.outputTail
      });
    }
  } finally {
    writeFileSync(full, original);
    process2.off("SIGINT", restoreOnSignal);
    process2.off("SIGTERM", restoreOnSignal);
  }
  const restoredSha256 = sha256(readFileSync(full));
  if (restoredSha256 !== originalSha256) {
    throw new MutationError("RESTORE_MISMATCH", `${options.file} not restored byte for byte`);
  }
  return { file: options.file, find: options.find, replace: options.replace, originalSha256, restoredSha256, outcomes };
}
function parseTest(spec) {
  const separator = spec.indexOf("=");
  if (separator <= 0) return void 0;
  const label = spec.slice(0, separator);
  const command = spec.slice(separator + 1).split(" ").filter((word) => word.length > 0);
  return command.length === 0 ? void 0 : { label, command };
}
var USAGE = `usage: node "${import.meta.filename}" --file <path> --find <text> --replace <text> --test '<label>=<argv...>' [--test ...] [--cwd <dir>] [--json]`;
function usage() {
  console.error(USAGE);
  return 2;
}
async function main(argv) {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      file: { type: "string" },
      find: { type: "string" },
      replace: { type: "string" },
      test: { type: "string", multiple: true },
      cwd: { type: "string", default: process2.cwd() },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false }
    },
    strict: true
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (values.file === void 0 || values.find === void 0 || values.replace === void 0 || values.test === void 0) {
    return usage();
  }
  const tests = [];
  for (const spec of values.test) {
    const parsed = parseTest(spec);
    if (parsed === void 0) return usage();
    tests.push(parsed);
  }
  try {
    const result = await runMutation({
      cwd: values.cwd ?? process2.cwd(),
      file: values.file,
      find: values.find,
      replace: values.replace,
      tests
    });
    if (values.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      for (const outcome of result.outcomes)
        console.log(`${outcome.label}: ${outcome.verdict} (exit ${outcome.exitCode})`);
      console.log(`restored ${result.file} (sha256 ${result.restoredSha256.slice(0, 12)})`);
    }
    return 0;
  } catch (error) {
    if (error instanceof MutationError) {
      console.error(`mutation-proof: ${error.kind}: ${error.message}`);
      return 1;
    }
    throw error;
  }
}
if (true) process2.exit(await main(process2.argv.slice(2)));
export {
  MutationError,
  runMutation
};
