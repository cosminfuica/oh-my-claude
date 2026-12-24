#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/programming/scripts/rust/new-project.ts. Do not edit.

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

// packages/shared-skills/skills/programming/scripts/rust/new-project.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join as join2 } from "node:path";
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

// packages/shared-skills/skills/programming/scripts/rust/new-project.ts
var USAGE = `Usage: node "${import.meta.filename}" <name> [--path <dir>]

Arguments:
  name          Name of the new Rust project

Options:
  -p, --path    Parent directory where the project folder is created (default: cwd)
  -h, --help    Show this help`;
var RUST_TOOLCHAIN_TOML = `[toolchain]
channel = "stable"
components = ["rustfmt", "clippy", "rust-src"]
profile = "default"
`;
var CARGO_TOML_LINTS = `
[lints.rust]
unsafe_op_in_unsafe_fn = "deny"
missing_docs = "warn"
missing_debug_implementations = "warn"
unreachable_pub = "warn"
unused_must_use = "deny"
elided_lifetimes_in_paths = "warn"
non_ascii_idents = "deny"
trivial_numeric_casts = "warn"
unused_lifetimes = "warn"
single_use_lifetimes = "warn"
unexpected_cfgs = { level = "deny", check-cfg = ["cfg(loom)"] }

[lints.clippy]
all = { level = "deny", priority = -1 }
pedantic = { level = "warn", priority = -1 }
nursery = { level = "warn", priority = -1 }
cargo = { level = "warn", priority = -1 }
undocumented_unsafe_blocks = "deny"
multiple_unsafe_ops_per_block = "deny"
unwrap_used = "deny"
expect_used = "deny"
panic = "deny"
todo = "deny"
unimplemented = "deny"
dbg_macro = "deny"
print_stdout = "warn"
print_stderr = "warn"
allow_attributes = "deny"
allow_attributes_without_reason = "deny"
let_underscore_must_use = "deny"
indexing_slicing = "deny"
mem_forget = "deny"
clone_on_ref_ptr = "warn"
module_name_repetitions = { level = "allow" }
must_use_candidate = { level = "allow" }
`;
var DENY_TOML = `[advisories]
yanked = "deny"

[licenses]
private = { ignore = true }  # publish = false crates carry no license field
allow = ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Unicode-3.0", "Zlib"]

[bans]
multiple-versions = "warn"
wildcards = "deny"

[sources]
unknown-registry = "deny"
unknown-git = "deny"
`;
var MAIN_RS = `//! Command-line entry point.

use std::io::Write as _;

fn main() -> std::io::Result<()> {
    writeln!(std::io::stdout().lock(), "Hello, world!")
}
`;
var RUSTFMT_TOML = `edition = "2024"
max_width = 100
use_field_init_shorthand = true
use_try_shorthand = true
`;
var EDITION_LINE = 'edition = "2024"\n';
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
        path: { type: "string", short: "p", default: process.cwd() },
        help: { type: "boolean", short: "h", default: false }
      },
      allowPositionals: true,
      strict: true
    });
    if (values.help) return { kind: "help" };
    const [name, ...extra] = positionals;
    if (name === void 0 || extra.length > 0) return { kind: "usage", problem: "expected exactly one project name" };
    return { kind: "run", options: { name, path: values.path } };
  } catch (error) {
    if (error instanceof TypeError) return { kind: "usage", problem: error.message };
    throw error;
  }
}
function cargoInit(projectDir, name) {
  const init = runTool("cargo", ["init", projectDir, "--name", name]);
  switch (init.kind) {
    case "ok":
      return;
    case "unavailable":
      throw new ScaffoldError(
        "cargo-unavailable",
        `cargo not found (${init.reason}). Install Rust via https://rustup.rs`
      );
    case "failed":
      throw new ScaffoldError("cargo-init-failed", `cargo init failed:
${init.stderr}`);
    default:
      return assertNever(init);
  }
}
function scaffold({ name, path }) {
  const projectDir = join2(path, name);
  console.error(`Creating project ${name} at ${projectDir}`);
  cargoInit(projectDir, name);
  writeFileSync(join2(projectDir, "rust-toolchain.toml"), RUST_TOOLCHAIN_TOML);
  console.error("  wrote rust-toolchain.toml");
  const cargoToml = join2(projectDir, "Cargo.toml");
  const manifest = readFileSync(cargoToml, "utf8");
  if (!manifest.includes(EDITION_LINE)) {
    throw new ScaffoldError("edition-too-old", "cargo did not create an edition 2024 package; install Rust >= 1.85");
  }
  const withMsrv = manifest.replace(EDITION_LINE, `${EDITION_LINE}rust-version = "1.85"
publish = false
`);
  writeFileSync(cargoToml, withMsrv + CARGO_TOML_LINTS);
  writeFileSync(join2(projectDir, "src", "main.rs"), MAIN_RS);
  console.error("  appended [lints] to Cargo.toml");
  writeFileSync(join2(projectDir, "deny.toml"), DENY_TOML);
  console.error("  wrote deny.toml");
  writeFileSync(join2(projectDir, "rustfmt.toml"), RUSTFMT_TOML);
  console.error("  wrote rustfmt.toml");
  console.error(`
Done! cd ${projectDir} && cargo check`);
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
      console.error(`Error: ${error.message}`);
      return 1;
    }
    throw error;
  }
}
process.exit(main());
