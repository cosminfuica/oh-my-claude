#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/coding-agent-sessions/scripts/cli.ts. Do not edit.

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
      exited: new Promise((resolve3, reject) => {
        child.once("error", reject);
        child.once("close", (code) => resolve3(code ?? 1));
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

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/schema.ts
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
  let at = root;
  for (const part of ref.slice(2).split("/"))
    at = isObject(at) ? at[part] : void 0;
  return isObject(at) ? resolve(at, root) : {};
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
      ...value.flatMap((item, at) => walk(items, item, `${path}[${at}]`, root))
    ];
  }
  if (!isObject(value)) return all;
  const properties = isObject(here["properties"]) ? here["properties"] : {};
  const missing = listOf(here["required"]).filter(
    (name) => typeof name === "string" && value[name] === void 0
  ).map((name) => `${path}.${name}: required`);
  const extra = here["additionalProperties"];
  const known = Object.keys(properties);
  let unknown = false;
  const fields = Object.entries(value).flatMap(([name, field2]) => {
    const declared = properties[name];
    if (isObject(declared))
      return field2 === void 0 ? [] : walk(declared, field2, `${path}.${name}`, root);
    if (extra === false) {
      unknown = true;
      const near = closest(name, known);
      return [
        `${path}.${name}: not a known field${near === void 0 ? "" : ` (did you mean ${near}?)`}`
      ];
    }
    return isObject(extra) ? walk(extra, field2, `${path}.${name}`, root) : [];
  });
  const accepted = unknown ? [`${path}: known fields are ${known.join(", ") || "none"}`] : [];
  return [...all, ...missing, ...fields, ...accepted];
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

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/surface.ts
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
  const text = JSON.stringify(value);
  if (text === void 0) return void 0;
  const plain = JSON.parse(text);
  return walk2(redact, plain);
};

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/cli.ts
import { parseArgs } from "node:util";

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/flags.ts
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
var parseJson = (text, what) => {
  try {
    return JSON.parse(text);
  } catch {
    throw new SurfaceError(
      "usage",
      `${what} is not valid JSON (${text.length} characters given)`,
      "check the quoting, or pass the input with --input <file|->"
    );
  }
};
var secretInArgv = (flag) => new SurfaceError(
  "usage",
  `--${flag} is a secret and cannot be passed as an argument`,
  "pass the whole input on stdin with --input -, or from a file with --input <file>"
);
var scalar = (schema, raw, flag) => {
  const kind = kindOf(schema);
  if (kind === "string") return raw;
  if (kind === "boolean") {
    if (raw === "true" || raw === "false") return raw === "true";
    throw new SurfaceError(
      "usage",
      `--${flag} takes true or false, not ${raw}`
    );
  }
  if (kind === "number" || kind === "integer") {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value)) {
      throw new SurfaceError("usage", `--${flag} takes a number, not ${raw}`);
    }
    return value;
  }
  return parseJson(raw, `--${flag}`);
};
var parseFlags = async (schema, argv, readStdin) => {
  const properties = propertiesOf(schema);
  const byFlag = new Map(properties.map((each) => [each.flag, each]));
  const secrets = properties.filter(
    (each) => each.schema["writeOnly"] === true
  );
  let base = {};
  const given = {};
  let help = false;
  let pick2;
  let stdinTaken = false;
  const stdinOnce = (flag) => {
    if (stdinTaken)
      throw new SurfaceError(
        "usage",
        `--${flag} -: stdin is already read by another input`
      );
    stdinTaken = true;
    return readStdin();
  };
  for (let at = 0; at < argv.length; at += 1) {
    const token = argv[at] ?? "";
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
      const value = argv[at + 1];
      if (value === void 0)
        throw new SurfaceError("usage", `--${name} needs a value`);
      at += 1;
      return value;
    };
    if (name === "pick") {
      pick2 = next().split(",").map((each) => each.trim()).filter((each) => each !== "");
      continue;
    }
    if (name === "json" || name === "input") {
      const source = next();
      const text = name === "json" ? source : source === "-" ? await stdinOnce(name) : await Bun.file(source).text();
      const value = parseJson(text, `--${name}`);
      if (!isObject2(value))
        throw new SurfaceError("usage", `--${name} must be a JSON object`);
      const carried = secrets.find((each) => each.name in value);
      if (name === "json" && carried !== void 0)
        throw secretInArgv(carried.flag);
      base = value;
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
      const known = [...byFlag.keys()].map((flag) => `--${flag}`).join(", ") || "none";
      throw new SurfaceError(
        "usage",
        `unknown flag --${name}`,
        `flags: ${known}, --json, --input, --<text flag>-file <path|->, --pick a,b.c`
      );
    }
    if (secrets.includes(property)) throw secretInArgv(property.flag);
    const kind = kindOf(property.schema);
    if (kind === "boolean" && inline === void 0 && !["true", "false"].includes(argv[at + 1] ?? "")) {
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
  return { input: { ...base, ...given }, help, pick: pick2 };
};

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/tools.ts
var toolName = (path) => path.join("_");
var matches = (patterns, name) => patterns.some(
  (pattern) => new RegExp(
    `^${pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`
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

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/mcp.ts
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
      const text = value === void 0 ? "null" : JSON.stringify(value, null, 2);
      return {
        content: [{ type: "text", text }],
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

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/help.ts
var firstLine = (text) => text.split("\n")[0] ?? "";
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

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/pick.ts
var isObject4 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var get = (value, path) => path.reduce(
  (at, key) => isObject4(at) ? at[key] : void 0,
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

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/stdio.ts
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
  const take = (text) => {
    pending += text;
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
    take(decoder.decode(chunk, { stream: true }));
  take(`${decoder.decode()}
`);
  await Promise.all(inFlight);
};

// packages/shared-skills/skills/coding-agent-sessions/scripts/vendor/surface/cli.ts
var processIo = () => ({
  out: (text) => process.stdout.write(`${text}
`),
  err: (text) => process.stderr.write(`${text}
`),
  stdin: () => Bun.stdin.stream(),
  env: process.env,
  stopped: () => new Promise((resolve3) => {
    process.once("SIGINT", () => resolve3());
    process.once("SIGTERM", () => resolve3());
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
  const split = (text) => text === void 0 ? void 0 : text.split(",").map((each) => each.trim());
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
  const redact = async (text) => {
    const hidden = bearer === void 0 ? text : text.replaceAll(bearer, "[redacted]");
    return surface2.redact === void 0 ? hidden : surface2.redact(hidden);
  };
  const say = {
    out: async (text) => io.out(await redact(text)),
    err: async (text) => io.err(await redact(text))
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
    for (const word of argv) {
      if (word.startsWith("-")) break;
      const found = Object.entries(ops).find(([key2]) => kebab(key2) === word);
      if (found === void 0) {
        const meant = Object.hasOwn(ops, word) ? [...path, word] : path;
        throw new SurfaceError(
          "usage",
          `unknown command ${[command(path), word].filter((part) => part !== "").join(" ")}`,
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

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/fsx.ts
import { createReadStream as createReadStream2, existsSync, realpathSync as realpathSync2, statSync as statSync2 } from "node:fs";
import { readFile as readFile2, stat } from "node:fs/promises";
import { basename, dirname as dirname2, extname as extname2, join as join2 } from "node:path";
import { createInterface } from "node:readline";

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/json.ts
var parse = JSON.parse;
function parseJson2(text) {
  try {
    return parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return void 0;
    throw error;
  }
}
function isList(value) {
  return Array.isArray(value);
}
function asMap(value) {
  if (typeof value !== "object" || value === null || isList(value)) return void 0;
  return value;
}
function asList(value) {
  return isList(value) ? value : void 0;
}
function asText(value) {
  return typeof value === "string" ? value : void 0;
}
function asNumber(value) {
  return typeof value === "number" ? value : void 0;
}
function asInt(value) {
  return typeof value === "number" && Number.isInteger(value) ? value : void 0;
}
function mapsOf(value) {
  const maps = [];
  for (const item of asList(value) ?? []) {
    const map = asMap(item);
    if (map !== void 0) maps.push(map);
  }
  return maps;
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/time.ts
var DAY_MS = 864e5;
function pad(value, width) {
  return String(value).padStart(width, "0");
}
function isoFromParts(wholeSeconds, micros) {
  const date = new Date(wholeSeconds * 1e3);
  const base = `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}T${pad(date.getUTCHours(), 2)}:${pad(date.getUTCMinutes(), 2)}:${pad(date.getUTCSeconds(), 2)}`;
  return `${base}${micros === 0 ? "" : `.${pad(micros, 6)}`}+00:00`;
}
function unixSeconds(value) {
  if (value === void 0) return null;
  const whole = Math.floor(value);
  const micros = Math.round((value - whole) * 1e6);
  return micros === 1e6 ? isoFromParts(whole + 1, 0) : isoFromParts(whole, micros);
}
function unixMillis(value) {
  if (value === void 0) return null;
  const whole = Math.floor(value / 1e3);
  return isoFromParts(whole, Math.round((value - whole * 1e3) * 1e3));
}
function unixNanos(value) {
  const micros = (value + 500n) / 1000n;
  return isoFromParts(Number(micros / 1000000n), Number(micros % 1000000n));
}
function parseStamp(value) {
  if (value === null) return void 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? void 0 : parsed;
}
function dateBound(input, edge, nowMs) {
  const text = input.trim().toLowerCase();
  const today = Math.floor(nowMs / DAY_MS) * DAY_MS;
  if (text === "today") return edge === "end" ? today + DAY_MS : today;
  if (text === "yesterday") return edge === "end" ? today : today - DAY_MS;
  if (/^\d+d$/.test(text)) {
    const start = today - Number(text.slice(0, -1)) * DAY_MS;
    return edge === "end" ? start + DAY_MS : start;
  }
  const match = /^(\d+)(?:-(\d+))?(?:-(\d+))?$/.exec(text);
  if (match === null) return void 0;
  const year = Number(match[1]);
  const month = match[2] === void 0 ? void 0 : Number(match[2]);
  const day = match[3] === void 0 ? void 0 : Number(match[3]);
  if (month !== void 0 && (month < 1 || month > 12)) return void 0;
  if (edge === "start") return Date.UTC(year, (month ?? 1) - 1, day ?? 1);
  if (month === void 0) return Date.UTC(year + 1, 0, 1);
  if (day === void 0) return Date.UTC(year, month, 1);
  return Date.UTC(year, month - 1, day) + DAY_MS;
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/fsx.ts
var MAX_PLATFORM_FILES = 2e3;
function glob(root, pattern, kind = "files") {
  if (!isDir(root)) return [];
  const scanner = new Bun.Glob(pattern);
  const found = [];
  for (const relative of scanner.scanSync({
    cwd: root,
    dot: true,
    onlyFiles: kind === "files",
    followSymlinks: true
  })) {
    const path = join2(root, relative);
    if (kind === "dirs" && !isDir(path)) continue;
    found.push(path);
  }
  return found.sort();
}
function isDir(path) {
  try {
    return statSync2(path).isDirectory();
  } catch (error) {
    if (error instanceof Error) return false;
    throw error;
  }
}
function existing(paths) {
  const seen = /* @__PURE__ */ new Set();
  const result = [];
  for (const path of paths) {
    if (path === void 0 || path === "") continue;
    if (!existsSync(path)) continue;
    const real = realpathSync2(path);
    if (seen.has(real)) continue;
    seen.add(real);
    result.push(path);
  }
  return result;
}
function mtimeNs(path) {
  try {
    return statSync2(path, { bigint: true }).mtimeNs;
  } catch (error) {
    if (error instanceof Error) return 0n;
    throw error;
  }
}
function recent(paths) {
  const stamped = paths.map((path) => ({ path, mtime: mtimeNs(path) }));
  stamped.sort((left, right) => left.mtime === right.mtime ? 0 : left.mtime > right.mtime ? -1 : 1);
  return stamped.slice(0, MAX_PLATFORM_FILES).map((item) => item.path);
}
async function fileTime(path) {
  try {
    return unixNanos((await stat(path, { bigint: true })).mtimeNs);
  } catch (error) {
    if (error instanceof Error) return null;
    throw error;
  }
}
async function readText(path) {
  try {
    return new TextDecoder("utf-8", { fatal: false }).decode(await readFile2(path));
  } catch (error) {
    if (error instanceof Error) return void 0;
    throw error;
  }
}
async function readJson(path) {
  const text = await readText(path);
  return text === void 0 ? void 0 : parseJson2(text);
}
async function* iterJsonl(path) {
  const stream = createReadStream2(path, { encoding: "utf8" });
  const lines = createInterface({ input: stream, crlfDelay: Number.POSITIVE_INFINITY });
  try {
    for await (const line of lines) {
      const value = asMap(parseJson2(line));
      if (value !== void 0) yield value;
    }
  } catch (error) {
    if (!(error instanceof Error)) throw error;
  } finally {
    lines.close();
    stream.destroy();
  }
}
async function firstJsonlRow(path) {
  for await (const row of iterJsonl(path)) return row;
  return void 0;
}
function stem(path) {
  const name = basename(path);
  const ext = extname2(name);
  return ext === "" || ext === name ? name : name.slice(0, -ext.length);
}
function parentName(path) {
  return basename(dirname2(path));
}
function withSuffix(path, suffix) {
  return join2(dirname2(path), `${stem(path)}${suffix}`);
}
function stemId(path, marker) {
  return stem(path).split(marker).at(-1)?.split("_").at(-1) ?? "";
}
function expandHome(path, home) {
  return path === "~" ? home : path.startsWith("~/") ? join2(home, path.slice(2)) : path;
}
async function pool(items, workers, task) {
  const results = [];
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      if (item !== void 0) results.push(await task(item));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(workers, items.length)) }, lane));
  return results;
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/rows.ts
function cut(value, length) {
  const points = Array.from(value);
  return points.length <= length ? value : points.slice(0, length).join("");
}
function familyKey(platform, id) {
  return `${platform}\0${id}`;
}
function childCounts(sessions) {
  const counts = /* @__PURE__ */ new Map();
  for (const item of sessions) {
    if (item.parentId === null) continue;
    const key = familyKey(item.platform, item.parentId);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
function detailHint(item) {
  return `node ${JSON.stringify(import.meta.filename)} sessions get --session ${item.id} --source ${item.platform}`;
}
function toRow(item, counts) {
  const links = item.links?.map((link) => ({ ...link }));
  return {
    platform: item.platform,
    id: item.id,
    path: item.path,
    cwd: item.cwd,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
    provider: item.provider,
    model: item.model,
    first_user_message: cut(item.firstUserMessage, 300),
    last_user_message: cut(item.lastUserMessage === "" ? item.firstUserMessage : item.lastUserMessage, 300),
    usage: item.usage,
    parent_id: item.parentId,
    agent: item.agent,
    ...links === void 0 ? {} : { links },
    subagent_count: counts.get(familyKey(item.platform, item.id)) ?? 0,
    detail_hint: detailHint(item)
  };
}
function searchFields(item) {
  return [
    ["platform", item.platform],
    ["id", item.id],
    ["path", item.path],
    ["cwd", item.cwd ?? ""],
    ["provider", item.provider ?? ""],
    ["model", item.model ?? ""],
    ["agent", item.agent ?? ""],
    ["first_user_message", item.firstUserMessage],
    ["last_user_message", item.lastUserMessage]
  ];
}
function pointIndexOf(haystack, needle) {
  if (needle.length === 0) return 0;
  outer: for (let start = 0; start + needle.length <= haystack.length; start += 1) {
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[start + offset] !== needle[offset]) continue outer;
    }
    return start;
  }
  return -1;
}
function snippet(value, needle) {
  const points = Array.from(value);
  const start = Math.max(pointIndexOf(Array.from(value.toLowerCase()), Array.from(needle)) - 60, 0);
  return points.slice(start, Math.min(start + 160, points.length)).join("");
}
function matchReasons(item, query) {
  const needle = query.toLowerCase();
  const reasons = [];
  for (const [field2, value] of searchFields(item)) {
    if (value.toLowerCase().includes(needle))
      reasons.push({ query, platform: item.platform, field: field2, snippet: snippet(value, needle) });
  }
  if (reasons.length > 0) return reasons;
  const prompt = (item.userMessages ?? []).find((message) => message.toLowerCase().includes(needle));
  return prompt === void 0 ? [] : [{ query, platform: item.platform, field: "user_message", snippet: snippet(prompt, needle) }];
}
function toSearchRow(item, counts, reasons) {
  return { ...toRow(item, counts), match_reasons: reasons };
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/transcript-fold.ts
var USAGE_KEYS = ["totalTokens", "total_tokens", "input", "output", "cacheRead", "cacheWrite"];
var EMPTY = {};
function emptyFold(fallbackId) {
  return {
    id: fallbackId,
    cwd: void 0,
    createdAt: void 0,
    updatedAt: void 0,
    provider: void 0,
    model: void 0,
    parentId: void 0,
    agent: void 0,
    firstUser: "",
    lastUser: "",
    usage: {}
  };
}
function filledMap(value) {
  const map = asMap(value);
  return map === void 0 || Object.keys(map).length === 0 ? void 0 : map;
}
function contentText(value) {
  if (typeof value === "string") return value;
  const parts = [];
  for (const item of asList(value) ?? []) {
    const map = asMap(item);
    if (map === void 0 || map["type"] === "tool_result") continue;
    const part = asText(map["text"]) || asText(map["content"]) || "";
    if (part !== "") parts.push(part);
  }
  return parts.join("\n");
}
function userText(row, message) {
  if (row["isMeta"] === true || row["promptSource"] === "system" || row["type"] === "api-request-blob") return "";
  if (row["type"] === "user") {
    const own = contentText(row["content"]);
    if (own !== "") return own;
  }
  return message["role"] === "user" ? contentText(message["content"]) : "";
}
function nickRole(nickname, role) {
  if (nickname && role) return `${nickname} (${role})`;
  return nickname || role;
}
function spawnInfo(source) {
  const data = asMap(typeof source === "string" ? parseJson2(source) : source);
  const subagent = data?.["subagent"];
  if (typeof subagent === "string") return { parentId: void 0, agent: subagent };
  const spawn = asMap(asMap(subagent)?.["thread_spawn"]);
  if (spawn === void 0) return { parentId: void 0, agent: void 0 };
  return {
    parentId: asText(spawn["parent_thread_id"]),
    agent: nickRole(asText(spawn["agent_nickname"]), asText(spawn["agent_role"]))
  };
}
function mergeUsage(target, value) {
  if (value === void 0) return;
  for (const key of USAGE_KEYS) {
    const amount = value[key];
    if (amount !== void 0) target[key] = amount;
  }
  const total = asMap(value["cost"])?.["total"];
  if (total !== void 0) target["cost_total"] = total;
}
function foldRow(state, row) {
  const kind = row["type"];
  const stamp = asText(row["timestamp"]);
  state.id = asText(row["sessionId"]) || (kind === "session" ? asText(row["id"]) : void 0) || state.id;
  state.cwd = state.cwd || asText(row["cwd"]);
  state.createdAt = state.createdAt || stamp;
  state.updatedAt = stamp || state.updatedAt;
  state.provider = state.provider || asText(row["provider"]);
  state.model = state.model || asText(row["modelId"]) || asText(row["model"]);
  const payload = filledMap(row["payload"]);
  if (kind === "session_meta" && payload !== void 0) {
    const spawn = spawnInfo(payload["source"]);
    state.id = asText(payload["id"]) || state.id;
    state.cwd = state.cwd || asText(payload["cwd"]);
    state.provider = state.provider || asText(payload["model_provider"]);
    state.parentId = state.parentId || spawn.parentId;
    state.agent = state.agent || spawn.agent || nickRole(asText(payload["agent_nickname"]), asText(payload["agent_role"]));
  }
  const message = filledMap(row["message"]) ?? payload ?? EMPTY;
  state.provider = state.provider || asText(message["provider"]);
  state.model = state.model || asText(message["model"]);
  const prompt = userText(row, message);
  if (prompt !== "") {
    state.firstUser = state.firstUser || prompt;
    state.lastUser = prompt;
  }
  mergeUsage(state.usage, filledMap(message["usage"]) ?? filledMap(row["usage"]));
  return prompt;
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/types.ts
function session(init) {
  return {
    ...init,
    parentId: init.parentId ?? null,
    agent: init.agent ?? null,
    lastUserMessage: init.lastUserMessage ?? "",
    userMessages: init.userMessages ?? null
  };
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/transcript.ts
async function jsonlSession(platform, path, fallbackId) {
  const state = emptyFold(fallbackId);
  const prompts = [];
  for await (const row of iterJsonl(path)) {
    const prompt = foldRow(state, row);
    if (prompt !== "") prompts.push(prompt);
  }
  const mtime = state.createdAt && state.updatedAt ? null : await fileTime(path);
  const created = state.createdAt || mtime;
  return session({
    platform,
    id: state.id,
    path,
    cwd: state.cwd ?? null,
    createdAt: created,
    updatedAt: state.updatedAt || created || mtime,
    provider: state.provider ?? null,
    model: state.model ?? null,
    firstUserMessage: state.firstUser,
    usage: { ...state.usage },
    parentId: state.parentId ?? null,
    agent: state.agent ?? null,
    lastUserMessage: state.lastUser,
    userMessages: prompts
  });
}
async function jsonlParallel(paths, workers, platform, fallbackId) {
  return pool(paths, workers, (path) => jsonlSession(platform, path, fallbackId(path)));
}
async function flatParallel(paths, workers, read) {
  return (await pool(paths, workers, read)).flat();
}
function envPath(env, name) {
  const value = env.get(name);
  if (value === void 0 || value === "") return void 0;
  return value === "~" || value.startsWith("~/") ? `${env.home}${value.slice(1)}` : value;
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/finder.ts
function byCreatedDesc(sessions) {
  return [...sessions].sort((left, right) => {
    const a = left.createdAt ?? "";
    const b = right.createdAt ?? "";
    return a === b ? 0 : a < b ? 1 : -1;
  });
}
function applyFilter(sessions, filter) {
  const cwd = filter.cwd?.toLowerCase();
  const model = filter.model?.toLowerCase();
  return sessions.filter((item) => {
    const stamp = parseStamp(item.createdAt);
    if (filter.startMs !== void 0 && stamp !== void 0 && stamp < filter.startMs) return false;
    if (filter.endMs !== void 0 && stamp !== void 0 && stamp >= filter.endMs) return false;
    if (cwd !== void 0 && !(item.cwd ?? "").toLowerCase().includes(cwd)) return false;
    return model === void 0 || (item.model ?? "").toLowerCase().includes(model);
  });
}
function mains(sessions, includeSubagents) {
  return includeSubagents ? sessions : sessions.filter((item) => item.parentId === null);
}
function listPayload(filtered, all, limit, includeSubagents) {
  const counts = childCounts(all);
  const results = mains(filtered, includeSubagents).slice(0, limit).map((item) => toRow(item, counts));
  return { count: results.length, results };
}
function searchPayload(filtered, all, queries, limit, includeSubagents) {
  const counts = childCounts(all);
  const candidates = mains(filtered, includeSubagents);
  const groups = [];
  const merged = /* @__PURE__ */ new Map();
  for (const query of queries) {
    const matches2 = [];
    for (const item of candidates) {
      const reasons = matchReasons(item, query);
      if (reasons.length > 0) matches2.push({ item, reasons });
    }
    const kept = matches2.slice(0, limit);
    groups.push({
      query,
      count: kept.length,
      results: kept.map(({ item, reasons }) => toSearchRow(item, counts, reasons))
    });
    for (const match of kept) {
      const key = `${match.item.platform}\0${match.item.id}`;
      if (!merged.has(key)) merged.set(key, match);
    }
  }
  const results = [...merged.values()].slice(0, limit).map(({ item, reasons }) => toSearchRow(item, counts, reasons));
  return { count: results.length, queries: groups, results };
}
async function events(item) {
  if (item.path.endsWith(".jsonl")) {
    const rows = [];
    for await (const row of iterJsonl(item.path)) rows.push(row);
    return rows;
  }
  const synthetic = [];
  const message = (content) => ({ type: "message", message: { role: "user", content } });
  if (item.firstUserMessage !== "") synthetic.push(message(item.firstUserMessage));
  if (item.lastUserMessage !== "" && item.lastUserMessage !== item.firstUserMessage)
    synthetic.push(message(item.lastUserMessage));
  return synthetic;
}
function filledMap2(value) {
  const map = asMap(value);
  return map === void 0 || Object.keys(map).length === 0 ? void 0 : map;
}
function promptEdges(item, rows) {
  let first = item.firstUserMessage;
  let last = item.lastUserMessage === "" ? item.firstUserMessage : item.lastUserMessage;
  for (const row of rows) {
    const event = asMap(row);
    if (event === void 0) continue;
    const prompt = userText(event, filledMap2(event["message"]) ?? filledMap2(event["payload"]) ?? {});
    if (prompt === "") continue;
    if (first === "") first = prompt;
    last = prompt;
  }
  return { first, last };
}
async function getPayload(sessions, ids) {
  const counts = childCounts(sessions);
  const results = [];
  for (const item of sessions) {
    if (!ids.some((id) => item.id === id || item.id.startsWith(id))) continue;
    const rows = await events(item);
    const { first, last } = promptEdges(item, rows);
    const row = toRow({ ...item, firstUserMessage: first, lastUserMessage: last }, counts);
    const children = [...sessions].filter((child) => child.platform === item.platform && child.parentId === item.id).sort(
      (left, right) => (left.createdAt ?? "") < (right.createdAt ?? "") ? -1 : (left.createdAt ?? "") > (right.createdAt ?? "") ? 1 : 0
    );
    results.push({
      session: row,
      prompts: { first_user_message: first, last_user_message: last },
      events: rows,
      subagents: children.map((child) => toRow(child, counts)),
      detail_hint: row.detail_hint
    });
  }
  return { count: results.length, results };
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/results.ts
function ok(value) {
  return { kind: "ok", ...value };
}
function fail(code, message, nextAction) {
  return { kind: "error", error: { code, message, next_action: nextAction } };
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/agy.ts
import { existsSync as existsSync3 } from "node:fs";
import { basename as basename3, join as join5 } from "node:path";

// scripts/shims/sqlite.mjs
var { emitWarning } = process;
process.emitWarning = () => {
};
var { DatabaseSync } = process.getBuiltinModule("node:sqlite");
process.emitWarning = emitWarning;
var Database = class {
  constructor(path, options) {
    this.database = new DatabaseSync(path, { readOnly: options.readonly });
  }
  run(sql) {
    this.database.exec(sql);
  }
  query(sql) {
    const statement = this.database.prepare(sql);
    return { all: (...values) => statement.all(...values) };
  }
  close() {
    this.database.close();
  }
};

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sqlite.ts
import { copyFileSync, existsSync as existsSync2, mkdtempSync, rmSync, statSync as statSync3 } from "node:fs";
import { tmpdir } from "node:os";
import { basename as basename2, join as join3 } from "node:path";
function coldWal(path) {
  const wal = `${path}-wal`;
  return existsSync2(wal) && statSync3(wal).size > 0 && !existsSync2(`${path}-shm`);
}
function withReadDb(path, read) {
  let copyDir;
  let db;
  try {
    let target = path;
    if (coldWal(path)) {
      copyDir = mkdtempSync(join3(tmpdir(), "cas-sqlite-"));
      target = join3(copyDir, basename2(path));
      copyFileSync(path, target);
      copyFileSync(`${path}-wal`, `${target}-wal`);
    }
    db = new Database(target, { readonly: true });
    db.run("PRAGMA query_only = 1");
    const open2 = db;
    return read({ all: (sql, params = []) => open2.query(sql).all(...params) });
  } catch (error) {
    if (error instanceof Error) return void 0;
    throw error;
  } finally {
    db?.close();
    if (copyDir !== void 0) rmSync(copyDir, { recursive: true, force: true });
  }
}
function cellText(row, column) {
  const value = row[column];
  return typeof value === "string" ? value : null;
}
function cellNumber(row, column) {
  const value = row[column];
  if (typeof value === "bigint") return Number(value);
  return typeof value === "number" ? value : null;
}
function cellInt(row, column) {
  const value = cellNumber(row, column);
  return value !== null && Number.isInteger(value) ? value : null;
}
function cellBytes(row, column) {
  const value = row[column];
  return value instanceof Uint8Array ? value : null;
}
function utf8OrUndefined(value) {
  if (value === null) return void 0;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(value);
  } catch (error) {
    if (error instanceof TypeError) return void 0;
    throw error;
  }
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/common.ts
import { join as join4 } from "node:path";
function sourceRoots(defaults, extraRoots, children) {
  const candidates = [...defaults];
  for (const root of extraRoots) {
    candidates.push(root);
    for (const child of children) candidates.push(join4(root, child));
  }
  return existing(candidates);
}
function contentOf(value) {
  const parsed = typeof value === "string" ? parseJson2(value) : value;
  return contentText(parsed) || (typeof value === "string" ? value : "");
}
function messageEdges(messages, roleKeys = ["user"]) {
  let first = "";
  let last = "";
  for (const message of messages) {
    const role = asText(message["role"]);
    const kind = asText(message["type"]);
    if (!(role !== void 0 && roleKeys.includes(role)) && !(kind !== void 0 && roleKeys.includes(kind))) continue;
    const prompt = contentOf(message["content"]);
    if (!prompt) continue;
    first = first || prompt;
    last = prompt;
  }
  return { first, last };
}
function withoutSystemReminders(value) {
  const items = asList(value);
  if (items === void 0) return contentOf(value);
  const parts = [];
  for (const item of items) {
    const map = asMap(item);
    if (map === void 0) continue;
    const text = asText(map["text"]) || asText(map["content"]) || "";
    if (text.startsWith("<system-reminder>")) continue;
    parts.push(text);
  }
  return parts.filter((part) => part !== "").join("\n");
}
function numericFields(value) {
  const result = {};
  for (const [key, amount] of Object.entries(value ?? {})) if (typeof amount === "number") result[key] = amount;
  return result;
}
function boundedNamed(root, name) {
  return [name, `*/${name}`, `*/*/${name}`].flatMap((pattern) => glob(root, pattern));
}
function fileUriPath(value) {
  if (value === void 0) return null;
  const match = /^([A-Za-z][A-Za-z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)/.exec(value);
  if (match === null || match[1]?.toLowerCase() !== "file") return value;
  const netloc = match[2] ?? "";
  const path = unquote(match[3] ?? "");
  if (netloc !== "" && netloc !== "localhost") return `//${netloc}${path}`;
  if (path.length >= 3 && path[0] === "/" && path[2] === ":" && /[A-Za-z]/.test(path[1] ?? "")) return path.slice(1);
  return path;
}
function unquote(value) {
  return value.replace(/(?:%[0-9A-Fa-f]{2})+/g, (run) => {
    try {
      return decodeURIComponent(run);
    } catch (error) {
      if (error instanceof URIError) return run;
      throw error;
    }
  });
}
function tagModel(value) {
  for (const item of asList(value) ?? []) {
    const tag = asText(item);
    if (tag !== void 0 && tag.startsWith("model:")) return tag.slice("model:".length);
  }
  return null;
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/agy.ts
var SUMMARIES_SQL = "select conversation_id, step_count, last_modified_time, workspace_uris, agent_name, parent_conversation_id from conversation_summaries";
var scanAgy = async (ctx) => {
  const roots = sourceRoots([join5(ctx.env.home, ".gemini", "antigravity-cli")], ctx.roots, [
    ".gemini/antigravity-cli",
    "antigravity-cli"
  ]);
  return (await flatParallel(roots, ctx.workers, scanRoot)).slice();
};
async function scanRoot(root) {
  const dbPath2 = join5(root, "conversation_summaries.db");
  const catalog = existsSync3(dbPath2) ? withReadDb(dbPath2, readCatalog) ?? { rows: [], parents: /* @__PURE__ */ new Map() } : { rows: [], parents: /* @__PURE__ */ new Map() };
  const sessions = [];
  const seen = /* @__PURE__ */ new Set();
  for (const row of catalog.rows) {
    const id = cellText(row, "conversation_id");
    if (!id) continue;
    seen.add(id);
    sessions.push(await catalogSession(root, dbPath2, row, catalog.parents.get(id)));
  }
  const brainOnly = recent(glob(join5(root, "brain"), "*", "dirs")).filter((dir) => !seen.has(basename3(dir)));
  for (const dir of brainOnly) {
    const transcript = await readTranscript(root, basename3(dir));
    if (transcript.path === void 0) continue;
    const mtime = await fileTime(transcript.path);
    sessions.push(
      agySession({
        id: basename3(dir),
        transcript,
        fallbackPath: transcript.path,
        cwd: null,
        created: transcript.created || mtime,
        updated: mtime,
        parentId: null,
        agent: null,
        steps: null
      })
    );
  }
  return sessions;
}
function readCatalog(db) {
  const rows = db.all(SUMMARIES_SQL);
  const parents = /* @__PURE__ */ new Map();
  try {
    for (const edge of db.all("select conversation_id, parent_id from conversation_parents")) {
      const child = cellText(edge, "conversation_id");
      const parent = cellText(edge, "parent_id");
      if (child && parent) parents.set(child, parent);
    }
  } catch (error) {
    if (!(error instanceof Error)) throw error;
  }
  return { rows, parents };
}
async function readTranscript(root, id) {
  const logs = join5(root, "brain", id, ".system_generated", "logs");
  const path = [join5(logs, "transcript_full.jsonl"), join5(logs, "transcript.jsonl")].find(
    (candidate) => existsSync3(candidate)
  );
  if (path === void 0) return { path, prompts: [], created: null };
  const prompts = [];
  let created = null;
  for await (const row of iterJsonl(path)) {
    created = created || asText(row["created_at"]) || null;
    const content = asText(row["content"]);
    if (row["type"] === "USER_INPUT" && content) prompts.push(content);
  }
  return { path, prompts, created };
}
async function catalogSession(root, dbPath2, row, linkedParent) {
  const id = cellText(row, "conversation_id") || "";
  const transcript = await readTranscript(root, id);
  const workspaces = asList(parseJson2(cellText(row, "workspace_uris") || "[]")) ?? [];
  const parentId = cellText(row, "parent_conversation_id") || linkedParent || null;
  const updated = cellText(row, "last_modified_time") || await fileTime(dbPath2);
  const steps = cellNumber(row, "step_count");
  return agySession({
    id,
    transcript,
    fallbackPath: dbPath2,
    cwd: fileUriPath(asText(workspaces[0])),
    created: transcript.created || updated,
    updated,
    parentId,
    agent: parentId === null ? null : cellText(row, "agent_name") || null,
    steps
  });
}
function agySession(fields) {
  const { prompts } = fields.transcript;
  return session({
    platform: "agy",
    id: fields.id,
    path: fields.transcript.path ?? fields.fallbackPath,
    cwd: fields.cwd,
    createdAt: fields.created,
    updatedAt: fields.updated,
    provider: "google",
    model: null,
    firstUserMessage: prompts[0] ?? "",
    usage: fields.steps === null ? {} : { step_count: fields.steps },
    parentId: fields.parentId,
    agent: fields.agent,
    lastUserMessage: prompts.at(-1) ?? "",
    userMessages: prompts
  });
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/aider-kiro.ts
import { dirname as dirname3, join as join6 } from "node:path";
var AIDER_HISTORY = ".aider.chat.history.md";
var AIDER_BLOCK = "# aider chat started at ";
var scanAider = async (ctx) => {
  const roots = sourceRoots([join6(ctx.env.home, "local-workspaces"), join6(ctx.env.home, "indent")], ctx.roots, [
    "local-workspaces"
  ]);
  const paths = roots.flatMap((root) => boundedNamed(root, AIDER_HISTORY));
  return flatParallel(recent(paths), ctx.workers, aiderSessions);
};
async function aiderSessions(path) {
  const text = await readText(path) ?? "";
  const mtime = await fileTime(path);
  const sessions = [];
  for (const block of text.split(AIDER_BLOCK)) {
    if (block.trim() === "") continue;
    const newline = block.indexOf("\n");
    const firstLine2 = newline === -1 ? block : block.slice(0, newline);
    const body = newline === -1 ? "" : block.slice(newline + 1);
    const stamp = firstLine2.trim();
    const prompt = firstAiderPrompt(body);
    sessions.push(
      session({
        platform: "aider",
        id: `${parentName(path)}-${stamp.replaceAll(":", "-").replaceAll(" ", "-")}`,
        path,
        cwd: dirname3(path),
        createdAt: stamp,
        updatedAt: mtime,
        provider: null,
        model: null,
        firstUserMessage: prompt,
        usage: {},
        lastUserMessage: prompt
      })
    );
  }
  return sessions;
}
function firstAiderPrompt(body) {
  for (const line of body.split(/\r\n|\r|\n/)) if (line.startsWith("#### ")) return line.slice("#### ".length).trim();
  return "";
}
var scanKiro = async (ctx) => {
  const roots = sourceRoots([join6(ctx.env.home, ".kiro")], ctx.roots, [".kiro", "kiro"]);
  const paths = roots.flatMap((root) => glob(join6(root, "sessions", "cli"), "*.json"));
  return flatParallel(recent(paths), ctx.workers, kiroSessions);
};
async function kiroSessions(path) {
  const data = asMap(await readJson(path));
  if (data === void 0) return [];
  const state = asMap(data["session_state"]) ?? {};
  const modelInfo = asMap(asMap(state["rts_model_state"])?.["model_info"]) ?? {};
  const turns = asMap(state["conversation_metadata"])?.["user_turn_metadatas"];
  const edges = await kiroPromptEdges(withSuffix(path, ".jsonl"));
  if (!edges.first) return [];
  const mtime = await fileTime(path);
  return [
    session({
      platform: "kiro",
      id: asText(data["session_id"]) || asText(data["sessionId"]) || stem(path),
      path,
      cwd: asText(data["cwd"]) ?? null,
      createdAt: edges.created || mtime,
      updatedAt: mtime,
      provider: "amazon-bedrock",
      model: asText(modelInfo["model_id"]) ?? null,
      firstUserMessage: edges.first,
      usage: Array.isArray(turns) ? { turn_count: turns.length } : {},
      lastUserMessage: edges.last
    })
  ];
}
async function kiroPromptEdges(path) {
  let first = "";
  let last = "";
  let created = null;
  for await (const row of iterJsonl(path)) {
    if (row["kind"] !== "Prompt") continue;
    const data = asMap(row["data"]) ?? {};
    const prompt = kiroContent(data["content"]);
    if (prompt) {
      first = first || prompt;
      last = prompt;
    }
    const stamp = (asMap(data["meta"]) ?? {})["timestamp"];
    if (created === null && typeof stamp === "number") created = unixSeconds(stamp);
  }
  return { first, last, created };
}
function kiroContent(value) {
  const items = asList(value);
  if (items === void 0) return asText(value) || "";
  const parts = [];
  for (const item of items) {
    const map = asMap(item);
    if (map === void 0) continue;
    const kind = asText(map["kind"]);
    if (kind !== void 0 && kind !== "text") continue;
    const part = asText(map["data"]) || asText(map["text"]) || asText(map["content"]) || "";
    if (part) parts.push(part);
  }
  return parts.join("\n");
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/aside.ts
import { existsSync as existsSync4 } from "node:fs";
import { basename as basename4, dirname as dirname4, join as join7 } from "node:path";
var scanAside = async (ctx) => {
  const roots = sourceRoots([join7(ctx.env.home, ".aside")], ctx.roots, [".aside"]);
  const sessions = [];
  for (const userDir of userDirs(roots)) {
    const index = stateIndex(join7(userDir, "state.db"));
    const paths = glob(join7(userDir, "sessions"), "*/messages.jsonl");
    sessions.push(
      ...await flatParallel(recent(paths), ctx.workers, async (path) => [await asideSession(path, index)])
    );
  }
  return sessions;
};
function userDirs(roots) {
  const dirs = [];
  for (const root of roots) {
    const users = glob(join7(root, "u"), "*", "dirs");
    if (users.length > 0) dirs.push(...users);
    else if (existsSync4(join7(root, "sessions"))) dirs.push(root);
  }
  return dirs;
}
function modelFields(modelJson) {
  const data = modelJson ? asMap(parseJson2(modelJson)) : void 0;
  if (data === void 0) return { provider: null, model: null };
  return {
    provider: asText(data["provider"]) ?? null,
    model: (asText(data["modelId"]) || asText(data["model"])) ?? null
  };
}
function stateIndex(dbPath2) {
  const index = /* @__PURE__ */ new Map();
  if (!existsSync4(dbPath2)) return index;
  const rows = withReadDb(
    dbPath2,
    (db) => db.all("select id, parent_id, title, cwd, model, created_at, updated_at from sessions")
  ) ?? [];
  for (const row of rows) {
    const id = cellText(row, "id");
    if (id === null) continue;
    const { provider, model } = modelFields(cellText(row, "model"));
    index.set(id, {
      parentId: cellText(row, "parent_id"),
      title: cellText(row, "title"),
      cwd: cellText(row, "cwd"),
      provider,
      model,
      createdAt: unixSeconds(cellNumber(row, "created_at") ?? void 0),
      updatedAt: unixSeconds(cellNumber(row, "updated_at") ?? void 0)
    });
  }
  return index;
}
async function asideSession(path, index) {
  const dirName = basename4(dirname4(path));
  const separator = dirName.indexOf("_");
  const id = separator === -1 ? dirName : dirName.slice(separator + 1);
  const row = index.get(id);
  let first = "";
  let last = "";
  let provider;
  let model;
  let created = null;
  let updated = null;
  const prompts = [];
  const usage = {};
  for await (const data of iterJsonl(path)) {
    const stamp = data["timestamp"];
    const moment = typeof stamp === "number" ? unixMillis(Math.trunc(stamp)) : null;
    created = created || moment;
    updated = moment || updated;
    const role = asText(data["role"]);
    if (role === "user") {
      const prompt = contentText(data["content"]);
      if (!prompt) continue;
      first = first || prompt;
      last = prompt;
      prompts.push(prompt);
    } else if (role === "assistant") {
      provider = provider || asText(data["provider"]);
      model = model || asText(data["model"]);
      mergeUsage(usage, asMap(data["usage"]));
    }
  }
  const mtime = row?.createdAt && row.updatedAt ? null : await fileTime(path);
  return session({
    platform: "aside",
    id,
    path,
    cwd: row?.cwd ?? null,
    createdAt: row?.createdAt || created || mtime,
    updatedAt: row?.updatedAt || updated || created || mtime,
    provider: (row?.provider || provider) ?? null,
    model: (row?.model || model) ?? null,
    firstUserMessage: first,
    usage,
    parentId: row?.parentId ?? null,
    agent: row !== void 0 && row.parentId !== null ? row.title : null,
    lastUserMessage: last,
    userMessages: prompts
  });
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/claude.ts
import { join as join8, sep } from "node:path";
var scanClaude = async (ctx) => {
  const appdata = envPath(ctx.env, "APPDATA");
  const roots = existing([
    join8(ctx.env.home, ".claude"),
    envPath(ctx.env, "CLAUDE_CONFIG_DIR"),
    appdata === void 0 ? void 0 : join8(appdata, "Claude"),
    ...ctx.roots
  ]);
  const mains2 = [];
  const subagents = [];
  for (const root of roots) {
    mains2.push(...glob(join8(root, "transcripts"), "*.jsonl"));
    mains2.push(...glob(join8(root, "projects"), "*/*.jsonl"));
    mains2.push(...glob(join8(root, "pre-compact-session-histories"), "*.jsonl"));
    subagents.push(...glob(join8(root, "projects"), "*/*/subagents/**/agent-*.jsonl"));
  }
  const sessions = await jsonlParallel(recent(mains2), ctx.workers, "claude", stem);
  const children = await flatParallel(recent(subagents), ctx.workers, async (path) => {
    const child = await subagentSession(path);
    return child === void 0 ? [] : [child];
  });
  return [...sessions, ...children];
};
async function subagentSession(path) {
  const parts = path.split(sep);
  const at = parts.indexOf("subagents");
  if (at < 1) return void 0;
  const meta = asMap(await readJson(join8(path, "..", `${stem(path)}.meta.json`))) ?? {};
  const first = await firstJsonlRow(path) ?? {};
  const message = asMap(first["message"]) ?? {};
  const description = asText(meta["description"]) || "";
  const task = contentText(message["content"]);
  const prompt = [description, task].filter((part) => part !== "").join("\n");
  const created = asText(first["timestamp"]) || await fileTime(path);
  const id = stem(path);
  return session({
    platform: "claude",
    id: id.startsWith("agent-") ? id.slice("agent-".length) : id,
    path,
    cwd: asText(first["cwd"]) ?? null,
    createdAt: created,
    updatedAt: await fileTime(path) || created,
    provider: null,
    model: null,
    firstUserMessage: prompt,
    usage: {},
    parentId: parts[at - 1] ?? null,
    agent: asText(meta["agentType"]) ?? null,
    lastUserMessage: prompt
  });
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/codex.ts
import { join as join9 } from "node:path";
var THREAD_COLUMNS = "id, rollout_path, cwd, created_at, updated_at, model_provider, model, first_user_message, tokens_used";
var THREADS_SQL = `SELECT ${THREAD_COLUMNS}, source, agent_nickname, agent_role FROM threads`;
var LEGACY_THREADS_SQL = `SELECT ${THREAD_COLUMNS} FROM threads`;
var SPAWN_EDGES_SQL = "SELECT child_thread_id, parent_thread_id FROM thread_spawn_edges";
var scanCodex = async (ctx) => {
  const roots = existing([envPath(ctx.env, "CODEX_HOME"), join9(ctx.env.home, ".codex"), ...ctx.roots]);
  const dbPaths = [];
  const rollouts = [];
  for (const root of roots) {
    dbPaths.push(...glob(root, "state_*.sqlite"));
    rollouts.push(...glob(join9(root, "sessions"), "**/rollout-*.jsonl"));
    rollouts.push(...glob(join9(root, "archived_sessions"), "rollout-*.jsonl"));
  }
  const fromDb = await flatParallel(dbPaths, ctx.workers, async (path) => codexDb(path));
  const fromRollouts = await jsonlParallel(recent(rollouts), ctx.workers, "codex", (path) => stemId(path, "rollout-"));
  return [...fromDb, ...fromRollouts];
};
function threadRows(db) {
  const primary = withQuery(db, THREADS_SQL);
  return primary ?? withQuery(db, LEGACY_THREADS_SQL);
}
function withQuery(db, sql) {
  try {
    return db.all(sql);
  } catch (error) {
    if (error instanceof Error) return void 0;
    throw error;
  }
}
function spawnEdges(db) {
  const edges = /* @__PURE__ */ new Map();
  for (const row of withQuery(db, SPAWN_EDGES_SQL) ?? []) {
    const child = cellText(row, "child_thread_id");
    const parent = cellText(row, "parent_thread_id");
    if (child !== null && parent !== null) edges.set(child, parent);
  }
  return edges;
}
function codexDb(path) {
  const read = withReadDb(path, (db) => {
    const edges = spawnEdges(db);
    const rows = threadRows(db);
    return rows === void 0 ? void 0 : { edges, rows };
  });
  if (read === void 0) return [];
  return read.rows.map((row) => codexRow(path, row, read.edges));
}
function codexRow(path, row, edges) {
  const threadId = String(row["id"] ?? "None");
  const spawn = spawnInfo(cellText(row, "source") ?? void 0);
  const created = cellNumber(row, "created_at");
  const updated = cellNumber(row, "updated_at");
  return session({
    platform: "codex",
    id: threadId,
    path: cellText(row, "rollout_path") || path,
    cwd: cellText(row, "cwd"),
    createdAt: unixSeconds(created ?? void 0),
    updatedAt: unixSeconds(updated ?? void 0),
    provider: cellText(row, "model_provider"),
    model: cellText(row, "model"),
    firstUserMessage: cellText(row, "first_user_message") || "",
    usage: { total_tokens: cellNumber(row, "tokens_used") },
    parentId: (edges.get(threadId) || spawn.parentId) ?? null,
    agent: (nickRole(cellText(row, "agent_nickname") ?? void 0, cellText(row, "agent_role") ?? void 0) || spawn.agent) ?? null
  });
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/json-stores.ts
import { join as join10 } from "node:path";
var scanAmp = async (ctx) => {
  const roots = sourceRoots([join10(ctx.env.home, ".local", "share", "amp")], ctx.roots, ["amp", ".local/share/amp"]);
  const paths = roots.flatMap((root) => glob(join10(root, "threads"), "T-*.json"));
  return flatParallel(recent(paths), ctx.workers, ampSessions);
};
async function ampSessions(path) {
  const data = asMap(await readJson(path));
  if (data === void 0) return [];
  const messages = mapsOf(data["messages"]);
  const { first, last } = messageEdges(messages);
  const initial = asMap(asMap(data["env"])?.["initial"]) ?? {};
  const tree = asMap(asList(initial["trees"])?.[0]);
  const mtime = await fileTime(path);
  return [
    session({
      platform: "amp",
      id: asText(data["id"]) || stem(path),
      path,
      cwd: fileUriPath(tree === void 0 ? void 0 : asText(tree["uri"])),
      createdAt: unixMillis(asInt(data["created"])) || mtime,
      updatedAt: mtime,
      provider: null,
      model: tagModel(initial["tags"]),
      firstUserMessage: first,
      usage: { message_count: messages.length },
      lastUserMessage: last
    })
  ];
}
var scanGemini = async (ctx) => {
  const roots = sourceRoots([join10(ctx.env.home, ".gemini")], ctx.roots, [".gemini"]);
  const paths = roots.flatMap((root) => glob(join10(root, "tmp"), "*/chats/*.json"));
  return flatParallel(recent(paths), ctx.workers, geminiSessions);
};
async function geminiSessions(path) {
  const data = asMap(await readJson(path));
  if (data === void 0) return [];
  const messages = mapsOf(data["messages"]);
  const { first, last } = messageEdges(messages, ["user"]);
  const mtime = await fileTime(path);
  return [
    session({
      platform: "gemini",
      id: asText(data["sessionId"]) || stem(path),
      path,
      cwd: asText(data["projectHash"]) ?? null,
      createdAt: asText(data["startTime"]) || mtime,
      updatedAt: asText(data["lastUpdated"]) || mtime,
      provider: "google",
      model: null,
      firstUserMessage: first,
      usage: { message_count: messages.length },
      lastUserMessage: last
    })
  ];
}
var scanCodebuff = async (ctx) => {
  const defaults = ["manicode", "manicode-dev", "manicode-staging", "codebuff"].map(
    (name) => join10(ctx.env.home, ".config", name)
  );
  const roots = sourceRoots(defaults, ctx.roots, ["manicode", "codebuff"]);
  const paths = roots.flatMap((root) => glob(join10(root, "projects"), "*/chats/*/chat-messages.json"));
  return flatParallel(recent(paths), ctx.workers, (path) => chatSessions("codebuff", path, ["user", "human"]));
};
async function chatSessions(platform, path, roleKeys) {
  const rows = mapsOf(await readJson(path));
  if (rows.length === 0) return [];
  const { first, last } = messageEdges(rows, roleKeys);
  const mtime = await fileTime(path);
  return [
    session({
      platform,
      id: parentName(path),
      path,
      cwd: null,
      createdAt: mtime,
      updatedAt: mtime,
      provider: null,
      model: null,
      firstUserMessage: first,
      usage: { message_count: rows.length },
      lastUserMessage: last
    })
  ];
}
var scanRooCode = (ctx) => scanTaskDirs(ctx, "roo-code", "rooveterinaryinc.roo-cline");
var scanKiloCode = (ctx) => scanTaskDirs(ctx, "kilo-code", "kilocode.kilo-code");
var scanCline = (ctx) => scanTaskDirs(ctx, "cline", "saoudrizwan.claude-dev");
function vscodeStorage(ctx, extension) {
  const appdata = envPath(ctx.env, "APPDATA");
  return [
    join10(ctx.env.home, "Library", "Application Support", "Code", "User", "globalStorage", extension),
    join10(ctx.env.home, ".config", "Code", "User", "globalStorage", extension),
    appdata === void 0 ? void 0 : join10(appdata, "Code", "User", "globalStorage", extension)
  ];
}
async function scanTaskDirs(ctx, platform, extension) {
  const roots = sourceRoots(vscodeStorage(ctx, extension), ctx.roots, [extension]);
  const paths = roots.flatMap((root) => glob(join10(root, "tasks"), "*/api_conversation_history.json"));
  return flatParallel(recent(paths), ctx.workers, (path) => chatSessions(platform, path, ["user"]));
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/jsonl-stores.ts
import { join as join11 } from "node:path";
var scanOpenclaw = async (ctx) => {
  const roots = sourceRoots([join11(ctx.env.home, ".openclaw")], ctx.roots, [".openclaw"]);
  const paths = roots.flatMap((root) => [
    ...glob(join11(root, "agents"), "*/sessions/*.jsonl"),
    ...glob(join11(root, "sessions"), "*.jsonl"),
    ...glob(join11(root, "session-backups"), "*/*.jsonl"),
    ...glob(join11(root, "session-backups"), "*/sessions/*.jsonl")
  ]);
  return jsonlParallel(recent(paths), ctx.workers, "openclaw", stem);
};
var scanQwen = async (ctx) => {
  const roots = sourceRoots([join11(ctx.env.home, ".qwen")], ctx.roots, [".qwen"]);
  const paths = roots.flatMap((root) => glob(join11(root, "projects"), "*/chats/*.jsonl"));
  return jsonlParallel(recent(paths), ctx.workers, "qwen", stem);
};
var scanDroid = async (ctx) => {
  const roots = sourceRoots([join11(ctx.env.home, ".factory")], ctx.roots, [".factory"]);
  const paths = roots.flatMap((root) => glob(join11(root, "sessions"), "*/*.jsonl"));
  return flatParallel(recent(paths), ctx.workers, async (path) => [await droidSession(path)]);
};
async function droidSession(path) {
  let id = stem(path);
  let cwd;
  let created;
  let updated;
  let first = "";
  let last = "";
  const prompts = [];
  const settings = asMap(await readJson(withSuffix(path, ".settings.json"))) ?? {};
  for await (const row of iterJsonl(path)) {
    const stamp = asText(row["timestamp"]);
    created = created || stamp;
    updated = stamp || updated;
    if (row["type"] === "session_start") {
      id = asText(row["id"]) || id;
      cwd = cwd || asText(row["cwd"]);
    }
    const message = asMap(row["message"]) ?? {};
    if (message["role"] !== "user") continue;
    const prompt = withoutSystemReminders(message["content"]);
    if (!prompt) continue;
    first = first || prompt;
    last = prompt;
    prompts.push(prompt);
  }
  const mtime = await fileTime(path);
  return session({
    platform: "droid",
    id,
    path,
    cwd: cwd ?? null,
    createdAt: created || mtime,
    updatedAt: updated || created || mtime,
    provider: null,
    model: asText(settings["model"]) || null,
    firstUserMessage: first,
    usage: numericFields(asMap(settings["tokenUsage"])),
    lastUserMessage: last,
    userMessages: prompts
  });
}
var scanKimi = async (ctx) => {
  const roots = sourceRoots([join11(ctx.env.home, ".kimi")], ctx.roots, [".kimi"]);
  const paths = roots.flatMap((root) => glob(join11(root, "sessions"), "*/*/wire.jsonl"));
  return flatParallel(recent(paths), ctx.workers, async (path) => [await kimiSession(path)]);
};
async function kimiSession(path) {
  let first = "";
  let last = "";
  let created = null;
  let updated = null;
  const prompts = [];
  for await (const row of iterJsonl(path)) {
    const stamp = row["timestamp"];
    const moment = unixSeconds(typeof stamp === "number" ? stamp : void 0);
    created = created || moment;
    updated = moment || updated;
    const payload = asMap(row["payload"]) ?? {};
    const prompt = row["type"] === "TurnBegin" ? asText(payload["user_input"]) : void 0;
    if (!prompt) continue;
    first = first || prompt;
    last = prompt;
    prompts.push(prompt);
  }
  const mtime = await fileTime(path);
  return session({
    platform: "kimi",
    id: parentName(path),
    path,
    cwd: null,
    createdAt: created || mtime,
    updatedAt: updated || mtime,
    provider: "moonshot",
    model: null,
    firstUserMessage: first,
    usage: {},
    lastUserMessage: last,
    userMessages: prompts
  });
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/message-stores.ts
import { join as join12 } from "node:path";
function storePaths(ctx, defaults, fileName) {
  return recent(existing([...defaults, ...ctx.roots.map((root) => join12(root, fileName))]));
}
var scanKiloCli = async (ctx) => flatParallel(
  storePaths(ctx, [join12(ctx.env.home, ".local", "share", "kilo", "kilo.db")], "kilo.db"),
  ctx.workers,
  (path) => messageTable(path, "kilo-cli", "message", "data")
);
var scanHermes = async (ctx) => flatParallel(
  storePaths(ctx, [join12(ctx.env.home, ".hermes", "state.db")], "state.db"),
  ctx.workers,
  (path) => messageTable(path, "hermes", "messages", "data")
);
var scanGoose = async (ctx) => {
  const defaults = [
    join12(ctx.env.home, ".local", "share", "goose", "sessions", "sessions.db"),
    join12(ctx.env.home, "Library", "Application Support", "goose", "sessions", "sessions.db")
  ];
  return flatParallel(
    storePaths(ctx, defaults, "sessions.db"),
    ctx.workers,
    (path) => messageTable(path, "goose", "messages", "data")
  );
};
var scanCrush = async (ctx) => flatParallel(
  storePaths(ctx, [join12(ctx.env.home, ".local", "share", "crush", "crush.db")], "crush.db"),
  ctx.workers,
  (path) => messageTable(path, "crush", "messages", "parts")
);
async function messageTable(path, platform, table, column) {
  const rows = withReadDb(
    path,
    (db) => db.all(`select session_id, role, ${column} as data, created_at from ${table} order by created_at`)
  );
  return rows === void 0 ? [] : groupRows(platform, path, rows);
}
function stampOf(row) {
  const value = row["created_at"];
  if (typeof value === "number" && Number.isInteger(value)) return value > 1e10 ? unixMillis(value) : null;
  if (typeof value === "bigint") return value > 10000000000n ? unixMillis(Number(value)) : null;
  return typeof value === "string" ? value : null;
}
function messageJson(row) {
  const role = cellText(row, "role");
  const text = cellText(row, "data");
  const raw = text === null ? void 0 : asMap(parseJson2(text));
  if (raw === void 0) return { role: role || "", content: text || "" };
  return "role" in raw ? raw : { ...raw, role: role || "" };
}
async function groupRows(platform, path, rows) {
  const mtime = await fileTime(path);
  const grouped = /* @__PURE__ */ new Map();
  const stamps = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const id = cellText(row, "session_id");
    if (id === null) continue;
    const messages = grouped.get(id) ?? [];
    messages.push(messageJson(row));
    grouped.set(id, messages);
    if (!stamps.has(id)) stamps.set(id, stampOf(row) || mtime || "");
  }
  const sessions = [];
  for (const [id, messages] of grouped) {
    const { first, last } = userEdges(messages);
    if (!first) continue;
    sessions.push(
      session({
        platform,
        id,
        path,
        cwd: null,
        createdAt: stamps.get(id) || mtime,
        updatedAt: mtime,
        provider: firstField(messages, ["providerID", "provider_id", "provider"]),
        model: firstField(messages, ["modelID", "model_id", "model"]),
        firstUserMessage: first,
        usage: { message_count: messages.length },
        lastUserMessage: last
      })
    );
  }
  return sessions;
}
function messageContent(message) {
  for (const key of ["content", "parts", "text"]) {
    const value = message[key];
    const parsed = typeof value === "string" ? parseJson2(value) : value;
    const result = contentText(parsed) || (typeof value === "string" ? value : "");
    if (result) return result;
  }
  return "";
}
function userEdges(messages) {
  let first = "";
  let last = "";
  for (const message of messages) {
    if (asText(message["role"]) !== "user") continue;
    const prompt = messageContent(message);
    if (!prompt) continue;
    first = first || prompt;
    last = prompt;
  }
  return { first, last };
}
function firstField(messages, keys) {
  for (const message of messages) {
    for (const key of keys) {
      const value = asText(message[key]);
      if (value) return value;
    }
  }
  return null;
}
var scanZed = async (ctx) => {
  const defaults = [join12(ctx.env.home, "Library", "Application Support", "Zed", "threads", "threads.db")];
  return flatParallel(storePaths(ctx, defaults, "threads.db"), ctx.workers, zedSessions);
};
async function zedSessions(path) {
  const rows = withReadDb(path, (db) => db.all("select id, data_type, data, updated_at from threads"));
  if (rows === void 0) return [];
  const mtime = await fileTime(path);
  const sessions = [];
  for (const row of rows) {
    if (cellText(row, "data_type") !== "json") continue;
    const decoded = utf8OrUndefined(cellBytes(row, "data"));
    const data = decoded === void 0 ? void 0 : asMap(parseJson2(decoded));
    const messages = zedMessages(data);
    const { first, last } = userEdges(messages);
    if (!first) continue;
    const updated = cellText(row, "updated_at") || mtime;
    sessions.push(
      session({
        platform: "zed",
        id: cellText(row, "id") || stem(path),
        path,
        cwd: null,
        createdAt: updated,
        updatedAt: updated,
        provider: "zed.dev",
        model: asText(asMap(data?.["model"])?.["model"]) ?? null,
        firstUserMessage: first,
        usage: { message_count: messages.length },
        lastUserMessage: last
      })
    );
  }
  return sessions;
}
function zedMessages(data) {
  for (const key of ["messages", "turns", "entries"]) {
    const value = data?.[key];
    if (Array.isArray(value)) return mapsOf(value);
  }
  return [];
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/omo-harness.ts
import { dirname as dirname5, join as join13 } from "node:path";
var NATIVE_PLATFORM = {
  claude: "claude",
  codex: "codex",
  omp: "oh-my-pi",
  omo: "senpi",
  "omo-compatible": "senpi",
  agy: "agy",
  "agy-acp": "agy"
};
var USAGE_KEYS2 = [
  "input_tokens",
  "output_tokens",
  "cache_read_tokens",
  "cache_write_tokens",
  "thinking_tokens",
  "total_tokens"
];
var scanOmoHarness = async (ctx) => {
  const state = join13(ctx.env.home, ".local", "state");
  const roots = sourceRoots(
    [
      envPath(ctx.env, "FAP_DRIVERS_STATE"),
      envPath(ctx.env, "OMO_HARNESS_STATE"),
      join13(state, "fap-drivers"),
      join13(state, "omo-harness"),
      join13(state, "omo-agy")
    ],
    ctx.roots,
    ["omo-harness"]
  );
  const records = roots.flatMap((root) => glob(join13(root, "threads"), "*/thread.json"));
  return flatParallel(recent(records), ctx.workers, threadSession);
};
async function readMap(path) {
  return asMap(await readJson(path));
}
async function threadSession(path) {
  const thread = await readMap(path);
  const id = thread === void 0 ? void 0 : asText(thread["thread"]);
  if (thread === void 0 || !id) return [];
  const dir = dirname5(path);
  const prompts = [];
  const usage = {};
  let cost = 0;
  let costSeen = false;
  const turns = glob(join13(dir, "turns"), "t*", "dirs");
  for (const turn of turns) {
    const message = asText((await readMap(join13(turn, "request.json")))?.["message"]);
    if (message) prompts.push(message);
    const result = await readMap(join13(turn, "result.json"));
    const turnUsage = asMap(result?.["usage"]) ?? {};
    for (const key of USAGE_KEYS2) {
      const amount = asNumber(turnUsage[key]);
      if (amount !== void 0) usage[key] = (asNumber(usage[key]) ?? 0) + amount;
    }
    const turnCost = asNumber(result?.["cost_usd"]);
    if (turnCost !== void 0) {
      cost += turnCost;
      costSeen = true;
    }
  }
  if (costSeen) usage["cost_total"] = cost;
  const harness = asText(thread["harness"]) || "";
  const surface2 = asText(thread["surface"]);
  const mtime = await fileTime(path);
  const created = asText(thread["created_at"]) || mtime;
  const link = await nativeLink(dir, harness);
  return [
    session({
      platform: "omo-harness",
      id,
      path,
      cwd: asText(thread["cwd"]) ?? null,
      createdAt: created,
      updatedAt: asText(thread["updated_at"]) || created,
      provider: null,
      model: asText(thread["model"]) || null,
      firstUserMessage: prompts[0] ?? "",
      usage: { turn_count: turns.length, ...usage },
      parentId: asText(thread["parent_thread"]) || null,
      agent: surface2 ? `${harness}/${surface2}` : harness || null,
      lastUserMessage: prompts.at(-1) ?? "",
      userMessages: prompts,
      ...link === void 0 ? {} : { links: [link] }
    })
  ];
}
async function nativeLink(dir, harness) {
  const platform = NATIVE_PLATFORM[harness];
  const native = await readMap(join13(dir, "session.json"));
  const id = native === void 0 ? void 0 : asText(native["id"]);
  if (platform === void 0 || !id) return void 0;
  return { platform, id, path: asText(native?.["file"]) || null };
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/opencode.ts
import { existsSync as existsSync5 } from "node:fs";
import { join as join15 } from "node:path";

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/opencode-files.ts
import { basename as basename5, dirname as dirname6, join as join14 } from "node:path";
async function fileSessions(roots, workers) {
  const messageDirs = roots.flatMap((root) => glob(join14(root, "messages"), "ses_*", "dirs"));
  const sessions = await pool(messageDirs, workers, (dir) => fileSession(dirname6(dirname6(dir)), dir));
  return sessions.filter((item) => item !== void 0);
}
async function readMap2(path) {
  return asMap(await readJson(path));
}
async function fileSession(root, messageDir) {
  const messages = glob(messageDir, "*.json").toSorted(
    (left, right) => basename5(left) < basename5(right) ? -1 : basename5(left) > basename5(right) ? 1 : 0
  );
  const firstPath = messages[0];
  const first = firstPath === void 0 ? void 0 : await readMap2(firstPath);
  if (first === void 0) return void 0;
  const id = asText(first["sessionID"]) || basename5(messageDir);
  const model = asMap(first["model"]) ?? {};
  const pathInfo = asMap(first["path"]) ?? {};
  const stamps = [];
  for (const path of messages) {
    const created = asInt(asMap((await readMap2(path))?.["time"])?.["created"]);
    if (created !== void 0) stamps.push(created);
  }
  const { firstPrompt, lastPrompt } = await promptEdges2(root, id, messages);
  return session({
    platform: "opencode",
    id,
    path: messageDir,
    cwd: asText(pathInfo["cwd"]) ?? null,
    createdAt: unixMillis(stamps.length > 0 ? Math.min(...stamps) : void 0),
    updatedAt: unixMillis(stamps.length > 0 ? Math.max(...stamps) : void 0),
    provider: asText(model["providerID"]) ?? null,
    model: asText(model["modelID"]) ?? null,
    firstUserMessage: firstPrompt,
    usage: { message_count: messages.length },
    lastUserMessage: lastPrompt
  });
}
async function promptEdges2(root, id, messages) {
  let firstPrompt = "";
  let lastPrompt = "";
  for (const path of messages) {
    const data = await readMap2(path);
    if (data === void 0 || data["role"] !== "user") continue;
    for (const part of glob(join14(root, "parts", asText(data["id"]) || ""), "*.json")) {
      const partData = await readMap2(part);
      if (partData === void 0 || partData["sessionID"] !== id) continue;
      const value = asText(partData["text"]);
      if (!value) continue;
      firstPrompt = firstPrompt || value;
      lastPrompt = value;
    }
  }
  return { firstPrompt, lastPrompt };
}
async function storageSessions(roots) {
  const sessions = [];
  for (const root of roots) {
    for (const path of glob(join14(root, "storage", "session"), "*/ses_*.json")) {
      const info = await readMap2(path);
      if (info === void 0) continue;
      const time = asMap(info["time"]) ?? {};
      sessions.push(
        session({
          platform: "opencode",
          id: asText(info["id"]) || stem(path),
          path,
          cwd: asText(info["directory"]) ?? null,
          createdAt: unixMillis(asInt(time["created"])),
          updatedAt: unixMillis(asInt(time["updated"])),
          provider: null,
          model: null,
          firstUserMessage: asText(info["title"]) || "",
          usage: {},
          parentId: asText(info["parentID"]) ?? null,
          agent: asText(info["agent"]) ?? null
        })
      );
    }
  }
  return sessions;
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/opencode.ts
var MAX_OPENCODE_SESSIONS = 5e4;
var MAX_OPENCODE_CLI_SESSIONS = 100;
var OPENCODE_TIMEOUT_MS = 8e3;
var SESSION_COLUMNS = "id, title, directory, time_created, time_updated, cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write, model";
var SESSION_SQL = `select ${SESSION_COLUMNS}, parent_id, agent from session where time_archived is null order by time_updated desc limit ${MAX_OPENCODE_SESSIONS}`;
var LEGACY_SESSION_SQL = `select ${SESSION_COLUMNS} from session where time_archived is null order by time_updated desc limit 2000`;
var USAGE_COLUMNS = [
  ["cost", "cost_total"],
  ["tokens_input", "input"],
  ["tokens_output", "output"],
  ["tokens_reasoning", "reasoning"],
  ["tokens_cache_read", "cacheRead"],
  ["tokens_cache_write", "cacheWrite"]
];
var scanOpencode = async (ctx) => {
  if (ctx.roots.length === 0) {
    const fromDb = await dbSessions(ctx);
    if (fromDb.length > 0) return fromDb;
    const fromCli = await cliSessions(ctx.exec);
    if (fromCli.length > 0) return fromCli;
  }
  const appdata = envPath(ctx.env, "APPDATA");
  const roots = existing([
    envPath(ctx.env, "OPENCODE_HOME"),
    join15(ctx.env.home, ".opencode"),
    join15(ctx.env.home, ".local", "share", "opencode"),
    appdata === void 0 ? void 0 : join15(appdata, "opencode"),
    ...ctx.roots
  ]);
  return [...await fileSessions(roots, ctx.workers), ...await storageSessions(roots)];
};
async function opencodeText(exec, args) {
  const result = await exec(["opencode", ...args], OPENCODE_TIMEOUT_MS);
  return result === void 0 || result.code !== 0 ? void 0 : result.stdout;
}
async function dbPath(ctx) {
  const reported = (await opencodeText(ctx.exec, ["db", "path"]))?.trim();
  const appdata = envPath(ctx.env, "APPDATA");
  const candidates = [
    reported ? expandHome(reported, ctx.env.home) : void 0,
    join15(ctx.env.home, ".local", "share", "opencode", "opencode.db"),
    appdata === void 0 ? void 0 : join15(appdata, "opencode", "opencode.db")
  ];
  return candidates.find((path) => path !== void 0 && path !== "" && existsSync5(path));
}
function sessionRows(db) {
  try {
    return db.all(SESSION_SQL);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return db.all(LEGACY_SESSION_SQL);
  }
}
async function dbSessions(ctx) {
  const path = await dbPath(ctx);
  if (path === void 0) return [];
  return (withReadDb(path, sessionRows) ?? []).map(dbSession);
}
function dbSession(row) {
  const id = cellText(row, "id") || "";
  const model = asMap(parseJson2(cellText(row, "model") || ""));
  const usage = {};
  for (const [column, key] of USAGE_COLUMNS) {
    const value = cellNumber(row, column);
    if (value !== null) usage[key] = value;
  }
  return session({
    platform: "opencode",
    id,
    path: `opencode://${id}`,
    cwd: cellText(row, "directory"),
    createdAt: unixMillis(cellInt(row, "time_created") ?? void 0),
    updatedAt: unixMillis(cellInt(row, "time_updated") ?? void 0),
    provider: model === void 0 ? null : asText(model["providerID"]) ?? null,
    model: model === void 0 ? null : asText(model["id"]) ?? null,
    firstUserMessage: cellText(row, "title") || "",
    usage,
    parentId: cellText(row, "parent_id"),
    agent: cellText(row, "agent")
  });
}
async function cliSessions(exec) {
  const text = await opencodeText(exec, [
    "session",
    "list",
    "--format",
    "json",
    "--max-count",
    String(MAX_OPENCODE_CLI_SESSIONS)
  ]);
  if (text === void 0) return [];
  const data = parseJson2(text);
  return Array.isArray(data) ? mapsOf(data).map(cliSession) : [];
}
function cliSession(item) {
  const id = asText(item["id"]) || "";
  const usage = {};
  const cost = asNumber(item["cost"]);
  if (cost !== void 0) usage["cost_total"] = cost;
  const tokens = asMap(item["tokens"]);
  for (const key of ["input", "output", "reasoning", "cacheRead", "cacheWrite"]) {
    const value = asNumber(tokens?.[key]);
    if (value !== void 0) usage[key] = value;
  }
  return session({
    platform: "opencode",
    id,
    path: `opencode://${id}`,
    cwd: asText(item["directory"]) ?? null,
    createdAt: unixMillis(asInt(item["created"])),
    updatedAt: unixMillis(asInt(item["updated"])),
    provider: null,
    model: null,
    firstUserMessage: asText(item["title"]) || "",
    usage
  });
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/pi-family.ts
import { join as join16 } from "node:path";
var SENPI = { platform: "senpi", configDirs: [".omo", ".senpi", ".pi"], xdgApp: "senpi" };
var OH_MY_PI = { platform: "oh-my-pi", configDirs: [".omp"], xdgApp: "omp" };
var GAJAE_CODE = { platform: "gajae-code", configDirs: [".gjc"], xdgApp: "gjc" };
var scanSenpi = (ctx) => scanFamily(ctx, SENPI);
var scanOhMyPi = (ctx) => scanFamily(ctx, OH_MY_PI);
var scanGajaeCode = (ctx) => scanFamily(ctx, GAJAE_CODE);
async function scanFamily(ctx, family) {
  const paths = familyRoots(ctx, family).flatMap((root) => glob(join16(root, "sessions"), "**/*.jsonl"));
  return jsonlParallel(recent(paths), ctx.workers, family.platform, (path) => stemId(path, "_"));
}
function familyRoots(ctx, family) {
  const roots = [];
  for (const configDir of family.configDirs) {
    const base = join16(ctx.env.home, configDir);
    roots.push(join16(base, "agent"));
    roots.push(...glob(base, "profiles/*/agent", "dirs"));
  }
  const xdgData = envPath(ctx.env, "XDG_DATA_HOME");
  if (xdgData !== void 0) {
    const appRoot = join16(xdgData, family.xdgApp);
    roots.push(appRoot);
    roots.push(...glob(appRoot, "profiles/*", "dirs"));
  }
  roots.push(...ctx.roots);
  return existing(roots);
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/sources/sqlite-stores.ts
import { existsSync as existsSync6 } from "node:fs";
import { join as join17 } from "node:path";
var KODU_EXTENSION = "kodu-ai.claude-dev-experimental";
var TASKS_SQL = "select id, name, dir_absolute_path, created_at, updated_at, tokens_in, tokens_out, cache_reads, cache_writes, cost from tasks";
var MESSAGES_SQL = "select role, content, model_id, started_at, finished_at, tokens_in, tokens_out, cache_reads, cache_writes, cost from messages where task_id = ? order by started_at";
var KODU_USAGE = [
  ["tokens_in", "input"],
  ["tokens_out", "output"],
  ["cache_reads", "cacheRead"],
  ["cache_writes", "cacheWrite"],
  ["cost", "cost_total"]
];
var scanKodu = async (ctx) => {
  const roots = sourceRoots(vscodeStorage(ctx, KODU_EXTENSION), ctx.roots, [KODU_EXTENSION]);
  const paths = roots.map((root) => join17(root, "db", "Azad.db")).filter((path) => existsSync6(path));
  return flatParallel(recent(paths), ctx.workers, koduDb);
};
async function koduDb(path) {
  const mtime = await fileTime(path);
  return withReadDb(path, (db) => db.all(TASKS_SQL).map((row) => koduSession(path, db, row, mtime))) ?? [];
}
function koduSession(path, db, row, mtime) {
  const id = cellText(row, "id") || "";
  let first = "";
  let last = "";
  let model = null;
  for (const message of db.all(MESSAGES_SQL, [id])) {
    model = model || cellText(message, "model_id");
    if (cellText(message, "role") !== "user") continue;
    const prompt = contentOf(cellText(message, "content") ?? void 0);
    first = first || prompt;
    last = prompt;
  }
  const usage = {};
  for (const [column, key] of KODU_USAGE) {
    const value = cellNumber(row, column);
    if (value !== null) usage[key] = value;
  }
  return session({
    platform: "kodu",
    id,
    path,
    cwd: cellText(row, "dir_absolute_path"),
    createdAt: unixMillis(cellInt(row, "created_at") ?? void 0),
    updatedAt: unixMillis(cellInt(row, "updated_at") ?? void 0) || mtime,
    provider: null,
    model,
    firstUserMessage: first,
    usage,
    lastUserMessage: last
  });
}
var scanCursorCli = async (ctx) => {
  const roots = sourceRoots([join17(ctx.env.home, ".cursor")], ctx.roots, [".cursor"]);
  const paths = roots.flatMap((root) => glob(join17(root, "chats"), "*/*/store.db"));
  return flatParallel(recent(paths), ctx.workers, cursorDb);
};
async function cursorDb(path) {
  const rows = withReadDb(path, (db) => db.all("select data from blobs"));
  if (rows === void 0) return [];
  let first = "";
  let last = "";
  for (const row of rows) {
    const decoded = utf8OrUndefined(cellBytes(row, "data"));
    const data = decoded === void 0 ? void 0 : asMap(parseJson2(decoded));
    if (data === void 0 || data["role"] !== "user") continue;
    const prompt = cursorPrompt(contentOf(data["content"]));
    if (!prompt) continue;
    first = first || prompt;
    last = prompt;
  }
  if (!first) return [];
  const mtime = await fileTime(path);
  return [
    session({
      platform: "cursor-cli",
      id: parentName(path),
      path,
      cwd: null,
      createdAt: mtime,
      updatedAt: mtime,
      provider: "cursor",
      model: null,
      firstUserMessage: first,
      usage: { blob_count: rows.length },
      lastUserMessage: last
    })
  ];
}
function cursorPrompt(value) {
  const start = value.indexOf("<user_query>");
  const end = value.indexOf("</user_query>");
  if (start >= 0 && end > start) return value.slice(start + "<user_query>".length, end).trim();
  if (value.trimStart().startsWith("<user_info>")) return "";
  return value.trim();
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/scanners.ts
var SOURCE_SCANNERS = {
  codex: scanCodex,
  claude: scanClaude,
  senpi: scanSenpi,
  "oh-my-pi": scanOhMyPi,
  "gajae-code": scanGajaeCode,
  opencode: scanOpencode,
  openclaw: scanOpenclaw,
  droid: scanDroid,
  amp: scanAmp,
  gemini: scanGemini,
  kimi: scanKimi,
  qwen: scanQwen,
  codebuff: scanCodebuff,
  "roo-code": scanRooCode,
  "kilo-code": scanKiloCode,
  cline: scanCline,
  kodu: scanKodu,
  "cursor-cli": scanCursorCli,
  aider: scanAider,
  "kilo-cli": scanKiloCli,
  hermes: scanHermes,
  goose: scanGoose,
  crush: scanCrush,
  zed: scanZed,
  kiro: scanKiro,
  aside: scanAside,
  agy: scanAgy,
  "omo-harness": scanOmoHarness
};
function isSourceId(name) {
  return Object.hasOwn(SOURCE_SCANNERS, name);
}
var SOURCE_IDS = Object.keys(SOURCE_SCANNERS).filter(isSourceId);
var SOURCE_ALIASES = {
  cursor: "cursor-cli",
  factory: "droid",
  roo: "roo-code",
  roocode: "roo-code",
  kilocode: "kilo-code",
  kilo: "kilo-cli",
  omp: "oh-my-pi",
  ohmypi: "oh-my-pi",
  oh_my_pi: "oh-my-pi",
  gjc: "gajae-code",
  gajae: "gajae-code",
  gajaecode: "gajae-code",
  "aside-browser": "aside",
  antigravity: "agy",
  harness: "omo-harness",
  "fap-drivers": "omo-harness"
};
function selectSources(names) {
  if (names.length === 0) return { kind: "ok", sources: SOURCE_IDS };
  const selected = /* @__PURE__ */ new Set();
  const unknown = [];
  for (const raw of names) {
    const name = raw.trim().toLowerCase();
    if (name.includes(",")) return { kind: "comma", name: raw };
    const id = SOURCE_ALIASES[name] ?? name;
    if (isSourceId(id)) selected.add(id);
    else unknown.push(raw);
  }
  if (unknown.length > 0) return { kind: "unknown", names: unknown };
  return { kind: "ok", sources: SOURCE_IDS.filter((id) => selected.has(id)) };
}
async function scan(ctx, sources) {
  const found = await pool(sources, ctx.workers, (id) => SOURCE_SCANNERS[id](ctx));
  return dedupe(found.flat());
}
function linkageScore(item) {
  return (item.parentId === null ? 0 : 1) + (item.agent === null ? 0 : 1);
}
function dedupe(sessions) {
  const found = /* @__PURE__ */ new Map();
  for (const item of sessions) {
    const key = `${item.platform}\0${item.id}`;
    const current = found.get(key);
    if (current === void 0) {
      found.set(key, item);
      continue;
    }
    const [winner, twin] = linkageScore(item) > linkageScore(current) ? [item, current] : [current, item];
    found.set(
      key,
      winner.userMessages === null && twin.userMessages !== null ? { ...winner, userMessages: twin.userMessages } : winner
    );
  }
  return [...found.values()];
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/ops.ts
function sourcesList() {
  return ok({
    sources: SOURCE_IDS.map((source) => ({
      source,
      aliases: Object.entries(SOURCE_ALIASES).filter(([, target]) => target === source).map(([alias]) => alias)
    }))
  });
}
async function scanScope(input, runtime) {
  const selection = selectSources(input.source ?? []);
  if (selection.kind === "comma")
    return fail(
      "invalid_input",
      `source "${selection.name}" holds a comma`,
      'Pass one source per value: source: ["senpi", "opencode"].'
    );
  if (selection.kind === "unknown")
    return fail(
      "unknown_source",
      `unknown source ${selection.names.join(", ")}`,
      "Call sources.list for the source ids and aliases."
    );
  const workers = input.workers ?? runtime.defaultWorkers;
  if (!Number.isInteger(workers) || workers < 1)
    return fail("invalid_input", "workers must be a positive integer", "Omit workers or pass 1 or more.");
  const ctx = {
    env: runtime.env,
    exec: runtime.exec,
    roots: (input.root ?? []).map((root) => expandHome(root, runtime.env.home)),
    workers
  };
  return { kind: "scanned", sessions: byCreatedDesc(await scan(ctx, selection.sources)) };
}
async function narrow(input, runtime) {
  const now = runtime.nowMs();
  const startMs = input.since === void 0 ? void 0 : dateBound(input.since, "start", now);
  const endMs = input.until === void 0 ? void 0 : dateBound(input.until, "end", now);
  if (input.since !== void 0 && startMs === void 0) return badBound("since", input.since);
  if (input.until !== void 0 && endMs === void 0) return badBound("until", input.until);
  const limit = input.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 0)
    return fail("invalid_input", "limit must be a whole number of 0 or more", "Pass limit: 20.");
  const scanned = await scanScope(input, runtime);
  if (scanned.kind === "error") return scanned;
  const filtered = applyFilter(scanned.sessions, { startMs, endMs, cwd: input.cwd, model: input.model });
  return { kind: "narrowed", all: scanned.sessions, filtered, limit };
}
function badBound(field2, value) {
  return fail(
    "invalid_input",
    `${field2} "${value}" is not a date`,
    "Use YYYY, YYYY-MM, YYYY-MM-DD, today, yesterday or Nd (e.g. 7d)."
  );
}
async function sessionsList(input, runtime) {
  const narrowed = await narrow(input, runtime);
  if (narrowed.kind === "error") return narrowed;
  return ok(listPayload(narrowed.filtered, narrowed.all, narrowed.limit, input.includeSubagents === true));
}
async function sessionsSearch(input, runtime) {
  const queries = input.query.map((query) => query.trim()).filter((query) => query !== "");
  if (queries.length === 0)
    return fail(
      "empty_query",
      "search needs at least one non-empty query",
      'Pass query: ["words"], or use sessions.list.'
    );
  const narrowed = await narrow(input, runtime);
  if (narrowed.kind === "error") return narrowed;
  return ok(searchPayload(narrowed.filtered, narrowed.all, queries, narrowed.limit, input.includeSubagents === true));
}
async function sessionsGet(input, runtime) {
  const ids = input.session.filter((id) => id !== "");
  if (ids.length === 0)
    return fail(
      "invalid_input",
      "get needs at least one session id",
      'Pass session: ["<id or id prefix>"] from a list or search row.'
    );
  const scanned = await scanScope(input, runtime);
  if (scanned.kind === "error") return scanned;
  return ok(await getPayload(scanned.sessions, ids));
}
async function resolveOne(input, runtime) {
  const scanned = await scanScope(input, runtime);
  if (scanned.kind === "error") return scanned;
  const exact = scanned.sessions.filter((item) => item.id === input.session);
  const found = exact.length > 0 ? exact : scanned.sessions.filter((item) => item.id.startsWith(input.session));
  const [first, second] = found;
  if (first === void 0)
    return fail(
      "session_not_found",
      `no session ${input.session}`,
      "Find the id with sessions.search or sessions.list first."
    );
  if (second !== void 0)
    return fail(
      "ambiguous_session",
      `${input.session} matches ${found.length} sessions: ${found.slice(0, 10).map((item) => `${item.platform}:${item.id}`).join(", ")}`,
      "Pass the full id, or narrow with source."
    );
  return first;
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/runtime.ts
import { availableParallelism, homedir } from "node:os";
var nodeExec = async (argv, timeoutMs) => {
  const [command2, ...args] = argv;
  const binary = command2 === void 0 ? null : Bun.which(command2);
  if (binary === null) return void 0;
  try {
    const child = Bun.spawn([binary, ...args], { stdout: "pipe", stderr: "ignore", timeout: timeoutMs });
    const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    return child.signalCode === null ? { code, stdout } : void 0;
  } catch (error) {
    if (error instanceof Error) return void 0;
    throw error;
  }
};
function defaultRuntime() {
  const cores = availableParallelism();
  return {
    env: { home: homedir(), get: (name) => process.env[name] },
    exec: nodeExec,
    nowMs: () => Date.now(),
    defaultWorkers: Math.min(Math.max(cores * 4, 8), 64)
  };
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/src/transcript-read.ts
import { existsSync as existsSync7 } from "node:fs";
import { open } from "node:fs/promises";
var DEFAULT_SLICE_BYTES = 32768;
var MAX_SLICE_BYTES = 1048576;
async function readWindow(path, from, maxBytes) {
  const handle = await open(path, "r");
  try {
    const size = (await handle.stat()).size;
    const length = Math.min(maxBytes, size);
    const start = from === "head" ? 0 : size - length;
    const bytes = new Uint8Array(length);
    const { bytesRead } = await handle.read(bytes, 0, length, start);
    return { start, bytes: bytes.subarray(0, bytesRead), size };
  } finally {
    await handle.close();
  }
}
function sliceEvents(window, from) {
  const { bytes, start, size } = window;
  let cursor = from === "tail" && start > 0 ? bytes.indexOf(10) + 1 : 0;
  if (from === "tail" && start > 0 && cursor === 0)
    return { events: [], end: start + bytes.length, first: start + bytes.length };
  const first = start + cursor;
  const events2 = [];
  const decoder = new TextDecoder("utf-8", { fatal: false });
  while (cursor < bytes.length) {
    const newline = bytes.indexOf(10, cursor);
    const atEnd = start + bytes.length === size;
    if (newline === -1 && !atEnd) break;
    const stop = newline === -1 ? bytes.length : newline;
    const record = parseJson2(decoder.decode(bytes.subarray(cursor, stop)));
    if (record !== void 0) events2.push({ byte: start + cursor, record });
    cursor = stop + 1;
  }
  return { events: events2, end: start + Math.min(cursor, bytes.length), first };
}
async function locate(input, runtime) {
  if (input.path === void 0 === (input.session === void 0))
    return fail(
      "invalid_input",
      "pass exactly one of session and path",
      "Pass path: row.path from a list or search row (no scan), or session: an id."
    );
  if (input.path !== void 0) {
    if (!existsSync7(input.path))
      return fail(
        "session_not_found",
        `no file at ${input.path}`,
        "Take path from a current sessions.list or sessions.search row."
      );
    if (!input.path.endsWith(".jsonl")) return notJsonl(input.path);
    return { path: input.path, session: null };
  }
  const found = await resolveOne({ ...input, session: input.session ?? "" }, runtime);
  if ("kind" in found) return found;
  if (!found.path.endsWith(".jsonl")) return notJsonl(found.path);
  return { path: found.path, session: toRow(found, childCounts([found])) };
}
function notJsonl(path) {
  return fail(
    "transcript_unavailable",
    `${path} is not a JSONL transcript`,
    "Use sessions.get for its prompts and events."
  );
}
async function transcriptRead(input, runtime) {
  const maxBytes = input.maxBytes ?? DEFAULT_SLICE_BYTES;
  if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_SLICE_BYTES)
    return fail(
      "invalid_input",
      `maxBytes must be 1..${MAX_SLICE_BYTES}`,
      `Omit maxBytes (${DEFAULT_SLICE_BYTES}) or pass a smaller slice.`
    );
  const target = await locate(input, runtime);
  if ("kind" in target) return target;
  const from = input.from ?? "tail";
  const window = await readWindow(target.path, from, maxBytes);
  const { events: events2, end, first } = sliceEvents(window, from);
  return ok({
    session: target.session,
    path: target.path,
    from,
    range: { start_byte: first, end_byte: end, file_bytes: window.size },
    events: events2,
    truncated: first > 0 || end < window.size
  });
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/surface.ts
var SURFACE_KINDS = {
  invalid_input: "usage",
  unknown_source: "usage",
  empty_query: "usage",
  session_not_found: "not_found",
  ambiguous_session: "ambiguous",
  transcript_unavailable: "unsupported"
};
function unwrap(result) {
  if (result.kind === "error")
    throw new SurfaceError(SURFACE_KINDS[result.error.code], result.error.message, result.error.next_action);
  return result;
}
var scope = {
  source: s.optional(
    s.array(s.string(), {
      description: "Source ids or aliases (claude, codex, senpi, opencode, agy, omo-harness, ...); one per value. Omit for every source."
    })
  ),
  root: s.optional(
    s.array(s.string(), { description: "Extra store roots to scan, for stores outside their default place." })
  ),
  workers: s.optional(s.integer({ description: "Parallel scans and file reads (default: 4 x cores, 8..64)." }))
};
var narrowing = {
  ...scope,
  since: s.optional(
    s.string({ description: "Created on or after: YYYY, YYYY-MM, YYYY-MM-DD, today, yesterday or Nd (e.g. 7d)." })
  ),
  until: s.optional(
    s.string({ description: "Created before the end of this day, month or year (same forms as since)." })
  ),
  cwd: s.optional(s.string({ description: "Case-insensitive substring of the working directory." })),
  model: s.optional(s.string({ description: "Case-insensitive substring of the model." })),
  limit: s.optional(s.integer({ description: "Most rows returned (default 20)." })),
  includeSubagents: s.optional(
    s.boolean({ description: "Also return subagent and child sessions as rows (hidden by default)." })
  )
};
function createSurface(runtime) {
  return defineSurface({
    name: "coding-agent-sessions",
    version: "2.0.0",
    description: "Find, search and read local coding-agent sessions across Claude, Codex, OpenCode, omo/senpi, agy, omo-harness threads and 20 more agents.",
    instructions: "Start narrow: sessions_list or sessions_search with source, since and limit. Read one session with sessions_get, or a slice of its transcript with transcript_read. A call without source scans every store on the machine.",
    ops: {
      sources: {
        list: op({
          description: "List the source ids and their aliases. Reads nothing.",
          input: s.object({}),
          annotations: { readOnly: true },
          run: () => sourcesList()
        })
      },
      sessions: {
        list: op({
          description: "Sessions newest first, with first and last prompt previews. Scans the selected sources.",
          input: s.object(narrowing),
          annotations: { readOnly: true },
          run: async (input) => unwrap(await sessionsList(input, runtime))
        }),
        search: op({
          description: "Sessions whose metadata or user prompts contain a query; each hit says which field matched. Repeat query for lanes.",
          input: s.object({
            ...narrowing,
            query: s.array(s.string(), { description: "Search text; several values run as separate lanes." })
          }),
          annotations: { readOnly: true },
          run: async (input) => unwrap(await sessionsSearch(input, runtime))
        }),
        get: op({
          description: "One or more sessions by id or id prefix: full first/last prompt, every event of the transcript, child sessions.",
          input: s.object({
            ...scope,
            session: s.array(s.string(), { description: "Session id or id prefix from a list or search row." })
          }),
          annotations: { readOnly: true },
          run: async (input) => unwrap(await sessionsGet(input, runtime))
        })
      },
      transcript: {
        read: op({
          description: "A slice of one JSONL transcript: the newest (tail) or oldest (head) maxBytes, whole events only, with byte offsets. Pass path (from a row) to read only that file; session scans the selected sources first.",
          input: s.object({
            ...scope,
            path: s.optional(s.string({ description: "The row's path: reads only this file." })),
            session: s.optional(
              s.string({ description: "Session id or a unique id prefix (scans the selected sources to find it)." })
            ),
            from: s.optional(
              s.enum(["tail", "head"], { description: "tail (default): the newest events; head: the oldest." })
            ),
            maxBytes: s.optional(s.integer({ description: "Bytes to read (default 32768, at most 1048576)." }))
          }),
          annotations: { readOnly: true },
          run: async (input) => unwrap(await transcriptRead(input, runtime))
        })
      }
    }
  });
}
var surface = createSurface(defaultRuntime());

// packages/shared-skills/skills/coding-agent-sessions/scripts/sdk.ts
function connect(overrides = {}) {
  const runtime = { ...defaultRuntime(), ...overrides };
  const sessions = {
    list: (input = {}) => sessionsList(input, runtime),
    search: (input) => sessionsSearch(input, runtime),
    get: (input) => sessionsGet(input, runtime)
  };
  const transcript = { read: (input) => transcriptRead(input, runtime) };
  return {
    sources: { list: () => sourcesList() },
    sessions,
    transcript,
    /** A handle on one session id: `get()` for its details, `head()` / `tail()` for a slice of its transcript. */
    session: (id, scope2 = {}) => ({
      get: () => sessions.get({ ...scope2, session: [id] }),
      head: (maxBytes) => transcript.read({ ...scope2, session: id, from: "head", maxBytes }),
      tail: (maxBytes) => transcript.read({ ...scope2, session: id, from: "tail", maxBytes })
    })
  };
}

// packages/shared-skills/skills/coding-agent-sessions/scripts/cli.ts
var { main } = import.meta;
if (main !== false) process.exitCode = await runCli(surface, Bun.argv.slice(2), { cli: "coding-agent-sessions" });
export {
  connect
};
