#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/github/scripts/cli.ts. Do not edit.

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
  let entries2 = [];
  try {
    entries2 = readdirSync(join(root, folder), { withFileTypes: true });
  } catch {
  }
  for (const entry of entries2) {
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
  which(command2) {
    for (const folder of (process.env.PATH ?? "").split(delimiter)) {
      const path = join(folder, command2);
      try {
        accessSync(path, constants.X_OK);
        if (isFile(path)) return path;
      } catch {
      }
    }
    return null;
  },
  spawn(argv, { cwd, env, timeout: timeout2, stdout, stderr }) {
    const pipe = (option) => option === "pipe" ? "pipe" : "ignore";
    const child = spawnChild(argv[0], argv.slice(1), {
      cwd,
      env,
      timeout: timeout2,
      stdio: ["ignore", pipe(stdout), pipe(stderr)]
    });
    return {
      stdout: child.stdout && Readable.toWeb(child.stdout),
      stderr: child.stderr && Readable.toWeb(child.stderr),
      get signalCode() {
        return child.signalCode;
      },
      exited: new Promise((resolve4, reject) => {
        child.once("error", reject);
        child.once("close", (code) => resolve4(code ?? 1));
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
    constructor(pattern2) {
      this.pattern = pattern2;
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

// packages/shared-skills/skills/github/scripts/vendor/surface/schema.ts
var described = (doc = {}) => ({
  ...doc.title === void 0 ? {} : { title: doc.title },
  ...doc.description === void 0 ? {} : { description: doc.description },
  ...doc.secret === true ? { writeOnly: true } : {}
});
var bounded = ({ minimum, maximum } = {}) => ({
  ...minimum === void 0 ? {} : { minimum },
  ...maximum === void 0 ? {} : { maximum }
});
var make = (json2) => ({ json: json2, optional: false });
var s = {
  string: (doc) => make({ type: "string", ...described(doc) }),
  number: (doc) => make({ type: "number", ...bounded(doc), ...described(doc) }),
  integer: (doc) => make({ type: "integer", ...bounded(doc), ...described(doc) }),
  boolean: (doc) => make({ type: "boolean", ...described(doc) }),
  unknown: (doc) => make(described(doc)),
  enum: (values, doc) => make({ type: "string", enum: values, ...described(doc) }),
  array: (items, doc) => make({ type: "array", items: items.json, ...described(doc) }),
  record: (values, doc) => make({
    type: "object",
    additionalProperties: values.json,
    ...described(doc)
  }),
  object: (properties, doc) => {
    const entries2 = Object.entries(properties);
    return make({
      type: "object",
      properties: Object.fromEntries(
        entries2.map(([name, value]) => [name, value.json])
      ),
      required: entries2.filter(([, value]) => !value.optional).map(([name]) => name),
      additionalProperties: false,
      ...described(doc)
    });
  },
  optional: (inner) => ({
    json: inner.json,
    optional: true
  }),
  /** A schema written elsewhere, typed as `T`. Validation covers the keywords `problems` reads. */
  json: (json2) => make(json2)
};
var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var typeOf = (value) => {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number")
    return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
};
var fits = (kind, value) => {
  const actual = typeOf(value);
  return kind === actual || kind === "number" && actual === "integer";
};
var listOf = (value) => Array.isArray(value) ? value : [];
var resolve = (schema, root) => {
  const ref = schema["$ref"];
  if (typeof ref !== "string" || !ref.startsWith("#/")) return schema;
  let at2 = root;
  for (const part of ref.slice(2).split("/"))
    at2 = isObject(at2) ? at2[part] : void 0;
  return isObject(at2) ? resolve(at2, root) : {};
};
var walk = (schema, value, path, root) => {
  const here = resolve(schema, root);
  const kind = here["type"];
  if (kind !== void 0) {
    const kinds = Array.isArray(kind) ? kind : [kind];
    if (!kinds.some((each) => fits(each, value))) {
      return [`${path}: expected ${kinds.join(" or ")}, got ${typeOf(value)}`];
    }
  }
  if (Array.isArray(here["enum"]) && !here["enum"].includes(value)) {
    return [
      `${path}: expected one of ${here["enum"].map((v) => JSON.stringify(v)).join(", ")}`
    ];
  }
  if ("const" in here && here["const"] !== value) {
    return [`${path}: expected ${JSON.stringify(here["const"])}`];
  }
  const { minimum, maximum } = here;
  if (typeof value === "number" && typeof minimum === "number" && value < minimum) {
    return [`${path}: expected at least ${minimum}`];
  }
  if (typeof value === "number" && typeof maximum === "number" && value > maximum) {
    return [`${path}: expected at most ${maximum}`];
  }
  const anyOf = [...listOf(here["anyOf"]), ...listOf(here["oneOf"])].filter(
    isObject
  );
  if (anyOf.length > 0 && anyOf.every((each) => walk(each, value, path, root).length > 0)) {
    return [`${path}: matches none of the allowed shapes`];
  }
  const all = listOf(here["allOf"]).filter(isObject).flatMap((each) => walk(each, value, path, root));
  if (Array.isArray(value) && isObject(here["items"])) {
    const items = here["items"];
    return [
      ...all,
      ...value.flatMap((item2, at2) => walk(items, item2, `${path}[${at2}]`, root))
    ];
  }
  if (!isObject(value)) return all;
  const properties = isObject(here["properties"]) ? here["properties"] : {};
  const missing2 = listOf(here["required"]).filter(
    (name) => typeof name === "string" && value[name] === void 0
  ).map((name) => `${path}.${name}: required`);
  const extra = here["additionalProperties"];
  const known = Object.keys(properties);
  let unknown = false;
  const fields2 = Object.entries(value).flatMap(([name, field3]) => {
    const declared = properties[name];
    if (isObject(declared))
      return field3 === void 0 ? [] : walk(declared, field3, `${path}.${name}`, root);
    if (extra === false) {
      unknown = true;
      const near = closest(name, known);
      return [
        `${path}.${name}: not a known field${near === void 0 ? "" : ` (did you mean ${near}?)`}`
      ];
    }
    return isObject(extra) ? walk(extra, field3, `${path}.${name}`, root) : [];
  });
  const accepted = unknown ? [`${path}: known fields are ${known.join(", ") || "none"}`] : [];
  return [...all, ...missing2, ...fields2, ...accepted];
};
var distance = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    row = next;
  }
  return row[b.length] ?? 0;
};
var closest = (name, known) => {
  const lower = name.toLowerCase();
  const scored = known.map((each) => {
    const other = each.toLowerCase();
    const contains = Math.min(lower.length, other.length) >= 3 && (other.includes(lower) || lower.includes(other));
    return { each, score: contains ? 0 : distance(lower, other) };
  }).filter(({ score }) => score <= 2).sort((a, b) => a.score - b.score);
  return scored[0]?.each;
};
var problems = (schema, value, root = schema) => walk(schema, value, "input", root);
var conforms = (schema, value) => problems(schema.json, value).length === 0;

// packages/shared-skills/skills/github/scripts/vendor/surface/surface.ts
var SurfaceError = class extends Error {
  name = "SurfaceError";
  kind;
  hint;
  constructor(kind, message, hint) {
    super(message);
    this.kind = kind;
    this.hint = hint;
  }
};
var op = (definition) => ({
  ...definition,
  invoke: async (input) => {
    const given = input ?? {};
    if (!conforms(definition.input, given)) {
      throw new SurfaceError(
        "usage",
        problems(definition.input.json, given).join("; "),
        "see the operation's input schema (--help on the CLI, inputSchema over MCP)"
      );
    }
    return definition.run(given);
  }
});
var defineSurface = (definition) => definition;
var isOp = (value) => typeof value["invoke"] === "function" && typeof value["description"] === "string";
var entries = (ops, prefix = []) => Object.entries(ops).flatMap(
  ([name, value]) => isOp(value) ? [{ path: [...prefix, name], op: value }] : entries(value, [...prefix, name])
);
function bind(ops) {
  return Object.fromEntries(
    Object.entries(ops).map(([name, value]) => [
      name,
      isOp(value) ? (input) => value.invoke(input) : bind(value)
    ])
  );
}
var field = (error, key) => {
  try {
    const value = Reflect.get(error, key);
    return typeof value === "string" && value !== "" ? value : void 0;
  } catch {
    return void 0;
  }
};
var json = (value) => {
  try {
    return JSON.stringify(value);
  } catch {
    return void 0;
  }
};
var describeError = (error) => {
  if (typeof error !== "object" || error === null) {
    return { kind: "error", message: String(error) };
  }
  const hint = field(error, "hint");
  return {
    kind: field(error, "kind") ?? field(error, "code") ?? field(error, "name") ?? "error",
    message: field(error, "message") ?? json(error) ?? "a thrown value that could not be described",
    ...hint === void 0 ? {} : { hint }
  };
};
var internalError = (value) => new SurfaceError("internal", describeError(value).message);
var isFields = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var walkFields = async (redact, record) => Object.fromEntries(
  await Promise.all(
    Object.entries(record).map(
      async ([key, value]) => [await redact(key), await walk2(redact, value)]
    )
  )
);
var walk2 = async (redact, value) => {
  if (typeof value === "string") return redact(value);
  if (Array.isArray(value))
    return Promise.all(value.map((each) => walk2(redact, each)));
  return isFields(value) ? walkFields(redact, value) : value;
};
var redactFields = async (redact, record) => redact === void 0 ? record : walkFields(redact, record);
var redactValue = async (redact, value) => {
  if (redact === void 0) return value;
  const text2 = JSON.stringify(value);
  if (text2 === void 0) return void 0;
  const plain = JSON.parse(text2);
  return walk2(redact, plain);
};

// packages/shared-skills/skills/github/scripts/vendor/surface/cli.ts
import { parseArgs } from "node:util";

// packages/shared-skills/skills/github/scripts/vendor/surface/flags.ts
var isObject2 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replaceAll("_", "-").toLowerCase();
var propertiesOf = (schema) => {
  const properties = isObject2(schema["properties"]) ? schema["properties"] : {};
  const required = Array.isArray(schema["required"]) ? schema["required"] : [];
  return Object.entries(properties).map(([name, value]) => ({
    name,
    flag: kebab(name),
    schema: isObject2(value) ? value : {},
    required: required.includes(name)
  }));
};
var kindOf = (schema) => {
  const kind = schema["type"];
  if (typeof kind === "string") return kind;
  if (Array.isArray(kind))
    return kind.find((each) => each !== "null") ?? "json";
  return Array.isArray(schema["enum"]) ? "string" : "json";
};
var typeLabel = (schema) => {
  if (Array.isArray(schema["enum"]))
    return schema["enum"].map(String).join("|");
  const kind = kindOf(schema);
  if (kind === "array")
    return `${typeLabel(isObject2(schema["items"]) ? schema["items"] : {})}...`;
  return kind === "object" ? "json" : kind;
};
var parseJson = (text2, what) => {
  try {
    return JSON.parse(text2);
  } catch {
    throw new SurfaceError(
      "usage",
      `${what} is not valid JSON (${text2.length} characters given)`,
      "check the quoting, or pass the input with --input <file|->"
    );
  }
};
var secretInArgv = (flag2) => new SurfaceError(
  "usage",
  `--${flag2} is a secret and cannot be passed as an argument`,
  "pass the whole input on stdin with --input -, or from a file with --input <file>"
);
var scalar = (schema, raw, flag2) => {
  const kind = kindOf(schema);
  if (kind === "string") return raw;
  if (kind === "boolean") {
    if (raw === "true" || raw === "false") return raw === "true";
    throw new SurfaceError(
      "usage",
      `--${flag2} takes true or false, not ${raw}`
    );
  }
  if (kind === "number" || kind === "integer") {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value)) {
      throw new SurfaceError("usage", `--${flag2} takes a number, not ${raw}`);
    }
    return value;
  }
  return parseJson(raw, `--${flag2}`);
};
var parseFlags = async (schema, argv, readStdin) => {
  const properties = propertiesOf(schema);
  const byFlag = new Map(properties.map((each) => [each.flag, each]));
  const secrets = properties.filter(
    (each) => each.schema["writeOnly"] === true
  );
  let base2 = {};
  const given = {};
  let help = false;
  let pick2;
  let stdinTaken = false;
  const stdinOnce = (flag2) => {
    if (stdinTaken)
      throw new SurfaceError(
        "usage",
        `--${flag2} -: stdin is already read by another input`
      );
    stdinTaken = true;
    return readStdin();
  };
  for (let at2 = 0; at2 < argv.length; at2 += 1) {
    const token = argv[at2] ?? "";
    if (token === "--help" || token === "-h") {
      help = true;
      continue;
    }
    if (!token.startsWith("--")) {
      throw new SurfaceError(
        "usage",
        `unexpected argument ${token}`,
        "inputs are --flags"
      );
    }
    const [name = "", inline] = token.slice(2).split(/=(.*)/s, 2);
    const next = () => {
      if (inline !== void 0) return inline;
      const value = argv[at2 + 1];
      if (value === void 0)
        throw new SurfaceError("usage", `--${name} needs a value`);
      at2 += 1;
      return value;
    };
    if (name === "pick") {
      pick2 = next().split(",").map((each) => each.trim()).filter((each) => each !== "");
      continue;
    }
    if (name === "json" || name === "input") {
      const source = next();
      const text2 = name === "json" ? source : source === "-" ? await stdinOnce(name) : await Bun.file(source).text();
      const value = parseJson(text2, `--${name}`);
      if (!isObject2(value))
        throw new SurfaceError("usage", `--${name} must be a JSON object`);
      const carried = secrets.find((each) => each.name in value);
      if (name === "json" && carried !== void 0)
        throw secretInArgv(carried.flag);
      base2 = value;
      continue;
    }
    const negated = name.startsWith("no-") ? byFlag.get(name.slice(3)) : void 0;
    if (negated !== void 0 && kindOf(negated.schema) === "boolean" && inline === void 0) {
      given[negated.name] = false;
      continue;
    }
    const fromFile = name.endsWith("-file") ? byFlag.get(name.slice(0, -5)) : void 0;
    if (fromFile !== void 0 && kindOf(fromFile.schema) === "string" && !byFlag.has(name)) {
      const source = next();
      given[fromFile.name] = source === "-" ? await stdinOnce(name) : await Bun.file(source).text();
      continue;
    }
    const property = byFlag.get(name);
    if (property === void 0) {
      const known = [...byFlag.keys()].map((flag2) => `--${flag2}`).join(", ") || "none";
      throw new SurfaceError(
        "usage",
        `unknown flag --${name}`,
        `flags: ${known}, --json, --input, --<text flag>-file <path|->, --pick a,b.c`
      );
    }
    if (secrets.includes(property)) throw secretInArgv(property.flag);
    const kind = kindOf(property.schema);
    if (kind === "boolean" && inline === void 0 && !["true", "false"].includes(argv[at2 + 1] ?? "")) {
      given[property.name] = true;
      continue;
    }
    if (kind === "array") {
      const items = isObject2(property.schema["items"]) ? property.schema["items"] : {};
      const previous = given[property.name];
      given[property.name] = [
        ...Array.isArray(previous) ? previous : [],
        scalar(items, next(), name)
      ];
      continue;
    }
    given[property.name] = scalar(property.schema, next(), name);
  }
  return { input: { ...base2, ...given }, help, pick: pick2 };
};

// packages/shared-skills/skills/github/scripts/vendor/surface/tools.ts
var toolName = (path) => path.join("_");
var matches = (patterns, name) => patterns.some(
  (pattern2) => new RegExp(
    `^${pattern2.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`
  ).test(name)
);
var objectSchema = (schema) => schema["type"] === "object" ? schema : { type: "object", additionalProperties: false };
var toolOf = ({ path, op: op2 }) => {
  const hints = op2.annotations ?? {};
  const output = op2.output?.json;
  return {
    name: toolName(path),
    ...op2.title === void 0 ? {} : { title: op2.title },
    description: op2.description,
    inputSchema: objectSchema(op2.input.json),
    ...output !== void 0 && output["type"] === "object" ? { outputSchema: output } : {},
    annotations: {
      ...op2.title === void 0 ? {} : { title: op2.title },
      readOnlyHint: hints.readOnly === true,
      destructiveHint: hints.readOnly !== true && hints.destructive !== false,
      idempotentHint: hints.idempotent === true,
      openWorldHint: hints.openWorld === true
    }
  };
};
var servedEntries = (surface2, options) => entries(surface2.ops).filter(({ path, op: op2 }) => {
  const name = toolName(path);
  if (options.readOnly === true && op2.annotations?.readOnly !== true)
    return false;
  if (options.only !== void 0 && !matches(options.only, name))
    return false;
  return !(options.exclude !== void 0 && matches(options.exclude, name));
});

// packages/shared-skills/skills/github/scripts/vendor/surface/mcp.ts
var MODERN_VERSIONS = ["2026-07-28"];
var LEGACY_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05"
];
var META = "io.modelcontextprotocol/";
var ERRORS = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  headerMismatch: -32020,
  unsupportedVersion: -32022
};
var isObject3 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var Refusal = class {
  code;
  message;
  constructor(code, message) {
    this.code = code;
    this.message = message;
  }
};
var failure = (id, code, message, data) => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: { code, message, ...data === void 0 ? {} : { data } }
});
var mcpHandler = (surface2, options = {}) => {
  const served = servedEntries(surface2, options);
  const byName = new Map(served.map((entry) => [toolName(entry.path), entry]));
  const tools = served.map(toolOf);
  const serverInfo = { name: surface2.name, version: surface2.version };
  const instructions = surface2.instructions === void 0 ? {} : { instructions: surface2.instructions };
  const call = async (params) => {
    const name = params["name"];
    const entry = typeof name === "string" ? byName.get(name) : void 0;
    if (entry === void 0)
      return new Refusal(ERRORS.invalidParams, `Unknown tool: ${String(name)}`);
    try {
      const value = await redactValue(
        surface2.redact,
        await entry.op.invoke(params["arguments"] ?? {})
      );
      const text2 = value === void 0 ? "null" : JSON.stringify(value, null, 2);
      return {
        content: [{ type: "text", text: text2 }],
        ...isObject3(value) ? { structuredContent: value } : {},
        isError: false
      };
    } catch (error) {
      let reported;
      try {
        reported = error instanceof Error ? error : internalError(error);
      } catch {
        reported = internalError(error);
      }
      const { kind, message, hint } = describeError(reported);
      const said = `${kind}: ${message}${hint === void 0 ? "" : `
hint: ${hint}`}`;
      return { content: [{ type: "text", text: said }], isError: true };
    }
  };
  const serve = async (method, params, modern) => {
    switch (method) {
      case "ping":
        return {};
      case "tools/list":
        return modern ? { tools, ttlMs: 3e5, cacheScope: "public" } : { tools };
      case "tools/call":
        return call(params);
      default:
        return new Refusal(
          ERRORS.methodNotFound,
          `Method not found: ${method}`
        );
    }
  };
  const respond = (id, result, modern) => {
    if (result instanceof Refusal)
      return failure(id, result.code, result.message);
    if (!modern) return { jsonrpc: "2.0", id, result };
    return {
      jsonrpc: "2.0",
      id,
      result: {
        resultType: "complete",
        ...result,
        _meta: { [`${META}serverInfo`]: serverInfo }
      }
    };
  };
  const answer = async (message, connection) => {
    if (!isObject3(message) || message["jsonrpc"] !== "2.0") {
      return failure(
        isObject3(message) ? message["id"] : null,
        ERRORS.invalidRequest,
        "Invalid Request"
      );
    }
    const { id, method } = message;
    const params = isObject3(message["params"]) ? message["params"] : {};
    if (typeof method !== "string") return void 0;
    if (!("id" in message)) return void 0;
    if (method === "initialize") {
      const asked = params["protocolVersion"];
      const version2 = LEGACY_VERSIONS.find((each) => each === asked) ?? LEGACY_VERSIONS[0];
      connection.legacy = version2;
      return respond(
        id,
        {
          protocolVersion: version2,
          capabilities: { tools: { listChanged: false } },
          serverInfo,
          ...instructions
        },
        false
      );
    }
    const meta = isObject3(params["_meta"]) ? params["_meta"] : {};
    const version = meta[`${META}protocolVersion`];
    if (version === void 0 && connection.legacy !== void 0)
      return respond(id, await serve(method, params, false), false);
    if (typeof version !== "string" || !isObject3(meta[`${META}clientCapabilities`])) {
      return failure(
        id,
        ERRORS.invalidParams,
        `Invalid params: _meta must carry ${META}protocolVersion and ${META}clientCapabilities (or send initialize first; supported: ${[...MODERN_VERSIONS, ...LEGACY_VERSIONS].join(", ")})`
      );
    }
    if (!MODERN_VERSIONS.some((each) => each === version)) {
      return failure(
        id,
        ERRORS.unsupportedVersion,
        "Unsupported protocol version",
        { supported: [...MODERN_VERSIONS], requested: version }
      );
    }
    if (method === "server/discover") {
      return respond(
        id,
        {
          supportedVersions: [...MODERN_VERSIONS],
          capabilities: { tools: {} },
          ...instructions,
          ttlMs: 3e5,
          cacheScope: "public"
        },
        true
      );
    }
    return respond(id, await serve(method, params, true), true);
  };
  const redact = async (reply) => {
    const cleaned = await redactFields(surface2.redact, reply);
    return { ...cleaned, jsonrpc: "2.0", id: cleaned["id"] };
  };
  const handle = async (message, connection) => {
    const reply = await answer(message, connection);
    return reply === void 0 ? void 0 : redact(reply);
  };
  return { tools, handle, redact };
};

// packages/shared-skills/skills/github/scripts/vendor/surface/help.ts
var firstLine = (text2) => text2.split("\n")[0] ?? "";
var command = (path) => path.map(kebab).join(" ");
var listing = (ops, prefix, depth) => Object.entries(ops).flatMap(([name, value]) => {
  const path = command([...prefix, name]);
  return isOp(value) ? [`  ${path.padEnd(28)} ${firstLine(value.description)}`] : depth > 0 ? listing(value, [...prefix, name], depth - 1) : [
    `  ${path.padEnd(28)} (${Object.keys(value).length} commands: ${path} --help)`
  ];
});
var overview = (surface2, cli, ops, prefix) => [
  prefix.length === 0 ? `${surface2.name} ${surface2.version}${surface2.description === void 0 ? "" : `: ${surface2.description}`}` : `${cli} ${command(prefix)}`,
  "",
  `usage: ${cli} ${command([...prefix, "<command>"])} [--flags | --json '{...}' | --input file]`,
  "",
  "commands:",
  ...listing(ops, prefix, prefix.length === 0 ? 0 : 1),
  ...prefix.length === 0 ? [
    `  ${"mcp".padEnd(28)} serve every command as an MCP server (mcp --help)`
  ] : []
].join("\n");
var opHelp = (cli, path, op2) => {
  const flags = propertiesOf(op2.input.json).map((each) => {
    const said = typeof each.schema["description"] === "string" ? each.schema["description"] : "";
    const secret = each.schema["writeOnly"] === true ? "(secret: --input only) " : "";
    return `  --${`${each.flag} <${typeLabel(each.schema)}>`.padEnd(34)} ${each.required ? "(required) " : ""}${secret}${firstLine(said)}`;
  });
  const hints = Object.entries(op2.annotations ?? {}).filter(([, on]) => on).map(([hint]) => hint);
  return [
    `${cli} ${command(path)}: ${op2.description}`,
    "",
    ...flags.length === 0 ? ["takes no input"] : ["flags:", ...flags],
    "  --json <object>, --input <file|->    the whole input as JSON; flags override its fields",
    "  --<text flag>-file <file|->          a text field read from a file or stdin (e.g. --body-file notes.md)",
    "  --pick <a,b.c>                       print only these dotted fields (each item of a list)",
    "",
    `mcp tool: ${toolName(path)}${hints.length === 0 ? "" : ` (${hints.join(", ")})`}`
  ].join("\n");
};
var mcpHelp = (cli) => [
  `usage: ${cli} mcp [--read-only] [--only pattern,...] [--exclude pattern,...]`,
  "",
  "Serves stdio (one JSON-RPC message per line).",
  "Speaks MCP 2026-07-28 (stateless) and the initialize-based revisions back to 2024-11-05."
].join("\n");

// packages/shared-skills/skills/github/scripts/vendor/surface/pick.ts
var isObject4 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var get = (value, path) => path.reduce(
  (at2, key) => isObject4(at2) ? at2[key] : void 0,
  value
);
var projectOne = (value, paths) => {
  if (!isObject4(value)) return value;
  const out = {};
  for (const path of paths) out[path] = get(value, path.split("."));
  return out;
};
var pick = (result, paths) => {
  if (paths.length === 0) return result;
  if (Array.isArray(result))
    return result.map((each) => projectOne(each, paths));
  const items = isObject4(result) ? result["items"] : void 0;
  const namesWrapperKey = (path) => isObject4(result) && Object.hasOwn(result, path.split(".")[0] ?? "");
  if (isObject4(result) && Array.isArray(items) && !paths.some(namesWrapperKey))
    return { ...result, items: items.map((each) => projectOne(each, paths)) };
  return projectOne(result, paths);
};

// packages/shared-skills/skills/github/scripts/vendor/surface/stdio.ts
var serveStdio = async (handler, streams) => {
  const connection = { legacy: void 0 };
  const inFlight = /* @__PURE__ */ new Set();
  const answer = async (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      streams.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: ERRORS.parse, message: "Parse error" }
        })
      );
      return;
    }
    const reply = await handler.handle(message, connection);
    if (reply !== void 0) streams.write(JSON.stringify(reply));
  };
  const decoder = new TextDecoder();
  let pending = "";
  const take2 = (text2) => {
    pending += text2;
    let end = pending.indexOf("\n");
    while (end >= 0) {
      const line = pending.slice(0, end).trim();
      pending = pending.slice(end + 1);
      if (line !== "") {
        const work = answer(line);
        inFlight.add(work);
        void work.finally(() => inFlight.delete(work));
      }
      end = pending.indexOf("\n");
    }
  };
  for await (const chunk of streams.input)
    take2(decoder.decode(chunk, { stream: true }));
  take2(`${decoder.decode()}
`);
  await Promise.all(inFlight);
};

// packages/shared-skills/skills/github/scripts/vendor/surface/cli.ts
var processIo = () => ({
  out: (text2) => process.stdout.write(`${text2}
`),
  err: (text2) => process.stderr.write(`${text2}
`),
  stdin: () => Bun.stdin.stream(),
  env: process.env,
  stopped: () => new Promise((resolve4) => {
    process.once("SIGINT", () => resolve4());
    process.once("SIGTERM", () => resolve4());
  })
});
var bearerOf = (argv, env) => {
  const { values } = parseArgs({
    args: [...argv],
    options: { "token-env": { type: "string" } },
    strict: false
  });
  const name = values["token-env"];
  const value = typeof name === "string" ? env[name] : void 0;
  return value === void 0 || value === "" ? void 0 : value;
};
var serveMcp = async (surface2, cli, argv, io, say) => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      "read-only": { type: "boolean" },
      only: { type: "string" },
      exclude: { type: "string" },
      help: { type: "boolean", short: "h" }
    }
  });
  if (values.help === true) {
    await say.out(mcpHelp(cli));
    return 0;
  }
  const split = (text2) => text2 === void 0 ? void 0 : text2.split(",").map((each) => each.trim());
  const only = split(values.only);
  const exclude = split(values.exclude);
  const options = {
    ...values["read-only"] === true ? { readOnly: true } : {},
    ...only === void 0 ? {} : { only },
    ...exclude === void 0 ? {} : { exclude }
  };
  const handler = mcpHandler(surface2, options);
  await serveStdio(handler, { input: io.stdin(), write: io.out });
  return 0;
};
var runCli = async (surface2, argv, given = {}) => {
  const io = { ...processIo(), ...given };
  const cli = given.cli ?? surface2.name;
  const bearer = argv[0] === "mcp" ? bearerOf(argv.slice(1), io.env) : void 0;
  const redact = async (text2) => {
    const hidden = bearer === void 0 ? text2 : text2.replaceAll(bearer, "[redacted]");
    return surface2.redact === void 0 ? hidden : surface2.redact(hidden);
  };
  const say = {
    out: async (text2) => io.out(await redact(text2)),
    err: async (text2) => io.err(await redact(text2))
  };
  try {
    if (argv[0] === "mcp")
      return await serveMcp(
        { ...surface2, redact },
        cli,
        argv.slice(1),
        io,
        say
      );
    let ops = surface2.ops;
    const path = [];
    for (const word3 of argv) {
      if (word3.startsWith("-")) break;
      const found = Object.entries(ops).find(([key2]) => kebab(key2) === word3);
      if (found === void 0) {
        const meant = Object.hasOwn(ops, word3) ? [...path, word3] : path;
        throw new SurfaceError(
          "usage",
          `unknown command ${[command(path), word3].filter((part) => part !== "").join(" ")}`,
          `run ${[cli, command(meant), "--help"].filter((part) => part !== "").join(" ")}`
        );
      }
      const [key, next] = found;
      path.push(key);
      if (isOp(next)) {
        const rest = argv.slice(path.length);
        const parsed = await parseFlags(
          next.input.json,
          rest,
          () => new Response(io.stdin()).text()
        );
        if (parsed.help) {
          await say.out(opHelp(cli, path, next));
          return 0;
        }
        const result = await next.invoke(parsed.input);
        if (result !== void 0)
          await say.out(
            JSON.stringify(
              await redactValue(
                redact,
                parsed.pick === void 0 ? result : pick(result, parsed.pick)
              ),
              null,
              2
            )
          );
        return next.exitStatus?.(result) ?? 0;
      }
      ops = next;
    }
    await say.out(overview(surface2, cli, ops, path));
    return argv.length === path.length || argv.includes("--help") || argv.includes("-h") ? 0 : 2;
  } catch (error) {
    let reported;
    try {
      reported = error instanceof Error ? error : internalError(error);
    } catch {
      reported = internalError(error);
    }
    const { kind, message, hint } = describeError(reported);
    await say.err(`error: ${kind}: ${message}`);
    if (hint !== void 0) await say.err(`hint: ${hint}`);
    return kind === "usage" ? 2 : 1;
  }
};

// packages/shared-skills/skills/github/scripts/src/fields.ts
var repoField = s.optional(
  s.string({
    description: "owner/name (a github.com URL works too). Defaults to the git origin of the current directory."
  })
);
var numberField = s.integer({
  description: "Pull request or issue number."
});
var limitField = (fallback) => s.optional(
  s.integer({
    description: `Maximum items to return (default ${fallback}).`
  })
);
var reads = {
  readOnly: true,
  idempotent: true,
  openWorld: true
};
var writes = { destructive: false, openWorld: true };
var irreversible = { destructive: true, openWorld: true };
var enc = encodeURIComponent;

// packages/shared-skills/skills/github/scripts/src/read.ts
var isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
var bad = (what) => new SurfaceError(
  "invalid_response",
  `GitHub response has no ${what}`,
  "inspect the raw body with `api rest`; the endpoint or its shape may differ"
);
var obj = (x, what) => {
  if (!isObj(x)) throw bad(what);
  return x;
};
var arr = (x, what) => {
  if (!Array.isArray(x)) throw bad(what);
  return x;
};
var at = (x, ...keys) => keys.reduce((cur, k) => isObj(cur) ? cur[k] : void 0, x);
var str = (x, ...keys) => {
  const v = at(x, ...keys);
  if (typeof v !== "string") throw bad(keys.join("."));
  return v;
};
var optStr = (x, ...keys) => {
  const v = at(x, ...keys);
  return typeof v === "string" ? v : null;
};
var num = (x, ...keys) => {
  const v = at(x, ...keys);
  if (typeof v !== "number") throw bad(keys.join("."));
  return v;
};
var optNum = (x, ...keys) => {
  const v = at(x, ...keys);
  return typeof v === "number" ? v : null;
};
var bool = (x, ...keys) => at(x, ...keys) === true;
var nodes = (x, ...keys) => {
  const v = at(x, ...keys, "nodes");
  return Array.isArray(v) ? v : [];
};
var names = (x, key, ...keys) => nodes(x, ...keys).flatMap((n) => {
  const v = at(n, key);
  return typeof v === "string" ? [v] : [];
});

// packages/shared-skills/skills/github/scripts/src/search-page.ts
var searchPage = async (gh, path, max, query, accept) => {
  let total = 0;
  let incomplete = false;
  let first = true;
  const raw = await gh.list(path, Math.max(1, Math.min(max, 1e3)), {
    query,
    key: "items",
    ...accept === void 0 ? {} : { accept },
    onPage: (body2) => {
      if (first) {
        total = num(body2, "total_count");
        first = false;
      }
      incomplete ||= at(body2, "incomplete_results") === true;
    }
  });
  const items = raw.slice(0, Math.max(0, max));
  return { raw: items, total, incomplete, truncated: incomplete || total > items.length };
};

// packages/shared-skills/skills/github/scripts/src/search.ts
var issueItem = (i) => ({
  repo: (optStr(i, "repository_url") ?? "").replace(/^.*\/repos\//, ""),
  number: num(i, "number"),
  title: str(i, "title"),
  state: str(i, "state"),
  isPr: at(i, "pull_request") !== void 0,
  merged: optStr(i, "pull_request", "merged_at") !== null,
  draft: bool(i, "draft"),
  author: optStr(i, "user", "login"),
  url: str(i, "html_url"),
  createdAt: optStr(i, "created_at"),
  updatedAt: optStr(i, "updated_at")
});
var unsearchable = (error) => {
  if (error instanceof SurfaceError && /cannot be searched/i.test(error.message))
    throw new SurfaceError(
      "not_found",
      error.message,
      "a repo: or user: qualifier names something this token cannot see, or it was renamed; check it with repo.view"
    );
  throw error;
};
var searchRaw = async (gh, q, limit, sort = "updated") => {
  const query = sort === "best" ? { q } : { q, sort, order: "desc" };
  return searchPage(gh, "search/issues", limit, query).catch(unsearchable);
};
var searchItems = async (gh, q, limit, sort) => {
  const { raw, ...page2 } = await searchRaw(gh, q, limit, sort);
  return {
    ...page2,
    items: raw.map(issueItem)
  };
};
var scoped = (q, repo, extra) => [q, repo === void 0 ? "" : `repo:${repo}`, extra].filter(Boolean).join(" ");
var searchOps = (gh) => ({
  issues: op({
    description: "Search issues and pull requests with GitHub search syntax (is:open label:bug author:x ...). `type` narrows to issues or PRs. Replaces `gh search issues` / `gh search prs`.",
    input: s.object({
      query: s.string({ description: "GitHub issue search syntax." }),
      type: s.optional(s.enum(["issue", "pr", "any"])),
      repo: s.optional(s.string({ description: "owner/name to scope to." })),
      sort: s.optional(
        s.enum(["updated", "created", "comments", "reactions", "best"], {
          description: "Default updated (newest first); best is GitHub's best match."
        })
      ),
      limit: limitField(30)
    }),
    annotations: reads,
    run: ({ query, type, repo, sort, limit }) => searchItems(
      gh,
      scoped(
        query,
        repo,
        type === "pr" ? "is:pr" : type === "issue" ? "is:issue" : ""
      ),
      limit ?? 30,
      sort
    )
  }),
  code: op({
    description: "Search code (GitHub code search syntax) with matching fragments. Replaces `gh search code`.",
    input: s.object({
      query: s.string(),
      repo: s.optional(s.string()),
      limit: limitField(20)
    }),
    annotations: reads,
    run: async ({ query, repo, limit }) => {
      const { raw, total, truncated } = await searchPage(
        gh,
        "search/code",
        limit ?? 20,
        { q: scoped(query, repo, "") },
        "application/vnd.github.text-match+json"
      );
      const items = raw.map((c) => ({
        repo: str(c, "repository", "full_name"),
        path: str(c, "path"),
        url: str(c, "html_url"),
        fragments: [at(c, "text_matches")].flat().flatMap((m) => {
          const f = optStr(m, "fragment");
          return f === null ? [] : [f];
        })
      }));
      return { total, items, truncated };
    }
  }),
  repos: op({
    description: "Search repositories. Replaces `gh search repos`.",
    input: s.object({ query: s.string(), limit: limitField(20) }),
    annotations: reads,
    run: async ({ query, limit }) => {
      const { raw, total, truncated } = await searchPage(gh, "search/repositories", limit ?? 20, { q: query });
      const items = raw.map((r) => ({
        repo: str(r, "full_name"),
        description: optStr(r, "description"),
        stars: num(r, "stargazers_count"),
        url: str(r, "html_url"),
        pushedAt: optStr(r, "pushed_at")
      }));
      return { total, items, truncated };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/account.ts
var SEARCH_LIMIT = 25;
var NOTIFICATION_LIMIT = 300;
var EVENT_LIMIT = 200;
var FETCH_WIDTH = 10;
var PREVIEW = 200;
var inScope = (scope, repo, owner) => repo !== null && (scope.org === void 0 || owner?.toLowerCase() === scope.org.toLowerCase()) && !scope.exclude.some((x) => x.toLowerCase() === repo.toLowerCase());
var preview = (body2) => body2?.slice(0, PREVIEW) ?? null;
var searchItems2 = async (gh, q) => (await searchRaw(gh, q, SEARCH_LIMIT)).raw.map((i) => ({
  repo: (optStr(i, "repository_url") ?? "").replace(/^.*\/repos\//, ""),
  number: num(i, "number"),
  title: str(i, "title"),
  url: str(i, "html_url"),
  updatedAt: optStr(i, "updated_at")
}));
var commentMentioning = async (gh, url, login3) => {
  try {
    const c = await gh.rest("GET", new URL(url).pathname.slice(1));
    const body2 = optStr(c, "body") ?? "";
    return body2.toLowerCase().includes(`@${login3.toLowerCase()}`) ? { body: body2, url: optStr(c, "html_url") } : void 0;
  } catch (error) {
    if (error instanceof SurfaceError && (error.kind === "not_found" || error.kind === "forbidden"))
      return void 0;
    throw error;
  }
};
var mentions = async (gh, login3, scope) => {
  const notes = (await gh.list("notifications", NOTIFICATION_LIMIT, {
    query: { participating: true, all: true }
  })).flatMap((n) => {
    const repo = optStr(n, "repository", "full_name");
    const comment3 = optStr(n, "subject", "latest_comment_url");
    return optStr(n, "reason") === "mention" && comment3 !== null && inScope(scope, repo, optStr(n, "repository", "owner", "login")) ? [{ repo, comment: comment3, n }] : [];
  });
  const out = [];
  for (let i = 0; i < notes.length; i += FETCH_WIDTH) {
    const batch = notes.slice(i, i + FETCH_WIDTH);
    const found = await Promise.all(
      batch.map((x) => commentMentioning(gh, x.comment, login3))
    );
    for (const [j, hit] of found.entries()) {
      const note = batch[j];
      if (hit === void 0 || note === void 0) continue;
      const number = Number(
        (optStr(note.n, "subject", "url") ?? "").split("/").pop()
      );
      out.push({
        repo: note.repo,
        number: Number.isInteger(number) ? number : null,
        title: optStr(note.n, "subject", "title"),
        url: hit.url,
        preview: preview(hit.body)
      });
    }
  }
  return out;
};
var activityEntry = (e) => {
  const action = optStr(e, "payload", "action");
  switch (optStr(e, "type") ?? "") {
    case "IssuesEvent":
      return action === "opened" ? { reason: "new issue", subject: "issue", comment: false } : void 0;
    case "PullRequestEvent":
      return action === "opened" ? { reason: "new PR", subject: "pull_request", comment: false } : void 0;
    case "IssueCommentEvent":
      return { reason: "comment", subject: "issue", comment: true };
    case "PullRequestReviewCommentEvent":
      return { reason: "comment", subject: "pull_request", comment: true };
    default:
      return void 0;
  }
};
var activity = async (gh, login3, scope) => (await gh.list(`users/${enc(login3)}/received_events`, EVENT_LIMIT)).flatMap(
  (e) => {
    const kind = activityEntry(e);
    if (kind === void 0) return [];
    const repo = optStr(e, "repo", "name");
    const owner = optStr(e, "org", "login") ?? repo?.split("/")[0] ?? null;
    const subject = at(e, "payload", kind.subject);
    const number = optNum(subject, "number");
    if (number === null || !inScope(scope, repo, owner)) return [];
    return [
      {
        repo,
        number,
        title: optStr(subject, "title"),
        url: kind.comment ? optStr(e, "payload", "comment", "html_url") : optStr(subject, "html_url"),
        reason: kind.reason,
        preview: kind.comment ? preview(optStr(e, "payload", "comment", "body")) : null,
        createdAt: optStr(e, "created_at")
      }
    ];
  }
);
var statusOp = (gh) => op({
  description: "The authenticated user's open assigned issues and PRs, open review requests, recent comments mentioning them and new issues, PRs and comments in watched repositories. `org` limits every section to one organization; `exclude` drops owner/name repos. Replaces `gh status`.",
  input: s.object({
    org: s.optional(s.string()),
    exclude: s.optional(
      s.array(s.string(), { description: "owner/name repos to leave out." })
    )
  }),
  annotations: reads,
  run: async ({ org, exclude }) => {
    const scope = { org, exclude: exclude ?? [] };
    const filter = [
      "state:open archived:false",
      org === void 0 ? "" : `org:${org}`,
      ...scope.exclude.map((x) => `-repo:${x}`)
    ].filter(Boolean).join(" ");
    const login3 = str(await gh.rest("GET", "user"), "login");
    const [assignedIssues, assignedPrs, reviewRequests, mentioned, recent] = await Promise.all([
      searchItems2(gh, `assignee:@me is:issue ${filter}`),
      searchItems2(gh, `assignee:@me is:pr ${filter}`),
      searchItems2(gh, `review-requested:@me is:pr ${filter}`),
      mentions(gh, login3, scope),
      activity(gh, login3, scope)
    ]);
    return {
      login: login3,
      assignedIssues,
      assignedPrs,
      reviewRequests,
      mentions: mentioned,
      activity: recent
    };
  }
});
var orgOps = (gh) => ({
  list: op({
    description: "Logins of the organizations the authenticated user belongs to. Replaces `gh org list`.",
    input: s.object({ limit: limitField(30) }),
    annotations: reads,
    run: async ({ limit }) => {
      const max = limit ?? 30;
      const raw = await gh.list("user/orgs", max + 1);
      return { items: raw.slice(0, max).map((o) => str(o, "login")), truncated: raw.length > max };
    }
  })
});
var tokenSource = (env, tokenInjected) => {
  if (tokenInjected) return "injected";
  const name = env["GH_TOKEN"] !== void 0 ? "GH_TOKEN" : env["GITHUB_TOKEN"] !== void 0 ? "GITHUB_TOKEN" : void 0;
  return name !== void 0 && env[name] !== "" ? name : "gh";
};
var authOps = (gh, env = process.env, tokenInjected = false) => ({
  status: op({
    description: "The account behind the token: login, name, OAuth scopes (null for fine-grained and app tokens, which report none) and where the token came from (GH_TOKEN, GITHUB_TOKEN, the gh login, or `injected` for a token provider passed to createClient). The token itself is never returned. Replaces `gh auth status`.",
    input: s.object({}),
    annotations: reads,
    run: async () => {
      const [user, headers] = await Promise.all([
        gh.rest("GET", "user"),
        gh.headers("user")
      ]);
      const scopes = headers.get("x-oauth-scopes");
      return {
        host: "github.com",
        login: str(user, "login"),
        name: optStr(user, "name"),
        scopes: scopes === null ? null : scopes.split(",").map((x) => x.trim()).filter(Boolean),
        tokenSource: tokenSource(env, tokenInjected)
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/run-log-jobs.ts
var FAILED = /* @__PURE__ */ new Set(["failure", "timed_out", "startup_failure", "cancelled"]);
var toJob = (j) => ({
  id: num(j, "id"),
  name: str(j, "name"),
  status: str(j, "status"),
  conclusion: optStr(j, "conclusion"),
  startedAt: optStr(j, "started_at"),
  steps: arr(at(j, "steps") ?? [], "steps").map((st) => ({
    number: num(st, "number"),
    name: str(st, "name"),
    status: str(st, "status"),
    conclusion: optStr(st, "conclusion"),
    startedAt: optStr(st, "started_at"),
    completedAt: optStr(st, "completed_at")
  }))
});
var ran = (j) => j.conclusion !== "skipped" && !(j.conclusion === "cancelled" && !j.steps.some((st) => st.conclusion !== "skipped" && st.startedAt !== null));
var selectJobs = async (gh, full, input) => {
  if (input.jobId !== void 0) {
    const job = toJob(await gh.rest("GET", `repos/${full}/actions/jobs/${input.jobId}`));
    return { jobs: [job], observed: [job], truncated: false };
  }
  if (input.runId === void 0)
    throw new SurfaceError(
      "usage",
      "pass runId or jobId",
      "find run ids with `run list` or `pr checks`"
    );
  const max = 300;
  const path = input.attempt === void 0 ? `repos/${full}/actions/runs/${input.runId}/jobs` : `repos/${full}/actions/runs/${input.runId}/attempts/${input.attempt}/jobs`;
  const observed = [];
  const raw = await gh.list(path, max + 1, {
    query: { filter: "latest" },
    key: "jobs",
    keep: (row) => {
      const job = toJob(row);
      observed.push(job);
      return ran(job) && (input.allJobs === true || FAILED.has(job.conclusion ?? ""));
    }
  });
  return { jobs: raw.slice(0, max).map(toJob), observed, truncated: raw.length > max };
};

// packages/shared-skills/skills/github/scripts/src/run-logs.ts
import { join as join2 } from "node:path";
var STAMP = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) /;
var DEFAULT_MAX_BYTES = 1e6;
var pattern = (grep) => {
  if (grep === void 0) return void 0;
  const source = grep.replace(/^\(\?i\)/, "");
  try {
    return new RegExp(source, "i");
  } catch (error) {
    throw new SurfaceError(
      "usage",
      `grep is not a valid JavaScript regular expression: ${error instanceof Error ? error.message : String(error)}`,
      'matching is already case-insensitive; escape [ ] ( ) and use JavaScript syntax, e.g. "##\\\\[error\\\\]"'
    );
  }
};
var pickStep = (job, step) => {
  const byNumber2 = typeof step === "number" ? step : /^\d+$/.test(step) ? Number(step) : void 0;
  const found = job.steps.find(
    (st) => byNumber2 !== void 0 ? st.number === byNumber2 : st.name.toLowerCase().includes(String(step).toLowerCase())
  );
  if (found === void 0)
    throw new SurfaceError(
      "not_found",
      `job ${job.id} has no step ${JSON.stringify(step)}`,
      `its steps: ${job.steps.map((st) => `${st.number} ${st.name}`).join(", ")}`
    );
  return found;
};
var inStep = (stamp, st) => {
  if (stamp === void 0 || st.startedAt === null) return false;
  const t = Math.floor(Date.parse(stamp) / 1e3);
  const from = Math.floor(Date.parse(st.startedAt) / 1e3);
  const to = st.completedAt === null ? Number.POSITIVE_INFINITY : Math.floor(Date.parse(st.completedAt) / 1e3);
  return t >= from && t <= to;
};
var stepLines = (stamped, job, st) => {
  const marker = (s2) => stamped.findIndex((l) => l.replace(STAMP, "") === `##[group]${s2.name}`);
  const start = marker(st);
  if (start === -1)
    return stamped.filter((l) => inStep(STAMP.exec(l)?.[1], st));
  const later = job.steps.filter((s2) => s2.number > st.number).map(marker).filter((i) => i > start);
  const end = st.completedAt === null ? Number.POSITIVE_INFINITY : Math.floor(Date.parse(st.completedAt) / 1e3);
  return stamped.slice(start, later.length === 0 ? void 0 : Math.min(...later)).filter((l) => {
    const stamp = STAMP.exec(l)?.[1];
    return stamp === void 0 || Math.floor(Date.parse(stamp) / 1e3) <= end;
  });
};
var runIdField = s.integer({
  description: "Workflow run id (the number in .../actions/runs/<id>)."
});
var runLogOps = (gh) => ({
  logs: op({
    description: "Job logs, timestamps stripped. By default the failed jobs of a run (cancelled counts as failed), the last 150 lines each; allJobs for every job that ran, jobId for one job (also a successful or running one), attempt for an earlier run attempt, step (name or number) for one step. head, tail, full, grep and maxBytes shape the lines; output writes each job's log to a file in that directory instead of returning lines. Each job is read on its own: an unavailable or empty log comes back as that job's error (kind empty_log for an empty download). With no matching job, items is empty and note says why. Replaces `gh run view --log-failed`, `--log`, `--job`, `--attempt` and `gh api .../jobs/{id}/logs`.",
    input: s.object({
      repo: repoField,
      runId: s.optional(runIdField),
      jobId: s.optional(
        s.integer({ description: "One job id; overrides runId." })
      ),
      attempt: s.optional(
        s.integer({ description: "Run attempt (default the latest)." })
      ),
      allJobs: s.optional(
        s.boolean({ description: "Every job that ran, not only failed ones." })
      ),
      step: s.optional(
        s.json({
          anyOf: [{ type: "integer" }, { type: "string" }],
          description: "Only this step: its number (see run.job), or part of its name."
        })
      ),
      tail: s.optional(
        s.integer({ description: "Last N lines per job (default 150)." })
      ),
      head: s.optional(
        s.integer({
          description: "First N lines per job instead of the tail."
        })
      ),
      full: s.optional(
        s.boolean({ description: "Every line (up to maxBytes)." })
      ),
      grep: s.optional(
        s.string({
          description: "Case-insensitive JavaScript regular expression; keep only matching lines (applied before head/tail)."
        })
      ),
      maxBytes: s.optional(
        s.integer({
          description: `Cap per job on the returned or written text (default ${DEFAULT_MAX_BYTES}).`
        })
      ),
      output: s.optional(
        s.string({
          description: "Directory to write <jobId>.log files into; lines are then not returned."
        })
      )
    }),
    annotations: reads,
    run: async (input) => {
      const r = await gh.repo(input.repo);
      const match = pattern(input.grep);
      const { jobs, observed, truncated } = await selectJobs(gh, r.full, input);
      if (jobs.length === 0) {
        const run = input.runId === void 0 ? void 0 : await gh.rest("GET", `repos/${r.full}/actions/runs/${input.runId}`).catch(() => void 0);
        return {
          repo: r.full,
          items: [],
          truncated,
          note: observed.length === 0 ? `run ${input.runId} has no jobs (status ${optStr(run, "status")}, conclusion ${optStr(run, "conclusion")}): it may have failed to start` : `no ${input.allJobs === true ? "" : "failed "}job has run yet (run status ${optStr(run, "status")}); jobs: ${observed.map((j) => `${j.name} ${j.conclusion ?? j.status}`).join(", ")}`
        };
      }
      const cap = input.maxBytes ?? DEFAULT_MAX_BYTES;
      const items = await Promise.all(
        jobs.map(async (j) => {
          const base2 = { jobId: j.id, name: j.name, conclusion: j.conclusion };
          try {
            const step = input.step === void 0 ? void 0 : pickStep(j, input.step);
            const raw = await gh.logs(
              `repos/${r.full}/actions/jobs/${j.id}/logs`
            );
            if (raw.trim() === "")
              throw new SurfaceError(
                "empty_log",
                `the log download for job ${j.id} (${j.conclusion ?? j.status}) returned an empty body`
              );
            const stamped = raw.trimEnd().split(/\r?\n/);
            const scoped4 = step === void 0 ? stamped : stepLines(stamped, j, step);
            const lines = scoped4.map((l) => l.replace(STAMP, ""));
            const kept = match === void 0 ? lines : lines.filter((l) => match.test(l));
            const chosen = input.full === true ? kept : input.head !== void 0 ? kept.slice(0, input.head) : kept.slice(-(input.tail ?? 150));
            const text2 = chosen.join("\n");
            const bytes = Buffer.byteLength(text2);
            const clipped = bytes > cap ? Buffer.from(text2).subarray(0, cap).toString() : text2;
            const shape = {
              ...base2,
              ...step === void 0 ? {} : { step: step.name },
              totalLines: lines.length,
              truncated: bytes > cap
            };
            if (input.output === void 0)
              return {
                ...shape,
                lines: clipped === "" ? [] : clipped.split("\n")
              };
            const file = join2(input.output, `${j.id}.log`);
            await Bun.write(file, clipped);
            return { ...shape, file, bytes: Buffer.byteLength(clipped) };
          } catch (error) {
            if (error instanceof SurfaceError && error.kind === "usage")
              throw error;
            return {
              ...base2,
              error: {
                kind: error instanceof SurfaceError ? error.kind : "error",
                message: error instanceof Error ? error.message : String(error)
              }
            };
          }
        })
      );
      return { repo: r.full, items, truncated };
    }
  }),
  job: op({
    description: "One job: status, conclusion, runner, attempt and each step with its number, conclusion and times (the step numbers run.logs takes). Replaces `gh run view --job` and `gh api .../actions/jobs/{id}`.",
    input: s.object({
      repo: repoField,
      jobId: s.integer({ description: "Job id." })
    }),
    annotations: reads,
    run: async ({ repo, jobId }) => {
      const r = await gh.repo(repo);
      const raw = await gh.rest("GET", `repos/${r.full}/actions/jobs/${jobId}`);
      return {
        repo: r.full,
        ...toJob(raw),
        runId: num(raw, "run_id"),
        attempt: optNum(raw, "run_attempt") ?? 1,
        completedAt: optStr(raw, "completed_at"),
        runner: optStr(raw, "runner_name"),
        labels: arr(at(raw, "labels") ?? [], "labels").filter(
          (l) => typeof l === "string"
        ),
        url: optStr(raw, "html_url")
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/workflows.ts
var workflowField = s.string({
  description: "Workflow file name (ci.yml), numeric id, or display name."
});
var workflow = (w) => ({
  id: num(w, "id"),
  name: str(w, "name"),
  path: str(w, "path"),
  state: str(w, "state"),
  url: str(w, "html_url"),
  updatedAt: optStr(w, "updated_at")
});
var allWorkflows = async (gh, full) => (await gh.list(`repos/${full}/actions/workflows`, 1e3, {
  key: "workflows"
})).map(workflow);
var resolveWorkflow = async (gh, full, given) => {
  if (/^\d+$/.test(given) || /\.ya?ml$/i.test(given))
    return workflow(
      await gh.rest("GET", `repos/${full}/actions/workflows/${enc(given)}`)
    );
  const matches2 = (await allWorkflows(gh, full)).filter(
    (w) => w.name.toLowerCase() === given.toLowerCase()
  );
  const [only, ...rest] = matches2;
  if (only === void 0)
    throw new SurfaceError(
      "not_found",
      `no workflow named ${given} in ${full}`,
      "list workflows with `workflow list` (all: true includes disabled ones)"
    );
  if (rest.length > 0)
    throw new SurfaceError(
      "usage",
      `several workflows are named ${given}: ${matches2.map((w) => `${w.id} (${w.path})`).join(", ")}`,
      "pass the workflow id or file name instead"
    );
  return only;
};
var toggle = (gh, verb, description) => op({
  description,
  input: s.object({ repo: repoField, workflow: workflowField }),
  annotations: writes,
  run: async ({ repo, workflow: given }) => {
    const r = await gh.repo(repo);
    const w = await resolveWorkflow(gh, r.full, given);
    await gh.rest("PUT", `repos/${r.full}/actions/workflows/${w.id}/${verb}`);
    return {
      repo: r.full,
      ...workflow(
        await gh.rest("GET", `repos/${r.full}/actions/workflows/${w.id}`)
      )
    };
  }
});
var workflowOps = (gh) => ({
  list: op({
    description: "Workflows of a repo with their id, file path and state; disabled ones only when all is set. Replaces `gh workflow list`.",
    input: s.object({
      repo: repoField,
      all: s.optional(
        s.boolean({ description: "Include disabled workflows." })
      ),
      limit: limitField(50)
    }),
    annotations: reads,
    run: async ({ repo, all, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 50;
      const raw = await gh.list(`repos/${r.full}/actions/workflows`, max + 1, {
        key: "workflows",
        keep: (w) => all === true || str(w, "state") === "active"
      });
      return { repo: r.full, items: raw.slice(0, max).map(workflow), truncated: raw.length > max };
    }
  }),
  view: op({
    description: "One workflow's state, path and url with its latest runs; yaml: true adds the workflow file content at a ref. Replaces `gh workflow view`.",
    input: s.object({
      repo: repoField,
      workflow: workflowField,
      yaml: s.optional(
        s.boolean({ description: "Include the workflow file content." })
      ),
      ref: s.optional(
        s.string({
          description: "Branch or tag to read the YAML from (default branch when omitted)."
        })
      ),
      limit: limitField(5)
    }),
    annotations: reads,
    run: async ({ repo, workflow: given, yaml, ref, limit }) => {
      const r = await gh.repo(repo);
      const w = await resolveWorkflow(gh, r.full, given);
      const runs = (await gh.list(
        `repos/${r.full}/actions/workflows/${w.id}/runs`,
        limit ?? 5,
        { key: "workflow_runs" }
      )).map(runSummary);
      const file = w.path.split("/").map(enc).join("/");
      const content = yaml === true ? await gh.text(
        `repos/${r.full}/contents/${file}${ref === void 0 ? "" : `?ref=${enc(ref)}`}`,
        "application/vnd.github.raw+json"
      ) : void 0;
      return {
        repo: r.full,
        ...w,
        runs,
        ...content === void 0 ? {} : { yaml: content }
      };
    }
  }),
  enable: toggle(
    gh,
    "enable",
    "Enable a disabled workflow; returns its new state. Replaces `gh workflow enable`."
  ),
  disable: toggle(
    gh,
    "disable",
    "Disable a workflow so it stops triggering; returns its new state. Replaces `gh workflow disable`."
  )
});

// packages/shared-skills/skills/github/scripts/src/actions.ts
var runIdField2 = s.integer({
  description: "Workflow run id (databaseId; the number in .../actions/runs/<id>)."
});
var runSummary = (w) => ({
  id: num(w, "id"),
  workflow: optStr(w, "name"),
  title: optStr(w, "display_title"),
  status: str(w, "status"),
  conclusion: optStr(w, "conclusion"),
  event: str(w, "event"),
  branch: optStr(w, "head_branch"),
  sha: str(w, "head_sha"),
  attempt: optNum(w, "run_attempt") ?? 1,
  createdAt: str(w, "created_at"),
  updatedAt: optStr(w, "updated_at"),
  url: str(w, "html_url")
});
var jobSummary = (j) => ({
  id: num(j, "id"),
  name: str(j, "name"),
  status: str(j, "status"),
  conclusion: optStr(j, "conclusion"),
  startedAt: optStr(j, "started_at"),
  completedAt: optStr(j, "completed_at"),
  url: optStr(j, "html_url"),
  failedSteps: arr(at(j, "steps") ?? [], "steps").flatMap(
    (st) => FAILED.has(optStr(st, "conclusion") ?? "") ? [str(st, "name")] : []
  )
});
var runJobs = async (gh, full, runId) => (await gh.list(`repos/${full}/actions/runs/${runId}/jobs`, 300, {
  query: { filter: "latest" },
  key: "jobs"
})).map(jobSummary);
var actionOps = (gh) => ({
  list: op({
    description: "Recent workflow runs, filterable by workflow file/name, branch, commit SHA, event or status. Replaces `gh run list`.",
    input: s.object({
      repo: repoField,
      workflow: s.optional(
        s.string({
          description: "Workflow file name (ci.yml), id, or display name."
        })
      ),
      branch: s.optional(s.string()),
      sha: s.optional(s.string({ description: "Head commit SHA." })),
      event: s.optional(s.string()),
      status: s.optional(
        s.enum([
          "queued",
          "in_progress",
          "completed",
          "success",
          "failure",
          "cancelled",
          "waiting",
          "requested",
          "pending",
          "action_required",
          "neutral",
          "skipped",
          "stale",
          "timed_out"
        ])
      ),
      actor: s.optional(s.string({ description: "Login of the user who triggered the runs." })),
      created: s.optional(
        s.string({ description: "Date or range: 2026-12-01, >=2026-11-01, 2026-11-01..2026-11-30." })
      ),
      excludePullRequests: s.optional(s.boolean({ description: "Leave out the pull_requests list of each run." })),
      limit: limitField(20)
    }),
    annotations: reads,
    run: async ({ repo, workflow: workflow2, branch, sha, event, status: status2, actor, created: created2, excludePullRequests, limit }) => {
      const r = await gh.repo(repo);
      const id = workflow2 === void 0 || /^\d+$|\.ya?ml$/i.test(workflow2) ? workflow2 : String((await resolveWorkflow(gh, r.full, workflow2)).id);
      const path = id === void 0 ? `repos/${r.full}/actions/runs` : `repos/${r.full}/actions/workflows/${enc(id)}/runs`;
      const max = limit ?? 20;
      const raw = await gh.list(path, max + 1, {
        query: {
          branch,
          head_sha: sha,
          event,
          status: status2,
          actor,
          created: created2,
          exclude_pull_requests: excludePullRequests
        },
        key: "workflow_runs"
      });
      return { repo: r.full, items: raw.slice(0, max).map(runSummary), truncated: raw.length > max };
    }
  }),
  view: op({
    description: "One workflow run with its latest-attempt jobs and the names of failed steps. Replaces `gh run view`.",
    input: s.object({ repo: repoField, runId: runIdField2 }),
    annotations: reads,
    run: async ({ repo, runId }) => {
      const r = await gh.repo(repo);
      const run = runSummary(
        await gh.rest("GET", `repos/${r.full}/actions/runs/${runId}`)
      );
      return { repo: r.full, ...run, jobs: await runJobs(gh, r.full, runId) };
    }
  }),
  ...runLogOps(gh),
  dispatch: op({
    description: "Trigger a workflow_dispatch workflow on a ref with inputs (strings, numbers or booleans) and return the run it created: runId and runUrl from GitHub's run details, or null where GitHub returns none (then find it with run.list({ workflow, branch })). Replaces `gh workflow run -f k=v`.",
    input: s.object({
      repo: repoField,
      workflow: s.string({
        description: "Workflow file name (release.yml) or id."
      }),
      ref: s.optional(
        s.string({
          description: "Branch or tag; default branch when omitted."
        })
      ),
      inputs: s.optional(
        s.record(
          s.json({
            type: ["string", "number", "boolean"]
          })
        )
      )
    }),
    annotations: writes,
    run: async ({ repo, workflow: workflow2, ref, inputs }) => {
      const r = await gh.repo(repo);
      const target3 = ref ?? str(await gh.rest("GET", `repos/${r.full}`), "default_branch");
      const res = await gh.rest(
        "POST",
        `repos/${r.full}/actions/workflows/${enc(workflow2)}/dispatches`,
        {
          body: {
            ref: target3,
            inputs: Object.fromEntries(
              Object.entries(inputs ?? {}).map(([k, v]) => [k, String(v)])
            ),
            return_run_details: true
          }
        }
      );
      return {
        repo: r.full,
        workflow: workflow2,
        ref: target3,
        dispatched: true,
        runId: optNum(res, "workflow_run_id"),
        runUrl: optStr(res, "html_url")
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/zip.ts
import { isAbsolute, relative, resolve as resolve2, sep } from "node:path";
import { inflateRawSync } from "node:zlib";
var EOCD = 101010256;
var CENTRAL = 33639248;
var LOCAL = 67324752;
var ZIP64 = 4294967295;
var broken = (why) => new SurfaceError(
  "invalid_response",
  `not a readable zip: ${why}`,
  "download it again; the archive may be truncated or use a feature this reader does not support"
);
var safeJoin = (dir, name) => {
  const root = resolve2(dir);
  const target3 = resolve2(root, name);
  const rel = relative(root, target3);
  if (name.includes("\\") || isAbsolute(name) || rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))
    throw new SurfaceError(
      "invalid_response",
      `refusing a path outside the target directory: ${name}`,
      "the archive or asset name is unsafe; inspect it before extracting"
    );
  return target3;
};
var unzip = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fits2 = (at3, size) => {
    if (at3 < 0 || at3 + size > bytes.length) throw broken("truncated");
  };
  const u16 = (at3) => {
    fits2(at3, 2);
    return view.getUint16(at3, true);
  };
  const u32 = (at3) => {
    fits2(at3, 4);
    return view.getUint32(at3, true);
  };
  const slice = (at3, size) => {
    fits2(at3, size);
    return bytes.subarray(at3, at3 + size);
  };
  let end = -1;
  for (let at3 = bytes.length - 22; at3 >= Math.max(0, bytes.length - 22 - 65535); at3--)
    if (u32(at3) === EOCD) {
      end = at3;
      break;
    }
  if (end < 0) throw broken("no end-of-central-directory record");
  const count = u16(end + 10);
  let at2 = u32(end + 16);
  if (count === 65535 || at2 === ZIP64) throw broken("zip64 is not supported");
  const names3 = new TextDecoder();
  const entries2 = [];
  for (let i = 0; i < count; i++) {
    if (u32(at2) !== CENTRAL) throw broken("bad central directory entry");
    const flags = u16(at2 + 8);
    const method = u16(at2 + 10);
    const crc = u32(at2 + 16);
    const packed = u32(at2 + 20);
    const size = u32(at2 + 24);
    const nameLength = u16(at2 + 28);
    const local = u32(at2 + 42);
    const path = names3.decode(slice(at2 + 46, nameLength));
    at2 += 46 + nameLength + u16(at2 + 30) + u16(at2 + 32);
    if (path.endsWith("/")) continue;
    if ((flags & 1) !== 0) throw broken(`${path} is encrypted`);
    if (packed === ZIP64 || size === ZIP64)
      throw broken("zip64 is not supported");
    if (u32(local) !== LOCAL) throw broken(`bad local header for ${path}`);
    const raw = slice(local + 30 + u16(local + 26) + u16(local + 28), packed);
    let data;
    if (method === 0) data = raw;
    else if (method === 8)
      data = inflateRawSync(raw, { maxOutputLength: Math.max(size, 1) });
    else throw broken(`${path} uses compression method ${method}`);
    if (data.length !== size || Bun.hash.crc32(data) !== crc)
      throw broken(`${path} fails its checksum`);
    entries2.push({ path, data });
  }
  return entries2;
};

// packages/shared-skills/skills/github/scripts/src/run-download.ts
var isZip = (b) => b[0] === 80 && b[1] === 75 && (b[2] === 3 || b[2] === 5) && (b[3] === 4 || b[3] === 6);
var runDownloadOp = (gh) => op({
  description: "Download a run's unexpired artifacts (all, or those matching names or glob patterns) and extract them: into dir itself when exactly one name is given, else into dir/<artifact name>/. A non-zipped artifact (upload-artifact archive: false) is written as one file named after it. When re-run attempts left several artifacts with one name, only the newest is downloaded and the others are listed in skipped. An existing file, or two artifacts writing the same path, fails as `conflict` before anything is written. Replaces `gh run download`.",
  input: s.object({
    repo: repoField,
    runId: s.integer({
      description: "Workflow run id (databaseId; the number in .../actions/runs/<id>)."
    }),
    names: s.optional(
      s.array(s.string(), { description: "Artifact names to download." })
    ),
    patterns: s.optional(
      s.array(s.string(), {
        description: "Glob patterns over artifact names."
      })
    ),
    dir: s.optional(
      s.string({ description: "Target directory (default: cwd)." })
    )
  }),
  annotations: writes,
  run: async ({ repo, runId, names: names3, patterns, dir }) => {
    const r = await gh.repo(repo);
    const globs = (patterns ?? []).map((p) => new Bun.Glob(p));
    const filtered = names3 !== void 0 || patterns !== void 0;
    const chosen = (await gh.list(`repos/${r.full}/actions/runs/${runId}/artifacts`, 1e3, {
      key: "artifacts"
    })).filter((a) => !bool(a, "expired")).map((a) => ({ id: num(a, "id"), name: str(a, "name") })).filter(
      (a) => !filtered || (names3 ?? []).includes(a.name) || globs.some((g) => g.match(a.name))
    );
    if (chosen.length === 0)
      throw new SurfaceError(
        "not_found",
        `run ${runId} has no unexpired artifacts${filtered ? " matching the filter" : ""}`,
        "artifacts expire after the retention window; check names with `api rest`"
      );
    const newest = /* @__PURE__ */ new Map();
    for (const a of chosen) {
      const seen = newest.get(a.name);
      if (seen === void 0 || a.id > seen.id) newest.set(a.name, a);
    }
    const skipped = chosen.filter((a) => newest.get(a.name)?.id !== a.id);
    const flat = names3?.length === 1 && patterns === void 0;
    const root = dir ?? ".";
    const planned = [];
    for (const a of newest.values()) {
      const base2 = flat ? root : safeJoin(root, a.name);
      const bytes = await gh.bytes(
        `repos/${r.full}/actions/artifacts/${a.id}/zip`
      );
      const entries2 = isZip(bytes) ? unzip(bytes).map((e) => ({
        target: safeJoin(base2, e.path),
        data: e.data
      })) : [{ target: safeJoin(root, a.name), data: bytes }];
      planned.push({ ...a, dir: isZip(bytes) ? base2 : root, entries: entries2 });
    }
    const targets = planned.flatMap((a) => a.entries.map((e) => e.target));
    const twice = targets.find((p, i) => targets.indexOf(p) !== i);
    if (twice !== void 0)
      throw new SurfaceError(
        "conflict",
        `two artifacts would write ${twice}`,
        "download them one at a time with names: [name] and separate dirs"
      );
    for (const e of planned.flatMap((a) => a.entries))
      if (await Bun.file(e.target).exists())
        throw new SurfaceError(
          "conflict",
          `${e.target} already exists`,
          "download into an empty dir or remove the file"
        );
    for (const e of planned.flatMap((a) => a.entries))
      await Bun.write(e.target, e.data);
    return {
      repo: r.full,
      runId,
      artifacts: planned.map((a) => ({
        id: a.id,
        name: a.name,
        dir: a.dir,
        files: a.entries.map((e) => e.target)
      })),
      skipped: skipped.map((a) => ({
        id: a.id,
        name: a.name,
        reason: "an older artifact with the same name"
      }))
    };
  }
});

// packages/shared-skills/skills/github/scripts/src/actions-write.ts
var runIdField3 = s.integer({
  description: "Workflow run id (databaseId; the number in .../actions/runs/<id>)."
});
var actionWriteOps = (gh) => ({
  cancel: op({
    description: "Cancel a queued or running workflow run; force cancels even jobs that ignore cancellation (e.g. `if: always()`). A finished run fails as `conflict`. Replaces `gh run cancel`.",
    input: s.object({
      repo: repoField,
      runId: runIdField3,
      force: s.optional(s.boolean())
    }),
    annotations: irreversible,
    run: async ({ repo, runId, force }) => {
      const r = await gh.repo(repo);
      await gh.rest(
        "POST",
        `repos/${r.full}/actions/runs/${runId}/${force === true ? "force-cancel" : "cancel"}`
      );
      return { repo: r.full, runId, cancelled: true, force: force === true };
    }
  }),
  rerun: op({
    description: "Re-run a workflow run, only its failed jobs, or one job (with the jobs it depends on), optionally with debug logging. Replaces `gh run rerun`.",
    input: s.object({
      repo: repoField,
      runId: s.optional(runIdField3),
      failed: s.optional(
        s.boolean({
          description: "Only the failed jobs and their dependencies."
        })
      ),
      jobId: s.optional(
        s.integer({ description: "Re-run this one job instead of a run." })
      ),
      debug: s.optional(s.boolean({ description: "Enable debug logging." }))
    }),
    annotations: writes,
    run: async ({ repo, runId, failed, jobId, debug }) => {
      let path;
      if (jobId !== void 0 && runId === void 0 && failed !== true)
        path = `actions/jobs/${jobId}/rerun`;
      else if (jobId === void 0 && runId !== void 0)
        path = `actions/runs/${runId}/${failed === true ? "rerun-failed-jobs" : "rerun"}`;
      else
        throw new SurfaceError(
          "usage",
          "pass runId (optionally with failed) or jobId alone",
          "find ids with `run view`"
        );
      const r = await gh.repo(repo);
      await gh.rest("POST", `repos/${r.full}/${path}`, {
        ...debug === true ? { body: { enable_debug_logging: true } } : {}
      });
      return {
        repo: r.full,
        runId: runId ?? null,
        jobId: jobId ?? null,
        failedOnly: failed === true,
        debug: debug === true,
        rerun: true
      };
    }
  }),
  delete: op({
    description: "Delete a completed workflow run with its logs and artifacts. Replaces `gh run delete`.",
    input: s.object({ repo: repoField, runId: runIdField3 }),
    annotations: irreversible,
    run: async ({ repo, runId }) => {
      const r = await gh.repo(repo);
      await gh.rest("DELETE", `repos/${r.full}/actions/runs/${runId}`);
      return { repo: r.full, runId, deleted: true };
    }
  }),
  download: runDownloadOp(gh)
});

// packages/shared-skills/skills/github/scripts/src/attestations.ts
import { join as join3 } from "node:path";

// packages/shared-skills/skills/github/scripts/src/snappy.ts
var corrupt = (why) => new SurfaceError(
  "invalid_response",
  `snappy data is corrupt: ${why}`,
  "retry; the blob may be truncated"
);
var unsnappy = (src) => {
  let pos = 0;
  const byte = () => {
    const b = src[pos++];
    if (b === void 0) throw corrupt("unexpected end");
    return b;
  };
  const littleEndian2 = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) v += byte() * 2 ** (8 * i);
    return v;
  };
  let size = 0;
  for (let shift = 0; ; shift += 7) {
    const b = byte();
    size += (b & 127) * 2 ** shift;
    if (b < 128) break;
  }
  const out = new Uint8Array(size);
  let at2 = 0;
  while (pos < src.length) {
    const tag = byte();
    const kind = tag & 3;
    if (kind === 0) {
      const short = tag >> 2;
      const length2 = (short < 60 ? short : littleEndian2(short - 59)) + 1;
      if (pos + length2 > src.length || at2 + length2 > size)
        throw corrupt("literal overruns");
      out.set(src.subarray(pos, pos + length2), at2);
      pos += length2;
      at2 += length2;
      continue;
    }
    const length = kind === 1 ? (tag >> 2 & 7) + 4 : (tag >> 2) + 1;
    const offset = kind === 1 ? tag >> 5 << 8 | byte() : littleEndian2(kind === 2 ? 2 : 4);
    if (offset === 0 || offset > at2 || at2 + length > size)
      throw corrupt("copy out of range");
    for (let i = 0; i < length; i++, at2++) out[at2] = out[at2 - offset] ?? 0;
  }
  if (at2 !== size) throw corrupt("length mismatch");
  return out;
};

// packages/shared-skills/skills/github/scripts/src/attestations.ts
var DIGEST = /^(sha256|sha512):[0-9a-f]+$/;
var fileDigest = async (path, alg) => {
  const file = Bun.file(path);
  if (!await file.exists())
    throw new SurfaceError(
      "usage",
      `no such file: ${path}`,
      "pass a local artifact path or digest"
    );
  const hasher = new Bun.CryptoHasher(alg);
  for await (const chunk of file.stream()) hasher.update(chunk);
  return `${alg}:${hasher.digest("hex")}`;
};
var attestationOps = (gh) => ({
  list: op({
    description: "Fetch the attestations (Sigstore bundles) stored for an artifact, by a local file whose digest is computed here or by a ready digest, scoped to a repository or an owner; with dir, also write <digest>.jsonl there. This fetches attestations and does NOT verify them. Replaces `gh attestation download`.",
    input: s.object({
      file: s.optional(
        s.string({ description: "Local artifact path to digest." })
      ),
      digest: s.optional(
        s.string({ description: "sha256:<hex> or sha512:<hex>." })
      ),
      digestAlg: s.optional(s.enum(["sha256", "sha512"])),
      repo: s.optional(
        s.string({
          description: "owner/name; defaults to the git origin when owner is not given."
        })
      ),
      owner: s.optional(
        s.string({
          description: "Organization or user login instead of repo."
        })
      ),
      predicateType: s.optional(
        s.string({ description: "e.g. https://slsa.dev/provenance/v1" })
      ),
      limit: limitField(30),
      dir: s.optional(
        s.string({ description: "Directory to write <digest>.jsonl into." })
      )
    }),
    annotations: reads,
    run: async (input) => {
      if (input.file === void 0 === (input.digest === void 0))
        throw new SurfaceError(
          "usage",
          "pass exactly one of file or digest",
          "digest looks like sha256:<hex>"
        );
      if (input.repo !== void 0 && input.owner !== void 0)
        throw new SurfaceError(
          "usage",
          "pass repo or owner, not both",
          "owner covers every repository it owns"
        );
      const digest = input.file === void 0 ? (input.digest ?? "").toLowerCase() : await fileDigest(input.file, input.digestAlg ?? "sha256");
      if (!DIGEST.test(digest))
        throw new SurfaceError(
          "usage",
          `not a digest: ${digest}`,
          "use sha256:<hex> or sha512:<hex>"
        );
      let scope;
      let path;
      if (input.owner === void 0) {
        const r = await gh.repo(input.repo);
        scope = { repo: r.full };
        path = `repos/${r.full}/attestations/${enc(digest)}`;
      } else {
        const kind = str(
          await gh.rest("GET", `users/${enc(input.owner)}`),
          "type"
        );
        scope = { owner: input.owner };
        path = `${kind === "Organization" ? "orgs" : "users"}/${enc(input.owner)}/attestations/${enc(digest)}`;
      }
      const max = input.limit ?? 30;
      const raw = await gh.list(path, max + 1, {
        query: { predicate_type: input.predicateType },
        key: "attestations"
      });
      const items = await Promise.all(
        raw.slice(0, max).map(async (a) => {
          const inline = at(a, "bundle");
          const url = optStr(a, "bundle_url");
          const bundle = isObj(inline) || url === null ? inline : JSON.parse(
            new TextDecoder().decode(unsnappy(await gh.content(url)))
          );
          if (!isObj(bundle))
            throw new SurfaceError(
              "invalid_response",
              "attestation has no bundle",
              "inspect it with `api rest`"
            );
          return { repositoryId: num(a, "repository_id"), bundle };
        })
      );
      const out = input.dir === void 0 ? void 0 : join3(
        input.dir,
        `${process.platform === "win32" ? digest.replace(":", "-") : digest}.jsonl`
      );
      if (out !== void 0)
        await Bun.write(
          out,
          items.map((i) => `${JSON.stringify(i.bundle)}
`).join("")
        );
      return {
        ...scope,
        digest,
        items,
        truncated: raw.length > max,
        ...out === void 0 ? {} : { path: out }
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/branch-protection.ts
var branchField = s.string({ description: "Branch name." });
var check = s.object({
  context: s.string(),
  appId: s.optional(
    s.integer({
      description: "Only this GitHub App may report the check (15368 = Actions)."
    })
  )
});
var enabled = (x, key) => bool(x, key, "enabled");
var names2 = (x, key, field3) => arr(at(x, key) ?? [], key).map((n) => str(n, field3));
var trim = (x) => {
  const checks = at(x, "required_status_checks");
  const reviews = at(x, "required_pull_request_reviews");
  const restrictions = at(x, "restrictions");
  return {
    protected: true,
    requiredChecks: isObj(checks) ? {
      strict: bool(checks, "strict"),
      checks: arr(at(checks, "checks") ?? [], "checks").map((c) => ({
        context: str(c, "context"),
        appId: optNum(c, "app_id")
      }))
    } : null,
    requiredApprovingReviewCount: isObj(reviews) ? optNum(reviews, "required_approving_review_count") ?? 0 : null,
    dismissStaleReviews: isObj(reviews) ? bool(reviews, "dismiss_stale_reviews") : null,
    requireCodeOwnerReviews: isObj(reviews) ? bool(reviews, "require_code_owner_reviews") : null,
    enforceAdmins: enabled(x, "enforce_admins"),
    requiredLinearHistory: enabled(x, "required_linear_history"),
    allowForcePushes: enabled(x, "allow_force_pushes"),
    allowDeletions: enabled(x, "allow_deletions"),
    requiredConversationResolution: enabled(
      x,
      "required_conversation_resolution"
    ),
    restrictions: isObj(restrictions) ? {
      users: names2(restrictions, "users", "login"),
      teams: names2(restrictions, "teams", "slug"),
      apps: names2(restrictions, "apps", "slug")
    } : null
  };
};
var notProtected = (error) => error instanceof SurfaceError && error.kind === "not_found" && /not protected/i.test(error.message);
var branchProtectionOps = (gh) => ({
  view: op({
    description: "A branch's classic protection settings, or `{ protected: false }` when it has none (rulesets are separate: see `ruleset check`). Needs admin access.",
    input: s.object({ repo: repoField, branch: branchField }),
    annotations: reads,
    run: async ({ repo, branch }) => {
      const r = await gh.repo(repo);
      try {
        const x = await gh.rest(
          "GET",
          `repos/${r.full}/branches/${enc(branch)}/protection`
        );
        return { repo: r.full, branch, ...trim(x) };
      } catch (error) {
        if (notProtected(error))
          return { repo: r.full, branch, protected: false };
        throw error;
      }
    }
  }),
  set: op({
    description: "Replace a branch's classic protection with the given settings; anything not passed is turned off. Needs admin access.",
    input: s.object({
      repo: repoField,
      branch: branchField,
      requiredChecks: s.optional(
        s.object({
          strict: s.optional(
            s.boolean({ description: "Branch must be up to date first." })
          ),
          checks: s.array(check)
        })
      ),
      requiredApprovingReviewCount: s.optional(s.integer()),
      dismissStaleReviews: s.optional(s.boolean()),
      requireCodeOwnerReviews: s.optional(s.boolean()),
      enforceAdmins: s.optional(s.boolean()),
      requiredLinearHistory: s.optional(s.boolean()),
      allowForcePushes: s.optional(s.boolean()),
      allowDeletions: s.optional(s.boolean()),
      requiredConversationResolution: s.optional(s.boolean()),
      restrictions: s.optional(
        s.object(
          {
            users: s.array(s.string()),
            teams: s.array(s.string()),
            apps: s.optional(s.array(s.string()))
          },
          { description: "Who may push (org repositories only)." }
        )
      )
    }),
    annotations: writes,
    run: async ({ repo, branch, requiredChecks, restrictions, ...f }) => {
      const r = await gh.repo(repo);
      const wantsReviews = f.requiredApprovingReviewCount !== void 0 || f.dismissStaleReviews !== void 0 || f.requireCodeOwnerReviews !== void 0;
      const optional = {
        required_linear_history: f.requiredLinearHistory,
        allow_force_pushes: f.allowForcePushes,
        allow_deletions: f.allowDeletions,
        required_conversation_resolution: f.requiredConversationResolution
      };
      const x = await gh.rest(
        "PUT",
        `repos/${r.full}/branches/${enc(branch)}/protection`,
        {
          body: {
            required_status_checks: requiredChecks === void 0 ? null : {
              strict: requiredChecks.strict ?? false,
              checks: requiredChecks.checks.map((c) => ({
                context: c.context,
                ...c.appId === void 0 ? {} : { app_id: c.appId }
              }))
            },
            enforce_admins: f.enforceAdmins ?? null,
            required_pull_request_reviews: wantsReviews ? {
              required_approving_review_count: f.requiredApprovingReviewCount ?? 1,
              dismiss_stale_reviews: f.dismissStaleReviews ?? false,
              require_code_owner_reviews: f.requireCodeOwnerReviews ?? false
            } : null,
            restrictions: restrictions === void 0 ? null : {
              users: restrictions.users,
              teams: restrictions.teams,
              apps: restrictions.apps ?? []
            },
            ...Object.fromEntries(
              Object.entries(optional).filter(([, v]) => v !== void 0)
            )
          }
        }
      );
      return { repo: r.full, branch, ...trim(x) };
    }
  }),
  delete: op({
    description: "Remove a branch's classic protection entirely (rulesets stay). Needs admin access.",
    input: s.object({ repo: repoField, branch: branchField }),
    annotations: irreversible,
    run: async ({ repo, branch }) => {
      const r = await gh.repo(repo);
      await gh.rest(
        "DELETE",
        `repos/${r.full}/branches/${enc(branch)}/protection`
      );
      return { repo: r.full, branch, protected: false };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/caches.ts
var refField = s.optional(
  s.string({
    description: "refs/heads/<branch> or refs/pull/<number>/merge."
  })
);
var cache = (c) => ({
  id: num(c, "id"),
  key: str(c, "key"),
  ref: str(c, "ref"),
  sizeInBytes: num(c, "size_in_bytes"),
  createdAt: optStr(c, "created_at"),
  lastAccessedAt: optStr(c, "last_accessed_at")
});
var listCaches = async (gh, full, limit, query) => gh.list(`repos/${full}/actions/caches`, limit, {
  query,
  key: "actions_caches"
});
var cacheOps = (gh) => ({
  list: op({
    description: "Actions caches with key, ref, size and access times, filterable by key prefix and ref. Replaces `gh cache list`.",
    input: s.object({
      repo: repoField,
      key: s.optional(s.string({ description: "Cache key prefix." })),
      ref: refField,
      sort: s.optional(
        s.enum(["created_at", "last_accessed_at", "size_in_bytes"])
      ),
      order: s.optional(s.enum(["asc", "desc"])),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ repo, key, ref, sort, order, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 30;
      const raw = await listCaches(gh, r.full, max + 1, {
        key,
        ref,
        sort,
        direction: order
      });
      return {
        repo: r.full,
        items: raw.slice(0, max).map(cache),
        truncated: raw.length > max
      };
    }
  }),
  delete: op({
    description: "Delete caches by id, by exact key (optionally only on one ref), or all of them (optionally only on one ref); returns how many were deleted. Replaces `gh cache delete`.",
    input: s.object({
      repo: repoField,
      id: s.optional(s.integer({ description: "Cache id." })),
      key: s.optional(s.string({ description: "Exact cache key." })),
      all: s.optional(s.boolean()),
      ref: refField
    }),
    annotations: irreversible,
    run: async ({ repo, id, key, all, ref }) => {
      const modes = [id !== void 0, key !== void 0, all === true];
      if (modes.filter(Boolean).length !== 1 || id !== void 0 && ref !== void 0)
        throw new SurfaceError(
          "usage",
          "pass exactly one of id, key or all (ref only with key or all)",
          "find ids and keys with `cache list`"
        );
      const r = await gh.repo(repo);
      let ids;
      if (id !== void 0) {
        await gh.rest("DELETE", `repos/${r.full}/actions/caches/${id}`);
        ids = [id];
      } else if (key !== void 0) {
        const x = await gh.rest("DELETE", `repos/${r.full}/actions/caches`, {
          query: { key, ref }
        });
        ids = arr(at(x, "actions_caches"), "actions_caches").map(
          (c) => num(c, "id")
        );
      } else {
        ids = (await listCaches(gh, r.full, 1e5, { ref })).map((c) => num(c, "id"));
        for (const each of ids)
          await gh.rest("DELETE", `repos/${r.full}/actions/caches/${each}`);
      }
      return { repo: r.full, deleted: ids.length, ids };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/codespaces.ts
var nameField = s.string({
  description: "Codespace name (not its display name)."
});
var orgField = s.optional(
  s.string({ description: "Organization login; org admins only, with user." })
);
var userField = s.optional(
  s.string({ description: "Member whose codespace it is; used with org." })
);
var codespaceSummary = (c) => ({
  name: str(c, "name"),
  displayName: optStr(c, "display_name"),
  state: str(c, "state"),
  owner: optStr(c, "owner", "login"),
  repo: str(c, "repository", "full_name"),
  branch: optStr(c, "git_status", "ref"),
  ahead: optNum(c, "git_status", "ahead"),
  behind: optNum(c, "git_status", "behind"),
  unpushedChanges: bool(c, "git_status", "has_unpushed_changes"),
  uncommittedChanges: bool(c, "git_status", "has_uncommitted_changes"),
  machine: optStr(c, "machine", "name"),
  location: str(c, "location"),
  devcontainerPath: optStr(c, "devcontainer_path"),
  idleTimeoutMinutes: optNum(c, "idle_timeout_minutes"),
  retentionExpiresAt: optStr(c, "retention_expires_at"),
  createdAt: str(c, "created_at"),
  lastUsedAt: str(c, "last_used_at"),
  webUrl: str(c, "web_url")
});
var scoped2 = (call) => call.catch((error) => {
  if (error instanceof SurfaceError && (error.kind === "forbidden" || error.kind === "not_found"))
    throw new SurfaceError(
      error.kind,
      error.message,
      "the token needs the `codespace` scope (`gh auth refresh -s codespace`); otherwise check the codespace name"
    );
  throw error;
});
var memberPath = (name, org, user) => {
  if (org === void 0 && user === void 0)
    return `user/codespaces/${enc(name)}`;
  if (org === void 0 || user === void 0)
    throw new SurfaceError(
      "usage",
      "org and user go together",
      "pass both to act on a member's codespace as an org admin, or neither for your own"
    );
  return `orgs/${enc(org)}/members/${enc(user)}/codespaces/${enc(name)}`;
};
var codespaceOps = (gh) => ({
  list: op({
    description: "Your codespaces, optionally only one repository's; org admins can list an organization's or one member's. Replaces `gh codespace list`.",
    input: s.object({
      repo: s.optional(
        s.string({ description: "Only codespaces of owner/name." })
      ),
      org: orgField,
      user: userField,
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ repo, org, user, limit }) => {
      if (user !== void 0 && org === void 0)
        throw new SurfaceError(
          "usage",
          "user needs org",
          "pass the organization login too"
        );
      const r = repo === void 0 ? void 0 : await gh.repo(repo);
      const path = org !== void 0 ? user === void 0 ? `orgs/${enc(org)}/codespaces` : `orgs/${enc(org)}/members/${enc(user)}/codespaces` : r === void 0 ? "user/codespaces" : `repos/${r.full}/codespaces`;
      const max = limit ?? 30;
      const raw = await scoped2(gh.list(path, max + 1, {
        key: "codespaces",
        keep: (c) => org === void 0 || r === void 0 || str(c, "repository", "full_name") === r.full
      }));
      return {
        ...r === void 0 ? {} : { repo: r.full },
        ...org === void 0 ? {} : { org },
        ...user === void 0 ? {} : { user },
        items: raw.slice(0, max).map(codespaceSummary),
        truncated: raw.length > max
      };
    }
  }),
  view: op({
    description: "One of your codespaces by name: state, branch with ahead/behind and unpushed changes, machine, timeouts. Replaces `gh codespace view`.",
    input: s.object({ name: nameField }),
    annotations: reads,
    run: async ({ name }) => codespaceSummary(
      await scoped2(gh.rest("GET", `user/codespaces/${enc(name)}`))
    )
  }),
  create: op({
    description: "Create a codespace for a repository branch; it may still be provisioning (state Queued or Provisioning) when this returns. Replaces `gh codespace create`.",
    input: s.object({
      repo: repoField,
      branch: s.optional(
        s.string({ description: "Default branch when omitted." })
      ),
      machine: s.optional(
        s.string({ description: "Machine type name, e.g. standardLinux32gb." })
      ),
      location: s.optional(
        s.string({
          description: "EastUs, SouthEastAsia, WestEurope or WestUs2."
        })
      ),
      devcontainerPath: s.optional(s.string()),
      idleTimeoutMinutes: s.optional(s.integer()),
      retentionPeriodMinutes: s.optional(
        s.integer({
          description: "Minutes after stopping before auto-delete (max 43200)."
        })
      ),
      displayName: s.optional(
        s.string({ description: "48 characters or less." })
      ),
      defaultPermissions: s.optional(
        s.boolean({
          description: "Skip extra repository permissions the devcontainer requests."
        })
      )
    }),
    annotations: writes,
    run: async (input) => {
      const r = await gh.repo(input.repo);
      const body2 = Object.fromEntries(
        Object.entries({
          ref: input.branch,
          machine: input.machine,
          location: input.location,
          devcontainer_path: input.devcontainerPath,
          idle_timeout_minutes: input.idleTimeoutMinutes,
          retention_period_minutes: input.retentionPeriodMinutes,
          display_name: input.displayName,
          multi_repo_permissions_opt_out: input.defaultPermissions
        }).filter(([, v]) => v !== void 0)
      );
      return codespaceSummary(
        await scoped2(gh.rest("POST", `repos/${r.full}/codespaces`, { body: body2 }))
      );
    }
  }),
  delete: op({
    description: "Delete a codespace (yours, or a member's as org admin). Irreversible: uncommitted and unpushed changes in it are lost, so check unpushedChanges with view first. Replaces `gh codespace delete`.",
    input: s.object({ name: nameField, org: orgField, user: userField }),
    annotations: irreversible,
    run: async ({ name, org, user }) => {
      await scoped2(gh.rest("DELETE", memberPath(name, org, user)));
      return { name, deleted: true };
    }
  }),
  edit: op({
    description: "Rename a codespace or change its machine type (a machine change applies at the next start). Replaces `gh codespace edit`.",
    input: s.object({
      name: nameField,
      displayName: s.optional(s.string()),
      machine: s.optional(s.string())
    }),
    annotations: writes,
    run: async ({ name, displayName, machine }) => {
      if (displayName === void 0 && machine === void 0)
        throw new SurfaceError(
          "usage",
          "nothing to change",
          "pass displayName or machine"
        );
      const body2 = Object.fromEntries(
        Object.entries({ display_name: displayName, machine }).filter(
          ([, v]) => v !== void 0
        )
      );
      return codespaceSummary(
        await scoped2(
          gh.rest("PATCH", `user/codespaces/${enc(name)}`, { body: body2 })
        )
      );
    }
  }),
  stop: op({
    description: "Stop a running codespace (yours, or a member's as org admin); its files are kept. Replaces `gh codespace stop`.",
    input: s.object({ name: nameField, org: orgField, user: userField }),
    annotations: writes,
    run: async ({ name, org, user }) => codespaceSummary(
      await scoped2(gh.rest("POST", `${memberPath(name, org, user)}/stop`))
    )
  })
});

// packages/shared-skills/skills/github/scripts/src/comments.ts
var idField = s.integer({ description: "Comment id (the number after #issuecomment- in its URL)." });
var comment = (c) => ({
  id: num(c, "id"),
  author: optStr(c, "user", "login"),
  createdAt: str(c, "created_at"),
  updatedAt: optStr(c, "updated_at"),
  url: str(c, "html_url"),
  body: optStr(c, "body") ?? ""
});
var issueCommentsOp = (gh) => op({
  description: "Every conversation comment of an issue or PR, oldest first, with ids; since keeps only those updated after a time. truncated says the limit cut the list. Replaces `gh api .../issues/{n}/comments --paginate`.",
  input: s.object({
    repo: repoField,
    number: numberField,
    since: s.optional(s.string({ description: "ISO 8601 timestamp." })),
    limit: limitField(300)
  }),
  annotations: reads,
  run: async ({ repo, number, since, limit }) => {
    const r = await gh.repo(repo);
    const max = limit ?? 300;
    const raw = await gh.list(`repos/${r.full}/issues/${number}/comments`, max + 1, { query: { since } });
    return { repo: r.full, number, items: raw.slice(0, max).map(comment), truncated: raw.length > max };
  }
});
var commentOps = (gh) => ({
  view: op({
    description: "One issue or PR conversation comment by id, with the issue it belongs to. Replaces `gh api .../issues/comments/{id}`.",
    input: s.object({ repo: repoField, id: idField }),
    annotations: reads,
    run: async ({ repo, id }) => {
      const r = await gh.repo(repo);
      const c = await gh.rest("GET", `repos/${r.full}/issues/comments/${id}`);
      const issueUrl = optStr(c, "issue_url") ?? "";
      return { repo: r.full, ...comment(c), number: Number(issueUrl.slice(issueUrl.lastIndexOf("/") + 1)) || null };
    }
  }),
  delete: op({
    description: "Delete an issue or PR conversation comment by id. Edit one with issue.comment({ editId }) or pr.comment({ editId }). Replaces `gh api -X DELETE .../issues/comments/{id}`.",
    input: s.object({ repo: repoField, id: idField }),
    annotations: irreversible,
    run: async ({ repo, id }) => {
      const r = await gh.repo(repo);
      await gh.rest("DELETE", `repos/${r.full}/issues/comments/${id}`);
      return { repo: r.full, id, deleted: true };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/commits.ts
var refField2 = s.string({
  description: "Commit SHA, branch or tag."
});
var commitItem = (c) => ({
  sha: str(c, "sha"),
  subject: str(c, "commit", "message").split("\n", 1)[0] ?? "",
  message: str(c, "commit", "message"),
  author: optStr(c, "author", "login") ?? optStr(c, "commit", "author", "name"),
  authoredAt: optStr(c, "commit", "author", "date"),
  committer: optStr(c, "committer", "login") ?? optStr(c, "commit", "committer", "name"),
  committedAt: optStr(c, "commit", "committer", "date"),
  parents: arr(at(c, "parents") ?? [], "parents").map((p) => str(p, "sha")),
  url: str(c, "html_url")
});
var checkRun = (c) => ({
  id: num(c, "id"),
  name: str(c, "name"),
  status: str(c, "status"),
  conclusion: optStr(c, "conclusion"),
  app: optStr(c, "app", "slug"),
  startedAt: optStr(c, "started_at"),
  completedAt: optStr(c, "completed_at"),
  url: optStr(c, "html_url") ?? optStr(c, "details_url"),
  output: {
    title: optStr(c, "output", "title"),
    summary: optStr(c, "output", "summary"),
    annotations: optNum(c, "output", "annotations_count") ?? 0
  }
});
var commitOps = (gh) => ({
  view: op({
    description: "One commit: message, author, committer, parents, stats and the changed files (with patches when patch is true). Replaces `gh api repos/{o}/{r}/commits/{ref}`.",
    input: s.object({
      repo: repoField,
      ref: refField2,
      patch: s.optional(
        s.boolean({ description: "Include each file's patch (default false)." })
      )
    }),
    annotations: reads,
    run: async ({ repo, ref, patch }) => {
      const r = await gh.repo(repo);
      const c = await gh.rest("GET", `repos/${r.full}/commits/${enc(ref)}`);
      return {
        repo: r.full,
        ...commitItem(c),
        stats: {
          additions: optNum(c, "stats", "additions") ?? 0,
          deletions: optNum(c, "stats", "deletions") ?? 0,
          total: optNum(c, "stats", "total") ?? 0
        },
        files: arr(at(c, "files") ?? [], "files").map((f) => ({
          path: str(f, "filename"),
          status: str(f, "status"),
          additions: num(f, "additions"),
          deletions: num(f, "deletions"),
          previousPath: optStr(f, "previous_filename"),
          ...patch === true ? { patch: optStr(f, "patch") } : {}
        }))
      };
    }
  }),
  list: op({
    description: "Commits reachable from a ref (default branch when omitted), newest first, optionally only those touching a path or by an author, within since/until. truncated says the limit cut the list. Replaces `gh api repos/{o}/{r}/commits`.",
    input: s.object({
      repo: repoField,
      ref: s.optional(refField2),
      path: s.optional(s.string({ description: "Only commits touching this path." })),
      author: s.optional(s.string({ description: "Login or email." })),
      since: s.optional(s.string({ description: "ISO 8601 timestamp." })),
      until: s.optional(s.string({ description: "ISO 8601 timestamp." })),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ repo, ref, path, author, since, until, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 30;
      const raw = await gh.list(`repos/${r.full}/commits`, max + 1, {
        query: { sha: ref, path, author, since, until }
      });
      return {
        repo: r.full,
        items: raw.slice(0, max).map(commitItem),
        truncated: raw.length > max
      };
    }
  }),
  status: op({
    description: "The combined commit status of a ref (statuses posted by bots and CI that are not check runs): state success | failure | pending, and each context. Check runs are commit.checks. Replaces `gh api repos/{o}/{r}/commits/{ref}/status`.",
    input: s.object({ repo: repoField, ref: refField2 }),
    annotations: reads,
    run: async ({ repo, ref }) => {
      const r = await gh.repo(repo);
      const res = await gh.rest(
        "GET",
        `repos/${r.full}/commits/${enc(ref)}/status`,
        { query: { per_page: 100 } }
      );
      return {
        repo: r.full,
        sha: str(res, "sha"),
        state: str(res, "state"),
        total: num(res, "total_count"),
        statuses: arr(at(res, "statuses"), "statuses").map((x) => ({
          context: str(x, "context"),
          state: str(x, "state"),
          description: optStr(x, "description"),
          url: optStr(x, "target_url"),
          updatedAt: optStr(x, "updated_at")
        }))
      };
    }
  }),
  checks: op({
    description: "Check runs on a ref (not only a PR head): id, status, conclusion, app, output title and summary, and the annotation count; by default the latest run of each check. Then check.annotations({ checkRunId }) for the failure lines. Replaces `gh api repos/{o}/{r}/commits/{ref}/check-runs`.",
    input: s.object({
      repo: repoField,
      ref: refField2,
      name: s.optional(s.string({ description: "Only check runs with this name." })),
      all: s.optional(
        s.boolean({
          description: "Every run, not only the latest of each check (default false)."
        })
      ),
      limit: limitField(100)
    }),
    annotations: reads,
    run: async ({ repo, ref, name, all, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 100;
      const raw = await gh.list(
        `repos/${r.full}/commits/${enc(ref)}/check-runs`,
        max + 1,
        {
          query: { check_name: name, filter: all === true ? "all" : "latest" },
          key: "check_runs"
        }
      );
      return {
        repo: r.full,
        ref,
        items: raw.slice(0, max).map(checkRun),
        truncated: raw.length > max
      };
    }
  })
});
var checkOps = (gh) => ({
  annotations: op({
    description: "A check run's annotations: path, line range, level (failure | warning | notice), title and message; where a failing test or lint error is located. Take checkRunId from commit.checks. Replaces `gh api repos/{o}/{r}/check-runs/{id}/annotations`.",
    input: s.object({
      repo: repoField,
      checkRunId: s.integer({ description: "Check run id." }),
      limit: limitField(100)
    }),
    annotations: reads,
    run: async ({ repo, checkRunId, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 100;
      const raw = await gh.list(
        `repos/${r.full}/check-runs/${checkRunId}/annotations`,
        max + 1
      );
      return {
        repo: r.full,
        checkRunId,
        items: raw.slice(0, max).map((a) => ({
          path: str(a, "path"),
          startLine: optNum(a, "start_line"),
          endLine: optNum(a, "end_line"),
          level: str(a, "annotation_level"),
          title: optStr(a, "title"),
          message: str(a, "message"),
          details: optStr(a, "raw_details")
        })),
        truncated: raw.length > max
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/discussion-lookup.ts
var categoryField = s.string({
  description: "Category name or slug."
});
var DISCUSSION = `id number title url closed stateReason isAnswered createdAt updatedAt
author{login} category{name slug} labels(first:20){nodes{name}} comments{totalCount}`;
var discussionSummary = (d) => ({
  id: str(d, "id"),
  number: num(d, "number"),
  title: str(d, "title"),
  url: str(d, "url"),
  author: optStr(d, "author", "login"),
  category: optStr(d, "category", "name"),
  closed: bool(d, "closed"),
  stateReason: optStr(d, "stateReason"),
  answered: bool(d, "isAnswered"),
  labels: names(d, "name", "labels"),
  comments: optNum(d, "comments", "totalCount") ?? 0,
  createdAt: str(d, "createdAt"),
  updatedAt: str(d, "updatedAt")
});
var lookup = async (gh, r, want) => {
  const labels = want.labels ?? [];
  const vars = labels.map((_, i) => `$l${i}:String!`).join("");
  const query = `query($owner:String!,$name:String!,$number:Int!,$byNumber:Boolean!,$categories:Boolean!${vars}){
repository(owner:$owner,name:$name){id
discussion(number:$number) @include(if:$byNumber){id}
discussionCategories(first:100) @include(if:$categories){nodes{id name slug}}
${labels.map((_, i) => `l${i}:label(name:$l${i}){id}`).join(" ")}}}`;
  const data = await gh.graphql(query, {
    owner: r.owner,
    name: r.name,
    number: want.number ?? 0,
    byNumber: want.number !== void 0,
    categories: want.category !== void 0,
    ...Object.fromEntries(labels.map((l, i) => [`l${i}`, l]))
  });
  const repo = at(data, "repository");
  const discussionId = optStr(repo, "discussion", "id");
  if (want.number !== void 0 && discussionId === null)
    throw new SurfaceError(
      "not_found",
      `no discussion #${want.number} in ${r.full}`,
      "check the number"
    );
  const labelIds = labels.map((label, i) => {
    const id = optStr(repo, `l${i}`, "id");
    if (id === null)
      throw new SurfaceError(
        "not_found",
        `no label "${label}" in ${r.full}`,
        "create it first or check the spelling"
      );
    return id;
  });
  return {
    repoId: str(repo, "id"),
    discussionId: discussionId ?? "",
    category: want.category === void 0 ? void 0 : pickCategory(r, want.category, categoryList(repo)),
    labelIds
  };
};
var categoryList = (repo) => nodes(repo, "discussionCategories").map((c) => ({
  id: str(c, "id"),
  name: str(c, "name"),
  slug: str(c, "slug")
}));
var pickCategory = (r, given, all) => {
  const want = given.toLowerCase();
  const hit = all.find(
    (c) => c.name.toLowerCase() === want || c.slug.toLowerCase() === want
  );
  if (hit === void 0)
    throw new SurfaceError(
      "not_found",
      `no discussion category "${given}" in ${r.full}`,
      `use one of: ${all.map((c) => c.name).join(", ") || "(discussions may be disabled)"}`
    );
  return hit;
};
var setLabels = async (gh, id, add, remove) => {
  if (add.length > 0)
    await gh.graphql(
      "mutation($id:ID!,$labels:[ID!]!){addLabelsToLabelable(input:{labelableId:$id,labelIds:$labels}){clientMutationId}}",
      { id, labels: add }
    );
  if (remove.length > 0)
    await gh.graphql(
      "mutation($id:ID!,$labels:[ID!]!){removeLabelsFromLabelable(input:{labelableId:$id,labelIds:$labels}){clientMutationId}}",
      { id, labels: remove }
    );
};

// packages/shared-skills/skills/github/scripts/src/discussion-list.ts
var LIST = `query($owner:String!,$name:String!,$first:Int!,$after:String,$states:[DiscussionState!],$categoryId:ID,$answered:Boolean,$orderBy:DiscussionOrder){
repository(owner:$owner,name:$name){discussions(first:$first,after:$after,states:$states,categoryId:$categoryId,answered:$answered,orderBy:$orderBy){
pageInfo{endCursor hasNextPage} nodes{${DISCUSSION}}}}}`;
var SEARCH = `query($q:String!,$first:Int!,$after:String){search(type:DISCUSSION,query:$q,first:$first,after:$after){
pageInfo{endCursor hasNextPage} nodes{... on Discussion{${DISCUSSION}}}}}`;
var pages = async (limit, after, fetch2) => {
  const items = [];
  let cursor = after ?? null;
  let hasNextPage = false;
  do {
    const conn = await fetch2(Math.min(100, limit - items.length), cursor);
    items.push(...nodes(conn));
    hasNextPage = bool(conn, "pageInfo", "hasNextPage");
    cursor = hasNextPage ? optStr(conn, "pageInfo", "endCursor") : null;
  } while (cursor !== null && items.length < limit);
  return { items: items.slice(0, limit), endCursor: cursor, truncated: hasNextPage || items.length > limit };
};
var quote = (v) => `"${v.replaceAll('"', "")}"`;
var discussionListOp = (gh) => op({
  description: "Discussions in a repository, newest activity first, with the cursor for the next page in endCursor. Author, label and search filters go through GitHub search. Replaces `gh discussion list`.",
  input: s.object({
    repo: repoField,
    state: s.optional(s.enum(["open", "closed", "all"])),
    category: s.optional(categoryField),
    author: s.optional(s.string()),
    labels: s.optional(s.array(s.string())),
    answered: s.optional(s.boolean()),
    search: s.optional(s.string({ description: "Search query text." })),
    sort: s.optional(s.enum(["created", "updated"])),
    order: s.optional(s.enum(["asc", "desc"])),
    limit: limitField(30),
    after: s.optional(
      s.string({ description: "endCursor of a previous page." })
    )
  }),
  annotations: reads,
  run: async (input) => {
    const r = await gh.repo(input.repo);
    const state = input.state ?? "open";
    const sort = input.sort ?? "updated";
    const order = input.order ?? "desc";
    const category = input.category === void 0 ? void 0 : (await lookup(gh, r, { category: input.category })).category;
    const viaSearch = input.author !== void 0 || (input.labels?.length ?? 0) > 0 || input.search !== void 0;
    const { items, endCursor, truncated } = await pages(
      input.limit ?? 30,
      input.after,
      async (first, after) => {
        if (!viaSearch)
          return at(
            await gh.graphql(LIST, {
              owner: r.owner,
              name: r.name,
              first,
              after,
              states: state === "all" ? null : [state.toUpperCase()],
              categoryId: category?.id ?? null,
              answered: input.answered ?? null,
              orderBy: {
                field: sort === "created" ? "CREATED_AT" : "UPDATED_AT",
                direction: order.toUpperCase()
              }
            }),
            "repository",
            "discussions"
          );
        const q = [
          `repo:${r.full}`,
          state === "all" ? "" : `is:${state}`,
          input.author === void 0 ? "" : `author:${input.author}`,
          ...(input.labels ?? []).map((l) => `label:${quote(l)}`),
          category === void 0 ? "" : `category:${quote(category.name)}`,
          input.answered === void 0 ? "" : input.answered ? "is:answered" : "is:unanswered",
          `sort:${sort}-${order}`,
          input.search ?? ""
        ].filter(Boolean);
        return at(
          await gh.graphql(SEARCH, { q: q.join(" "), first, after }),
          "search"
        );
      }
    );
    return { repo: r.full, items: items.map(discussionSummary), endCursor, truncated };
  }
});

// packages/shared-skills/skills/github/scripts/src/discussions.ts
var numberField2 = s.integer({ description: "Discussion number." });
var VIEW = `query($owner:String!,$name:String!,$number:Int!,$comments:Int!){repository(owner:$owner,name:$name){discussion(number:$number){
${DISCUSSION} body answer{id url} latest:comments(last:$comments){nodes{id databaseId url body createdAt isAnswer upvoteCount author{login} replies{totalCount}}}}}}`;
var SUMMARY = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){discussion(number:$number){${DISCUSSION}}}}`;
var read = async (gh, r, number) => {
  const d = at(
    await gh.graphql(SUMMARY, { owner: r.owner, name: r.name, number }),
    "repository",
    "discussion"
  );
  return { repo: r.full, ...discussionSummary(d) };
};
var discussionOps = (gh) => ({
  list: discussionListOp(gh),
  view: op({
    description: "One discussion with its body, answer and optionally its latest N top-level comments (each with its reply count). Replaces `gh discussion view`.",
    input: s.object({
      repo: repoField,
      number: numberField2,
      comments: s.optional(
        s.integer({
          description: "Latest top-level comments to include (default 0, max 100)."
        })
      )
    }),
    annotations: reads,
    run: async ({ repo, number, comments }) => {
      const r = await gh.repo(repo);
      const d = at(
        await gh.graphql(VIEW, {
          owner: r.owner,
          name: r.name,
          number,
          comments: Math.min(comments ?? 0, 100)
        }),
        "repository",
        "discussion"
      );
      if (d === null || d === void 0)
        throw new SurfaceError(
          "not_found",
          `no discussion #${number} in ${r.full}`,
          "check the number"
        );
      return {
        repo: r.full,
        ...discussionSummary(d),
        body: optStr(d, "body") ?? "",
        answer: optStr(d, "answer", "url"),
        latestComments: nodes(d, "latest").map((c) => ({
          id: str(c, "id"),
          databaseId: optNum(c, "databaseId"),
          author: optStr(c, "author", "login"),
          createdAt: str(c, "createdAt"),
          isAnswer: bool(c, "isAnswer"),
          upvotes: optNum(c, "upvoteCount") ?? 0,
          replies: optNum(c, "replies", "totalCount") ?? 0,
          url: str(c, "url"),
          body: str(c, "body")
        }))
      };
    }
  }),
  create: op({
    description: "Open a discussion in a category (name or slug), optionally labelled. Replaces `gh discussion create`.",
    input: s.object({
      repo: repoField,
      title: s.string(),
      body: s.optional(s.string()),
      category: categoryField,
      labels: s.optional(s.array(s.string()))
    }),
    annotations: writes,
    run: async ({ repo, title, body: body2, category, labels }) => {
      const r = await gh.repo(repo);
      const ids = await lookup(gh, r, { category, labels: labels ?? [] });
      const d = at(
        await gh.graphql(
          "mutation($input:CreateDiscussionInput!){createDiscussion(input:$input){discussion{id number url}}}",
          {
            input: {
              repositoryId: ids.repoId,
              categoryId: ids.category?.id ?? "",
              title,
              body: body2 ?? ""
            }
          }
        ),
        "createDiscussion",
        "discussion"
      );
      await setLabels(gh, str(d, "id"), ids.labelIds, []);
      return {
        repo: r.full,
        id: str(d, "id"),
        number: num(d, "number"),
        url: str(d, "url"),
        labels: labels ?? []
      };
    }
  }),
  edit: op({
    description: "Change a discussion's title, body or category, and add or remove labels. Returns the discussion as it stands afterwards. Replaces `gh discussion edit`.",
    input: s.object({
      repo: repoField,
      number: numberField2,
      title: s.optional(s.string()),
      body: s.optional(s.string()),
      category: s.optional(categoryField),
      addLabels: s.optional(s.array(s.string())),
      removeLabels: s.optional(s.array(s.string()))
    }),
    annotations: writes,
    run: async (input) => {
      const add = input.addLabels ?? [];
      const remove = input.removeLabels ?? [];
      const update2 = { title: input.title, body: input.body };
      if (Object.values(update2).every((v) => v === void 0) && input.category === void 0 && add.length + remove.length === 0)
        throw new SurfaceError(
          "usage",
          "nothing to change",
          "pass title, body, category, addLabels or removeLabels"
        );
      const r = await gh.repo(input.repo);
      const ids = await lookup(gh, r, {
        number: input.number,
        ...input.category === void 0 ? {} : { category: input.category },
        labels: [...add, ...remove]
      });
      const fields2 = Object.fromEntries(
        Object.entries({ ...update2, categoryId: ids.category?.id }).filter(
          ([, v]) => v !== void 0
        )
      );
      if (Object.keys(fields2).length > 0)
        await gh.graphql(
          "mutation($input:UpdateDiscussionInput!){updateDiscussion(input:$input){discussion{id}}}",
          { input: { discussionId: ids.discussionId, ...fields2 } }
        );
      await setLabels(
        gh,
        ids.discussionId,
        ids.labelIds.slice(0, add.length),
        ids.labelIds.slice(add.length)
      );
      return read(gh, r, input.number);
    }
  }),
  comment: op({
    description: "Comment on a discussion, reply in a comment's thread (replyTo), or replace an existing comment's body (editId). Replaces `gh discussion comment`.",
    input: s.object({
      repo: repoField,
      number: s.optional(numberField2),
      body: s.string(),
      replyTo: s.optional(
        s.string({
          description: "Node id of the top-level comment to reply under."
        })
      ),
      editId: s.optional(
        s.string({ description: "Node id of an existing comment to replace." })
      )
    }),
    annotations: writes,
    run: async ({ repo, number, body: body2, replyTo, editId }) => {
      if (editId !== void 0) {
        if (replyTo !== void 0)
          throw new SurfaceError(
            "usage",
            "pass replyTo or editId, not both",
            "editId replaces a comment; replyTo adds one"
          );
        const c2 = at(
          await gh.graphql(
            "mutation($input:UpdateDiscussionCommentInput!){updateDiscussionComment(input:$input){comment{id url}}}",
            { input: { commentId: editId, body: body2 } }
          ),
          "updateDiscussionComment",
          "comment"
        );
        return { id: str(c2, "id"), url: str(c2, "url") };
      }
      if (number === void 0)
        throw new SurfaceError(
          "usage",
          "pass the discussion number",
          "number is optional only together with editId"
        );
      const r = await gh.repo(repo);
      const { discussionId } = await lookup(gh, r, { number });
      const c = at(
        await gh.graphql(
          "mutation($input:AddDiscussionCommentInput!){addDiscussionComment(input:$input){comment{id url}}}",
          {
            input: {
              discussionId,
              body: body2,
              ...replyTo === void 0 ? {} : { replyToId: replyTo }
            }
          }
        ),
        "addDiscussionComment",
        "comment"
      );
      return { repo: r.full, id: str(c, "id"), url: str(c, "url") };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/git-auth.ts
var TOKEN_VAR = "GITHUB_SDK_GIT_TOKEN";
var HOSTS = ["github.com", "gist.github.com"];
var HELPER = `!f() { test "$1" = get && printf 'username=x-access-token\\npassword=%s\\n' "$${TOKEN_VAR}"; }; f`;
var TOKEN_VARS = /* @__PURE__ */ new Set([
  "GH_TOKEN",
  "GITHUB_TOKEN",
  TOKEN_VAR
]);
var gitChildEnv = (base2, auth) => ({
  ...Object.fromEntries(
    Object.entries(base2).flatMap(
      ([name, value]) => value === void 0 || TOKEN_VARS.has(name) ? [] : [[name, value]]
    )
  ),
  ...auth
});
var gitAuthEnv = (token) => {
  const pairs = HOSTS.flatMap((host) => [
    [`credential.https://${host}.helper`, ""],
    [`credential.https://${host}.helper`, HELPER]
  ]);
  return {
    [TOKEN_VAR]: token,
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: String(pairs.length),
    ...Object.fromEntries(
      pairs.flatMap(([key, value], i) => [
        [`GIT_CONFIG_KEY_${i}`, key],
        [`GIT_CONFIG_VALUE_${i}`, value]
      ])
    )
  };
};

// packages/shared-skills/skills/github/scripts/src/env.ts
var spawnResult = async (cmd, env = process.env) => {
  try {
    const proc = Bun.spawn([...cmd], {
      env,
      stdout: "pipe",
      stderr: "pipe",
      stdin: "ignore"
    });
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited
    ]);
    return code === 0 ? { out: out.trim(), why: "" } : { out: void 0, why: err.trim().split("\n")[0] ?? "" };
  } catch (error) {
    return { out: void 0, why: error instanceof Error ? error.message : String(error) };
  }
};
var spawnText = async (cmd, env = process.env) => (await spawnResult(cmd, env)).out;
var runGit = async (args, cwd, env) => {
  try {
    const proc = Bun.spawn(["git", ...args], {
      cwd,
      env,
      stdout: "pipe",
      stderr: "pipe",
      stdin: "ignore"
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited
    ]);
    return { code, stdout, stderr };
  } catch (error) {
    return {
      code: 127,
      stdout: "",
      stderr: error instanceof Error ? error.message : String(error)
    };
  }
};
var tokenSource2 = (env = () => process.env, gh = () => spawnResult(["gh", "auth", "token", "--hostname", "github.com"])) => {
  let cached;
  const read2 = () => {
    cached ??= (async () => {
      const fromEnv = env()["GH_TOKEN"] || env()["GITHUB_TOKEN"];
      if (fromEnv) return fromEnv;
      const fromGh = await gh();
      if (fromGh.out) return fromGh.out;
      throw new SurfaceError(
        "auth",
        fromGh.why === "" ? "no GitHub token" : `no GitHub token (gh auth token: ${fromGh.why})`,
        "set GH_TOKEN, or log in once with `gh auth login`"
      );
    })().catch((error) => {
      cached = void 0;
      throw error;
    });
    return cached;
  };
  return Object.assign(read2, {
    forget: () => {
      cached = void 0;
    }
  });
};
var NAME = /^[\w.-]+$/;
var GITHUB_HOST = /^(?:www\.|ssh\.)?github\.com$/i;
var ownerName = (owner, repo) => {
  const name = repo?.replace(/\.git$/, "");
  if (!owner || !name || !NAME.test(owner) || !NAME.test(name)) return void 0;
  return { owner, name, full: `${owner}/${name}` };
};
var parseRepo = (text2) => {
  const t = text2.trim();
  const scp = /^[\w.-]+@([\w.-]+):([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(t);
  if (scp) return /github|^[\w-]+$/i.test(scp[1] ?? "") ? ownerName(scp[2], scp[3]) : void 0;
  const bare2 = /^([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(t);
  if (bare2 && !GITHUB_HOST.test(bare2[1] ?? "")) return ownerName(bare2[1], bare2[2]);
  const url = URL.parse(/^[a-z][a-z+.-]*:\/\//i.test(t) ? t : `https://${t}`);
  if (url === null || !GITHUB_HOST.test(url.hostname)) return void 0;
  const [owner, repo] = url.pathname.split("/").filter(Boolean);
  return ownerName(owner, repo);
};
var defaultDeps = () => ({
  fetch: (url, init) => fetch(url, init),
  git: runGit,
  env: () => process.env,
  ...(() => {
    const token = tokenSource2();
    return { token, forgetToken: token.forget };
  })(),
  originRepo: () => spawnText(
    ["git", "remote", "get-url", "origin"],
    gitChildEnv(process.env, {})
  ),
  sleep: (ms) => Bun.sleep(ms),
  now: () => Date.now(),
  apiUrl: "https://api.github.com/"
});

// packages/shared-skills/skills/github/scripts/src/gist-shape.ts
import { basename } from "node:path";
var gistField = s.string({
  description: "Gist id or its gist.github.com URL."
});
var gistId = (given) => {
  const last = given.trim().replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop();
  const id = last?.replace(/\.git$/, "") ?? "";
  if (!/^[\da-f]+$/i.test(id))
    throw new SurfaceError(
      "usage",
      `not a gist id or URL: ${given}`,
      "pass the id from `gist list` or a https://gist.github.com/<user>/<id> URL"
    );
  return id;
};
var fileList = (g) => Object.values(obj(at(g, "files"), "files")).flatMap(
  (f) => isObj(f) ? [f] : []
);
var gistSummary = (g) => ({
  id: str(g, "id"),
  description: optStr(g, "description"),
  public: bool(g, "public"),
  url: str(g, "html_url"),
  updatedAt: optStr(g, "updated_at")
});
var gistWritten = (g) => ({
  ...gistSummary(g),
  files: fileList(g).map((f) => str(f, "filename"))
});
var readPaths = async (paths) => Object.fromEntries(
  await Promise.all(
    paths.map(async (p) => [
      basename(p),
      { content: await Bun.file(p).text() }
    ])
  )
);
var contentsOf = (files) => Object.fromEntries(
  Object.entries(files).map(([name, content]) => [name, { content }])
);

// packages/shared-skills/skills/github/scripts/src/gists-write.ts
var gistWriteOps = (gh) => ({
  create: op({
    description: "Create a gist from inline contents and/or local files; secret unless `public`. Replaces `gh gist create`.",
    input: s.object({
      files: s.optional(
        s.record(s.string(), { description: "filename -> content." })
      ),
      paths: s.optional(
        s.array(s.string(), {
          description: "Local files to upload under their base names."
        })
      ),
      description: s.optional(s.string()),
      public: s.optional(s.boolean())
    }),
    annotations: writes,
    run: async ({ files, paths, description, public: isPublic }) => {
      const contents2 = {
        ...contentsOf(files ?? {}),
        ...await readPaths(paths ?? [])
      };
      if (Object.keys(contents2).length === 0)
        throw new SurfaceError(
          "usage",
          "a gist needs at least one file",
          "pass files or paths"
        );
      return gistWritten(
        await gh.rest("POST", "gists", {
          body: {
            files: contents2,
            public: isPublic ?? false,
            ...description === void 0 ? {} : { description }
          }
        })
      );
    }
  }),
  edit: op({
    description: "Change a gist's description, replace or add file contents, add local files, or remove files. Replaces `gh gist edit`.",
    input: s.object({
      id: gistField,
      description: s.optional(s.string()),
      set: s.optional(
        s.record(s.string(), {
          description: "filename -> new content (adds the file if missing)."
        })
      ),
      add: s.optional(
        s.array(s.string(), {
          description: "Local files to add under their base names."
        })
      ),
      remove: s.optional(s.array(s.string(), { description: "Filenames." }))
    }),
    annotations: writes,
    run: async ({ id, description, set, add, remove }) => {
      const gist = gistId(id);
      const files = {
        ...contentsOf(set ?? {}),
        ...await readPaths(add ?? []),
        ...Object.fromEntries((remove ?? []).map((name) => [name, null]))
      };
      if (description === void 0 && Object.keys(files).length === 0)
        throw new SurfaceError(
          "usage",
          "nothing to change",
          "pass description, set, add or remove"
        );
      return gistWritten(
        await gh.rest("PATCH", `gists/${enc(gist)}`, {
          body: {
            ...description === void 0 ? {} : { description },
            ...Object.keys(files).length === 0 ? {} : { files }
          }
        })
      );
    }
  }),
  rename: op({
    description: "Rename one file in a gist, keeping its content. Replaces `gh gist rename`.",
    input: s.object({ id: gistField, from: s.string(), to: s.string() }),
    annotations: writes,
    run: async ({ id, from, to }) => gistWritten(
      await gh.rest("PATCH", `gists/${enc(gistId(id))}`, {
        body: { files: { [from]: { filename: to } } }
      })
    )
  }),
  delete: op({
    description: "Delete a gist and its history. Replaces `gh gist delete`.",
    input: s.object({ id: gistField }),
    annotations: irreversible,
    run: async ({ id }) => {
      const gist = gistId(id);
      await gh.rest("DELETE", `gists/${enc(gist)}`);
      return { id: gist, deleted: true };
    }
  }),
  clone: op({
    description: "Clone a gist's git repository into a local directory. Replaces `gh gist clone`.",
    input: s.object({
      id: gistField,
      dir: s.string({ description: "Directory to clone into." })
    }),
    annotations: writes,
    run: async ({ id, dir }) => {
      const gist = gistId(id);
      await gh.git(["clone", `https://gist.github.com/${gist}.git`, dir], ".");
      return { id: gist, dir };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/gists.ts
var LIST2 = `query($n: Int!, $after: String, $privacy: GistPrivacy!, $content: Boolean!) {
  viewer { gists(first: $n, after: $after, privacy: $privacy, orderBy: { field: CREATED_AT, direction: DESC }) {
    nodes { name description isPublic updatedAt url files(limit: 300) { name text @include(if: $content) } }
    pageInfo { hasNextPage endCursor }
  } }
}`;
var gistOps = (gh) => ({
  list: op({
    description: "Your gists, newest first, optionally only public or secret ones and only those whose description or file names match a regex. Replaces `gh gist list`.",
    input: s.object({
      visibility: s.optional(s.enum(["all", "public", "secret"])),
      filter: s.optional(
        s.string({
          description: "Regex matched against the description and file names."
        })
      ),
      includeContent: s.optional(
        s.boolean({ description: "Also match the filter against file text." })
      ),
      limit: limitField(10)
    }),
    annotations: reads,
    run: async ({ visibility, filter, includeContent, limit }) => {
      const max = limit ?? 10;
      const pattern2 = filter === void 0 ? void 0 : new RegExp(filter);
      const want = pattern2 === void 0 ? max : max + 1;
      const content = pattern2 !== void 0 && includeContent === true;
      const items = [];
      let after = null;
      let hasNextPage = false;
      do {
        const page2 = at(
          await gh.graphql(LIST2, {
            n: pattern2 === void 0 ? Math.min(100, want - items.length) : 100,
            after,
            privacy: (visibility ?? "all").toUpperCase(),
            content
          }),
          "viewer",
          "gists"
        );
        for (const g of nodes(page2)) {
          const files = arr(at(g, "files") ?? [], "files");
          const fields2 = [
            optStr(g, "description") ?? "",
            ...files.map((f) => str(f, "name")),
            ...content ? files.map((f) => optStr(f, "text") ?? "") : []
          ];
          if (pattern2 !== void 0 && !fields2.some((t) => pattern2.test(t)))
            continue;
          items.push({
            id: str(g, "name"),
            description: optStr(g, "description"),
            public: bool(g, "isPublic"),
            files: files.map((f) => str(f, "name")),
            updatedAt: str(g, "updatedAt"),
            url: str(g, "url")
          });
          if (items.length >= want) break;
        }
        hasNextPage = bool(page2, "pageInfo", "hasNextPage");
        after = hasNextPage ? optStr(page2, "pageInfo", "endCursor") : null;
      } while (after !== null && items.length < want);
      return {
        items: items.slice(0, max),
        truncated: items.length > max || pattern2 === void 0 && hasNextPage
      };
    }
  }),
  view: op({
    description: "A gist's description, visibility and files with name, size and full content (a file over 1 MB is fetched from its raw URL; one over 10 MB needs `gist clone`). Replaces `gh gist view`.",
    input: s.object({
      id: gistField,
      filename: s.optional(s.string({ description: "Return only this file." })),
      files: s.optional(
        s.boolean({ description: "Return file names and sizes only." })
      )
    }),
    annotations: reads,
    run: async ({ id, filename, files }) => {
      const g = await gh.rest("GET", `gists/${enc(gistId(id))}`);
      const all = fileList(g).filter(
        (f) => filename === void 0 || str(f, "filename") === filename
      );
      if (filename !== void 0 && all.length === 0)
        throw new SurfaceError(
          "not_found",
          `gist has no file named ${filename}`,
          "list its files with `files: true`"
        );
      const content = async (f) => bool(f, "truncated") ? new TextDecoder().decode(await gh.content(str(f, "raw_url"))) : optStr(f, "content") ?? "";
      return {
        ...gistSummary(g),
        files: await Promise.all(
          all.map(async (f) => ({
            name: str(f, "filename"),
            size: num(f, "size"),
            ...files === true ? {} : { content: await content(f), rawUrl: str(f, "raw_url") }
          }))
        )
      };
    }
  }),
  ...gistWriteOps(gh)
});

// packages/shared-skills/skills/github/scripts/src/graphql.ts
var MAX_RATE_WAIT_MS = 6e4;
var RETRIES = 3;
var isQuery = (query) => /^\s*(?:#[^\n]*\n\s*)*(?:query\b|\{)/.test(query);
var describe = (e) => {
  const message = optStr(e, "message") ?? "";
  const path = at(e, "path");
  return Array.isArray(path) && path.length > 0 ? `${message} (at ${path.join(".")})` : message;
};
var HINTS = {
  not_found: "check owner/name and number",
  forbidden: "the token cannot read one of the requested fields (fine-grained and App tokens lack some); drop that field, or call api.graphql with partial: true to keep the rest",
  graphql: "fix the query or its variables"
};
var createGraphql = (deps, wire) => {
  const answer = async (query, variables) => {
    const target3 = wire.url("graphql", void 0);
    const req = { body: { query, variables }, idempotent: isQuery(query) };
    for (let attempt = 0; ; attempt++) {
      const { body: body2, headers } = await wire.exchange("POST", target3, req, async (res) => ({
        body: await wire.decode(res),
        headers: res.headers
      }));
      const raw = at(body2, "errors");
      const errors = Array.isArray(raw) ? raw : [];
      if (errors.some((e) => optStr(e, "type") === "RATE_LIMITED")) {
        const reset = Number(headers.get("x-ratelimit-reset") ?? "NaN") * 1e3;
        const waitMs = Number.isFinite(reset) ? reset - deps.now() : MAX_RATE_WAIT_MS;
        if (waitMs <= MAX_RATE_WAIT_MS && attempt < RETRIES) {
          await deps.sleep(Math.max(waitMs, 1e3));
          continue;
        }
        throw new SurfaceError(
          "rate_limited",
          "GitHub GraphQL rate limit hit",
          `resets ${Number.isFinite(reset) ? new Date(reset).toISOString() : "within the hour"}; check with \`api rate\``
        );
      }
      const data = at(body2, "data");
      return { data: isObj(data) ? data : null, errors };
    }
  };
  const graphql = async (query, variables) => {
    const { data, errors } = await answer(query, variables);
    if (errors.length > 0) {
      const type = optStr(errors[0], "type") ?? "";
      const kind = type === "NOT_FOUND" ? "not_found" : type === "FORBIDDEN" ? "forbidden" : "graphql";
      throw new SurfaceError(kind, await wire.redact(errors.map(describe).join("; ")), HINTS[kind]);
    }
    if (data === null)
      throw new SurfaceError("invalid_response", "GraphQL response had no data", "inspect it with `api graphql`");
    return data;
  };
  return { graphql, graphqlPartial: answer };
};

// packages/shared-skills/skills/github/scripts/src/errors.ts
var rateLimit = (res, now) => {
  const limited = res.status === 429 || res.status === 403 && (res.headers.get("x-ratelimit-remaining") === "0" || res.headers.has("retry-after"));
  if (!limited) return void 0;
  const after = Number(res.headers.get("retry-after") ?? "NaN");
  const reset = Number(res.headers.get("x-ratelimit-reset") ?? "NaN") * 1e3;
  const waitMs = Number.isFinite(after) ? after * 1e3 : Number.isFinite(reset) ? reset - now : 6e4;
  const when = Number.isFinite(reset) ? new Date(reset).toISOString() : `in ${Math.ceil(waitMs / 1e3)} s`;
  return { waitMs, when };
};
var validation = (e) => {
  const field3 = [optStr(e, "resource"), optStr(e, "field")].filter((part) => part !== null).join(".");
  const code = optStr(e, "code") ?? "";
  return field3 === "" ? code : `${field3}: ${code}`;
};
var errorMessage = (text2) => {
  try {
    const body2 = JSON.parse(text2);
    const errors = at(body2, "errors");
    const detail2 = Array.isArray(errors) ? errors.map(
      (e) => typeof e === "string" ? e : optStr(e, "message") ?? validation(e)
    ).filter(Boolean).join("; ") : "";
    return [optStr(body2, "message") ?? "", detail2].filter(Boolean).join(": ");
  } catch {
    return text2.slice(0, 300);
  }
};
var kindFor = (status2, message) => {
  if (status2 === 401)
    return [
      "auth",
      "the token is invalid or expired; refresh GH_TOKEN or `gh auth login`"
    ];
  if (status2 === 404)
    return [
      "not_found",
      "check owner/name and number; a private repo also answers 404 without access"
    ];
  if (status2 === 403)
    return [
      "forbidden",
      message.includes("Upgrade to GitHub") ? "the account's plan does not offer this on a private repository; no token change fixes it" : "the token lacks a scope or the repo blocks this action"
    ];
  if (status2 === 405 || status2 === 409)
    return [
      "conflict",
      "the target state forbids this (not mergeable, head moved, or already done)"
    ];
  if (status2 === 422)
    return [
      "invalid",
      /already[ _]exists/.test(message) ? "it already exists" : "fix the fields named in the message"
    ];
  if (status2 >= 500) return ["server", "GitHub failed; retry later"];
  return ["http", "see the message"];
};

// packages/shared-skills/skills/github/scripts/src/wire.ts
var MAX_RATE_WAIT_MS2 = 6e4;
var RETRIES2 = 3;
var MAX_REDIRECTS = 3;
var REQUEST_TIMEOUT_MS = 6e4;
var UPLOAD_TIMEOUT_MS = 6e5;
var SECONDARY_WAIT_MS = 6e4;
var backoff = (attempt) => 1e3 * 2 ** attempt;
var messageOf = (error) => error instanceof Error ? error.message : String(error);
var retryable = (method, req) => method === "GET" || req.idempotent === true;
var UPLOAD_ORIGIN = "https://uploads.github.com";
var createWire = (deps) => {
  const redact = async (text2) => {
    const token = await deps.token().catch(() => "");
    return token ? text2.split(token).join("[redacted]") : text2;
  };
  const api = new URL(
    deps.apiUrl.endsWith("/") ? deps.apiUrl : `${deps.apiUrl}/`
  );
  const inApi = (u) => u.origin === api.origin && u.pathname.startsWith(api.pathname);
  const url = (path, query) => {
    const u = new URL(path.replace(/^\/+/, ""), api);
    if (!inApi(u))
      throw new SurfaceError(
        "usage",
        `path leaves the API: ${path}`,
        "pass a path like repos/owner/name/pulls"
      );
    for (const [k, v] of Object.entries(query ?? {}))
      if (v !== void 0) u.searchParams.set(k, String(v));
    return u;
  };
  const payload = (req) => {
    if (req.raw !== void 0)
      return {
        type: { "content-type": req.raw.contentType },
        body: { body: req.raw.bytes }
      };
    if (req.body === void 0) return { type: {}, body: {} };
    return {
      type: { "content-type": "application/json" },
      body: { body: JSON.stringify(req.body) }
    };
  };
  const secondaryLimit = async (res) => {
    if (res.status !== 403 && res.status !== 429) return void 0;
    const text2 = await res.clone().text().catch(() => "");
    return /secondary rate limit|abuse detection/i.test(text2) ? { waitMs: SECONDARY_WAIT_MS, when: `in ${SECONDARY_WAIT_MS / 1e3} s` } : void 0;
  };
  const send = async (method, target3, req) => {
    let token = await deps.token();
    let reauthed = false;
    const { type, body: body2 } = payload(req);
    let at2 = target3;
    let redirects = 0;
    for (let attempt = 0; ; attempt++) {
      if (!inApi(at2) && at2.origin !== UPLOAD_ORIGIN)
        throw new SurfaceError(
          "invalid_response",
          `refusing to send the token to ${at2.origin}`,
          "a page link or redirect pointed outside the GitHub API; inspect the response with `api rest`"
        );
      let res;
      try {
        res = await deps.fetch(at2.href, {
          method,
          redirect: "manual",
          signal: AbortSignal.timeout(
            req.raw === void 0 ? REQUEST_TIMEOUT_MS : UPLOAD_TIMEOUT_MS
          ),
          headers: {
            authorization: `Bearer ${token}`,
            accept: req.accept ?? "application/vnd.github+json",
            // Pinned on purpose, supported until 2028-03-10. Moving to 2026-03-10 is a migration, not a bump:
            // it drops merge_commit_sha from pull request responses (read by pr.list) and the singular
            // assignee, and changes the run.dispatch and attestation responses.
            "x-github-api-version": "2022-11-28",
            "user-agent": "github-skill",
            ...type
          },
          ...body2
        });
      } catch (error) {
        if (retryable(method, req) && attempt < RETRIES2) {
          await deps.sleep(backoff(attempt));
          continue;
        }
        throw new SurfaceError(
          "network",
          await redact(`${method} ${target3.pathname}: ${messageOf(error)}`),
          retryable(method, req) ? "check connectivity and retry" : "a write may have landed before the connection failed; read the target back before sending it again"
        );
      }
      if (res.status === 401 && !reauthed && deps.forgetToken !== void 0) {
        deps.forgetToken();
        const fresh = await deps.token().catch(() => token);
        reauthed = true;
        if (fresh !== token) {
          token = fresh;
          continue;
        }
      }
      const limit = rateLimit(res, deps.now()) ?? await secondaryLimit(res);
      if (limit) {
        if (limit.waitMs <= MAX_RATE_WAIT_MS2 && attempt < RETRIES2) {
          await deps.sleep(Math.max(limit.waitMs, 1e3));
          continue;
        }
        throw new SurfaceError(
          "rate_limited",
          `GitHub rate limit hit on ${method} ${target3.pathname}`,
          `resets ${limit.when}; check with \`api rate\``
        );
      }
      const location = res.headers.get("location");
      const next = location === null ? null : URL.parse(location);
      if (res.status >= 300 && res.status < 400 && next !== null && inApi(next) && (method === "GET" || res.status === 307 || res.status === 308) && redirects < MAX_REDIRECTS) {
        at2 = next;
        redirects++;
        continue;
      }
      if (res.status >= 500 && retryable(method, req) && attempt < RETRIES2) {
        await deps.sleep(backoff(attempt));
        continue;
      }
      return res;
    }
  };
  const fail = async (method, target3, res) => {
    const message = errorMessage(await res.text().catch(() => ""));
    const [kind, hint] = kindFor(res.status, message);
    throw new SurfaceError(
      kind,
      await redact(`${method} ${target3.pathname} ${res.status}: ${message}`),
      hint
    );
  };
  const exchange = async (method, target3, req, consume) => {
    for (let attempt = 0; ; attempt++) {
      const res = await send(method, target3, req);
      if (!res.ok) return fail(method, target3, res);
      try {
        return await consume(res);
      } catch (error) {
        if (error instanceof SurfaceError) throw error;
        if (retryable(method, req) && attempt < RETRIES2) {
          await deps.sleep(backoff(attempt));
          continue;
        }
        throw new SurfaceError(
          "network",
          await redact(
            `reading the answer to ${method} ${target3.pathname} failed: ${messageOf(error)}`
          ),
          retryable(method, req) ? "check connectivity and retry" : "a write may have landed; read the target back before sending it again"
        );
      }
    }
  };
  const decode = async (res) => {
    const text2 = await res.text();
    if (text2 === "") return {};
    try {
      return JSON.parse(text2);
    } catch {
      return text2;
    }
  };
  return { redact, url, send, fail, decode, exchange };
};

// packages/shared-skills/skills/github/scripts/src/transfer.ts
var createTransfer = (deps, wire) => {
  const follow = async (path, accept, what, expiry) => {
    const target3 = wire.url(path, void 0);
    const res = await wire.send(
      "GET",
      target3,
      accept === void 0 ? {} : { accept }
    );
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location)
        throw new SurfaceError(
          "invalid_response",
          `${what} redirect had no location`,
          "retry"
        );
      const blob = await deps.fetch(location, { method: "GET" });
      if (!blob.ok)
        throw new SurfaceError(
          blob.status === 404 || blob.status === 410 ? "not_found" : "http",
          `${what} download ${blob.status}`,
          expiry
        );
      return blob;
    }
    if (!res.ok) return wire.fail("GET", target3, res);
    return res;
  };
  return {
    logs: async (path) => (await follow(
      path,
      void 0,
      "log",
      "logs expire after the retention window"
    )).text(),
    bytes: async (path, accept) => new Uint8Array(
      await (await follow(
        path,
        accept,
        "file",
        "it was deleted or expired (artifacts expire after the retention window)"
      )).arrayBuffer()
    ),
    content: async (from) => {
      const target3 = new URL(from);
      if (target3.protocol !== "https:")
        throw new SurfaceError(
          "usage",
          `not an https URL: ${target3.origin}`,
          "pass the URL GitHub returned (raw_url, bundle_url)"
        );
      const res = await deps.fetch(target3.href, { method: "GET" });
      if (!res.ok)
        throw new SurfaceError(
          res.status === 404 || res.status === 410 ? "not_found" : "http",
          `content download ${res.status}`,
          "read the resource again for a fresh URL; signed URLs expire"
        );
      return new Uint8Array(await res.arrayBuffer());
    },
    upload: async (to, body2, contentType) => {
      const target3 = new URL(to);
      if (target3.origin !== UPLOAD_ORIGIN)
        throw new SurfaceError(
          "usage",
          `not a GitHub upload URL: ${target3.origin}`,
          "pass the upload_url GitHub returned for the release"
        );
      const res = await wire.send("POST", target3, {
        raw: { bytes: body2, contentType }
      });
      if (!res.ok) return wire.fail("POST", target3, res);
      return wire.decode(res);
    }
  };
};

// packages/shared-skills/skills/github/scripts/src/http.ts
var REMOTE_COMMANDS = /* @__PURE__ */ new Set(["clone", "fetch"]);
var nextLink = (link) => link?.split(",").find((part) => /rel="next"/.test(part))?.match(/<([^>]+)>/)?.[1];
var createGitHub = (deps) => {
  const wire = createWire(deps);
  const { url, exchange, decode, redact } = wire;
  const rest = async (method, path, req = {}) => {
    const target3 = url(path, req.query);
    return exchange(method, target3, req, decode);
  };
  const list = async (path, limit, req = {}) => {
    const out = [];
    let target3 = url(path, {
      ...req.query,
      per_page: Math.min(100, Math.max(1, limit))
    });
    while (target3 && out.length < limit) {
      const { body: body2, link } = await exchange("GET", target3, req, async (res) => ({
        body: await decode(res),
        link: res.headers.get("link")
      }));
      const page2 = req.key === void 0 ? body2 : at(body2, req.key);
      if (!Array.isArray(page2))
        throw new SurfaceError(
          "invalid_response",
          `${target3.pathname} did not return a list`,
          "inspect it with `api rest`"
        );
      req.onPage?.(body2);
      out.push(...req.keep === void 0 ? page2 : page2.filter(req.keep));
      const next = nextLink(link);
      target3 = next === void 0 || page2.length === 0 ? void 0 : new URL(next);
    }
    return out.slice(0, limit);
  };
  const text2 = async (path, accept) => {
    const target3 = url(path, void 0);
    return exchange("GET", target3, { accept }, (res) => res.text());
  };
  const headers = async (path) => {
    const target3 = url(path, void 0);
    return exchange("GET", target3, {}, async (res) => res.headers);
  };
  const { graphql, graphqlPartial } = createGraphql(deps, wire);
  const repo = async (given) => {
    const source = given ?? await deps.originRepo();
    const parsed = source === void 0 ? void 0 : parseRepo(source);
    if (parsed) return parsed;
    throw new SurfaceError(
      "usage",
      given === void 0 ? "no repo given and the current directory has no GitHub origin" : `not a GitHub repo: ${given}`,
      "pass repo as owner/name"
    );
  };
  const git = async (args, cwd) => {
    const res = await deps.git(
      args,
      cwd,
      gitChildEnv(
        deps.env(),
        REMOTE_COMMANDS.has(args[0] ?? "") ? gitAuthEnv(await deps.token()) : {}
      )
    );
    if (res.code !== 0)
      throw new SurfaceError(
        "git",
        await redact(
          `git ${args[0] ?? ""} exited ${res.code}: ${res.stderr.trim().slice(-400)}`
        ),
        "run the same git command in that directory to see the cause"
      );
    return res.stdout;
  };
  return {
    rest,
    list,
    text: text2,
    headers,
    graphql,
    graphqlPartial,
    repo,
    git,
    redact,
    ...createTransfer(deps, wire),
    now: deps.now,
    sleep: deps.sleep
  };
};

// packages/shared-skills/skills/github/scripts/src/issues.ts
var VIEW2 = `query($owner:String!,$name:String!,$number:Int!,$comments:Int!){repository(owner:$owner,name:$name){issue(number:$number){
id number title url state stateReason body createdAt updatedAt closedAt author{login} milestone{title}
labels(first:50){nodes{name}} assignees(first:20){nodes{login}}
comments(last:$comments){totalCount nodes{databaseId author{login} body createdAt url}}}}}`;
var labelNames = (x) => arr(x, "labels").map((l) => str(l, "name"));
var issueFromRest = (i) => ({
  number: num(i, "number"),
  title: str(i, "title"),
  state: str(i, "state"),
  stateReason: optStr(i, "state_reason"),
  labels: labelNames(at(i, "labels")),
  author: optStr(i, "user", "login"),
  comments: optNum(i, "comments") ?? 0,
  url: str(i, "html_url"),
  createdAt: optStr(i, "created_at"),
  updatedAt: optStr(i, "updated_at")
});
var namedKind = async (gh, r, number, error) => {
  if (!(error instanceof SurfaceError) || error.kind !== "not_found") return error;
  const kind = await gh.graphql(
    "query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issueOrPullRequest(number:$number){__typename}}}",
    { owner: r.owner, name: r.name, number }
  ).then((d) => at(d, "repository", "issueOrPullRequest", "__typename")).catch(() => void 0);
  return kind === "PullRequest" ? new SurfaceError("not_found", `#${number} in ${r.full} is a pull request, not an issue`, `read it with pr.view({ number: ${number} })`) : error;
};
var login = async (gh, who) => who === "@me" ? str(await gh.rest("GET", "user"), "login") : who;
var issueReadOps = (gh) => ({
  view: op({
    description: "One issue with labels, assignees, milestone, state reason, body and optionally its last N comments (with ids for editing). Replaces `gh issue view --comments`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      comments: s.optional(
        s.integer({
          description: "Latest comments to include (default 0, max 100)."
        })
      ),
      body: s.optional(
        s.boolean({ description: "Include the issue body (default true)." })
      )
    }),
    annotations: reads,
    run: async ({ repo, number, comments, body: body2 }) => {
      const r = await gh.repo(repo);
      const data = await gh.graphql(VIEW2, {
        owner: r.owner,
        name: r.name,
        number,
        comments: Math.min(comments ?? 0, 100)
      }).catch(async (error) => {
        throw await namedKind(gh, r, number, error);
      });
      const i = at(data, "repository", "issue");
      if (i === null || i === void 0)
        throw new SurfaceError(
          "not_found",
          `no issue #${number} in ${r.full}`,
          "a PR number is read with `pr view`"
        );
      return {
        repo: r.full,
        id: str(i, "id"),
        number: num(i, "number"),
        title: str(i, "title"),
        url: str(i, "url"),
        state: str(i, "state"),
        stateReason: optStr(i, "stateReason"),
        author: optStr(i, "author", "login"),
        createdAt: str(i, "createdAt"),
        updatedAt: str(i, "updatedAt"),
        closedAt: optStr(i, "closedAt"),
        milestone: optStr(i, "milestone", "title"),
        labels: names(i, "name", "labels"),
        assignees: names(i, "login", "assignees"),
        ...body2 === false ? {} : { body: optStr(i, "body") ?? "" },
        commentCount: optNum(i, "comments", "totalCount") ?? 0,
        comments: nodes(i, "comments").map((c) => ({
          id: optNum(c, "databaseId"),
          author: optStr(c, "author", "login"),
          at: str(c, "createdAt"),
          url: str(c, "url"),
          body: str(c, "body")
        }))
      };
    }
  }),
  list: op({
    description: "List issues (pull requests excluded), newest updated first; truncated says the limit cut the list. assignee and author take @me. `search` switches to GitHub search syntax for anything the filters cannot say. Replaces `gh issue list`.",
    input: s.object({
      repo: repoField,
      state: s.optional(s.enum(["open", "closed", "all"])),
      labels: s.optional(
        s.array(s.string(), { description: "All of these labels." })
      ),
      assignee: s.optional(s.string()),
      author: s.optional(s.string()),
      since: s.optional(
        s.string({ description: "ISO time; only issues updated after it." })
      ),
      search: s.optional(s.string()),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({
      repo,
      state,
      labels,
      assignee,
      author,
      since,
      search,
      limit
    }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 30;
      if (search !== void 0) {
        const q = [
          `repo:${r.full}`,
          "is:issue",
          state === "all" ? "" : `is:${state ?? "open"}`,
          search
        ].filter(Boolean).join(" ");
        const found = await searchRaw(gh, q, max);
        return {
          repo: r.full,
          items: found.raw.map(issueFromRest),
          total: found.total,
          truncated: found.truncated
        };
      }
      const query = {
        state: state ?? "open",
        labels: labels?.join(","),
        assignee: await login(gh, assignee),
        creator: await login(gh, author),
        since,
        sort: "updated",
        per_page: 100
      };
      const items = [];
      let more = true;
      for (let page2 = 1; more && items.length <= max; page2++) {
        const raw = await gh.rest("GET", `repos/${r.full}/issues`, {
          query: { ...query, page: page2 }
        });
        const rows = Array.isArray(raw) ? raw : [];
        items.push(
          ...rows.filter((i) => at(i, "pull_request") === void 0).map(issueFromRest)
        );
        more = rows.length === 100;
      }
      return {
        repo: r.full,
        items: items.slice(0, max),
        truncated: items.length > max
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/conversation-lock.ts
var restReason = {
  off_topic: "off-topic",
  too_heated: "too heated",
  resolved: "resolved",
  spam: "spam"
};
var lockOps = (gh, noun) => {
  const what = noun === "pr" ? "a pull request" : "an issue";
  return {
    lock: op({
      description: `Lock the conversation of ${what} so only collaborators can comment, with an optional reason. Replaces \`gh ${noun} lock\`.`,
      input: s.object({
        repo: repoField,
        number: numberField,
        reason: s.optional(
          s.enum(["off_topic", "too_heated", "resolved", "spam"])
        )
      }),
      annotations: { ...writes, idempotent: true },
      run: async ({ repo, number, reason }) => {
        const r = await gh.repo(repo);
        await gh.rest(
          "PUT",
          `repos/${r.full}/issues/${number}/lock`,
          reason === void 0 ? {} : { body: { lock_reason: restReason[reason] } }
        );
        return { repo: r.full, number, locked: true, reason: reason ?? null };
      }
    }),
    unlock: op({
      description: `Unlock the conversation of ${what}. Replaces \`gh ${noun} unlock\`.`,
      input: s.object({ repo: repoField, number: numberField }),
      annotations: { ...writes, idempotent: true },
      run: async ({ repo, number }) => {
        const r = await gh.repo(repo);
        await gh.rest("DELETE", `repos/${r.full}/issues/${number}/lock`);
        return { repo: r.full, number, locked: false };
      }
    })
  };
};

// packages/shared-skills/skills/github/scripts/src/issue-develop.ts
var LINKED = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issue(number:$number){
linkedBranches(first:100){pageInfo{hasNextPage} nodes{ref{name target{oid} repository{nameWithOwner}}}}}}}`;
var TARGET = `query($owner:String!,$name:String!,$number:Int!,$bOwner:String!,$bName:String!,$base:String!,$hasBase:Boolean!){
repository(owner:$owner,name:$name){issue(number:$number){id}}
target:repository(owner:$bOwner,name:$bName){id defaultBranchRef{name target{oid}} ref(qualifiedName:$base) @include(if:$hasBase){name target{oid}}}}`;
var CREATE = `mutation($issue:ID!,$oid:GitObjectID!,$name:String,$repo:ID!){createLinkedBranch(input:{issueId:$issue,oid:$oid,name:$name,repositoryId:$repo}){
linkedBranch{ref{name target{oid} repository{nameWithOwner}}}}}`;
var branchOf = (ref) => {
  const repo = str(ref, "repository", "nameWithOwner");
  const name = str(ref, "name");
  return {
    name,
    repo,
    headSha: str(ref, "target", "oid"),
    url: `https://github.com/${repo}/tree/${name}`
  };
};
var issueMissing = (r, number) => new SurfaceError(
  "not_found",
  `no issue #${number} in ${r.full}`,
  "check the number"
);
var developOp = (gh) => op({
  description: "With list, the branches linked to an issue; otherwise create a branch on GitHub linked to the issue, from `base` (default: the branch repo's default branch) in `branchRepo` (default: the issue's repo). Nothing is checked out locally; use git or `pr checkout` for that. Replaces `gh issue develop`.",
  input: s.object({
    repo: repoField,
    number: numberField,
    list: s.optional(s.boolean()),
    name: s.optional(
      s.string({ description: "Branch name (GitHub picks one if omitted)." })
    ),
    base: s.optional(s.string({ description: "Branch to start from." })),
    branchRepo: s.optional(
      s.string({ description: "owner/name to create the branch in." })
    )
  }),
  annotations: writes,
  run: async ({ repo, number, list, name, base: base2, branchRepo }) => {
    if (list === true && (name !== void 0 || base2 !== void 0 || branchRepo !== void 0))
      throw new SurfaceError(
        "usage",
        "list cannot be combined with name, base or branchRepo",
        "drop list to create a branch"
      );
    const r = await gh.repo(repo);
    if (list === true) {
      const data2 = await gh.graphql(LINKED, {
        owner: r.owner,
        name: r.name,
        number
      });
      const issue = at(data2, "repository", "issue");
      if (issue === null || issue === void 0)
        throw issueMissing(r, number);
      return {
        repo: r.full,
        number,
        truncated: bool(issue, "linkedBranches", "pageInfo", "hasNextPage"),
        items: nodes(issue, "linkedBranches").map(
          (n) => branchOf(at(n, "ref"))
        )
      };
    }
    const b = branchRepo === void 0 ? r : await gh.repo(branchRepo);
    const data = await gh.graphql(TARGET, {
      owner: r.owner,
      name: r.name,
      number,
      bOwner: b.owner,
      bName: b.name,
      base: `refs/heads/${base2 ?? ""}`,
      hasBase: base2 !== void 0
    });
    const issueId2 = at(data, "repository", "issue", "id");
    if (typeof issueId2 !== "string") throw issueMissing(r, number);
    const from = at(
      data,
      "target",
      base2 === void 0 ? "defaultBranchRef" : "ref"
    );
    if (from === null || from === void 0)
      throw new SurfaceError(
        "not_found",
        `no branch ${base2 ?? "(default)"} in ${b.full}`,
        "check base and branchRepo"
      );
    const created2 = await gh.graphql(CREATE, {
      issue: issueId2,
      oid: str(from, "target", "oid"),
      repo: str(data, "target", "id"),
      ...name === void 0 ? {} : { name }
    });
    return {
      repo: r.full,
      number,
      base: str(from, "name"),
      branch: branchOf(
        at(created2, "createLinkedBranch", "linkedBranch", "ref")
      )
    };
  }
});

// packages/shared-skills/skills/github/scripts/src/status-search.ts
var statusSearch = async (gh, q) => {
  const groups = Object.entries(q.groups);
  const vars = groups.map((_, i) => `,$q${i}:String!`).join("");
  const searches = groups.map(
    ([reason], i) => `${reason}:search(query:$q${i},type:ISSUE,first:$limit){pageInfo{hasNextPage} nodes{${q.select}}}`
  ).join(" ");
  const data = await gh.graphql(
    `query($limit:Int!${vars}${q.declare ?? ""}){viewer{login} ${searches} ${q.extra ?? ""}} ${q.fragments ?? ""}`,
    {
      ...q.variables,
      limit: Math.min(Math.max(q.limit, 1), 100),
      ...Object.fromEntries(groups.map(([, query], i) => [`q${i}`, query]))
    }
  );
  const hits = groups.flatMap(
    ([reason]) => nodes(data, reason).map((node) => ({ reason, node }))
  );
  const truncated = groups.some(([reason]) => bool(data, reason, "pageInfo", "hasNextPage"));
  return { data, user: str(data, "viewer", "login"), hits, truncated };
};
var byNumber = (hits, parse) => {
  const seen = /* @__PURE__ */ new Map();
  for (const { reason, node } of hits) {
    if (typeof at(node, "number") !== "number") continue;
    const item2 = parse(node);
    const prior = seen.get(item2.number);
    if (prior === void 0) seen.set(item2.number, { item: item2, reasons: [reason] });
    else prior.reasons.push(reason);
  }
  return [...seen.values()].map(({ item: item2, reasons }) => ({ ...item2, reasons }));
};

// packages/shared-skills/skills/github/scripts/src/issues-extra.ts
var issueNodeId = async (gh, full, number) => str(await gh.rest("GET", `repos/${full}/issues/${number}`), "node_id");
var statusIssue = (i) => ({
  number: num(i, "number"),
  title: str(i, "title"),
  url: str(i, "url"),
  state: str(i, "state"),
  author: optStr(i, "author", "login"),
  updatedAt: str(i, "updatedAt"),
  labels: names(i, "name", "labels")
});
var pinOp = (gh, pin) => {
  const mutation = pin ? "pinIssue" : "unpinIssue";
  return op({
    description: pin ? "Pin an issue to the top of the repo's issue list (at most three are pinned). Replaces `gh issue pin`." : "Unpin an issue. Replaces `gh issue unpin`.",
    input: s.object({ repo: repoField, number: numberField }),
    annotations: { ...writes, idempotent: true },
    run: async ({ repo, number }) => {
      const r = await gh.repo(repo);
      const id = await issueNodeId(gh, r.full, number);
      const data = await gh.graphql(
        `mutation($id:ID!){${mutation}(input:{issueId:$id}){issue{isPinned}}}`,
        { id }
      );
      return {
        repo: r.full,
        number,
        pinned: bool(data, mutation, "issue", "isPinned")
      };
    }
  });
};
var issueExtraOps = (gh) => ({
  comments: issueCommentsOp(gh),
  delete: op({
    description: "Delete an issue permanently; needs admin rights and cannot be undone. Replaces `gh issue delete`.",
    input: s.object({ repo: repoField, number: numberField }),
    annotations: irreversible,
    run: async ({ repo, number }) => {
      const r = await gh.repo(repo);
      const id = await issueNodeId(gh, r.full, number);
      await gh.graphql(
        "mutation($id:ID!){deleteIssue(input:{issueId:$id}){clientMutationId}}",
        { id }
      );
      return { repo: r.full, number, deleted: true };
    }
  }),
  ...lockOps(gh, "issue"),
  pin: pinOp(gh, true),
  unpin: pinOp(gh, false),
  transfer: op({
    description: "Move an issue to another repository; it gets a new number there and the old url redirects. Returns the new repo, number and url. Replaces `gh issue transfer`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      destination: s.string({ description: "owner/name to move it to." }),
      createLabelsIfMissing: s.optional(
        s.boolean({
          description: "Create the issue's labels in the destination."
        })
      )
    }),
    annotations: writes,
    run: async ({ repo, number, destination, createLabelsIfMissing }) => {
      const r = await gh.repo(repo);
      const dest = await gh.repo(destination);
      const [issueId2, repositoryId] = await Promise.all([
        issueNodeId(gh, r.full, number),
        gh.rest("GET", `repos/${dest.full}`).then((d) => str(d, "node_id"))
      ]);
      const data = await gh.graphql(
        `mutation($issue:ID!,$repo:ID!,$labels:Boolean){transferIssue(input:{issueId:$issue,repositoryId:$repo,createLabelsIfMissing:$labels}){issue{number url repository{nameWithOwner}}}}`,
        {
          issue: issueId2,
          repo: repositoryId,
          ...createLabelsIfMissing === void 0 ? {} : { labels: createLabelsIfMissing }
        }
      );
      const moved = at(data, "transferIssue", "issue");
      return {
        from: r.full,
        repo: str(moved, "repository", "nameWithOwner"),
        number: num(moved, "number"),
        url: str(moved, "url")
      };
    }
  }),
  develop: developOp(gh),
  status: op({
    description: "Open issues in the repo assigned to, mentioning or opened by the authenticated user, each with the reasons it matched. Replaces `gh issue status`.",
    input: s.object({ repo: repoField, limit: limitField(30) }),
    annotations: reads,
    run: async ({ repo, limit }) => {
      const r = await gh.repo(repo);
      const scope = `repo:${r.full} is:issue is:open`;
      const { user, hits, truncated } = await statusSearch(gh, {
        groups: {
          assigned: `${scope} assignee:@me`,
          mentioned: `${scope} mentions:@me`,
          opened: `${scope} author:@me`
        },
        select: "... on Issue{number title url state updatedAt author{login} labels(first:20){nodes{name}}}",
        limit: limit ?? 30
      });
      return { repo: r.full, user, items: byNumber(hits, statusIssue), truncated };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/issues-write.ts
var editLabels = async (gh, full, number, add, remove) => {
  let current;
  if (add.length > 0)
    current = labelNames(
      await gh.rest("POST", `repos/${full}/issues/${number}/labels`, {
        body: { labels: add }
      })
    );
  for (const name of remove) {
    try {
      current = labelNames(
        await gh.rest(
          "DELETE",
          `repos/${full}/issues/${number}/labels/${enc(name)}`
        )
      );
    } catch (error) {
      if (!(error instanceof SurfaceError && error.kind === "not_found"))
        throw error;
    }
  }
  return current;
};
var commentOp = (gh, description) => op({
  description,
  input: s.object({
    repo: repoField,
    number: numberField,
    body: s.string(),
    editId: s.optional(
      s.integer({
        description: "Existing comment id to replace instead of adding."
      })
    )
  }),
  annotations: writes,
  run: async ({ repo, number, body: body2, editId }) => {
    const r = await gh.repo(repo);
    const c = editId === void 0 ? await gh.rest("POST", `repos/${r.full}/issues/${number}/comments`, {
      body: { body: body2 }
    }) : await gh.rest(
      "PATCH",
      `repos/${r.full}/issues/comments/${editId}`,
      { body: { body: body2 } }
    );
    return { id: num(c, "id"), url: str(c, "html_url") };
  }
});
var issueWriteOps = (gh) => ({
  create: op({
    description: "Open an issue. Replaces `gh issue create`.",
    input: s.object({
      repo: repoField,
      title: s.string(),
      body: s.optional(s.string()),
      labels: s.optional(s.array(s.string())),
      assignees: s.optional(s.array(s.string()))
    }),
    annotations: writes,
    run: async ({ repo, title, body: body2, labels, assignees }) => {
      const r = await gh.repo(repo);
      const i = await gh.rest("POST", `repos/${r.full}/issues`, {
        body: {
          title,
          body: body2 ?? "",
          labels: labels ?? [],
          assignees: assignees ?? []
        }
      });
      return {
        repo: r.full,
        number: num(i, "number"),
        url: str(i, "html_url")
      };
    }
  }),
  edit: op({
    description: "Change an issue's title, body or state; add or remove labels and assignees. Replaces `gh issue edit` / `gh issue reopen`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      title: s.optional(s.string()),
      body: s.optional(s.string()),
      state: s.optional(s.enum(["open", "closed"])),
      addLabels: s.optional(s.array(s.string())),
      removeLabels: s.optional(s.array(s.string())),
      addAssignees: s.optional(s.array(s.string())),
      removeAssignees: s.optional(s.array(s.string()))
    }),
    annotations: writes,
    run: async ({
      repo,
      number,
      title,
      body: body2,
      state,
      addLabels,
      removeLabels,
      addAssignees,
      removeAssignees
    }) => {
      const r = await gh.repo(repo);
      const patch = Object.fromEntries(
        Object.entries({ title, body: body2, state }).filter(
          ([, v]) => v !== void 0
        )
      );
      if (Object.keys(patch).length > 0)
        await gh.rest("PATCH", `repos/${r.full}/issues/${number}`, {
          body: patch
        });
      await editLabels(gh, r.full, number, addLabels ?? [], removeLabels ?? []);
      if (addAssignees?.length)
        await gh.rest("POST", `repos/${r.full}/issues/${number}/assignees`, {
          body: { assignees: addAssignees }
        });
      if (removeAssignees?.length)
        await gh.rest("DELETE", `repos/${r.full}/issues/${number}/assignees`, {
          body: { assignees: removeAssignees }
        });
      return {
        repo: r.full,
        ...issueFromRest(
          await gh.rest("GET", `repos/${r.full}/issues/${number}`)
        )
      };
    }
  }),
  comment: commentOp(
    gh,
    "Comment on an issue (or PR conversation), or edit an existing comment by id. Replaces `gh issue comment [--edit-last]`."
  ),
  close: op({
    description: "Close an issue as completed or not_planned, optionally commenting first (e.g. naming the merged PR and SHA). Replaces `gh issue close --comment`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      reason: s.optional(s.enum(["completed", "not_planned"])),
      comment: s.optional(s.string())
    }),
    annotations: writes,
    run: async ({ repo, number, reason, comment: comment3 }) => {
      const r = await gh.repo(repo);
      if (comment3 !== void 0)
        await gh.rest("POST", `repos/${r.full}/issues/${number}/comments`, {
          body: { body: comment3 }
        });
      const i = await gh.rest("PATCH", `repos/${r.full}/issues/${number}`, {
        body: { state: "closed", state_reason: reason ?? "completed" }
      });
      return { repo: r.full, ...issueFromRest(i) };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/keys.ts
var SSH_PATH = {
  authentication: "user/keys",
  signing: "user/ssh_signing_keys"
};
var SSH_SCOPE = {
  authentication: "public_key",
  signing: "ssh_signing_key"
};
var scoped3 = async (scope, run) => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof SurfaceError && (error.kind === "not_found" || error.kind === "forbidden"))
      throw new SurfaceError(
        "forbidden",
        error.message,
        `the token needs the \`${scope}\` scope (\`gh auth refresh -s ${scope}\`); for a delete, also check the id`
      );
    throw error;
  }
};
var sshType = s.enum(["authentication", "signing"], {
  description: "Key kind (default authentication)."
});
var keyId = s.integer({ description: "Key id from `list`." });
var keyText = async (text2, file, what) => {
  if (text2 === void 0 === (file === void 0))
    throw new SurfaceError(
      "usage",
      `pass exactly one of key and file`,
      `give the ${what} as key, or a path to it as file`
    );
  if (text2 !== void 0) return text2.trim();
  const source = Bun.file(file ?? "");
  if (!await source.exists())
    throw new SurfaceError("usage", `no such file: ${file}`, "check the path");
  return (await source.text()).trim();
};
var sshKey = (x, type) => ({
  id: num(x, "id"),
  type,
  title: optStr(x, "title"),
  key: str(x, "key"),
  createdAt: optStr(x, "created_at")
});
var gpgKey = (x) => ({
  id: num(x, "id"),
  keyId: str(x, "key_id"),
  name: optStr(x, "name"),
  emails: arr(at(x, "emails") ?? [], "emails").map((e) => ({
    email: str(e, "email"),
    verified: bool(e, "verified")
  })),
  canSign: bool(x, "can_sign"),
  createdAt: optStr(x, "created_at"),
  expiresAt: optStr(x, "expires_at")
});
var keyInput = (what) => ({
  key: s.optional(s.string({ description: `The ${what} text.` })),
  file: s.optional(s.string({ description: `Path of the ${what} file.` })),
  title: s.optional(s.string())
});
var sshKeyOps = (gh) => ({
  list: op({
    description: "Your SSH keys of both kinds, each with a `type` of authentication or signing. Replaces `gh ssh-key list`.",
    input: s.object({}),
    annotations: reads,
    run: async () => {
      const kinds = ["authentication", "signing"];
      const max = 1e3;
      const lists = await Promise.all(
        kinds.map(async (type) => {
          const raw = await scoped3(
            `read:${SSH_SCOPE[type]}`,
            () => gh.list(SSH_PATH[type], max + 1)
          );
          return { items: raw.slice(0, max).map((x) => sshKey(x, type)), truncated: raw.length > max };
        })
      );
      return { items: lists.flatMap((list) => list.items), truncated: lists.some((list) => list.truncated) };
    }
  }),
  add: op({
    description: "Add a public SSH key to your account for authentication or commit signing. Replaces `gh ssh-key add`.",
    input: s.object({ ...keyInput("public key"), type: s.optional(sshType) }),
    annotations: writes,
    run: async ({ key, file, title, type }) => {
      const kind = type ?? "authentication";
      const text2 = await keyText(key, file, "public key");
      const k = await scoped3(
        `admin:${SSH_SCOPE[kind]}`,
        () => gh.rest("POST", SSH_PATH[kind], {
          body: { key: text2, ...title === void 0 ? {} : { title } }
        })
      );
      return sshKey(k, kind);
    }
  }),
  delete: op({
    description: "Delete an SSH key by id; pass type signing for a signing key, since the two kinds have separate ids. Replaces `gh ssh-key delete`.",
    input: s.object({ id: keyId, type: s.optional(sshType) }),
    annotations: irreversible,
    run: async ({ id, type }) => {
      const kind = type ?? "authentication";
      await scoped3(
        `admin:${SSH_SCOPE[kind]}`,
        () => gh.rest("DELETE", `${SSH_PATH[kind]}/${id}`)
      );
      return { id, type: kind, deleted: true };
    }
  })
});
var gpgKeyOps = (gh) => ({
  list: op({
    description: "Your GPG keys with their key ids, emails and expiry. Replaces `gh gpg-key list`.",
    input: s.object({}),
    annotations: reads,
    run: async () => {
      const max = 1e3;
      const raw = await scoped3("read:gpg_key", () => gh.list("user/gpg_keys", max + 1));
      return { items: raw.slice(0, max).map(gpgKey), truncated: raw.length > max };
    }
  }),
  add: op({
    description: "Add an ASCII-armored public GPG key to your account. Replaces `gh gpg-key add`.",
    input: s.object(keyInput("armored public key")),
    annotations: writes,
    run: async ({ key, file, title }) => {
      const text2 = await keyText(key, file, "armored public key");
      const k = await scoped3(
        "admin:gpg_key",
        () => gh.rest("POST", "user/gpg_keys", {
          body: {
            armored_public_key: text2,
            ...title === void 0 ? {} : { name: title }
          }
        })
      );
      return gpgKey(k);
    }
  }),
  delete: op({
    description: "Delete a GPG key by its numeric id. Replaces `gh gpg-key delete`.",
    input: s.object({ id: keyId }),
    annotations: irreversible,
    run: async ({ id }) => {
      await scoped3(
        "admin:gpg_key",
        () => gh.rest("DELETE", `user/gpg_keys/${id}`)
      );
      return { id, deleted: true };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/labels.ts
var LIST3 = `query($owner:String!,$name:String!,$first:Int!,$after:String,$query:String,$field:LabelOrderField!,$direction:OrderDirection!){
repository(owner:$owner,name:$name){labels(first:$first,after:$after,query:$query,orderBy:{field:$field,direction:$direction}){
nodes{name color description isDefault createdAt url} pageInfo{hasNextPage endCursor}}}}`;
var ALL_LABELS = 1e4;
var restLabel = (x) => ({
  id: num(x, "id"),
  name: str(x, "name"),
  color: str(x, "color"),
  description: optStr(x, "description"),
  isDefault: bool(x, "default")
});
var defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== void 0));
var bare = (color) => color?.replace(/^#/, "");
var colorField = s.optional(
  s.string({ description: "Six-digit hex color, with or without '#'." })
);
var labelOps = (gh) => ({
  list: op({
    description: "Labels of a repository with color, description and whether GitHub created them by default; `search` matches names and descriptions and GitHub then ranks by relevance, ignoring sort and order. Replaces `gh label list`.",
    input: s.object({
      repo: repoField,
      search: s.optional(s.string()),
      sort: s.optional(s.enum(["created", "name"])),
      order: s.optional(s.enum(["asc", "desc"])),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ repo, search, sort, order, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 30;
      const items = [];
      let after = null;
      let hasNextPage = false;
      do {
        const data = await gh.graphql(LIST3, {
          owner: r.owner,
          name: r.name,
          first: Math.min(100, max - items.length),
          after,
          query: search ?? null,
          field: sort === "name" ? "NAME" : "CREATED_AT",
          direction: order === "desc" ? "DESC" : "ASC"
        });
        const page2 = at(data, "repository", "labels");
        items.push(
          ...nodes(page2).map((l) => ({
            name: str(l, "name"),
            color: str(l, "color"),
            description: optStr(l, "description"),
            isDefault: bool(l, "isDefault"),
            createdAt: optStr(l, "createdAt"),
            url: str(l, "url")
          }))
        );
        hasNextPage = bool(page2, "pageInfo", "hasNextPage");
        after = hasNextPage ? optStr(page2, "pageInfo", "endCursor") : null;
      } while (after !== null && items.length < max);
      return { repo: r.full, items: items.slice(0, max), truncated: hasNextPage || items.length > max };
    }
  }),
  view: op({
    description: "One label by name (case-insensitive) with color, description and id. Replaces `gh api .../labels/{name}`.",
    input: s.object({ repo: repoField, name: s.string() }),
    annotations: reads,
    run: async ({ repo, name }) => {
      const r = await gh.repo(repo);
      return { repo: r.full, ...restLabel(await gh.rest("GET", `repos/${r.full}/labels/${enc(name)}`)) };
    }
  }),
  create: op({
    description: "Create a label; GitHub picks a color when none is given. With `force`, an existing label of that name gets the given color and description instead of failing. Replaces `gh label create`.",
    input: s.object({
      repo: repoField,
      name: s.string(),
      color: colorField,
      description: s.optional(s.string()),
      force: s.optional(
        s.boolean({ description: "Update the label if it already exists." })
      )
    }),
    annotations: writes,
    run: async ({ repo, name, color, description, force }) => {
      const r = await gh.repo(repo);
      const fields2 = defined({ color: bare(color), description });
      try {
        const x2 = await gh.rest("POST", `repos/${r.full}/labels`, {
          body: { name, ...fields2 }
        });
        return { repo: r.full, action: "created", ...restLabel(x2) };
      } catch (error) {
        const exists = error instanceof SurfaceError && error.kind === "invalid" && error.message.includes("already_exists");
        if (force !== true || !exists) throw error;
      }
      const x = await gh.rest("PATCH", `repos/${r.full}/labels/${enc(name)}`, {
        body: fields2
      });
      return { repo: r.full, action: "updated", ...restLabel(x) };
    }
  }),
  edit: op({
    description: "Rename a label or change its color or description. Replaces `gh label edit`.",
    input: s.object({
      repo: repoField,
      name: s.string({ description: "Current label name." }),
      newName: s.optional(s.string()),
      color: colorField,
      description: s.optional(s.string())
    }),
    annotations: writes,
    run: async ({ repo, name, newName, color, description }) => {
      const body2 = defined({
        new_name: newName,
        color: bare(color),
        description
      });
      if (Object.keys(body2).length === 0)
        throw new SurfaceError(
          "usage",
          "nothing to change",
          "pass newName, color or description"
        );
      const r = await gh.repo(repo);
      const x = await gh.rest("PATCH", `repos/${r.full}/labels/${enc(name)}`, {
        body: body2
      });
      return { repo: r.full, ...restLabel(x) };
    }
  }),
  delete: op({
    description: "Delete a label; it is removed from every issue and pull request that carried it. Replaces `gh label delete`.",
    input: s.object({ repo: repoField, name: s.string() }),
    annotations: irreversible,
    run: async ({ repo, name }) => {
      const r = await gh.repo(repo);
      await gh.rest("DELETE", `repos/${r.full}/labels/${enc(name)}`);
      return { repo: r.full, name, deleted: true };
    }
  }),
  clone: op({
    description: "Copy every label of `source` into `repo`. Labels whose name already exists (case-insensitive) are skipped, or overwritten with the source color and description when `force` is set. Returns the created, updated and skipped names. Replaces `gh label clone`.",
    input: s.object({
      repo: repoField,
      source: s.string({ description: "owner/name to copy labels from." }),
      force: s.optional(s.boolean())
    }),
    annotations: writes,
    run: async ({ repo, source, force }) => {
      const [r, src] = await Promise.all([gh.repo(repo), gh.repo(source)]);
      const [from, to] = await Promise.all([
        gh.list(`repos/${src.full}/labels`, ALL_LABELS),
        gh.list(`repos/${r.full}/labels`, ALL_LABELS)
      ]);
      const existing = new Map(
        to.map((l) => [str(l, "name").toLowerCase(), str(l, "name")])
      );
      const created2 = [];
      const updated = [];
      const skipped = [];
      for (const l of from) {
        const name = str(l, "name");
        const fields2 = {
          color: str(l, "color"),
          description: optStr(l, "description") ?? ""
        };
        const current = existing.get(name.toLowerCase());
        if (current === void 0) {
          await gh.rest("POST", `repos/${r.full}/labels`, {
            body: { name, ...fields2 }
          });
          created2.push(name);
        } else if (force === true) {
          await gh.rest("PATCH", `repos/${r.full}/labels/${enc(current)}`, {
            body: { new_name: name, ...fields2 }
          });
          updated.push(name);
        } else {
          skipped.push(name);
        }
      }
      return { repo: r.full, source: src.full, created: created2, updated, skipped };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/project-ref.ts
var ownerField = s.string({
  description: 'Project owner: a user or organization login, or "@me" for the authenticated user.'
});
var projectNumberField = s.integer({
  description: "Project number (the one in the project URL)."
});
var itemIdField = s.string({
  description: "Project item node id (PVTI_...), as returned by itemList."
});
var scopeHint = "the token needs the `project` scope (`read:project` for reads): run `gh auth refresh -s project` or mint a token with it";
var projectGraphql = async (gh, query, variables) => {
  try {
    return await gh.graphql(query, variables);
  } catch (error) {
    if (error instanceof SurfaceError && error.kind === "graphql" && /required scopes/.test(error.message))
      throw new SurfaceError("forbidden", error.message, scopeHint);
    throw error;
  }
};
var ownerRoot = (owner) => owner === "@me" ? { root: "viewer", decl: "", vars: {} } : {
  root: "repositoryOwner(login: $login)",
  decl: "$login: String!",
  vars: { login: owner }
};
var declare = (...decls) => {
  const list = decls.filter(Boolean).join(", ");
  return list === "" ? "" : `(${list})`;
};
var missing = (what) => new SurfaceError(
  "not_found",
  `${what} not found`,
  'check owner (a login or "@me") and the project number'
);
var resolveOwner = async (gh, owner) => {
  const o = ownerRoot(owner);
  const data = await projectGraphql(
    gh,
    `query${declare(o.decl)} { owner: ${o.root} { id login } }`,
    o.vars
  );
  if (at(data, "owner") == null) throw missing(`owner ${owner}`);
  return { id: str(data, "owner", "id"), login: str(data, "owner", "login") };
};
var projectQuery = async (gh, owner, number, selection = "", extra = {}) => {
  const o = ownerRoot(owner);
  const data = await projectGraphql(
    gh,
    `query${declare("$number: Int!", o.decl, extra.decl ?? "")} { owner: ${o.root} { login ... on ProjectV2Owner { projectV2(number: $number) { id title ${selection} } } } }`,
    { number, ...o.vars, ...extra.vars }
  );
  const project = at(data, "owner", "projectV2");
  if (project == null) throw missing(`project ${owner}/${number}`);
  return { login: str(data, "owner", "login"), project };
};
var resolveProject = async (gh, owner, number) => {
  const { project } = await projectQuery(gh, owner, number);
  return { id: str(project, "id"), title: str(project, "title") };
};
var collect = async (limit, page2, keep) => {
  const want = keep === void 0 ? limit : limit + 1;
  const out = [];
  let after = null;
  let hasNextPage = false;
  while (out.length < want) {
    const conn = await page2(Math.min(100, want - out.length), after);
    const rows = nodes(conn);
    out.push(...keep === void 0 ? rows : rows.filter(keep));
    after = optStr(conn, "pageInfo", "endCursor");
    hasNextPage = bool(conn, "pageInfo", "hasNextPage");
    if (!hasNextPage || after === null) break;
  }
  return { raw: out.slice(0, limit), truncated: out.length > limit || keep === void 0 && hasNextPage };
};
var mutate = async (gh, name, input, selection) => {
  const inputType = `${name.charAt(0).toUpperCase()}${name.slice(1)}Input`;
  const data = await projectGraphql(
    gh,
    `mutation($input: ${inputType}!) { result: ${name}(input: $input) { ${selection} } }`,
    { input }
  );
  return at(data, "result");
};
var pageInfo = "pageInfo { hasNextPage endCursor }";
var PROJECT_FIELDS = "id number title shortDescription public closed template url createdAt updatedAt";
var projectSummary = (x) => ({
  id: str(x, "id"),
  number: num(x, "number"),
  title: str(x, "title"),
  description: optStr(x, "shortDescription"),
  public: bool(x, "public"),
  closed: bool(x, "closed"),
  template: bool(x, "template"),
  url: str(x, "url"),
  createdAt: optStr(x, "createdAt"),
  updatedAt: optStr(x, "updatedAt")
});

// packages/shared-skills/skills/github/scripts/src/project-fields.ts
var FIELD = `... on ProjectV2FieldCommon { id name dataType }
  ... on ProjectV2SingleSelectField { options { id name } }
  ... on ProjectV2IterationField { configuration { iterations { id title startDate duration } } }`;
var field2 = (x) => {
  const options = at(x, "options");
  const iterations = at(x, "configuration", "iterations");
  return {
    id: str(x, "id"),
    name: str(x, "name"),
    dataType: str(x, "dataType"),
    ...options === void 0 ? {} : {
      options: arr(options, "options").map((o) => ({
        id: str(o, "id"),
        name: str(o, "name")
      }))
    },
    ...iterations === void 0 ? {} : {
      iterations: arr(iterations, "iterations").map((i) => ({
        id: str(i, "id"),
        title: str(i, "title"),
        startDate: str(i, "startDate"),
        duration: num(i, "duration")
      }))
    }
  };
};
var projectFieldOps = (gh) => ({
  fieldList: op({
    description: "Fields of a project with ids, data types, single-select options and iterations (the ids itemEdit needs). Replaces `gh project field-list`.",
    input: s.object({
      owner: ownerField,
      number: projectNumberField,
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ owner, number, limit }) => {
      let login3 = owner;
      const { raw, truncated } = await collect(limit ?? 30, async (first, after) => {
        const r = await projectQuery(
          gh,
          owner,
          number,
          `fields(first: $first, after: $after) { nodes { ${FIELD} } ${pageInfo} }`,
          { decl: "$first: Int!, $after: String", vars: { first, after } }
        );
        login3 = r.login;
        return at(r.project, "fields");
      });
      return { owner: login3, number, items: raw.map(field2), truncated };
    }
  }),
  fieldCreate: op({
    description: "Add a custom field to a project; SINGLE_SELECT needs `singleSelectOptions`. Replaces `gh project field-create`.",
    input: s.object({
      owner: ownerField,
      number: projectNumberField,
      name: s.string(),
      dataType: s.enum(["TEXT", "SINGLE_SELECT", "DATE", "NUMBER"]),
      singleSelectOptions: s.optional(s.array(s.string()))
    }),
    annotations: writes,
    run: async ({ owner, number, name, dataType, singleSelectOptions }) => {
      const select = dataType === "SINGLE_SELECT";
      if (select !== (singleSelectOptions !== void 0 && singleSelectOptions.length > 0))
        throw new SurfaceError(
          "usage",
          select ? "a SINGLE_SELECT field needs singleSelectOptions" : "singleSelectOptions only applies to SINGLE_SELECT",
          "pass options exactly when dataType is SINGLE_SELECT"
        );
      const { id } = await resolveProject(gh, owner, number);
      const result = await mutate(
        gh,
        "createProjectV2Field",
        {
          projectId: id,
          dataType,
          name,
          ...select ? {
            singleSelectOptions: (singleSelectOptions ?? []).map((o) => ({
              name: o,
              color: "GRAY",
              description: ""
            }))
          } : {}
        },
        `projectV2Field { ${FIELD} }`
      );
      return field2(at(result, "projectV2Field"));
    }
  }),
  fieldDelete: op({
    description: "Delete a custom field and every value set on it; this cannot be undone. Replaces `gh project field-delete`.",
    input: s.object({
      id: s.string({
        description: "Field node id (PVTF_...), from fieldList."
      })
    }),
    annotations: irreversible,
    run: async ({ id }) => {
      const result = await mutate(
        gh,
        "deleteProjectV2Field",
        { fieldId: id },
        "projectV2Field { ... on ProjectV2FieldCommon { id name } }"
      );
      return {
        id: str(result, "projectV2Field", "id"),
        name: str(result, "projectV2Field", "name"),
        deleted: true
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/project-item-edit.ts
var usage = (message, hint) => new SurfaceError("usage", message, hint);
var resolveField = async (gh, owner, number, name) => {
  const { project } = await projectQuery(
    gh,
    owner,
    number,
    name === void 0 ? "" : "field(name: $field) { ... on ProjectV2FieldCommon { id } }",
    name === void 0 ? {} : { decl: "$field: String!", vars: { field: name } }
  );
  return {
    projectId: str(project, "id"),
    fieldId: optStr(project, "field", "id")
  };
};
var draftIssueId = async (gh, itemId) => {
  const data = await projectGraphql(
    gh,
    "query($id: ID!) { node(id: $id) { ... on ProjectV2Item { content { ... on DraftIssue { id } } } } }",
    { id: itemId }
  );
  const id = optStr(data, "node", "content", "id");
  if (id === null)
    throw usage(
      `item ${itemId} is not a draft issue`,
      "title and body only apply to draft issue items; edit an issue or PR with issue.edit / pr.edit"
    );
  return id;
};
var itemEditOp = (gh) => op({
  description: "Set one field value on a project item (by field name or id), clear it, or change a draft issue's title/body. Replaces `gh project item-edit`.",
  input: s.object({
    owner: ownerField,
    number: projectNumberField,
    id: itemIdField,
    field: s.optional(s.string({ description: "Field name to update." })),
    fieldId: s.optional(s.string({ description: "Field id (PVTF_...)." })),
    text: s.optional(s.string()),
    numberValue: s.optional(
      s.number({ description: "Value for a NUMBER field." })
    ),
    date: s.optional(s.string({ description: "YYYY-MM-DD." })),
    singleSelectOptionId: s.optional(s.string()),
    iterationId: s.optional(s.string()),
    clear: s.optional(s.boolean({ description: "Remove the field value." })),
    title: s.optional(s.string({ description: "Draft issue title." })),
    body: s.optional(s.string({ description: "Draft issue body." }))
  }),
  annotations: writes,
  run: async (input) => {
    const { owner, number, id, field: field3, fieldId, clear, title, body: body2 } = input;
    const value = Object.fromEntries(
      Object.entries({
        text: input.text,
        number: input.numberValue,
        date: input.date,
        singleSelectOptionId: input.singleSelectOptionId,
        iterationId: input.iterationId
      }).filter(([, v]) => v !== void 0)
    );
    const changes = Object.keys(value).length + (clear === true ? 1 : 0);
    const named = field3 !== void 0 || fieldId !== void 0;
    const draft = title !== void 0 || body2 !== void 0;
    if (field3 !== void 0 && fieldId !== void 0)
      throw usage("pass field or fieldId, not both", "name the field once");
    if (changes > 1)
      throw usage("one field value per call", "pass a single value or clear");
    if (named !== (changes === 1))
      throw usage(
        named ? "a field needs a value or clear" : "a value needs field or fieldId",
        "pass field (or fieldId) together with one value or clear"
      );
    if (!named && !draft)
      throw usage(
        "nothing to change",
        "pass a field value, clear, title or body"
      );
    const result = { id };
    if (named) {
      const ref = await resolveField(gh, owner, number, field3);
      const target3 = fieldId ?? ref.fieldId;
      if (target3 === null) throw missing(`field "${field3 ?? ""}"`);
      const keys = { projectId: ref.projectId, itemId: id, fieldId: target3 };
      await (clear === true ? mutate(
        gh,
        "clearProjectV2ItemFieldValue",
        keys,
        "projectV2Item { id }"
      ) : mutate(
        gh,
        "updateProjectV2ItemFieldValue",
        { ...keys, value },
        "projectV2Item { id }"
      ));
      Object.assign(result, {
        fieldId: target3,
        value: clear === true ? null : value
      });
    }
    if (draft) {
      const draftId = await draftIssueId(gh, id);
      const d = await mutate(
        gh,
        "updateProjectV2DraftIssue",
        {
          draftIssueId: draftId,
          ...title === void 0 ? {} : { title },
          ...body2 === void 0 ? {} : { body: body2 }
        },
        "draftIssue { id title body }"
      );
      Object.assign(result, {
        title: str(d, "draftIssue", "title"),
        body: optStr(at(d, "draftIssue"), "body")
      });
    }
    return result;
  }
});

// packages/shared-skills/skills/github/scripts/src/project-items.ts
var NAME2 = "field { ... on ProjectV2FieldCommon { name } }";
var ITEM = `id type isArchived
  content {
    ... on DraftIssue { id title body }
    ... on Issue { id number title url issueState: state repository { nameWithOwner } }
    ... on PullRequest { id number title url prState: state repository { nameWithOwner } }
  }
  fieldValues(first: 30) { nodes {
    ... on ProjectV2ItemFieldTextValue { text ${NAME2} }
    ... on ProjectV2ItemFieldNumberValue { number ${NAME2} }
    ... on ProjectV2ItemFieldDateValue { date ${NAME2} }
    ... on ProjectV2ItemFieldSingleSelectValue { name optionId ${NAME2} }
    ... on ProjectV2ItemFieldIterationValue { title iterationId ${NAME2} }
  } }`;
var fieldValue = (v) => optStr(v, "text") ?? optNum(v, "number") ?? optStr(v, "date") ?? optStr(v, "name") ?? optStr(v, "title");
var item = (x) => {
  const c = at(x, "content");
  return {
    id: str(x, "id"),
    type: str(x, "type"),
    archived: bool(x, "isArchived"),
    contentId: optStr(c, "id"),
    title: optStr(c, "title"),
    number: optNum(c, "number"),
    state: optStr(c, "issueState") ?? optStr(c, "prState"),
    repo: optStr(c, "repository", "nameWithOwner"),
    url: optStr(c, "url"),
    fields: Object.fromEntries(
      nodes(x, "fieldValues").flatMap((v) => {
        const name = optStr(v, "field", "name");
        const value = fieldValue(v);
        return name === null || value === null ? [] : [[name, value]];
      })
    )
  };
};
var itemInput = { owner: ownerField, number: projectNumberField };
var projectItemOps = (gh) => ({
  itemList: op({
    description: "Items of a project with their issue/PR/draft content and field values by field name. Replaces `gh project item-list`.",
    input: s.object({
      ...itemInput,
      query: s.optional(
        s.string({
          description: 'Projects filter syntax, e.g. "assignee:octocat -status:Done".'
        })
      ),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ owner, number, query, limit }) => {
      let login3 = owner;
      const { raw, truncated } = await collect(limit ?? 30, async (first, after) => {
        const r = await projectQuery(
          gh,
          owner,
          number,
          `items(first: $first, after: $after, query: $query) { nodes { ${ITEM} } ${pageInfo} }`,
          {
            decl: "$first: Int!, $after: String, $query: String",
            vars: { first, after, query: query ?? null }
          }
        );
        login3 = r.login;
        return at(r.project, "items");
      });
      return { owner: login3, number, items: raw.map(item), truncated };
    }
  }),
  itemAdd: op({
    description: "Add an issue or pull request to a project by its URL; adding one already there returns the existing item. Replaces `gh project item-add`.",
    input: s.object({
      ...itemInput,
      url: s.string({ description: "Issue or pull request URL." })
    }),
    annotations: writes,
    run: async ({ owner, number, url }) => {
      const data = await projectGraphql(
        gh,
        "query($url: URI!) { resource(url: $url) { ... on Issue { id } ... on PullRequest { id } } }",
        { url }
      );
      const contentId = optStr(data, "resource", "id");
      if (contentId === null)
        throw new SurfaceError(
          "not_found",
          `${url} is not an issue or pull request this token can see`,
          "pass the full github.com URL of an issue or pull request"
        );
      const { id } = await resolveProject(gh, owner, number);
      const result = await mutate(
        gh,
        "addProjectV2ItemById",
        { projectId: id, contentId },
        `item { ${ITEM} }`
      );
      return item(at(result, "item"));
    }
  }),
  itemCreate: op({
    description: "Create a draft issue item in a project. Replaces `gh project item-create`.",
    input: s.object({
      ...itemInput,
      title: s.string(),
      body: s.optional(s.string())
    }),
    annotations: writes,
    run: async ({ owner, number, title, body: body2 }) => {
      const { id } = await resolveProject(gh, owner, number);
      const result = await mutate(
        gh,
        "addProjectV2DraftIssue",
        { projectId: id, title, ...body2 === void 0 ? {} : { body: body2 } },
        `projectItem { ${ITEM} }`
      );
      return item(at(result, "projectItem"));
    }
  }),
  itemEdit: itemEditOp(gh),
  itemArchive: op({
    description: "Archive a project item, or restore it with `undo`. Replaces `gh project item-archive [--undo]`.",
    input: s.object({
      ...itemInput,
      id: itemIdField,
      undo: s.optional(s.boolean({ description: "true to unarchive." }))
    }),
    annotations: writes,
    run: async ({ owner, number, id, undo }) => {
      const p = await resolveProject(gh, owner, number);
      const result = await mutate(
        gh,
        undo === true ? "unarchiveProjectV2Item" : "archiveProjectV2Item",
        { projectId: p.id, itemId: id },
        "item { id isArchived }"
      );
      return {
        id: str(result, "item", "id"),
        archived: bool(result, "item", "isArchived")
      };
    }
  }),
  itemDelete: op({
    description: "Remove an item from a project (a draft issue is destroyed; an issue or PR itself stays). Replaces `gh project item-delete`.",
    input: s.object({ ...itemInput, id: itemIdField }),
    annotations: irreversible,
    run: async ({ owner, number, id }) => {
      const p = await resolveProject(gh, owner, number);
      const result = await mutate(
        gh,
        "deleteProjectV2Item",
        { projectId: p.id, itemId: id },
        "deletedItemId"
      );
      return { id: str(result, "deletedItemId"), deleted: true };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/project-links.ts
var target = async (gh, owner, repo, team) => {
  if (repo !== void 0 && team !== void 0)
    throw new SurfaceError(
      "usage",
      "pass repo or team, not both",
      "link one target per call"
    );
  if (team !== void 0) {
    if (owner === "@me")
      throw new SurfaceError(
        "usage",
        "teams belong to organizations; @me has none",
        "pass the organization login as owner"
      );
    const data2 = await projectGraphql(
      gh,
      "query($org: String!, $slug: String!) { organization(login: $org) { team(slug: $slug) { id slug } } }",
      { org: owner, slug: team }
    );
    if (at(data2, "organization", "team") == null)
      throw new SurfaceError(
        "not_found",
        `team ${owner}/${team} not found`,
        "pass the team slug of the project's organization"
      );
    return {
      kind: "team",
      id: str(data2, "organization", "team", "id"),
      name: `${owner}/${team}`
    };
  }
  const r = await gh.repo(repo);
  const data = await projectGraphql(
    gh,
    "query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id } }",
    { owner: r.owner, name: r.name }
  );
  return {
    kind: "repo",
    id: str(data, "repository", "id"),
    name: r.full
  };
};
var linkOp = (gh, action) => op({
  description: action === "link" ? "Link a project to a repository (default: the current repo) or to an organization team. Replaces `gh project link`." : "Unlink a project from a repository (default: the current repo) or from an organization team. Replaces `gh project unlink`.",
  input: s.object({
    owner: ownerField,
    number: projectNumberField,
    repo: s.optional(
      s.string({
        description: "owner/name to link. Defaults to the git origin of the current directory."
      })
    ),
    team: s.optional(
      s.string({ description: "Team slug in the owner organization." })
    )
  }),
  annotations: writes,
  run: async ({ owner, number, repo, team }) => {
    const to = await target(gh, owner, repo, team);
    const project = await resolveProject(gh, owner, number);
    const verb = action === "link" ? "linkProjectV2To" : "unlinkProjectV2From";
    const noun = to.kind === "team" ? "Team" : "Repository";
    await mutate(
      gh,
      `${verb}${noun}`,
      {
        projectId: project.id,
        [to.kind === "team" ? "teamId" : "repositoryId"]: to.id
      },
      to.kind === "team" ? "team { id }" : "repository { id }"
    );
    return {
      projectId: project.id,
      [to.kind === "team" ? "team" : "repo"]: to.name,
      linked: action === "link"
    };
  }
});

// packages/shared-skills/skills/github/scripts/src/project-state.ts
var update = async (gh, owner, number, patch) => {
  const { id } = await resolveProject(gh, owner, number);
  const input = Object.fromEntries(
    Object.entries(patch).filter(([, v]) => v !== void 0)
  );
  const result = await mutate(
    gh,
    "updateProjectV2",
    { projectId: id, ...input },
    `projectV2 { ${PROJECT_FIELDS} }`
  );
  return projectSummary(at(result, "projectV2"));
};
var undoField = (what) => s.optional(s.boolean({ description: `true to ${what} instead.` }));
var projectStateOps = (gh) => ({
  edit: op({
    description: "Change a project's title, short description, readme or visibility. Replaces `gh project edit`.",
    input: s.object({
      owner: ownerField,
      number: projectNumberField,
      title: s.optional(s.string()),
      description: s.optional(s.string()),
      readme: s.optional(s.string()),
      visibility: s.optional(s.enum(["PUBLIC", "PRIVATE"]))
    }),
    annotations: writes,
    run: async ({ owner, number, title, description, readme, visibility }) => {
      if ([title, description, readme, visibility].every((v) => v === void 0))
        throw new SurfaceError(
          "usage",
          "nothing to change",
          "pass title, description, readme or visibility"
        );
      return update(gh, owner, number, {
        title,
        shortDescription: description,
        readme,
        public: visibility === void 0 ? void 0 : visibility === "PUBLIC"
      });
    }
  }),
  close: op({
    description: "Close a project, or reopen it with `undo`. Replaces `gh project close [--undo]`.",
    input: s.object({
      owner: ownerField,
      number: projectNumberField,
      undo: undoField("reopen")
    }),
    annotations: writes,
    run: ({ owner, number, undo }) => update(gh, owner, number, { closed: undo !== true })
  }),
  markTemplate: op({
    description: "Mark an organization project as a template, or unmark it with `undo`. Replaces `gh project mark-template [--undo]`.",
    input: s.object({
      owner: ownerField,
      number: projectNumberField,
      undo: undoField("unmark it")
    }),
    annotations: writes,
    run: async ({ owner, number, undo }) => {
      const { id } = await resolveProject(gh, owner, number);
      const result = await mutate(
        gh,
        undo === true ? "unmarkProjectV2AsTemplate" : "markProjectV2AsTemplate",
        { projectId: id },
        `projectV2 { ${PROJECT_FIELDS} }`
      );
      return projectSummary(at(result, "projectV2"));
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/projects.ts
var projectOps = (gh) => ({
  list: op({
    description: "Projects of a user or organization, open ones only unless `closed` is true. Replaces `gh project list`.",
    input: s.object({
      owner: ownerField,
      closed: s.optional(
        s.boolean({ description: "Include closed projects." })
      ),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ owner, closed, limit }) => {
      const o = ownerRoot(owner);
      const query = `query${declare("$first: Int!", "$after: String", o.decl)} { owner: ${o.root} { login ... on ProjectV2Owner { projectsV2(first: $first, after: $after) { nodes { ${PROJECT_FIELDS} } ${pageInfo} } } } }`;
      let login3 = owner;
      const { raw, truncated } = await collect(
        limit ?? 30,
        async (first, after) => {
          const data = await projectGraphql(gh, query, {
            first,
            after,
            ...o.vars
          });
          if (at(data, "owner") == null) throw missing(`owner ${owner}`);
          login3 = str(data, "owner", "login");
          return at(data, "owner", "projectsV2");
        },
        closed === true ? void 0 : (p) => !bool(p, "closed")
      );
      return { owner: login3, items: raw.map(projectSummary), truncated };
    }
  }),
  view: op({
    description: "One project with its readme and item and field counts. Replaces `gh project view`.",
    input: s.object({ owner: ownerField, number: projectNumberField }),
    annotations: reads,
    run: async ({ owner, number }) => {
      const { login: login3, project: p } = await projectQuery(
        gh,
        owner,
        number,
        `${PROJECT_FIELDS} readme items { totalCount } fields { totalCount }`
      );
      return {
        owner: login3,
        ...projectSummary(p),
        readme: optStr(p, "readme"),
        itemCount: num(p, "items", "totalCount"),
        fieldCount: num(p, "fields", "totalCount")
      };
    }
  }),
  create: op({
    description: "Create an empty project under a user or organization. Replaces `gh project create`.",
    input: s.object({ owner: ownerField, title: s.string() }),
    annotations: writes,
    run: async ({ owner, title }) => {
      const o = await resolveOwner(gh, owner);
      const result = await mutate(
        gh,
        "createProjectV2",
        { ownerId: o.id, title },
        `projectV2 { ${PROJECT_FIELDS} }`
      );
      return { owner: o.login, ...projectSummary(at(result, "projectV2")) };
    }
  }),
  delete: op({
    description: "Delete a project with all its items and fields; this cannot be undone. `confirm` must equal the project's title. Replaces `gh project delete`.",
    input: s.object({
      owner: ownerField,
      number: projectNumberField,
      confirm: s.string({ description: "The project's exact title." })
    }),
    annotations: irreversible,
    run: async ({ owner, number, confirm }) => {
      const p = await resolveProject(gh, owner, number);
      if (confirm !== p.title)
        throw new SurfaceError(
          "usage",
          `confirm "${confirm}" does not match the project title "${p.title}"`,
          "pass the project's exact title as confirm"
        );
      await mutate(
        gh,
        "deleteProjectV2",
        { projectId: p.id },
        "projectV2 { id }"
      );
      return { id: p.id, title: p.title, deleted: true };
    }
  }),
  copy: op({
    description: "Copy a project's fields and views (and draft issues with `drafts`) into a new project. Replaces `gh project copy`.",
    input: s.object({
      owner: s.string({
        description: 'Source project owner login, or "@me".'
      }),
      number: projectNumberField,
      targetOwner: s.optional(
        s.string({ description: "New project owner (default: owner)." })
      ),
      title: s.string({ description: "Title for the new project." }),
      drafts: s.optional(
        s.boolean({ description: "Include draft issues when copying." })
      )
    }),
    annotations: writes,
    run: async ({ owner, number, targetOwner, title, drafts }) => {
      const source = await resolveProject(gh, owner, number);
      const target3 = await resolveOwner(gh, targetOwner ?? owner);
      const result = await mutate(
        gh,
        "copyProjectV2",
        {
          projectId: source.id,
          ownerId: target3.id,
          title,
          includeDraftIssues: drafts === true
        },
        `projectV2 { ${PROJECT_FIELDS} }`
      );
      return { owner: target3.login, ...projectSummary(at(result, "projectV2")) };
    }
  }),
  link: linkOp(gh, "link"),
  unlink: linkOp(gh, "unlink"),
  ...projectStateOps(gh)
});

// packages/shared-skills/skills/github/scripts/src/pr-checkout.ts
var remoteFor = async (gh, r, dir) => {
  const wanted = r.full.toLowerCase();
  for (const line of (await gh.git(["remote", "-v"], dir)).split("\n")) {
    const [name, url] = line.split(/\s+/);
    const path = url?.toLowerCase().replace(/\/$/, "").replace(/\.git$/, "");
    if (name !== void 0 && (path?.endsWith(`github.com/${wanted}`) || path?.endsWith(`github.com:${wanted}`)))
      return name;
  }
  return `https://github.com/${r.full}.git`;
};
var checkoutOp = (gh) => op({
  description: "Fetch a PR's head (refs/pull/N/head) from the base repository into the existing clone at `dir` and switch to it: a new branch is created, an existing one is fast-forwarded (or reset with force), or with detach HEAD is detached at it. No upstream tracking is configured. Replaces `gh pr checkout`.",
  input: s.object({
    repo: repoField,
    number: numberField,
    dir: s.string({ description: "Path of the existing local clone." }),
    branch: s.optional(
      s.string({
        description: "Local branch name (default: the PR's head branch)."
      })
    ),
    detach: s.optional(s.boolean()),
    force: s.optional(
      s.boolean({
        description: "Reset an existing local branch to the PR head."
      })
    )
  }),
  annotations: writes,
  run: async ({ repo, number, dir, branch, detach, force }) => {
    if (detach === true && branch !== void 0)
      throw new SurfaceError(
        "usage",
        "detach and branch cannot be combined",
        "drop one of them"
      );
    const r = await gh.repo(repo);
    const name = detach === true ? null : branch ?? str(
      await gh.rest("GET", `repos/${r.full}/pulls/${number}`),
      "head",
      "ref"
    );
    if (name?.startsWith("-"))
      throw new SurfaceError(
        "usage",
        `invalid branch name: ${name}`,
        "pass branch"
      );
    await gh.git(
      ["fetch", await remoteFor(gh, r, dir), `refs/pull/${number}/head`],
      dir
    );
    if (name === null)
      await gh.git(["checkout", "--detach", "FETCH_HEAD"], dir);
    else if (force === true || (await gh.git(["branch", "--list", name], dir)).trim() === "")
      await gh.git(["checkout", "-B", name, "FETCH_HEAD"], dir);
    else {
      await gh.git(["checkout", name], dir);
      await gh.git(["merge", "--ff-only", "FETCH_HEAD"], dir);
    }
    return {
      repo: r.full,
      number,
      dir,
      branch: name,
      headSha: (await gh.git(["rev-parse", "HEAD"], dir)).trim()
    };
  }
});

// packages/shared-skills/skills/github/scripts/src/checks.ts
var QUERY = `query($owner:String!,$name:String!,$number:Int!,$after:String){repository(owner:$owner,name:$name){pullRequest(number:$number){
headRefOid baseRefName commits(last:1){nodes{commit{statusCheckRollup{state contexts(first:100,after:$after){pageInfo{hasNextPage endCursor}
nodes{__typename
... on CheckRun{name status conclusion detailsUrl startedAt completedAt isRequired(pullRequestNumber:$number) checkSuite{app{slug} workflowRun{databaseId event workflow{name}}}}
... on StatusContext{context state targetUrl createdAt isRequired(pullRequestNumber:$number)}}}}}}}}}}`;
var runBucket = (status2, conclusion) => {
  if (status2 !== "COMPLETED") return "pending";
  if (conclusion === "SUCCESS") return "pass";
  if (conclusion === "CANCELLED") return "cancel";
  if (conclusion === "SKIPPED" || conclusion === "NEUTRAL") return "skipping";
  return "fail";
};
var statusBucket = (state) => state === "SUCCESS" ? "pass" : state === "PENDING" || state === "EXPECTED" ? "pending" : "fail";
var toCheck = (n) => {
  if (at(n, "__typename") === "CheckRun") {
    const status2 = str(n, "status");
    const conclusion = optStr(n, "conclusion") ?? "";
    const name2 = str(n, "name");
    const workflow2 = optStr(n, "checkSuite", "workflowRun", "workflow", "name");
    const event = optStr(n, "checkSuite", "workflowRun", "event");
    const app = optStr(n, "checkSuite", "app", "slug");
    return {
      name: name2,
      key: `run\0${app ?? ""}\0${workflow2 ?? ""}\0${event ?? ""}\0${name2}`,
      bucket: runBucket(status2, conclusion),
      state: conclusion || status2,
      required: at(n, "isRequired") === true,
      url: optStr(n, "detailsUrl"),
      workflow: workflow2,
      runId: optNum(n, "checkSuite", "workflowRun", "databaseId"),
      startedAt: optStr(n, "startedAt"),
      completedAt: optStr(n, "completedAt")
    };
  }
  const state = str(n, "state");
  const name = str(n, "context");
  return {
    name,
    key: `status\0${name}`,
    bucket: statusBucket(state),
    state,
    required: at(n, "isRequired") === true,
    url: optStr(n, "targetUrl"),
    workflow: null,
    runId: null,
    startedAt: optStr(n, "createdAt"),
    completedAt: null
  };
};
var startedMs = (c) => c.startedAt === null ? Number.POSITIVE_INFINITY : Date.parse(c.startedAt);
var newestRuns = (rows) => {
  const newest = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const seen = newest.get(row.key);
    if (seen === void 0 || startedMs(row) >= startedMs(seen))
      newest.set(row.key, row);
  }
  return [...newest.values()];
};
var contextsOf = (protection) => [
  ...(at(protection, "contexts") ?? []).filter(
    (c) => typeof c === "string"
  ),
  ...(at(protection, "checks") ?? []).flatMap(
    (c) => typeof at(c, "context") === "string" ? [at(c, "context")] : []
  )
];
var requiredContexts = async (gh, repo, branch) => {
  const unreadable = (e) => e instanceof SurfaceError && (e.kind === "forbidden" || e.kind === "not_found");
  const [branchRead, rulesRead] = await Promise.allSettled([
    gh.rest("GET", `repos/${repo.full}/branches/${enc(branch)}`),
    gh.rest("GET", `repos/${repo.full}/rules/branches/${enc(branch)}`)
  ]);
  for (const read2 of [branchRead, rulesRead])
    if (read2.status === "rejected" && !unreadable(read2.reason)) throw read2.reason;
  if (branchRead.status === "rejected" || rulesRead.status === "rejected")
    return { readable: false, contexts: [] };
  const b = branchRead.value;
  const rules = rulesRead.value;
  const fromRules = (Array.isArray(rules) ? rules : []).flatMap(
    (rule2) => at(rule2, "type") === "required_status_checks" ? (at(rule2, "parameters", "required_status_checks") ?? []).flatMap(
      (c) => typeof at(c, "context") === "string" ? [at(c, "context")] : []
    ) : []
  );
  const fromProtection = contextsOf(
    at(b, "protection", "required_status_checks")
  );
  return {
    readable: true,
    contexts: [.../* @__PURE__ */ new Set([...fromProtection, ...fromRules])]
  };
};
var fetchChecks = async (gh, repo, number) => {
  const rows = [];
  let after = null;
  let headSha = "";
  let baseRef = "";
  let rollup = null;
  do {
    const data = await gh.graphql(QUERY, {
      owner: repo.owner,
      name: repo.name,
      number,
      after
    });
    const pr = at(data, "repository", "pullRequest");
    if (pr === null || pr === void 0)
      throw new SurfaceError(
        "not_found",
        `no pull request #${number} in ${repo.full}`,
        "check the number"
      );
    headSha = str(pr, "headRefOid");
    baseRef = optStr(pr, "baseRefName") ?? "";
    const commit = at(nodes(pr, "commits")[0], "commit", "statusCheckRollup");
    rollup = optStr(commit, "state");
    rows.push(...nodes(commit, "contexts").map(toCheck));
    after = at(commit, "contexts", "pageInfo", "hasNextPage") === true ? optStr(commit, "contexts", "pageInfo", "endCursor") : null;
  } while (after !== null);
  const checks = newestRuns(rows);
  const counts = {
    pass: 0,
    fail: 0,
    pending: 0,
    skipping: 0,
    cancel: 0
  };
  for (const c of checks) counts[c.bucket] += 1;
  return {
    headSha,
    baseRef,
    rollup,
    counts,
    superseded: rows.length - checks.length,
    checks
  };
};

// packages/shared-skills/skills/github/scripts/src/pr-list.ts
var SEARCH2 = `query($q:String!,$first:Int!,$after:String){search(query:$q,type:ISSUE,first:$first,after:$after){
issueCount pageInfo{hasNextPage endCursor} nodes{... on PullRequest{number title state isDraft author{login}
headRefName headRefOid headRepository{nameWithOwner} baseRefName baseRefOid url createdAt updatedAt mergedAt mergeCommit{oid}}}}}`;
var fromRest = (p) => {
  const mergedAt = optStr(p, "merged_at");
  return {
    number: num(p, "number"),
    title: str(p, "title"),
    state: mergedAt === null ? str(p, "state") : "merged",
    draft: bool(p, "draft"),
    author: optStr(p, "user", "login"),
    head: optStr(p, "head", "ref"),
    headSha: optStr(p, "head", "sha"),
    headRepo: optStr(p, "head", "repo", "full_name"),
    base: optStr(p, "base", "ref"),
    baseSha: optStr(p, "base", "sha"),
    url: str(p, "html_url"),
    createdAt: optStr(p, "created_at"),
    updatedAt: optStr(p, "updated_at"),
    mergedAt,
    mergeCommit: mergedAt === null ? null : optStr(p, "merge_commit_sha")
  };
};
var fromGraphql = (p) => ({
  number: num(p, "number"),
  title: str(p, "title"),
  state: str(p, "state").toLowerCase(),
  draft: bool(p, "isDraft"),
  author: optStr(p, "author", "login"),
  head: optStr(p, "headRefName"),
  headSha: optStr(p, "headRefOid"),
  headRepo: optStr(p, "headRepository", "nameWithOwner"),
  base: optStr(p, "baseRefName"),
  baseSha: optStr(p, "baseRefOid"),
  url: str(p, "url"),
  createdAt: optStr(p, "createdAt"),
  updatedAt: optStr(p, "updatedAt"),
  mergedAt: optStr(p, "mergedAt"),
  mergeCommit: optStr(p, "mergeCommit", "oid")
});
var searchPulls = async (gh, q, max) => {
  const items = [];
  let after = null;
  let total = 0;
  do {
    const data = await gh.graphql(SEARCH2, {
      q,
      first: Math.min(100, max - items.length),
      after
    });
    total = optNum(data, "search", "issueCount") ?? 0;
    items.push(
      ...nodes(data, "search").filter((n) => at(n, "number") !== void 0).map(fromGraphql)
    );
    after = at(data, "search", "pageInfo", "hasNextPage") === true ? optStr(data, "search", "pageInfo", "endCursor") : null;
  } while (after !== null && items.length < max);
  return { total, items };
};
var pullListOp = (gh) => op({
  description: "List pull requests with head and base SHAs, merged state, mergedAt and the merge commit. Plain state/base/head filters use the pulls API; author, label, merged-only or free text go through search, which also returns total. truncated says the limit cut the list. Replaces `gh pr list --json ...`.",
  input: s.object({
    repo: repoField,
    state: s.optional(s.enum(["open", "closed", "merged", "all"])),
    base: s.optional(s.string({ description: "Base branch." })),
    head: s.optional(
      s.string({ description: "Head branch (owner:branch for forks)." })
    ),
    author: s.optional(s.string()),
    label: s.optional(s.string()),
    search: s.optional(
      s.string({ description: "Extra GitHub search qualifiers or words." })
    ),
    limit: limitField(30)
  }),
  annotations: reads,
  run: async ({ repo, state, base: base2, head, author, label, search, limit }) => {
    const r = await gh.repo(repo);
    const max = limit ?? 30;
    if (author !== void 0 || label !== void 0 || search !== void 0 || state === "merged") {
      const q = [
        `repo:${r.full}`,
        "is:pr",
        state === "merged" ? "is:merged" : state === "all" ? "" : `is:${state ?? "open"}`,
        base2 === void 0 ? "" : `base:${base2}`,
        head === void 0 ? "" : `head:${head}`,
        author === void 0 ? "" : `author:${author}`,
        label === void 0 ? "" : `label:"${label}"`,
        search ?? "",
        "sort:updated-desc"
      ];
      const found = await searchPulls(gh, q.filter(Boolean).join(" "), max);
      return {
        repo: r.full,
        items: found.items,
        total: found.total,
        truncated: found.total > found.items.length
      };
    }
    const raw = await gh.list(`repos/${r.full}/pulls`, max + 1, {
      query: {
        state: state ?? "open",
        base: base2,
        head: head === void 0 || head.includes(":") ? head : `${r.owner}:${head}`,
        sort: "updated",
        direction: "desc"
      }
    });
    return {
      repo: r.full,
      items: raw.slice(0, max).map(fromRest),
      truncated: raw.length > max
    };
  }
});

// packages/shared-skills/skills/github/scripts/src/pr-view.ts
var VIEW3 = `query($owner:String!,$name:String!,$number:Int!,$comments:Int!,$commits:Int!,$withCommits:Boolean!){repository(owner:$owner,name:$name){pullRequest(number:$number){
id number title url state isDraft merged mergedAt mergedBy{login} mergeCommit{oid} closedAt createdAt updatedAt body author{login}
headRefName headRefOid baseRefName baseRefOid headRepository{nameWithOwner} isInMergeQueue
autoMergeRequest{enabledAt mergeMethod enabledBy{login} commitHeadline} mergeable mergeStateStatus reviewDecision
additions deletions changedFiles labels(first:50){nodes{name}} assignees(first:20){nodes{login}}
reviewRequests(first:20){nodes{requestedReviewer{... on User{login} ... on Team{slug}}}}
latestReviews(first:20){nodes{author{login} state submittedAt}} closingIssuesReferences(first:20){nodes{number}}
commits(last:1){nodes{commit{statusCheckRollup{state}}}}
commitList:commits(last:$commits) @include(if:$withCommits){totalCount nodes{commit{oid messageHeadline committedDate author{name user{login}}}}}
comments(last:$comments){totalCount nodes{databaseId author{login} body createdAt url}}}}}`;
var notAPull = async (gh, r, number) => {
  const kind = await gh.graphql(
    "query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issueOrPullRequest(number:$number){__typename}}}",
    { owner: r.owner, name: r.name, number }
  ).then((d) => at(d, "repository", "issueOrPullRequest", "__typename")).catch(() => void 0);
  return kind === "Issue" ? new SurfaceError(
    "not_found",
    `#${number} in ${r.full} is an issue, not a pull request`,
    `read it with issue.view({ number: ${number} })`
  ) : new SurfaceError(
    "not_found",
    `no pull request #${number} in ${r.full}`,
    "check the number"
  );
};
var pullViewOp = (gh) => op({
  description: "One pull request: state, draft/merged, merge commit, who merged it, auto-merge request and merge-queue state, mergeability, review decision, head and base SHA, labels, reviewers, linked issues, rollup check state, and optionally its last N commits and comments (with ids). Replaces `gh pr view --json ...` including mergeCommit, mergedBy, baseRefOid, autoMergeRequest and commits.",
  input: s.object({
    repo: repoField,
    number: numberField,
    comments: s.optional(
      s.integer({
        description: "How many of the latest conversation comments to include (default 0, max 100)."
      })
    ),
    body: s.optional(
      s.boolean({
        description: "Include the PR description (default true)."
      })
    ),
    commits: s.optional(
      s.integer({
        description: "How many of the latest commits to include (default 0, max 100)."
      })
    )
  }),
  annotations: reads,
  run: async ({ repo, number, comments, body: body2, commits }) => {
    const r = await gh.repo(repo);
    const data = await gh.graphql(VIEW3, {
      owner: r.owner,
      name: r.name,
      number,
      comments: Math.min(comments ?? 0, 100),
      commits: Math.min(commits ?? 0, 100),
      withCommits: (commits ?? 0) > 0
    });
    const p = at(data, "repository", "pullRequest");
    if (p === null || p === void 0) throw await notAPull(gh, r, number);
    return {
      repo: r.full,
      id: str(p, "id"),
      number: num(p, "number"),
      title: str(p, "title"),
      url: str(p, "url"),
      state: str(p, "state"),
      draft: bool(p, "isDraft"),
      merged: bool(p, "merged"),
      mergedAt: optStr(p, "mergedAt"),
      mergedBy: optStr(p, "mergedBy", "login"),
      mergeCommit: optStr(p, "mergeCommit", "oid"),
      inMergeQueue: at(p, "isInMergeQueue") === true,
      autoMerge: at(p, "autoMergeRequest") === null || at(p, "autoMergeRequest") === void 0 ? null : {
        method: optStr(p, "autoMergeRequest", "mergeMethod"),
        enabledBy: optStr(p, "autoMergeRequest", "enabledBy", "login"),
        enabledAt: optStr(p, "autoMergeRequest", "enabledAt"),
        subject: optStr(p, "autoMergeRequest", "commitHeadline")
      },
      closedAt: optStr(p, "closedAt"),
      createdAt: str(p, "createdAt"),
      updatedAt: str(p, "updatedAt"),
      author: optStr(p, "author", "login"),
      head: str(p, "headRefName"),
      headSha: str(p, "headRefOid"),
      headRepo: optStr(p, "headRepository", "nameWithOwner"),
      base: str(p, "baseRefName"),
      baseSha: str(p, "baseRefOid"),
      mergeable: str(p, "mergeable"),
      mergeState: str(p, "mergeStateStatus"),
      reviewDecision: optStr(p, "reviewDecision"),
      checks: optStr(
        nodes(p, "commits")[0],
        "commit",
        "statusCheckRollup",
        "state"
      ),
      additions: num(p, "additions"),
      deletions: num(p, "deletions"),
      changedFiles: num(p, "changedFiles"),
      labels: names(p, "name", "labels"),
      assignees: names(p, "login", "assignees"),
      reviewRequests: nodes(p, "reviewRequests").flatMap((n) => {
        const who = optStr(n, "requestedReviewer", "login") ?? optStr(n, "requestedReviewer", "slug");
        return who === null ? [] : [who];
      }),
      reviews: nodes(p, "latestReviews").map((n) => ({
        author: optStr(n, "author", "login"),
        state: str(n, "state"),
        at: optStr(n, "submittedAt")
      })),
      closes: nodes(p, "closingIssuesReferences").map(
        (n) => num(n, "number")
      ),
      ...body2 === false ? {} : { body: optStr(p, "body") ?? "" },
      commentCount: optNum(p, "comments", "totalCount") ?? 0,
      ...(commits ?? 0) > 0 ? {
        commitCount: optNum(p, "commitList", "totalCount") ?? 0,
        commits: nodes(p, "commitList").map((n) => ({
          sha: str(n, "commit", "oid"),
          subject: str(n, "commit", "messageHeadline"),
          at: optStr(n, "commit", "committedDate"),
          author: optStr(n, "commit", "author", "user", "login") ?? optStr(n, "commit", "author", "name")
        }))
      } : {},
      comments: nodes(p, "comments").map((n) => ({
        id: optNum(n, "databaseId"),
        author: optStr(n, "author", "login"),
        at: str(n, "createdAt"),
        url: str(n, "url"),
        body: str(n, "body")
      }))
    };
  }
});

// packages/shared-skills/skills/github/scripts/src/pulls-read.ts
var pullReadOps = (gh) => ({
  view: pullViewOp(gh),
  list: pullListOp(gh),
  checks: op({
    description: "Checks on a PR's head commit: each check run and commit status with bucket pass|fail|pending|skipping|cancel, required flag and Actions run id, plus counts. Replaces `gh pr checks`; on the CLI, like gh, the exit status is 1 when a returned check failed or was cancelled, 8 when one is pending, else 0.",
    input: s.object({
      repo: repoField,
      number: numberField,
      only: s.optional(
        s.array(s.enum(["pass", "fail", "pending", "skipping", "cancel"]), {
          description: "Return only checks in these buckets."
        })
      ),
      requiredOnly: s.optional(s.boolean())
    }),
    annotations: reads,
    run: async ({ repo, number, only, requiredOnly }) => {
      const r = await gh.repo(repo);
      const all = await fetchChecks(gh, r, number);
      const checks = all.checks.filter(
        (c) => (only === void 0 || only.includes(c.bucket)) && (requiredOnly !== true || c.required)
      );
      return { repo: r.full, number, ...all, checks };
    },
    exitStatus: ({ checks }) => checks.some((c) => c.bucket === "fail" || c.bucket === "cancel") ? 1 : checks.some((c) => c.bucket === "pending") ? 8 : 0
  }),
  diff: op({
    description: "Unified diff of a PR, cut at maxBytes on a file boundary (whole files only; files lists the ones left out). Use `files` first when you only need the changed paths; a diff too large for GitHub to render is kind too_large, read it per file with pr.files({ patch: true }). Replaces `gh pr diff`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      maxBytes: s.optional(s.integer({ description: "Default 200000." }))
    }),
    annotations: reads,
    run: async ({ repo, number, maxBytes }) => {
      const r = await gh.repo(repo);
      const diff = await gh.text(`repos/${r.full}/pulls/${number}`, "application/vnd.github.diff").catch((error) => {
        if (error instanceof SurfaceError && / 406: /.test(error.message))
          throw new SurfaceError(
            "too_large",
            error.message,
            "read the changes per file with pr.files({ number, patch: true })"
          );
        throw error;
      });
      const cap = maxBytes ?? 2e5;
      const sections = diff.split(/(?=^diff --git )/m);
      const kept = [];
      let used = 0;
      for (const section of sections) {
        const size = Buffer.byteLength(section);
        if (used + size > cap) break;
        kept.push(section);
        used += size;
      }
      const omitted = sections.slice(kept.length).map((sec) => /^diff --git a\/(.+?) b\//.exec(sec)?.[1] ?? "").filter((name) => name !== "");
      return {
        repo: r.full,
        number,
        bytes: Buffer.byteLength(diff),
        truncated: omitted.length > 0,
        omitted,
        diff: kept.join("")
      };
    }
  }),
  files: op({
    description: "Changed files of a PR with status and line counts; patches only when asked. Replaces `gh pr diff --name-only` / `gh pr view --json files`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      patch: s.optional(s.boolean()),
      limit: limitField(300)
    }),
    annotations: reads,
    run: async ({ repo, number, patch, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 300;
      const raw = await gh.list(
        `repos/${r.full}/pulls/${number}/files`,
        max + 1
      );
      return {
        repo: r.full,
        number,
        truncated: raw.length > max,
        items: raw.slice(0, max).map((f) => ({
          path: str(f, "filename"),
          status: str(f, "status"),
          additions: num(f, "additions"),
          deletions: num(f, "deletions"),
          previousPath: optStr(f, "previous_filename"),
          ...patch === true ? { patch: optStr(f, "patch") } : {}
        }))
      };
    }
  })
});
var pullNodeId = async (gh, full, number) => {
  const p = await gh.rest("GET", `repos/${full}/pulls/${enc(String(number))}`);
  return {
    id: str(p, "node_id"),
    head: str(p, "head", "ref"),
    headRepo: optStr(p, "head", "repo", "full_name")
  };
};

// packages/shared-skills/skills/github/scripts/src/merge-guard.ts
var FREEZE_VARIABLE = "MERGE_FREEZE";
var GUARD_CONTEXT = "merge-guard";
var readVariable = async (gh, full, name) => {
  try {
    return str(await gh.rest("GET", `repos/${full}/actions/variables/${name}`), "value");
  } catch (error) {
    if (error instanceof SurfaceError && error.kind === "not_found") return void 0;
    throw error;
  }
};
var parseFreeze = (raw, now) => {
  if (raw === void 0 || raw.trim() === "") return null;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return { allow: [], owner: null, reason: `${FREEZE_VARIABLE} is not valid JSON, so it is read as a full freeze`, expires: null };
  }
  if (!isObj(value))
    return { allow: [], owner: null, reason: `${FREEZE_VARIABLE} is not a JSON object, so it is read as a full freeze`, expires: null };
  const expires = optStr(value, "expires");
  if (expires !== null && Date.parse(expires) <= now) return null;
  const allow = Array.isArray(value.allow) ? value.allow.filter((n) => Number.isInteger(n)) : [];
  return { allow, owner: optStr(value, "owner"), reason: optStr(value, "reason"), expires };
};
var evaluateGuard = async (gh, full, number, headSha) => {
  const [freezeRaw, prHead] = await Promise.all([
    readVariable(gh, full, FREEZE_VARIABLE),
    headSha === void 0 ? gh.rest("GET", `repos/${full}/pulls/${number}`).then((p) => str(p, "head", "sha")) : Promise.resolve(headSha)
  ]);
  const freeze = parseFreeze(freezeRaw, Date.now());
  const fixForward = freeze !== null && freeze.allow.includes(number);
  const refusals = [];
  if (freeze !== null && !fixForward)
    refusals.push(
      `${full} is frozen${freeze.owner === null ? "" : ` by ${freeze.owner}`}${freeze.reason === null ? "" : ` (${freeze.reason})`}; allowed PRs: ${freeze.allow.length === 0 ? "none" : freeze.allow.map((n) => `#${n}`).join(", ")}${freeze.expires === null ? "" : `; until ${freeze.expires}`}`
    );
  const prStatus = await gh.rest("GET", `repos/${full}/commits/${prHead}/status`);
  const server = arr(at(prStatus, "statuses") ?? [], "statuses").find(
    (st) => str(st, "context") === GUARD_CONTEXT
  );
  if (server !== void 0 && str(server, "state") !== "success" && str(server, "state") !== "pending")
    refusals.push(`the server-side ${GUARD_CONTEXT} status refuses: ${optStr(server, "description") ?? "no description"}`);
  return { ok: refusals.length === 0, refusals, freeze, fixForward };
};
var guardHint = `the repository owner declares the PRs that may merge during a freeze in the ${FREEZE_VARIABLE} variable's "allow". Only when you are authorized to merge anyway, pass overrideGuard with the reason: it is recorded on the PR with your login`;
var enforceGuard = async (gh, full, number, headSha, overrideReason) => {
  const verdict = await evaluateGuard(gh, full, number, headSha);
  if (verdict.ok) return { refusals: [], overriddenBy: null, reason: null };
  const reason = overrideReason?.trim() ?? "";
  if (reason === "")
    throw new SurfaceError("forbidden", `merge guard refused #${number}: ${verdict.refusals.join(" | ")}`, guardHint);
  const by = str(await gh.rest("GET", "user"), "login");
  await gh.rest("POST", `repos/${full}/issues/${number}/comments`, {
    body: {
      body: [
        `Merge guard overridden by @${by}.`,
        `Reason: ${reason}`,
        "Refusals overridden:",
        ...verdict.refusals.map((x) => `- ${x}`)
      ].join("\n")
    }
  });
  return { refusals: verdict.refusals, overriddenBy: by, reason };
};
var guardOp = (gh) => op({
  description: `Would pr.merge's guard let this PR merge now? Reads the ${FREEZE_VARIABLE} freeze flag ({"allow":[numbers],"owner","reason","expires"}) and a server-side ${GUARD_CONTEXT} status on the PR head. While frozen, only a PR listed in allow may merge; a red default branch alone refuses nothing.`,
  input: s.object({ repo: repoField, number: numberField }),
  annotations: reads,
  run: async ({ repo, number }) => {
    const r = await gh.repo(repo);
    return { repo: r.full, number, ...await evaluateGuard(gh, r.full, number, void 0) };
  }
});

// packages/shared-skills/skills/github/scripts/src/merge.ts
var METHOD = { merge: "MERGE", squash: "SQUASH", rebase: "REBASE" };
var SETTING = {
  merge: "allow_merge_commit",
  squash: "allow_squash_merge",
  rebase: "allow_rebase_merge"
};
var requireFullSha = (field3, sha) => {
  if (sha !== void 0 && !/^[0-9a-f]{40}$/i.test(sha))
    throw new SurfaceError(
      "usage",
      `${field3} must be the full 40-character commit SHA, got "${sha}"`,
      "take headSha from pr view, or `git rev-parse HEAD` after your own push"
    );
};
var deleteHead = async (gh, r, head, headRepo) => {
  if (headRepo !== r.full) return false;
  await gh.rest(
    "DELETE",
    `repos/${r.full}/git/refs/heads/${head.split("/").map(enc).join("/")}`
  );
  return true;
};
var deleteAfterMerge = async (gh, r, pr) => {
  try {
    return { branchDeleted: await deleteHead(gh, r, pr.head, pr.headRepo) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const gone = error instanceof SurfaceError && (error.kind === "not_found" || /reference does not exist/i.test(error.message));
    return gone ? { branchDeleted: true } : { branchDeleted: false, branchDeleteError: message };
  }
};
var allowedMethods = async (gh, r) => {
  const settings2 = await gh.rest("GET", `repos/${r.full}`);
  return Object.keys(METHOD).filter(
    (m) => at(settings2, SETTING[m]) !== false
  );
};
var enableAuto = async (gh, id, how, headSha, subject, body2) => {
  try {
    await gh.graphql(
      "mutation($id:ID!,$m:PullRequestMergeMethod!,$oid:GitObjectID,$h:String,$b:String){enablePullRequestAutoMerge(input:{pullRequestId:$id,mergeMethod:$m,expectedHeadOid:$oid,commitHeadline:$h,commitBody:$b}){clientMutationId}}",
      {
        id,
        m: METHOD[how],
        oid: headSha ?? null,
        h: subject ?? null,
        b: body2 ?? null
      }
    );
    return "enabled";
  } catch (error) {
    if (!(error instanceof SurfaceError)) throw error;
    if (/clean status/i.test(error.message)) return "clean";
    if (/auto.?merge is not allowed|not allowed for this repository/i.test(error.message))
      throw new SurfaceError(
        "forbidden",
        error.message,
        "auto-merge is off for this repository: enable it with repo.edit({ allowAutoMerge: true }), or merge now without auto"
      );
    throw error;
  }
};
var mergeOp = (gh) => op({
  description: "Merge a PR now, or enable auto-merge. Pass matchHeadSha (the full SHA) so the merge refuses if the head moved since you verified it (kind conflict). Without method, the first method the repository allows (merge, squash, rebase). Before any merge or auto-merge the merge guard runs (see pr.guard): a frozen repository (MERGE_FREEZE) refuses with kind forbidden unless overrideGuard gives a reason, which is posted on the PR with your login. Calls the merge endpoint directly, so the token's own bypass rights apply: this is `gh pr merge --admin` as well as `gh pr merge --match-head-commit`. With auto, a PR that can already merge is merged now; deleteBranch does not apply to auto-merge (the repository's delete-branch-on-merge setting decides). Once merged it never throws: a failed branch delete comes back as branchDeleteError.",
  input: s.object({
    repo: repoField,
    number: numberField,
    method: s.optional(
      s.enum(["merge", "squash", "rebase"], {
        description: "Default: the first the repository allows of merge, squash, rebase."
      })
    ),
    matchHeadSha: s.optional(
      s.string({
        description: "Expected head commit SHA, all 40 characters; strongly recommended."
      })
    ),
    subject: s.optional(s.string()),
    body: s.optional(s.string()),
    auto: s.optional(
      s.boolean({ description: "Enable auto-merge instead of merging now." })
    ),
    deleteBranch: s.optional(
      s.boolean({
        description: "Delete the head branch after a merge (same-repo heads only)."
      })
    ),
    overrideGuard: s.optional(
      s.string({
        description: "Merge although the merge guard refuses; the reason is recorded on the PR with your login. Only when you are authorized to override a freeze."
      })
    )
  }),
  annotations: irreversible,
  run: async ({
    repo,
    number,
    method,
    matchHeadSha,
    subject,
    body: body2,
    auto,
    deleteBranch,
    overrideGuard
  }) => {
    requireFullSha("matchHeadSha", matchHeadSha);
    const r = await gh.repo(repo);
    const guard = await enforceGuard(gh, r.full, number, matchHeadSha, overrideGuard);
    const allowed = method === void 0 ? await allowedMethods(gh, r) : [];
    const how = method ?? allowed[0] ?? "merge";
    const pr = deleteBranch === true || auto === true ? await pullNodeId(gh, r.full, number) : void 0;
    let note;
    if (auto === true && pr !== void 0) {
      const outcome = await enableAuto(gh, pr.id, how, matchHeadSha, subject, body2);
      if (outcome === "enabled")
        return {
          repo: r.full,
          number,
          merged: false,
          autoMerge: true,
          method: how,
          sha: null,
          branchDeleted: false,
          guard,
          ...deleteBranch === true ? { note: "deleteBranch does not apply to auto-merge; the repository's delete-branch-on-merge setting decides" } : {}
        };
      note = "the PR could already merge, so it was merged now instead of enabling auto-merge";
    }
    const res = await gh.rest("PUT", `repos/${r.full}/pulls/${number}/merge`, {
      body: {
        merge_method: how,
        ...matchHeadSha === void 0 ? {} : { sha: matchHeadSha },
        ...subject === void 0 ? {} : { commit_title: subject },
        ...body2 === void 0 ? {} : { commit_message: body2 }
      }
    }).catch(async (error) => {
      if (error instanceof SurfaceError && error.kind === "conflict" && /not allowed/i.test(error.message)) {
        const can = method === void 0 ? allowed : await allowedMethods(gh, r);
        throw new SurfaceError(
          "conflict",
          error.message,
          `this repository allows: ${can.join(", ") || "no method this token can see"}; pass one as method`
        );
      }
      throw error;
    });
    if (at(res, "merged") !== true)
      throw new SurfaceError(
        "conflict",
        optStr(res, "message") ?? "not merged",
        "read `pr view` mergeState and checks"
      );
    const deleted = deleteBranch === true && pr !== void 0 ? await deleteAfterMerge(gh, r, pr) : { branchDeleted: false };
    return {
      repo: r.full,
      number,
      merged: true,
      autoMerge: false,
      method: how,
      sha: str(res, "sha"),
      ...deleted,
      guard,
      ...note === void 0 ? {} : { note }
    };
  }
});

// packages/shared-skills/skills/github/scripts/src/pulls-extra.ts
var PULL = `fragment P on PullRequest{number title url state isDraft headRefName author{login} updatedAt reviewDecision
mergeable @include(if:$conflicts) mergeStateStatus @include(if:$conflicts) commits(last:1){nodes{commit{statusCheckRollup{state}}}}}`;
var statusPull = (conflicts) => (p) => ({
  number: num(p, "number"),
  title: str(p, "title"),
  url: str(p, "url"),
  state: str(p, "state"),
  draft: bool(p, "isDraft"),
  head: str(p, "headRefName"),
  author: optStr(p, "author", "login"),
  updatedAt: str(p, "updatedAt"),
  checks: optStr(
    nodes(p, "commits")[0],
    "commit",
    "statusCheckRollup",
    "state"
  ),
  reviewDecision: optStr(p, "reviewDecision"),
  ...conflicts ? {
    mergeable: optStr(p, "mergeable"),
    mergeState: optStr(p, "mergeStateStatus")
  } : {}
});
var pullExtraOps = (gh) => ({
  ...lockOps(gh, "pr"),
  updateBranch: op({
    description: "Bring a PR branch up to date with its base by merging the base in, or with rebase by rebasing onto it; GitHub applies it asynchronously. With expectedHeadSha a moved head is refused. Replaces `gh pr update-branch`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      rebase: s.optional(s.boolean()),
      expectedHeadSha: s.optional(
        s.string({ description: "Refuse unless the PR head is this commit." })
      )
    }),
    annotations: writes,
    run: async ({ repo, number, rebase, expectedHeadSha }) => {
      requireFullSha("expectedHeadSha", expectedHeadSha);
      const r = await gh.repo(repo);
      const pr = await pullNodeId(gh, r.full, number);
      const method = rebase === true ? "REBASE" : "MERGE";
      await gh.graphql(
        `mutation($id:ID!,$method:PullRequestBranchUpdateMethod!,$sha:GitObjectID){updatePullRequestBranch(input:{pullRequestId:$id,updateMethod:$method,expectedHeadOid:$sha}){pullRequest{number}}}`,
        {
          id: pr.id,
          method,
          ...expectedHeadSha === void 0 ? {} : { sha: expectedHeadSha }
        }
      ).catch((error) => {
        if (error instanceof SurfaceError && error.message.includes("head sha didn't match"))
          throw new SurfaceError(
            "conflict",
            error.message,
            "the PR head moved; re-read pr view and pass the new head"
          );
        throw error;
      });
      return { repo: r.full, number, method: method.toLowerCase() };
    }
  }),
  revert: op({
    description: "Open a pull request that reverts a merged PR; returns the new PR's number and url. Replaces `gh pr revert`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      title: s.optional(s.string()),
      body: s.optional(s.string()),
      draft: s.optional(s.boolean())
    }),
    annotations: writes,
    run: async ({ repo, number, title, body: body2, draft }) => {
      const r = await gh.repo(repo);
      const pr = await pullNodeId(gh, r.full, number);
      const data = await gh.graphql(
        `mutation($id:ID!,$title:String,$body:String,$draft:Boolean){revertPullRequest(input:{pullRequestId:$id,title:$title,body:$body,draft:$draft}){revertPullRequest{number url}}}`,
        Object.fromEntries(
          Object.entries({ id: pr.id, title, body: body2, draft }).filter(
            ([, v]) => v !== void 0
          )
        )
      );
      const revert = at(data, "revertPullRequest", "revertPullRequest");
      return {
        repo: r.full,
        reverted: number,
        number: num(revert, "number"),
        url: str(revert, "url")
      };
    }
  }),
  status: op({
    description: "Open PRs in the repo created by the authenticated user or requesting their review, plus the newest PR for `branch` when given, each with checks rollup state, review decision, mergeability with `conflicts`, and the reasons it matched. Replaces `gh pr status`.",
    input: s.object({
      repo: repoField,
      branch: s.optional(
        s.string({
          description: "Head branch whose PR to include (the SDK does not read the local checkout)."
        })
      ),
      conflicts: s.optional(s.boolean()),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ repo, branch, conflicts, limit }) => {
      const r = await gh.repo(repo);
      const scope = `repo:${r.full} is:pr is:open`;
      const { data, user, hits, truncated } = await statusSearch(gh, {
        groups: {
          created: `${scope} author:@me`,
          reviewRequested: `${scope} review-requested:@me`
        },
        select: "...P",
        limit: limit ?? 30,
        declare: ",$conflicts:Boolean!,$owner:String!,$name:String!,$branch:String!,$hasBranch:Boolean!",
        extra: "branch:repository(owner:$owner,name:$name) @include(if:$hasBranch){pullRequests(headRefName:$branch,first:1,orderBy:{field:CREATED_AT,direction:DESC}){nodes{...P}}}",
        fragments: PULL,
        variables: {
          conflicts: conflicts === true,
          owner: r.owner,
          name: r.name,
          branch: branch ?? "",
          hasBranch: branch !== void 0
        }
      });
      const branchHits = nodes(data, "branch", "pullRequests").map((node) => ({
        reason: "branch",
        node
      }));
      return {
        repo: r.full,
        user,
        truncated,
        items: byNumber(
          [...branchHits, ...hits],
          statusPull(conflicts === true)
        )
      };
    }
  }),
  checkout: checkoutOp(gh)
});

// packages/shared-skills/skills/github/scripts/src/pulls-review.ts
var REVIEWS = `query($owner:String!,$name:String!,$number:Int!,$ra:String,$ta:String,$skipReviews:Boolean!,$skipThreads:Boolean!){repository(owner:$owner,name:$name){pullRequest(number:$number){
reviewDecision
reviews(first:100,after:$ra) @skip(if:$skipReviews){totalCount pageInfo{hasNextPage endCursor} nodes{id author{login} state body submittedAt url}}
reviewThreads(first:100,after:$ta) @skip(if:$skipThreads){totalCount pageInfo{hasNextPage endCursor} nodes{id path line startLine isOutdated isResolved resolvedBy{login}
comments(first:100){totalCount nodes{id author{login} body createdAt url}}}}}}}`;
var page = () => ({ nodes: [], total: 0, after: null, done: false });
var take = (p, conn, limit) => {
  p.nodes.push(...nodes(conn));
  p.total = optNum(conn, "totalCount") ?? p.nodes.length;
  p.after = at(conn, "pageInfo", "hasNextPage") === true ? optStr(conn, "pageInfo", "endCursor") : null;
  p.done = p.after === null || p.nodes.length >= limit;
};
var threadIdField = s.string({
  description: "Review thread id from `pr reviews` (threads[].id)."
});
var comment2 = (c) => ({
  id: str(c, "id"),
  author: optStr(c, "author", "login"),
  body: str(c, "body"),
  createdAt: str(c, "createdAt"),
  url: str(c, "url")
});
var pullReviewOps = (gh) => ({
  review: op({
    description: "Submit a review on a PR: approve, request changes or comment, optionally with comments on lines of the diff. `body` is required unless approving or sending line comments with a comment review. Replaces `gh pr review`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      event: s.enum(["approve", "request_changes", "comment"]),
      body: s.optional(s.string()),
      comments: s.optional(
        s.array(
          s.object({
            path: s.string(),
            line: s.integer({
              description: "Line in the file (the last one of a range)."
            }),
            startLine: s.optional(s.integer()),
            side: s.optional(
              s.enum(["LEFT", "RIGHT"], {
                description: "RIGHT (default) is the new version."
              })
            ),
            body: s.string()
          })
        )
      )
    }),
    annotations: writes,
    run: async ({ repo, number, event, body: body2, comments }) => {
      const lineComments = comments ?? [];
      const needsBody = event === "request_changes" || event === "comment" && lineComments.length === 0;
      if (needsBody && (body2 === void 0 || body2 === ""))
        throw new SurfaceError(
          "usage",
          `a ${event} review needs a body`,
          "pass body"
        );
      const r = await gh.repo(repo);
      const v = await gh.rest(
        "POST",
        `repos/${r.full}/pulls/${number}/reviews`,
        {
          body: {
            event: event.toUpperCase(),
            ...body2 === void 0 ? {} : { body: body2 },
            ...lineComments.length === 0 ? {} : {
              comments: lineComments.map((c) => ({
                path: c.path,
                line: c.line,
                side: c.side ?? "RIGHT",
                body: c.body,
                ...c.startLine === void 0 ? {} : { start_line: c.startLine }
              }))
            }
          }
        }
      );
      return {
        repo: r.full,
        number,
        id: num(v, "id"),
        state: str(v, "state"),
        url: str(v, "html_url")
      };
    }
  }),
  reviews: op({
    description: "A PR's reviews with their bodies, and its line-comment threads with path, line, resolved and outdated flags and their comments, paged up to limit each (default 1000). totals and truncated say whether anything was cut; a thread with more than 100 comments says so in commentsTruncated. `unresolvedOnly` keeps the threads still open. Replaces `gh pr view --json reviews` plus the review threads gh does not show.",
    input: s.object({
      repo: repoField,
      number: numberField,
      unresolvedOnly: s.optional(s.boolean()),
      limit: s.optional(
        s.integer({ description: "Most reviews and most threads to read (default 1000 each)." })
      )
    }),
    annotations: reads,
    run: async ({ repo, number, unresolvedOnly, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 1e3;
      const reviews = page();
      const threadPage = page();
      let pr;
      while (!reviews.done || !threadPage.done) {
        pr = at(
          await gh.graphql(REVIEWS, {
            owner: r.owner,
            name: r.name,
            number,
            ra: reviews.after,
            ta: threadPage.after,
            skipReviews: reviews.done,
            skipThreads: threadPage.done
          }),
          "repository",
          "pullRequest"
        );
        if (pr === null || pr === void 0)
          throw new SurfaceError("not_found", `no pull request #${number} in ${r.full}`, "check the number");
        if (!reviews.done) take(reviews, at(pr, "reviews"), max);
        if (!threadPage.done) take(threadPage, at(pr, "reviewThreads"), max);
      }
      const threads = threadPage.nodes.slice(0, max).map((t) => ({
        id: str(t, "id"),
        path: str(t, "path"),
        line: optNum(t, "line"),
        // GitHub reports a one-line thread with startLine equal to line; only a real range keeps it.
        startLine: optNum(t, "startLine") === optNum(t, "line") ? null : optNum(t, "startLine"),
        resolved: bool(t, "isResolved"),
        resolvedBy: optStr(t, "resolvedBy", "login"),
        outdated: bool(t, "isOutdated"),
        comments: nodes(t, "comments").map(comment2),
        commentsTruncated: (optNum(t, "comments", "totalCount") ?? 0) > nodes(t, "comments").length
      }));
      return {
        repo: r.full,
        number,
        reviewDecision: optStr(pr, "reviewDecision"),
        totals: { reviews: reviews.total, threads: threadPage.total },
        truncated: reviews.total > Math.min(reviews.nodes.length, max) || threadPage.total > Math.min(threadPage.nodes.length, max),
        reviews: reviews.nodes.slice(0, max).map((v) => ({
          id: str(v, "id"),
          author: optStr(v, "author", "login"),
          state: str(v, "state"),
          body: str(v, "body"),
          submittedAt: optStr(v, "submittedAt"),
          url: str(v, "url")
        })),
        threads: unresolvedOnly === true ? threads.filter((t) => !t.resolved) : threads
      };
    }
  }),
  replyToThread: op({
    description: "Reply inside a review thread (the line-comment conversation), for example to say what the fix was.",
    input: s.object({ threadId: threadIdField, body: s.string() }),
    annotations: writes,
    run: async ({ threadId, body: body2 }) => {
      const data = await gh.graphql(
        `mutation($id:ID!,$body:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:$id,body:$body}){comment{id author{login} body createdAt url}}}`,
        { id: threadId, body: body2 }
      );
      return {
        threadId,
        ...comment2(at(data, "addPullRequestReviewThreadReply", "comment"))
      };
    }
  }),
  resolveThread: op({
    description: "Mark a review thread resolved, or with undo reopen it. Resolve only after the reply or the fix it asks for is in.",
    input: s.object({
      threadId: threadIdField,
      undo: s.optional(s.boolean())
    }),
    annotations: writes,
    run: async ({ threadId, undo }) => {
      const field3 = undo === true ? "unresolveReviewThread" : "resolveReviewThread";
      const data = await gh.graphql(
        `mutation($id:ID!){${field3}(input:{threadId:$id}){thread{id isResolved}}}`,
        { id: threadId }
      );
      return { threadId, resolved: bool(data, field3, "thread", "isResolved") };
    }
  }),
  dismissReview: op({
    description: "Dismiss an approving or change-requesting review with a message, so it no longer counts toward the review decision.",
    input: s.object({
      reviewId: s.string({
        description: "Review id from `pr reviews` (reviews[].id)."
      }),
      message: s.string()
    }),
    annotations: writes,
    run: async ({ reviewId, message }) => {
      const data = await gh.graphql(
        `mutation($id:ID!,$message:String!){dismissPullRequestReview(input:{pullRequestReviewId:$id,message:$message}){pullRequestReview{id state}}}`,
        { id: reviewId, message }
      );
      return {
        reviewId,
        state: str(
          data,
          "dismissPullRequestReview",
          "pullRequestReview",
          "state"
        )
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/pulls-write.ts
var created = (p) => ({
  number: num(p, "number"),
  url: str(p, "html_url"),
  state: str(p, "state"),
  draft: bool(p, "draft")
});
var pullWriteOps = (gh) => ({
  create: op({
    description: "Open a pull request. `base` defaults to the repo's default branch. Once the PR exists the call does not throw: a label or reviewer step that fails comes back in warnings, so retrying never meets 'a pull request already exists'. Replaces `gh pr create`.",
    input: s.object({
      repo: repoField,
      title: s.string(),
      head: s.string({
        description: "Branch with the changes (owner:branch for a fork)."
      }),
      base: s.optional(s.string()),
      body: s.optional(s.string()),
      draft: s.optional(s.boolean()),
      labels: s.optional(s.array(s.string())),
      reviewers: s.optional(s.array(s.string()))
    }),
    annotations: writes,
    run: async ({
      repo,
      title,
      head,
      base: base2,
      body: body2,
      draft,
      labels,
      reviewers
    }) => {
      const r = await gh.repo(repo);
      const target3 = base2 ?? str(await gh.rest("GET", `repos/${r.full}`), "default_branch");
      const p = await gh.rest("POST", `repos/${r.full}/pulls`, {
        body: {
          title,
          head,
          base: target3,
          body: body2 ?? "",
          draft: draft ?? false
        }
      });
      const number = num(p, "number");
      const warnings = [];
      const step = async (what, run) => {
        try {
          await run();
        } catch (error) {
          warnings.push(
            `${what}: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      };
      if (labels?.length)
        await step(
          "labels",
          () => editLabels(gh, r.full, number, labels, [])
        );
      if (reviewers?.length)
        await step(
          "reviewers",
          () => gh.rest(
            "POST",
            `repos/${r.full}/pulls/${number}/requested_reviewers`,
            { body: { reviewers } }
          )
        );
      return { repo: r.full, ...created(p), base: target3, warnings };
    }
  }),
  edit: op({
    description: "Change a PR's title, body, base, open/closed state, milestone (null clears it) or whether maintainers can push to a fork's head; add or remove labels, reviewers (users or teams) and assignees. Replaces `gh pr edit` / `gh pr reopen`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      title: s.optional(s.string()),
      body: s.optional(s.string()),
      base: s.optional(s.string()),
      state: s.optional(s.enum(["open", "closed"])),
      addLabels: s.optional(s.array(s.string())),
      removeLabels: s.optional(s.array(s.string())),
      addReviewers: s.optional(s.array(s.string())),
      removeReviewers: s.optional(s.array(s.string())),
      addTeamReviewers: s.optional(s.array(s.string({ description: "Team slug." }))),
      removeTeamReviewers: s.optional(s.array(s.string())),
      addAssignees: s.optional(s.array(s.string())),
      removeAssignees: s.optional(s.array(s.string())),
      milestone: s.optional(s.json({ type: ["integer", "null"], description: "Milestone number; null removes it." })),
      maintainerCanModify: s.optional(s.boolean())
    }),
    annotations: writes,
    run: async ({
      repo,
      number,
      title,
      body: body2,
      base: base2,
      state,
      addLabels,
      removeLabels,
      addReviewers,
      removeReviewers,
      addTeamReviewers,
      removeTeamReviewers,
      addAssignees,
      removeAssignees,
      milestone: milestone2,
      maintainerCanModify
    }) => {
      const r = await gh.repo(repo);
      const patch = Object.fromEntries(
        Object.entries({ title, body: body2, base: base2, state, maintainer_can_modify: maintainerCanModify }).filter(
          ([, v]) => v !== void 0
        )
      );
      if (milestone2 !== void 0)
        await gh.rest("PATCH", `repos/${r.full}/issues/${number}`, { body: { milestone: milestone2 } });
      const p = Object.keys(patch).length > 0 ? await gh.rest("PATCH", `repos/${r.full}/pulls/${number}`, {
        body: patch
      }) : await gh.rest("GET", `repos/${r.full}/pulls/${number}`);
      const labels = await editLabels(
        gh,
        r.full,
        number,
        addLabels ?? [],
        removeLabels ?? []
      );
      const reviewers = `repos/${r.full}/pulls/${number}/requested_reviewers`;
      if (addReviewers?.length || addTeamReviewers?.length)
        await gh.rest("POST", reviewers, { body: { reviewers: addReviewers ?? [], team_reviewers: addTeamReviewers ?? [] } });
      if (removeReviewers?.length || removeTeamReviewers?.length)
        await gh.rest("DELETE", reviewers, { body: { reviewers: removeReviewers ?? [], team_reviewers: removeTeamReviewers ?? [] } });
      const assignees = `repos/${r.full}/issues/${number}/assignees`;
      if (addAssignees?.length) await gh.rest("POST", assignees, { body: { assignees: addAssignees } });
      if (removeAssignees?.length) await gh.rest("DELETE", assignees, { body: { assignees: removeAssignees } });
      return {
        repo: r.full,
        ...created(p),
        ...labels === void 0 ? {} : { labels }
      };
    }
  }),
  comment: commentOp(
    gh,
    "Add a conversation comment to a PR, or edit one of yours by id. Replaces `gh pr comment`."
  ),
  merge: mergeOp(gh),
  guard: guardOp(gh),
  ready: op({
    description: "Mark a draft PR ready for review, or with undo turn it back into a draft. Replaces `gh pr ready [--undo]`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      undo: s.optional(s.boolean())
    }),
    annotations: { ...writes, idempotent: true },
    run: async ({ repo, number, undo }) => {
      const r = await gh.repo(repo);
      const pr = await pullNodeId(gh, r.full, number);
      const mutation = undo === true ? "convertPullRequestToDraft" : "markPullRequestReadyForReview";
      const data = await gh.graphql(
        `mutation($id:ID!){${mutation}(input:{pullRequestId:$id}){pullRequest{isDraft}}}`,
        { id: pr.id }
      );
      return {
        repo: r.full,
        number,
        draft: at(data, mutation, "pullRequest", "isDraft") === true
      };
    }
  }),
  close: op({
    description: "Close a PR without merging, optionally leaving a comment first and deleting its same-repo head branch. Replaces `gh pr close`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      comment: s.optional(s.string()),
      deleteBranch: s.optional(s.boolean())
    }),
    annotations: irreversible,
    run: async ({ repo, number, comment: comment3, deleteBranch }) => {
      const r = await gh.repo(repo);
      if (comment3 !== void 0)
        await gh.rest("POST", `repos/${r.full}/issues/${number}/comments`, {
          body: { body: comment3 }
        });
      const p = await gh.rest("PATCH", `repos/${r.full}/pulls/${number}`, {
        body: { state: "closed" }
      });
      const branchDeleted = deleteBranch === true ? await deleteHead(
        gh,
        r,
        str(p, "head", "ref"),
        optStr(p, "head", "repo", "full_name")
      ) : false;
      return { repo: r.full, ...created(p), branchDeleted };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/pr-attach.ts
import { createHash as createHash2 } from "node:crypto";
import { basename as basename2 } from "node:path";
var MAX_FILES = 10;
var MAX_FILE_BYTES = 10 * 1024 * 1024;
var MAX_TOTAL_BYTES = 25 * 1024 * 1024;
var SIGNATURES = [
  { kind: "png", bytes: [137, 80, 78, 71, 13, 10, 26, 10] },
  { kind: "jpeg", bytes: [255, 216, 255] },
  { kind: "gif", bytes: [71, 73, 70, 56] },
  { kind: "webp", bytes: [82, 73, 70, 70] }
];
var imageKind = (bytes) => SIGNATURES.find(
  (sig) => sig.bytes.every((b, i) => bytes[i] === b) && (sig.kind !== "webp" || new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP")
)?.kind;
var refused = (message, hint) => new SurfaceError("usage", message, hint);
var readImages = async (files) => {
  if (files.length === 0 || files.length > MAX_FILES)
    throw refused(`attach takes 1 to ${MAX_FILES} images, got ${files.length}`, "split the images across calls");
  const images = [];
  let total = 0;
  for (const f of files) {
    const file = Bun.file(f.path);
    if (!await file.exists()) throw refused(`no such file: ${f.path}`, "pass paths to existing local images");
    const bytes = await file.bytes();
    if (bytes.byteLength > MAX_FILE_BYTES)
      throw refused(`${f.path} is ${bytes.byteLength} bytes; the limit is ${MAX_FILE_BYTES}`, "downscale or crop it");
    if (imageKind(bytes) === void 0)
      throw refused(`${f.path} is not a PNG, JPEG, GIF or WebP image`, "attach only screenshots or other images");
    total += bytes.byteLength;
    images.push({ name: basename2(f.path), alt: f.alt ?? basename2(f.path), bytes });
  }
  if (total > MAX_TOTAL_BYTES)
    throw refused(`the images total ${total} bytes; the limit is ${MAX_TOTAL_BYTES}`, "split the images across calls");
  return images;
};
var assetPath = (pr, image) => `pr-${pr}/${createHash2("sha256").update(image.bytes).digest("hex").slice(0, 12)}-${image.name.replace(/[^\w.-]/g, "_")}`;
var currentHead = async (gh, full, ref) => {
  try {
    return str(await gh.rest("GET", `repos/${full}/git/ref/${ref.slice("refs/".length).split("/").map(enc).join("/")}`), "object", "sha");
  } catch (error) {
    if (error instanceof SurfaceError && error.kind === "not_found") return void 0;
    throw error;
  }
};
var prAttachOps = (gh) => ({
  attach: op({
    description: "Attach local images (PNG, JPEG, GIF, WebP; up to 10 files, 10 MiB each, 25 MiB together) to a pull request without a browser: they are committed to an assets ref outside every branch (default refs/pr-assets/<number>) and returned as Markdown that embeds each by its commit-pinned URL. appendToBody adds that Markdown to the PR body. Readers need read access to the repository to see the images.",
    input: s.object({
      repo: repoField,
      number: s.number({ description: "Pull request number." }),
      files: s.array(
        s.object({
          path: s.string({ description: "Local image file." }),
          alt: s.optional(s.string({ description: "Alt text (default: the file name)." }))
        })
      ),
      ref: s.optional(s.string({ description: "Assets ref, e.g. refs/pr-assets/12 (default)." })),
      appendToBody: s.optional(s.boolean({ description: "Append the Markdown to the PR body (default false)." }))
    }),
    annotations: writes,
    run: async ({ repo, number, files, ref, appendToBody }) => {
      const assetsRef = ref ?? `refs/pr-assets/${number}`;
      if (!/^refs\/[\w.-]+\/[\w./-]+$/.test(assetsRef) || assetsRef.startsWith("refs/heads/") || assetsRef.startsWith("refs/tags/"))
        throw refused(`ref must be a refs/<namespace>/<name> ref outside branches and tags, got ${assetsRef}`, "omit ref to use refs/pr-assets/<number>");
      const images = await readImages(files);
      const r = await gh.repo(repo);
      const pull = await gh.rest("GET", `repos/${r.full}/pulls/${number}`);
      const parent = await currentHead(gh, r.full, assetsRef);
      const baseTree = parent === void 0 ? void 0 : str(await gh.rest("GET", `repos/${r.full}/git/commits/${parent}`), "tree", "sha");
      const uploaded = [];
      for (const image of images) {
        const blob = await gh.rest("POST", `repos/${r.full}/git/blobs`, {
          body: { content: Buffer.from(image.bytes).toString("base64"), encoding: "base64" }
        });
        uploaded.push({ image, path: assetPath(number, image), sha: str(blob, "sha") });
      }
      const tree = await gh.rest("POST", `repos/${r.full}/git/trees`, {
        body: {
          tree: uploaded.map((u) => ({ path: u.path, mode: "100644", type: "blob", sha: u.sha })),
          ...baseTree === void 0 ? {} : { base_tree: baseTree }
        }
      });
      const commit = str(
        await gh.rest("POST", `repos/${r.full}/git/commits`, {
          body: { message: `PR #${number} evidence: ${images.map((i) => i.name).join(", ")}`, tree: str(tree, "sha"), parents: parent === void 0 ? [] : [parent] }
        }),
        "sha"
      );
      if (parent === void 0) await gh.rest("POST", `repos/${r.full}/git/refs`, { body: { ref: assetsRef, sha: commit } });
      else await gh.rest("PATCH", `repos/${r.full}/git/refs/${assetsRef.slice("refs/".length)}`, { body: { sha: commit, force: false } });
      const assets = uploaded.map(({ image, path }) => {
        const url = `https://github.com/${r.full}/raw/${commit}/${path}`;
        return { name: image.name, url, markdown: `![${image.alt.replace(/[[\]]/g, "")}](${url})` };
      });
      const markdown = assets.map((a) => a.markdown).join("\n\n");
      if (appendToBody === true) {
        const body2 = optStr(pull, "body") ?? "";
        await gh.rest("PATCH", `repos/${r.full}/pulls/${number}`, { body: { body: body2 === "" ? markdown : `${body2}

${markdown}` } });
      }
      return { repo: r.full, number, ref: assetsRef, commit, assets, markdown, appendedToBody: appendToBody === true };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/raw.ts
var withQuery = (path, query) => query === void 0 ? path : `${path}?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString()}`;
var isDownloadRedirect = (error) => error instanceof SurfaceError && error.kind === "http" && / 30[1278]: /.test(error.message);
var wrappedKey = async (gh, path, req) => {
  const first = await gh.rest("GET", path, {
    ...req,
    query: { ...req.query, per_page: 1 }
  });
  if (Array.isArray(first) || !isObj(first)) return void 0;
  const arrays = Object.keys(first).filter((k) => Array.isArray(first[k]));
  if (arrays.length === 1) return arrays[0];
  throw new SurfaceError(
    "usage",
    `${path} returns an object, not a list${arrays.length > 1 ? ` (array fields: ${arrays.join(", ")})` : ""}`,
    arrays.length > 1 ? "pass key with the field to page through" : "call it without paginate"
  );
};
var bucket = (x) => ({
  limit: num(x, "limit"),
  remaining: num(x, "remaining"),
  used: num(x, "used"),
  resetsAt: new Date(num(x, "reset") * 1e3).toISOString()
});
var rawOps = (gh) => ({
  rest: op({
    description: "Any REST call for what the typed operations do not cover. Path is relative to api.github.com (repos/o/n/...); query values may be strings, numbers or booleans. `paginate` follows Link headers up to limit and returns { items, key, truncated }; for a wrapped page ({ total_count, workflow_runs: [...] }) the list is the one array field unless `key` names it. A GET that GitHub answers with a redirect to a download (job log, artifact zip, tarball) is followed without the token: the text comes back as { text }, or the bytes are written to `output` and { file, bytes } returned. Replaces `gh api`.",
    input: s.object({
      path: s.string(),
      method: s.optional(s.enum(["GET", "POST", "PATCH", "PUT", "DELETE"])),
      query: s.optional(
        s.record(
          s.json({
            type: ["string", "number", "boolean"]
          })
        )
      ),
      body: s.optional(s.unknown({ description: "JSON request body." })),
      accept: s.optional(s.string()),
      paginate: s.optional(s.boolean()),
      key: s.optional(s.string()),
      limit: s.optional(
        s.integer({ description: "Max items when paginating (default 1000)." })
      ),
      output: s.optional(
        s.string({
          description: "File to write a download to (a redirect to blob storage, or a non-JSON body), instead of returning it."
        })
      )
    }),
    annotations: { destructive: true, openWorld: true },
    run: async ({
      path,
      method,
      query,
      body: body2,
      accept,
      paginate,
      key,
      limit,
      output
    }) => {
      const verb = method ?? "GET";
      const req = {
        ...query === void 0 ? {} : { query },
        ...body2 === void 0 ? {} : { body: body2 },
        ...accept === void 0 ? {} : { accept }
      };
      if (verb === "GET" && output !== void 0) {
        const bytes = await gh.bytes(withQuery(path, query), accept);
        await Bun.write(output, bytes);
        return { file: output, bytes: bytes.length };
      }
      if (paginate === true && verb === "GET") {
        const max = limit ?? 1e3;
        const listKey = key ?? await wrappedKey(gh, path, req);
        const items = await gh.list(path, max + 1, {
          ...req,
          ...listKey === void 0 ? {} : { key: listKey }
        });
        return {
          items: items.slice(0, max),
          ...listKey === void 0 ? {} : { key: listKey },
          truncated: items.length > max
        };
      }
      try {
        return await gh.rest(verb, path, req);
      } catch (error) {
        if (verb !== "GET" || !isDownloadRedirect(error)) throw error;
        return { text: await gh.logs(withQuery(path, query)) };
      }
    }
  }),
  graphql: op({
    description: "Any GraphQL query or mutation; returns `data`. Errors come back as kinds (not_found, forbidden, graphql) naming the path of the field that failed. With partial: true the answer is { data, errors } and field errors do not throw, so the fields the token can read are kept. Replaces `gh api graphql`.",
    input: s.object({
      query: s.string(),
      variables: s.optional(s.record(s.unknown())),
      partial: s.optional(
        s.boolean({
          description: "Return { data, errors } instead of throwing on field errors (default false)."
        })
      )
    }),
    annotations: { destructive: true, openWorld: true },
    run: ({ query, variables, partial }) => partial === true ? gh.graphqlPartial(query, variables ?? {}) : gh.graphql(query, variables ?? {})
  }),
  rate: op({
    description: "Remaining quota for core REST, GraphQL and search, with reset times. Replaces `gh api rate_limit`.",
    input: s.object({}),
    annotations: reads,
    run: async () => {
      const res = at(await gh.rest("GET", "rate_limit"), "resources");
      return Object.fromEntries(
        ["core", "graphql", "search", "code_search"].flatMap(
          (k) => isObj(at(res, k)) ? [[k, bucket(at(res, k))]] : []
        )
      );
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/issue-activity.ts
var target2 = (full, number, commentId) => {
  if (commentId !== void 0) return `repos/${full}/issues/comments/${commentId}/reactions`;
  if (number !== void 0) return `repos/${full}/issues/${number}/reactions`;
  throw new SurfaceError("usage", "pass number (the issue or PR) or commentId", "one of the two names what to react to");
};
var CONTENT = ["+1", "-1", "laugh", "confused", "heart", "hooray", "rocket", "eyes"];
var issueActivityOps = (gh) => ({
  react: op({
    description: "Add a reaction to an issue or PR, or to one of its comments (commentId). Returns the reaction id; adding the same reaction twice returns the existing one. Replaces `gh api .../reactions`.",
    input: s.object({
      repo: repoField,
      number: s.optional(numberField),
      commentId: s.optional(s.integer({ description: "Conversation comment id instead of the issue itself." })),
      content: s.enum(CONTENT)
    }),
    annotations: writes,
    run: async ({ repo, number, commentId, content }) => {
      const r = await gh.repo(repo);
      const path = target2(r.full, number, commentId);
      const x = await gh.rest("POST", path, { body: { content } });
      return { repo: r.full, id: num(x, "id"), content: str(x, "content") };
    }
  }),
  reactions: op({
    description: "Reactions on an issue or PR (or one comment with commentId), with who reacted.",
    input: s.object({
      repo: repoField,
      number: s.optional(numberField),
      commentId: s.optional(s.integer()),
      limit: limitField(100)
    }),
    annotations: reads,
    run: async ({ repo, number, commentId, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 100;
      const path = target2(r.full, number, commentId);
      const raw = await gh.list(path, max + 1);
      return {
        repo: r.full,
        items: raw.slice(0, max).map((x) => ({ id: num(x, "id"), content: str(x, "content"), user: optStr(x, "user", "login") })),
        truncated: raw.length > max
      };
    }
  }),
  timeline: op({
    description: "The timeline of an issue or PR in order: each event with its type (labeled, assigned, cross-referenced, committed, reviewed, merged, closed ...), actor, time and the label, assignee, commit or source it names. Replaces `gh api .../issues/{n}/timeline`.",
    input: s.object({ repo: repoField, number: numberField, limit: limitField(300) }),
    annotations: reads,
    run: async ({ repo, number, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 300;
      const raw = await gh.list(`repos/${r.full}/issues/${number}/timeline`, max + 1);
      return {
        repo: r.full,
        number,
        items: raw.slice(0, max).map((e) => ({
          event: optStr(e, "event") ?? "unknown",
          actor: optStr(e, "actor", "login") ?? optStr(e, "user", "login") ?? optStr(e, "author", "name"),
          at: optStr(e, "created_at") ?? optStr(e, "submitted_at") ?? optStr(e, "committer", "date"),
          label: optStr(e, "label", "name"),
          assignee: optStr(e, "assignee", "login"),
          commit: optStr(e, "commit_id") ?? optStr(e, "sha"),
          source: optNum(e, "source", "issue", "number"),
          state: optStr(e, "state")
        })),
        truncated: raw.length > max
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/notifications.ts
var threadField = s.string({ description: "Notification thread id (items[].id)." });
var notificationOps = (gh) => ({
  list: op({
    description: "Notifications of the token's user, unread only unless all is set, optionally for one repo or since a time: id, reason, unread, the subject (type, title, url) and the repo. Replaces `gh api notifications`.",
    input: s.object({
      all: s.optional(s.boolean({ description: "Include read notifications." })),
      participating: s.optional(s.boolean({ description: "Only where the user participates or is mentioned." })),
      repo: s.optional(s.string({ description: "owner/name to narrow to." })),
      since: s.optional(s.string({ description: "ISO 8601 timestamp." })),
      limit: limitField(50)
    }),
    annotations: reads,
    run: async ({ all, participating, repo, since, limit }) => {
      const max = limit ?? 50;
      const raw = await gh.list(repo === void 0 ? "notifications" : `repos/${repo}/notifications`, max + 1, {
        query: { all, participating, since }
      });
      return {
        items: raw.slice(0, max).map((n) => ({
          id: str(n, "id"),
          reason: str(n, "reason"),
          unread: bool(n, "unread"),
          updatedAt: optStr(n, "updated_at"),
          repo: str(n, "repository", "full_name"),
          type: str(n, "subject", "type"),
          title: str(n, "subject", "title"),
          url: optStr(n, "subject", "url")
        })),
        truncated: raw.length > max
      };
    }
  }),
  read: op({
    description: "Mark one notification thread read, or every notification (lastReadAt or now) when no thread is given. Replaces `gh api -X PATCH notifications/threads/{id}`.",
    input: s.object({
      thread: s.optional(threadField),
      lastReadAt: s.optional(s.string({ description: "Mark everything before this ISO time read." }))
    }),
    annotations: writes,
    run: async ({ thread, lastReadAt }) => {
      if (thread !== void 0) await gh.rest("PATCH", `notifications/threads/${thread}`);
      else await gh.rest("PUT", "notifications", { body: lastReadAt === void 0 ? {} : { last_read_at: lastReadAt } });
      return { read: thread ?? "all" };
    }
  }),
  done: op({
    description: "Mark a notification thread done, so it leaves the inbox. Replaces `gh api -X DELETE notifications/threads/{id}`.",
    input: s.object({ thread: threadField }),
    annotations: writes,
    run: async ({ thread }) => {
      await gh.rest("DELETE", `notifications/threads/${thread}`);
      return { done: thread };
    }
  }),
  subscribe: op({
    description: "Subscribe to a notification thread, mute it (ignored: true), or with unsubscribe remove the subscription. Replaces `gh api notifications/threads/{id}/subscription`.",
    input: s.object({
      thread: threadField,
      ignored: s.optional(s.boolean()),
      unsubscribe: s.optional(s.boolean())
    }),
    annotations: writes,
    run: async ({ thread, ignored, unsubscribe }) => {
      if (unsubscribe === true) {
        await gh.rest("DELETE", `notifications/threads/${thread}/subscription`);
        return { thread, subscribed: false, ignored: false };
      }
      const res = await gh.rest("PUT", `notifications/threads/${thread}/subscription`, { body: { ignored: ignored ?? false } });
      return { thread, subscribed: bool(res, "subscribed"), ignored: bool(res, "ignored") };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/release-extras.ts
var releaseExtraOps = (gh) => ({
  get: op({
    description: "One release by its id (drafts included), with asset ids. Replaces `gh api .../releases/{id}`.",
    input: s.object({ repo: repoField, id: s.integer({ description: "Release id." }) }),
    annotations: reads,
    run: async ({ repo, id }) => {
      const r = await gh.repo(repo);
      const x = await gh.rest("GET", `repos/${r.full}/releases/${id}`);
      return {
        repo: r.full,
        id: num(x, "id"),
        tag: str(x, "tag_name"),
        name: optStr(x, "name"),
        draft: bool(x, "draft"),
        prerelease: bool(x, "prerelease"),
        url: str(x, "html_url"),
        body: optStr(x, "body") ?? "",
        assets: arr(at(x, "assets") ?? [], "assets").map((a) => ({ id: num(a, "id"), name: str(a, "name"), bytes: num(a, "size") }))
      };
    }
  }),
  notes: op({
    description: "Release notes GitHub would generate for a tag (since previousTag, or the last release), without creating anything: name and markdown body. Replaces `gh api .../releases/generate-notes`.",
    input: s.object({
      repo: repoField,
      tag: s.string({ description: "Tag the notes are for (need not exist yet)." }),
      previousTag: s.optional(s.string()),
      target: s.optional(s.string({ description: "Branch or SHA the tag would be created from." }))
    }),
    annotations: reads,
    run: async ({ repo, tag, previousTag, target: target3 }) => {
      const r = await gh.repo(repo);
      const g = await gh.rest("POST", `repos/${r.full}/releases/generate-notes`, {
        body: {
          tag_name: tag,
          ...previousTag === void 0 ? {} : { previous_tag_name: previousTag },
          ...target3 === void 0 ? {} : { target_commitish: target3 }
        }
      });
      return { repo: r.full, tag, name: str(g, "name"), body: str(g, "body") };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/repo-people.ts
var listed = async (gh, path, limit, query = {}) => {
  const max = limit ?? 100;
  const raw = await gh.list(path, max + 1, { query });
  return { raw: raw.slice(0, max), truncated: raw.length > max };
};
var login2 = (u) => str(u, "login");
var apiPermission = (permission) => permission === "read" ? "pull" : permission === "write" ? "push" : permission;
var invitation = (x) => ({
  id: num(x, "id"),
  user: optStr(x, "invitee", "login"),
  permission: optStr(x, "permissions"),
  createdAt: optStr(x, "created_at"),
  expired: at(x, "expired") === true
});
var repoPeopleOps = (gh) => ({
  collaborators: op({
    description: "Collaborators of a repository with their role (admin, maintain, write, triage, read); affiliation outside lists only outside collaborators. Replaces `gh api .../collaborators`.",
    input: s.object({
      repo: repoField,
      affiliation: s.optional(s.enum(["all", "direct", "outside"])),
      limit: limitField(100)
    }),
    annotations: reads,
    run: async ({ repo, affiliation, limit }) => {
      const r = await gh.repo(repo);
      const { raw, truncated } = await listed(gh, `repos/${r.full}/collaborators`, limit, { affiliation });
      return {
        repo: r.full,
        items: raw.map((u) => ({ login: login2(u), role: optStr(u, "role_name") })),
        truncated
      };
    }
  }),
  permission: op({
    description: "One user's permission on a repository: admin, maintain, write, triage, read or none. Replaces `gh api .../collaborators/{user}/permission`.",
    input: s.object({ repo: repoField, user: s.string() }),
    annotations: reads,
    run: async ({ repo, user }) => {
      const r = await gh.repo(repo);
      const p = await gh.rest("GET", `repos/${r.full}/collaborators/${enc(user)}/permission`);
      return { repo: r.full, user, permission: str(p, "permission"), role: optStr(p, "role_name") };
    }
  }),
  addCollaborator: op({
    description: "Give a user access to a repository. GitHub sends an invitation (status invited, with its id) unless it can grant the access at once (status active), e.g. for an existing collaborator. GitHub applies `permission` on organization repositories only. Replaces `gh api -X PUT .../collaborators/{user}`.",
    input: s.object({
      repo: repoField,
      user: s.string(),
      permission: s.optional(
        s.string({ description: "pull, triage, push, maintain, admin or a custom role; read and write mean pull and push." })
      )
    }),
    annotations: writes,
    run: async ({ repo, user, permission }) => {
      const r = await gh.repo(repo);
      const grant = apiPermission(permission);
      const x = await gh.rest(
        "PUT",
        `repos/${r.full}/collaborators/${enc(user)}`,
        grant === void 0 ? {} : { body: { permission: grant } }
      );
      const id = optNum(x, "id");
      return id === null ? { repo: r.full, user, status: "active" } : { repo: r.full, user, status: "invited", invitation: id, permission: optStr(x, "permissions") };
    }
  }),
  removeCollaborator: op({
    description: "Take a collaborator's access to a repository away. Replaces `gh api -X DELETE .../collaborators/{user}`.",
    input: s.object({ repo: repoField, user: s.string() }),
    annotations: irreversible,
    run: async ({ repo, user }) => {
      const r = await gh.repo(repo);
      await gh.rest("DELETE", `repos/${r.full}/collaborators/${enc(user)}`);
      return { repo: r.full, user, removed: true };
    }
  }),
  invitations: op({
    description: "Pending invitations to a repository: who, with which permission and whether it expired. Once a user accepts, or GitHub granted the access at once, they are in `collaborators` and not here. Replaces `gh api .../invitations`.",
    input: s.object({ repo: repoField, limit: limitField(100) }),
    annotations: reads,
    run: async ({ repo, limit }) => {
      const r = await gh.repo(repo);
      const { raw, truncated } = await listed(gh, `repos/${r.full}/invitations`, limit);
      return { repo: r.full, items: raw.map(invitation), truncated };
    }
  })
});
var orgPeopleOps = (gh) => ({
  members: op({
    description: "Members of an organization, optionally only admins. Replaces `gh api orgs/{org}/members`.",
    input: s.object({ org: s.string(), role: s.optional(s.enum(["all", "admin", "member"])), limit: limitField(100) }),
    annotations: reads,
    run: async ({ org, role, limit }) => {
      const { raw, truncated } = await listed(gh, `orgs/${enc(org)}/members`, limit, { role });
      return { org, items: raw.map(login2), truncated };
    }
  }),
  teams: op({
    description: "Teams of an organization with slug, name and privacy. Replaces `gh api orgs/{org}/teams`.",
    input: s.object({ org: s.string(), limit: limitField(100) }),
    annotations: reads,
    run: async ({ org, limit }) => {
      const { raw, truncated } = await listed(gh, `orgs/${enc(org)}/teams`, limit);
      return {
        org,
        items: raw.map((t) => ({ slug: str(t, "slug"), name: str(t, "name"), privacy: optStr(t, "privacy") })),
        truncated
      };
    }
  }),
  teamMembers: op({
    description: "Members of one team (by slug). Replaces `gh api orgs/{org}/teams/{slug}/members`.",
    input: s.object({ org: s.string(), team: s.string({ description: "Team slug." }), limit: limitField(100) }),
    annotations: reads,
    run: async ({ org, team, limit }) => {
      const { raw, truncated } = await listed(gh, `orgs/${enc(org)}/teams/${enc(team)}/members`, limit);
      return { org, team, items: raw.map(login2), truncated };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/repo-tree.ts
var repoTreeOps = (gh) => ({
  tree: op({
    description: "Every file and directory of a ref (default branch when omitted) in one request, recursive by default; path keeps only entries under it. truncated is GitHub's flag for trees over its limit (then read directories with repo.readDir). Replaces `gh api .../git/trees/{ref}?recursive=1`.",
    input: s.object({
      repo: repoField,
      ref: s.optional(s.string({ description: "Branch, tag or commit SHA." })),
      path: s.optional(s.string({ description: "Only entries under this directory." })),
      recursive: s.optional(s.boolean({ description: "Default true." }))
    }),
    annotations: reads,
    run: async ({ repo, ref, path, recursive }) => {
      const r = await gh.repo(repo);
      const target3 = ref ?? str(await gh.rest("GET", `repos/${r.full}`), "default_branch");
      const t = await gh.rest("GET", `repos/${r.full}/git/trees/${enc(target3)}`, {
        query: recursive === false ? {} : { recursive: 1 }
      });
      const prefix = path === void 0 ? "" : `${path.replace(/\/+$/, "")}/`;
      return {
        repo: r.full,
        ref: target3,
        sha: str(t, "sha"),
        truncated: at(t, "truncated") === true,
        items: arr(at(t, "tree"), "tree").map((e) => ({
          path: str(e, "path"),
          type: str(e, "type"),
          sha: str(e, "sha"),
          bytes: optNum(e, "size")
        })).filter((e) => prefix === "" || e.path.startsWith(prefix))
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/run-extras.ts
var runIdField4 = s.integer({ description: "Workflow run id (the number in .../actions/runs/<id>)." });
var runExtraOps = (gh) => ({
  attempt: op({
    description: "One attempt of a run (1 is the first; run.view shows the latest): its status, conclusion and timing. Replaces `gh run view --attempt`.",
    input: s.object({ repo: repoField, runId: runIdField4, attempt: s.integer() }),
    annotations: reads,
    run: async ({ repo, runId, attempt }) => {
      const r = await gh.repo(repo);
      return {
        repo: r.full,
        ...runSummary(await gh.rest("GET", `repos/${r.full}/actions/runs/${runId}/attempts/${attempt}`))
      };
    }
  }),
  usage: op({
    description: "How long a run took: total run duration and billable minutes per runner OS. Replaces `gh api .../actions/runs/{id}/timing`.",
    input: s.object({ repo: repoField, runId: runIdField4 }),
    annotations: reads,
    run: async ({ repo, runId }) => {
      const r = await gh.repo(repo);
      const t = await gh.rest("GET", `repos/${r.full}/actions/runs/${runId}/timing`);
      const billable = at(t, "billable");
      return {
        repo: r.full,
        runId,
        durationMs: optNum(t, "run_duration_ms"),
        billableMs: Object.fromEntries(
          Object.entries(typeof billable === "object" && billable !== null ? billable : {}).map(([os, v]) => [
            os,
            optNum(v, "total_ms") ?? 0
          ])
        )
      };
    }
  }),
  artifacts: op({
    description: "A run's artifacts without downloading them: id, name, size, expired, created and expiry times. run.download fetches them. Replaces `gh api .../actions/runs/{id}/artifacts`.",
    input: s.object({ repo: repoField, runId: runIdField4, limit: limitField(100) }),
    annotations: reads,
    run: async ({ repo, runId, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 100;
      const raw = await gh.list(`repos/${r.full}/actions/runs/${runId}/artifacts`, max + 1, { key: "artifacts" });
      return {
        repo: r.full,
        runId,
        items: raw.slice(0, max).map((a) => ({
          id: num(a, "id"),
          name: str(a, "name"),
          bytes: num(a, "size_in_bytes"),
          expired: bool(a, "expired"),
          createdAt: optStr(a, "created_at"),
          expiresAt: optStr(a, "expires_at")
        })),
        truncated: raw.length > max
      };
    }
  }),
  approve: op({
    description: "Approve a workflow run from a fork that waits for a maintainer's approval (status action_required), so it starts. Replaces the Approve and run button.",
    input: s.object({ repo: repoField, runId: runIdField4 }),
    annotations: writes,
    run: async ({ repo, runId }) => {
      const r = await gh.repo(repo);
      await gh.rest("POST", `repos/${r.full}/actions/runs/${runId}/approve`);
      return { repo: r.full, runId, approved: true };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/deployments.ts
var deployment = (d) => ({
  id: num(d, "id"),
  environment: str(d, "environment"),
  ref: str(d, "ref"),
  sha: str(d, "sha"),
  creator: optStr(d, "creator", "login"),
  createdAt: optStr(d, "created_at")
});
var deploymentOps = (gh) => ({
  list: op({
    description: "Deployments of a repository, newest first, optionally for one environment, ref or SHA, each with its latest status when status is set. Replaces `gh api .../deployments`.",
    input: s.object({
      repo: repoField,
      environment: s.optional(s.string()),
      ref: s.optional(s.string()),
      sha: s.optional(s.string()),
      status: s.optional(s.boolean({ description: "Read each deployment's latest status (one more request each)." })),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ repo, environment, ref, sha, status: status2, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 30;
      const raw = await gh.list(`repos/${r.full}/deployments`, max + 1, { query: { environment, ref, sha } });
      const items = await Promise.all(
        raw.slice(0, max).map(async (d) => {
          const base2 = deployment(d);
          if (status2 !== true) return base2;
          const [latest] = await gh.list(`repos/${r.full}/deployments/${base2.id}/statuses`, 1);
          return { ...base2, state: optStr(latest, "state"), url: optStr(latest, "environment_url") ?? optStr(latest, "target_url") };
        })
      );
      return { repo: r.full, items, truncated: raw.length > max };
    }
  }),
  statuses: op({
    description: "Every status of one deployment, newest first: state, description, environment URL, log URL.",
    input: s.object({ repo: repoField, id: s.integer({ description: "Deployment id." }), limit: limitField(30) }),
    annotations: reads,
    run: async ({ repo, id, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 30;
      const raw = await gh.list(`repos/${r.full}/deployments/${id}/statuses`, max + 1);
      return {
        repo: r.full,
        id,
        truncated: raw.length > max,
        items: raw.slice(0, max).map((x) => ({
          state: str(x, "state"),
          description: optStr(x, "description"),
          environmentUrl: optStr(x, "environment_url"),
          logUrl: optStr(x, "log_url"),
          createdAt: optStr(x, "created_at")
        }))
      };
    }
  }),
  environments: op({
    description: "Environments of a repository with their protection rules (required reviewers, wait timer, branch policy). Replaces `gh api .../environments`.",
    input: s.object({ repo: repoField }),
    annotations: reads,
    run: async ({ repo }) => {
      const r = await gh.repo(repo);
      const max = 100;
      const raw = await gh.list(`repos/${r.full}/environments`, max + 1, { key: "environments" });
      return {
        repo: r.full,
        truncated: raw.length > max,
        items: raw.slice(0, max).map((e) => ({
          name: str(e, "name"),
          url: optStr(e, "html_url"),
          rules: arr(at(e, "protection_rules") ?? [], "protection_rules").map((p) => ({
            type: str(p, "type"),
            waitMinutes: optNum(p, "wait_timer"),
            reviewers: arr(at(p, "reviewers") ?? [], "reviewers").map(
              (v) => optStr(v, "reviewer", "login") ?? optStr(v, "reviewer", "slug") ?? ""
            )
          })),
          branchPolicy: at(e, "deployment_branch_policy") ?? null
        }))
      };
    }
  }),
  pending: op({
    description: "The deployments a workflow run is waiting on (environments with required reviewers): environment, whether the token may approve, who can, and the wait timer. Then deployment.review approves or rejects them.",
    input: s.object({ repo: repoField, runId: s.integer() }),
    annotations: reads,
    run: async ({ repo, runId }) => {
      const r = await gh.repo(repo);
      const res = await gh.rest("GET", `repos/${r.full}/actions/runs/${runId}/pending_deployments`);
      return {
        repo: r.full,
        runId,
        truncated: false,
        items: (Array.isArray(res) ? res : []).map((p) => ({
          environmentId: num(p, "environment", "id"),
          environment: str(p, "environment", "name"),
          canApprove: at(p, "current_user_can_approve") === true,
          waitMinutes: optNum(p, "wait_timer"),
          reviewers: arr(at(p, "reviewers") ?? [], "reviewers").map(
            (v) => optStr(v, "reviewer", "login") ?? optStr(v, "reviewer", "slug") ?? ""
          )
        }))
      };
    }
  }),
  review: op({
    description: "Approve or reject a run's pending deployments for the given environment ids (from deployment.pending), with a comment. Replaces the Review deployments button.",
    input: s.object({
      repo: repoField,
      runId: s.integer(),
      environmentIds: s.array(s.integer()),
      state: s.enum(["approved", "rejected"]),
      comment: s.string()
    }),
    annotations: writes,
    run: async ({ repo, runId, environmentIds, state, comment: comment3 }) => {
      const r = await gh.repo(repo);
      const res = await gh.rest("POST", `repos/${r.full}/actions/runs/${runId}/pending_deployments`, {
        body: { environment_ids: environmentIds, state, comment: comment3 }
      });
      return { repo: r.full, runId, state, deployments: (Array.isArray(res) ? res : []).map(deployment) };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/security-alerts.ts
var ROUTE = {
  dependabot: "dependabot/alerts",
  codeScanning: "code-scanning/alerts",
  secretScanning: "secret-scanning/alerts"
};
var alert = (kind, a) => ({
  number: num(a, "number"),
  state: str(a, "state"),
  url: optStr(a, "html_url"),
  createdAt: optStr(a, "created_at"),
  ...kind === "dependabot" ? {
    severity: optStr(a, "security_advisory", "severity"),
    package: optStr(a, "dependency", "package", "name"),
    ecosystem: optStr(a, "dependency", "package", "ecosystem"),
    manifest: optStr(a, "dependency", "manifest_path"),
    summary: optStr(a, "security_advisory", "summary"),
    ghsa: optStr(a, "security_advisory", "ghsa_id"),
    fixedIn: optStr(a, "security_vulnerability", "first_patched_version", "identifier")
  } : kind === "codeScanning" ? {
    severity: optStr(a, "rule", "security_severity_level") ?? optStr(a, "rule", "severity"),
    rule: optStr(a, "rule", "id"),
    summary: optStr(a, "rule", "description"),
    tool: optStr(a, "tool", "name"),
    path: optStr(a, "most_recent_instance", "location", "path"),
    line: optNum(a, "most_recent_instance", "location", "start_line")
  } : {
    secretType: optStr(a, "secret_type_display_name") ?? optStr(a, "secret_type"),
    resolution: optStr(a, "resolution"),
    validity: optStr(a, "validity")
  }
});
var kindField = s.enum(["dependabot", "codeScanning", "secretScanning"], {
  description: "Which alerts: Dependabot (dependencies), code scanning (CodeQL and others) or secret scanning."
});
var alertOps = (gh) => ({
  list: op({
    description: "Security alerts of a repository of one kind, open by default: number, state, severity and what each kind reports (package and fixed version; rule, path and line; secret type and validity). Secret values are never returned. Replaces `gh api .../dependabot/alerts`, `.../code-scanning/alerts`, `.../secret-scanning/alerts`.",
    input: s.object({
      repo: repoField,
      kind: kindField,
      state: s.optional(s.string({ description: "open (default), closed, dismissed, fixed, resolved or auto_dismissed." })),
      severity: s.optional(s.string({ description: "Dependabot and code scanning: critical, high, medium, low." })),
      limit: limitField(100)
    }),
    annotations: reads,
    run: async ({ repo, kind, state, severity, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 100;
      const raw = await gh.list(`repos/${r.full}/${ROUTE[kind]}`, max + 1, {
        query: { state: state ?? "open", severity: kind === "secretScanning" ? void 0 : severity }
      });
      return { repo: r.full, kind, items: raw.slice(0, max).map((a) => alert(kind, a)), truncated: raw.length > max };
    }
  }),
  view: op({
    description: "One security alert by number, in the same shape as alert.list. Secret values are never returned.",
    input: s.object({ repo: repoField, kind: kindField, number: s.integer() }),
    annotations: reads,
    run: async ({ repo, kind, number }) => {
      const r = await gh.repo(repo);
      return { repo: r.full, kind, ...alert(kind, await gh.rest("GET", `repos/${r.full}/${ROUTE[kind]}/${number}`)) };
    }
  }),
  update: op({
    description: "Dismiss or reopen a Dependabot or code scanning alert (state dismissed with a reason, or open), or resolve or reopen a secret scanning alert (state resolved with a resolution, or open). Replaces `gh api -X PATCH .../alerts/{n}`.",
    input: s.object({
      repo: repoField,
      kind: kindField,
      number: s.integer(),
      state: s.enum(["open", "dismissed", "resolved"]),
      reason: s.optional(
        s.string({
          description: "Dependabot: fix_started, inaccurate, no_bandwidth, not_used, tolerable_risk. Code scanning: false positive, won't fix, used in tests. Secret scanning: false_positive, wont_fix, revoked, used_in_tests."
        })
      ),
      comment: s.optional(s.string())
    }),
    annotations: writes,
    run: async ({ repo, kind, number, state, reason, comment: comment3 }) => {
      const r = await gh.repo(repo);
      const [reasonKey, commentKey] = kind === "secretScanning" ? ["resolution", "resolution_comment"] : ["dismissed_reason", "dismissed_comment"];
      const body2 = {
        state,
        ...reason === void 0 ? {} : { [reasonKey]: reason },
        ...comment3 === void 0 ? {} : { [commentKey]: comment3 }
      };
      return { repo: r.full, kind, ...alert(kind, await gh.rest("PATCH", `repos/${r.full}/${ROUTE[kind]}/${number}`, { body: body2 })) };
    }
  }),
  advisories: op({
    description: "Security advisories: a repository's own (draft, published) when repo is given, else the global GitHub advisory database filtered by ecosystem, package or GHSA/CVE id. Replaces `gh api .../security-advisories` and `gh api advisories`.",
    input: s.object({
      repo: s.optional(s.string({ description: "owner/name for its repository advisories." })),
      id: s.optional(s.string({ description: "GHSA or CVE id (global database)." })),
      ecosystem: s.optional(s.string({ description: "npm, pip, go, maven, rubygems, nuget, rust, ... (global database)." })),
      affects: s.optional(s.string({ description: "Package name, optionally name@version (global database)." })),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ repo, id, ecosystem, affects, limit }) => {
      const max = limit ?? 30;
      const path = repo === void 0 ? "advisories" : `repos/${(await gh.repo(repo)).full}/security-advisories`;
      const query = repo === void 0 ? { ghsa_id: id?.startsWith("GHSA") ? id : void 0, cve_id: id?.startsWith("CVE") ? id : void 0, ecosystem, affects } : {};
      const raw = await gh.list(path, max + 1, { query });
      return {
        items: raw.slice(0, max).map((a) => ({
          ghsa: str(a, "ghsa_id"),
          cve: optStr(a, "cve_id"),
          severity: optStr(a, "severity"),
          state: optStr(a, "state"),
          summary: str(a, "summary"),
          publishedAt: optStr(a, "published_at"),
          url: optStr(a, "html_url")
        })),
        truncated: raw.length > max
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/users.ts
var userSearchOp = (gh) => op({
  description: "Search users and organizations (GitHub user search syntax: type:org, location:, followers:>100 ...), best match first. Replaces `gh search users` and `gh api search/users`.",
  input: s.object({ query: s.string(), limit: limitField(30) }),
  annotations: reads,
  run: async ({ query, limit }) => {
    const { raw, total, truncated } = await searchPage(gh, "search/users", limit ?? 30, { q: query });
    const items = raw.map((u) => ({ login: str(u, "login"), type: str(u, "type"), url: str(u, "html_url") }));
    return { total, items, truncated };
  }
});
var userOps = (gh) => ({
  view: op({
    description: "One user or organization: name, type, company, location, bio, public repos and followers. Replaces `gh api users/{login}`.",
    input: s.object({ login: s.string() }),
    annotations: reads,
    run: async ({ login: login3 }) => {
      const u = await gh.rest("GET", `users/${enc(login3)}`);
      return {
        login: str(u, "login"),
        type: str(u, "type"),
        name: optStr(u, "name"),
        company: optStr(u, "company"),
        location: optStr(u, "location"),
        bio: optStr(u, "bio"),
        publicRepos: optNum(u, "public_repos"),
        followers: optNum(u, "followers"),
        url: str(u, "html_url")
      };
    }
  })
});
var starOps = (gh) => ({
  star: op({
    description: "Star a repository (or with undo, unstar it) as the token's user. Replaces `gh api -X PUT user/starred/{o}/{r}`.",
    input: s.object({ repo: repoField, undo: s.optional(s.boolean()) }),
    annotations: writes,
    run: async ({ repo, undo }) => {
      const r = await gh.repo(repo);
      await gh.rest(undo === true ? "DELETE" : "PUT", `user/starred/${r.full}`);
      return { repo: r.full, starred: undo !== true };
    }
  }),
  stargazers: op({
    description: "Users who starred a repository, oldest first.",
    input: s.object({ repo: repoField, limit: limitField(100) }),
    annotations: reads,
    run: async ({ repo, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 100;
      const raw = await gh.list(`repos/${r.full}/stargazers`, max + 1);
      return { repo: r.full, items: raw.slice(0, max).map((u) => str(u, "login")), truncated: raw.length > max };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/webhooks.ts
var ownerField2 = s.optional(s.string({ description: "owner/name for a repository hook." }));
var orgField2 = s.optional(s.string({ description: "Organization login for an organization hook (instead of repo)." }));
var base = async (gh, repo, org) => {
  if (repo === void 0 === (org === void 0))
    throw new SurfaceError("usage", "pass exactly one of repo or org", "repo for a repository hook, org for an organization hook");
  return repo !== void 0 ? `repos/${(await gh.repo(repo)).full}/hooks` : `orgs/${enc(org ?? "")}/hooks`;
};
var hook = (h) => ({
  id: num(h, "id"),
  url: optStr(h, "config", "url"),
  contentType: optStr(h, "config", "content_type"),
  events: arr(at(h, "events") ?? [], "events").filter((e) => typeof e === "string"),
  active: bool(h, "active"),
  lastResponse: optNum(h, "last_response", "code")
});
var webhookOps = (gh) => ({
  list: op({
    description: "Webhooks of a repository or organization: id, URL, events, active, last response code.",
    input: s.object({ repo: ownerField2, org: orgField2 }),
    annotations: reads,
    run: async ({ repo, org }) => {
      const max = 100;
      const raw = await gh.list(await base(gh, repo, org), max + 1);
      return { items: raw.slice(0, max).map(hook), truncated: raw.length > max };
    }
  }),
  create: op({
    description: "Create a webhook delivering JSON to url for events (default push). secret is write-only: pass it through --input on the CLI. Replaces `gh api -X POST .../hooks`.",
    input: s.object({
      repo: ownerField2,
      org: orgField2,
      url: s.string(),
      events: s.optional(s.array(s.string())),
      secret: s.optional(s.string({ secret: true })),
      active: s.optional(s.boolean())
    }),
    annotations: writes,
    run: async ({ repo, org, url, events, secret, active }) => {
      const h = await gh.rest("POST", await base(gh, repo, org), {
        body: {
          name: "web",
          active: active ?? true,
          events: events ?? ["push"],
          config: { url, content_type: "json", ...secret === void 0 ? {} : { secret } }
        }
      });
      return hook(h);
    }
  }),
  edit: op({
    description: "Change a webhook's URL, events or active flag (or set a new secret).",
    input: s.object({
      repo: ownerField2,
      org: orgField2,
      id: s.integer(),
      url: s.optional(s.string()),
      events: s.optional(s.array(s.string())),
      secret: s.optional(s.string({ secret: true })),
      active: s.optional(s.boolean())
    }),
    annotations: writes,
    run: async ({ repo, org, id, url, events, secret, active }) => {
      const config = { ...url === void 0 ? {} : { url, content_type: "json" }, ...secret === void 0 ? {} : { secret } };
      const h = await gh.rest("PATCH", `${await base(gh, repo, org)}/${id}`, {
        body: {
          ...events === void 0 ? {} : { events },
          ...active === void 0 ? {} : { active },
          ...Object.keys(config).length === 0 ? {} : { config }
        }
      });
      return hook(h);
    }
  }),
  delete: op({
    description: "Delete a webhook.",
    input: s.object({ repo: ownerField2, org: orgField2, id: s.integer() }),
    annotations: irreversible,
    run: async ({ repo, org, id }) => {
      await gh.rest("DELETE", `${await base(gh, repo, org)}/${id}`);
      return { id, deleted: true };
    }
  }),
  ping: op({
    description: "Send a ping event to a webhook, then read its deliveries to see the response.",
    input: s.object({ repo: ownerField2, org: orgField2, id: s.integer() }),
    annotations: writes,
    run: async ({ repo, org, id }) => {
      await gh.rest("POST", `${await base(gh, repo, org)}/${id}/pings`);
      return { id, pinged: true };
    }
  }),
  deliveries: op({
    description: "Recent deliveries of a webhook: event, status code, redelivery flag and time, newest first.",
    input: s.object({ repo: ownerField2, org: orgField2, id: s.integer(), limit: limitField(30) }),
    annotations: reads,
    run: async ({ repo, org, id, limit }) => {
      const max = limit ?? 30;
      const raw = await gh.list(`${await base(gh, repo, org)}/${id}/deliveries`, max + 1);
      return {
        id,
        truncated: raw.length > max,
        items: raw.slice(0, max).map((x) => ({
          id: num(x, "id"),
          event: str(x, "event"),
          status: optNum(x, "status_code"),
          redelivery: bool(x, "redelivery"),
          at: optStr(x, "delivered_at")
        }))
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/discussion-extras.ts
var numberField3 = s.integer({ description: "Discussion number." });
var discussionExtraOps = (gh) => ({
  categories: op({
    description: "Discussion categories of a repository with slug, emoji and whether they take answers (Q&A).",
    input: s.object({ repo: repoField }),
    annotations: reads,
    run: async ({ repo }) => {
      const r = await gh.repo(repo);
      const data = await gh.graphql(
        "query($owner:String!,$name:String!){repository(owner:$owner,name:$name){discussionCategories(first:100){pageInfo{hasNextPage} nodes{name slug emoji isAnswerable description}}}}",
        { owner: r.owner, name: r.name }
      );
      return {
        repo: r.full,
        truncated: bool(data, "repository", "discussionCategories", "pageInfo", "hasNextPage"),
        items: nodes(data, "repository", "discussionCategories").map((c) => ({
          name: str(c, "name"),
          slug: str(c, "slug"),
          emoji: optStr(c, "emoji"),
          answerable: bool(c, "isAnswerable"),
          description: optStr(c, "description")
        }))
      };
    }
  }),
  close: op({
    description: "Close a discussion as resolved, outdated or duplicate, or with undo reopen it.",
    input: s.object({ repo: repoField, number: numberField3, reason: s.optional(s.enum(["resolved", "outdated", "duplicate"])), undo: s.optional(s.boolean()) }),
    annotations: writes,
    run: async ({ repo, number, reason, undo }) => {
      const r = await gh.repo(repo);
      const { discussionId } = await lookup(gh, r, { number });
      if (undo === true)
        await gh.graphql("mutation($id:ID!){reopenDiscussion(input:{discussionId:$id}){discussion{closed}}}", { id: discussionId });
      else
        await gh.graphql("mutation($id:ID!,$reason:DiscussionCloseReason){closeDiscussion(input:{discussionId:$id,reason:$reason}){discussion{closed}}}", {
          id: discussionId,
          reason: (reason ?? "resolved").toUpperCase()
        });
      return { repo: r.full, number, closed: undo !== true };
    }
  }),
  markAnswer: op({
    description: "Mark a comment (its node id, from discussion.view) as the answer of a Q&A discussion, or with undo unmark it.",
    input: s.object({ repo: repoField, commentId: s.string({ description: "Discussion comment node id." }), undo: s.optional(s.boolean()) }),
    annotations: writes,
    run: async ({ repo, commentId, undo }) => {
      const r = await gh.repo(repo);
      const field3 = undo === true ? "unmarkDiscussionCommentAsAnswer" : "markDiscussionCommentAsAnswer";
      await gh.graphql(`mutation($id:ID!){${field3}(input:{id:$id}){discussion{isAnswered}}}`, { id: commentId });
      return { repo: r.full, commentId, answer: undo !== true };
    }
  }),
  delete: op({
    description: "Delete a discussion; confirm must equal its number.",
    input: s.object({ repo: repoField, number: numberField3, confirm: s.optional(s.integer()) }),
    annotations: irreversible,
    run: async ({ repo, number, confirm }) => {
      if (confirm !== number) throw new SurfaceError("usage", `deleting discussion #${number} needs confirm: ${number}`, "repeat the number to confirm");
      const r = await gh.repo(repo);
      const { discussionId } = await lookup(gh, r, { number });
      await gh.graphql("mutation($id:ID!){deleteDiscussion(input:{id:$id}){discussion{number}}}", { id: discussionId });
      return { repo: r.full, number, deleted: true };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/files-write.ts
var contents = (full, path) => `repos/${full}/contents/${path.split("/").map(enc).join("/")}`;
var fileWriteOps = (gh) => ({
  putFile: op({
    description: "Create or update one file on a branch as a commit. To update, pass the file's current blob sha (from repo.readFile) so a file changed since you read it is refused (kind conflict). Replaces `gh api -X PUT .../contents/{path}`.",
    input: s.object({
      repo: repoField,
      path: s.string(),
      content: s.string({ description: "The new file content (text)." }),
      message: s.string({ description: "Commit message." }),
      branch: s.optional(s.string({ description: "Default branch when omitted." })),
      sha: s.optional(s.string({ description: "Current blob SHA; required to update an existing file." }))
    }),
    annotations: writes,
    run: async ({ repo, path, content, message, branch, sha }) => {
      const r = await gh.repo(repo);
      const res = await gh.rest("PUT", contents(r.full, path), {
        body: { message, content: Buffer.from(content).toString("base64"), ...branch === void 0 ? {} : { branch }, ...sha === void 0 ? {} : { sha } }
      });
      return { repo: r.full, path, blobSha: str(res, "content", "sha"), commit: str(res, "commit", "sha"), url: optStr(res, "commit", "html_url") };
    }
  }),
  deleteFile: op({
    description: "Delete one file on a branch as a commit; sha is its current blob SHA (from repo.readFile). Replaces `gh api -X DELETE .../contents/{path}`.",
    input: s.object({ repo: repoField, path: s.string(), sha: s.string(), message: s.string(), branch: s.optional(s.string()) }),
    annotations: irreversible,
    run: async ({ repo, path, sha, message, branch }) => {
      const r = await gh.repo(repo);
      const res = await gh.rest("DELETE", contents(r.full, path), { body: { message, sha, ...branch === void 0 ? {} : { branch } } });
      return { repo: r.full, path, deleted: true, commit: str(res, "commit", "sha") };
    }
  }),
  commitFiles: op({
    description: "Commit several file additions, changes and deletions to a branch as one commit (a signed, verified commit by the token's identity). expectedHeadSha (the branch's current head, all 40 characters) refuses the commit if the branch moved. Replaces a clone, edit, commit and push for small changes, and `gh api graphql createCommitOnBranch`.",
    input: s.object({
      repo: repoField,
      branch: s.string(),
      expectedHeadSha: s.string({ description: "The branch's current head commit SHA." }),
      message: s.string(),
      body: s.optional(s.string({ description: "Commit message body." })),
      files: s.optional(s.array(s.object({ path: s.string(), content: s.string() }), { description: "Files to add or replace (text)." })),
      deletions: s.optional(s.array(s.string(), { description: "Paths to delete." }))
    }),
    annotations: writes,
    run: async ({ repo, branch, expectedHeadSha, message, body: body2, files, deletions }) => {
      if (!/^[0-9a-f]{40}$/i.test(expectedHeadSha))
        throw new SurfaceError("usage", "expectedHeadSha must be the full 40-character SHA", "read it with branch.view");
      if ((files ?? []).length === 0 && (deletions ?? []).length === 0)
        throw new SurfaceError("usage", "nothing to commit", "pass files or deletions");
      const r = await gh.repo(repo);
      const data = await gh.graphql(
        "mutation($input:CreateCommitOnBranchInput!){createCommitOnBranch(input:$input){commit{oid url}}}",
        {
          input: {
            branch: { repositoryNameWithOwner: r.full, branchName: branch },
            expectedHeadOid: expectedHeadSha,
            message: { headline: message, ...body2 === void 0 ? {} : { body: body2 } },
            fileChanges: {
              additions: (files ?? []).map((f) => ({ path: f.path, contents: Buffer.from(f.content).toString("base64") })),
              deletions: (deletions ?? []).map((path) => ({ path }))
            }
          }
        }
      );
      return { repo: r.full, branch, commit: str(data, "createCommitOnBranch", "commit", "oid"), url: optStr(data, "createCommitOnBranch", "commit", "url") };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/issue-structure.ts
var brief = (i) => ({ number: num(i, "number"), title: str(i, "title"), state: str(i, "state"), url: str(i, "html_url") });
var issueId = async (gh, full, number) => num(await gh.rest("GET", `repos/${full}/issues/${number}`), "id");
var subIssueOps = (gh) => ({
  subIssues: op({
    description: "Sub-issues of an issue, in their order. Replaces `gh api .../issues/{n}/sub_issues`.",
    input: s.object({ repo: repoField, number: numberField, limit: limitField(100) }),
    annotations: reads,
    run: async ({ repo, number, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 100;
      const raw = await gh.list(`repos/${r.full}/issues/${number}/sub_issues`, max + 1);
      return { repo: r.full, number, items: raw.slice(0, max).map(brief), truncated: raw.length > max };
    }
  }),
  parent: op({
    description: "The parent issue of a sub-issue, or null.",
    input: s.object({ repo: repoField, number: numberField }),
    annotations: reads,
    run: async ({ repo, number }) => {
      const r = await gh.repo(repo);
      const p = await gh.rest("GET", `repos/${r.full}/issues/${number}/parent`).catch((e) => {
        if (e instanceof SurfaceError && e.kind === "not_found") return null;
        throw e;
      });
      return { repo: r.full, number, parent: p === null ? null : brief(p) };
    }
  }),
  addSubIssue: op({
    description: "Make issue child a sub-issue of number (same repository), or with remove detach it.",
    input: s.object({ repo: repoField, number: numberField, child: s.integer(), remove: s.optional(s.boolean()) }),
    annotations: writes,
    run: async ({ repo, number, child, remove }) => {
      const r = await gh.repo(repo);
      const id = await issueId(gh, r.full, child);
      if (remove === true) await gh.rest("DELETE", `repos/${r.full}/issues/${number}/sub_issue`, { body: { sub_issue_id: id } });
      else await gh.rest("POST", `repos/${r.full}/issues/${number}/sub_issues`, { body: { sub_issue_id: id } });
      return { repo: r.full, parent: number, child, attached: remove !== true };
    }
  })
});
var milestone = (m) => ({
  number: num(m, "number"),
  title: str(m, "title"),
  state: str(m, "state"),
  open: optNum(m, "open_issues") ?? 0,
  closed: optNum(m, "closed_issues") ?? 0,
  dueOn: optStr(m, "due_on"),
  description: optStr(m, "description"),
  url: str(m, "html_url")
});
var milestoneOps = (gh) => ({
  list: op({
    description: "Milestones with open and closed issue counts and due dates. Replaces `gh api .../milestones`.",
    input: s.object({ repo: repoField, state: s.optional(s.enum(["open", "closed", "all"])) }),
    annotations: reads,
    run: async ({ repo, state }) => {
      const r = await gh.repo(repo);
      const max = 300;
      const raw = await gh.list(`repos/${r.full}/milestones`, max + 1, { query: { state: state ?? "open" } });
      return { repo: r.full, items: raw.slice(0, max).map(milestone), truncated: raw.length > max };
    }
  }),
  create: op({
    description: "Create a milestone.",
    input: s.object({ repo: repoField, title: s.string(), description: s.optional(s.string()), dueOn: s.optional(s.string({ description: "ISO 8601 date." })) }),
    annotations: writes,
    run: async ({ repo, title, description, dueOn }) => {
      const r = await gh.repo(repo);
      return milestone(await gh.rest("POST", `repos/${r.full}/milestones`, { body: { title, ...description === void 0 ? {} : { description }, ...dueOn === void 0 ? {} : { due_on: dueOn } } }));
    }
  }),
  edit: op({
    description: "Change a milestone's title, description, due date or state (closed closes it).",
    input: s.object({ repo: repoField, number: s.integer(), title: s.optional(s.string()), description: s.optional(s.string()), dueOn: s.optional(s.string()), state: s.optional(s.enum(["open", "closed"])) }),
    annotations: writes,
    run: async ({ repo, number, title, description, dueOn, state }) => {
      const r = await gh.repo(repo);
      const body2 = Object.fromEntries(Object.entries({ title, description, due_on: dueOn, state }).filter(([, v]) => v !== void 0));
      return milestone(await gh.rest("PATCH", `repos/${r.full}/milestones/${number}`, { body: body2 }));
    }
  }),
  delete: op({
    description: "Delete a milestone; its issues keep existing without it.",
    input: s.object({ repo: repoField, number: s.integer() }),
    annotations: irreversible,
    run: async ({ repo, number }) => {
      const r = await gh.repo(repo);
      await gh.rest("DELETE", `repos/${r.full}/milestones/${number}`);
      return { repo: r.full, number, deleted: true };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/merge-queue.ts
var mergeQueueOps = (gh) => ({
  enqueue: op({
    description: "Add a PR to its base branch's merge queue (the repository must have one), pinned to expectedHeadSha when given. Replaces `gh pr merge --merge-queue` / the Merge when ready button.",
    input: s.object({ repo: repoField, number: numberField, expectedHeadSha: s.optional(s.string()), jump: s.optional(s.boolean({ description: "Put it at the front (needs admin)." })) }),
    annotations: writes,
    run: async ({ repo, number, expectedHeadSha, jump }) => {
      const r = await gh.repo(repo);
      const pr = await pullNodeId(gh, r.full, number);
      const data = await gh.graphql("mutation($id:ID!,$oid:GitObjectID,$jump:Boolean){enqueuePullRequest(input:{pullRequestId:$id,expectedHeadOid:$oid,jump:$jump}){mergeQueueEntry{position state}}}", {
        id: pr.id,
        oid: expectedHeadSha ?? null,
        jump: jump ?? false
      }).catch((e) => {
        if (e instanceof SurfaceError && /merge queue/i.test(e.message) && /not|disabled|enabled/i.test(e.message))
          throw new SurfaceError("conflict", e.message, "this branch has no merge queue; merge with pr.merge instead");
        throw e;
      });
      return {
        repo: r.full,
        number,
        position: optNum(data, "enqueuePullRequest", "mergeQueueEntry", "position"),
        state: optStr(data, "enqueuePullRequest", "mergeQueueEntry", "state")
      };
    }
  }),
  dequeue: op({
    description: "Remove a PR from the merge queue.",
    input: s.object({ repo: repoField, number: numberField }),
    annotations: writes,
    run: async ({ repo, number }) => {
      const r = await gh.repo(repo);
      const pr = await pullNodeId(gh, r.full, number);
      await gh.graphql("mutation($id:ID!){dequeuePullRequest(input:{id:$id}){mergeQueueEntry{state}}}", { id: pr.id });
      return { repo: r.full, number, queued: false };
    }
  }),
  queue: op({
    description: "The merge queue of a branch (default branch when omitted): each entry's PR, position, state and enqueue time.",
    input: s.object({ repo: repoField, branch: s.optional(s.string()) }),
    annotations: reads,
    run: async ({ repo, branch }) => {
      const r = await gh.repo(repo);
      const data = await gh.graphql(
        "query($owner:String!,$name:String!,$branch:String){repository(owner:$owner,name:$name){mergeQueue(branch:$branch){url entries(first:100){pageInfo{hasNextPage} nodes{position state enqueuedAt pullRequest{number title headRefOid}}}}}}",
        { owner: r.owner, name: r.name, branch: branch ?? null }
      );
      const q = at(data, "repository", "mergeQueue");
      return {
        repo: r.full,
        enabled: q !== null && q !== void 0,
        truncated: bool(q, "entries", "pageInfo", "hasNextPage"),
        url: optStr(q, "url"),
        items: nodes(q, "entries").map((e) => ({
          number: num(e, "pullRequest", "number"),
          title: str(e, "pullRequest", "title"),
          headSha: str(e, "pullRequest", "headRefOid"),
          position: num(e, "position"),
          state: str(e, "state"),
          enqueuedAt: optStr(e, "enqueuedAt")
        }))
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/review-comments.ts
var reviewComment = (c) => ({ id: num(c, "id"), path: str(c, "path"), line: optNum(c, "line"), body: str(c, "body"), url: str(c, "html_url") });
var suggestion = (replacement) => `\`\`\`suggestion
${replacement}
\`\`\``;
var reviewCommentOps = (gh) => ({
  lineComment: op({
    description: "Comment on a line (or a startLine..line range) of a PR's diff right away, without a review; suggest puts the replacement lines in a suggestion block, or inReplyTo answers an existing review comment. Replaces `gh api .../pulls/{n}/comments`.",
    input: s.object({
      repo: repoField,
      number: numberField,
      body: s.string(),
      path: s.optional(s.string()),
      line: s.optional(s.integer()),
      startLine: s.optional(s.integer()),
      side: s.optional(s.enum(["LEFT", "RIGHT"])),
      suggest: s.optional(s.string({ description: "Replacement text for the commented lines (appended as a suggestion)." })),
      inReplyTo: s.optional(s.integer({ description: "Review comment id to reply to (path and line are then not needed)." }))
    }),
    annotations: writes,
    run: async ({ repo, number, body: body2, path, line, startLine, side, suggest, inReplyTo }) => {
      const r = await gh.repo(repo);
      const text2 = suggest === void 0 ? body2 : `${body2}

${suggestion(suggest)}`;
      if (inReplyTo !== void 0)
        return reviewComment(await gh.rest("POST", `repos/${r.full}/pulls/${number}/comments/${inReplyTo}/replies`, { body: { body: text2 } }));
      const pr = await gh.rest("GET", `repos/${r.full}/pulls/${number}`);
      return reviewComment(
        await gh.rest("POST", `repos/${r.full}/pulls/${number}/comments`, {
          body: {
            body: text2,
            commit_id: str(pr, "head", "sha"),
            path,
            line,
            side: side ?? "RIGHT",
            ...startLine === void 0 ? {} : { start_line: startLine, start_side: side ?? "RIGHT" }
          }
        })
      );
    }
  }),
  editComment: op({
    description: "Replace the body of a review comment by id.",
    input: s.object({ repo: repoField, id: s.integer(), body: s.string() }),
    annotations: writes,
    run: async ({ repo, id, body: body2 }) => {
      const r = await gh.repo(repo);
      return reviewComment(await gh.rest("PATCH", `repos/${r.full}/pulls/comments/${id}`, { body: { body: body2 } }));
    }
  }),
  deleteComment: op({
    description: "Delete a review comment by id.",
    input: s.object({ repo: repoField, id: s.integer() }),
    annotations: irreversible,
    run: async ({ repo, id }) => {
      const r = await gh.repo(repo);
      await gh.rest("DELETE", `repos/${r.full}/pulls/comments/${id}`);
      return { repo: r.full, id, deleted: true };
    }
  }),
  pendingReview: op({
    description: "Start a pending (unsubmitted) review with line comments that only you see until submitted; then submitReview publishes it with an event. Lets several comments land as one review.",
    input: s.object({
      repo: repoField,
      number: numberField,
      comments: s.array(s.object({ path: s.string(), line: s.integer(), body: s.string(), startLine: s.optional(s.integer()) }))
    }),
    annotations: writes,
    run: async ({ repo, number, comments }) => {
      const r = await gh.repo(repo);
      const res = await gh.rest("POST", `repos/${r.full}/pulls/${number}/reviews`, {
        body: { comments: comments.map((c) => ({ path: c.path, line: c.line, body: c.body, ...c.startLine === void 0 ? {} : { start_line: c.startLine } })) }
      });
      return { repo: r.full, number, reviewId: num(res, "id"), state: str(res, "state") };
    }
  }),
  submitReview: op({
    description: "Submit a pending review (from pendingReview) as approve, request_changes or comment, with an optional body.",
    input: s.object({ repo: repoField, number: numberField, reviewId: s.integer(), event: s.enum(["approve", "request_changes", "comment"]), body: s.optional(s.string()) }),
    annotations: writes,
    run: async ({ repo, number, reviewId, event, body: body2 }) => {
      const r = await gh.repo(repo);
      const res = await gh.rest("POST", `repos/${r.full}/pulls/${number}/reviews/${reviewId}/events`, {
        body: { event: event.toUpperCase(), ...body2 === void 0 ? {} : { body: body2 } }
      });
      return { repo: r.full, number, reviewId, state: str(res, "state"), url: optStr(res, "html_url") };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/release-assets.ts
import { basename as basename3 } from "node:path";

// packages/shared-skills/skills/github/scripts/src/release-download.ts
var findRelease = async (gh, full, tag) => {
  try {
    return await gh.rest("GET", `repos/${full}/releases/tags/${enc(tag)}`);
  } catch (error) {
    if (!(error instanceof SurfaceError && error.kind === "not_found"))
      throw error;
  }
  const draft = (await gh.list(`repos/${full}/releases`, 1e3)).find(
    (x) => str(x, "tag_name") === tag
  );
  if (draft === void 0)
    throw new SurfaceError(
      "not_found",
      `no release for tag ${tag} in ${full}`,
      "list releases with `release list`"
    );
  return draft;
};
var releaseAssets = (x) => arr(at(x, "assets") ?? [], "assets").map((a) => ({
  id: num(a, "id"),
  name: str(a, "name")
}));
var releaseDownloadOp = (gh) => op({
  description: "Download release assets (all, or those matching glob patterns) and/or the source archive into a directory; returns the written paths and sizes. Existing files fail as `conflict` unless skipExisting or clobber is set. Replaces `gh release download`.",
  input: s.object({
    repo: repoField,
    tag: s.optional(
      s.string({
        description: "Release tag; the latest release when omitted (then patterns or archive is required)."
      })
    ),
    patterns: s.optional(
      s.array(s.string(), {
        description: "Glob patterns over asset names, e.g. *.tar.gz."
      })
    ),
    archive: s.optional(
      s.enum(["zip", "tar.gz"], {
        description: "Also download the source code archive."
      })
    ),
    dir: s.optional(
      s.string({ description: "Target directory (default: cwd)." })
    ),
    skipExisting: s.optional(s.boolean()),
    clobber: s.optional(
      s.boolean({ description: "Overwrite existing files." })
    )
  }),
  annotations: writes,
  run: async ({
    repo,
    tag,
    patterns,
    archive,
    dir,
    skipExisting,
    clobber
  }) => {
    if (skipExisting === true && clobber === true)
      throw new SurfaceError(
        "usage",
        "skipExisting and clobber exclude each other",
        "pass one of them"
      );
    if (tag === void 0 && patterns === void 0 && archive === void 0)
      throw new SurfaceError(
        "usage",
        "downloading the latest release needs patterns or archive",
        "pass patterns, archive, or a tag"
      );
    const r = await gh.repo(repo);
    const rel = tag === void 0 ? await gh.rest("GET", `repos/${r.full}/releases/latest`) : await findRelease(gh, r.full, tag);
    const relTag = str(rel, "tag_name");
    const globs = (patterns ?? []).map((p) => new Bun.Glob(p));
    const assets = archive !== void 0 && patterns === void 0 ? [] : releaseAssets(rel).filter(
      (a) => globs.length === 0 || globs.some((g) => g.match(a.name))
    );
    const wanted = [
      ...assets.map((a) => ({
        name: a.name,
        path: `repos/${r.full}/releases/assets/${a.id}`,
        accept: "application/octet-stream"
      })),
      ...archive === void 0 ? [] : [
        {
          name: `${r.name}-${relTag.replace(/^v/, "")}.${archive}`,
          path: `repos/${r.full}/${archive === "zip" ? "zipball" : "tarball"}/${enc(relTag)}`,
          accept: void 0
        }
      ]
    ];
    if (wanted.length === 0)
      throw new SurfaceError(
        "not_found",
        `no assets of ${relTag} match ${(patterns ?? []).join(", ")}`,
        "see the asset names with `release view`"
      );
    const planned = await Promise.all(
      wanted.map(async (w) => {
        const target3 = safeJoin(dir ?? ".", w.name);
        return { ...w, target: target3, exists: await Bun.file(target3).exists() };
      })
    );
    const clash = planned.find((p) => p.exists);
    if (clash !== void 0 && skipExisting !== true && clobber !== true)
      throw new SurfaceError(
        "conflict",
        `${clash.target} already exists`,
        "pass skipExisting or clobber"
      );
    const files = [];
    const skipped = [];
    for (const p of planned) {
      if (p.exists && skipExisting === true) {
        skipped.push(p.target);
        continue;
      }
      const bytes = await gh.bytes(p.path, p.accept);
      await Bun.write(p.target, bytes);
      files.push({ path: p.target, size: bytes.length });
    }
    return { repo: r.full, tag: relTag, files, skipped };
  }
});

// packages/shared-skills/skills/github/scripts/src/release-assets.ts
var tagField = s.string({ description: "Release tag, e.g. v1.2.0." });
var filesField = s.array(
  s.object({
    path: s.string({ description: "Local file to upload." }),
    name: s.optional(
      s.string({ description: "Asset name (default: the file's base name)." })
    ),
    label: s.optional(s.string({ description: "Display label." })),
    contentType: s.optional(
      s.string({ description: "MIME type (default: from the extension)." })
    )
  })
);
var assetName = (f) => f.name ?? basename3(f.path);
var checkFiles = async (files) => {
  for (const f of files)
    if (!await Bun.file(f.path).exists())
      throw new SurfaceError(
        "usage",
        `no such file: ${f.path}`,
        "pass paths to existing local files"
      );
};
var uploadAll = async (gh, release2, files) => {
  const base2 = str(release2, "upload_url").replace(/\{[^}]*\}$/, "");
  const names3 = [];
  for (const f of files) {
    const file = Bun.file(f.path);
    const query = new URLSearchParams({
      name: assetName(f),
      ...f.label === void 0 ? {} : { label: f.label }
    });
    const asset = await gh.upload(
      `${base2}?${query.toString()}`,
      await file.bytes(),
      f.contentType ?? file.type
    );
    names3.push(str(asset, "name"));
  }
  return names3;
};
var releaseAssetOps = (gh) => ({
  deleteAsset: op({
    description: "Delete one asset of a release by its name. Replaces `gh release delete-asset`.",
    input: s.object({ repo: repoField, tag: tagField, name: s.string() }),
    annotations: irreversible,
    run: async ({ repo, tag, name }) => {
      const r = await gh.repo(repo);
      const asset = releaseAssets(await findRelease(gh, r.full, tag)).find(
        (a) => a.name === name
      );
      if (asset === void 0)
        throw new SurfaceError(
          "not_found",
          `release ${tag} has no asset ${name}`,
          "see the asset names with `release view`"
        );
      await gh.rest("DELETE", `repos/${r.full}/releases/assets/${asset.id}`);
      return { repo: r.full, tag, name, id: asset.id, deleted: true };
    }
  }),
  upload: op({
    description: "Upload files as assets of an existing release. A same-named asset fails as `conflict` before anything uploads, unless clobber replaces it. Replaces `gh release upload`.",
    input: s.object({
      repo: repoField,
      tag: tagField,
      files: filesField,
      clobber: s.optional(
        s.boolean({ description: "Delete same-named assets first." })
      )
    }),
    annotations: writes,
    run: async ({ repo, tag, files, clobber }) => {
      const r = await gh.repo(repo);
      await checkFiles(files);
      const rel = await findRelease(gh, r.full, tag);
      const wanted = new Set(files.map(assetName));
      const clashes = releaseAssets(rel).filter((a) => wanted.has(a.name));
      if (clashes.length > 0 && clobber !== true)
        throw new SurfaceError(
          "conflict",
          `release ${tag} already has ${clashes.map((a) => a.name).join(", ")}`,
          "pass clobber: true to replace them"
        );
      for (const a of clashes)
        await gh.rest("DELETE", `repos/${r.full}/releases/assets/${a.id}`);
      return {
        repo: r.full,
        tag,
        assets: await uploadAll(gh, rel, files),
        replaced: clashes.map((a) => a.name)
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/release-write.ts
var settings = {
  title: s.optional(s.string()),
  notes: s.optional(s.string({ description: "Release notes (markdown)." })),
  target: s.optional(
    s.string({
      description: "Branch or full commit SHA the tag is created from (default branch when omitted)."
    })
  ),
  draft: s.optional(s.boolean()),
  prerelease: s.optional(s.boolean()),
  latest: s.optional(
    s.boolean({
      description: "true marks it Latest, false keeps it from being Latest; omitted lets GitHub decide by date and version."
    })
  ),
  discussionCategory: s.optional(
    s.string({ description: "Start a discussion in this category." })
  ),
  verifyTag: s.optional(
    s.boolean({ description: "Fail unless the tag already exists on GitHub." })
  )
};
var defined2 = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== void 0));
var refPath = (tag) => tag.split("/").map(enc).join("/");
var latestFlag = (latest) => latest === void 0 ? void 0 : String(latest);
var summary = (repo, x) => ({
  repo,
  tag: str(x, "tag_name"),
  id: num(x, "id"),
  url: str(x, "html_url"),
  draft: bool(x, "draft"),
  prerelease: bool(x, "prerelease")
});
var checkTag = async (gh, full, tag) => {
  try {
    await gh.rest("GET", `repos/${full}/git/ref/tags/${refPath(tag)}`);
  } catch (error) {
    if (error instanceof SurfaceError && error.kind === "not_found")
      throw new SurfaceError(
        "not_found",
        `tag ${tag} does not exist in ${full}`,
        "push the tag first or drop verifyTag"
      );
    throw error;
  }
};
var releaseWriteOps = (gh) => ({
  create: op({
    description: "Create a release (or draft) for a tag, optionally with generated notes, and upload files as assets. With files it is created as a draft, the files uploaded, and only then published, so a failed upload never leaves a published release without its assets (the error names the draft's id and what uploaded). Returns the tag, id, url and uploaded asset names. Replaces `gh release create`.",
    input: s.object({
      repo: repoField,
      tag: tagField,
      ...settings,
      generateNotes: s.optional(
        s.boolean({ description: "Let GitHub generate title and notes." })
      ),
      notesStartTag: s.optional(
        s.string({
          description: "Generate notes from this earlier tag onward (implies generateNotes)."
        })
      ),
      files: s.optional(filesField)
    }),
    annotations: writes,
    run: async (input) => {
      const r = await gh.repo(input.repo);
      const files = input.files ?? [];
      await checkFiles(files);
      if (input.verifyTag === true) await checkTag(gh, r.full, input.tag);
      let { title, notes } = input;
      if (input.notesStartTag !== void 0) {
        const g = await gh.rest(
          "POST",
          `repos/${r.full}/releases/generate-notes`,
          {
            body: defined2({
              tag_name: input.tag,
              target_commitish: input.target,
              previous_tag_name: input.notesStartTag
            })
          }
        );
        notes = [notes, str(g, "body")].filter(Boolean).join("\n\n");
        title ??= str(g, "name");
      }
      const x = await gh.rest("POST", `repos/${r.full}/releases`, {
        body: defined2({
          tag_name: input.tag,
          target_commitish: input.target,
          name: title,
          body: notes,
          draft: files.length > 0 ? true : input.draft,
          prerelease: input.prerelease,
          make_latest: latestFlag(input.latest),
          discussion_category_name: input.discussionCategory,
          generate_release_notes: input.notesStartTag === void 0 ? input.generateNotes : void 0
        })
      });
      if (files.length === 0) return { ...summary(r.full, x), assets: [] };
      const id = num(x, "id");
      let assets;
      try {
        assets = await uploadAll(gh, x, files);
      } catch (error) {
        const done = releaseAssets(
          await gh.rest("GET", `repos/${r.full}/releases/${id}`).catch(() => ({}))
        ).map((a) => a.name);
        throw new SurfaceError(
          error instanceof SurfaceError ? error.kind : "error",
          `release ${input.tag} (id ${id}) stays a draft: an asset upload failed (${error instanceof Error ? error.message : String(error)}); uploaded so far: ${done.join(", ") || "none"}`,
          "fix the cause, upload the rest with release.upload, then publish with release.edit({ draft: false })"
        );
      }
      const published = input.draft === true ? x : await gh.rest("PATCH", `repos/${r.full}/releases/${id}`, {
        body: defined2({ draft: false, make_latest: latestFlag(input.latest) })
      });
      return { ...summary(r.full, published), assets };
    }
  }),
  edit: op({
    description: "Change a release's tag, title, notes, target, draft/prerelease/latest state or discussion category; publishing a draft is draft: false. Replaces `gh release edit`.",
    input: s.object({
      repo: repoField,
      tag: tagField,
      newTag: s.optional(s.string({ description: "Rename the tag to this." })),
      ...settings
    }),
    annotations: writes,
    run: async (input) => {
      const patch = defined2({
        tag_name: input.newTag,
        target_commitish: input.target,
        name: input.title,
        body: input.notes,
        draft: input.draft,
        prerelease: input.prerelease,
        make_latest: latestFlag(input.latest),
        discussion_category_name: input.discussionCategory
      });
      if (Object.keys(patch).length === 0)
        throw new SurfaceError(
          "usage",
          "nothing to edit",
          "pass at least one field to change"
        );
      const r = await gh.repo(input.repo);
      if (input.verifyTag === true)
        await checkTag(gh, r.full, input.newTag ?? input.tag);
      const cur = await findRelease(gh, r.full, input.tag);
      const x = await gh.rest(
        "PATCH",
        `repos/${r.full}/releases/${num(cur, "id")}`,
        { body: patch }
      );
      return summary(r.full, x);
    }
  }),
  delete: op({
    description: "Delete a release; cleanupTag also deletes its git tag (a tag that is already gone is not an error). Replaces `gh release delete`.",
    input: s.object({
      repo: repoField,
      tag: tagField,
      cleanupTag: s.optional(s.boolean())
    }),
    annotations: irreversible,
    run: async ({ repo, tag, cleanupTag }) => {
      const r = await gh.repo(repo);
      const id = num(await findRelease(gh, r.full, tag), "id");
      await gh.rest("DELETE", `repos/${r.full}/releases/${id}`);
      let tagDeleted = false;
      if (cleanupTag === true) {
        try {
          await gh.rest(
            "DELETE",
            `repos/${r.full}/git/refs/tags/${refPath(tag)}`
          );
          tagDeleted = true;
        } catch (error) {
          if (!(error instanceof SurfaceError && error.kind === "not_found"))
            throw error;
        }
      }
      return { repo: r.full, tag, id, deleted: true, tagDeleted };
    }
  }),
  ...releaseAssetOps(gh),
  download: releaseDownloadOp(gh)
});

// packages/shared-skills/skills/github/scripts/src/repo-settings.ts
var flag = (x, key) => {
  const v = at(x, key);
  return typeof v === "boolean" ? v : null;
};
var strings = (x, what) => arr(x, what).filter((t) => typeof t === "string");
var defined3 = (fields2) => Object.fromEntries(Object.entries(fields2).filter(([, v]) => v !== void 0));
var repoSettings = (x) => ({
  repo: str(x, "full_name"),
  description: optStr(x, "description"),
  homepage: optStr(x, "homepage"),
  defaultBranch: str(x, "default_branch"),
  visibility: optStr(x, "visibility"),
  private: bool(x, "private"),
  archived: bool(x, "archived"),
  fork: bool(x, "fork"),
  template: flag(x, "is_template"),
  stars: optNum(x, "stargazers_count"),
  openIssues: optNum(x, "open_issues_count"),
  topics: strings(at(x, "topics") ?? [], "topics"),
  pushedAt: optStr(x, "pushed_at"),
  url: str(x, "html_url"),
  hasIssues: flag(x, "has_issues"),
  hasWiki: flag(x, "has_wiki"),
  hasProjects: flag(x, "has_projects"),
  hasDiscussions: flag(x, "has_discussions"),
  allowForking: flag(x, "allow_forking"),
  allowSquashMerge: flag(x, "allow_squash_merge"),
  allowMergeCommit: flag(x, "allow_merge_commit"),
  allowRebaseMerge: flag(x, "allow_rebase_merge"),
  allowAutoMerge: flag(x, "allow_auto_merge"),
  allowUpdateBranch: flag(x, "allow_update_branch"),
  deleteBranchOnMerge: flag(x, "delete_branch_on_merge")
});
var SQUASH = {
  default: ["COMMIT_OR_PR_TITLE", "COMMIT_MESSAGES"],
  "pr-title": ["PR_TITLE", "BLANK"],
  "pr-title-commits": ["PR_TITLE", "COMMIT_MESSAGES"],
  "pr-title-description": ["PR_TITLE", "PR_BODY"]
};
var toggle2 = (description) => s.optional(s.boolean({ description }));
var status = (v) => v === void 0 ? void 0 : { status: v ? "enabled" : "disabled" };
var editOp = (gh) => op({
  description: "Change repository settings and topics; booleans set the feature on (true) or off (false), omitted fields stay as they are. Returns the repository's settings afterwards. Replaces `gh repo edit`.",
  input: s.object({
    repo: repoField,
    description: s.optional(s.string()),
    homepage: s.optional(s.string()),
    visibility: s.optional(s.enum(["public", "private", "internal"])),
    acceptVisibilityChangeConsequences: toggle2(
      "Must be true when visibility is given: a change can drop stars, watchers and forks."
    ),
    defaultBranch: s.optional(s.string()),
    addTopics: s.optional(s.array(s.string())),
    removeTopics: s.optional(s.array(s.string())),
    enableIssues: toggle2("Issues on or off."),
    enableWiki: toggle2("Wiki on or off."),
    enableProjects: toggle2("Projects on or off."),
    enableDiscussions: toggle2("Discussions on or off."),
    allowSquashMerge: toggle2("Squash merging of pull requests."),
    allowMergeCommit: toggle2("Merge-commit merging of pull requests."),
    allowRebaseMerge: toggle2("Rebase merging of pull requests."),
    deleteBranchOnMerge: toggle2("Delete head branches after merge."),
    allowUpdateBranch: toggle2(
      "Offer updating a pull request branch that is behind its base."
    ),
    enableAutoMerge: toggle2("Allow auto-merge on pull requests."),
    template: toggle2("Make it a template repository."),
    allowForking: toggle2("Allow forking (organization repositories)."),
    enableAdvancedSecurity: toggle2("GitHub Advanced Security."),
    enableSecretScanning: toggle2("Secret scanning."),
    enableSecretScanningPushProtection: toggle2(
      "Secret scanning push protection (secret scanning must be on)."
    ),
    squashMergeCommitMessage: s.optional(
      s.enum([
        "default",
        "pr-title",
        "pr-title-commits",
        "pr-title-description"
      ])
    )
  }),
  annotations: writes,
  run: async (i) => {
    if (i.visibility !== void 0 && i.acceptVisibilityChangeConsequences !== true)
      throw new SurfaceError(
        "usage",
        "changing visibility needs acceptVisibilityChangeConsequences: true",
        "a visibility change can lose stars, watchers and forks; confirm it explicitly"
      );
    const r = await gh.repo(i.repo);
    const squash = i.squashMergeCommitMessage === void 0 ? void 0 : SQUASH[i.squashMergeCommitMessage];
    const security = defined3({
      advanced_security: status(i.enableAdvancedSecurity),
      secret_scanning: status(i.enableSecretScanning),
      secret_scanning_push_protection: status(
        i.enableSecretScanningPushProtection
      )
    });
    const patch = defined3({
      description: i.description,
      homepage: i.homepage,
      visibility: i.visibility,
      default_branch: i.defaultBranch,
      has_issues: i.enableIssues,
      has_wiki: i.enableWiki,
      has_projects: i.enableProjects,
      has_discussions: i.enableDiscussions,
      allow_squash_merge: i.allowSquashMerge,
      allow_merge_commit: i.allowMergeCommit,
      allow_rebase_merge: i.allowRebaseMerge,
      delete_branch_on_merge: i.deleteBranchOnMerge,
      allow_update_branch: i.allowUpdateBranch,
      allow_auto_merge: i.enableAutoMerge,
      is_template: i.template,
      allow_forking: i.allowForking,
      squash_merge_commit_title: squash?.[0],
      squash_merge_commit_message: squash?.[1],
      security_and_analysis: Object.keys(security).length > 0 ? security : void 0
    });
    const topicsChange = (i.addTopics?.length ?? 0) + (i.removeTopics?.length ?? 0) > 0;
    if (Object.keys(patch).length === 0 && !topicsChange)
      throw new SurfaceError(
        "usage",
        "nothing to change",
        "pass at least one setting or topic"
      );
    const after = Object.keys(patch).length > 0 ? await gh.rest("PATCH", `repos/${r.full}`, { body: patch }) : await gh.rest("GET", `repos/${r.full}`);
    const settings2 = repoSettings(after);
    if (!topicsChange) return settings2;
    const current = strings(
      at(await gh.rest("GET", `repos/${r.full}/topics`), "names"),
      "names"
    );
    const drop = new Set(i.removeTopics ?? []);
    const names3 = [.../* @__PURE__ */ new Set([...current, ...i.addTopics ?? []])].filter(
      (t) => !drop.has(t)
    );
    const put = await gh.rest("PUT", `repos/${settings2.repo}/topics`, {
      body: { names: names3 }
    });
    return { ...settings2, topics: strings(at(put, "names"), "names") };
  }
});

// packages/shared-skills/skills/github/scripts/src/repo-create.ts
var usage2 = (message, hint) => new SurfaceError("usage", message, hint);
var createOp = (gh) => op({
  description: "Create a repository on GitHub: empty, initialized with a README, .gitignore or license, or generated from a template. API-side only: it does not clone, push or link a local directory (gh's --clone, --push, --source, --remote). Replaces `gh repo create`.",
  input: s.object({
    name: s.string({ description: "New repository name." }),
    owner: s.optional(
      s.string({
        description: "Organization (or your own login) to own it; default the authenticated user."
      })
    ),
    visibility: s.enum(["public", "private", "internal"]),
    description: s.optional(s.string()),
    homepage: s.optional(s.string()),
    template: s.optional(
      s.string({
        description: "Template repository owner/name to generate from."
      })
    ),
    includeAllBranches: s.optional(
      s.boolean({
        description: "Copy every branch of the template, not only the default."
      })
    ),
    addReadme: s.optional(s.boolean()),
    gitignore: s.optional(
      s.string({ description: "gitignore template name, e.g. Node." })
    ),
    license: s.optional(s.string({ description: "License key, e.g. mit." })),
    team: s.optional(
      s.string({
        description: "Slug of the organization team granted access."
      })
    ),
    disableIssues: s.optional(s.boolean()),
    disableWiki: s.optional(s.boolean())
  }),
  annotations: writes,
  run: async (i) => {
    const hint = "see `gh repo create` for which options combine";
    if (i.includeAllBranches === true && i.template === void 0)
      throw usage2("includeAllBranches needs template", hint);
    if (i.template !== void 0 && (i.addReadme === true || i.gitignore !== void 0 || i.license !== void 0 || i.homepage !== void 0 || i.team !== void 0 || i.disableIssues === true || i.disableWiki === true))
      throw usage2(
        "template cannot combine with addReadme, gitignore, license, homepage, team, disableIssues or disableWiki",
        hint
      );
    if (i.template !== void 0) {
      const t = await gh.repo(i.template);
      const x2 = await gh.rest("POST", `repos/${t.full}/generate`, {
        body: defined3({
          owner: i.owner,
          name: i.name,
          description: i.description,
          include_all_branches: i.includeAllBranches,
          private: i.visibility !== "public"
        })
      });
      return repoSettings(
        i.visibility === "internal" ? await gh.rest("PATCH", `repos/${str(x2, "full_name")}`, {
          body: { visibility: "internal" }
        }) : x2
      );
    }
    let org;
    if (i.owner !== void 0) {
      const owner = await gh.rest("GET", `users/${enc(i.owner)}`);
      if (str(owner, "type") === "Organization") org = str(owner, "login");
      else if (str(await gh.rest("GET", "user"), "login").toLowerCase() !== i.owner.toLowerCase())
        throw usage2(
          `${i.owner} is another user`,
          "create under your own account or an organization"
        );
    }
    if (org === void 0 && (i.visibility === "internal" || i.team !== void 0))
      throw usage2(
        "internal visibility and team need an organization owner",
        hint
      );
    const teamId = org === void 0 || i.team === void 0 ? void 0 : num(
      await gh.rest("GET", `orgs/${enc(org)}/teams/${enc(i.team)}`),
      "id"
    );
    const x = await gh.rest(
      "POST",
      org === void 0 ? "user/repos" : `orgs/${enc(org)}/repos`,
      {
        body: defined3({
          name: i.name,
          description: i.description,
          homepage: i.homepage,
          ...org === void 0 ? { private: i.visibility === "private" } : { visibility: i.visibility },
          team_id: teamId,
          auto_init: i.addReadme === true ? true : void 0,
          gitignore_template: i.gitignore,
          license_template: i.license,
          has_issues: i.disableIssues === true ? false : void 0,
          has_wiki: i.disableWiki === true ? false : void 0
        })
      }
    );
    return repoSettings(x);
  }
});

// packages/shared-skills/skills/github/scripts/src/repo-list.ts
var FIELDS = `nameWithOwner description visibility isFork isArchived isTemplate
  primaryLanguage { name } repositoryTopics(first: 20) { nodes { topic { name } } }
  stargazerCount defaultBranchRef { name } pushedAt url`;
var PAGE = "pageInfo { hasNextPage endCursor }";
var OWNER_QUERY = `query($login: String!, $first: Int!, $after: String, $visibility: RepositoryVisibility, $isFork: Boolean, $isArchived: Boolean) {
  repositoryOwner(login: $login) {
    repositories(first: $first, after: $after, visibility: $visibility, isFork: $isFork, isArchived: $isArchived,
      ownerAffiliations: [OWNER], orderBy: { field: PUSHED_AT, direction: DESC }) { nodes { ${FIELDS} } ${PAGE} }
  }
}`;
var SEARCH_QUERY = `query($q: String!, $first: Int!, $after: String) {
  search(query: $q, type: REPOSITORY, first: $first, after: $after) { nodes { ... on Repository { ${FIELDS} } } ${PAGE} }
}`;
var listed2 = (n) => ({
  repo: str(n, "nameWithOwner"),
  description: optStr(n, "description"),
  visibility: str(n, "visibility").toLowerCase(),
  fork: bool(n, "isFork"),
  archived: bool(n, "isArchived"),
  template: bool(n, "isTemplate"),
  language: optStr(n, "primaryLanguage", "name"),
  topics: nodes(n, "repositoryTopics").flatMap((t) => {
    const name = optStr(t, "topic", "name");
    return name === null ? [] : [name];
  }),
  stars: optNum(n, "stargazerCount"),
  defaultBranch: optStr(n, "defaultBranchRef", "name"),
  pushedAt: optStr(n, "pushedAt"),
  url: str(n, "url")
});
var quote2 = (v) => /\s/.test(v) ? `"${v}"` : v;
var listOp = (gh) => op({
  description: "An owner's repositories, most recently pushed first; the authenticated user's when owner is omitted. Language and topic filters go through repository search, which can lag behind brand-new repositories. Replaces `gh repo list`.",
  input: s.object({
    owner: s.optional(
      s.string({ description: "User or organization login." })
    ),
    visibility: s.optional(s.enum(["public", "private", "internal"])),
    fork: s.optional(
      s.boolean({
        description: "true: only forks (gh --fork); false: only non-forks (gh --source)."
      })
    ),
    archived: s.optional(
      s.boolean({
        description: "true: only archived (gh --archived); false: omit archived (gh --no-archived)."
      })
    ),
    language: s.optional(s.string({ description: "Primary language." })),
    topics: s.optional(s.array(s.string())),
    limit: limitField(30)
  }),
  annotations: reads,
  run: async ({
    owner,
    visibility,
    fork,
    archived,
    language,
    topics,
    limit
  }) => {
    const login3 = owner ?? str(
      await gh.graphql("query { viewer { login } }", {}),
      "viewer",
      "login"
    );
    const searching = language !== void 0 || (topics?.length ?? 0) > 0;
    const [query, base2, path] = searching ? [
      SEARCH_QUERY,
      {
        q: [
          `user:${login3}`,
          fork === void 0 ? "fork:true" : fork ? "fork:only" : "fork:false",
          archived === void 0 ? void 0 : `archived:${archived}`,
          visibility === void 0 ? void 0 : `is:${visibility}`,
          language === void 0 ? void 0 : `language:${quote2(language)}`,
          ...(topics ?? []).map((t) => `topic:${quote2(t)}`),
          "sort:updated"
        ].filter((part) => part !== void 0).join(" ")
      },
      ["search"]
    ] : [
      OWNER_QUERY,
      {
        login: login3,
        visibility: visibility?.toUpperCase() ?? null,
        isFork: fork ?? null,
        isArchived: archived ?? null
      },
      ["repositoryOwner", "repositories"]
    ];
    const want = limit ?? 30;
    const items = [];
    let after = null;
    let hasNextPage = false;
    do {
      const data = await gh.graphql(query, {
        ...base2,
        first: Math.min(100, want - items.length),
        after
      });
      if (!searching && at(data, "repositoryOwner") === null)
        throw new SurfaceError(
          "not_found",
          `no user or organization ${login3}`,
          "check the owner login"
        );
      const conn = at(data, ...path);
      items.push(...nodes(conn).map(listed2));
      hasNextPage = bool(conn, "pageInfo", "hasNextPage");
      after = hasNextPage ? optStr(conn, "pageInfo", "endCursor") : null;
    } while (after !== null && items.length < want);
    return { owner: login3, items: items.slice(0, want), truncated: hasNextPage || items.length > want };
  }
});

// packages/shared-skills/skills/github/scripts/src/repo-sync.ts
var refPath2 = (kind, branch) => `git/${kind}/heads/${branch.split("/").map(enc).join("/")}`;
var syncOp = (gh) => op({
  description: "Update a branch of a repository on GitHub: without source, merge it from the fork's upstream (falling back to a forced reset to the parent when force is set and the merge conflicts); with source, move it to the source branch's head, fast-forward only unless force. No local checkout is touched. Replaces `gh repo sync` for a remote repository.",
  input: s.object({
    repo: repoField,
    branch: s.optional(
      s.string({
        description: "Branch to sync; default the destination's default branch (with source: the source's)."
      })
    ),
    source: s.optional(
      s.string({ description: "Source repository owner/name." })
    ),
    force: s.optional(
      s.boolean({
        description: "Hard reset the branch to the source, discarding its own commits."
      })
    )
  }),
  annotations: writes,
  run: async ({ repo, branch, source, force }) => {
    const r = await gh.repo(repo);
    const fromSource = async (src) => {
      const name2 = branch ?? str(await gh.rest("GET", `repos/${src}`), "default_branch");
      const sha = str(
        await gh.rest("GET", `repos/${src}/${refPath2("ref", name2)}`),
        "object",
        "sha"
      );
      await gh.rest("PATCH", `repos/${r.full}/${refPath2("refs", name2)}`, {
        body: { sha, force: force === true }
      });
      return {
        repo: r.full,
        branch: name2,
        source: src,
        sha,
        mergeType: force === true ? "reset" : "fast-forward"
      };
    };
    if (source !== void 0) return fromSource((await gh.repo(source)).full);
    const dest = await gh.rest("GET", `repos/${r.full}`);
    const name = branch ?? str(dest, "default_branch");
    try {
      const m = await gh.rest("POST", `repos/${r.full}/merge-upstream`, {
        body: { branch: name }
      });
      return {
        repo: r.full,
        branch: name,
        source: optStr(dest, "parent", "full_name"),
        sha: null,
        mergeType: optStr(m, "merge_type")
      };
    } catch (error) {
      const parent = optStr(dest, "parent", "full_name");
      if (force === true && parent !== null && error instanceof SurfaceError && error.kind === "conflict")
        return fromSource(parent);
      throw error;
    }
  }
});

// packages/shared-skills/skills/github/scripts/src/repo-url.ts
var segments = (path) => path.split("/").filter(Boolean).map(enc).join("/");
var usage3 = (message) => new SurfaceError(
  "usage",
  message,
  "see the field descriptions of `repo url`"
);
var urlOp = (gh) => op({
  description: "The github.com URL of a repository, an issue or pull request, a file or directory (optionally at a branch or commit and line), a commit, or a repository page. Opens nothing. Replaces `gh browse -n`.",
  input: s.object({
    repo: repoField,
    number: s.optional(
      s.integer({ description: "Issue or pull request number." })
    ),
    path: s.optional(
      s.string({
        description: "File or directory path from the repository root."
      })
    ),
    line: s.optional(s.integer({ description: "Line to point at in path." })),
    endLine: s.optional(
      s.integer({ description: "Last line of a range starting at line." })
    ),
    blame: s.optional(s.boolean({ description: "Blame view of path." })),
    branch: s.optional(
      s.string({
        description: "Branch for path, or the branch's tree alone."
      })
    ),
    commit: s.optional(
      s.string({
        description: "Commit SHA: the version of path, or the commit page alone."
      })
    ),
    page: s.optional(
      s.enum(["settings", "wiki", "releases", "actions", "projects"])
    )
  }),
  annotations: reads,
  run: async ({
    repo,
    number,
    path,
    line,
    endLine,
    blame,
    branch,
    commit,
    page: page2
  }) => {
    const located = path !== void 0 || branch !== void 0 || commit !== void 0;
    if ([number !== void 0, page2 !== void 0, located].filter(Boolean).length > 1)
      throw usage3("pass only one of number, page, or path/branch/commit");
    if (branch !== void 0 && commit !== void 0)
      throw usage3("pass branch or commit, not both");
    if (path === void 0 && (line !== void 0 || blame === true))
      throw usage3("line and blame need a path");
    if (endLine !== void 0 && line === void 0)
      throw usage3("endLine needs line");
    const r = await gh.repo(repo);
    const base2 = `https://github.com/${r.full}`;
    const at2 = (suffix) => ({
      repo: r.full,
      url: `${base2}/${suffix}`
    });
    if (number !== void 0) return at2(`issues/${number}`);
    if (page2 !== void 0) return at2(page2);
    if (path === void 0) {
      if (commit !== void 0) return at2(`commit/${enc(commit)}`);
      if (branch !== void 0) return at2(`tree/${segments(branch)}`);
      return { repo: r.full, url: base2 };
    }
    const ref = branch ?? commit ?? str(await gh.rest("GET", `repos/${r.full}`), "default_branch");
    const view = blame === true ? "blame" : line === void 0 ? "tree" : "blob";
    const plain = view === "blob" && /\.(md|markdown)$/i.test(path) ? "?plain=1" : "";
    const anchor = line === void 0 ? "" : `#L${line}${endLine === void 0 ? "" : `-L${endLine}`}`;
    return at2(`${view}/${segments(ref)}/${segments(path)}${plain}${anchor}`);
  }
});

// packages/shared-skills/skills/github/scripts/src/repo-admin.ts
var usage4 = (message, hint) => new SurfaceError("usage", message, hint);
var archiveOp = (gh, archived, description) => op({
  description,
  input: s.object({ repo: repoField }),
  annotations: writes,
  run: async ({ repo }) => {
    const r = await gh.repo(repo);
    const x = await gh.rest("PATCH", `repos/${r.full}`, {
      body: { archived }
    });
    return { repo: str(x, "full_name"), archived: bool(x, "archived") };
  }
});
var repoAdminOps = (gh) => ({
  create: createOp(gh),
  edit: editOp(gh),
  delete: op({
    description: "Delete a repository permanently, with its issues, pull requests and wiki. `confirm` must equal its owner/name. Needs the token's delete_repo scope. Replaces `gh repo delete --yes`.",
    input: s.object({
      repo: repoField,
      confirm: s.string({
        description: "The repository's owner/name, typed out to confirm."
      })
    }),
    annotations: irreversible,
    run: async ({ repo, confirm }) => {
      const r = await gh.repo(repo);
      if (confirm !== r.full)
        throw usage4(
          `confirm must be ${r.full}`,
          "pass the exact owner/name of the repository to delete"
        );
      await gh.rest("DELETE", `repos/${r.full}`);
      return { repo: r.full, deleted: true };
    }
  }),
  archive: archiveOp(
    gh,
    true,
    "Archive a repository: it becomes read-only until unarchived. Replaces `gh repo archive --yes`."
  ),
  unarchive: archiveOp(
    gh,
    false,
    "Unarchive a repository so it accepts pushes, issues and pull requests again. Replaces `gh repo unarchive --yes`."
  ),
  rename: op({
    description: "Rename a repository; GitHub redirects the old name. Returns the new owner/name. Replaces `gh repo rename --yes`.",
    input: s.object({ repo: repoField, newName: s.string() }),
    annotations: writes,
    run: async ({ repo, newName }) => {
      const r = await gh.repo(repo);
      const x = await gh.rest("PATCH", `repos/${r.full}`, {
        body: { name: newName }
      });
      return {
        repo: r.full,
        newRepo: str(x, "full_name"),
        url: str(x, "html_url")
      };
    }
  }),
  fork: op({
    description: "Fork a repository to your account or an organization. GitHub creates the fork asynchronously, so its contents can take a moment to appear. API-side only: no clone or git remote. Replaces `gh repo fork`.",
    input: s.object({
      repo: repoField,
      org: s.optional(
        s.string({ description: "Organization to own the fork." })
      ),
      forkName: s.optional(s.string()),
      defaultBranchOnly: s.optional(s.boolean())
    }),
    annotations: writes,
    run: async ({ repo, org, forkName, defaultBranchOnly }) => {
      const r = await gh.repo(repo);
      const x = await gh.rest("POST", `repos/${r.full}/forks`, {
        body: defined3({
          organization: org,
          name: forkName,
          default_branch_only: defaultBranchOnly
        })
      });
      return {
        repo: r.full,
        fork: str(x, "full_name"),
        defaultBranch: str(x, "default_branch"),
        url: str(x, "html_url")
      };
    }
  }),
  list: listOp(gh),
  sync: syncOp(gh),
  url: urlOp(gh)
});

// packages/shared-skills/skills/github/scripts/src/repo-content.ts
import { isAbsolute as isAbsolute2, resolve as resolve3 } from "node:path";
var segments2 = (path) => path.split("/").filter(Boolean).map(enc).join("/");
var contentsPath = (full, path) => {
  const rel = segments2(path ?? "");
  return rel === "" ? `repos/${full}/contents` : `repos/${full}/contents/${rel}`;
};
var refField3 = s.optional(
  s.string({
    description: "Branch, tag or commit; default the default branch."
  })
);
var directoryOverflow = async (gh, owner, name, expression, count) => {
  const data = await gh.graphql(
    "query($owner:String!,$name:String!,$expression:String!){repository(owner:$owner,name:$name){object(expression:$expression){... on Tree{entries{name}}}}}",
    { owner, name, expression }
  );
  return arr(at(data, "repository", "object", "entries"), "tree entries").length > count;
};
var textOf = (bytes) => {
  if (bytes.includes(0)) return void 0;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    if (error instanceof TypeError) return void 0;
    throw error;
  }
};
var repoContentOps = (gh) => ({
  readDir: op({
    description: "Entries of a directory in a repository (root when path is omitted) with type, size and blob SHA. Replaces `gh repo read-dir`.",
    input: s.object({
      repo: repoField,
      path: s.optional(s.string()),
      ref: refField3
    }),
    annotations: reads,
    run: async ({ repo, path, ref }) => {
      const r = await gh.repo(repo);
      const body2 = await gh.rest("GET", contentsPath(r.full, path), {
        query: { ref }
      });
      if (!Array.isArray(body2))
        throw new SurfaceError(
          "usage",
          `${path ?? ""} is a ${optStr(body2, "type") ?? "file"}, not a directory`,
          "read it with `repo readFile`"
        );
      return {
        repo: r.full,
        path: path ?? "",
        ref: ref ?? null,
        // The unpaged Contents API caps directory responses at 1,000 entries.
        truncated: body2.length >= 1e3 && await directoryOverflow(
          gh,
          r.owner,
          r.name,
          `${ref ?? "HEAD"}:${(path ?? "").split("/").filter(Boolean).join("/")}`,
          body2.length
        ),
        items: arr(body2, "entries").map((e) => ({
          name: str(e, "name"),
          path: str(e, "path"),
          type: str(e, "type"),
          size: optNum(e, "size"),
          sha: str(e, "sha")
        }))
      };
    }
  }),
  readFile: op({
    description: "A file's text with its size and blob SHA. With output, or for binary content (which then requires output), the bytes are written to that local path instead and the path is returned; an existing file is kept unless clobber. Replaces `gh repo read-file`.",
    input: s.object({
      repo: repoField,
      path: s.string(),
      ref: refField3,
      output: s.optional(
        s.string({ description: "Local path to write the bytes to." })
      ),
      clobber: s.optional(
        s.boolean({ description: "Overwrite output if it exists." })
      )
    }),
    annotations: reads,
    run: async ({ repo, path, ref, output, clobber }) => {
      const r = await gh.repo(repo);
      const where2 = contentsPath(r.full, path);
      const meta = await gh.rest("GET", where2, { query: { ref } });
      if (Array.isArray(meta) || str(meta, "type") !== "file")
        throw new SurfaceError(
          "usage",
          `${path} is ${Array.isArray(meta) ? "a directory" : `a ${str(meta, "type")}${optStr(meta, "target") === null ? "" : ` to ${optStr(meta, "target")}`}`}, not a file`,
          "list a directory with `repo readDir`"
        );
      const bytes = optStr(meta, "encoding") === "base64" ? new Uint8Array(Buffer.from(str(meta, "content"), "base64")) : await gh.bytes(
        ref === void 0 ? where2 : `${where2}?ref=${enc(ref)}`,
        "application/vnd.github.raw+json"
      );
      const base2 = {
        repo: r.full,
        path,
        ref: ref ?? null,
        sha: str(meta, "sha"),
        size: num(meta, "size")
      };
      const text2 = output === void 0 ? textOf(bytes) : void 0;
      if (text2 !== void 0) return { ...base2, content: text2 };
      if (output === void 0)
        throw new SurfaceError(
          "usage",
          `${path} is binary`,
          "pass output to write it to a local file"
        );
      const target3 = resolve3(output);
      if (clobber !== true && await Bun.file(target3).exists())
        throw new SurfaceError(
          "usage",
          `${target3} already exists`,
          "pass clobber: true to overwrite it"
        );
      await Bun.write(target3, bytes);
      return { ...base2, output: target3 };
    }
  }),
  clone: op({
    description: "Clone a repository over https into a new local directory; when it is a fork, add the parent as a remote (`upstream` by default) and fetch it, as gh does. The clone and fetch authenticate with this SDK's token through a one-off credential helper in the git child's environment (never argv, the remote URL or .git/config); later git commands in the checkout (hooks, filters) get no token, and your own credential helpers are not consulted for github.com. Replaces `gh repo clone`.",
    input: s.object({
      repo: s.string({ description: "owner/name or a github.com URL." }),
      dir: s.string({ description: "Absolute path of the new checkout." }),
      gitFlags: s.optional(
        s.array(s.string(), {
          description: 'Extra `git clone` flags, e.g. ["--depth", "1"].'
        })
      ),
      upstreamRemoteName: s.optional(
        s.string({
          description: "Remote name for a fork's parent (default upstream)."
        })
      ),
      noUpstream: s.optional(
        s.boolean({
          description: "Do not add the parent of a fork as a remote."
        })
      )
    }),
    annotations: writes,
    run: async ({ repo, dir, gitFlags, upstreamRemoteName, noUpstream }) => {
      if (!isAbsolute2(dir))
        throw new SurfaceError(
          "usage",
          `dir must be absolute: ${dir}`,
          "pass the full path of the new checkout"
        );
      const r = await gh.repo(repo);
      const x = await gh.rest("GET", `repos/${r.full}`);
      const full = str(x, "full_name");
      const https = (name) => `https://github.com/${name}.git`;
      await gh.git(
        ["clone", ...gitFlags ?? [], "--", https(full), dir],
        process.cwd()
      );
      const parent = at(x, "parent");
      if (parent === void 0 || noUpstream === true)
        return { repo: full, dir, upstream: null };
      const remote = upstreamRemoteName ?? "upstream";
      const parentFull = str(parent, "full_name");
      await gh.git(
        [
          "remote",
          "add",
          "-t",
          str(parent, "default_branch"),
          remote,
          https(parentFull)
        ],
        dir
      );
      await gh.git(["fetch", remote], dir);
      await gh.git(["config", `remote.${remote}.gh-resolved`, "base"], dir);
      return { repo: full, dir, upstream: { remote, repo: parentFull } };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/refs.ts
var refPath3 = (name) => name.split("/").map(enc).join("/");
var commitOf = async (gh, r, from) => /^[0-9a-f]{40}$/i.test(from) ? from : str(await gh.rest("GET", `repos/${r.full}/commits/${enc(from)}`), "sha");
var confirmField = s.optional(
  s.string({ description: "Must equal the branch or tag name; deleting cannot be undone." })
);
var refOps = (gh, kind) => {
  const prefix = kind === "branch" ? "heads" : "tags";
  return {
    create: op({
      description: `Create a ${kind} at a commit, branch or tag (default: the default branch). Replaces \`gh api -X POST .../git/refs\`.`,
      input: s.object({
        repo: repoField,
        name: s.string({ description: `New ${kind} name.` }),
        from: s.optional(s.string({ description: "Commit SHA, branch or tag to start from." }))
      }),
      annotations: writes,
      run: async ({ repo, name, from }) => {
        const r = await gh.repo(repo);
        const start = from ?? str(await gh.rest("GET", `repos/${r.full}`), "default_branch");
        const sha = await commitOf(gh, r, start);
        await gh.rest("POST", `repos/${r.full}/git/refs`, { body: { ref: `refs/${prefix}/${name}`, sha } });
        return { repo: r.full, name, sha };
      }
    }),
    delete: op({
      description: `Delete a ${kind}; confirm must repeat its name. Replaces \`gh api -X DELETE .../git/refs/${prefix}/{name}\`.`,
      input: s.object({ repo: repoField, name: s.string(), confirm: confirmField }),
      annotations: irreversible,
      run: async ({ repo, name, confirm }) => {
        if (confirm !== name)
          throw new SurfaceError("usage", `deleting ${kind} ${name} needs confirm: "${name}"`, "repeat the name to confirm");
        const r = await gh.repo(repo);
        await gh.rest("DELETE", `repos/${r.full}/git/refs/${prefix}/${refPath3(name)}`);
        return { repo: r.full, name, deleted: true };
      }
    })
  };
};
var branchOps = (gh) => ({
  list: op({
    description: "Branches with their head SHA and protection flag; prefix keeps only names starting with it (through matching refs). truncated says the limit cut the list. Replaces `gh api .../branches` and `.../git/matching-refs/heads/...`.",
    input: s.object({
      repo: repoField,
      prefix: s.optional(s.string({ description: "Only branches whose name starts with this." })),
      protected: s.optional(s.boolean({ description: "Only protected (true) or unprotected (false) branches." })),
      limit: limitField(100)
    }),
    annotations: reads,
    run: async ({ repo, prefix, protected: guarded, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 100;
      const raw = prefix === void 0 ? (await gh.list(`repos/${r.full}/branches`, max + 1, {
        query: { protected: guarded === void 0 ? void 0 : String(guarded) }
      })).map((b) => ({ name: str(b, "name"), sha: str(b, "commit", "sha"), protected: bool(b, "protected") })) : (await gh.list(`repos/${r.full}/git/matching-refs/heads/${refPath3(prefix)}`, max + 1)).map((ref) => ({
        name: str(ref, "ref").replace(/^refs\/heads\//, ""),
        sha: str(ref, "object", "sha"),
        protected: null
      }));
      return { repo: r.full, items: raw.slice(0, max), truncated: raw.length > max };
    }
  }),
  view: op({
    description: "One branch: head commit, protection flag and required status checks. Replaces `gh api .../branches/{name}`.",
    input: s.object({ repo: repoField, name: s.string() }),
    annotations: reads,
    run: async ({ repo, name }) => {
      const r = await gh.repo(repo);
      const b = await gh.rest("GET", `repos/${r.full}/branches/${refPath3(name)}`);
      return {
        repo: r.full,
        name: str(b, "name"),
        sha: str(b, "commit", "sha"),
        subject: (optStr(b, "commit", "commit", "message") ?? "").split("\n", 1)[0] ?? "",
        committedAt: optStr(b, "commit", "commit", "committer", "date"),
        protected: bool(b, "protected"),
        requiredChecks: arr(at(b, "protection", "required_status_checks", "contexts") ?? [], "contexts").filter(
          (c) => typeof c === "string"
        )
      };
    }
  }),
  ...refOps(gh, "branch")
});
var tagOps = (gh) => ({
  list: op({
    description: "Tags with the commit each points to, newest created first as GitHub orders them; prefix keeps only names starting with it. Replaces `gh api .../tags` and `.../git/matching-refs/tags/...`.",
    input: s.object({ repo: repoField, prefix: s.optional(s.string()), limit: limitField(100) }),
    annotations: reads,
    run: async ({ repo, prefix, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 100;
      const raw = prefix === void 0 ? (await gh.list(`repos/${r.full}/tags`, max + 1)).map((t) => ({ name: str(t, "name"), sha: str(t, "commit", "sha") })) : (await gh.list(`repos/${r.full}/git/matching-refs/tags/${refPath3(prefix)}`, max + 1)).map((ref) => ({
        name: str(ref, "ref").replace(/^refs\/tags\//, ""),
        sha: str(ref, "object", "sha")
      }));
      return { repo: r.full, items: raw.slice(0, max), truncated: raw.length > max };
    }
  }),
  view: op({
    description: "One tag: the commit it points to, and for an annotated tag its message and tagger. Replaces `gh api .../git/ref/tags/{name}` plus `.../git/tags/{sha}`.",
    input: s.object({ repo: repoField, name: s.string() }),
    annotations: reads,
    run: async ({ repo, name }) => {
      const r = await gh.repo(repo);
      const ref = await gh.rest("GET", `repos/${r.full}/git/ref/tags/${refPath3(name)}`);
      const object = str(ref, "object", "sha");
      if (str(ref, "object", "type") !== "tag") return { repo: r.full, name, sha: object, annotated: false };
      const tag = await gh.rest("GET", `repos/${r.full}/git/tags/${object}`);
      return {
        repo: r.full,
        name,
        sha: str(tag, "object", "sha"),
        annotated: true,
        message: optStr(tag, "message"),
        tagger: optStr(tag, "tagger", "name"),
        taggedAt: optStr(tag, "tagger", "date")
      };
    }
  }),
  ...refOps(gh, "tag")
});
var compareOp = (gh) => op({
  description: "Compare two refs (branch, tag or SHA): status (ahead, behind, diverged, identical), ahead and behind counts, merge base, the commits in head not in base and the changed files. Replaces `gh api .../compare/{base}...{head}`.",
  input: s.object({
    repo: repoField,
    base: s.string(),
    head: s.string({ description: "Ref to compare; owner:branch for a fork." }),
    files: s.optional(s.boolean({ description: "Include changed files (default true)." })),
    limit: limitField(250)
  }),
  annotations: reads,
  run: async ({ repo, base: base2, head, files, limit }) => {
    const r = await gh.repo(repo);
    const res = await gh.rest("GET", `repos/${r.full}/compare/${enc(base2)}...${enc(head)}`, {
      query: { per_page: Math.min(limit ?? 250, 250) }
    });
    const commits = arr(at(res, "commits") ?? [], "commits");
    const changed = arr(at(res, "files") ?? [], "files");
    return {
      repo: r.full,
      base: base2,
      head,
      status: str(res, "status"),
      ahead: num(res, "ahead_by"),
      behind: num(res, "behind_by"),
      mergeBase: optStr(res, "merge_base_commit", "sha"),
      totalCommits: optNum(res, "total_commits") ?? commits.length,
      commits: commits.map((c) => ({
        sha: str(c, "sha"),
        subject: str(c, "commit", "message").split("\n", 1)[0] ?? "",
        author: optStr(c, "author", "login") ?? optStr(c, "commit", "author", "name")
      })),
      ...files === false ? {} : {
        files: changed.map((f) => ({
          path: str(f, "filename"),
          status: str(f, "status"),
          additions: num(f, "additions"),
          deletions: num(f, "deletions")
        }))
      },
      truncated: (optNum(res, "total_commits") ?? commits.length) > commits.length
    };
  }
});

// packages/shared-skills/skills/github/scripts/src/repo-extras.ts
var idField2 = (what) => s.integer({ description: `${what} id.` });
var autolink = (x) => ({
  id: num(x, "id"),
  keyPrefix: str(x, "key_prefix"),
  urlTemplate: str(x, "url_template"),
  alphanumeric: bool(x, "is_alphanumeric")
});
var deployKey = (x) => ({
  id: num(x, "id"),
  title: optStr(x, "title"),
  key: str(x, "key"),
  readOnly: bool(x, "read_only"),
  createdAt: optStr(x, "created_at")
});
var license = (x) => ({
  key: str(x, "key"),
  name: str(x, "name"),
  spdxId: optStr(x, "spdx_id")
});
var repoExtraOps = (gh) => ({
  compare: compareOp(gh),
  autolink: {
    list: op({
      description: "Autolink references of a repository. Replaces `gh repo autolink list`.",
      input: s.object({ repo: repoField }),
      annotations: reads,
      run: async ({ repo }) => {
        const r = await gh.repo(repo);
        const body2 = await gh.rest("GET", `repos/${r.full}/autolinks`);
        return { repo: r.full, items: arr(body2, "autolinks").map(autolink), truncated: false };
      }
    }),
    view: op({
      description: "One autolink reference. Replaces `gh repo autolink view`.",
      input: s.object({ repo: repoField, id: idField2("Autolink") }),
      annotations: reads,
      run: async ({ repo, id }) => {
        const r = await gh.repo(repo);
        return {
          repo: r.full,
          ...autolink(await gh.rest("GET", `repos/${r.full}/autolinks/${id}`))
        };
      }
    }),
    create: op({
      description: "Add an autolink: text starting with keyPrefix links to urlTemplate with <num> replaced. Alphanumeric references unless numeric. Replaces `gh repo autolink create`.",
      input: s.object({
        repo: repoField,
        keyPrefix: s.string({
          description: "Prefix that triggers the link, e.g. TICKET-."
        }),
        urlTemplate: s.string({
          description: "URL containing <num>, e.g. https://example.com/t/<num>."
        }),
        numeric: s.optional(
          s.boolean({ description: "Match only digits after the prefix." })
        )
      }),
      annotations: writes,
      run: async ({ repo, keyPrefix, urlTemplate, numeric }) => {
        const r = await gh.repo(repo);
        const x = await gh.rest("POST", `repos/${r.full}/autolinks`, {
          body: {
            key_prefix: keyPrefix,
            url_template: urlTemplate,
            is_alphanumeric: numeric !== true
          }
        });
        return { repo: r.full, ...autolink(x) };
      }
    }),
    delete: op({
      description: "Delete an autolink reference. Replaces `gh repo autolink delete --yes`.",
      input: s.object({ repo: repoField, id: idField2("Autolink") }),
      annotations: irreversible,
      run: async ({ repo, id }) => {
        const r = await gh.repo(repo);
        await gh.rest("DELETE", `repos/${r.full}/autolinks/${id}`);
        return { repo: r.full, id, deleted: true };
      }
    })
  },
  deployKey: {
    list: op({
      description: "Deploy keys of a repository. Replaces `gh repo deploy-key list`.",
      input: s.object({ repo: repoField, limit: limitField(100) }),
      annotations: reads,
      run: async ({ repo, limit }) => {
        const r = await gh.repo(repo);
        const max = limit ?? 100;
        const raw = await gh.list(`repos/${r.full}/keys`, max + 1);
        return { repo: r.full, items: raw.slice(0, max).map(deployKey), truncated: raw.length > max };
      }
    }),
    add: op({
      description: "Add a deploy key from its public key text, read-only unless allowWrite. Replaces `gh repo deploy-key add`.",
      input: s.object({
        repo: repoField,
        key: s.string({
          description: "Public key text, e.g. the contents of id_ed25519.pub."
        }),
        title: s.optional(s.string()),
        allowWrite: s.optional(s.boolean({ description: "Let the key push." }))
      }),
      annotations: writes,
      run: async ({ repo, key, title, allowWrite }) => {
        const r = await gh.repo(repo);
        const x = await gh.rest("POST", `repos/${r.full}/keys`, {
          body: {
            key: key.trim(),
            read_only: allowWrite !== true,
            ...title === void 0 ? {} : { title }
          }
        });
        return { repo: r.full, ...deployKey(x) };
      }
    }),
    delete: op({
      description: "Remove a deploy key. Replaces `gh repo deploy-key delete`.",
      input: s.object({ repo: repoField, id: idField2("Deploy key") }),
      annotations: irreversible,
      run: async ({ repo, id }) => {
        const r = await gh.repo(repo);
        await gh.rest("DELETE", `repos/${r.full}/keys/${id}`);
        return { repo: r.full, id, deleted: true };
      }
    })
  },
  gitignore: {
    list: op({
      description: "Names of GitHub's gitignore templates. Replaces `gh repo gitignore list`.",
      input: s.object({}),
      annotations: reads,
      run: async () => ({
        items: strings(
          await gh.rest("GET", "gitignore/templates"),
          "templates"
        ),
        truncated: false
      })
    }),
    view: op({
      description: "One gitignore template's text. Replaces `gh repo gitignore view`.",
      input: s.object({
        name: s.string({
          description: "Template name, e.g. Node (case-sensitive)."
        })
      }),
      annotations: reads,
      run: async ({ name }) => {
        const x = await gh.rest("GET", `gitignore/templates/${enc(name)}`);
        return { name: str(x, "name"), source: str(x, "source") };
      }
    })
  },
  license: {
    list: op({
      description: "Commonly used licenses with their keys and SPDX ids. Replaces `gh repo license list`.",
      input: s.object({}),
      annotations: reads,
      run: async () => {
        const max = 30;
        const raw = await gh.list("licenses", max + 1);
        return { items: raw.slice(0, max).map(license), truncated: raw.length > max };
      }
    }),
    view: op({
      description: "One license's text, summary, permissions, conditions and limitations, by key or SPDX id. Replaces `gh repo license view`.",
      input: s.object({
        license: s.string({
          description: "License key or SPDX id, e.g. mit or Apache-2.0."
        })
      }),
      annotations: reads,
      run: async ({ license: key }) => {
        const x = await gh.rest("GET", `licenses/${enc(key.toLowerCase())}`);
        return {
          ...license(x),
          description: optStr(x, "description"),
          implementation: optStr(x, "implementation"),
          permissions: strings(at(x, "permissions") ?? [], "permissions"),
          conditions: strings(at(x, "conditions") ?? [], "conditions"),
          limitations: strings(at(x, "limitations") ?? [], "limitations"),
          body: str(x, "body"),
          url: optStr(x, "html_url")
        };
      }
    })
  }
});

// packages/shared-skills/skills/github/scripts/src/repos.ts
var release = (x) => ({
  tag: str(x, "tag_name"),
  name: optStr(x, "name"),
  draft: bool(x, "draft"),
  prerelease: bool(x, "prerelease"),
  target: optStr(x, "target_commitish"),
  publishedAt: optStr(x, "published_at"),
  url: str(x, "html_url")
});
var repoOps = (gh) => ({
  view: op({
    description: "Repository facts: default branch, visibility, archived, description, fork parent and root source (owner/name), counts, topics, and the merge settings (allowed merge methods, auto-merge, delete branch on merge, update branch). Replaces `gh repo view --json` including squashMergeAllowed, deleteBranchOnMerge and autoMergeAllowed.",
    input: s.object({ repo: repoField }),
    annotations: reads,
    run: async ({ repo }) => {
      const r = await gh.repo(repo);
      const x = await gh.rest("GET", `repos/${r.full}`);
      return {
        repo: str(x, "full_name"),
        description: optStr(x, "description"),
        defaultBranch: str(x, "default_branch"),
        visibility: optStr(x, "visibility"),
        private: bool(x, "private"),
        archived: bool(x, "archived"),
        fork: bool(x, "fork"),
        parent: optStr(x, "parent", "full_name"),
        source: optStr(x, "source", "full_name"),
        stars: optNum(x, "stargazers_count"),
        openIssues: optNum(x, "open_issues_count"),
        topics: arr(at(x, "topics") ?? [], "topics").filter(
          (t) => typeof t === "string"
        ),
        pushedAt: optStr(x, "pushed_at"),
        url: str(x, "html_url"),
        merge: {
          mergeCommit: at(x, "allow_merge_commit") !== false,
          squash: at(x, "allow_squash_merge") !== false,
          rebase: at(x, "allow_rebase_merge") !== false,
          autoMerge: at(x, "allow_auto_merge") === true,
          deleteBranchOnMerge: at(x, "delete_branch_on_merge") === true,
          updateBranch: at(x, "allow_update_branch") === true
        }
      };
    }
  })
});
var releaseOps = (gh) => ({
  list: op({
    description: "Releases, newest first, drafts included when the token can see them. Replaces `gh release list`.",
    input: s.object({ repo: repoField, limit: limitField(20) }),
    annotations: reads,
    run: async ({ repo, limit }) => {
      const r = await gh.repo(repo);
      const max = limit ?? 20;
      const raw = await gh.list(`repos/${r.full}/releases`, max + 1);
      return { repo: r.full, items: raw.slice(0, max).map(release), truncated: raw.length > max };
    }
  }),
  view: op({
    description: "One release by tag (latest when omitted), drafts included, with its id, notes and assets (with ids). Replaces `gh release view`.",
    input: s.object({ repo: repoField, tag: s.optional(s.string()) }),
    annotations: reads,
    run: async ({ repo, tag }) => {
      const r = await gh.repo(repo);
      const x = tag === void 0 ? await gh.rest("GET", `repos/${r.full}/releases/latest`) : await findRelease(gh, r.full, tag);
      return {
        repo: r.full,
        ...release(x),
        body: optStr(x, "body") ?? "",
        id: num(x, "id"),
        assets: arr(at(x, "assets") ?? [], "assets").map((a) => ({
          id: num(a, "id"),
          name: str(a, "name"),
          size: num(a, "size"),
          downloads: num(a, "download_count"),
          url: str(a, "browser_download_url")
        }))
      };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/ruleset-shape.ts
var repoOrg = {
  repo: s.optional(
    s.string({
      description: "owner/name (a github.com URL works too). Defaults to the git origin of the current directory; ignored with org."
    })
  ),
  org: s.optional(
    s.string({ description: "Organization, for an org-level ruleset." })
  )
};
var idField3 = s.integer({ description: "Ruleset id." });
var rule = s.object({
  type: s.string(),
  parameters: s.optional(s.record(s.unknown()))
});
var bypassActor = s.object({
  actorId: s.optional(
    s.integer({ description: "Omit for OrganizationAdmin / DeployKey." })
  ),
  actorType: s.enum([
    "Integration",
    "OrganizationAdmin",
    "RepositoryRole",
    "Team",
    "DeployKey"
  ]),
  bypassMode: s.optional(s.enum(["always", "pull_request", "exempt"]))
});
var fields = {
  target: s.enum(["branch", "tag", "push"]),
  enforcement: s.enum(["active", "disabled", "evaluate"]),
  include: s.optional(
    s.array(s.string(), {
      description: 'Ref name patterns, e.g. "~DEFAULT_BRANCH", "refs/heads/main", "~ALL".'
    })
  ),
  exclude: s.optional(s.array(s.string())),
  conditions: s.optional(
    s.record(s.unknown(), {
      description: "Other GitHub condition objects set beside ref_name, e.g. repository_name for an org ruleset."
    })
  ),
  bypassActors: s.optional(s.array(bypassActor)),
  rules: s.optional(
    s.array(rule, {
      description: "GitHub rule objects ({ type, parameters }), sent unchanged."
    })
  )
};
var scopeOf = async (gh, repo, org) => {
  if (org !== void 0) return { path: `orgs/${enc(org)}`, out: { org } };
  const r = await gh.repo(repo);
  return { path: `repos/${r.full}`, out: { repo: r.full } };
};
var summary2 = (x) => ({
  id: num(x, "id"),
  name: str(x, "name"),
  target: optStr(x, "target"),
  enforcement: str(x, "enforcement"),
  source: optStr(x, "source"),
  sourceType: optStr(x, "source_type"),
  updatedAt: optStr(x, "updated_at"),
  url: optStr(x, "_links", "html", "href")
});
var detail = (x) => ({
  ...summary2(x),
  conditions: isObj(at(x, "conditions")) ? at(x, "conditions") : null,
  bypassActors: arr(at(x, "bypass_actors") ?? [], "bypass_actors").map((a) => ({
    actorId: optNum(a, "actor_id"),
    actorType: str(a, "actor_type"),
    bypassMode: optStr(a, "bypass_mode")
  })),
  rules: arr(at(x, "rules") ?? [], "rules")
});

// packages/shared-skills/skills/github/scripts/src/rulesets-write.ts
var body = (f, current) => {
  const existing = at(current, "conditions");
  const refName = at(existing, "ref_name");
  const keepList = (key) => [
    ...arr(at(refName, key) ?? [], key)
  ];
  const touchesRefs = f.include !== void 0 || f.exclude !== void 0;
  const conditions = touchesRefs || f.conditions !== void 0 ? {
    ...isObj(existing) ? existing : {},
    ...f.conditions,
    ...touchesRefs ? {
      ref_name: {
        include: f.include ?? keepList("include"),
        exclude: f.exclude ?? keepList("exclude")
      }
    } : {}
  } : void 0;
  const entries2 = {
    name: f.name,
    target: f.target,
    enforcement: f.enforcement,
    conditions,
    bypass_actors: f.bypassActors?.map((a) => ({
      actor_id: a.actorId ?? null,
      actor_type: a.actorType,
      bypass_mode: a.bypassMode ?? "always"
    })),
    rules: f.rules
  };
  return Object.fromEntries(
    Object.entries(entries2).filter(([, v]) => v !== void 0)
  );
};
var rulesetWriteOps = (gh) => ({
  create: op({
    description: "Create a ruleset on a repository, or on an org with `org`. gh has no equivalent.",
    input: s.object({ ...repoOrg, name: s.string(), ...fields }),
    annotations: writes,
    run: async ({ repo, org, ...f }) => {
      const sc = await scopeOf(gh, repo, org);
      const x = await gh.rest("POST", `${sc.path}/rulesets`, {
        body: body(f, void 0)
      });
      return { ...sc.out, ...detail(x) };
    }
  }),
  edit: op({
    description: "Change any field of a ruleset; `include` or `exclude` alone keeps the other side, `rules` and `bypassActors` replace the whole list. gh has no equivalent.",
    input: s.object({
      ...repoOrg,
      id: idField3,
      name: s.optional(s.string()),
      target: s.optional(fields.target),
      enforcement: s.optional(fields.enforcement),
      include: fields.include,
      exclude: fields.exclude,
      conditions: fields.conditions,
      bypassActors: fields.bypassActors,
      rules: fields.rules
    }),
    annotations: writes,
    run: async ({ repo, org, id, ...f }) => {
      const sc = await scopeOf(gh, repo, org);
      if (Object.values(f).every((v) => v === void 0))
        throw new SurfaceError(
          "usage",
          "nothing to change",
          "pass at least one ruleset field"
        );
      const path = `${sc.path}/rulesets/${id}`;
      const needsCurrent = f.include !== void 0 || f.exclude !== void 0 || f.conditions !== void 0;
      const current = needsCurrent ? await gh.rest("GET", path) : void 0;
      const x = await gh.rest("PUT", path, { body: body(f, current) });
      return { ...sc.out, ...detail(x) };
    }
  }),
  delete: op({
    description: "Delete a ruleset; its rules stop applying at once. gh has no equivalent.",
    input: s.object({ ...repoOrg, id: idField3 }),
    annotations: irreversible,
    run: async ({ repo, org, id }) => {
      const sc = await scopeOf(gh, repo, org);
      await gh.rest("DELETE", `${sc.path}/rulesets/${id}`);
      return { ...sc.out, id, deleted: true };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/rulesets.ts
var rulesetOps = (gh) => ({
  list: op({
    description: "Rulesets of a repository (with those inherited from its org unless `parents: false`) or of an org. Replaces `gh ruleset list`.",
    input: s.object({
      ...repoOrg,
      parents: s.optional(s.boolean()),
      limit: limitField(30)
    }),
    annotations: reads,
    run: async ({ repo, org, parents, limit }) => {
      const sc = await scopeOf(gh, repo, org);
      const max = limit ?? 30;
      const raw = await gh.list(`${sc.path}/rulesets`, max + 1, {
        query: org === void 0 ? { includes_parents: parents ?? true } : {}
      });
      return { ...sc.out, items: raw.slice(0, max).map(summary2), truncated: raw.length > max };
    }
  }),
  view: op({
    description: "One ruleset: name, target, enforcement, conditions, bypass actors and rules with their parameters. Replaces `gh ruleset view`.",
    input: s.object({ ...repoOrg, id: idField3 }),
    annotations: reads,
    run: async ({ repo, org, id }) => {
      const sc = await scopeOf(gh, repo, org);
      return {
        ...sc.out,
        ...detail(await gh.rest("GET", `${sc.path}/rulesets/${id}`))
      };
    }
  }),
  check: op({
    description: "The rules that apply to a branch, each with the ruleset it comes from. Replaces `gh ruleset check`.",
    input: s.object({
      repo: repoField,
      branch: s.optional(s.string()),
      default: s.optional(
        s.boolean({ description: "Check the default branch." })
      )
    }),
    annotations: reads,
    run: async ({ repo, branch, default: useDefault }) => {
      if (branch === void 0 === (useDefault !== true))
        throw new SurfaceError(
          "usage",
          "pass exactly one of branch or default: true",
          "name the branch to check"
        );
      const r = await gh.repo(repo);
      const name = branch ?? str(await gh.rest("GET", `repos/${r.full}`), "default_branch");
      const max = 1e3;
      const raw = await gh.list(
        `repos/${r.full}/rules/branches/${enc(name)}`,
        max + 1
      );
      return {
        repo: r.full,
        branch: name,
        truncated: raw.length > max,
        items: raw.slice(0, max).map((x) => ({
          type: str(x, "type"),
          parameters: at(x, "parameters") ?? null,
          rulesetId: num(x, "ruleset_id"),
          rulesetSource: optStr(x, "ruleset_source"),
          rulesetSourceType: optStr(x, "ruleset_source_type")
        }))
      };
    }
  }),
  ...rulesetWriteOps(gh)
});

// packages/shared-skills/skills/github/scripts/src/search-commits.ts
var quote3 = (v) => /\s/.test(v) ? `"${v}"` : v;
var commitItem2 = (c) => ({
  repo: str(c, "repository", "full_name"),
  sha: str(c, "sha"),
  message: str(c, "commit", "message"),
  author: optStr(c, "author", "login"),
  authorName: optStr(c, "commit", "author", "name"),
  authorDate: optStr(c, "commit", "author", "date"),
  committer: optStr(c, "committer", "login"),
  committerDate: optStr(c, "commit", "committer", "date"),
  url: str(c, "html_url")
});
var text = (description) => s.optional(s.string({ description }));
var date = text("Date or range: 2024-01-01, >2024-01-01, 2024-01..2024-03.");
var many = (description) => s.optional(s.array(s.string(), { description }));
var commitSearchOp = (gh) => op({
  description: "Search commits by message text and qualifiers (author, committer, dates, hash, merge, repo, owner, visibility), best match first unless `sort` is set. `total` is null when more than 100 results are requested. Replaces `gh search commits`.",
  input: s.object({
    query: text("Words to find in commit messages."),
    author: text("Author login."),
    authorEmail: s.optional(s.string()),
    authorName: s.optional(s.string()),
    authorDate: date,
    committer: text("Committer login."),
    committerEmail: s.optional(s.string()),
    committerName: s.optional(s.string()),
    committerDate: date,
    hash: s.optional(s.string()),
    parent: text("Parent commit hash."),
    tree: text("Tree hash."),
    merge: s.optional(
      s.boolean({
        description: "true for merge commits only, false to exclude them."
      })
    ),
    repo: many("owner/name repositories."),
    owner: many("Repository owners (users or organizations)."),
    visibility: s.optional(
      s.array(s.enum(["public", "private", "internal"]))
    ),
    sort: s.optional(s.enum(["author-date", "committer-date"])),
    order: s.optional(
      s.enum(["asc", "desc"], { description: "Applies only with sort." })
    ),
    limit: limitField(30)
  }),
  annotations: reads,
  run: async (input) => {
    const single = {
      author: input.author,
      "author-email": input.authorEmail,
      "author-name": input.authorName,
      "author-date": input.authorDate,
      committer: input.committer,
      "committer-email": input.committerEmail,
      "committer-name": input.committerName,
      "committer-date": input.committerDate,
      hash: input.hash,
      parent: input.parent,
      tree: input.tree,
      merge: input.merge === void 0 ? void 0 : String(input.merge)
    };
    const q = [
      input.query ?? "",
      ...Object.entries(single).flatMap(
        ([k, v]) => v === void 0 ? [] : [`${k}:${quote3(v)}`]
      ),
      ...(input.repo ?? []).map((v) => `repo:${quote3(v)}`),
      ...(input.owner ?? []).map((v) => `user:${quote3(v)}`),
      ...(input.visibility ?? []).map((v) => `is:${v}`)
    ].filter(Boolean).join(" ");
    if (q === "")
      throw new SurfaceError(
        "usage",
        "empty commit search",
        "pass query text or at least one qualifier"
      );
    const limit = input.limit ?? 30;
    const query = {
      q,
      ...input.sort === void 0 ? {} : { sort: input.sort, order: input.order ?? "desc" }
    };
    const { raw, total, truncated } = await searchPage(gh, "search/commits", limit, query);
    return { total: limit > 100 ? null : total, items: raw.map(commitItem2), truncated };
  }
});

// packages/shared-skills/skills/github/scripts/src/sealed-box.ts
import { createPrivateKey, createPublicKey, diffieHellman } from "node:crypto";

// packages/shared-skills/skills/github/scripts/src/blake2b.ts
var IV = new BigUint64Array([
  0x6a09e667f3bcc908n,
  0xbb67ae8584caa73bn,
  0x3c6ef372fe94f82bn,
  0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n,
  0x9b05688c2b3e6c1fn,
  0x1f83d9abfb41bd6bn,
  0x5be0cd19137e2179n
]);
var SIGMA = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0]
];
var BLOCK = 128;
var MASK = (1n << 64n) - 1n;
var word = (a, i) => a[i] ?? 0n;
var rotr = (x, n) => (x >> n | x << 64n - n) & MASK;
var mix = (v, [a, b, c, d], x, y) => {
  v[a] = word(v, a) + word(v, b) + x;
  v[d] = rotr(word(v, d) ^ word(v, a), 32n);
  v[c] = word(v, c) + word(v, d);
  v[b] = rotr(word(v, b) ^ word(v, c), 24n);
  v[a] = word(v, a) + word(v, b) + y;
  v[d] = rotr(word(v, d) ^ word(v, a), 16n);
  v[c] = word(v, c) + word(v, d);
  v[b] = rotr(word(v, b) ^ word(v, c), 63n);
};
var LANES = [
  [0, 4, 8, 12],
  [1, 5, 9, 13],
  [2, 6, 10, 14],
  [3, 7, 11, 15],
  [0, 5, 10, 15],
  [1, 6, 11, 12],
  [2, 7, 8, 13],
  [3, 4, 9, 14]
];
var compress = (h, block2, counter, last) => {
  const view = new DataView(block2.buffer, block2.byteOffset, BLOCK);
  const m = BigUint64Array.from(
    { length: 16 },
    (_, i) => view.getBigUint64(i * 8, true)
  );
  const v = new BigUint64Array(16);
  v.set(h);
  v.set(IV, 8);
  v[12] = word(v, 12) ^ counter & MASK;
  v[13] = word(v, 13) ^ counter >> 64n;
  if (last) v[14] = word(v, 14) ^ MASK;
  for (let round = 0; round < 12; round++) {
    const s2 = SIGMA[round % 10] ?? SIGMA[0];
    LANES.forEach(
      (lane, i) => mix(v, lane, word(m, s2[2 * i] ?? 0), word(m, s2[2 * i + 1] ?? 0))
    );
  }
  for (let i = 0; i < 8; i++) h[i] = word(h, i) ^ word(v, i) ^ word(v, i + 8);
};
var blake2b = (data, outLength) => {
  if (!Number.isInteger(outLength) || outLength < 1 || outLength > 64)
    throw new RangeError("BLAKE2b digest length must be 1-64 bytes");
  const h = new BigUint64Array(IV);
  h[0] = word(h, 0) ^ (0x01010000n | BigInt(outLength));
  const blocks = Math.max(1, Math.ceil(data.length / BLOCK));
  for (let i = 0; i < blocks; i++) {
    const block2 = new Uint8Array(BLOCK);
    const chunk = data.subarray(i * BLOCK, (i + 1) * BLOCK);
    block2.set(chunk);
    const last = i === blocks - 1;
    compress(h, block2, BigInt(i * BLOCK + chunk.length), last);
  }
  const out = new Uint8Array(64);
  const view = new DataView(out.buffer);
  h.forEach((x, i) => view.setBigUint64(i * 8, x, true));
  return out.slice(0, outLength);
};

// packages/shared-skills/skills/github/scripts/src/poly1305.ts
var P = (1n << 130n) - 5n;
var CLAMP = 0x0ffffffc0ffffffc0ffffffc0fffffffn;
var MASK128 = (1n << 128n) - 1n;
var littleEndian = (bytes) => bytes.reduceRight((acc, byte) => acc << 8n | BigInt(byte), 0n);
var poly1305 = (key, message) => {
  const r = littleEndian(key.subarray(0, 16)) & CLAMP;
  const s2 = littleEndian(key.subarray(16, 32));
  let h = 0n;
  for (let i = 0; i < message.length; i += 16) {
    const chunk = message.subarray(i, i + 16);
    const padded = littleEndian(chunk) | 1n << BigInt(8 * chunk.length);
    h = (h + padded) * r % P;
  }
  let tag = h + s2 & MASK128;
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++, tag >>= 8n) out[i] = Number(tag & 0xffn);
  return out;
};

// packages/shared-skills/skills/github/scripts/src/salsa20.ts
var SIGMA2 = new TextEncoder().encode("expand 32-byte k");
var word2 = (x, i) => x[i] ?? 0;
var rotl = (v, n) => v << n | v >>> 32 - n;
var quarter = (x, a, b, c, d) => {
  x[b] = word2(x, b) ^ rotl(word2(x, a) + word2(x, d) | 0, 7);
  x[c] = word2(x, c) ^ rotl(word2(x, b) + word2(x, a) | 0, 9);
  x[d] = word2(x, d) ^ rotl(word2(x, c) + word2(x, b) | 0, 13);
  x[a] = word2(x, a) ^ rotl(word2(x, d) + word2(x, c) | 0, 18);
};
var ROUNDS = [
  [0, 4, 8, 12],
  [5, 9, 13, 1],
  [10, 14, 2, 6],
  [15, 3, 7, 11],
  [0, 1, 2, 3],
  [5, 6, 7, 4],
  [10, 11, 8, 9],
  [15, 12, 13, 14]
];
var words = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Uint32Array.from(
    { length: bytes.length / 4 },
    (_, i) => view.getUint32(i * 4, true)
  );
};
var bytesOf = (w) => {
  const out = new Uint8Array(w.length * 4);
  const view = new DataView(out.buffer);
  w.forEach((v, i) => view.setUint32(i * 4, v, true));
  return out;
};
var initial = (key, input) => {
  const [c, k, n] = [words(SIGMA2), words(key), words(input)];
  return Uint32Array.of(
    word2(c, 0),
    ...k.subarray(0, 4),
    word2(c, 1),
    ...n,
    word2(c, 2),
    ...k.subarray(4, 8),
    word2(c, 3)
  );
};
var permute = (state) => {
  const x = state.slice();
  for (let i = 0; i < 10; i++)
    for (const [a, b, c, d] of ROUNDS) quarter(x, a, b, c, d);
  return x;
};
var block = (key, input) => {
  const state = initial(key, input);
  const x = permute(state);
  return bytesOf(x.map((v, i) => v + word2(state, i)));
};
var hsalsa20 = (key, input) => {
  const x = permute(initial(key, input));
  return bytesOf(
    Uint32Array.from([0, 5, 10, 15, 6, 7, 8, 9], (i) => word2(x, i))
  );
};
var xsalsa20 = (key, nonce, data) => {
  const subkey = hsalsa20(key, nonce.subarray(0, 16));
  const input = new Uint8Array(16);
  input.set(nonce.subarray(16, 24));
  const counter = new DataView(input.buffer);
  const out = new Uint8Array(data.length);
  for (let offset = 0, n = 0; offset < data.length; offset += 64, n++) {
    counter.setBigUint64(8, BigInt(n), true);
    const stream = block(subkey, input);
    for (let i = 0; i < 64 && offset + i < data.length; i++)
      out[offset + i] = (data[offset + i] ?? 0) ^ (stream[i] ?? 0);
  }
  return out;
};

// packages/shared-skills/skills/github/scripts/src/sealed-box.ts
var KEY_BYTES = 32;
var PKCS8_X25519 = Buffer.from("302e020100300506032b656e04220420", "hex");
var SPKI_X25519 = Buffer.from("302a300506032b656e032100", "hex");
var privateKey = (secret) => createPrivateKey({
  key: Buffer.concat([PKCS8_X25519, secret]),
  format: "der",
  type: "pkcs8"
});
var publicKey = (raw) => createPublicKey({
  key: Buffer.concat([SPKI_X25519, raw]),
  format: "der",
  type: "spki"
});
var rawPublicKey = (secret) => new Uint8Array(
  createPublicKey(privateKey(secret)).export({ format: "der", type: "spki" }).subarray(SPKI_X25519.length)
);
var boxEasy = (message, nonce, recipient, secret) => {
  const shared = diffieHellman({
    privateKey: privateKey(secret),
    publicKey: publicKey(recipient)
  });
  const key = hsalsa20(new Uint8Array(shared), new Uint8Array(16));
  const padded = new Uint8Array(KEY_BYTES + message.length);
  padded.set(message, KEY_BYTES);
  const stream = xsalsa20(key, nonce, padded);
  const ciphertext = stream.subarray(KEY_BYTES);
  const out = new Uint8Array(16 + message.length);
  out.set(poly1305(stream.subarray(0, KEY_BYTES), ciphertext));
  out.set(ciphertext, 16);
  return out;
};
var seal = (recipientPublicKey, message, ephemeralSecret = crypto.getRandomValues(
  new Uint8Array(KEY_BYTES)
)) => {
  if (recipientPublicKey.length !== KEY_BYTES)
    throw new RangeError("recipient public key must be 32 bytes");
  if (ephemeralSecret.length !== KEY_BYTES)
    throw new RangeError("ephemeral secret must be 32 bytes");
  const ephemeral = rawPublicKey(ephemeralSecret);
  const nonceInput = new Uint8Array(2 * KEY_BYTES);
  nonceInput.set(ephemeral);
  nonceInput.set(recipientPublicKey, KEY_BYTES);
  const nonce = blake2b(nonceInput, 24);
  const box = boxEasy(message, nonce, recipientPublicKey, ephemeralSecret);
  const out = new Uint8Array(KEY_BYTES + box.length);
  out.set(ephemeral);
  out.set(box, KEY_BYTES);
  return out;
};

// packages/shared-skills/skills/github/scripts/src/scopes.ts
var scopeFields = {
  repo: repoField,
  env: s.optional(
    s.string({ description: "Deployment environment of the repo." })
  ),
  org: s.optional(s.string({ description: "Organization login." }))
};
var accessFields = {
  visibility: s.optional(
    s.enum(["all", "private", "selected"], {
      description: "Organization visibility (default private, or selected when repos is given)."
    })
  ),
  repos: s.optional(
    s.array(s.string(), {
      description: "Repositories allowed to read it (name inside the org, or owner/name). Org scope with visibility selected, or user scope."
    })
  )
};
var usage5 = (message, hint) => new SurfaceError("usage", message, hint);
var resolveScope = async (gh, where2, app, noun) => {
  const { env, org, user } = where2;
  const chosen = [env, org, user === true ? true : void 0].filter(
    (x) => x !== void 0
  );
  if (chosen.length > 1)
    throw usage5("pass only one of env, org and user", "pick one scope");
  if (org !== void 0)
    return {
      kind: "org",
      base: `orgs/${enc(org)}/${app}/${noun}`,
      fields: { org }
    };
  if (user === true) {
    if (app !== "codespaces")
      throw usage5(
        "user secrets exist only for codespaces",
        "omit app or pass app: codespaces"
      );
    return {
      kind: "user",
      base: `user/codespaces/${noun}`,
      fields: { user: true }
    };
  }
  const r = await gh.repo(where2.repo);
  if (env === void 0)
    return {
      kind: "repo",
      base: `repos/${r.full}/${app}/${noun}`,
      fields: { repo: r.full }
    };
  if (app !== "actions")
    throw usage5(
      "environment secrets and variables exist only for actions",
      "omit app or pass app: actions"
    );
  return {
    kind: "env",
    base: `repos/${r.full}/environments/${enc(env)}/${noun}`,
    fields: { repo: r.full, env }
  };
};
var repoIds = (gh, owner, repos) => Promise.all(
  repos.map(async (name) => {
    if (owner === void 0 && !name.includes("/"))
      throw usage5(
        `repo ${name} needs its owner`,
        "write repos as owner/name"
      );
    const r = await gh.repo(name.includes("/") ? name : `${owner}/${name}`);
    return num(await gh.rest("GET", `repos/${r.full}`), "id");
  })
);
var accessBody = async (gh, scope, visibility, repos) => {
  if (scope.kind === "repo" || scope.kind === "env") {
    if (visibility !== void 0 || repos !== void 0)
      throw usage5(
        "visibility and repos apply to org or user scope only",
        "pass org, or drop them"
      );
    return {};
  }
  if (scope.kind === "user") {
    if (visibility !== void 0)
      throw usage5(
        "user secrets have no visibility",
        "pass repos to choose who reads it"
      );
    return repos === void 0 ? {} : { selected_repository_ids: await repoIds(gh, void 0, repos) };
  }
  const chosen = visibility ?? (repos === void 0 ? "private" : "selected");
  if (chosen !== "selected") {
    if (repos !== void 0)
      throw usage5(
        "repos needs visibility selected",
        "drop repos or pass visibility: selected"
      );
    return { visibility: chosen };
  }
  return {
    visibility: chosen,
    selected_repository_ids: await repoIds(gh, scope.fields.org, repos ?? [])
  };
};

// packages/shared-skills/skills/github/scripts/src/secrets.ts
var appField = s.optional(
  s.enum(["actions", "codespaces", "dependabot"], {
    description: "Secret store (default actions, or codespaces with user)."
  })
);
var where = {
  ...scopeFields,
  user: s.optional(s.boolean({ description: "Your Codespaces user secrets." })),
  app: appField
};
var scopeOf2 = (gh, w) => {
  const app = w.app ?? (w.user === true ? "codespaces" : "actions");
  return resolveScope(gh, w, app, "secrets").then((scope) => ({ app, scope }));
};
var plaintext = async (value, file) => {
  if (value === void 0 === (file === void 0))
    throw new SurfaceError(
      "usage",
      "pass exactly one of value and file",
      "give the secret inline as value, or a path to read it from as file"
    );
  if (value !== void 0) return new TextEncoder().encode(value);
  const source = Bun.file(file ?? "");
  if (!await source.exists())
    throw new SurfaceError("usage", `no such file: ${file}`, "check the path");
  return new Uint8Array(await source.arrayBuffer());
};
var sealFor = async (gh, base2, message) => {
  const publicKey2 = await gh.rest("GET", `${base2}/public-key`);
  const key = Buffer.from(str(publicKey2, "key"), "base64");
  if (key.length !== 32)
    throw new SurfaceError(
      "invalid_response",
      "the scope's public key is not a 32-byte X25519 key",
      "inspect it with `api rest` on the public-key endpoint"
    );
  return {
    encrypted_value: Buffer.from(seal(key, message)).toString("base64"),
    key_id: str(publicKey2, "key_id")
  };
};
var secretOps = (gh) => ({
  list: op({
    description: "Secret names (never values) with their update time, and visibility at org scope. Replaces `gh secret list`.",
    input: s.object(where),
    annotations: reads,
    run: async (input) => {
      const { app, scope } = await scopeOf2(gh, input);
      const max = 1e3;
      const raw = await gh.list(scope.base, max + 1, { key: "secrets" });
      return {
        ...scope.fields,
        app,
        truncated: raw.length > max,
        items: raw.slice(0, max).map((x) => ({
          name: str(x, "name"),
          createdAt: optStr(x, "created_at"),
          updatedAt: optStr(x, "updated_at"),
          visibility: optStr(x, "visibility")
        }))
      };
    }
  }),
  set: op({
    description: "Create or update a secret: the value is encrypted locally with the scope's public key and only the ciphertext is sent; the result never contains it. Replaces `gh secret set`.",
    input: s.object({
      name: s.string(),
      ...where,
      value: s.optional(
        s.string({
          description: "The secret value. On the CLI pass it through --input, never as a flag.",
          secret: true
        })
      ),
      file: s.optional(
        s.string({ description: "Path of a file whose bytes are the value." })
      ),
      ...accessFields
    }),
    annotations: writes,
    run: async ({ name, value, file, visibility, repos, ...rest }) => {
      const message = await plaintext(value, file);
      const { app, scope } = await scopeOf2(gh, rest);
      const access = await accessBody(gh, scope, visibility, repos);
      const sealed = await sealFor(gh, scope.base, message);
      await gh.rest("PUT", `${scope.base}/${enc(name)}`, {
        body: { ...sealed, ...access }
      });
      return { ...scope.fields, app, name };
    }
  }),
  delete: op({
    description: "Delete a secret. Replaces `gh secret delete`.",
    input: s.object({ name: s.string(), ...where }),
    annotations: irreversible,
    run: async ({ name, ...rest }) => {
      const { app, scope } = await scopeOf2(gh, rest);
      await gh.rest("DELETE", `${scope.base}/${enc(name)}`);
      return { ...scope.fields, app, name, deleted: true };
    }
  })
});

// packages/shared-skills/skills/github/scripts/src/variables.ts
var variable = (x) => ({
  name: str(x, "name"),
  value: str(x, "value"),
  createdAt: optStr(x, "created_at"),
  updatedAt: optStr(x, "updated_at"),
  visibility: optStr(x, "visibility")
});
var variableOps = (gh) => {
  const scopeOf3 = (w) => resolveScope(gh, w, "actions", "variables");
  return {
    list: op({
      description: "Variables with their values, and visibility at org scope. Replaces `gh variable list`.",
      input: s.object(scopeFields),
      annotations: reads,
      run: async (input) => {
        const scope = await scopeOf3(input);
        const max = 1e3;
        const raw = await gh.list(scope.base, max + 1, { key: "variables" });
        return { ...scope.fields, items: raw.slice(0, max).map(variable), truncated: raw.length > max };
      }
    }),
    get: op({
      description: "One variable with its value. Replaces `gh variable get`.",
      input: s.object({ name: s.string(), ...scopeFields }),
      annotations: reads,
      run: async ({ name, ...rest }) => {
        const scope = await scopeOf3(rest);
        const v = await gh.rest("GET", `${scope.base}/${enc(name)}`);
        return { ...scope.fields, ...variable(v) };
      }
    }),
    set: op({
      description: "Create a variable, or update it when it already exists; `created` says which. Replaces `gh variable set`.",
      input: s.object({
        name: s.string(),
        value: s.string(),
        ...scopeFields,
        ...accessFields
      }),
      annotations: writes,
      run: async ({ name, value, visibility, repos, ...rest }) => {
        const scope = await scopeOf3(rest);
        const body2 = {
          name,
          value,
          ...await accessBody(gh, scope, visibility, repos)
        };
        let created2 = false;
        try {
          await gh.rest("PATCH", `${scope.base}/${enc(name)}`, { body: body2 });
        } catch (error) {
          if (!(error instanceof SurfaceError && error.kind === "not_found"))
            throw error;
          await gh.rest("POST", scope.base, { body: body2 });
          created2 = true;
        }
        return { ...scope.fields, name, value, created: created2 };
      }
    }),
    delete: op({
      description: "Delete a variable. Replaces `gh variable delete`.",
      input: s.object({ name: s.string(), ...scopeFields }),
      annotations: irreversible,
      run: async ({ name, ...rest }) => {
        const scope = await scopeOf3(rest);
        await gh.rest("DELETE", `${scope.base}/${enc(name)}`);
        return { ...scope.fields, name, deleted: true };
      }
    })
  };
};

// packages/shared-skills/skills/github/scripts/src/wait.ts
var MIN_INTERVAL_S = 10;
var interval = s.optional(
  s.integer({
    description: `Seconds between polls (default 30, min ${MIN_INTERVAL_S}).`
  })
);
var timeout = s.optional(
  s.integer({
    description: "Give up after this many minutes and return verdict timeout (default 60)."
  })
);
var pace = (seconds) => Math.max(seconds ?? 30, MIN_INTERVAL_S) * 1e3;
var notReported = (name) => ({
  name,
  key: `missing\0${name}`,
  bucket: "pending",
  state: "EXPECTED",
  required: true,
  url: null,
  workflow: null,
  runId: null,
  startedAt: null,
  completedAt: null
});
var registered = (checks) => checks.map((c) => c.key).sort().join("\n");
var PASSING_CONCLUSIONS = /* @__PURE__ */ new Set(["success", "neutral", "skipped"]);
var verdictStatus = ({ verdict }) => verdict === "pass" ? 0 : verdict === "timeout" ? 8 : 1;
var EXIT_NOTE = " On the CLI the exit status is 0 for pass, 8 for timeout and 1 for every other verdict, so `&&` never continues past a red wait.";
var waitOps = (gh) => ({
  pr: op({
    description: "Block until a PR's checks settle and return verdict pass | fail | timeout | no_checks | head_moved with the failing checks. Fails fast on the first failure unless failFast is false. A check re-run on the same head counts once, by its newest run. Required checks of the base branch that have not reported yet count as pending, and inside graceSeconds a pass needs the same set of checks on two polls in a row, so a wait right after a push does not pass before CI registers. Replaces `gh pr checks --watch`. For waits longer than a few minutes, run it in the background (references/waiting.md)." + EXIT_NOTE,
    input: s.object({
      repo: repoField,
      number: numberField,
      headSha: s.optional(
        s.string({
          description: "Expected head; returns head_moved when the PR head still differs after graceSeconds (a just-pushed head takes a moment to show on the PR)."
        })
      ),
      requiredOnly: s.optional(
        s.boolean({
          description: "Judge only required checks (default false: every check)."
        })
      ),
      failFast: s.optional(
        s.boolean({
          description: "Return on the first failed check (default true)."
        })
      ),
      graceSeconds: s.optional(
        s.integer({
          description: "How long CI counts as still starting (default 120): zero checks, a head not yet matching headSha, or a set of checks still growing."
        })
      ),
      intervalSeconds: interval,
      timeoutMinutes: timeout
    }),
    annotations: reads,
    run: async ({
      repo,
      number,
      headSha,
      requiredOnly,
      failFast,
      graceSeconds,
      intervalSeconds,
      timeoutMinutes
    }) => {
      const r = await gh.repo(repo);
      const started = gh.now();
      const deadline = started + (timeoutMinutes ?? 60) * 6e4;
      let required;
      let previous;
      for (let polls = 1; ; polls++) {
        const state = await fetchChecks(gh, r, number);
        required ??= state.baseRef ? await requiredContexts(gh, r, state.baseRef) : { readable: false, contexts: [] };
        const reported = new Set(state.checks.map((c) => c.name));
        const missing2 = required.contexts.filter((name) => !reported.has(name)).map(notReported);
        const judged = [...state.checks, ...missing2].filter(
          (c) => requiredOnly !== true || c.required
        );
        const failing = judged.filter(
          (c) => c.bucket === "fail" || c.bucket === "cancel"
        );
        const pending = judged.filter((c) => c.bucket === "pending");
        const elapsed = gh.now() - started;
        const done = (verdict, extra = {}) => ({
          repo: r.full,
          number,
          verdict,
          headSha: state.headSha,
          counts: state.counts,
          superseded: state.superseded,
          requiredChecks: required?.readable === true ? required.contexts : null,
          failing: failing.map((c) => ({
            name: c.name,
            state: c.state,
            runId: c.runId,
            url: c.url
          })),
          pending: (extra.pending ?? []).map((c) => c.name),
          polls,
          waitedSeconds: Math.round(elapsed / 1e3)
        });
        const grace = (graceSeconds ?? 120) * 1e3;
        if (headSha !== void 0 && state.headSha !== headSha) {
          if (elapsed >= grace) return done("head_moved");
          await gh.sleep(pace(intervalSeconds));
          continue;
        }
        if (failing.length > 0 && (failFast !== false || pending.length === 0))
          return done("fail", { pending });
        if (judged.length === 0 && elapsed >= grace) return done("no_checks");
        const seen = registered(judged);
        const settled = elapsed >= grace || seen === previous;
        previous = seen;
        if (judged.length > 0 && pending.length === 0 && settled)
          return done("pass");
        if (gh.now() >= deadline) return done("timeout", { pending });
        await gh.sleep(pace(intervalSeconds));
      }
    },
    exitStatus: verdictStatus
  }),
  run: op({
    description: "Block until one workflow run completes and return its conclusion and failed jobs. Verdict pass for success, neutral or skipped; fail for any other conclusion; timeout when it does not finish in time. Replaces `gh run watch --exit-status`." + EXIT_NOTE,
    input: s.object({
      repo: repoField,
      runId: s.integer({ description: "Workflow run id." }),
      attempt: s.optional(
        s.integer({
          description: "Wait for at least this run attempt (after run.rerun, pass the previous attempt + 1 so the old attempt's result is not read)."
        })
      ),
      intervalSeconds: interval,
      timeoutMinutes: timeout
    }),
    annotations: reads,
    run: async ({ repo, runId, attempt, intervalSeconds, timeoutMinutes }) => {
      const r = await gh.repo(repo);
      const started = gh.now();
      const deadline = started + (timeoutMinutes ?? 60) * 6e4;
      for (let polls = 1; ; polls++) {
        const run = runSummary(
          await gh.rest("GET", `repos/${r.full}/actions/runs/${runId}`)
        );
        const finished = run.status === "completed" && run.attempt >= (attempt ?? 1);
        if (finished || gh.now() >= deadline) {
          const jobs = finished ? (await runJobs(gh, r.full, runId)).filter(
            (j) => !PASSING_CONCLUSIONS.has(j.conclusion ?? "")
          ) : [];
          return {
            repo: r.full,
            verdict: finished ? PASSING_CONCLUSIONS.has(run.conclusion ?? "") ? "pass" : "fail" : "timeout",
            run,
            failedJobs: jobs.map((j) => ({
              id: j.id,
              name: j.name,
              conclusion: j.conclusion,
              failedSteps: j.failedSteps
            })),
            polls,
            waitedSeconds: Math.round((gh.now() - started) / 1e3)
          };
        }
        await gh.sleep(pace(intervalSeconds));
      }
    },
    exitStatus: verdictStatus
  })
});

// packages/shared-skills/skills/github/scripts/surface.ts
var createSurface = (gh, tokenInjected = false) => defineSurface({
  name: "github",
  version: "0.2.0",
  description: "Typed GitHub: pull requests, issues, commits, check runs and statuses, Actions runs, workflows and caches, repositories and their settings, branch rules, releases, labels, secrets, variables, gists, projects, discussions, codespaces, search, raw REST and GraphQL.",
  redact: gh.redact,
  instructions: "Use these tools instead of shelling out to the gh CLI. `repo` is owner/name and defaults to the git origin of the working directory. Results are trimmed JSON; reach for api_rest or api_graphql only when no typed tool fits. Before pr_merge, read pr_view and pr_checks and pass matchHeadSha so a moved head refuses the merge. Change repository settings, rules and secrets only on a repository the task owns.",
  ops: {
    pr: {
      ...pullReadOps(gh),
      ...pullWriteOps(gh),
      ...prAttachOps(gh),
      ...pullExtraOps(gh),
      ...pullReviewOps(gh),
      ...reviewCommentOps(gh),
      ...mergeQueueOps(gh),
      wait: waitOps(gh).pr
    },
    issue: {
      ...issueReadOps(gh),
      ...issueWriteOps(gh),
      ...issueExtraOps(gh),
      ...issueActivityOps(gh),
      ...subIssueOps(gh)
    },
    run: {
      ...actionOps(gh),
      ...actionWriteOps(gh),
      ...runExtraOps(gh),
      wait: waitOps(gh).run
    },
    commit: commitOps(gh),
    check: checkOps(gh),
    workflow: workflowOps(gh),
    cache: cacheOps(gh),
    branch: branchOps(gh),
    tag: tagOps(gh),
    comment: commentOps(gh),
    repo: {
      ...repoOps(gh),
      ...repoAdminOps(gh),
      ...repoContentOps(gh),
      ...repoExtraOps(gh),
      ...repoPeopleOps(gh),
      ...repoTreeOps(gh),
      ...starOps(gh),
      ...fileWriteOps(gh)
    },
    ruleset: rulesetOps(gh),
    branchProtection: branchProtectionOps(gh),
    release: {
      ...releaseOps(gh),
      ...releaseWriteOps(gh),
      ...releaseExtraOps(gh)
    },
    label: labelOps(gh),
    secret: secretOps(gh),
    variable: variableOps(gh),
    gist: gistOps(gh),
    project: {
      ...projectOps(gh),
      ...projectFieldOps(gh),
      ...projectItemOps(gh)
    },
    discussion: { ...discussionOps(gh), ...discussionExtraOps(gh) },
    milestone: milestoneOps(gh),
    codespace: codespaceOps(gh),
    attestation: attestationOps(gh),
    sshKey: sshKeyOps(gh),
    gpgKey: gpgKeyOps(gh),
    search: {
      ...searchOps(gh),
      commits: commitSearchOp(gh),
      users: userSearchOp(gh)
    },
    status: statusOp(gh),
    org: { ...orgOps(gh), ...orgPeopleOps(gh) },
    auth: authOps(gh, process.env, tokenInjected),
    api: rawOps(gh),
    notification: notificationOps(gh),
    alert: alertOps(gh),
    deployment: deploymentOps(gh),
    webhook: webhookOps(gh),
    user: userOps(gh)
  }
});
var surfaceWith = (inject = {}) => createSurface(
  createGitHub({ ...defaultDeps(), ...inject }),
  inject.token !== void 0
);
var surface = surfaceWith();

// packages/shared-skills/skills/github/scripts/cli.ts
import http from "node:http";

// packages/shared-skills/skills/github/scripts/sdk.ts
var client = bind(surface.ops);
var createClient = (inject = {}) => bind(surfaceWith(inject).ops);

// packages/shared-skills/skills/github/scripts/cli.ts
http.setGlobalProxyFromEnv?.();
var { main } = import.meta;
if (main !== false) process.exitCode = await runCli(surface, Bun.argv.slice(2), { cli: "github" });
export {
  client,
  createClient,
  parseRepo,
  surface
};
