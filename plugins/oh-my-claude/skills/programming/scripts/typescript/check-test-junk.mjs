#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/programming/scripts/typescript/check-test-junk.ts. Do not edit.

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

// packages/shared-skills/skills/programming/scripts/typescript/check-test-junk.ts
import { readdirSync as readdirSync2, readFileSync, statSync as statSync2 } from "node:fs";
import { extname as extname3, join as join2 } from "node:path";
import process2 from "node:process";

// packages/shared-skills/skills/programming/scripts/typescript/check-test-junk-rules.ts
import { extname as extname2 } from "node:path";
var RULE_IDS = [
  "source-grep",
  "prose-pin",
  "fixed-sleep",
  "focused",
  "skipped",
  "self-compare",
  "lower-bound"
];
function languageOf(file) {
  switch (extname2(file)) {
    case ".ts":
    case ".tsx":
    case ".mts":
    case ".cts":
    case ".js":
    case ".jsx":
    case ".mjs":
    case ".cjs":
      return "typescript";
    case ".py":
      return "python";
    case ".rs":
      return "rust";
    case ".go":
      return "go";
    default:
      return void 0;
  }
}
var SLEEP_MESSAGE = "fixed sleep: wait on the event or state change, not on the clock";
var SKIP_MESSAGE = "skipped test: fix the test or delete it with its proof; never park it";
var LOWER_BOUND_MESSAGE = "lower bound on a cardinality: removing one item stays green; pin the exact set";
var LINE_RULES = [
  {
    rule: "fixed-sleep",
    languages: ["typescript"],
    pattern: /(?:\bsetTimeout\s*\(\s*(resolve|res|r|done|cb)\s*,|\bawait\s+(Bun\.)?sleep\s*\(|new Promise\s*\(\s*\(?\s*\w*\s*\)?\s*=>\s*setTimeout\s*\(\s*\w+\s*,)\s*(?!\/\/)(?!(?:\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*0\s*(?:\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*(?:[,)]|\/\/|$|\/\*(?:[^*]|\*(?!\/))*$))(?:\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*[^/\s)]/,
    message: SLEEP_MESSAGE
  },
  {
    rule: "fixed-sleep",
    languages: ["python"],
    pattern: /\btime\.sleep\s*\(|\bawait\s+(asyncio|anyio|trio)\.sleep\s*\(\s*[0-9]/,
    message: SLEEP_MESSAGE
  },
  {
    rule: "fixed-sleep",
    languages: ["rust"],
    pattern: /\bthread::sleep\s*\(|\btokio::time::sleep\s*\(/,
    message: SLEEP_MESSAGE
  },
  { rule: "fixed-sleep", languages: ["go"], pattern: /\btime\.Sleep\s*\(/, message: SLEEP_MESSAGE },
  {
    rule: "focused",
    languages: ["typescript"],
    pattern: /\b(test|it|describe)\.only\s*\(/,
    message: "focused test: the rest of the suite is skipped silently"
  },
  {
    rule: "skipped",
    languages: ["typescript"],
    pattern: /\b(test|it|describe)\.skip\s*\(|\b(xit|xdescribe|xtest)\s*\(/,
    message: SKIP_MESSAGE
  },
  {
    rule: "skipped",
    languages: ["python"],
    pattern: /@pytest\.mark\.skip\b|\bpytest\.skip\s*\(|\bunittest\.skip\b/,
    message: SKIP_MESSAGE
  },
  { rule: "skipped", languages: ["rust"], pattern: /#\[ignore\b/, message: SKIP_MESSAGE },
  { rule: "skipped", languages: ["go"], pattern: /\bt\.Skip(f|Now)?\s*\(/, message: SKIP_MESSAGE },
  {
    rule: "lower-bound",
    languages: ["typescript"],
    pattern: /\.(length|size|count)\s*\)\s*\.(toBeGreaterThan\s*\(\s*[1-9]|toBeGreaterThanOrEqual\s*\(\s*([2-9]|\d{2,}))/,
    message: LOWER_BOUND_MESSAGE
  },
  {
    rule: "lower-bound",
    languages: ["python"],
    pattern: /\bassert\s+len\s*\(.+\)\s*(>\s*[1-9]|>=\s*([2-9]|\d{2,}))/,
    message: LOWER_BOUND_MESSAGE
  }
];
var SELF_COMPARE = {
  typescript: /\bexpect\s*\(\s*([^()]+?)\s*\)\s*\.(toBe|toEqual|toStrictEqual)\s*\(\s*\1\s*\)/,
  python: /\bassert\s+([A-Za-z_][\w.]*)\s*==\s*\1\s*(#|$)/,
  rust: /\bassert_eq!\s*\(\s*([^,()]+?)\s*,\s*\1\s*\)/,
  go: /\b(Equal|Exactly)\s*\(\s*t\s*,\s*([^,()]+?)\s*,\s*\2\s*\)/
};
var SOURCE_EXTENSIONS = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|rs|go)$/;
var PROSE_EXTENSIONS = /\.(md|mdc|txt|prompt)$/;
var READ_ASSIGNMENT = /\b(?:const|let|var)\s+(\w+)\s*=\s*(?:await\s+)?(?:\w+\.)?(?:readFileSync|readFile|readTextSync|Bun\.file|open|read_text|read)\s*\(([^\n]*)$/;
var PYTHON_READ_ASSIGNMENT = /^\s*(\w+)\s*=\s*(?:\w+\.)?(?:open|Path|read_text)\s*\(([^\n]*)$/;
var STRING_LITERAL = /["'`]([^"'`]+)["'`]/g;
function readKindOf(callArguments) {
  for (const literal of callArguments.matchAll(STRING_LITERAL)) {
    const value = literal[1] ?? "";
    if (PROSE_EXTENSIONS.test(value)) return "prose";
    if (SOURCE_EXTENSIONS.test(value)) return "source";
  }
  return void 0;
}
function collectReadVariables(lines, language) {
  const variables = /* @__PURE__ */ new Map();
  const pattern = language === "python" ? PYTHON_READ_ASSIGNMENT : READ_ASSIGNMENT;
  for (const line of lines) {
    const match = pattern.exec(line);
    if (match === null) continue;
    const kind = readKindOf(match[2] ?? "");
    if (kind !== void 0 && match[1] !== void 0) variables.set(match[1], kind);
  }
  return variables;
}
function greppedVariable(line, language) {
  if (language === "python") {
    return /\bassert\s+(?:not\s+)?["'][^"']*["']\s+(?:not\s+)?in\s+(\w+)/.exec(line)?.[1];
  }
  return /\bexpect\s*\(\s*(\w+)\s*\)\s*(?:\.not)?\.(?:toContain|toMatch|toMatchSnapshot|toMatchInlineSnapshot|toInclude|toStartWith|toEndWith)\s*\(/.exec(
    line
  )?.[1] ?? /\bexpect\s*\(\s*(\w+)\.(?:includes|match|indexOf|search)\s*\(/.exec(line)?.[1];
}
var READ_RULE_MESSAGES = {
  prose: {
    rule: "prose-pin",
    message: "wording of a prompt/skill/doc is pinned; assert a machine-consumed value or write no test"
  },
  source: { rule: "source-grep", message: "a source file is grepped as text; drive the module and assert behavior" }
};

// packages/shared-skills/skills/programming/scripts/typescript/check-test-junk.ts
var EXCLUDED_DIRS = /* @__PURE__ */ new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "target",
  "__pycache__",
  ".venv",
  "vendor"
]);
var TEST_FILE_PATTERNS = [
  /\.(test|spec)\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/,
  /_test\.go$/,
  /(^|\/)test_[^/]*\.py$/,
  /(^|\/)[^/]*_test\.py$/,
  /\.rs$/
];
var OPT_OUT = /test-junk-ok:\s*([a-z-]+)/;
function isTestFile(file) {
  if (!TEST_FILE_PATTERNS.some((pattern) => pattern.test(file))) return false;
  return extname3(file) !== ".rs" || /#\[cfg\(test\)\]|#\[test\]/.test(readFileSync(file, "utf8"));
}
function* walk(root) {
  if (statSync2(root).isFile()) {
    yield root;
    return;
  }
  for (const entry of readdirSync2(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!EXCLUDED_DIRS.has(entry.name)) yield* walk(join2(root, entry.name));
    } else if (entry.isFile()) {
      yield join2(root, entry.name);
    }
  }
}
function optedOut(line, rule) {
  const match = OPT_OUT.exec(line);
  return match !== null && match[1] === rule;
}
function scanFile(file) {
  const language = languageOf(file);
  if (language === void 0) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  const readVariables = collectReadVariables(lines, language);
  const findings = [];
  const report = (line, rule, message) => {
    if (!optedOut(lines[line - 1] ?? "", rule)) findings.push({ file, line, rule, message });
  };
  lines.forEach((source, index) => {
    const line = index + 1;
    for (const rule of LINE_RULES) {
      if (rule.languages.includes(language) && rule.pattern.test(source)) report(line, rule.rule, rule.message);
    }
    if (SELF_COMPARE[language].test(source)) {
      report(line, "self-compare", "the expected value is the value under test; derive it from the input");
    }
    const grepped = greppedVariable(source, language);
    const kind = grepped === void 0 ? void 0 : readVariables.get(grepped);
    if (kind !== void 0) report(line, READ_RULE_MESSAGES[kind].rule, READ_RULE_MESSAGES[kind].message);
  });
  return findings;
}
function scan(paths) {
  const findings = [];
  for (const root of paths) {
    for (const file of walk(root)) {
      if (isTestFile(file)) findings.push(...scanFile(file));
    }
  }
  return findings;
}
function main(argv) {
  const json = argv.includes("--json");
  const paths = argv.filter((arg) => arg !== "--json");
  if (paths.length === 0) {
    console.error(`usage: node "${import.meta.filename}" [--json] <file-or-dir>...`);
    return 2;
  }
  for (const path of paths) {
    try {
      statSync2(path);
    } catch {
      console.error(`error: ${path} does not exist`);
      return 2;
    }
  }
  const findings = scan(paths);
  if (json) {
    console.log(JSON.stringify({ findings, rules: RULE_IDS }, null, 2));
  } else {
    for (const finding of findings) console.log(`${finding.file}:${finding.line} ${finding.rule} ${finding.message}`);
    console.log(
      findings.length === 0 ? "check-test-junk: no findings" : `check-test-junk: ${findings.length} finding(s)`
    );
  }
  return findings.length === 0 ? 0 : 1;
}
if (true) process2.exit(main(process2.argv.slice(2)));
