#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/programming/scripts/typescript/check-no-excuse-rules.ts. Do not edit.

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
var isFile = (path2) => {
  try {
    return statSync(path2).isFile();
  } catch {
    return false;
  }
};
var realFolder = (path2) => {
  try {
    return statSync(path2).isDirectory() ? realpathSync(path2) : void 0;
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
    const path2 = join(folder, entry.name);
    if (segment !== "**" && rest.length === 0) {
      if (!onlyFiles || entry.isFile() || isFile(join(root, path2))) yield path2;
      continue;
    }
    if (entry.isFile()) continue;
    const real = entry.isDirectory() ? join(trail.at(-1), entry.name) : realFolder(join(root, path2));
    if (real === void 0 || trail.includes(real)) continue;
    yield* expand(root, path2, segment === "**" ? [segment, ...rest] : rest, onlyFiles, [...trail, real]);
  }
}
var Bun = {
  argv: process.argv,
  hash: { crc32: (data) => crc32(data) },
  sleep: (ms) => sleep(ms),
  stdin: { stream: () => Readable.toWeb(process.stdin) },
  file: (path2) => ({
    type: TYPES[extname(path2).toLowerCase()] ?? "application/octet-stream",
    text: () => readFile(path2, "utf8"),
    bytes: () => readFile(path2),
    arrayBuffer: async () => new Uint8Array(await readFile(path2)).buffer,
    stream: () => createReadStream(path2),
    exists: async () => isFile(path2)
  }),
  async write(path2, data) {
    await mkdir(dirname(path2), { recursive: true });
    await writeFile(path2, data);
  },
  which(command) {
    for (const folder of (process.env.PATH ?? "").split(delimiter)) {
      const path2 = join(folder, command);
      try {
        accessSync(path2, constants.X_OK);
        if (isFile(path2)) return path2;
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
    match(path2) {
      return matchesGlob(path2, this.pattern);
    }
  }
};

// packages/shared-skills/skills/programming/scripts/typescript/check-no-excuse-rules.ts
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process2 from "node:process";
function loadTypescriptFromCaller() {
  const callerRequire = createRequire(path.join(process2.cwd(), "no-excuse-anchor.cjs"));
  try {
    const lookupDirs = callerRequire.resolve.paths("typescript") ?? [];
    if (!lookupDirs.some((dir) => fs.existsSync(path.join(dir, "typescript")))) return reportMissingTypescript();
    const api = callerRequire("typescript/async");
    const ast = callerRequire("typescript/ast");
    if (typeof api.API === "function" && typeof ast.isAsExpression === "function") {
      return { api, ast };
    }
  } catch {
    return reportMissingTypescript();
  }
  return reportMissingTypescript();
}
function reportMissingTypescript() {
  console.error(
    `error: cannot resolve "typescript" from the caller project (${process2.cwd()}). This check needs TypeScript 7.1 or later. Do not upgrade the project for it: run it from a scratch folder that has typescript@^7.1, with absolute paths.`
  );
  process2.exit(2);
}
var typescript = loadTypescriptFromCaller();
var ts = typescript.ast;
var INCLUDED_EXTENSIONS = /* @__PURE__ */ new Set([".ts", ".tsx", ".mts", ".cts"]);
var IGNORED_DIRECTORIES = /* @__PURE__ */ new Set([
  ".git",
  ".next",
  ".nuxt",
  ".turbo",
  ".yarn",
  "coverage",
  "dist",
  "build",
  "node_modules"
]);
var OPT_OUT_RE = /\/\/\s*no-excuse-ok:\s*any/;
var CATCH_OK_RE = /\/\/\s*no-excuse-ok:\s*catch/;
var SIZE_OK_RE = /\/\/\s*allow:\s*SIZE_OK\b/;
var PURE_LOC_LIMIT = 250;
function pureLoc(source) {
  let inBlockComment = false;
  let count = 0;
  for (const line of source.split(/\r?\n/)) {
    let code = "";
    let offset = 0;
    while (offset < line.length) {
      if (inBlockComment) {
        const end2 = line.indexOf("*/", offset);
        if (end2 < 0) break;
        inBlockComment = false;
        offset = end2 + 2;
        continue;
      }
      const blockStart = line.indexOf("/*", offset);
      const lineStart = line.indexOf("//", offset);
      if (lineStart >= 0 && (blockStart < 0 || lineStart < blockStart)) {
        code += line.slice(offset, lineStart);
        break;
      }
      if (blockStart < 0) {
        code += line.slice(offset);
        break;
      }
      code += line.slice(offset, blockStart);
      const end = line.indexOf("*/", blockStart + 2);
      if (end < 0) {
        inBlockComment = true;
        break;
      }
      offset = end + 2;
    }
    if (code.trim()) count++;
  }
  return count;
}
function hasSizeMarker(source) {
  return source.split(/\r?\n/).slice(0, 10).some((line) => SIZE_OK_RE.test(line));
}
function isIncludedFile(filePath) {
  return INCLUDED_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}
function isDeclarationFile(filePath) {
  return filePath.endsWith(".d.ts") || filePath.endsWith(".d.mts") || filePath.endsWith(".d.cts");
}
function discoverFiles(inputs) {
  const files = [];
  for (const input of inputs) {
    const resolved = path.resolve(input);
    if (!fs.existsSync(resolved)) {
      console.error(`Path does not exist: ${resolved}`);
      process2.exit(2);
    }
    if (fs.statSync(resolved).isFile()) {
      if (isIncludedFile(resolved) && !isDeclarationFile(resolved)) files.push(resolved);
      continue;
    }
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (!IGNORED_DIRECTORIES.has(entry.name)) walk(path.join(dir, entry.name));
        } else if (isIncludedFile(entry.name) && !isDeclarationFile(entry.name)) {
          files.push(path.join(dir, entry.name));
        }
      }
    };
    walk(resolved);
  }
  return files;
}
function getLineText(sourceFile, line) {
  const lineStarts = sourceFile.getLineStarts();
  const start = lineStarts[line];
  const end = line + 1 < lineStarts.length ? lineStarts[line + 1] : sourceFile.getEnd();
  return sourceFile.text.slice(start, end);
}
async function parseSourceFiles(filePaths) {
  const compiler = new typescript.api.API({ cwd: process2.cwd() });
  try {
    const snapshot = await compiler.createSnapshot({ openFiles: [...filePaths] });
    try {
      const sourceFiles = await Promise.all(
        filePaths.map(async (filePath) => {
          const project = await snapshot.getDefaultProjectForFile(filePath);
          const sourceFile = await project?.program.getSourceFile(filePath);
          if (!sourceFile) {
            throw new Error(`TypeScript did not parse ${filePath}`);
          }
          return [filePath, sourceFile];
        })
      );
      return new Map(sourceFiles);
    } finally {
      await snapshot.dispose();
    }
  } finally {
    await compiler.close();
  }
}
function analyzeFile(filePath, sourceFile) {
  const source = fs.readFileSync(filePath, "utf-8");
  const violations = [];
  if (pureLoc(source) > PURE_LOC_LIMIT && !hasSizeMarker(source)) {
    violations.push({
      ruleId: "oversized-file",
      filePath,
      line: 1,
      column: 1,
      message: `file has more than ${PURE_LOC_LIMIT} pure LOC; split by responsibility or add a justified SIZE_OK marker`
    });
  }
  function pos(node) {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    return { line: line + 1, column: character + 1 };
  }
  function lineHasOptOut(node) {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    return OPT_OUT_RE.test(getLineText(sourceFile, line));
  }
  function visit(node) {
    if (ts.isAsExpression(node)) {
      const typeText = node.type.getText(sourceFile);
      if (typeText === "any") {
        const p = pos(node);
        violations.push({
          ruleId: "no-any-assertion",
          filePath,
          ...p,
          message: "`as any`: narrow with type guards or redesign the types"
        });
      }
      if (typeText === "unknown") {
        const p = pos(node);
        violations.push({ ruleId: "no-unknown-assertion", filePath, ...p, message: "`as unknown`: redesign the types" });
      }
    }
    if (ts.isEnumDeclaration(node)) {
      const p = pos(node);
      violations.push({
        ruleId: "no-enum",
        filePath,
        ...p,
        message: "`enum`: use `as const` object + literal union type"
      });
    }
    if (ts.isNonNullExpression(node)) {
      const p = pos(node);
      violations.push({
        ruleId: "no-non-null-assertion",
        filePath,
        ...p,
        message: "`x!`: use narrowing or optional chaining"
      });
    }
    if (ts.isThrowStatement(node) && node.expression) {
      const expr = node.expression;
      if (ts.isStringLiteral(expr) || ts.isNumericLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
        const p = pos(node);
        violations.push({
          ruleId: "no-throw-literal",
          filePath,
          ...p,
          message: "`throw literal`: throw an Error subclass"
        });
      }
      if (ts.isTemplateExpression(expr)) {
        const p = pos(node);
        violations.push({
          ruleId: "no-throw-literal",
          filePath,
          ...p,
          message: "`throw template`: throw an Error subclass"
        });
      }
    }
    if (ts.isVariableStatement(node)) {
      const hasExport = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      if (hasExport) {
        const flags = node.declarationList.flags;
        if (!(flags & ts.NodeFlags.Const)) {
          const p = pos(node);
          violations.push({
            ruleId: "no-mutable-export",
            filePath,
            ...p,
            message: "`export let/var`: use `export const`"
          });
        }
      }
    }
    if (ts.isTypeReferenceNode(node) || node.kind === ts.SyntaxKind.AnyKeyword) {
      if (node.kind === ts.SyntaxKind.AnyKeyword && !lineHasOptOut(node)) {
        const parent = node.parent;
        if (parent && ts.isAsExpression(parent)) {
        } else if (parent && (parent.kind === ts.SyntaxKind.Parameter || ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent) || parent.kind === ts.SyntaxKind.PropertySignature)) {
          const p = pos(node);
          violations.push({
            ruleId: "no-any-annotation",
            filePath,
            ...p,
            message: "`: any` annotation: use `unknown` and narrow"
          });
        } else if (parent && (ts.isFunctionDeclaration(parent) || ts.isMethodDeclaration(parent) || ts.isArrowFunction(parent) || ts.isFunctionExpression(parent))) {
          const p = pos(node);
          violations.push({
            ruleId: "no-explicit-any-return",
            filePath,
            ...p,
            message: "`(): any` return: use a specific type"
          });
        }
      }
    }
    if (ts.isCatchClause(node)) {
      const catchLine = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line;
      const catchLineText = getLineText(sourceFile, catchLine);
      if (!CATCH_OK_RE.test(catchLineText)) {
        const body = node.block;
        const stmts = body.statements;
        if (stmts.length === 0) {
          const p = pos(node);
          violations.push({
            ruleId: "empty-catch",
            filePath,
            ...p,
            message: "empty `catch` block: handle, re-throw, or remove the try/catch"
          });
        } else if (node.variableDeclaration) {
          const varName = node.variableDeclaration.name.getText(sourceFile);
          const blockText = body.getText(sourceFile);
          const hasInstanceof = blockText.includes(`instanceof`);
          const hasRethrow = blockText.includes(`throw ${varName}`) || blockText.includes(`throw new`);
          if (!hasInstanceof && !hasRethrow) {
            const p = pos(node);
            violations.push({
              ruleId: "catch-without-narrowing",
              filePath,
              ...p,
              message: "`catch` without `instanceof` narrowing or re-throw: narrow the error type or re-throw"
            });
          }
        }
      }
    }
    node.forEachChild(visit);
  }
  visit(sourceFile);
  const commentRanges = [...ts.getLeadingCommentRanges(source, 0) ?? []];
  const commentRegex = /\/\/\s*@ts-(ignore|expect-error)/g;
  let match;
  while ((match = commentRegex.exec(source)) !== null) {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(match.index);
    const kind = match[1];
    violations.push({
      ruleId: kind === "ignore" ? "no-ts-ignore" : "no-ts-expect-error",
      filePath,
      line: line + 1,
      column: character + 1,
      message: `\`@ts-${kind}\`: fix the underlying type`
    });
  }
  return violations;
}
function formatViolation(v) {
  return `${v.filePath}:${v.line}:${v.column}: [${v.ruleId}] ${v.message}`;
}
async function main() {
  const args = process2.argv.slice(2);
  if (args.length === 0) {
    console.error(`usage: node "${import.meta.filename}" <file-or-dir>...`);
    process2.exit(2);
  }
  const files = discoverFiles(args);
  if (files.length === 0) {
    console.error("No TypeScript files found.");
    process2.exit(2);
  }
  const sourceFiles = await parseSourceFiles(files);
  const violations = files.flatMap((filePath) => {
    const sourceFile = sourceFiles.get(filePath);
    if (!sourceFile) {
      throw new Error(`TypeScript did not parse ${filePath}`);
    }
    return analyzeFile(filePath, sourceFile);
  });
  if (violations.length === 0) {
    console.log(`No violations in ${files.length} file(s).`);
    return;
  }
  for (const v of violations) {
    console.error(formatViolation(v));
  }
  console.error(`
${violations.length} violation(s) in ${files.length} file(s).`);
  process2.exit(1);
}
await main();
