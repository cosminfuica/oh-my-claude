#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/lsp-tools-mcp/src/cli.ts. Do not edit.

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
  spawn(argv2, { cwd, env, timeout, stdout, stderr: stderr2 }) {
    const pipe = (option) => option === "pipe" ? "pipe" : "ignore";
    const child = spawnChild(argv2[0], argv2.slice(1), {
      cwd,
      env,
      timeout,
      stdio: ["ignore", pipe(stdout), pipe(stderr2)]
    });
    return {
      stdout: child.stdout && Readable.toWeb(child.stdout),
      stderr: child.stderr && Readable.toWeb(child.stderr),
      get signalCode() {
        return child.signalCode;
      },
      exited: new Promise((resolve13, reject) => {
        child.once("error", reject);
        child.once("close", (code) => resolve13(code ?? 1));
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

// packages/lsp-tools-mcp/src/cli.ts
import { argv, stderr } from "node:process";

// packages/lsp-core/src/lsp/cleanup-errors.ts
function writeCleanupError(message) {
  process.stderr.write(`${message}
`);
}
function reportBestEffortCleanupError(operation, error, logger = writeCleanupError) {
  const message = error instanceof Error ? error.message : String(error);
  logger(`[lsp] ignored ${operation} failure during cleanup: ${message}`);
}

// packages/lsp-core/src/lsp/client-wrapper.ts
import { existsSync as existsSync12, realpathSync as realpathSync8, statSync as statSync5 } from "node:fs";
import { basename as basename3, dirname as dirname10, join as join8, resolve as resolve10 } from "node:path";

// packages/lsp-core/src/request-context.ts
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, realpathSync as realpathSync2, statSync as statSync2 } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter as delimiter2, dirname as dirname2, isAbsolute, join as join2, relative, resolve } from "node:path";
var LspRequestContextParseError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "LspRequestContextParseError";
  }
};
var LspRequestContextUnavailableError = class extends Error {
  constructor() {
    super(
      "LSP request context is required. Standalone MCP startup must install one with runWithRequestContext(createStandaloneMcpRequestContext())."
    );
    this.name = "LspRequestContextUnavailableError";
  }
};
var storage = new AsyncLocalStorage();
var CONTEXT_FIELDS = /* @__PURE__ */ new Set(["cwd", "projectConfigPaths", "userConfigPath", "installDecisionsPath", "capabilities"]);
var CAPABILITY_FIELDS = /* @__PURE__ */ new Set(["installDecisionTool"]);
function runWithRequestContext(context, fn) {
  return storage.run(context, fn);
}
function lspRequestContext() {
  const context = storage.getStore();
  if (!context) throw new LspRequestContextUnavailableError();
  return context;
}
function contextCwd() {
  return lspRequestContext().cwd;
}
function createStandaloneMcpRequestContext(input = {}) {
  const env = input.env ?? process.env;
  const cwd = canonicalCwd(input.cwd ?? env["LSP_TOOLS_MCP_CWD"] ?? process.cwd());
  const home = input.homeDir ?? homedir();
  const projectConfigPaths = translateProjectConfigEnv(env["LSP_TOOLS_MCP_PROJECT_CONFIG"], cwd);
  const userConfigPath = translateHomeConfigEnv(env["LSP_TOOLS_MCP_USER_CONFIG"], join2(env["CLAUDE_CONFIG_DIR"] ?? join2(home, ".claude"), "oh-my-claude"), "lsp-client.json");
  const installDecisionsPath = translateHomeConfigEnv(
    env["LSP_TOOLS_MCP_INSTALL_DECISIONS"],
    join2(env["CLAUDE_CONFIG_DIR"] ?? join2(home, ".claude"), "oh-my-claude"),
    "lsp-install-decisions.json"
  );
  return parseLspRequestContext({
    cwd,
    projectConfigPaths,
    userConfigPath,
    installDecisionsPath,
    capabilities: { installDecisionTool: false }
  });
}
function parseLspRequestContext(value) {
  if (!isRecord(value)) {
    throw new LspRequestContextParseError("invalid_context", "LSP request context must be an object.");
  }
  rejectUnknownFields(value, CONTEXT_FIELDS, "context");
  const cwd = stringField(value, "cwd");
  const projectConfigPaths = stringArrayField(value, "projectConfigPaths");
  const userConfigPath = stringField(value, "userConfigPath");
  const installDecisionsPath = stringField(value, "installDecisionsPath");
  const capabilities = capabilitiesField(value["capabilities"]);
  const canonical = canonicalCwd(cwd);
  for (const path of projectConfigPaths) {
    requireAbsolutePath(path, "projectConfigPaths");
    const projectPath = canonicalizeExistingOrNearestAncestor(path);
    if (!isPathInside(canonical, projectPath)) {
      throw new LspRequestContextParseError(
        "project_config_outside_cwd",
        `Project LSP config path must be inside cwd: ${path}`
      );
    }
  }
  requireAbsolutePath(userConfigPath, "userConfigPath");
  requireAbsolutePath(installDecisionsPath, "installDecisionsPath");
  return {
    cwd: canonical,
    projectConfigPaths: projectConfigPaths.map((path) => canonicalizeExistingOrNearestAncestor(path)),
    userConfigPath,
    installDecisionsPath,
    capabilities
  };
}
function translateProjectConfigEnv(value, cwd) {
  if (value === void 0 || value.length === 0) return [join2(cwd, ".oh-my-claude", "lsp-client.json")];
  return value.split(delimiter2).filter((entry) => entry.length > 0).map((entry) => isAbsolute(entry) ? entry : join2(cwd, entry));
}
function translateHomeConfigEnv(value, home, fallback) {
  if (value === void 0 || value.length === 0) return join2(home, fallback);
  return isAbsolute(value) ? value : join2(home, value);
}
function canonicalCwd(cwd) {
  const resolved = resolve(cwd);
  if (!existsSync(resolved) || !statSync2(resolved).isDirectory()) {
    throw new LspRequestContextParseError("invalid_cwd", `LSP request cwd must be an existing directory: ${cwd}`);
  }
  return realpathSync2(resolved);
}
function canonicalizeExistingOrNearestAncestor(path) {
  let current = resolve(path);
  const suffix = [];
  while (true) {
    try {
      const existing = realpathSync2(current);
      return suffix.length === 0 ? existing : join2(existing, ...suffix);
    } catch (error) {
      if (!isMissingPathError(error)) throw error;
      const parent = dirname2(current);
      if (parent === current) throw error;
      suffix.unshift(basename(current));
      current = parent;
    }
  }
}
function capabilitiesField(value) {
  if (!isRecord(value)) {
    throw new LspRequestContextParseError("invalid_capabilities", "LSP request capabilities must be an object.");
  }
  rejectUnknownFields(value, CAPABILITY_FIELDS, "capabilities");
  const installDecisionTool = value["installDecisionTool"];
  if (typeof installDecisionTool !== "boolean") {
    throw new LspRequestContextParseError(
      "invalid_install_decision_capability",
      "LSP request capabilities.installDecisionTool must be a boolean."
    );
  }
  return { installDecisionTool };
}
function stringField(value, field) {
  const fieldValue = value[field];
  if (typeof fieldValue !== "string" || fieldValue.length === 0) {
    throw new LspRequestContextParseError("invalid_field", `LSP request context.${field} must be a non-empty string.`);
  }
  return fieldValue;
}
function stringArrayField(value, field) {
  const fieldValue = value[field];
  if (!Array.isArray(fieldValue) || !fieldValue.every((item) => typeof item === "string" && item.length > 0)) {
    throw new LspRequestContextParseError(
      "invalid_field",
      `LSP request context.${field} must be a non-empty string array.`
    );
  }
  return fieldValue;
}
function requireAbsolutePath(path, field) {
  if (!isAbsolute(path)) {
    throw new LspRequestContextParseError("relative_path", `LSP request context.${field} must be absolute: ${path}`);
  }
}
function isPathInside(parent, child) {
  const childPath = resolve(child);
  const relativePath = relative(parent, childPath);
  return relativePath === "" || !relativePath.startsWith("..") && !isAbsolute(relativePath);
}
function isMissingPathError(error) {
  const code = errorCode(error);
  return code === "ENOENT" || code === "ENOTDIR";
}
function rejectUnknownFields(value, allowed, scope) {
  const unknown = Object.keys(value).filter((key) => !allowed.has(key));
  if (unknown.length > 0) {
    throw new LspRequestContextParseError("unknown_field", `Unknown LSP request ${scope} field: ${unknown.join(", ")}`);
  }
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function errorCode(error) {
  if (!error || typeof error !== "object" || !("code" in error)) return void 0;
  const code = Reflect.get(error, "code");
  return typeof code === "string" ? code : void 0;
}

// packages/lsp-core/src/lsp/effective-extension.ts
import { basename as basename2, extname as extname2 } from "node:path";
var BASENAME_EXTENSIONS = {
  Dockerfile: ".dockerfile",
  Containerfile: ".dockerfile"
};
function effectiveExtension(filePath) {
  return BASENAME_EXTENSIONS[basename2(filePath)] ?? extname2(filePath);
}

// packages/lsp-core/src/lsp/errors.ts
var LspConnectionClosedError = class extends Error {
  constructor(serverId, root, message) {
    super(message ?? `LSP connection closed for ${serverId} at ${root}`);
    this.serverId = serverId;
    this.root = root;
    this.name = "LspConnectionClosedError";
  }
};
var LspProcessExitedError = class extends Error {
  constructor(serverId, root, exitCode, stderrTail) {
    const stderrSuffix = stderrTail ? `
stderr tail: ${stderrTail}` : "";
    super(`LSP server ${serverId} at ${root} exited with code ${exitCode ?? "null"}${stderrSuffix}`);
    this.serverId = serverId;
    this.root = root;
    this.exitCode = exitCode;
    this.stderrTail = stderrTail;
    this.name = "LspProcessExitedError";
  }
};
var LspRequestTimeoutError = class extends Error {
  constructor(method, stderrTail) {
    const stderrSuffix = stderrTail ? `
recent stderr: ${stderrTail}` : "";
    super(`LSP request timeout (method: ${method})${stderrSuffix}`);
    this.method = method;
    this.stderrTail = stderrTail;
    this.name = "LspRequestTimeoutError";
  }
};
var LspInvalidPathError = class extends Error {
  constructor() {
    super(...arguments);
    this.name = "LspInvalidPathError";
  }
};
var LspServerLookupError = class extends Error {
  constructor(message, lookup) {
    super(message);
    this.lookup = lookup;
    this.name = "LspServerLookupError";
  }
};
var LspServerInitializingError = class extends Error {
  constructor(originalError) {
    super(`LSP server is still initializing. Please retry in a few seconds. Original error: ${originalError.message}`);
    this.originalError = originalError;
    this.name = "LspServerInitializingError";
  }
};
var LspProcessSpawnError = class extends Error {
  constructor() {
    super(...arguments);
    this.name = "LspProcessSpawnError";
  }
};
var LspClientRespawnBudgetExceededError = class extends Error {
  constructor(serverId, root, retryLimit) {
    super(
      `LSP server ${serverId} at ${root} failed to stay alive; respawn budget exhausted (${retryLimit} consecutive dead generations). Retrying after the cooldown may succeed.`
    );
    this.serverId = serverId;
    this.root = root;
    this.retryLimit = retryLimit;
    this.name = "LspClientRespawnBudgetExceededError";
  }
};
function isLspDeadConnectionError(err) {
  return err instanceof LspConnectionClosedError || err instanceof LspProcessExitedError;
}

// packages/lsp-core/src/lsp/client.ts
import { resolve as resolve7 } from "node:path";
import { pathToFileURL as pathToFileURL4 } from "node:url";

// packages/lsp-core/src/lsp/client-diagnostics.ts
import { resolve as resolve3 } from "node:path";

// packages/lsp-core/src/lsp/connection.ts
import { pathToFileURL as pathToFileURL2 } from "node:url";

// packages/lsp-core/src/lsp/server-requests.ts
import { pathToFileURL } from "node:url";
var CLIENT_SETTINGS = { json: { validate: { enable: true } } };
function workspaceFoldersFor(root) {
  return [{ uri: pathToFileURL(root).href, name: "workspace" }];
}
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function resolveConfigurationSection(settings, section) {
  if (typeof section !== "string" || section === "") return settings;
  let current = settings;
  for (const key of section.split(".")) {
    if (!isRecord2(current) || !Object.hasOwn(current, key)) return null;
    current = current[key];
  }
  return current ?? null;
}
function configurationItems(params) {
  return isRecord2(params) && Array.isArray(params["items"]) ? params["items"] : [];
}
function registerServerRequestHandlers(connection, root) {
  connection.onRequest(
    "workspace/configuration",
    (params) => configurationItems(params).map(
      (item) => resolveConfigurationSection(CLIENT_SETTINGS, isRecord2(item) ? item["section"] : void 0)
    )
  );
  connection.onRequest("workspace/workspaceFolders", () => workspaceFoldersFor(root));
  connection.onRequest("client/registerCapability", () => null);
  connection.onRequest("client/unregisterCapability", () => null);
  connection.onRequest("window/workDoneProgress/create", () => null);
  connection.onRequest("window/showMessageRequest", () => null);
}

// packages/lsp-core/src/lsp/timer-provider.ts
var realTimerProvider = {
  now: () => Date.now(),
  setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimeout: (handle) => clearTimeout(handle)
};
function repeatEvery(timers, intervalMs, tick) {
  let handle = null;
  const arm = () => {
    handle = timers.setTimeout(() => {
      tick();
      if (handle !== null) arm();
    }, intervalMs);
    if (typeof handle.unref === "function") handle.unref();
  };
  arm();
  return () => {
    if (handle !== null) timers.clearTimeout(handle);
    handle = null;
  };
}

// packages/lsp-core/src/lsp/constants.ts
var DEFAULT_MAX_DIAGNOSTICS = 200;
var DEFAULT_MAX_DIRECTORY_FILES = 50;
var REQUEST_TIMEOUT_MS = 15e3;
var INIT_TIMEOUT_MS = 6e4;
var IDLE_TIMEOUT_MS = 5 * 6e4;
var MAX_RESIDENT_CLIENTS = 6;
var REAPER_INTERVAL_MS = 6e4;
var STOP_HARD_KILL_TIMEOUT_MS = 5e3;
var STOP_SIGKILL_GRACE_MS = 1e3;
var CLIENT_RESPAWN_RETRY_LIMIT = 2;
var CLIENT_RESPAWN_COOLDOWN_MS = 6e4;

// packages/lsp-core/src/lsp/json-rpc-connection.ts
var HEADER_SEPARATOR = "\r\n\r\n";
var PARSE_ERROR = -32700;
var INVALID_REQUEST = -32600;
var METHOD_NOT_FOUND = -32601;
var INTERNAL_ERROR = -32603;
var JsonRpcConnection = class {
  constructor(reader, writer) {
    this.reader = reader;
    this.writer = writer;
    this.pendingRequests = /* @__PURE__ */ new Map();
    this.notificationHandlers = /* @__PURE__ */ new Map();
    this.requestHandlers = /* @__PURE__ */ new Map();
    this.closeHandlers = [];
    this.errorHandlers = [];
    this.inputBuffer = Buffer.alloc(0);
    this.nextRequestId = 1;
    this.listening = false;
    this.disposed = false;
    this.handleData = (chunk) => {
      const chunkBuffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
      this.inputBuffer = Buffer.concat([this.inputBuffer, chunkBuffer]);
      this.drainInputBuffer();
    };
    this.handleClose = () => {
      for (const handler of this.closeHandlers) {
        handler();
      }
    };
    this.handleStreamError = (error) => {
      this.emitError(error);
    };
  }
  listen() {
    if (this.listening) return;
    this.listening = true;
    this.reader.on("data", this.handleData);
    this.reader.on("close", this.handleClose);
    this.reader.on("end", this.handleClose);
    this.reader.on("error", this.handleStreamError);
    this.writer.on("error", this.handleStreamError);
  }
  onNotification(method, handler) {
    this.notificationHandlers.set(method, handler);
  }
  onRequest(method, handler) {
    this.requestHandlers.set(method, handler);
  }
  onClose(handler) {
    this.closeHandlers.push(handler);
  }
  onError(handler) {
    this.errorHandlers.push(handler);
  }
  async sendRequest(method, params, options = {}) {
    if (this.disposed) throw new Error("JSON-RPC connection is disposed");
    const id = this.nextRequestId;
    this.nextRequestId += 1;
    const key = String(id);
    const message = params === void 0 ? { jsonrpc: "2.0", id, method } : { jsonrpc: "2.0", id, method, params };
    let requestWritten = false;
    let cancelAfterWrite = false;
    let settled = false;
    const writeCancel = () => this.writeMessage({ jsonrpc: "2.0", method: "$/cancelRequest", params: { id } });
    let rejectAfterCancelWrite;
    const responsePromise = new Promise((resolve13, reject) => {
      const cleanup = () => {
        options.signal?.removeEventListener("abort", onAbort);
      };
      const settleCancel = () => {
        if (settled) return;
        settled = true;
        this.pendingRequests.delete(key);
        cleanup();
        const rejectCancelled = () => reject(abortError(options.signal));
        rejectAfterCancelWrite = async () => {
          try {
            await writeCancel();
          } catch (error) {
            this.emitError(toError(error));
          }
          rejectCancelled();
        };
        if (!requestWritten) {
          cancelAfterWrite = true;
          return;
        }
        void rejectAfterCancelWrite();
      };
      const onAbort = () => settleCancel();
      this.pendingRequests.set(key, {
        resolve(result) {
          settled = true;
          cleanup();
          resolve13(result);
        },
        reject(error) {
          settled = true;
          cleanup();
          reject(error);
        },
        cleanup
      });
      if (options.signal?.aborted) {
        settleCancel();
        return;
      }
      options.signal?.addEventListener("abort", onAbort, { once: true });
    });
    if (settled) return responsePromise;
    try {
      await this.writeMessage(message);
      requestWritten = true;
      if (cancelAfterWrite) await rejectAfterCancelWrite?.();
    } catch (error) {
      if (settled) return responsePromise;
      const pending = this.pendingRequests.get(key);
      if (pending) {
        pending.cleanup();
        this.pendingRequests.delete(key);
      }
      throw error;
    }
    return responsePromise;
  }
  pendingRequestCount() {
    return this.pendingRequests.size;
  }
  async sendNotification(method, params) {
    if (this.disposed) return;
    const message = params === void 0 ? { jsonrpc: "2.0", method } : { jsonrpc: "2.0", method, params };
    await this.writeMessage(message);
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.reader.off("data", this.handleData);
    this.reader.off("close", this.handleClose);
    this.reader.off("end", this.handleClose);
    this.reader.off("error", this.handleStreamError);
    this.writer.off("error", this.handleStreamError);
    for (const pending of this.pendingRequests.values()) {
      pending.cleanup();
      pending.reject(new Error("JSON-RPC connection disposed"));
    }
    this.pendingRequests.clear();
    this.notificationHandlers.clear();
    this.requestHandlers.clear();
  }
  drainInputBuffer() {
    while (true) {
      const headerEnd = this.inputBuffer.indexOf(HEADER_SEPARATOR);
      if (headerEnd === -1) return;
      const headers = this.inputBuffer.subarray(0, headerEnd).toString("ascii");
      const contentLength = parseContentLength(headers);
      if (contentLength === null) {
        this.inputBuffer = Buffer.alloc(0);
        this.emitError(new Error("JSON-RPC message is missing Content-Length header"));
        return;
      }
      const bodyStart = headerEnd + Buffer.byteLength(HEADER_SEPARATOR);
      const bodyEnd = bodyStart + contentLength;
      if (this.inputBuffer.length < bodyEnd) return;
      const body = this.inputBuffer.subarray(bodyStart, bodyEnd).toString("utf8");
      this.inputBuffer = this.inputBuffer.subarray(bodyEnd);
      this.dispatchBody(body);
    }
  }
  dispatchBody(body) {
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch (error) {
      void this.writeError(null, PARSE_ERROR, error instanceof Error ? error.message : "Parse error").catch(
        (writeError) => this.emitError(toError(writeError))
      );
      return;
    }
    if (!isJsonRpcObject(parsed)) {
      void this.writeError(null, INVALID_REQUEST, "Invalid JSON-RPC message").catch(
        (error) => this.emitError(toError(error))
      );
      return;
    }
    if ("id" in parsed && ("result" in parsed || "error" in parsed)) {
      this.handleResponse(parsed);
      return;
    }
    if (typeof parsed["method"] !== "string") {
      const id = getMessageId(parsed) ?? null;
      void this.writeError(id, INVALID_REQUEST, "Invalid JSON-RPC method").catch(
        (error) => this.emitError(toError(error))
      );
      return;
    }
    if ("id" in parsed) {
      this.handleRequest(parsed);
      return;
    }
    this.handleNotification(parsed["method"], parsed["params"]);
  }
  handleResponse(message) {
    const id = getMessageId(message);
    if (id === void 0) return;
    const pending = this.pendingRequests.get(String(id));
    if (!pending) return;
    this.pendingRequests.delete(String(id));
    pending.cleanup();
    if ("error" in message) {
      pending.reject(jsonRpcErrorToError(message["error"]));
      return;
    }
    pending.resolve(message["result"]);
  }
  handleNotification(method, params) {
    const handler = this.notificationHandlers.get(method);
    if (!handler) return;
    try {
      handler(params);
    } catch (error) {
      if (error instanceof Error) {
        this.emitError(error);
        return;
      }
      this.emitError(new Error(String(error)));
    }
  }
  handleRequest(message) {
    const id = getMessageId(message);
    if (id === void 0) {
      void this.writeError(null, INVALID_REQUEST, "Invalid JSON-RPC id").catch(
        (error) => this.emitError(toError(error))
      );
      return;
    }
    const method = typeof message["method"] === "string" ? message["method"] : "";
    const handler = this.requestHandlers.get(method);
    if (!handler) {
      void this.writeError(id, METHOD_NOT_FOUND, `Method not found: ${method}`).catch(
        (error) => this.emitError(toError(error))
      );
      return;
    }
    Promise.resolve().then(() => handler(message["params"])).then(
      (result) => this.writeMessage({ jsonrpc: "2.0", id, result }),
      (error) => this.writeError(id, INTERNAL_ERROR, toError(error).message)
    ).catch((error) => this.emitError(toError(error)));
  }
  async writeError(id, code, message) {
    await this.writeMessage({ jsonrpc: "2.0", id, error: { code, message } });
  }
  writeMessage(message) {
    const body = JSON.stringify(message);
    const payload = `Content-Length: ${Buffer.byteLength(body, "utf8")}\r
\r
${body}`;
    return new Promise((resolve13, reject) => {
      this.writer.write(payload, (error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve13();
      });
    });
  }
  emitError(error) {
    for (const handler of this.errorHandlers) {
      handler(error);
    }
  }
};
function abortError(signal) {
  const reason = signal?.reason;
  if (reason instanceof Error) return reason;
  const error = new Error(typeof reason === "string" ? reason : "LSP request cancelled");
  error.name = "AbortError";
  return error;
}
function parseContentLength(headers) {
  for (const line of headers.split("\r\n")) {
    const separatorIndex = line.indexOf(":");
    if (separatorIndex === -1) continue;
    const name = line.slice(0, separatorIndex).trim().toLowerCase();
    if (name !== "content-length") continue;
    const value = Number.parseInt(line.slice(separatorIndex + 1).trim(), 10);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  return null;
}
function isJsonRpcObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function getMessageId(message) {
  const id = message["id"];
  if (typeof id === "number" || typeof id === "string" || id === null) return id;
  return void 0;
}
function jsonRpcErrorToError(value) {
  if (!isJsonRpcObject(value)) return new Error("JSON-RPC request failed");
  const message = typeof value["message"] === "string" ? value["message"] : "JSON-RPC request failed";
  const error = new Error(message);
  if (typeof value["code"] === "number") {
    error.name = `JsonRpcError(${value["code"]})`;
  }
  return error;
}
function toError(error) {
  return error instanceof Error ? error : new Error(String(error));
}

// packages/lsp-core/src/lsp/process.ts
import { spawn, spawnSync } from "node:child_process";
import { existsSync as existsSync2, statSync as statSync3 } from "node:fs";
import { delimiter as delimiter3, join as join3 } from "node:path";
function isMissingProcessError(error) {
  if (!(error instanceof Error) || !("code" in error)) return false;
  return error.code === "ESRCH";
}
function reportKillError(context, error) {
  if (!isMissingProcessError(error)) {
    reportBestEffortCleanupError(context, error);
  }
}
function validateCwd(cwd) {
  try {
    if (!existsSync2(cwd)) {
      return { valid: false, error: `Working directory does not exist: ${cwd}` };
    }
    const stats = statSync3(cwd);
    if (!stats.isDirectory()) {
      return { valid: false, error: `Path is not a directory: ${cwd}` };
    }
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: `Cannot access working directory: ${cwd} (${err instanceof Error ? err.message : String(err)})`
    };
  }
}
function guardPipeErrors(stream, pipe) {
  stream.on("error", (error) => {
    if (stream.listenerCount("error") > 1) return;
    reportBestEffortCleanupError(`server ${pipe}`, error);
  });
}
function wrap(proc) {
  const exitedPromise = new Promise((resolve13) => {
    proc.once("close", (code) => resolve13(code ?? 0));
    proc.once("error", () => resolve13(1));
  });
  if (!proc.stdin || !proc.stdout || !proc.stderr) {
    throw new LspProcessSpawnError("Spawned process is missing one of stdin/stdout/stderr pipes");
  }
  guardPipeErrors(proc.stdin, "stdin");
  guardPipeErrors(proc.stdout, "stdout");
  guardPipeErrors(proc.stderr, "stderr");
  return {
    stdin: proc.stdin,
    stdout: proc.stdout,
    stderr: proc.stderr,
    get pid() {
      return proc.pid ?? void 0;
    },
    get exitCode() {
      return proc.exitCode;
    },
    get killed() {
      return proc.killed;
    },
    exited: exitedPromise,
    kill(signal) {
      killProcessTree(proc, signal ?? "SIGTERM");
    }
  };
}
function killProcessTree(proc, signal) {
  if (process.platform === "win32" && proc.pid) {
    const result = spawnSync("taskkill", ["/pid", String(proc.pid), "/f", "/t"], {
      stdio: "ignore",
      windowsHide: true
    });
    if (!result.error && result.status === 0) return;
    if (result.error) reportKillError("windows process tree kill", result.error);
  }
  if (process.platform !== "win32" && proc.pid) {
    try {
      process.kill(-proc.pid, signal);
      return;
    } catch (error) {
      reportKillError("process group kill", error);
    }
  }
  try {
    proc.kill(signal);
  } catch (error) {
    reportKillError("process kill", error);
  }
}
function isWindowsShellShim(command) {
  const lowerCommand = command.toLowerCase();
  return lowerCommand.endsWith(".cmd") || lowerCommand.endsWith(".bat");
}
function splitPath(pathValue, platform) {
  const separator = platform === "win32" ? ";" : delimiter3;
  return pathValue.split(separator).filter(Boolean);
}
function getWindowsPathExtensions(env) {
  const rawExtensions = env["PATHEXT"] ?? ".COM;.EXE;.BAT;.CMD";
  const extensions = rawExtensions.split(";").map((extension) => extension.trim()).filter(Boolean).map((extension) => extension.startsWith(".") ? extension : `.${extension}`);
  return [.../* @__PURE__ */ new Set([...extensions, ".exe", ".cmd", ".bat", ""])];
}
function resolveWindowsCommand(command, env) {
  const hasPathSeparator = command.includes("/") || command.includes("\\");
  const pathValue = env["PATH"] ?? env["Path"] ?? "";
  const baseDirectories = hasPathSeparator ? [""] : splitPath(pathValue, "win32");
  const extensions = getWindowsPathExtensions(env);
  for (const baseDirectory of baseDirectories) {
    for (const extension of extensions) {
      const candidate = baseDirectory ? join3(baseDirectory, `${command}${extension}`) : `${command}${extension}`;
      if (existsSync2(candidate)) return candidate;
    }
  }
  return command;
}
function createSpawnCommand(command, platform = process.platform, commandProcessor = process.env["ComSpec"] ?? "cmd.exe", env = process.env) {
  const [cmd, ...args] = command;
  if (!cmd) {
    throw new LspProcessSpawnError("[lsp] empty command");
  }
  if (platform !== "win32") {
    return { command: cmd, args, shell: false };
  }
  const resolvedCommand = resolveWindowsCommand(cmd, env);
  if (!isWindowsShellShim(resolvedCommand)) {
    return { command: resolvedCommand, args, shell: false };
  }
  return {
    command: commandProcessor,
    args: ["/d", "/s", "/c", resolvedCommand, ...args],
    shell: false
  };
}
function spawnProcess(command, options) {
  const cwdValidation = validateCwd(options.cwd);
  if (!cwdValidation.valid) {
    throw new LspInvalidPathError(`[lsp] ${cwdValidation.error}`);
  }
  const [cmd] = command;
  if (!cmd) {
    throw new LspProcessSpawnError("[lsp] empty command");
  }
  const preparedCommand = createSpawnCommand(
    command,
    process.platform,
    process.env["ComSpec"] ?? "cmd.exe",
    options.env
  );
  const proc = spawn(preparedCommand.command, preparedCommand.args, {
    cwd: options.cwd,
    env: options.env,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
    shell: preparedCommand.shell,
    detached: process.platform !== "win32"
  });
  return wrap(proc);
}

// packages/lsp-core/src/lsp/transport-protocol.ts
function isRecord3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseDiagnosticsParams(params) {
  if (!isRecord3(params) || typeof params["uri"] !== "string") return null;
  const diagnostics = Array.isArray(params["diagnostics"]) ? params["diagnostics"].filter(isDiagnostic) : [];
  const version = typeof params["version"] === "number" ? params["version"] : void 0;
  return { uri: params["uri"], diagnostics, ...version === void 0 ? {} : { version } };
}
function createLspSpawnEnv(_root, input) {
  return { ...input };
}
function isDiagnostic(value) {
  return isRecord3(value) && isRange(value["range"]) && typeof value["message"] === "string";
}
function isRange(value) {
  return isRecord3(value) && isPosition(value["start"]) && isPosition(value["end"]);
}
function isPosition(value) {
  return isRecord3(value) && typeof value["line"] === "number" && typeof value["character"] === "number";
}

// packages/lsp-core/src/lsp/transport.ts
var LspClientNotStartedError = class extends Error {
  constructor(serverId, root) {
    super("LSP client not started");
    this.serverId = serverId;
    this.root = root;
    this.name = "LspClientNotStartedError";
  }
};
var LspClientTransport = class {
  constructor(root, server, timeouts = {}) {
    this.root = root;
    this.server = server;
    this.proc = null;
    this.connection = null;
    this.stderrBuffer = [];
    this.processExited = false;
    this.diagnosticsStore = /* @__PURE__ */ new Map();
    this.workspaceApplyEditHandler = null;
    this.diagnosticPullSupported = false;
    this.documentFormattingSupported = false;
    this.requestTimeoutMs = timeouts.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
    this.initializeTimeoutMs = timeouts.initializeTimeoutMs ?? INIT_TIMEOUT_MS;
    this.timerProvider = timeouts.timerProvider ?? realTimerProvider;
  }
  pid() {
    return this.proc?.pid;
  }
  command() {
    return [...this.server.command];
  }
  setWorkspaceApplyEditHandler(handler) {
    this.workspaceApplyEditHandler = handler;
  }
  hasWorkspaceApplyEditHandler() {
    return this.workspaceApplyEditHandler !== null;
  }
  setDiagnosticPullSupported(supported) {
    this.diagnosticPullSupported = supported;
  }
  isDiagnosticPullSupported() {
    return this.diagnosticPullSupported;
  }
  setDocumentFormattingSupported(supported) {
    this.documentFormattingSupported = supported;
  }
  isDocumentFormattingSupported() {
    return this.documentFormattingSupported;
  }
  handlePublishDiagnostics(params) {
    this.diagnosticsStore.set(params.uri, [...params.diagnostics]);
  }
  async start() {
    const env = createLspSpawnEnv(this.root, {
      ...process.env,
      ...this.server.env
    });
    this.proc = spawnProcess(this.server.command, {
      cwd: this.root,
      env
    });
    this.startStderrReading();
    if (this.proc.exitCode !== null) {
      const stderr2 = this.stderrBuffer.join("\n");
      throw new LspProcessExitedError(this.server.id, this.root, this.proc.exitCode, stderr2.slice(-2e3));
    }
    this.connection = new JsonRpcConnection(this.proc.stdout, this.proc.stdin);
    this.connection.onNotification("textDocument/publishDiagnostics", (params) => {
      const diagnosticsParams = parseDiagnosticsParams(params);
      if (diagnosticsParams?.uri) {
        this.handlePublishDiagnostics(diagnosticsParams);
      }
    });
    registerServerRequestHandlers(this.connection, this.root);
    if (this.workspaceApplyEditHandler) {
      this.connection.onRequest("workspace/applyEdit", this.workspaceApplyEditHandler);
    }
    this.connection.onClose(() => {
      this.processExited = true;
    });
    this.connection.onError((error) => {
      reportBestEffortCleanupError("connection error notification", error);
    });
    this.connection.listen();
  }
  startStderrReading() {
    if (!this.proc) return;
    this.proc.stderr.setEncoding("utf-8");
    this.proc.stderr.on("data", (chunk) => {
      this.stderrBuffer.push(chunk);
      if (this.stderrBuffer.length > 100) {
        this.stderrBuffer.shift();
      }
    });
  }
  isConnectionClosedError(error) {
    if (!(error instanceof Error)) {
      return false;
    }
    const code = "code" in error && typeof error.code === "string" ? error.code : void 0;
    return code === "ERR_STREAM_DESTROYED" || /connection closed|connection is disposed|stream was destroyed/i.test(error.message);
  }
  async sendRequest(method, ...args) {
    if (!this.connection) throw new LspClientNotStartedError(this.server.id, this.root);
    if (this.processExited || this.proc && this.proc.exitCode !== null) {
      const stderrTail = this.stderrBuffer.slice(-10).join("\n");
      throw new LspProcessExitedError(this.server.id, this.root, this.proc?.exitCode ?? null, stderrTail || void 0);
    }
    const options = args[1];
    const timeoutMs = options?.timeoutMs ?? this.requestTimeoutMs;
    const timeoutController = new AbortController();
    const timeoutHandle = this.timerProvider.setTimeout(() => {
      const stderrTail = this.stderrBuffer.slice(-5).join("\n");
      timeoutController.abort(new LspRequestTimeoutError(method, stderrTail || void 0));
    }, timeoutMs);
    const combinedSignal = combineAbortSignals(options?.signal, timeoutController.signal);
    try {
      const result = args.length === 0 ? await this.connection.sendRequest(method, void 0, { signal: combinedSignal.signal }) : await this.connection.sendRequest(method, args[0], { signal: combinedSignal.signal });
      return result;
    } catch (error) {
      if (this.processExited || this.proc && this.proc.exitCode !== null) {
        throw new LspProcessExitedError(
          this.server.id,
          this.root,
          this.proc?.exitCode ?? null,
          this.stderrBuffer.slice(-10).join("\n") || void 0
        );
      }
      if (this.isConnectionClosedError(error)) {
        throw new LspConnectionClosedError(this.server.id, this.root, error.message);
      }
      throw error;
    } finally {
      this.timerProvider.clearTimeout(timeoutHandle);
      combinedSignal.dispose();
    }
  }
  async sendNotification(method, ...args) {
    if (!this.connection) return;
    if (this.processExited || this.proc && this.proc.exitCode !== null) return;
    try {
      if (args.length === 0) {
        await this.connection.sendNotification(method);
      } else {
        await this.connection.sendNotification(method, args[0]);
      }
    } catch (error) {
      if (this.isConnectionClosedError(error)) {
        throw new LspConnectionClosedError(this.server.id, this.root, error.message);
      }
      throw error;
    }
  }
  isAlive() {
    return this.proc !== null && !this.processExited && this.proc.exitCode === null;
  }
  async stop() {
    if (this.connection) {
      try {
        await this.sendRequest("shutdown");
      } catch (error) {
        reportBestEffortCleanupError("shutdown request", error instanceof Error ? error : String(error));
      }
      try {
        await this.sendNotification("exit");
      } catch (error) {
        reportBestEffortCleanupError("exit notification", error instanceof Error ? error : String(error));
      }
      try {
        this.connection.dispose();
      } catch (error) {
        reportBestEffortCleanupError("connection dispose", error instanceof Error ? error : String(error));
      }
      this.connection = null;
    }
    const proc = this.proc;
    if (proc) {
      this.proc = null;
      let exitedBeforeTimeout = false;
      try {
        proc.kill();
        let timeoutId;
        const timeoutPromise = new Promise((resolve13) => {
          timeoutId = setTimeout(resolve13, STOP_HARD_KILL_TIMEOUT_MS);
        });
        await Promise.race([
          proc.exited.then(() => {
            exitedBeforeTimeout = true;
          }).finally(() => {
            if (timeoutId) clearTimeout(timeoutId);
          }),
          timeoutPromise
        ]);
        if (!exitedBeforeTimeout) {
          try {
            proc.kill("SIGKILL");
            await Promise.race([
              proc.exited,
              new Promise((resolve13) => setTimeout(resolve13, STOP_SIGKILL_GRACE_MS))
            ]);
          } catch (error) {
            reportBestEffortCleanupError("hard process kill", error instanceof Error ? error : String(error));
          }
        }
      } catch (error) {
        reportBestEffortCleanupError("process stop", error instanceof Error ? error : String(error));
      }
    }
    this.processExited = true;
    this.diagnosticsStore.clear();
  }
  getStoredDiagnostics(uri) {
    return this.diagnosticsStore.get(uri) ?? [];
  }
};
function combineAbortSignals(primary, secondary) {
  const controller = new AbortController();
  const abortFrom = (signal) => {
    if (!controller.signal.aborted) controller.abort(signal.reason);
  };
  const onPrimaryAbort = () => {
    if (primary) abortFrom(primary);
  };
  const onSecondaryAbort = () => abortFrom(secondary);
  if (primary?.aborted) abortFrom(primary);
  else primary?.addEventListener("abort", onPrimaryAbort, { once: true });
  if (secondary.aborted) abortFrom(secondary);
  else secondary.addEventListener("abort", onSecondaryAbort, { once: true });
  return {
    signal: controller.signal,
    dispose: () => {
      primary?.removeEventListener("abort", onPrimaryAbort);
      secondary.removeEventListener("abort", onSecondaryAbort);
    }
  };
}

// packages/lsp-core/src/lsp/connection.ts
var TYPESCRIPT_TSSERVER_REQUEST = "typescript.tsserverRequest";
function supportsDiagnosticPull(capabilities) {
  if (capabilities === void 0) return false;
  return Object.hasOwn(capabilities, "diagnosticProvider");
}
function supportsDocumentFormatting(capabilities) {
  if (capabilities === void 0) return false;
  const provider = capabilities.documentFormattingProvider;
  if (provider === void 0 || provider === null || provider === false) return false;
  return provider === true || typeof provider === "object";
}
var LspClientConnection = class extends LspClientTransport {
  constructor() {
    super(...arguments);
    this.supportsTypeScriptServerRequests = false;
  }
  async initialize() {
    const rootUri = pathToFileURL2(this.root).href;
    const result = await this.sendRequest(
      "initialize",
      {
        processId: process.pid,
        rootUri,
        rootPath: this.root,
        workspaceFolders: workspaceFoldersFor(this.root),
        capabilities: {
          textDocument: {
            hover: { contentFormat: ["markdown", "plaintext"] },
            definition: { linkSupport: true },
            references: {},
            documentSymbol: { hierarchicalDocumentSymbolSupport: true },
            publishDiagnostics: {},
            formatting: { dynamicRegistration: false },
            rename: {
              prepareSupport: true,
              prepareSupportDefaultBehavior: 1
            },
            codeAction: {
              codeActionLiteralSupport: {
                codeActionKind: {
                  valueSet: [
                    "quickfix",
                    "refactor",
                    "refactor.extract",
                    "refactor.inline",
                    "refactor.rewrite",
                    "source",
                    "source.organizeImports",
                    "source.fixAll"
                  ]
                }
              },
              isPreferredSupport: true,
              disabledSupport: true,
              dataSupport: true,
              resolveSupport: {
                properties: ["edit", "command"]
              }
            }
          },
          workspace: {
            symbol: {},
            workspaceFolders: true,
            configuration: true,
            ...this.hasWorkspaceApplyEditHandler() ? { applyEdit: true } : {},
            workspaceEdit: {
              documentChanges: true,
              resourceOperations: ["create", "rename", "delete"]
            }
          }
        },
        initializationOptions: this.server.initialization
      },
      { timeoutMs: this.initializeTimeoutMs }
    );
    this.setDiagnosticPullSupported(supportsDiagnosticPull(result?.capabilities));
    this.setDocumentFormattingSupported(supportsDocumentFormatting(result?.capabilities));
    const commands2 = result?.capabilities?.executeCommandProvider?.commands;
    this.supportsTypeScriptServerRequests = Array.isArray(commands2) && commands2.includes(TYPESCRIPT_TSSERVER_REQUEST);
    await this.sendNotification("initialized", {});
    await this.sendNotification("workspace/didChangeConfiguration", {
      settings: CLIENT_SETTINGS
    });
  }
};

// packages/lsp-core/src/lsp/workspace-document-state.ts
import { readFileSync, realpathSync as realpathSync3 } from "node:fs";
import { relative as relative2, resolve as resolve2 } from "node:path";
import { pathToFileURL as pathToFileURL3 } from "node:url";

// packages/lsp-core/src/lsp/language-mappings.ts
var SEVERITY_MAP = {
  1: "error",
  2: "warning",
  3: "information",
  4: "hint"
};
var EXT_TO_LANG = {
  ".abap": "abap",
  ".bat": "bat",
  ".bib": "bibtex",
  ".bibtex": "bibtex",
  ".clj": "clojure",
  ".cljs": "clojure",
  ".cljc": "clojure",
  ".edn": "clojure",
  ".coffee": "coffeescript",
  ".c": "c",
  ".cpp": "cpp",
  ".cxx": "cpp",
  ".cc": "cpp",
  ".c++": "cpp",
  ".cs": "csharp",
  ".css": "css",
  ".d": "d",
  ".pas": "pascal",
  ".pascal": "pascal",
  ".diff": "diff",
  ".patch": "diff",
  ".dart": "dart",
  ".dockerfile": "dockerfile",
  ".ex": "elixir",
  ".exs": "elixir",
  ".erl": "erlang",
  ".hrl": "erlang",
  ".fs": "fsharp",
  ".fsi": "fsharp",
  ".fsx": "fsharp",
  ".fsscript": "fsharp",
  ".gitcommit": "git-commit",
  ".gitrebase": "git-rebase",
  ".go": "go",
  ".groovy": "groovy",
  ".gleam": "gleam",
  ".hbs": "handlebars",
  ".handlebars": "handlebars",
  ".hs": "haskell",
  ".html": "html",
  ".htm": "html",
  ".ini": "ini",
  ".java": "java",
  ".jl": "julia",
  ".js": "javascript",
  ".jsx": "javascriptreact",
  ".json": "json",
  ".jsonc": "jsonc",
  ".tex": "latex",
  ".latex": "latex",
  ".less": "less",
  ".lua": "lua",
  ".makefile": "makefile",
  makefile: "makefile",
  ".md": "markdown",
  ".markdown": "markdown",
  ".m": "objective-c",
  ".mm": "objective-cpp",
  ".pl": "perl",
  ".pm": "perl",
  ".pm6": "perl6",
  ".php": "php",
  ".ps1": "powershell",
  ".psm1": "powershell",
  ".pug": "jade",
  ".jade": "jade",
  ".py": "python",
  ".pyi": "python",
  ".r": "r",
  ".cshtml": "razor",
  ".razor": "razor",
  ".rb": "ruby",
  ".rake": "ruby",
  ".gemspec": "ruby",
  ".ru": "ruby",
  ".erb": "erb",
  ".html.erb": "erb",
  ".js.erb": "erb",
  ".css.erb": "erb",
  ".json.erb": "erb",
  ".rs": "rust",
  ".scss": "scss",
  ".sass": "sass",
  ".scala": "scala",
  ".shader": "shaderlab",
  ".sh": "shellscript",
  ".bash": "shellscript",
  ".zsh": "shellscript",
  ".ksh": "shellscript",
  ".sql": "sql",
  ".svelte": "svelte",
  ".swift": "swift",
  ".ts": "typescript",
  ".tsx": "typescriptreact",
  ".mts": "typescript",
  ".cts": "typescript",
  ".mtsx": "typescriptreact",
  ".ctsx": "typescriptreact",
  ".xml": "xml",
  ".xsl": "xsl",
  ".yaml": "yaml",
  ".yml": "yaml",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".vue": "vue",
  ".zig": "zig",
  ".zon": "zig",
  ".astro": "astro",
  ".ml": "ocaml",
  ".mli": "ocaml",
  ".tf": "terraform",
  ".tfvars": "terraform-vars",
  ".hcl": "hcl",
  ".nix": "nix",
  ".typ": "typst",
  ".typc": "typst",
  ".ets": "typescript",
  ".lhs": "haskell",
  ".kt": "kotlin",
  ".kts": "kotlin",
  ".prisma": "prisma",
  ".h": "c",
  ".hpp": "cpp",
  ".hh": "cpp",
  ".hxx": "cpp",
  ".h++": "cpp",
  ".objc": "objective-c",
  ".objcpp": "objective-cpp",
  ".fish": "fish",
  ".graphql": "graphql",
  ".gql": "graphql"
};
function getLanguageId(ext) {
  return EXT_TO_LANG[ext] ?? "plaintext";
}

// packages/lsp-core/src/lsp/workspace-diagnostics-state.ts
var WorkspaceDiagnosticsState = class {
  constructor(findDocument, findByUri, options) {
    this.findDocument = findDocument;
    this.findByUri = findByUri;
    this.options = options;
  }
  getStoredDiagnostics(uri) {
    const state = this.findByUri(uri);
    return state?.lastPublish?.diagnostics ?? state?.pullCache?.diagnostics ?? [];
  }
  captureDiagnosticSnapshot(filePath) {
    const document = this.findDocument(filePath);
    if (!document) return null;
    return {
      document,
      uri: document.uri,
      version: document.version,
      documentGeneration: document.generation,
      publishGeneration: document.publishGeneration
    };
  }
  isCurrentSnapshot(snapshot) {
    const document = snapshot.document;
    return this.findByUri(snapshot.uri) === document && document.version === snapshot.version && document.generation === snapshot.documentGeneration;
  }
  getPullCache(snapshot) {
    const cache = snapshot.document.pullCache;
    return cache?.documentVersion === snapshot.version ? cache : null;
  }
  recordPullDiagnostics(snapshot, report) {
    snapshot.document.pullCache = {
      documentVersion: snapshot.version,
      diagnostics: [...report.diagnostics],
      ...report.resultId === void 0 ? {} : { resultId: report.resultId }
    };
  }
  recordPublishedDiagnostics(params) {
    const document = this.findByUri(params.uri);
    if (!document) return;
    document.publishGeneration += 1;
    document.lastPublish = {
      diagnostics: [...params.diagnostics],
      documentGenerationAtArrival: document.generation,
      arrivedAt: this.options.timer.now(),
      ...params.version === void 0 ? {} : { version: params.version }
    };
    this.notifyWaiters(document);
  }
  resolvePushDiagnostics(snapshot) {
    const publish = snapshot.document.lastPublish;
    if (!publish) return { status: "missing" };
    if (publish.version !== void 0) {
      return publish.version === snapshot.version ? { status: "ready", diagnostics: publish.diagnostics } : { status: "missing" };
    }
    if (publish.documentGenerationAtArrival < snapshot.documentGeneration) return { status: "missing" };
    const readyAt = publish.arrivedAt + this.options.versionlessPublishQuiescenceMs;
    const waitMs = Math.max(0, readyAt - this.options.timer.now());
    return waitMs === 0 ? { status: "ready", diagnostics: publish.diagnostics } : { status: "wait", waitMs };
  }
  previousPublish(snapshot) {
    const publish = snapshot.document.lastPublish;
    if (!publish) return void 0;
    const earlier = publish.version === void 0 ? publish.documentGenerationAtArrival < snapshot.documentGeneration : publish.version < snapshot.version;
    return earlier ? publish : void 0;
  }
  hasEarlierVersionlessCleanPublish(snapshot) {
    const publish = snapshot.document.lastPublish;
    return publish !== void 0 && publish.version === void 0 && publish.documentGenerationAtArrival < snapshot.documentGeneration && publish.diagnostics.length === 0;
  }
  waitForDiagnosticsActivity(snapshot, timeoutMs, signal) {
    if (signal?.aborted) return Promise.reject(diagnosticsAbortError(signal.reason));
    const document = snapshot.document;
    if (timeoutMs <= 0 || !this.isCurrentSnapshot(snapshot)) return Promise.resolve();
    if (document.publishGeneration !== snapshot.publishGeneration) return Promise.resolve();
    const timers = this.options.timer;
    return new Promise((resolve13, reject) => {
      const dispose = () => {
        timers.clearTimeout(timer);
        document.waiters.delete(finish);
        signal?.removeEventListener("abort", abort);
      };
      const finish = () => {
        dispose();
        resolve13();
      };
      const abort = () => {
        dispose();
        reject(diagnosticsAbortError(signal?.reason));
      };
      const timer = timers.setTimeout(finish, timeoutMs);
      if (typeof timer.unref === "function") timer.unref();
      document.waiters.add(finish);
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
  notifyWaiters(document) {
    for (const waiter of [...document.waiters]) waiter();
  }
};
function diagnosticsAbortError(reason) {
  if (reason instanceof Error) return reason;
  const error = new Error(typeof reason === "string" ? reason : "operation cancelled");
  error.name = "AbortError";
  return error;
}

// packages/lsp-core/src/lsp/workspace-document-state.ts
var WATCHED_FILE_BATCH_SIZE = 128;
var DEFAULT_VERSIONLESS_PUBLISH_QUIESCENCE_MS = 250;
function canonicalPath(filePath) {
  const absolute = resolve2(filePath);
  try {
    return realpathSync3(absolute);
  } catch {
    return absolute;
  }
}
function normalizeDocumentUri(uri) {
  let decoded = uri;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    decoded = uri;
  }
  if (process.platform !== "win32") return decoded;
  return decoded.replace(
    /^(file:\/\/\/)([a-z]):/,
    (_match, prefix, drive) => `${prefix}${drive.toUpperCase()}:`
  );
}
function isSameOrDescendant(candidate, parent) {
  const suffix = relative2(parent, candidate);
  return suffix === "" || !suffix.startsWith("..") && suffix !== "..";
}
function movedPath(candidate, oldPath, newPath) {
  const suffix = relative2(oldPath, candidate);
  return suffix === "" ? newPath : resolve2(newPath, suffix);
}
var WorkspaceDocumentState = class {
  constructor(sendNotification, clearDiagnostics, options = {}) {
    this.sendNotification = sendNotification;
    this.clearDiagnostics = clearDiagnostics;
    this.openDocuments = /* @__PURE__ */ new Map();
    this.openByUri = /* @__PURE__ */ new Map();
    this.openPromises = /* @__PURE__ */ new Map();
    const timer = options.timerProvider ?? {
      now: options.now ?? (() => Date.now()),
      setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
      clearTimeout: (handle) => clearTimeout(handle)
    };
    this.diagnostics = new WorkspaceDiagnosticsState(
      (path) => this.openDocuments.get(canonicalPath(path)),
      (uri) => this.openByUri.get(normalizeDocumentUri(uri)),
      {
        timer,
        versionlessPublishQuiescenceMs: options.versionlessPublishQuiescenceMs ?? DEFAULT_VERSIONLESS_PUBLISH_QUIESCENCE_MS
      }
    );
  }
  async openFile(filePath) {
    const path = canonicalPath(filePath);
    const existingOpen = this.openPromises.get(path);
    if (existingOpen) {
      await existingOpen;
      return this.openFile(path);
    }
    const text2 = readFileSync(path, "utf-8");
    const existing = this.openDocuments.get(path);
    if (!existing) return this.openDocumentSingleFlight(path, text2);
    if (existing.text === text2) return;
    await this.changeDocument(existing, text2);
  }
  getVersion(filePath) {
    return this.openDocuments.get(canonicalPath(filePath))?.version;
  }
  validateVersions(operations) {
    const versions = new Map([...this.openDocuments].map(([path, state]) => [path, state.version]));
    for (const operation of operations) {
      if (operation.kind === "text") {
        const current = versions.get(operation.path);
        if (operation.documentVersion !== null && current !== operation.documentVersion) {
          const observed = current === void 0 ? "closed document" : `open document version ${current}`;
          return {
            changeIndex: operation.changeIndex,
            message: `document version ${operation.documentVersion} does not match ${observed} for ${operation.path}`
          };
        }
        if (current !== void 0) versions.set(operation.path, current + 1);
        continue;
      }
      if (operation.kind === "rename") {
        const moved = [...versions].filter(([path]) => isSameOrDescendant(path, operation.oldPath));
        for (const [path] of moved) versions.delete(path);
        for (const [path] of moved) versions.set(movedPath(path, operation.oldPath, operation.newPath), 1);
        continue;
      }
      if (operation.kind === "delete") {
        for (const path of [...versions.keys()]) {
          if (isSameOrDescendant(path, operation.path)) versions.delete(path);
        }
        continue;
      }
      if (operation.kind === "create" && operation.replaced && versions.has(operation.path)) {
        versions.set(operation.path, 1);
      }
    }
    return null;
  }
  async synchronize(delta) {
    const watched = [];
    for (const mutation of delta.operations) await this.synchronizeMutation(mutation, watched);
    for (let index = 0; index < watched.length; index += WATCHED_FILE_BATCH_SIZE) {
      await this.sendNotification("workspace/didChangeWatchedFiles", {
        changes: watched.slice(index, index + WATCHED_FILE_BATCH_SIZE)
      });
    }
  }
  async synchronizeMutation(mutation, watched) {
    if (mutation.kind === "text") {
      const state = this.openDocuments.get(mutation.path);
      if (state) await this.changeDocument(state, mutation.afterText);
      else watched.push({ uri: pathToFileURL3(mutation.path).href, type: 2 });
      return;
    }
    if (mutation.kind === "create") {
      const state = this.openDocuments.get(mutation.path);
      if (state) {
        await this.closeDocument(state);
        await this.openDocumentSingleFlight(mutation.path, readFileSync(mutation.path, "utf-8"));
      } else {
        watched.push({ uri: pathToFileURL3(mutation.path).href, type: mutation.replaced ? 2 : 1 });
      }
      return;
    }
    if (mutation.kind === "rename") {
      const moved = [...this.openDocuments.values()].filter((state) => isSameOrDescendant(state.path, mutation.oldPath));
      for (const state of moved) await this.closeDocument(state);
      for (const state of moved) {
        const path = movedPath(state.path, mutation.oldPath, mutation.newPath);
        await this.openDocumentSingleFlight(path, readFileSync(path, "utf-8"));
      }
      if (moved.length === 0) {
        watched.push({ uri: pathToFileURL3(mutation.oldPath).href, type: 3 });
        watched.push({ uri: pathToFileURL3(mutation.newPath).href, type: 1 });
      }
      return;
    }
    const removed = [...this.openDocuments.values()].filter((state) => isSameOrDescendant(state.path, mutation.path));
    for (const state of removed) await this.closeDocument(state);
    if (removed.length === 0) watched.push({ uri: pathToFileURL3(mutation.path).href, type: 3 });
  }
  async openDocumentSingleFlight(path, text2) {
    const existing = this.openPromises.get(path);
    if (existing) return existing;
    const open = (async () => {
      const state = {
        path,
        uri: pathToFileURL3(path).href,
        languageId: getLanguageId(effectiveExtension(path)),
        text: text2,
        version: 1,
        generation: 1,
        publishGeneration: 0,
        waiters: /* @__PURE__ */ new Set()
      };
      this.openDocuments.set(path, state);
      this.openByUri.set(normalizeDocumentUri(state.uri), state);
      await this.sendNotification("textDocument/didOpen", {
        textDocument: { uri: state.uri, languageId: state.languageId, version: state.version, text: text2 }
      });
    })().finally(() => {
      this.openPromises.delete(path);
    });
    this.openPromises.set(path, open);
    return open;
  }
  async changeDocument(state, text2) {
    state.text = text2;
    state.version += 1;
    state.generation += 1;
    this.clearDiagnostics(state.uri);
    this.diagnostics.notifyWaiters(state);
    await this.sendNotification("textDocument/didChange", {
      textDocument: { uri: state.uri, version: state.version },
      contentChanges: [{ text: text2 }]
    });
    await this.sendNotification("textDocument/didSave", { textDocument: { uri: state.uri }, text: text2 });
  }
  async closeDocument(state) {
    this.openDocuments.delete(state.path);
    this.openByUri.delete(normalizeDocumentUri(state.uri));
    this.clearDiagnostics(state.uri);
    this.diagnostics.notifyWaiters(state);
    await this.sendNotification("textDocument/didClose", { textDocument: { uri: state.uri } });
  }
};

// packages/lsp-core/src/lsp/client-diagnostics.ts
var DIAGNOSTICS_FRESHNESS_TIMEOUT_MS = 3e3;
var VERSIONLESS_PUBLISH_QUIESCENCE_MS = 250;
var TYPESCRIPT_DIAGNOSTIC_COMMANDS = [
  "syntacticDiagnosticsSync",
  "semanticDiagnosticsSync",
  "suggestionDiagnosticsSync"
];
var LspClientDiagnostics = class extends LspClientConnection {
  constructor(root, server, options) {
    super(root, server, options);
    this.diagnosticPullErrors = [];
    this.diagnosticsFreshnessTimeoutMs = options.diagnosticsFreshnessTimeoutMs ?? DIAGNOSTICS_FRESHNESS_TIMEOUT_MS;
    this.documents = new WorkspaceDocumentState(
      (method, params) => this.sendNotification(method, params),
      (uri) => this.diagnosticsStore.delete(uri),
      {
        timerProvider: this.timerProvider,
        versionlessPublishQuiescenceMs: options.versionlessPublishQuiescenceMs ?? VERSIONLESS_PUBLISH_QUIESCENCE_MS
      }
    );
  }
  getDiagnosticPullErrors() {
    return this.diagnosticPullErrors;
  }
  getStoredDiagnostics(uri) {
    return [...this.documents.diagnostics.getStoredDiagnostics(uri)];
  }
  handlePublishDiagnostics(params) {
    super.handlePublishDiagnostics(params);
    this.documents.diagnostics.recordPublishedDiagnostics(params);
  }
  isUnsupportedDiagnosticPullError(error) {
    if (!(error instanceof Error)) return false;
    const code = "code" in error && typeof error.code === "number" ? error.code : void 0;
    if (code === -32601) return true;
    return /unsupported|not supported|method not found|unknown request/i.test(error.message);
  }
  freshnessTimeout(absPath) {
    return {
      items: [],
      transientError: {
        kind: "freshness_timeout",
        message: `Timed out waiting for fresh diagnostics for ${absPath} within ${this.diagnosticsFreshnessTimeoutMs}ms.`
      }
    };
  }
  async confirmCleanTypeScriptDocument(snapshot, deadlineAt, signal) {
    for (const command of TYPESCRIPT_DIAGNOSTIC_COMMANDS) {
      const timeoutMs = deadlineAt - this.timerProvider.now();
      if (timeoutMs <= 0) return false;
      try {
        const report = await this.sendRequest(
          "workspace/executeCommand",
          { command: TYPESCRIPT_TSSERVER_REQUEST, arguments: [command, { file: snapshot.uri }] },
          { timeoutMs, signal }
        );
        if (report?.type !== "response" || report.command !== command || report.success !== true) return false;
        if (!Array.isArray(report.body) || report.body.length !== 0) return false;
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof LspRequestTimeoutError || error instanceof Error && /^JsonRpcError\(/.test(error.name)) {
          return false;
        }
        throw error;
      }
    }
    return true;
  }
  async confirmCleanBeforePush(snapshot, deadlineAt, signal) {
    const race = new AbortController();
    const combined = combineAbortSignals(signal, race.signal);
    const documents = this.documents.diagnostics;
    try {
      const confirmed = await Promise.race([
        this.confirmCleanTypeScriptDocument(snapshot, deadlineAt, combined.signal),
        documents.waitForDiagnosticsActivity(snapshot, deadlineAt - this.timerProvider.now(), combined.signal).then(() => false)
      ]);
      signal?.throwIfAborted();
      return confirmed;
    } finally {
      race.abort();
      combined.dispose();
    }
  }
  async diagnostics(filePath, signal) {
    signal?.throwIfAborted();
    const absPath = resolve3(this.root, filePath);
    await this.documents.openFile(absPath);
    const deadlineAt = this.timerProvider.now() + this.diagnosticsFreshnessTimeoutMs;
    const documents = this.documents.diagnostics;
    let probedDocument;
    for (; ; ) {
      signal?.throwIfAborted();
      const snapshot = documents.captureDiagnosticSnapshot(absPath);
      if (!snapshot) return this.freshnessTimeout(absPath);
      const push = documents.resolvePushDiagnostics(snapshot);
      const unproven = push.status === "ready" && push.diagnostics.length === 0 && this.supportsTypeScriptServerRequests;
      if (push.status === "ready" && (!unproven || await this.confirmCleanBeforePush(snapshot, deadlineAt, signal)))
        return { items: [...push.diagnostics] };
      let pushFallbackOnly = !this.isDiagnosticPullSupported();
      if (!pushFallbackOnly) {
        const cached = documents.getPullCache(snapshot);
        try {
          const remainingMs2 = deadlineAt - this.timerProvider.now();
          if (remainingMs2 <= 0) return this.freshnessTimeout(absPath);
          const report = await this.sendRequest(
            "textDocument/diagnostic",
            {
              textDocument: { uri: snapshot.uri },
              ...cached?.resultId === void 0 ? {} : { previousResultId: cached.resultId }
            },
            { timeoutMs: remainingMs2, ...signal === void 0 ? {} : { signal } }
          );
          if (!documents.isCurrentSnapshot(snapshot)) continue;
          if (report.kind !== "unchanged") {
            const diagnostics = report.items ?? [];
            documents.recordPullDiagnostics(snapshot, {
              kind: "full",
              diagnostics,
              ...report.resultId === void 0 ? {} : { resultId: report.resultId }
            });
            return { items: [...diagnostics] };
          }
          if (cached !== null && cached.documentVersion === snapshot.version && cached.resultId === report.resultId) {
            return { items: [...cached.diagnostics] };
          }
        } catch (error) {
          if (this.isUnsupportedDiagnosticPullError(error)) {
            this.setDiagnosticPullSupported(false);
            continue;
          } else if (error instanceof LspRequestTimeoutError) {
            pushFallbackOnly = true;
          } else {
            this.diagnosticPullErrors.push(error instanceof Error ? error : new Error(String(error)));
            throw error;
          }
        }
      }
      if (!pushFallbackOnly) continue;
      const probed = probedDocument?.document === snapshot.document && probedDocument.version === snapshot.version;
      const remainingMs = deadlineAt - this.timerProvider.now();
      if (remainingMs <= 0) {
        if (!this.isDiagnosticPullSupported() && !this.supportsTypeScriptServerRequests && snapshot.publishGeneration === 0) {
          const cached = documents.getPullCache(snapshot);
          return { items: cached === null ? [] : [...cached.diagnostics] };
        }
        const previous = documents.previousPublish(snapshot);
        if (!this.isDiagnosticPullSupported() && !probed && previous) {
          return {
            items: [...previous.diagnostics],
            unconfirmed: {
              kind: "not_republished",
              message: `The language server did not republish diagnostics for ${absPath} within ${this.diagnosticsFreshnessTimeoutMs}ms. Its last diagnostics may not reflect the current edit.`
            }
          };
        }
        return this.freshnessTimeout(absPath);
      }
      if (push.status === "missing" && !this.isDiagnosticPullSupported() && this.supportsTypeScriptServerRequests && !probed && documents.hasEarlierVersionlessCleanPublish(snapshot)) {
        probedDocument = snapshot;
        const confirmed = await this.confirmCleanBeforePush(snapshot, deadlineAt, signal);
        signal?.throwIfAborted();
        if (confirmed && documents.isCurrentSnapshot(snapshot) && snapshot.document.publishGeneration === snapshot.publishGeneration) {
          return { items: [] };
        }
        continue;
      }
      const waitMs = push.status === "wait" ? Math.min(push.waitMs, remainingMs) : remainingMs;
      await documents.waitForDiagnosticsActivity(snapshot, waitMs, signal);
    }
  }
};

// packages/lsp-core/src/lsp/workspace-apply-edit-failure.ts
var CONCURRENT_FAILURE_REASON_BY_PHASE = {
  applying: "workspace/applyEdit is already in progress for this workspace mutation",
  settled: "workspace/applyEdit was already handled for this workspace mutation"
};
function workspaceApplyEditConcurrentFailureReason(phase) {
  return CONCURRENT_FAILURE_REASON_BY_PHASE[phase];
}

// packages/lsp-core/src/lsp/workspace-edit-commit.ts
import { existsSync as existsSync4, lstatSync as lstatSync2, renameSync, rmSync, writeFileSync } from "node:fs";

// packages/lsp-core/src/lsp/workspace-edit-path.ts
import { existsSync as existsSync3, lstatSync, readFileSync as readFileSync2, readdirSync as readdirSync2, realpathSync as realpathSync4 } from "node:fs";
import { dirname as dirname3, isAbsolute as isAbsolute2, relative as relative3, resolve as resolve4 } from "node:path";
import { fileURLToPath } from "node:url";
var WorkspaceEditPathError = class extends Error {
  constructor(path, detail) {
    super(`${detail}: ${path}`);
    this.path = path;
    this.detail = detail;
    this.name = "WorkspaceEditPathError";
  }
};
function isPathInsideWorkspace(filePath, workspaceRoot) {
  const relativePath = relative3(workspaceRoot, filePath);
  return relativePath === "" || !relativePath.startsWith("..") && !isAbsolute2(relativePath);
}
function canonicalizeMissingPath(filePath) {
  let ancestor = filePath;
  while (!existsSync3(ancestor)) {
    const parent = dirname3(ancestor);
    if (parent === ancestor) throw new WorkspaceEditPathError(filePath, "no existing ancestor");
    ancestor = parent;
  }
  return resolve4(realpathSync4(ancestor), relative3(ancestor, filePath));
}
function canonicalWorkspaceRoot(workspaceRoot) {
  try {
    const canonical = realpathSync4(resolve4(workspaceRoot));
    if (!lstatSync(canonical).isDirectory()) {
      return { success: false, error: `workspace root is not a directory: ${workspaceRoot}` };
    }
    return {
      success: true,
      path: canonical,
      requestedPath: resolve4(workspaceRoot),
      followedSymbolicLink: existsSync3(resolve4(workspaceRoot)) && lstatSync(resolve4(workspaceRoot)).isSymbolicLink()
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { success: false, error: `workspace root ${workspaceRoot}: ${detail}` };
  }
}
function uriToCanonicalWorkspacePath(uri, workspaceRoot) {
  let requestedPath;
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== "file:" || parsed.search !== "" || parsed.hash !== "") {
      return { success: false, error: `non-file URI ${uri}` };
    }
    requestedPath = resolve4(fileURLToPath(parsed));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { success: false, error: `non-file URI ${uri}: ${detail}` };
  }
  try {
    const canonical = existsSync3(requestedPath) ? realpathSync4(requestedPath) : canonicalizeMissingPath(requestedPath);
    if (!isPathInsideWorkspace(canonical, workspaceRoot)) {
      return { success: false, error: `${requestedPath}: outside workspace ${workspaceRoot}` };
    }
    return {
      success: true,
      path: canonical,
      requestedPath,
      followedSymbolicLink: existsSync3(requestedPath) && lstatSync(requestedPath).isSymbolicLink()
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { success: false, error: `${requestedPath}: ${detail}` };
  }
}
function snapshotPath(path, includeChildren) {
  if (!existsSync3(path)) return { kind: "missing" };
  const stats = lstatSync(path);
  if (stats.isFile()) return { kind: "file", content: readFileSync2(path, "utf-8") };
  if (stats.isDirectory()) {
    return includeChildren ? { kind: "directory", children: readdirSync2(path).sort() } : { kind: "directory" };
  }
  throw new WorkspaceEditPathError(path, "unsupported filesystem entry");
}

// packages/lsp-core/src/lsp/workspace-edit-commit.ts
var DEFAULT_IO = {
  writeFile(path, content) {
    writeFileSync(path, content, "utf-8");
  },
  rename(oldPath, newPath) {
    renameSync(oldPath, newPath);
  },
  remove(path, recursive) {
    rmSync(path, { recursive, force: false });
  }
};
function snapshotsEqual(expected, actual) {
  if (expected.kind !== actual.kind) return false;
  if (expected.kind === "file" && actual.kind === "file") return expected.content === actual.content;
  if (expected.kind === "directory" && actual.kind === "directory" && expected.children !== void 0) {
    return JSON.stringify(expected.children) === JSON.stringify(actual.children);
  }
  return true;
}
function liveSnapshot(path, expected) {
  return snapshotPath(path, expected.kind === "directory" && expected.children !== void 0);
}
function firstOperationIndex(plan) {
  return plan.operations[0]?.changeIndex ?? 0;
}
function failedCommit(plan, failure2) {
  const { message, changeIndex, mutations = [], filesModified = [], totalEdits = 0, lateAbort = false } = failure2;
  return {
    result: {
      success: false,
      filesModified,
      totalEdits,
      errors: [`change ${changeIndex}: ${message}`],
      failedChange: changeIndex,
      ...lateAbort ? { lateAbort: true } : {}
    },
    delta: mutationDelta(mutations),
    fingerprint: plan.fingerprint
  };
}
function verifySnapshots(plan) {
  for (const [path, expected] of plan.snapshots) {
    let actual;
    try {
      actual = liveSnapshot(path, expected);
    } catch (error) {
      const changeIndex = plan.firstChangeByPath.get(path) ?? firstOperationIndex(plan);
      const detail = error instanceof Error ? error.message : String(error);
      return failedCommit(plan, { message: `cannot verify snapshot for ${path}: ${detail}`, changeIndex });
    }
    if (!snapshotsEqual(expected, actual)) {
      const changeIndex = plan.firstChangeByPath.get(path) ?? firstOperationIndex(plan);
      return failedCommit(plan, { message: `workspace state changed before commit: ${path}`, changeIndex });
    }
  }
  return null;
}
function addModifiedPath(paths, path) {
  if (!paths.includes(path)) paths.push(path);
}
function reportedPath(plan, path) {
  return plan.reportedPathByCanonical.get(path) ?? path;
}
function changedPathsForMutation(mutation) {
  return mutation.kind === "rename" ? [mutation.oldPath, mutation.newPath] : [mutation.path];
}
function mutationDelta(operations) {
  const changedPaths = /* @__PURE__ */ new Set();
  for (const operation of operations) {
    for (const path of changedPathsForMutation(operation)) changedPaths.add(path);
  }
  return { operations, changedPaths: [...changedPaths].sort() };
}
function resolveIo(overrides) {
  return {
    writeFile: overrides?.writeFile ?? DEFAULT_IO.writeFile,
    rename: overrides?.rename ?? DEFAULT_IO.rename,
    remove: overrides?.remove ?? DEFAULT_IO.remove
  };
}
function commitOperation(context, operation) {
  const { plan, io, accumulator } = context;
  if (operation.kind === "noop") return;
  if (operation.kind === "text") {
    io.writeFile(operation.path, operation.afterText);
    accumulator.mutations.push({
      kind: "text",
      path: operation.path,
      beforeText: operation.beforeText,
      afterText: operation.afterText
    });
    addModifiedPath(accumulator.filesModified, reportedPath(plan, operation.path));
    accumulator.totalEdits += operation.editCount;
    return;
  }
  if (operation.kind === "create") {
    io.writeFile(operation.path, "");
    accumulator.mutations.push({ kind: "create", path: operation.path, replaced: operation.replaced });
    addModifiedPath(accumulator.filesModified, reportedPath(plan, operation.path));
    return;
  }
  if (operation.kind === "rename") {
    if (operation.replaceDestination) {
      const targetKind = existsSync4(operation.newPath) && lstatSync2(operation.newPath).isDirectory() ? "directory" : "file";
      io.remove(operation.newPath, targetKind === "directory");
      accumulator.mutations.push({ kind: "delete", path: operation.newPath, targetKind });
      addModifiedPath(accumulator.filesModified, reportedPath(plan, operation.newPath));
    }
    io.rename(operation.oldPath, operation.newPath);
    accumulator.mutations.push({
      kind: "rename",
      oldPath: operation.oldPath,
      newPath: operation.newPath,
      sourceKind: operation.sourceKind
    });
    addModifiedPath(accumulator.filesModified, reportedPath(plan, operation.newPath));
    return;
  }
  io.remove(operation.path, operation.recursive);
  accumulator.mutations.push({
    kind: "delete",
    path: operation.path,
    targetKind: operation.targetKind
  });
  addModifiedPath(accumulator.filesModified, reportedPath(plan, operation.path));
}
function commitWorkspaceEditPlan(plan, options = {}) {
  if (options.signal?.aborted) {
    return failedCommit(plan, { message: "cancelled before commit", changeIndex: firstOperationIndex(plan) });
  }
  const stale = verifySnapshots(plan);
  if (stale) return stale;
  if (options.signal?.aborted) {
    return failedCommit(plan, { message: "cancelled before commit", changeIndex: firstOperationIndex(plan) });
  }
  const io = resolveIo(options.io);
  const accumulator = { mutations: [], filesModified: [], totalEdits: 0 };
  const context = { plan, io, accumulator };
  let lateAbort = false;
  for (const operation of plan.operations) {
    try {
      commitOperation(context, operation);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return failedCommit(plan, {
        message: `I/O failure during ${operation.kind}: ${detail}`,
        changeIndex: operation.changeIndex,
        mutations: accumulator.mutations,
        filesModified: accumulator.filesModified,
        totalEdits: accumulator.totalEdits,
        lateAbort: lateAbort || options.signal?.aborted === true
      });
    }
    if (options.signal?.aborted) lateAbort = true;
  }
  const result = {
    success: true,
    filesModified: accumulator.filesModified,
    totalEdits: accumulator.totalEdits,
    errors: [],
    ...lateAbort ? { lateAbort: true } : {}
  };
  return { result, delta: mutationDelta(accumulator.mutations), fingerprint: plan.fingerprint };
}

// packages/lsp-core/src/lsp/workspace-edit-fingerprint.ts
import { createHash as createHash2 } from "node:crypto";
function canonicalFingerprint(operations) {
  const canonical = operations.map((operation) => {
    switch (operation.kind) {
      case "text":
        return {
          kind: operation.kind,
          changeIndex: operation.changeIndex,
          path: operation.path,
          edits: operation.edits,
          version: operation.version
        };
      case "rename":
        return {
          kind: operation.kind,
          changeIndex: operation.changeIndex,
          oldPath: operation.oldPath,
          newPath: operation.newPath,
          overwrite: operation.overwrite,
          ignoreIfExists: operation.ignoreIfExists
        };
      case "create":
        return {
          kind: operation.kind,
          changeIndex: operation.changeIndex,
          path: operation.path,
          overwrite: operation.overwrite,
          ignoreIfExists: operation.ignoreIfExists
        };
      case "delete":
        return {
          kind: operation.kind,
          changeIndex: operation.changeIndex,
          path: operation.path,
          recursive: operation.recursive,
          ignoreIfNotExists: operation.ignoreIfNotExists
        };
    }
  });
  return createHash2("sha256").update(JSON.stringify(canonical)).digest("hex");
}

// packages/lsp-core/src/lsp/workspace-edit-types.ts
var WorkspaceEditValidationError = class extends Error {
  constructor(changeIndex, detail) {
    super(`change ${changeIndex}: ${detail}`);
    this.changeIndex = changeIndex;
    this.detail = detail;
    this.name = "WorkspaceEditValidationError";
  }
};

// packages/lsp-core/src/lsp/workspace-edit-parse-helpers.ts
function isRecord4(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parsePosition(value) {
  if (!isRecord4(value) || typeof value["line"] !== "number" || typeof value["character"] !== "number") {
    return null;
  }
  return { line: value["line"], character: value["character"] };
}
function parseRange(value) {
  if (!isRecord4(value)) return null;
  const start = parsePosition(value["start"]);
  const end = parsePosition(value["end"]);
  return start && end ? { start, end } : null;
}
function parseTextEdits(value, changeIndex) {
  if (!Array.isArray(value)) {
    throw new WorkspaceEditValidationError(changeIndex, "text edits must be an array");
  }
  const edits = [];
  for (const candidate of value) {
    if (!isRecord4(candidate) || typeof candidate["newText"] !== "string") {
      throw new WorkspaceEditValidationError(changeIndex, "text edit requires range and newText");
    }
    if ("annotationId" in candidate) {
      throw new WorkspaceEditValidationError(changeIndex, "annotated text edits are unsupported");
    }
    const range = parseRange(candidate["range"]);
    if (!range) throw new WorkspaceEditValidationError(changeIndex, "text edit range is malformed");
    edits.push({ range, newText: candidate["newText"] });
  }
  return edits;
}
function parseBooleanOption(options, key, changeIndex) {
  const value = options[key];
  if (value === void 0) return false;
  if (typeof value !== "boolean") {
    throw new WorkspaceEditValidationError(changeIndex, `${key} must be boolean`);
  }
  return value;
}
function parseOptions(value, allowed, changeIndex) {
  if (value === void 0) return {};
  if (!isRecord4(value)) throw new WorkspaceEditValidationError(changeIndex, "resource options must be an object");
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key))
      throw new WorkspaceEditValidationError(changeIndex, `unsupported resource option ${key}`);
  }
  const parsed = {};
  for (const key of allowed) parsed[key] = parseBooleanOption(value, key, changeIndex);
  return parsed;
}

// packages/lsp-core/src/lsp/workspace-edit-resource-parser.ts
function parseResourceChange(input) {
  const kind = input.change["kind"];
  if (kind === "create" || kind === "delete") {
    parseSinglePathResource(input, kind);
    return;
  }
  if (kind !== "rename") {
    throw new WorkspaceEditValidationError(input.changeIndex, `unsupported resource operation ${String(kind)}`);
  }
  parseRename(input);
}
function parseSinglePathResource(input, kind) {
  const { change, changeIndex, workspaceRoot, target } = input;
  if (typeof change["uri"] !== "string") throw new WorkspaceEditValidationError(changeIndex, `${kind}.uri is required`);
  const resolvedPath = uriToCanonicalWorkspacePath(change["uri"], workspaceRoot);
  if (!resolvedPath.success) {
    target.failures.push({ changeIndex, message: resolvedPath.error });
    return;
  }
  if (kind === "create") {
    const options2 = parseOptions(change["options"], ["overwrite", "ignoreIfExists"], changeIndex);
    target.operations.push({
      kind,
      changeIndex,
      path: resolvedPath.path,
      reportedPath: resolvedPath.requestedPath,
      overwrite: options2["overwrite"] ?? false,
      ignoreIfExists: options2["ignoreIfExists"] ?? false,
      followedSymbolicLink: resolvedPath.followedSymbolicLink
    });
    return;
  }
  const options = parseOptions(change["options"], ["recursive", "ignoreIfNotExists"], changeIndex);
  target.operations.push({
    kind,
    changeIndex,
    path: resolvedPath.path,
    reportedPath: resolvedPath.requestedPath,
    recursive: options["recursive"] ?? false,
    ignoreIfNotExists: options["ignoreIfNotExists"] ?? false,
    followedSymbolicLink: resolvedPath.followedSymbolicLink
  });
}
function parseRename(input) {
  const { change, changeIndex, workspaceRoot, target } = input;
  if (typeof change["oldUri"] !== "string" || typeof change["newUri"] !== "string") {
    throw new WorkspaceEditValidationError(changeIndex, "rename requires oldUri and newUri");
  }
  const oldPath = uriToCanonicalWorkspacePath(change["oldUri"], workspaceRoot);
  const newPath = uriToCanonicalWorkspacePath(change["newUri"], workspaceRoot);
  if (!oldPath.success || !newPath.success) {
    target.failures.push({
      changeIndex,
      message: !oldPath.success ? oldPath.error : !newPath.success ? newPath.error : "invalid rename path"
    });
    return;
  }
  const options = parseOptions(change["options"], ["overwrite", "ignoreIfExists"], changeIndex);
  target.operations.push({
    kind: "rename",
    changeIndex,
    oldPath: oldPath.path,
    newPath: newPath.path,
    reportedOldPath: oldPath.requestedPath,
    reportedNewPath: newPath.requestedPath,
    overwrite: options["overwrite"] ?? false,
    ignoreIfExists: options["ignoreIfExists"] ?? false,
    followedSymbolicLink: oldPath.followedSymbolicLink || newPath.followedSymbolicLink
  });
}

// packages/lsp-core/src/lsp/workspace-edit-parser.ts
function failureResult(failures) {
  const sorted = [...failures].sort((left, right) => left.changeIndex - right.changeIndex);
  const first = sorted[0];
  return {
    success: false,
    filesModified: [],
    totalEdits: 0,
    errors: sorted.map((failure2) => `change ${failure2.changeIndex}: ${failure2.message}`),
    ...first ? { failedChange: first.changeIndex } : {}
  };
}
function parseWorkspaceEdit(edit, workspaceRoot) {
  if (!isRecord4(edit)) return { operations: [], failures: [{ changeIndex: 0, message: "No edit provided" }] };
  if (edit["changeAnnotations"] !== void 0) {
    return { operations: [], failures: [{ changeIndex: 0, message: "change annotations are unsupported" }] };
  }
  const hasChanges = edit["changes"] !== void 0;
  const hasDocumentChanges = edit["documentChanges"] !== void 0;
  if (hasChanges && hasDocumentChanges) {
    return {
      operations: [],
      failures: [{ changeIndex: 0, message: "changes and documentChanges cannot be combined" }]
    };
  }
  const target = { operations: [], failures: [] };
  if (hasChanges) return parseChanges(edit["changes"], workspaceRoot, target);
  return parseDocumentChanges(edit["documentChanges"], workspaceRoot, target);
}
function parseChanges(value, workspaceRoot, target) {
  if (!isRecord4(value)) return { ...target, failures: [{ changeIndex: 0, message: "changes must be an object" }] };
  const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
  for (const [changeIndex, [uri, rawEdits]] of entries.entries()) {
    const resolvedPath = uriToCanonicalWorkspacePath(uri, workspaceRoot);
    if (!resolvedPath.success) {
      target.failures.push({ changeIndex, message: resolvedPath.error });
      continue;
    }
    try {
      target.operations.push({
        kind: "text",
        changeIndex,
        path: resolvedPath.path,
        reportedPath: resolvedPath.requestedPath,
        edits: parseTextEdits(rawEdits, changeIndex),
        version: null
      });
    } catch (error) {
      if (error instanceof WorkspaceEditValidationError) {
        target.failures.push({ changeIndex, message: error.detail });
        continue;
      }
      throw error;
    }
  }
  return target;
}
function parseDocumentChanges(value, workspaceRoot, target) {
  if (value === void 0) return target;
  if (!Array.isArray(value)) {
    return { ...target, failures: [{ changeIndex: 0, message: "documentChanges must be an array" }] };
  }
  for (const [changeIndex, change] of value.entries()) {
    try {
      parseDocumentChange({ change, changeIndex, workspaceRoot, target });
    } catch (error) {
      if (error instanceof WorkspaceEditValidationError) {
        target.failures.push({ changeIndex, message: error.detail });
        continue;
      }
      throw error;
    }
  }
  return target;
}
function parseDocumentChange(input) {
  const { change, changeIndex, workspaceRoot, target } = input;
  if (!isRecord4(change)) throw new WorkspaceEditValidationError(changeIndex, "document change must be an object");
  if ("annotationId" in change) {
    throw new WorkspaceEditValidationError(changeIndex, "annotated resource operations are unsupported");
  }
  if (typeof change["kind"] === "string") {
    parseResourceChange({ change, changeIndex, workspaceRoot, target });
    return;
  }
  const identifier = change["textDocument"];
  if (!isRecord4(identifier) || typeof identifier["uri"] !== "string") {
    throw new WorkspaceEditValidationError(changeIndex, "textDocument.uri is required");
  }
  const version = identifier["version"];
  if (version !== null && (!Number.isInteger(version) || typeof version !== "number" || version < 0)) {
    throw new WorkspaceEditValidationError(changeIndex, "document version must be null or a non-negative integer");
  }
  const resolvedPath = uriToCanonicalWorkspacePath(identifier["uri"], workspaceRoot);
  if (!resolvedPath.success) {
    target.failures.push({ changeIndex, message: resolvedPath.error });
    return;
  }
  target.operations.push({
    kind: "text",
    changeIndex,
    path: resolvedPath.path,
    reportedPath: resolvedPath.requestedPath,
    edits: parseTextEdits(change["edits"], changeIndex),
    version
  });
}

// packages/lsp-core/src/lsp/workspace-edit-simulation.ts
import { dirname as dirname4, relative as relative4, resolve as resolve5 } from "node:path";

// packages/lsp-core/src/lsp/workspace-edit-text.ts
function comparePosition(left, right) {
  return left.line === right.line ? left.character - right.character : left.line - right.line;
}
function positionsEqual(left, right) {
  return left.line === right.line && left.character === right.character;
}
function rangesEqual(left, right) {
  return positionsEqual(left.start, right.start) && positionsEqual(left.end, right.end);
}
function isEmptyRange(range) {
  return positionsEqual(range.start, range.end);
}
function formatRange(range) {
  return `${range.start.line + 1}:${range.start.character + 1}-${range.end.line + 1}:${range.end.character + 1}`;
}
function validatePosition(position, label, context) {
  const { lines, changeIndex } = context;
  if (!Number.isInteger(position.line) || !Number.isInteger(position.character)) {
    throw new WorkspaceEditValidationError(changeIndex, `${label} position must use integer line and character`);
  }
  if (position.line < 0 || position.character < 0) {
    throw new WorkspaceEditValidationError(changeIndex, `${label} position cannot be negative`);
  }
  const line = lines[position.line];
  if (line === void 0) {
    throw new WorkspaceEditValidationError(changeIndex, `${label} line ${position.line} is outside the document`);
  }
  if (position.character > line.length) {
    throw new WorkspaceEditValidationError(
      changeIndex,
      `${label} character ${position.character} is outside line ${position.line}`
    );
  }
}
function validateRange(range, lines, changeIndex) {
  const context = { lines, changeIndex };
  validatePosition(range.start, "start", context);
  validatePosition(range.end, "end", context);
  if (comparePosition(range.start, range.end) > 0) {
    throw new WorkspaceEditValidationError(changeIndex, `range ${formatRange(range)} ends before it starts`);
  }
}
function sortAndDeduplicate(edits) {
  const sorted = edits.map((edit, index) => ({ edit, index })).sort((left, right) => {
    const positionOrder = comparePosition(right.edit.range.start, left.edit.range.start);
    return positionOrder === 0 ? right.index - left.index : positionOrder;
  });
  const unique = [];
  for (const entry of sorted) {
    const previous = unique.at(-1);
    if (previous !== void 0 && !isEmptyRange(entry.edit.range) && rangesEqual(previous.range, entry.edit.range) && previous.newText === entry.edit.newText) {
      continue;
    }
    unique.push(entry.edit);
  }
  return unique;
}
function validateNoOverlap(edits, changeIndex) {
  for (let index = 0; index < edits.length - 1; index += 1) {
    const later = edits[index];
    const earlier = edits[index + 1];
    if (later === void 0 || earlier === void 0) continue;
    if (comparePosition(earlier.range.end, later.range.start) > 0) {
      throw new WorkspaceEditValidationError(
        changeIndex,
        `overlapping edits ${formatRange(earlier.range)} and ${formatRange(later.range)}`
      );
    }
  }
}
function applyNormalizedTextEdits(content, edits) {
  const lines = content.split("\n");
  for (const edit of edits) {
    const { start, end } = edit.range;
    const startLine = lines[start.line];
    const endLine = lines[end.line];
    if (startLine === void 0 || endLine === void 0) continue;
    const replacement = startLine.slice(0, start.character) + edit.newText + endLine.slice(end.character);
    lines.splice(start.line, end.line - start.line + 1, ...replacement.split("\n"));
  }
  return lines.join("\n");
}
function normalizeTextEdits(content, edits, changeIndex) {
  const lines = content.split("\n");
  for (const edit of edits) {
    validateRange(edit.range, lines, changeIndex);
  }
  const normalized = sortAndDeduplicate(edits);
  validateNoOverlap(normalized, changeIndex);
  return { edits: normalized, text: applyNormalizedTextEdits(content, normalized) };
}

// packages/lsp-core/src/lsp/workspace-edit-simulation.ts
function isSameOrDescendant2(candidate, parent) {
  const relativePath = relative4(parent, candidate);
  return relativePath === "" || !relativePath.startsWith("..") && relativePath !== "..";
}
function removeVirtualSubtree(virtual, path) {
  for (const candidate of [...virtual.keys()]) {
    if (isSameOrDescendant2(candidate, path)) virtual.delete(candidate);
  }
  virtual.set(path, { kind: "missing" });
}
function moveVirtualSubtree(virtual, oldPath, newPath) {
  const moved = [...virtual.entries()].filter(([candidate]) => isSameOrDescendant2(candidate, oldPath));
  removeVirtualSubtree(virtual, oldPath);
  removeVirtualSubtree(virtual, newPath);
  for (const [candidate, entry] of moved) {
    const suffix = relative4(oldPath, candidate);
    virtual.set(suffix === "" ? newPath : resolve5(newPath, suffix), entry);
  }
}
function virtualDirectoryHasChildren(virtual, path) {
  for (const [candidate, entry] of virtual) {
    if (candidate !== path && entry.kind !== "missing" && isSameOrDescendant2(candidate, path)) return true;
  }
  return false;
}
function requireVirtualParent(virtual, path, changeIndex) {
  if (virtual.get(dirname4(path))?.kind !== "directory") {
    throw new WorkspaceEditValidationError(changeIndex, `parent directory does not exist for ${path}`);
  }
}
function simulateOperations(parsed, snapshots) {
  const virtual = new Map(snapshots);
  const planned = [];
  const failures = [];
  for (const operation of parsed) {
    try {
      planned.push(simulateOperation(operation, virtual));
    } catch (error) {
      if (error instanceof WorkspaceEditValidationError) {
        failures.push({ changeIndex: operation.changeIndex, message: error.detail });
        continue;
      }
      throw error;
    }
  }
  return { operations: planned, failures };
}
function simulateOperation(operation, virtual) {
  switch (operation.kind) {
    case "text":
      return simulateText(operation, virtual);
    case "create":
      return simulateCreate(operation, virtual);
    case "rename":
      return simulateRename(operation, virtual);
    case "delete":
      return simulateDelete(operation, virtual);
  }
}
function rejectSymbolicLink(operation) {
  if (operation.followedSymbolicLink) {
    throw new WorkspaceEditValidationError(
      operation.changeIndex,
      "resource operations through symbolic links are unsupported"
    );
  }
}
function simulateText(operation, virtual) {
  const entry = virtual.get(operation.path);
  if (entry?.kind !== "file")
    throw new WorkspaceEditValidationError(operation.changeIndex, `${operation.path} is not a file`);
  const normalized = normalizeTextEdits(entry.content, operation.edits, operation.changeIndex);
  virtual.set(operation.path, { kind: "file", content: normalized.text });
  return {
    kind: "text",
    changeIndex: operation.changeIndex,
    path: operation.path,
    beforeText: entry.content,
    afterText: normalized.text,
    editCount: normalized.edits.length,
    documentVersion: operation.version
  };
}
function simulateCreate(operation, virtual) {
  rejectSymbolicLink(operation);
  requireVirtualParent(virtual, operation.path, operation.changeIndex);
  const target = virtual.get(operation.path) ?? { kind: "missing" };
  if (target.kind !== "missing") {
    if (operation.overwrite && target.kind === "file") {
      virtual.set(operation.path, { kind: "file", content: "" });
      return { kind: "create", changeIndex: operation.changeIndex, path: operation.path, replaced: true };
    }
    if (operation.ignoreIfExists) return { kind: "noop", changeIndex: operation.changeIndex };
    throw new WorkspaceEditValidationError(operation.changeIndex, `create target already exists: ${operation.path}`);
  }
  virtual.set(operation.path, { kind: "file", content: "" });
  return { kind: "create", changeIndex: operation.changeIndex, path: operation.path, replaced: false };
}
function simulateRename(operation, virtual) {
  rejectSymbolicLink(operation);
  const source = virtual.get(operation.oldPath) ?? { kind: "missing" };
  if (source.kind === "missing") {
    throw new WorkspaceEditValidationError(operation.changeIndex, `rename source does not exist: ${operation.oldPath}`);
  }
  if (operation.oldPath === operation.newPath) return { kind: "noop", changeIndex: operation.changeIndex };
  if (isSameOrDescendant2(operation.newPath, operation.oldPath)) {
    throw new WorkspaceEditValidationError(operation.changeIndex, "cannot rename a path into its own subtree");
  }
  requireVirtualParent(virtual, operation.newPath, operation.changeIndex);
  const destination = virtual.get(operation.newPath) ?? { kind: "missing" };
  if (destination.kind !== "missing" && !operation.overwrite) {
    if (operation.ignoreIfExists) return { kind: "noop", changeIndex: operation.changeIndex };
    throw new WorkspaceEditValidationError(operation.changeIndex, `rename target already exists: ${operation.newPath}`);
  }
  moveVirtualSubtree(virtual, operation.oldPath, operation.newPath);
  return {
    kind: "rename",
    changeIndex: operation.changeIndex,
    oldPath: operation.oldPath,
    newPath: operation.newPath,
    sourceKind: source.kind,
    replaceDestination: destination.kind !== "missing"
  };
}
function simulateDelete(operation, virtual) {
  rejectSymbolicLink(operation);
  const target = virtual.get(operation.path) ?? { kind: "missing" };
  if (target.kind === "missing") {
    if (operation.ignoreIfNotExists) return { kind: "noop", changeIndex: operation.changeIndex };
    throw new WorkspaceEditValidationError(operation.changeIndex, `delete target does not exist: ${operation.path}`);
  }
  if (target.kind === "directory" && !operation.recursive && virtualDirectoryHasChildren(virtual, operation.path)) {
    throw new WorkspaceEditValidationError(operation.changeIndex, `directory is not empty: ${operation.path}`);
  }
  removeVirtualSubtree(virtual, operation.path);
  return {
    kind: "delete",
    changeIndex: operation.changeIndex,
    path: operation.path,
    targetKind: target.kind,
    recursive: operation.recursive
  };
}

// packages/lsp-core/src/lsp/workspace-edit-snapshot.ts
import { existsSync as existsSync5, lstatSync as lstatSync3, readdirSync as readdirSync3 } from "node:fs";
import { dirname as dirname5, resolve as resolve6 } from "node:path";
var WorkspaceSnapshotBuilder = class {
  constructor(workspaceRoot) {
    this.workspaceRoot = workspaceRoot;
    this.snapshots = /* @__PURE__ */ new Map();
  }
  build(operations) {
    this.add(this.workspaceRoot, false);
    for (const operation of operations) {
      switch (operation.kind) {
        case "rename":
          this.add(operation.oldPath, true);
          this.add(operation.newPath, true);
          break;
        case "delete":
          this.add(operation.path, true);
          break;
        case "text":
        case "create":
          this.add(operation.path, false);
          break;
      }
    }
    return this.snapshots;
  }
  add(path, includeChildren) {
    let candidate = path;
    while (true) {
      const existing = this.snapshots.get(candidate);
      if (existing === void 0 || includeChildren && existing.kind === "directory" && existing.children === void 0) {
        this.snapshots.set(candidate, snapshotPath(candidate, includeChildren && candidate === path));
      }
      if (candidate === this.workspaceRoot) break;
      candidate = dirname5(candidate);
    }
    if (!includeChildren || !existsSync5(path) || !lstatSync3(path).isDirectory()) return;
    for (const child of readdirSync3(path)) this.add(resolve6(path, child), true);
  }
};
function snapshotOperations(operations, workspaceRoot) {
  return new WorkspaceSnapshotBuilder(workspaceRoot).build(operations);
}

// packages/lsp-core/src/lsp/workspace-edit-plan.ts
var PlanPathIndex = class {
  constructor() {
    this.firstChangeByPath = /* @__PURE__ */ new Map();
    this.reportedPathByCanonical = /* @__PURE__ */ new Map();
  }
  build(operations) {
    for (const operation of operations) {
      switch (operation.kind) {
        case "rename":
          this.add(operation.oldPath, operation.reportedOldPath, operation.changeIndex);
          this.add(operation.newPath, operation.reportedNewPath, operation.changeIndex);
          break;
        case "text":
        case "create":
        case "delete":
          this.add(operation.path, operation.reportedPath, operation.changeIndex);
          break;
      }
    }
  }
  add(path, reportedPath2, changeIndex) {
    if (!this.firstChangeByPath.has(path)) this.firstChangeByPath.set(path, changeIndex);
    if (!this.reportedPathByCanonical.has(path)) this.reportedPathByCanonical.set(path, reportedPath2);
  }
};
function fingerprintWorkspaceEdit(edit, workspaceRoot) {
  const root = canonicalWorkspaceRoot(workspaceRoot);
  if (!root.success) return { success: false, result: failureResult([{ changeIndex: 0, message: root.error }]) };
  const parsed = parseWorkspaceEdit(edit, root.path);
  if (parsed.failures.length > 0) return { success: false, result: failureResult(parsed.failures) };
  return { success: true, fingerprint: canonicalFingerprint(parsed.operations) };
}
function planWorkspaceEdit(edit, workspaceRoot) {
  const root = canonicalWorkspaceRoot(workspaceRoot);
  if (!root.success) return { success: false, result: failureResult([{ changeIndex: 0, message: root.error }]) };
  const parsed = parseWorkspaceEdit(edit, root.path);
  if (parsed.failures.length > 0) return { success: false, result: failureResult(parsed.failures) };
  let snapshots;
  try {
    snapshots = snapshotOperations(parsed.operations, root.path);
  } catch (error) {
    return {
      success: false,
      result: failureResult([{ changeIndex: 0, message: error instanceof Error ? error.message : String(error) }])
    };
  }
  const simulated = simulateOperations(parsed.operations, snapshots);
  if (simulated.failures.length > 0) return { success: false, result: failureResult(simulated.failures) };
  const paths = new PlanPathIndex();
  paths.build(parsed.operations);
  const plan = {
    workspaceRoot: root.path,
    operations: simulated.operations,
    snapshots,
    firstChangeByPath: paths.firstChangeByPath,
    reportedPathByCanonical: paths.reportedPathByCanonical,
    fingerprint: canonicalFingerprint(parsed.operations)
  };
  return { success: true, plan };
}

// packages/lsp-core/src/lsp/workspace-mutation-controller.ts
function failure(message, failedChange, base) {
  return {
    success: false,
    filesModified: base?.filesModified ?? [],
    totalEdits: base?.totalEdits ?? 0,
    errors: [message],
    ...failedChange === void 0 ? {} : { failedChange },
    ...base?.lateAbort ? { lateAbort: true } : {}
  };
}
function responseFor(result) {
  if (result.success) return { applied: true };
  return {
    applied: false,
    failureReason: result.errors[0] ?? "workspace edit failed",
    ...result.failedChange === void 0 ? {} : { failedChange: result.failedChange }
  };
}
function isRecord5(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var WorkspaceMutationController = class {
  constructor(workspaceRoot, documents) {
    this.workspaceRoot = workspaceRoot;
    this.documents = documents;
    this.activeLease = null;
    this.nextLeaseId = 1;
  }
  setIo(io) {
    this.io = io;
  }
  acquire(signal) {
    if (this.activeLease) return { success: false, result: failure("workspace mutation is already in progress") };
    if (signal?.aborted) return { success: false, result: failure("cancelled before mutating request") };
    const lease = {
      id: this.nextLeaseId,
      phase: "idle",
      ...signal === void 0 ? {} : { signal }
    };
    this.nextLeaseId += 1;
    this.activeLease = lease;
    return { success: true, lease };
  }
  release(lease) {
    if (this.activeLease?.id !== lease.id) return;
    this.activeLease.phase = "sealed";
    this.activeLease = null;
  }
  isBeforeCommit(lease) {
    return this.activeLease?.id === lease.id && this.activeLease.phase === "idle";
  }
  async handleApplyEdit(params) {
    const lease = this.activeLease;
    if (!lease) return { applied: false, failureReason: "workspace/applyEdit requires an active workspace mutation" };
    if (lease.phase !== "idle") {
      return {
        applied: false,
        failureReason: workspaceApplyEditConcurrentFailureReason(lease.phase === "applying" ? "applying" : "settled")
      };
    }
    lease.phase = "applying";
    lease.applyCompletion = new Promise((resolve13) => {
      lease.resolveApply = resolve13;
    });
    const edit = isRecord5(params) ? params["edit"] : void 0;
    const record = edit === void 0 ? { fingerprint: null, result: failure("workspace/applyEdit params.edit is required", 0) } : await this.applyEdit(edit, lease);
    lease.serverApply = record;
    lease.phase = "settled";
    lease.resolveApply?.();
    return responseFor(record.result);
  }
  async reconcileRename(leaseToken, edit) {
    const lease = this.requireActiveLease(leaseToken);
    if (!lease) return { edit, apply: failure("workspace mutation lease ended before rename reconciliation") };
    if (lease.phase === "applying") await lease.applyCompletion;
    if (lease.serverApply) return this.reconcileServerApply(lease.serverApply, edit);
    lease.phase = "sealed";
    if (!edit) return { edit, apply: failure("No edit provided") };
    const applied = await this.applyEdit(edit, lease);
    return { edit, apply: applied.result };
  }
  reconcileServerApply(record, edit) {
    if (!edit) return { edit, apply: record.result };
    const fingerprint = fingerprintWorkspaceEdit(edit, this.workspaceRoot);
    if (fingerprint.success && record.fingerprint !== null && fingerprint.fingerprint === record.fingerprint) {
      return { edit, apply: record.result };
    }
    return {
      edit,
      apply: failure("rename result conflicts with server-applied workspace edit", 0, record.result)
    };
  }
  async applyEdit(edit, lease) {
    const planned = planWorkspaceEdit(edit, this.workspaceRoot);
    if (!planned.success) return { fingerprint: null, result: planned.result };
    const versionFailure = this.documents.validateVersions(planned.plan.operations);
    if (versionFailure) {
      return {
        fingerprint: planned.plan.fingerprint,
        result: failure(versionFailure.message, versionFailure.changeIndex)
      };
    }
    const commit = commitWorkspaceEditPlan(planned.plan, {
      ...lease.signal === void 0 ? {} : { signal: lease.signal },
      ...this.io === void 0 ? {} : { io: this.io }
    });
    let result = commit.result;
    if (commit.delta.operations.length > 0) {
      try {
        await this.documents.synchronize(commit.delta);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result = failure(`document synchronization failed after filesystem commit: ${message}`, void 0, result);
      }
    }
    if (lease.signal?.aborted && !result.lateAbort) result = { ...result, lateAbort: true };
    return { fingerprint: planned.plan.fingerprint, result };
  }
  requireActiveLease(lease) {
    return this.activeLease?.id === lease.id ? this.activeLease : null;
  }
};

// packages/lsp-core/src/lsp/client.ts
var LspClient = class extends LspClientDiagnostics {
  constructor(root, server, options = {}) {
    super(root, server, options);
    this.workspaceMutations = new WorkspaceMutationController(root, this.documents);
    this.setWorkspaceApplyEditHandler((params) => this.workspaceMutations.handleApplyEdit(params));
  }
  async openFile(filePath) {
    const absPath = this.resolveWorkspacePath(filePath);
    await this.documents.openFile(absPath);
  }
  getOpenDocumentVersion(filePath) {
    return this.documents.getVersion(this.resolveWorkspacePath(filePath));
  }
  setWorkspaceEditIo(io) {
    this.workspaceMutations.setIo(io);
  }
  async definition(filePath, line, character, signal) {
    const absPath = this.resolveWorkspacePath(filePath);
    await this.openFile(absPath);
    const options = signal === void 0 ? {} : { signal };
    return this.sendRequest(
      "textDocument/definition",
      {
        textDocument: { uri: pathToFileURL4(absPath).href },
        position: { line: line - 1, character }
      },
      options
    );
  }
  async references(filePath, line, character, includeDeclaration = true, signal) {
    const absPath = this.resolveWorkspacePath(filePath);
    await this.openFile(absPath);
    const options = signal === void 0 ? {} : { signal };
    return this.sendRequest(
      "textDocument/references",
      {
        textDocument: { uri: pathToFileURL4(absPath).href },
        position: { line: line - 1, character },
        context: { includeDeclaration }
      },
      options
    );
  }
  async documentSymbols(filePath, signal) {
    const absPath = this.resolveWorkspacePath(filePath);
    await this.openFile(absPath);
    const options = signal === void 0 ? {} : { signal };
    return this.sendRequest(
      "textDocument/documentSymbol",
      {
        textDocument: { uri: pathToFileURL4(absPath).href }
      },
      options
    );
  }
  /**
   * Requests whole-document formatting edits, returning null when the server never advertised the
   * capability so callers can report unavailability instead of surfacing a method-not-found error.
   */
  async formatDocument(filePath, options, signal) {
    if (!this.isDocumentFormattingSupported()) return null;
    const absPath = this.resolveWorkspacePath(filePath);
    await this.openFile(absPath);
    const requestOptions = signal === void 0 ? {} : { signal };
    const edits = await this.sendRequest(
      "textDocument/formatting",
      {
        textDocument: { uri: pathToFileURL4(absPath).href },
        options
      },
      requestOptions
    );
    return edits ?? [];
  }
  async workspaceSymbols(query, signal) {
    const options = signal === void 0 ? {} : { signal };
    return this.sendRequest("workspace/symbol", { query }, options);
  }
  async prepareRename(filePath, line, character, signal) {
    const absPath = this.resolveWorkspacePath(filePath);
    await this.openFile(absPath);
    const options = signal === void 0 ? {} : { signal };
    return this.sendRequest(
      "textDocument/prepareRename",
      {
        textDocument: { uri: pathToFileURL4(absPath).href },
        position: { line: line - 1, character }
      },
      options
    );
  }
  async rename(filePath, line, character, newName, signal) {
    const absPath = this.resolveWorkspacePath(filePath);
    await this.openFile(absPath);
    const acquired = this.workspaceMutations.acquire(signal);
    if (!acquired.success) return { edit: null, apply: acquired.result };
    const preCommitSignal = createPreCommitAbortSignal(
      signal,
      () => this.workspaceMutations.isBeforeCommit(acquired.lease)
    );
    try {
      const renameParams = {
        textDocument: { uri: pathToFileURL4(absPath).href },
        position: { line: line - 1, character },
        newName
      };
      const edit = preCommitSignal === void 0 ? await this.sendRequest("textDocument/rename", renameParams) : await this.sendRequest("textDocument/rename", renameParams, {
        signal: preCommitSignal.signal
      });
      return await this.workspaceMutations.reconcileRename(acquired.lease, edit);
    } finally {
      preCommitSignal?.dispose();
      this.workspaceMutations.release(acquired.lease);
    }
  }
  resolveWorkspacePath(filePath) {
    return resolve7(this.root, filePath);
  }
};
function createPreCommitAbortSignal(source, isBeforeCommit) {
  if (!source) return void 0;
  const controller = new AbortController();
  const onAbort = () => {
    if (isBeforeCommit() && !controller.signal.aborted) controller.abort(preCommitAbortReason(source));
  };
  if (source.aborted) onAbort();
  else source.addEventListener("abort", onAbort, { once: true });
  return {
    signal: controller.signal,
    dispose: () => source.removeEventListener("abort", onAbort)
  };
}
function preCommitAbortReason(source) {
  const reason = source.reason;
  if (reason instanceof Error && reason.name !== "AbortError") return reason;
  return new Error("LSP request cancelled before workspace edit commit");
}

// packages/lsp-core/src/lsp/client-key.ts
function lspClientKey(root, server) {
  return JSON.stringify([root, server.id, server.command]);
}

// packages/lsp-core/src/lsp/client-startup.ts
var ClientStartups = class {
  constructor(now, discard) {
    this.now = now;
    this.discard = discard;
  }
  begin(request) {
    const { client } = request;
    const startedAt = this.now();
    const initPromise = (async () => {
      await client.start();
      await client.initialize();
    })();
    const managed = {
      ...request,
      refCount: 0,
      pendingWaiters: 0,
      lastUsedAt: startedAt,
      initPromise,
      isInitializing: true,
      initializingSince: startedAt
    };
    initPromise.then(
      () => {
        managed.isInitializing = false;
        managed.initializingSince = null;
        managed.initPromise = null;
        managed.lastUsedAt = this.now();
      },
      () => this.discard(managed)
    );
    return managed;
  }
  /**
   * Waits for the start as one counted waiter. A rejection has already detached the waiter; a
   * resolution leaves it counted, and the caller must turn it into a reference or `detach` it before
   * its next await.
   */
  async wait(managed, initPromise, signal) {
    managed.pendingWaiters++;
    try {
      await awaitWithSignal(initPromise, signal);
    } catch (error) {
      this.detach(managed);
      throw error;
    }
  }
  detach(managed) {
    managed.pendingWaiters--;
    if (managed.pendingWaiters === 0 && managed.refCount === 0 && managed.heldByWaiters) this.discard(managed);
  }
};
function awaitWithSignal(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve13, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        resolve13(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

// packages/lsp-core/src/lsp/process-signal-cleanup.ts
function installProcessSignalCleanup(cleanup) {
  const signals = process.platform === "win32" ? ["SIGINT", "SIGTERM", "SIGBREAK"] : ["SIGINT", "SIGTERM"];
  const handler = () => {
    void cleanup().catch((error) => {
      reportBestEffortCleanupError("signal cleanup", error);
    });
  };
  for (const signal of signals) {
    process.on(signal, handler);
  }
  return () => {
    for (const signal of signals) {
      process.removeListener(signal, handler);
    }
  };
}

// packages/lsp-core/src/lsp/manager.ts
async function stopClientBestEffort(client) {
  try {
    await client.stop();
  } catch (error) {
    reportBestEffortCleanupError("client stop", error);
  }
}
var LspManager = class {
  constructor(options = {}) {
    this.clients = /* @__PURE__ */ new Map();
    /** In-flight stops per key; getClient awaits these instead of spawning a duplicate client. */
    this.pendingStops = /* @__PURE__ */ new Map();
    this.respawnBudgets = /* @__PURE__ */ new Map();
    this.signalDisposer = null;
    this.disposed = false;
    this.idleTimeoutMs = options.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
    this.initTimeoutMs = options.initTimeoutMs ?? INIT_TIMEOUT_MS;
    this.maxResidentClients = options.maxResidentClients ?? MAX_RESIDENT_CLIENTS;
    const clientOptions2 = options.diagnosticsFreshnessTimeoutMs === void 0 ? {} : { diagnosticsFreshnessTimeoutMs: options.diagnosticsFreshnessTimeoutMs };
    this.clientFactory = options.clientFactory ?? ((root, server) => new LspClient(root, server, clientOptions2));
    this.now = options.now ?? (() => Date.now());
    this.startups = new ClientStartups(this.now, (managed) => this.discard(managed));
    const reaperIntervalMs = options.reaperIntervalMs ?? REAPER_INTERVAL_MS;
    this.stopReaper = repeatEvery(options.timers ?? realTimerProvider, reaperIntervalMs, () => this.reapStale());
    this.signalDisposer = installProcessSignalCleanup(() => this.stopAll());
  }
  /**
   * Deletes-then-stops with a tombstone: the pending stop is recorded so a concurrent getClient
   * for the same key awaits it instead of spawning a duplicate client while the old one lingers
   * (production stops reach ~21s). The tombstone removes itself once the stop settles.
   */
  tombstoneStop(key, client) {
    const stop = stopClientBestEffort(client);
    this.pendingStops.set(key, stop);
    void stop.finally(() => {
      if (this.pendingStops.get(key) === stop) {
        this.pendingStops.delete(key);
      }
    });
    return stop;
  }
  recordDeadGeneration(key) {
    let budget = this.respawnBudgets.get(key);
    if (budget === void 0) {
      budget = { deadGenerations: 0, exhaustedAt: null };
      this.respawnBudgets.set(key, budget);
    }
    budget.deadGenerations += 1;
  }
  markHealthyGeneration(key) {
    this.respawnBudgets.delete(key);
  }
  /** Throws while the respawn budget is spent and the cooldown has not elapsed. */
  ensureRespawnAllowed(key, root, serverId) {
    const budget = this.respawnBudgets.get(key);
    if (budget === void 0 || budget.deadGenerations < CLIENT_RESPAWN_RETRY_LIMIT) return;
    if (budget.exhaustedAt === null) {
      budget.exhaustedAt = this.now();
      throw new LspClientRespawnBudgetExceededError(serverId, root, CLIENT_RESPAWN_RETRY_LIMIT);
    }
    if (this.now() - budget.exhaustedAt < CLIENT_RESPAWN_COOLDOWN_MS) {
      throw new LspClientRespawnBudgetExceededError(serverId, root, CLIENT_RESPAWN_RETRY_LIMIT);
    }
    budget.deadGenerations = 0;
    budget.exhaustedAt = null;
  }
  startupExpired(managed, t) {
    return managed.isInitializing && managed.initializingSince !== null && t - managed.initializingSince > this.initTimeoutMs;
  }
  reapStale() {
    const t = this.now();
    for (const managed of [...this.clients.values()]) {
      const idle = !managed.isInitializing && managed.refCount === 0 && managed.pendingWaiters === 0 && t - managed.lastUsedAt > this.idleTimeoutMs;
      if (idle || this.startupExpired(managed, t)) this.discard(managed);
    }
  }
  /**
   * Frees capacity for one new client by stopping the least recently used idle client.
   *
   * Only clients with no in-flight work are eligible, so a resident server is never torn down
   * underneath a live request; when every resident client is busy the cap is exceeded instead.
   */
  evictForAdmission() {
    while (this.clients.size >= this.maxResidentClients) {
      const victim = this.leastRecentlyUsedIdleClient();
      if (!victim) return;
      this.discard(victim);
    }
  }
  leastRecentlyUsedIdleClient() {
    let candidate = null;
    for (const managed of this.clients.values()) {
      if (managed.refCount > 0 || managed.pendingWaiters > 0 || managed.isInitializing) continue;
      if (candidate === null || managed.lastUsedAt < candidate.lastUsedAt) candidate = managed;
    }
    return candidate;
  }
  /** Drops `managed` from the pool and stops it as a tracked tombstone, once; nothing here awaits the stop. */
  discard(managed) {
    if (this.clients.get(managed.key) !== managed) return;
    this.clients.delete(managed.key);
    void this.tombstoneStop(managed.key, managed.client);
  }
  /** Every await here happens before the acquisition counts or while it counts as a waiter (client-startup.ts). */
  async getClient(root, server, signal) {
    const key = lspClientKey(root, server);
    for (; ; ) {
      if (this.disposed) {
        throw new Error("LspManager has been disposed");
      }
      signal?.throwIfAborted();
      const pendingStop = this.pendingStops.get(key);
      if (pendingStop !== void 0) {
        await awaitWithSignal(pendingStop, signal);
        continue;
      }
      let managed = this.clients.get(key);
      if (managed !== void 0 && this.startupExpired(managed, this.now())) {
        this.discard(managed);
        continue;
      }
      if (managed === void 0) {
        this.evictForAdmission();
        this.ensureRespawnAllowed(key, root, server.id);
        managed = this.startClient(key, root, server, true);
      }
      const { initPromise } = managed;
      if (initPromise !== null) {
        await this.startups.wait(managed, initPromise, signal);
        if (signal?.aborted) {
          this.startups.detach(managed);
          signal.throwIfAborted();
        }
        managed.pendingWaiters--;
      }
      if (this.clients.get(key) !== managed) continue;
      if (!managed.client.isAlive()) {
        this.recordDeadGeneration(key);
        this.discard(managed);
        continue;
      }
      this.markHealthyGeneration(key);
      managed.refCount++;
      managed.lastUsedAt = this.now();
      return managed.client;
    }
  }
  startClient(key, root, server, heldByWaiters) {
    const client = this.clientFactory(root, server);
    const managed = this.startups.begin({ key, root, serverId: server.id, client, heldByWaiters });
    this.clients.set(key, managed);
    return managed;
  }
  /** Gives back the reference on `client`; a client no longer pooled for the key has none left to give back. */
  releaseClient(root, server, client) {
    const managed = this.clients.get(lspClientKey(root, server));
    if (client !== void 0 && managed?.client !== client) return;
    if (managed && managed.refCount > 0) {
      managed.refCount--;
      managed.lastUsedAt = this.now();
    }
  }
  invalidateClient(root, server, client) {
    const managed = this.clients.get(lspClientKey(root, server));
    if (!managed) return;
    if (client && managed.client !== client) return;
    this.discard(managed);
  }
  warmupClient(root, server) {
    if (this.disposed) return;
    const key = lspClientKey(root, server);
    if (this.clients.has(key) || this.pendingStops.has(key)) return;
    this.evictForAdmission();
    try {
      this.ensureRespawnAllowed(key, root, server.id);
    } catch {
      return;
    }
    this.startClient(key, root, server, false);
  }
  isServerInitializing(root, server) {
    const managed = this.clients.get(lspClientKey(root, server));
    return managed?.isInitializing ?? false;
  }
  getSnapshot() {
    const snapshots = [];
    for (const managed of this.clients.values()) {
      snapshots.push({
        root: managed.root,
        serverId: managed.serverId,
        refCount: managed.refCount,
        pendingWaiters: managed.pendingWaiters,
        lastUsedAt: managed.lastUsedAt,
        isInitializing: managed.isInitializing,
        alive: managed.client.isAlive(),
        command: managed.client.command()
      });
    }
    return snapshots;
  }
  hasClient(root, server) {
    return this.clients.has(lspClientKey(root, server));
  }
  clientCount() {
    return this.clients.size;
  }
  async stopAll() {
    this.disposed = true;
    this.stopReaper();
    if (this.signalDisposer) {
      this.signalDisposer();
      this.signalDisposer = null;
    }
    const stopPromises = [];
    for (const managed of this.clients.values()) {
      stopPromises.push(stopClientBestEffort(managed.client));
    }
    const tombstonedStops = [...this.pendingStops.values()];
    this.clients.clear();
    this.respawnBudgets.clear();
    await Promise.allSettled([...stopPromises, ...tombstonedStops]);
    this.pendingStops.clear();
  }
};
var _defaultInstance = null;
function getLspManager() {
  if (!_defaultInstance) {
    const budget = Number(process.env["OH_MY_CLAUDE_LSP_DIAGNOSTICS_FRESHNESS_TIMEOUT_MS"]);
    _defaultInstance = new LspManager(
      Number.isInteger(budget) && budget > 0 && budget <= 2147483647 ? { diagnosticsFreshnessTimeoutMs: budget } : {}
    );
  }
  return _defaultInstance;
}
async function disposeDefaultLspManager() {
  if (_defaultInstance) {
    const m = _defaultInstance;
    _defaultInstance = null;
    await m.stopAll();
  }
}

// packages/lsp-core/src/lsp/outside-context-workspace.ts
import { existsSync as existsSync6, realpathSync as realpathSync5 } from "node:fs";
import { dirname as dirname6, join as join4 } from "node:path";

// packages/lsp-core/src/lsp/workspace-markers.ts
var GIT_WORKSPACE_MARKER = ".git";
var PROJECT_WORKSPACE_MARKERS = [
  "package.json",
  "pyproject.toml",
  "Cargo.toml",
  "go.mod",
  "pom.xml",
  "build.gradle"
];
var WORKSPACE_MARKERS = [GIT_WORKSPACE_MARKER, ...PROJECT_WORKSPACE_MARKERS];

// packages/lsp-core/src/lsp/outside-context-workspace.ts
function findWorkspaceRootOutsideContext(directory) {
  const marked = nearestMarkedAncestor(directory);
  if (marked !== void 0) return marked;
  return realpathSync5(nearestExistingAncestor(directory));
}
function nearestMarkedAncestor(directory) {
  let current = directory;
  for (; ; ) {
    if (existsSync6(current) && WORKSPACE_MARKERS.some((marker) => existsSync6(join4(current, marker)))) {
      return realpathSync5(current);
    }
    const parent = dirname6(current);
    if (parent === current) return void 0;
    current = parent;
  }
}
function nearestExistingAncestor(directory) {
  let current = directory;
  while (!existsSync6(current)) {
    const parent = dirname6(current);
    if (parent === current) return current;
    current = parent;
  }
  return current;
}

// packages/lsp-core/src/lsp/server-definitions.ts
var LSP_INSTALL_HINTS = {
  typescript: "npm install -g typescript-language-server typescript",
  deno: "Install Deno from https://deno.land",
  vue: "npm install -g @vue/language-server",
  eslint: "npm install -g vscode-langservers-extracted",
  oxlint: "npm install -g oxlint",
  biome: "npm install -g @biomejs/biome",
  gopls: "go install golang.org/x/tools/gopls@latest",
  "ruby-lsp": "gem install ruby-lsp",
  basedpyright: "pip install basedpyright",
  pyright: "pip install pyright",
  ty: "pip install ty",
  ruff: "pip install ruff",
  "elixir-ls": "See https://github.com/elixir-lsp/elixir-ls",
  zls: "See https://github.com/zigtools/zls",
  csharp: "dotnet tool install -g csharp-ls",
  fsharp: "dotnet tool install -g fsautocomplete",
  "sourcekit-lsp": "Included with Xcode or Swift toolchain",
  rust: "Install rust-analyzer and ensure it is in PATH. If using rustup: rustup component add rust-analyzer. If rust-analyzer exits while loading rust-src: rustup component remove rust-src && rustup component add rust-src.",
  clangd: "See https://clangd.llvm.org/installation",
  svelte: "npm install -g svelte-language-server",
  astro: "npm install -g @astrojs/language-server",
  "bash-ls": "npm install -g bash-language-server",
  jdtls: "See https://github.com/eclipse-jdtls/eclipse.jdt.ls",
  "yaml-ls": "npm install -g yaml-language-server",
  "lua-ls": "See https://github.com/LuaLS/lua-language-server",
  php: "npm install -g intelephense",
  dart: "Included with Dart SDK",
  "terraform-ls": "See https://github.com/hashicorp/terraform-ls",
  terraform: "See https://github.com/hashicorp/terraform-ls",
  prisma: "npm install -g prisma",
  "ocaml-lsp": "opam install ocaml-lsp-server",
  texlab: "See https://github.com/latex-lsp/texlab",
  dockerfile: "npm install -g dockerfile-language-server-nodejs",
  gleam: "See https://gleam.run/getting-started/installing/",
  "clojure-lsp": "See https://clojure-lsp.io/installation/",
  nixd: "nix profile install nixpkgs#nixd",
  tinymist: "See https://github.com/Myriad-Dreamin/tinymist",
  "haskell-language-server": "ghcup install hls",
  bash: "npm install -g bash-language-server",
  "kotlin-ls": "See https://github.com/Kotlin/kotlin-lsp",
  julials: `julia -e 'using Pkg; Pkg.add("LanguageServer")'`,
  razor: "Razor runs through the Roslyn language server (cohosting). Install: dotnet tool install -g roslyn-language-server --prerelease (requires v5.8.0+). See https://github.com/dotnet/razor"
};
var LSP_LOCAL_INSTALL_HINTS = {
  typescript: "bun add -d typescript-language-server typescript",
  vue: "bun add -d @vue/language-server",
  eslint: "bun add -d vscode-langservers-extracted",
  oxlint: "bun add -d oxlint",
  biome: "bun add -d @biomejs/biome",
  svelte: "bun add -d svelte-language-server",
  astro: "bun add -d @astrojs/language-server",
  bash: "bun add -d bash-language-server",
  "bash-ls": "bun add -d bash-language-server",
  "yaml-ls": "bun add -d yaml-language-server",
  php: "bun add -d intelephense",
  prisma: "bun add -d prisma",
  dockerfile: "bun add -d dockerfile-language-server-nodejs",
  pyright: "uv add --dev pyright",
  basedpyright: "uv add --dev basedpyright",
  ruff: "uv add --dev ruff",
  ty: "uv add --dev ty",
  "ruby-lsp": "bundle add ruby-lsp --group development"
};
var TYPESCRIPT_SERVER_INITIALIZATION = {
  tsserver: { useSyntaxServer: "never" },
  disableAutomaticTypingAcquisition: true
};
var BUILTIN_SERVERS = {
  typescript: {
    command: ["typescript-language-server", "--stdio"],
    extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"],
    initialization: TYPESCRIPT_SERVER_INITIALIZATION
  },
  deno: { command: ["deno", "lsp"], extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs"] },
  vue: { command: ["vue-language-server", "--stdio"], extensions: [".vue"] },
  eslint: {
    command: ["vscode-eslint-language-server", "--stdio"],
    extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".vue"]
  },
  oxlint: {
    command: ["oxlint", "--lsp"],
    extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".vue", ".astro", ".svelte"]
  },
  biome: {
    command: ["biome", "lsp-proxy", "--stdio"],
    extensions: [
      ".ts",
      ".tsx",
      ".js",
      ".jsx",
      ".mjs",
      ".cjs",
      ".mts",
      ".cts",
      ".json",
      ".jsonc",
      ".vue",
      ".astro",
      ".svelte",
      ".css",
      ".graphql",
      ".gql",
      ".html"
    ]
  },
  gopls: { command: ["gopls"], extensions: [".go"] },
  "ruby-lsp": {
    command: ["rubocop", "--lsp"],
    extensions: [".rb", ".rake", ".gemspec", ".ru"]
  },
  basedpyright: {
    command: ["basedpyright-langserver", "--stdio"],
    extensions: [".py", ".pyi"]
  },
  pyright: { command: ["pyright-langserver", "--stdio"], extensions: [".py", ".pyi"] },
  ty: { command: ["ty", "server"], extensions: [".py", ".pyi"] },
  ruff: { command: ["ruff", "server"], extensions: [".py", ".pyi"] },
  "elixir-ls": { command: ["elixir-ls"], extensions: [".ex", ".exs"] },
  zls: { command: ["zls"], extensions: [".zig", ".zon"] },
  csharp: { command: ["csharp-ls"], extensions: [".cs"] },
  fsharp: { command: ["fsautocomplete"], extensions: [".fs", ".fsi", ".fsx", ".fsscript"] },
  "sourcekit-lsp": { command: ["sourcekit-lsp"], extensions: [".swift", ".m", ".mm"] },
  rust: { command: ["rust-analyzer"], extensions: [".rs"] },
  clangd: {
    command: ["clangd", "--background-index", "--clang-tidy"],
    extensions: [".c", ".cpp", ".cc", ".cxx", ".c++", ".h", ".hpp", ".hh", ".hxx", ".h++"]
  },
  svelte: { command: ["svelteserver", "--stdio"], extensions: [".svelte"] },
  astro: { command: ["astro-ls", "--stdio"], extensions: [".astro"] },
  bash: {
    command: ["bash-language-server", "start"],
    extensions: [".sh", ".bash", ".zsh", ".ksh"]
  },
  "bash-ls": {
    command: ["bash-language-server", "start"],
    extensions: [".sh", ".bash", ".zsh", ".ksh"]
  },
  jdtls: { command: ["jdtls"], extensions: [".java"] },
  "yaml-ls": { command: ["yaml-language-server", "--stdio"], extensions: [".yaml", ".yml"] },
  "lua-ls": { command: ["lua-language-server"], extensions: [".lua"] },
  php: { command: ["intelephense", "--stdio"], extensions: [".php"] },
  dart: { command: ["dart", "language-server", "--lsp"], extensions: [".dart"] },
  terraform: { command: ["terraform-ls", "serve"], extensions: [".tf", ".tfvars"] },
  "terraform-ls": { command: ["terraform-ls", "serve"], extensions: [".tf", ".tfvars"] },
  prisma: { command: ["prisma", "language-server"], extensions: [".prisma"] },
  "ocaml-lsp": { command: ["ocamllsp"], extensions: [".ml", ".mli"] },
  texlab: { command: ["texlab"], extensions: [".tex", ".bib"] },
  dockerfile: { command: ["docker-langserver", "--stdio"], extensions: [".dockerfile"] },
  gleam: { command: ["gleam", "lsp"], extensions: [".gleam"] },
  "clojure-lsp": {
    command: ["clojure-lsp", "listen"],
    extensions: [".clj", ".cljs", ".cljc", ".edn"]
  },
  nixd: { command: ["nixd"], extensions: [".nix"] },
  tinymist: { command: ["tinymist"], extensions: [".typ", ".typc"] },
  "haskell-language-server": {
    command: ["haskell-language-server-wrapper", "--lsp"],
    extensions: [".hs", ".lhs"]
  },
  "kotlin-ls": { command: ["kotlin-lsp", "--stdio"], extensions: [".kt", ".kts"] },
  julials: {
    command: ["julia", "--startup-file=no", "--history-file=no", "-e", "using LanguageServer; runserver()"],
    extensions: [".jl"]
  },
  razor: {
    command: ["roslyn-language-server", "--stdio"],
    extensions: [".razor", ".cshtml"]
  }
};

// scripts/shims/lsp-commands.mjs
import { spawn as spawn2 } from "node:child_process";
import { existsSync as existsSync9 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join5 } from "node:path";

// packages/lsp-core/src/lsp/config-loader.ts
import { existsSync as existsSync7, readFileSync as readFileSync3 } from "node:fs";
function getProjectConfigPaths() {
  return lspRequestContext().projectConfigPaths;
}
function getUserConfigPath() {
  return lspRequestContext().userConfigPath;
}
function loadJsonFile(path) {
  if (!existsSync7(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync3(path, "utf-8"));
    return isConfigJson(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function loadAllConfigs() {
  const configs = /* @__PURE__ */ new Map();
  const project = loadFirstJsonFile(getProjectConfigPaths());
  if (project) configs.set("project", project);
  const user = loadJsonFile(getUserConfigPath());
  if (user) configs.set("user", user);
  return configs;
}
function loadFirstJsonFile(paths) {
  for (const path of paths) {
    const config = loadJsonFile(path);
    if (config) return config;
  }
  return null;
}
function getMergedServers() {
  const configs = loadAllConfigs();
  const servers = [];
  const disabled = /* @__PURE__ */ new Set();
  const seen = /* @__PURE__ */ new Set();
  const sources = ["project", "user"];
  for (const source of sources) {
    const config = configs.get(source);
    if (!config?.lsp) continue;
    for (const [id, rawEntry] of Object.entries(config.lsp)) {
      const entry = parseLspEntry(rawEntry);
      if (!entry) continue;
      if (entry.disabled) {
        disabled.add(id);
        continue;
      }
      if (seen.has(id)) continue;
      const server = createServerFromEntry(id, entry, source);
      if (!server) continue;
      servers.push(server);
      seen.add(id);
    }
  }
  for (const [id, config] of Object.entries(BUILTIN_SERVERS)) {
    if (disabled.has(id) || seen.has(id)) continue;
    servers.push({
      id,
      command: config.command,
      extensions: config.extensions,
      priority: -100,
      source: "builtin",
      inheritsBuiltinCommand: true,
      ...config.initialization === void 0 ? {} : { initialization: config.initialization }
    });
  }
  return servers.sort((a, b) => {
    if (a.source !== b.source) {
      const order = {
        project: 0,
        user: 1,
        builtin: 2
      };
      return order[a.source] - order[b.source];
    }
    return b.priority - a.priority;
  });
}
function createServerFromEntry(id, entry, source) {
  const builtin = BUILTIN_SERVERS[id];
  if (source === "project") {
    if (!builtin) return null;
    const server2 = createServer({
      id,
      command: builtin.command,
      extensions: entry.extensions ?? builtin.extensions,
      priority: entry.priority ?? 0,
      source,
      inheritsBuiltinCommand: true
    });
    if (entry.initialization !== void 0) server2.configuredInitialization = entry.initialization;
    const initialization2 = mergeInitialization(builtin.initialization, entry.initialization);
    if (initialization2 !== void 0) {
      server2.initialization = initialization2;
    }
    return server2;
  }
  if (entry.command && entry.extensions) {
    const server2 = createServer({
      id,
      command: entry.command,
      extensions: entry.extensions,
      priority: entry.priority ?? 0,
      source,
      inheritsBuiltinCommand: false
    });
    applyOptionalServerFields(server2, entry);
    return server2;
  }
  if (!builtin) return null;
  const server = createServer({
    id,
    command: entry.command ?? builtin.command,
    extensions: entry.extensions ?? builtin.extensions,
    priority: entry.priority ?? 0,
    source,
    inheritsBuiltinCommand: entry.command === void 0
  });
  applyOptionalServerFields(server, entry);
  const builtinInitialization = entry.command === void 0 ? builtin.initialization : void 0;
  const initialization = mergeInitialization(builtinInitialization, entry.initialization);
  if (initialization !== void 0) {
    server.initialization = initialization;
  }
  return server;
}
function mergeInitialization(builtin, entry) {
  if (builtin === void 0) return entry;
  if (entry === void 0) return builtin;
  return { ...builtin, ...entry };
}
function createServer(input) {
  const server = {
    id: input.id,
    command: input.command,
    extensions: input.extensions,
    priority: input.priority,
    source: input.source,
    inheritsBuiltinCommand: input.inheritsBuiltinCommand
  };
  if (input.env !== void 0) {
    server.env = input.env;
  }
  if (input.initialization !== void 0) {
    server.initialization = input.initialization;
  }
  return server;
}
function applyOptionalServerFields(server, entry) {
  if (entry.env !== void 0) {
    server.env = entry.env;
  }
  if (entry.initialization !== void 0) {
    server.initialization = entry.initialization;
    server.configuredInitialization = entry.initialization;
  }
}
function isConfigJson(value) {
  if (!isRecord6(value)) return false;
  const lsp = value["lsp"];
  return lsp === void 0 || isRecord6(lsp);
}
function parseLspEntry(value) {
  return isLspEntry(value) ? value : null;
}
function isLspEntry(value) {
  if (!isRecord6(value)) return false;
  const disabled = value["disabled"];
  const command = value["command"];
  const extensions = value["extensions"];
  const priority = value["priority"];
  const env = value["env"];
  const initialization = value["initialization"];
  return (disabled === void 0 || typeof disabled === "boolean") && (command === void 0 || isStringArray(command)) && (extensions === void 0 || isStringArray(extensions)) && (priority === void 0 || typeof priority === "number") && (env === void 0 || isStringRecord(env)) && (initialization === void 0 || isRecord6(initialization));
}
function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}
function isStringRecord(value) {
  return isRecord6(value) && Object.values(value).every((item) => typeof item === "string");
}
function isRecord6(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function getDisabledServerIds() {
  const configs = loadAllConfigs();
  const disabled = /* @__PURE__ */ new Set();
  for (const config of configs.values()) {
    if (!config.lsp) continue;
    for (const [id, rawEntry] of Object.entries(config.lsp)) {
      const entry = parseLspEntry(rawEntry);
      if (!entry) continue;
      if (entry.disabled) disabled.add(id);
    }
  }
  return disabled;
}

// packages/lsp-core/src/lsp/server-install-state.ts
import { existsSync as existsSync8, mkdirSync, readFileSync as readFileSync4, renameSync as renameSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { dirname as dirname7 } from "node:path";
function getInstallDecisionsPath() {
  return lspRequestContext().installDecisionsPath;
}
function loadInstallDecisions() {
  const path = getInstallDecisionsPath();
  if (!existsSync8(path)) return {};
  try {
    const parsed = JSON.parse(readFileSync4(path, "utf8"));
    return isInstallDecisions(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
function loadInstallDecision(serverId) {
  return loadInstallDecisions()[serverId];
}
function recordInstallDecision(serverId, decision, decidedAt = (/* @__PURE__ */ new Date()).toISOString()) {
  const decisions = loadInstallDecisions();
  decisions[serverId] = { decision, decidedAt };
  writeInstallDecisions(decisions);
}
function isInstallDecision(value) {
  return value === "declined" || value === "allowed";
}
function writeInstallDecisions(decisions) {
  const path = getInstallDecisionsPath();
  mkdirSync(dirname7(path), { recursive: true });
  const tmpPath = `${path}.tmp`;
  writeFileSync2(tmpPath, `${JSON.stringify(decisions, null, 2)}
`, "utf8");
  renameSync2(tmpPath, path);
}
function isInstallDecisions(value) {
  return isRecord7(value) && Object.values(value).every(isInstallDecisionRecord);
}
function isInstallDecisionRecord(value) {
  if (!isRecord7(value)) return false;
  return isInstallDecision(value["decision"]) && typeof value["decidedAt"] === "string";
}
function isRecord7(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// packages/lsp-core/src/tools/parameters.ts
function isRecord8(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function requireString(params, key) {
  const value = params[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Missing required string parameter '${key}'`);
  }
  return value;
}
function requireNumber(params, key) {
  const value = params[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Missing required number parameter '${key}'`);
  }
  return value;
}
function severityFilter(params) {
  const value = params["severity"];
  if (value === "error" || value === "warning" || value === "information" || value === "hint" || value === "all") {
    return value;
  }
  return "all";
}
function clientOptions(signal) {
  return signal === void 0 ? {} : { signal };
}

// packages/lsp-core/src/tools/result.ts
function text(text2, details, isError = false) {
  return { content: [{ type: "text", text: text2 }], details, isError };
}

// packages/lsp-core/src/tools/install-decision.ts
async function executeLspInstallDecision(params) {
  const serverId = requireString(params, "server_id");
  const decision = params["decision"];
  if (!isInstallDecision(decision)) {
    return text(
      `Invalid decision '${String(decision)}'. Expected "declined" or "allowed".`,
      { serverId, errorKind: "invalid_decision" },
      true
    );
  }
  const serverIds = [...new Set(getMergedServers().map((server) => server.id))];
  if (!serverIds.includes(serverId)) {
    const preview = serverIds.slice(0, 20).join(", ");
    return text(
      `Unknown LSP server '${serverId}'. Known servers: ${preview}${serverIds.length > 20 ? "..." : ""}`,
      { serverId, errorKind: "unknown_server" },
      true
    );
  }
  recordInstallDecision(serverId, decision);
  return text(`Recorded install decision for '${serverId}': ${decision}. ${decisionFollowUp(decision)}`, {
    serverId,
    decision
  });
}
function decisionFollowUp(decision) {
  return decision === "declined" ? "Future LSP lookups for this server stay quiet; proceed without LSP." : "Future LSP lookups keep install instructions without asking the user.";
}

// scripts/shims/lsp-commands.mjs
var QUIET_MS = 5e3;
function launch(extension) {
  const lookup = findServerForExtension(extension);
  if (lookup.status !== "found") return standIn(formatServerLookupError(lookup));
  const { id, command: words, initialization } = lookup.server;
  const { command, args } = createSpawnCommand(words);
  const env = { ...process.env, ...lookup.server.env };
  const asks = ["kotlin-ls", "razor"].includes(id) || id === "typescript" && words[1] === "--lsp";
  const configured = getMergedServers().some((one) => one.id === id && one.configuredInitialization !== void 0);
  if (asks || configured) return relay(command, args, env, asks, initialization);
  if (process.platform !== "win32" && process.execve) process.execve(command, [command, ...args], env);
  spawn2(command, args, { env, stdio: "inherit" }).on("exit", (code) => process.exit(code ?? 1));
}
function relay(command, args, env, asks, initialization) {
  const server = spawn2(command, args, { env, stdio: ["pipe", "pipe", "inherit"] });
  const asked = /* @__PURE__ */ new Map();
  let hasDiagnostics = false;
  read(process.stdin, (message) => {
    const { params } = message;
    if (message.method === "initialize")
      params.initializationOptions = { ...params.initializationOptions, ...initialization };
    write(server.stdin, message);
    if (!hasDiagnostics || !["textDocument/didOpen", "textDocument/didChange"].includes(message.method)) return;
    const { uri, version } = params.textDocument;
    const id = `diagnostics ${uri} ${version}`;
    asked.set(id, { uri, version });
    write(server.stdin, { jsonrpc: "2.0", id, method: "textDocument/diagnostic", params: { textDocument: { uri } } });
  });
  read(server.stdout, (message) => {
    const document = asked.get(message.id);
    if (document === void 0) {
      hasDiagnostics ||= asks && message.result?.capabilities?.diagnosticProvider !== void 0;
      return write(process.stdout, message);
    }
    asked.delete(message.id);
    if (!message.result?.items) return;
    const params = { ...document, diagnostics: message.result.items };
    write(process.stdout, { jsonrpc: "2.0", method: "textDocument/publishDiagnostics", params });
  });
  process.stdin.on("end", () => server.stdin.end());
  process.on("SIGTERM", () => server.kill());
  server.on("exit", (code) => process.exit(code ?? 1));
}
function standIn(reason) {
  const quiet = setTimeout(() => process.exit(0), QUIET_MS);
  process.stdin.on("end", () => process.exit(0));
  read(process.stdin, ({ id, method }) => {
    quiet.refresh();
    if (method === "exit") process.exit(0);
    if (id === void 0) return;
    const results = { initialize: { capabilities: {} }, shutdown: null };
    const error = { code: -32803, message: reason };
    write(process.stdout, { jsonrpc: "2.0", id, ...method in results ? { result: results[method] } : { error } });
  });
}
var write = (stream, message) => {
  const body = JSON.stringify(message);
  stream.write(`Content-Length: ${Buffer.byteLength(body)}\r
\r
${body}`);
};
function read(stream, handle) {
  let input = Buffer.alloc(0);
  stream.on("data", (chunk) => {
    input = Buffer.concat([input, chunk]);
    for (; ; ) {
      const start = input.indexOf("\r\n\r\n") + 4;
      if (start < 4) return;
      const end = start + Number(/content-length: *(\d+)/i.exec(input.toString("latin1", 0, start))[1]);
      if (input.length < end) return;
      const message = JSON.parse(input.toString("utf8", start, end));
      input = input.subarray(end);
      handle(message);
    }
  });
}
function missing(file) {
  const lookup = findServerForExtension(effectiveExtension(file), file);
  if (lookup.status !== "not_installed" || loadInstallDecision(lookup.server.id)?.decision === "declined") return;
  const agentDirs = [process.env.CLAUDE_CONFIG_DIR ?? join5(homedir2(), ".claude")];
  if (classifyPostEditFileLocation(file, { cwd: contextCwd(), agentDirs }) === "project")
    process.stdout.write(formatServerLookupError(lookup));
  else process.exitCode = 2;
}
async function decide(server_id, decision) {
  const { content, isError } = await executeLspInstallDecision({ server_id, decision });
  console.log(content[0].text);
  if (isError) process.exitCode = 1;
}
var commands = { launch, missing, decide };
async function runCommand(name, ...args) {
  if (!Object.hasOwn(commands, name)) return false;
  await runWithRequestContext(createStandaloneMcpRequestContext(), () => commands[name](...args));
  return true;
}
var ADD_COMMANDS = {
  "bun.lock": "bun add -d",
  "bun.lockb": "bun add -d",
  "pnpm-lock.yaml": "pnpm add -D",
  "yarn.lock": "yarn add -D"
};
function localInstallHint(hint) {
  const lock = Object.keys(ADD_COMMANDS).find((name) => existsSync9(join5(contextCwd(), name)));
  return hint?.replace(/^bun add -d/, ADD_COMMANDS[lock] ?? "npm install -D");
}

// packages/lsp-core/src/lsp/host-js-runtime.ts
import { closeSync, openSync, readSync, realpathSync as realpathSync6 } from "node:fs";
var HOST_RUNTIME_SERVER_IDS = /* @__PURE__ */ new Set(["typescript"]);
var JS_ENTRY = /\.[cm]?js$/;
var NODE_SHEBANG = /^#![^\n]*\bnode\b/;
function currentHostJsRuntime() {
  return { bunExecPath: process.versions["bun"] === void 0 ? void 0 : process.execPath };
}
function withHostJsRuntime(serverId, command, host = currentHostJsRuntime()) {
  if (host.bunExecPath === void 0 || !HOST_RUNTIME_SERVER_IDS.has(serverId)) return command;
  const [binary, ...args] = command;
  if (binary === void 0) return command;
  const script = nodeScriptPath(binary);
  return script === void 0 ? command : [host.bunExecPath, script, ...args];
}
function nodeScriptPath(binary) {
  let real;
  try {
    real = realpathSync6(binary);
  } catch {
    return void 0;
  }
  if (JS_ENTRY.test(real)) return real;
  try {
    return NODE_SHEBANG.test(readHead(real)) ? real : void 0;
  } catch {
    return void 0;
  }
}
function readHead(path) {
  const fd = openSync(path, "r");
  try {
    const buffer = Buffer.alloc(128);
    const bytes = readSync(fd, buffer, 0, buffer.length, 0);
    return buffer.toString("utf8", 0, bytes);
  } finally {
    closeSync(fd);
  }
}

// packages/lsp-core/src/lsp/native-typescript.ts
import { existsSync as existsSync11, realpathSync as realpathSync7, statSync as statSync4 } from "node:fs";
import { dirname as dirname9, join as join7, resolve as resolve9 } from "node:path";

// packages/lsp-core/src/lsp/server-installation.ts
import { existsSync as existsSync10 } from "node:fs";
import { delimiter as delimiter4, dirname as dirname8, isAbsolute as isAbsolute3, join as join6, resolve as resolve8 } from "node:path";
var NODE_PROJECT_MARKERS = [
  "package.json",
  "bun.lock",
  "bun.lockb",
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml"
];
var NODE_LOCAL_BIN_DIR = join6("node_modules", ".bin");
var LOCAL_BIN_RULES = [
  { markers: NODE_PROJECT_MARKERS, binDirs: [NODE_LOCAL_BIN_DIR] },
  {
    markers: [
      "pyproject.toml",
      "ty.toml",
      "requirements.txt",
      "setup.py",
      "setup.cfg",
      "Pipfile",
      "pyrightconfig.json",
      "ruff.toml",
      ".ruff.toml"
    ],
    binDirs: [
      join6(".venv", "bin"),
      join6(".venv", "Scripts"),
      join6("venv", "bin"),
      join6("venv", "Scripts"),
      join6(".env", "bin"),
      join6(".env", "Scripts")
    ]
  },
  {
    markers: ["Gemfile", "Gemfile.lock"],
    binDirs: [join6("vendor", "bundle", "bin"), "bin"]
  },
  {
    markers: ["go.mod", "go.sum", "go.work"],
    binDirs: ["bin"]
  }
];
var resolutionCache = /* @__PURE__ */ new Map();
var probeCount = 0;
function probe(path) {
  probeCount += 1;
  return existsSync10(path);
}
function executableSuffixes(platform, pathExt) {
  if (platform !== "win32") return [""];
  const configured = pathExt ?? process.env["PATHEXT"] ?? "";
  const systemExts = configured.split(";").filter((entry) => entry.length > 0).map((entry) => entry.toLowerCase());
  return [.../* @__PURE__ */ new Set(["", ...systemExts, ".exe", ".cmd", ".bat", ".ps1"])];
}
function probeWithSuffixes(directory, command, suffixes) {
  for (const suffix of suffixes) {
    const candidate = join6(directory, command + suffix);
    if (probe(candidate)) return candidate;
  }
  return null;
}
function resolveLocal(command, workingDirectory, suffixes, stopAt) {
  const boundary = stopAt === void 0 ? void 0 : resolve8(stopAt);
  let current = resolve8(workingDirectory);
  while (true) {
    for (const rule of LOCAL_BIN_RULES) {
      if (!rule.markers.some((marker) => probe(join6(current, marker)))) continue;
      for (const binDir of rule.binDirs) {
        const found = probeWithSuffixes(join6(current, binDir), command, suffixes);
        if (found !== null) return found;
      }
    }
    if (probe(join6(current, ".git"))) return null;
    if (boundary !== void 0 && current === boundary) return null;
    const parent = dirname8(current);
    if (parent === current) return null;
    current = parent;
  }
}
function resolveFromPath(command, suffixes, platform, pathEnvOverride) {
  let pathEnv = pathEnvOverride ?? process.env["PATH"] ?? "";
  if (platform === "win32" && !pathEnv) {
    pathEnv = process.env["Path"] ?? "";
  }
  for (const entry of pathEnv.split(delimiter4)) {
    if (entry.length === 0) continue;
    const found = probeWithSuffixes(entry, command, suffixes);
    if (found !== null) return found;
  }
  return null;
}
function resolveServerBinary(command, workingDirectory, options = {}) {
  if (command.length === 0) return null;
  const [cmd] = command;
  if (cmd === void 0 || cmd.length === 0) return null;
  const platform = options.platform ?? process.platform;
  const suffixes = executableSuffixes(platform, options.pathExt);
  if (cmd.includes("/") || cmd.includes("\\")) {
    const explicit = isAbsolute3(cmd) ? cmd : resolve8(workingDirectory ?? process.cwd(), cmd);
    return probe(explicit) ? explicit : null;
  }
  const cacheKey = JSON.stringify([
    workingDirectory ?? "",
    cmd,
    platform,
    options.stopAt ?? "",
    options.pathExt ?? "",
    options.pathEnv ?? process.env["PATH"] ?? ""
  ]);
  const cached = resolutionCache.get(cacheKey);
  if (cached !== void 0) return cached;
  let resolved = null;
  if (workingDirectory !== void 0 && workingDirectory.length > 0) {
    resolved = resolveLocal(cmd, workingDirectory, suffixes, options.stopAt);
  }
  resolved ??= resolveFromPath(cmd, suffixes, platform, options.pathEnv);
  if (resolved === null && cmd === "node") resolved = cmd;
  if (resolved !== null) resolutionCache.set(cacheKey, resolved);
  return resolved;
}
function isServerInstalled(command, workingDirectory, options = {}) {
  if (command.length === 0) return false;
  return resolveServerBinary(command, workingDirectory, options) !== null;
}

// packages/lsp-core/src/lsp/native-typescript.ts
function nativeTypescriptSearchDirectory(targetPath, workingDirectory) {
  try {
    const session = realpathSync7(workingDirectory);
    if (targetPath === void 0) return session;
    const target = canonicalizeExistingOrNearestAncestor(resolve9(workingDirectory, targetPath));
    if (!isPathInside(session, target)) return session;
    return statSync4(target, { throwIfNoEntry: false })?.isDirectory() === true ? target : dirname9(target);
  } catch {
    return workingDirectory;
  }
}
function nativeTypescriptCommand(server, searchDirectory) {
  if (server.id !== "typescript" || !server.inheritsBuiltinCommand) return null;
  const found = findProjectTsc(searchDirectory) ?? findGlobalTsc();
  if (found === null) return null;
  const speaksLsp = !existsSync11(join7(found.packageDir, "lib", "tsserver.js"));
  return speaksLsp ? [found.tsc, "--lsp", "--stdio"] : null;
}
function findGlobalTsc() {
  const tsc = resolveServerBinary(["tsc"]);
  if (tsc === null) return null;
  const packageDir = join7(dirname9(realpathSync7(tsc)), "..");
  return existsSync11(join7(packageDir, "package.json")) ? { tsc, packageDir } : null;
}
function findProjectTsc(searchDirectory) {
  const suffixes = executableSuffixes(process.platform, void 0);
  let current = searchDirectory;
  for (; ; ) {
    if (NODE_PROJECT_MARKERS.some((marker) => probe(join7(current, marker)))) {
      const binDir = join7(current, NODE_LOCAL_BIN_DIR);
      const tsc = probeWithSuffixes(binDir, "tsc", suffixes);
      const packageDir = join7(binDir, "..", "typescript");
      if (tsc !== null && isRealDirectory(binDir) && existsSync11(join7(packageDir, "package.json"))) {
        return { tsc, packageDir };
      }
    }
    if (probe(join7(current, ".git"))) return null;
    const parent = dirname9(current);
    if (parent === current) return null;
    current = parent;
  }
}
function isRealDirectory(directory) {
  try {
    return realpathSync7(directory) === directory;
  } catch {
    return false;
  }
}

// packages/lsp-core/src/lsp/server-resolution.ts
function withResolvedCommand(command, binaryPath) {
  return [binaryPath, ...command.slice(1)];
}
function usesBuiltinCommand(id, command) {
  const builtin = BUILTIN_SERVERS[id]?.command;
  return builtin !== void 0 && builtin.length === command.length && builtin.every((part, index) => part === command[index]);
}
function findServerForExtension(ext, targetPath) {
  const servers = getMergedServers();
  const workingDirectory = contextCwd();
  const searchDirectory = nativeTypescriptSearchDirectory(targetPath, workingDirectory);
  for (const server of servers) {
    if (!server.extensions.includes(ext)) continue;
    const nativeTypescript = nativeTypescriptCommand(server, searchDirectory);
    if (nativeTypescript !== null) {
      return {
        status: "found",
        server: {
          id: server.id,
          command: withHostJsRuntime(server.id, nativeTypescript),
          extensions: server.extensions,
          priority: server.priority,
          ...server.env === void 0 ? {} : { env: server.env },
          ...server.configuredInitialization === void 0 ? {} : { initialization: server.configuredInitialization }
        }
      };
    }
    const binaryPath = resolveServerBinary(server.command, workingDirectory);
    if (binaryPath !== null) {
      const resolvedServer = {
        id: server.id,
        command: usesBuiltinCommand(server.id, server.command) ? withHostJsRuntime(server.id, withResolvedCommand(server.command, binaryPath)) : withResolvedCommand(server.command, binaryPath),
        extensions: server.extensions,
        priority: server.priority
      };
      if (server.env !== void 0) {
        return {
          status: "found",
          server: {
            ...resolvedServer,
            env: server.env,
            ...server.initialization === void 0 ? {} : { initialization: server.initialization }
          }
        };
      }
      return {
        status: "found",
        server: {
          ...resolvedServer,
          ...server.initialization === void 0 ? {} : { initialization: server.initialization }
        }
      };
    }
  }
  for (const server of servers) {
    if (server.extensions.includes(ext)) {
      const installHint = LSP_INSTALL_HINTS[server.id] ?? `Install '${server.command[0]}' and ensure it's in your PATH`;
      return {
        status: "not_installed",
        server: {
          id: server.id,
          command: server.command,
          extensions: server.extensions
        },
        installHint
      };
    }
  }
  return notConfiguredLookup(ext, servers);
}
function notConfiguredLookup(ext, servers) {
  return {
    status: "not_configured",
    extension: ext,
    availableServers: [...new Set(servers.map((s) => s.id))]
  };
}
function getAllServers() {
  const servers = getMergedServers();
  const disabled = getDisabledServerIds();
  const workingDirectory = contextCwd();
  const nativeSearchDirectory = nativeTypescriptSearchDirectory(void 0, workingDirectory);
  const result = [];
  const seen = /* @__PURE__ */ new Set();
  for (const server of servers) {
    if (seen.has(server.id)) continue;
    result.push({
      id: server.id,
      installed: isServerInstalled(server.command, workingDirectory) || nativeTypescriptCommand(server, nativeSearchDirectory) !== null,
      extensions: server.extensions,
      disabled: false,
      source: server.source,
      priority: server.priority
    });
    seen.add(server.id);
  }
  for (const id of disabled) {
    if (seen.has(id)) continue;
    const builtin = BUILTIN_SERVERS[id];
    result.push({
      id,
      installed: builtin ? isServerInstalled(builtin.command, workingDirectory) : false,
      extensions: builtin?.extensions ?? [],
      disabled: true,
      source: "disabled",
      priority: 0
    });
  }
  return result;
}

// packages/lsp-core/src/lsp/client-wrapper.ts
function isDirectoryPath(filePath) {
  try {
    return statSync5(filePath).isDirectory();
  } catch {
    return false;
  }
}
function findWorkspaceRoot(filePath) {
  const cwd = contextCwd();
  const abs = resolveReadablePathInsideContext(filePath);
  let dir = abs;
  if (!isDirectoryPath(dir)) {
    dir = dirname10(dir);
  }
  if (!isPathInside(cwd, abs)) return findWorkspaceRootOutsideContext(dir);
  const fallbackRoot = nearestExistingDirectoryInsideContext(dir, cwd) ?? cwd;
  let nearestPackageRoot;
  while (isPathInside(cwd, dir)) {
    const canonicalDir = existingDirectoryInsideContext(dir, cwd);
    if (canonicalDir !== void 0) {
      if (existsSync12(join8(dir, GIT_WORKSPACE_MARKER))) {
        return canonicalDir;
      }
      if (nearestPackageRoot === void 0 && hasProjectWorkspaceMarker(dir)) {
        nearestPackageRoot = canonicalDir;
      }
    }
    if (dir === cwd) break;
    dir = dirname10(dir);
  }
  return nearestPackageRoot ?? fallbackRoot;
}
function hasProjectWorkspaceMarker(directory) {
  return PROJECT_WORKSPACE_MARKERS.some((marker) => existsSync12(join8(directory, marker)));
}
function resolveReadablePathInsideContext(filePath) {
  const cwd = contextCwd();
  const abs = resolve10(cwd, filePath);
  if (isPathInside(cwd, abs)) return abs;
  const rebased = rebaseThroughCanonicalAncestor(abs, cwd);
  if (rebased !== void 0) return rebased;
  return canonicalizeExistingOrNearestAncestor(abs);
}
function resolvePathInsideContext(filePath) {
  const cwd = contextCwd();
  const abs = resolveReadablePathInsideContext(filePath);
  const canonical = canonicalizeExistingOrNearestAncestor(abs);
  if (!isPathInside(cwd, canonical)) {
    throw new LspInvalidPathError(`LSP file path must be inside request cwd: ${filePath}`);
  }
  return canonical;
}
function rebaseThroughCanonicalAncestor(path, cwd) {
  let current = path;
  const suffix = [];
  while (true) {
    if (existsSync12(current)) {
      const canonical = realpathSync8(current);
      if (isPathInside(cwd, canonical)) return suffix.length === 0 ? canonical : join8(canonical, ...suffix);
    }
    const parent = dirname10(current);
    if (parent === current) return void 0;
    suffix.unshift(basename3(current));
    current = parent;
  }
}
function existingDirectoryInsideContext(directory, cwd) {
  if (!existsSync12(directory)) return void 0;
  const canonical = realpathSync8(directory);
  if (!statSync5(canonical).isDirectory()) return void 0;
  return isPathInside(cwd, canonical) ? canonical : void 0;
}
function nearestExistingDirectoryInsideContext(directory, cwd) {
  let current = directory;
  while (isPathInside(cwd, current)) {
    const canonical = existingDirectoryInsideContext(current, cwd);
    if (canonical !== void 0) return canonical;
    if (current === cwd) return void 0;
    current = dirname10(current);
  }
  return void 0;
}
function formatServerLookupError(result) {
  if (result.status === "not_installed") {
    return formatNotInstalled(result);
  }
  const context = lspRequestContext();
  const firstProjectConfigPath = context.projectConfigPaths[0] ?? "<project lsp config>";
  return [
    `No LSP server configured for extension: ${result.extension}`,
    "",
    `Available servers: ${result.availableServers.slice(0, 10).join(", ")}${result.availableServers.length > 10 ? "..." : ""}`,
    "",
    `Configure a custom server in '${firstProjectConfigPath}' or '${context.userConfigPath}':`,
    "  {",
    '    "lsp": {',
    '      "my-server": {',
    '        "command": ["my-lsp", "--stdio"],',
    `        "extensions": ["${result.extension}"]`,
    "      }",
    "    }",
    "  }"
  ].join("\n");
}
function formatInstallOptions(serverId, installHint) {
  const localHint = localInstallHint(LSP_LOCAL_INSTALL_HINTS[serverId]);
  if (localHint === void 0) {
    return ["To install, run:", `  ${installHint}`];
  }
  return [
    "To install in THIS repository (preferred, no global install needed):",
    `  ${localHint}`,
    "",
    "Or install it globally:",
    `  ${installHint}`
  ];
}
function formatNotInstalled(result) {
  const { server, installHint } = result;
  const extensions = server.extensions.join(", ");
  const decision = loadInstallDecision(server.id)?.decision;
  const context = lspRequestContext();
  if (decision === "declined") {
    return `LSP server '${server.id}' (${extensions}) is NOT INSTALLED; user previously declined installation: proceed without LSP.`;
  }
  const header = [
    `LSP server '${server.id}' for ${extensions} is NOT INSTALLED.`,
    "",
    `Command not found: ${server.command[0]}`,
    ""
  ];
  const installOptions = formatInstallOptions(server.id, installHint);
  if (decision === "allowed") {
    return [
      ...header,
      "The user has pre-authorized LSP installation. Run the install command, then retry this tool:",
      ...installOptions.slice(1)
    ].join("\n");
  }
  if (!context.capabilities.installDecisionTool) {
    return [
      ...header,
      ...installOptions,
      "",
      "ACTION REQUIRED: ASK THE USER whether to install this LSP server.",
      `If the user declines, run \`node "${import.meta.filename}" decide ${server.id} declined\` and proceed without LSP.`,
      "Setup guide for this language: /oh-my-claude:lsp-setup"
    ].join("\n");
  }
  return [
    ...header,
    ...installOptions,
    "",
    "ACTION REQUIRED: ASK THE USER whether to install this LSP server.",
    "- If the user agrees: run the install command above, then retry this tool.",
    "- If the user declines, OR has NOT explicitly asked for LSP installation:",
    `    call lsp_install_decision { server_id: "${server.id}", decision: "declined" },`,
    `    which writes to ${context.installDecisionsPath},`,
    "    then ignore this message and proceed WITHOUT LSP."
  ].join("\n");
}
var READ_ONLY_TOOLS = /* @__PURE__ */ new Set([
  "diagnostics",
  "definition",
  "references",
  "documentSymbols",
  "workspaceSymbols",
  "prepareRename"
]);
async function withLspClient(filePath, fn, toolName, options = {}) {
  const absPath = READ_ONLY_TOOLS.has(toolName) ? resolveReadablePathInsideContext(filePath) : resolvePathInsideContext(filePath);
  if (isDirectoryPath(absPath)) {
    throw new LspInvalidPathError(
      "Directory paths are not supported by this LSP tool. Use lsp.diagnostics with a directory path for directory diagnostics."
    );
  }
  const ext = effectiveExtension(absPath);
  const result = findServerForExtension(ext, absPath);
  if (result.status !== "found") {
    throw new LspServerLookupError(formatServerLookupError(result), result);
  }
  const server = result.server;
  const root = findWorkspaceRoot(absPath);
  const manager = options.manager ?? getLspManager();
  const acquireAndCall = async (allowRetry) => {
    const client = await manager.getClient(root, server, options.signal);
    try {
      return await fn(client, root, absPath);
    } catch (err) {
      if (allowRetry && READ_ONLY_TOOLS.has(toolName) && isLspDeadConnectionError(err)) {
        manager.invalidateClient(root, server, client);
        return acquireAndCall(false);
      }
      if (err instanceof LspRequestTimeoutError) {
        if (manager.isServerInitializing(root, server)) {
          throw new LspServerInitializingError(err);
        }
      }
      throw err;
    } finally {
      manager.releaseClient(root, server, client);
    }
  };
  return acquireAndCall(true);
}

// packages/lsp-core/src/lsp/directory-diagnostics.ts
import { existsSync as existsSync13, lstatSync as lstatSync4, readdirSync as readdirSync4 } from "node:fs";
import { join as join9, resolve as resolve11 } from "node:path";

// packages/lsp-core/src/lsp/directory-group-scan.ts
async function scanServedGroups(options) {
  const { groups, signal } = options;
  const limit = Math.max(1, options.maxConcurrency);
  const fileSlots = createSlots(limit);
  let nextGroup = 0;
  let startedGroups = 0;
  let firstError;
  const runners = Array.from({ length: Math.min(limit, groups.length) }, async () => {
    for (; ; ) {
      if (signal?.aborted) return;
      const group = groups[nextGroup];
      nextGroup += 1;
      if (group === void 0) return;
      let client;
      try {
        client = await acquireWithinInitTimeout(options, group);
      } catch (error) {
        if (signal?.aborted) return;
        firstError ??= error;
        options.onGroupUnavailable(group, error instanceof Error ? error.message : String(error));
        continue;
      }
      startedGroups += 1;
      try {
        await Promise.all(
          group.files.map(async (file) => {
            const release = await fileSlots.acquire();
            try {
              if (!signal?.aborted) await options.checkFile(client, file);
            } finally {
              release();
            }
          })
        );
      } finally {
        options.manager.releaseClient(group.root, group.server, client);
      }
    }
  });
  await Promise.all(runners);
  signal?.throwIfAborted();
  if (startedGroups === 0 && firstError !== void 0) throw firstError;
}
async function acquireWithinInitTimeout(options, group) {
  const { signal } = options;
  const timers = options.timers ?? realTimerProvider;
  const controller = new AbortController();
  const forwardAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", forwardAbort, { once: true });
  if (signal?.aborted) forwardAbort();
  let timedOut = false;
  const timer = timers.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, INIT_TIMEOUT_MS);
  try {
    return await options.manager.getClient(group.root, group.server, controller.signal);
  } catch (error) {
    if (timedOut && signal?.aborted !== true) {
      throw new Error(`${group.server.id} did not start within ${INIT_TIMEOUT_MS}ms`);
    }
    throw error;
  } finally {
    timers.clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}
function createSlots(limit) {
  let free = limit;
  const waiting = [];
  const release = () => {
    const next = waiting.shift();
    if (next === void 0) free += 1;
    else next();
  };
  return {
    acquire() {
      if (free > 0) {
        free -= 1;
        return Promise.resolve(release);
      }
      return new Promise((resolve13) => waiting.push(() => resolve13(release)));
    }
  };
}

// packages/lsp-core/src/lsp/directory-server-groups.ts
import { dirname as dirname11 } from "node:path";
function groupFilesByClient(files, extension, fixed = {}) {
  const byDirectory = /* @__PURE__ */ new Map();
  const served = /* @__PURE__ */ new Map();
  const unserved = /* @__PURE__ */ new Map();
  for (const file of files) {
    const directory = dirname11(file);
    let resolution = byDirectory.get(directory);
    if (resolution === void 0) {
      resolution = resolveDirectory(directory, extension, fixed);
      byDirectory.set(directory, resolution);
    }
    if (resolution.kind === "served") {
      const group = served.get(resolution.key) ?? { root: resolution.root, server: resolution.server, files: [] };
      group.files.push(file);
      served.set(resolution.key, group);
    } else {
      const group = unserved.get(resolution.key) ?? { lookup: resolution.lookup, files: [] };
      group.files.push(file);
      unserved.set(resolution.key, group);
    }
  }
  return { served: [...served.values()], unserved: [...unserved.values()] };
}
function resolveDirectory(directory, extension, fixed) {
  const lookup = fixed.server === void 0 ? findServerForExtension(extension, directory) : { status: "found", server: fixed.server };
  if (lookup.status !== "found") {
    const serverId = lookup.status === "not_installed" ? lookup.server.id : "";
    return { kind: "unserved", key: JSON.stringify([lookup.status, serverId]), lookup };
  }
  const root = fixed.workspaceRoot ?? findWorkspaceRoot(directory);
  return { kind: "served", key: lspClientKey(root, lookup.server), root, server: lookup.server };
}

// packages/lsp-core/src/lsp/formatters.ts
var DIAGNOSTIC_SEVERITY_FILTERS = {
  error: 1,
  warning: 2,
  information: 3,
  hint: 4
};
function formatSeverity(severity) {
  if (!severity) return "unknown";
  return SEVERITY_MAP[severity] ?? `unknown(${severity})`;
}
function formatDiagnostic(diag) {
  const severity = formatSeverity(diag.severity);
  const line = diag.range.start.line + 1;
  const char = diag.range.start.character;
  const source = diag.source ? `[${diag.source}]` : "";
  const code = diag.code ? ` (${diag.code})` : "";
  return `${severity}${source}${code} at ${line}:${char}: ${diag.message}`;
}
function filterDiagnosticsBySeverity(diagnostics, severityFilter2) {
  if (!severityFilter2 || severityFilter2 === "all") {
    return diagnostics;
  }
  const targetSeverity = DIAGNOSTIC_SEVERITY_FILTERS[severityFilter2];
  return diagnostics.filter((d) => d.severity === targetSeverity);
}
function formatPrepareRenameResult(result) {
  if (!result) return "Cannot rename at this position";
  if ("defaultBehavior" in result) {
    return result.defaultBehavior ? "Rename supported (using default behavior)" : "Cannot rename at this position";
  }
  if ("range" in result && result.range) {
    const startLine = result.range.start.line + 1;
    const startChar = result.range.start.character;
    const endLine = result.range.end.line + 1;
    const endChar = result.range.end.character;
    const placeholder = result.placeholder ? ` (current: "${result.placeholder}")` : "";
    return `Rename available at ${startLine}:${startChar}-${endLine}:${endChar}${placeholder}`;
  }
  if ("start" in result && "end" in result) {
    const startLine = result.start.line + 1;
    const startChar = result.start.character;
    const endLine = result.end.line + 1;
    const endChar = result.end.character;
    return `Rename available at ${startLine}:${startChar}-${endLine}:${endChar}`;
  }
  return "Cannot rename at this position";
}
function formatApplyResult(result) {
  const lines = [];
  if (result.success) {
    lines.push(`Applied ${result.totalEdits} edit(s) to ${result.filesModified.length} file(s):`);
    for (const file of result.filesModified) {
      lines.push(`  - ${file}`);
    }
    if (result.lateAbort) {
      lines.push("Cancellation arrived after the filesystem commit began; the committed edit completed.");
    }
  } else {
    lines.push("Failed to apply some changes:");
    for (const err of result.errors) {
      lines.push(`  Error: ${err}`);
    }
    if (result.filesModified.length > 0) {
      lines.push(`Successfully modified: ${result.filesModified.join(", ")}`);
    }
  }
  return lines.join("\n");
}

// packages/lsp-core/src/lsp/directory-diagnostics.ts
var SKIP_DIRECTORIES = /* @__PURE__ */ new Set(["node_modules", ".git", "dist", "build", ".next", "out"]);
var DIRECTORY_DIAGNOSTICS_MAX_CONCURRENCY = 4;
function collectFilesWithExtension(dir, extension, maxFiles) {
  const files = [];
  function walk(currentDir) {
    if (files.length >= maxFiles) return;
    let entries = [];
    try {
      entries = readdirSync4(currentDir);
    } catch {
      return;
    }
    for (const entry of entries) {
      if (files.length >= maxFiles) return;
      const fullPath = join9(currentDir, entry);
      let stat;
      try {
        stat = lstatSync4(fullPath);
      } catch {
        continue;
      }
      if (!stat || stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) {
        if (!SKIP_DIRECTORIES.has(entry)) {
          walk(fullPath);
        }
      } else if (stat.isFile() && effectiveExtension(fullPath) === extension) {
        files.push(fullPath);
      }
    }
  }
  walk(dir);
  return files;
}
async function aggregateDiagnosticsForDirectory(directory, extension, severity, maxFiles = DEFAULT_MAX_DIRECTORY_FILES, options = {}) {
  if (!extension.startsWith(".")) {
    throw new LspInvalidPathError(
      `Extension must start with a dot (e.g., ".ts", not "${extension}"). Use ".${extension}" instead.`
    );
  }
  const absDir = resolve11(options.workspaceRoot ?? contextCwd(), directory);
  if (!existsSync13(absDir)) {
    throw new LspInvalidPathError(`Directory does not exist: ${absDir}`);
  }
  const allFiles = (options.listFiles ?? collectFilesWithExtension)(absDir, extension, maxFiles + 1);
  const wasCapped = allFiles.length > maxFiles;
  const filesToProcess = allFiles.slice(0, maxFiles);
  if (filesToProcess.length === 0) {
    const output = [
      `Directory: ${absDir}`,
      `Extension: ${extension}`,
      "Files scanned: 0",
      `No files found with extension "${extension}".`
    ].join("\n");
    return { output, totalDiagnostics: 0, fileFailures: [], unconfirmedFiles: [] };
  }
  const groups = groupFilesByClient(filesToProcess, extension, {
    ...options.server === void 0 ? {} : { server: options.server },
    ...options.workspaceRoot === void 0 ? {} : { workspaceRoot: options.workspaceRoot }
  });
  const firstUnserved = groups.unserved[0];
  if (groups.served.length === 0 && firstUnserved !== void 0) {
    throw new LspServerLookupError(formatServerLookupError(firstUnserved.lookup));
  }
  const manager = options.manager ?? getLspManager();
  const allDiagnostics = [];
  const unconfirmedFiles = [];
  const fileErrors = [];
  const maxConcurrency = Math.max(1, options.maxConcurrency ?? DIRECTORY_DIAGNOSTICS_MAX_CONCURRENCY);
  for (const group of groups.unserved) {
    const error = formatServerLookupError(group.lookup).split("\n")[0] ?? "No LSP server";
    fileErrors.push(...group.files.map((file) => ({ file, error })));
  }
  options.signal?.throwIfAborted();
  await scanServedGroups({
    manager,
    groups: groups.served,
    maxConcurrency,
    ...options.signal === void 0 ? {} : { signal: options.signal },
    ...options.timers === void 0 ? {} : { timers: options.timers },
    onGroupUnavailable: (group, error) => {
      fileErrors.push(...group.files.map((file) => ({ file, error })));
    },
    checkFile: async (client, file) => {
      try {
        const result = await client.diagnostics(file, options.signal);
        if (result.unconfirmed) unconfirmedFiles.push({ file, ...result.unconfirmed });
        const filtered = filterDiagnosticsBySeverity(result.items, severity);
        allDiagnostics.push(...filtered.map((diagnostic) => ({ filePath: file, diagnostic })));
      } catch (e) {
        fileErrors.push({ file, error: e instanceof Error ? e.message : String(e) });
      }
    }
  });
  const displayDiagnostics = allDiagnostics.slice(0, DEFAULT_MAX_DIAGNOSTICS);
  const wasDiagCapped = allDiagnostics.length > DEFAULT_MAX_DIAGNOSTICS;
  const lines = [
    `Directory: ${absDir}`,
    `Extension: ${extension}`,
    `Files scanned: ${filesToProcess.length}${wasCapped ? ` (capped at ${maxFiles})` : ""}`,
    `Files with errors: ${fileErrors.length}`,
    `Total diagnostics: ${allDiagnostics.length}`
  ];
  if (unconfirmedFiles.length > 0) {
    lines.push("", "Unconfirmed diagnostics:");
    for (const { message } of unconfirmedFiles) lines.push(`  ${message}`);
  }
  if (fileErrors.length > 0) {
    lines.push("", "File processing errors:");
    for (const { file, error } of fileErrors) {
      lines.push(`  ${file}: ${error}`);
    }
  }
  if (displayDiagnostics.length > 0) {
    lines.push("");
    for (const { filePath, diagnostic } of displayDiagnostics) {
      lines.push(`${filePath}: ${formatDiagnostic(diagnostic)}`);
    }
    if (wasDiagCapped) {
      lines.push("", `... (${allDiagnostics.length - DEFAULT_MAX_DIAGNOSTICS} more diagnostics not shown)`);
    }
  }
  return {
    output: lines.join("\n"),
    totalDiagnostics: allDiagnostics.length,
    fileFailures: fileErrors,
    unconfirmedFiles
  };
}

// packages/lsp-core/src/lsp/infer-extension.ts
import { lstatSync as lstatSync5, readdirSync as readdirSync5 } from "node:fs";
import { join as join10 } from "node:path";
var SKIP_DIRECTORIES2 = /* @__PURE__ */ new Set(["node_modules", ".git", "dist", "build", ".next", "out"]);
var MAX_SCAN_ENTRIES = 500;
function inferExtensionFromDirectory(directory) {
  const extensionCounts = /* @__PURE__ */ new Map();
  let scanned = 0;
  function walk(dir) {
    if (scanned >= MAX_SCAN_ENTRIES) return;
    let entries;
    try {
      entries = readdirSync5(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      if (scanned >= MAX_SCAN_ENTRIES) return;
      const fullPath = join10(dir, entry);
      let stat;
      try {
        stat = lstatSync5(fullPath);
      } catch {
        continue;
      }
      if (stat.isSymbolicLink()) continue;
      scanned++;
      if (stat.isDirectory()) {
        if (!SKIP_DIRECTORIES2.has(entry)) {
          walk(fullPath);
        }
      } else if (stat.isFile()) {
        const ext = effectiveExtension(fullPath);
        if (ext && ext in EXT_TO_LANG) {
          extensionCounts.set(ext, (extensionCounts.get(ext) ?? 0) + 1);
        }
      }
    }
  }
  walk(directory);
  if (extensionCounts.size === 0) return null;
  let maxExt = "";
  let maxCount = 0;
  for (const [ext, count] of extensionCounts) {
    if (count > maxCount) {
      maxCount = count;
      maxExt = ext;
    }
  }
  return maxExt || null;
}

// packages/lsp-core/src/lsp/utils.ts
var RUST_SRC_REPAIR_MESSAGE = [
  "rust-analyzer exited while loading Rust standard library sources.",
  "",
  "Repair rust-src for the active toolchain:",
  "  rustup component remove rust-src",
  "  rustup component add rust-src"
];
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
function formatKnownLspStartupFailure(error) {
  if (!(error instanceof LspProcessExitedError)) return null;
  if (error.serverId !== "rust") return null;
  const details = error.stderrTail ?? error.message;
  const lowerDetails = details.toLowerCase();
  const isRustSrcFailure = lowerDetails.includes("rust-src") && (lowerDetails.includes("failed to install component") || lowerDetails.includes("detected conflict") || lowerDetails.includes("can't load standard library") || lowerDetails.includes("try installing") || lowerDetails.includes("sysroot"));
  if (!isRustSrcFailure) return null;
  return [...RUST_SRC_REPAIR_MESSAGE, "", "Original stderr tail:", details].join("\n");
}
function handleMissingDependencyError(error) {
  const knownStartupFailure = formatKnownLspStartupFailure(error);
  if (knownStartupFailure) return knownStartupFailure;
  const message = errorMessage(error);
  return message.includes("NOT INSTALLED") || message.includes("No LSP server configured") ? message : null;
}

// packages/mcp-stdio-core/src/record.ts
function isPlainRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// packages/mcp-stdio-core/src/responses.ts
function successResponse(id, result) {
  return { jsonrpc: "2.0", id, result };
}
function errorResponse(id, code, message, data) {
  return { jsonrpc: "2.0", id, error: data === void 0 ? { code, message } : { code, message, data } };
}
function jsonRpcId(value) {
  return typeof value === "string" || typeof value === "number" || value === null ? value : null;
}
function messageFromError(error) {
  return error instanceof Error ? error.message : String(error);
}

// packages/mcp-stdio-core/src/transport.ts
var HEADER_SEPARATOR2 = Buffer.from("\r\n\r\n");
async function* readStdioJsonRpcMessages(input) {
  let buffer = Buffer.alloc(0);
  for await (const chunk of input) {
    buffer = Buffer.concat([buffer, bufferFromChunk(chunk)]);
    while (true) {
      const result = readNextMessage(buffer);
      if (result.kind === "incomplete") break;
      buffer = result.remaining;
      if (result.message) yield result.message;
    }
  }
  const trailing = buffer.toString("utf8").trim();
  if (trailing.length > 0) {
    yield parseJsonPayload(trailing, "line");
  }
}
async function writeStdioJsonRpcResponse(output, response, responseMode) {
  const body = JSON.stringify(response);
  const payload = responseMode === "framed" ? `Content-Length: ${Buffer.byteLength(body, "utf8")}\r
\r
${body}` : `${body}
`;
  await writeChunk(output, payload);
}
function writeChunk(output, chunk) {
  return new Promise((resolve13, reject) => {
    let settled = false;
    const onError = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    output.once("error", onError);
    try {
      output.write(chunk, (error) => {
        if (settled) return;
        settled = true;
        if (error) {
          queueMicrotask(() => output.removeListener("error", onError));
          reject(error);
          return;
        }
        output.removeListener("error", onError);
        resolve13();
      });
    } catch (error) {
      output.removeListener("error", onError);
      if (settled) return;
      settled = true;
      reject(error);
    }
  });
}
function readNextMessage(buffer) {
  if (buffer.length === 0) return { kind: "incomplete" };
  return startsWithContentLength(buffer) ? readFramedMessage(buffer) : readLineMessage(buffer);
}
function readLineMessage(buffer) {
  const newlineIndex = buffer.indexOf(10);
  if (newlineIndex === -1) return { kind: "incomplete" };
  const line = buffer.subarray(0, newlineIndex).toString("utf8").replace(/\r$/, "");
  if (line.trim().length === 0) {
    return { kind: "complete", remaining: buffer.subarray(newlineIndex + 1) };
  }
  return {
    kind: "complete",
    message: parseJsonPayload(line, "line"),
    remaining: buffer.subarray(newlineIndex + 1)
  };
}
function readFramedMessage(buffer) {
  const separatorIndex = buffer.indexOf(HEADER_SEPARATOR2);
  if (separatorIndex === -1) return { kind: "incomplete" };
  const headers = buffer.subarray(0, separatorIndex).toString("ascii");
  const contentLength = parseContentLength2(headers);
  const bodyStart = separatorIndex + HEADER_SEPARATOR2.length;
  if (contentLength === void 0) {
    return {
      kind: "complete",
      message: {
        kind: "parse_error",
        message: "Missing or invalid Content-Length header",
        responseMode: "framed"
      },
      remaining: buffer.subarray(bodyStart)
    };
  }
  const bodyEnd = bodyStart + contentLength;
  if (buffer.length < bodyEnd) return { kind: "incomplete" };
  const body = buffer.subarray(bodyStart, bodyEnd).toString("utf8");
  return {
    kind: "complete",
    message: parseJsonPayload(body, "framed"),
    remaining: buffer.subarray(bodyEnd)
  };
}
function startsWithContentLength(buffer) {
  const prefix = buffer.subarray(0, "content-length:".length).toString("ascii").toLowerCase();
  return prefix === "content-length:";
}
function parseContentLength2(headers) {
  for (const line of headers.split("\r\n")) {
    const match = /^content-length:\s*(\d+)$/i.exec(line);
    if (match === null) continue;
    const value = match[1];
    if (value === void 0) return void 0;
    return Number(value);
  }
  return void 0;
}
function parseJsonPayload(payload, responseMode) {
  try {
    return { kind: "request", payload: JSON.parse(payload), responseMode };
  } catch (error) {
    return { kind: "parse_error", message: error instanceof Error ? error.message : String(error), responseMode };
  }
}
function bufferFromChunk(chunk) {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (typeof chunk === "string") return Buffer.from(chunk);
  throw new TypeError(`Unsupported stdio chunk type: ${typeof chunk}`);
}

// packages/mcp-stdio-core/src/server.ts
var DEFAULT_IDLE_TIMEOUT_MS = 10 * 6e4;
var DEFAULT_PARENT_POLL_INTERVAL_MS = 3e4;
var noopLog = () => {
};
function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !hasErrorCode(error, "ESRCH");
  }
}
async function runJsonRpcStdioServer(config) {
  const log = config.log ?? noopLog;
  const idleTimeoutMs = config.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  let isClosed = false;
  const idleTimer = createIdleTimer(idleTimeoutMs, log, () => {
    isClosed = true;
    void config.onIdleTimeout?.();
    config.input.destroy();
  });
  const watchdog = createParentWatchdog(config.parentWatchdog, (parentPid, pollIntervalMs) => {
    isClosed = true;
    log("parent_exit", { parent_pid: parentPid, poll_interval_ms: pollIntervalMs });
    void config.onParentExit?.();
    config.input.destroy();
  });
  log("stdio_started", { cwd: process.cwd(), idle_timeout_ms: idleTimeoutMs });
  idleTimer.arm();
  try {
    for await (const message of readStdioJsonRpcMessages(config.input)) {
      if (isClosed) break;
      idleTimer.arm();
      if (message.kind === "parse_error") {
        if (!await handleParseError(message, config, log)) break;
        continue;
      }
      if (!await handleRequest(message, config, log)) break;
    }
  } catch (error) {
    if (!(isClosed && hasErrorCode(error, "ERR_STREAM_PREMATURE_CLOSE"))) throw error;
  } finally {
    idleTimer.clear();
    watchdog.clear();
    log("stdio_stopped");
  }
}
async function handleParseError(message, config, log) {
  log("parse_error", { message: message.message });
  const response = config.parseErrorResponse?.(message.message) ?? errorResponse(null, -32700, "Parse error", message.message);
  if (response === void 0) return true;
  return writeResponse(response, {
    output: config.output,
    responseMode: message.responseMode,
    log
  });
}
async function handleRequest(message, config, log) {
  const parsed = message.payload;
  const id = isPlainRecord(parsed) ? jsonRpcId(parsed["id"]) : null;
  const method = isPlainRecord(parsed) && typeof parsed["method"] === "string" ? parsed["method"] : null;
  log("request", { id: id === null ? null : String(id), method });
  let response;
  try {
    response = await config.handler(parsed, config.handlerOptions);
  } catch (error) {
    if (config.onHandlerError === void 0) throw error;
    config.onHandlerError(error);
    return true;
  }
  if (response === void 0) return true;
  if (!await writeResponse(response, {
    output: config.output,
    responseMode: message.responseMode,
    log
  }))
    return false;
  log("response", { id: String(response.id), method, is_error: response.error !== void 0 });
  return true;
}
async function writeResponse(response, context) {
  try {
    await writeStdioJsonRpcResponse(context.output, response, context.responseMode);
    return true;
  } catch (error) {
    if (!isTerminalOutputError(error)) throw error;
    context.log("output_error", { message: messageFromError(error) });
    return false;
  }
}
function isTerminalOutputError(error) {
  if (!(error instanceof Error) || !("code" in error)) return false;
  return error.code === "EPIPE" || error.code === "ERR_STREAM_DESTROYED" || error.code === "ERR_STREAM_WRITE_AFTER_END";
}
function hasErrorCode(error, code) {
  return error instanceof Error && "code" in error && error.code === code;
}
function createParentWatchdog(config, onDeadParent) {
  if (config === void 0) return { clear: () => {
  } };
  const pollIntervalMs = config.pollIntervalMs ?? DEFAULT_PARENT_POLL_INTERVAL_MS;
  if (pollIntervalMs <= 0) return { clear: () => {
  } };
  const parentPid = config.parentPid ?? process.ppid;
  const probeAlive = config.probeAlive ?? isProcessAlive;
  let fired = false;
  const timer = setInterval(() => {
    if (fired) return;
    const alive = probeAlive(parentPid);
    config.onPoll?.(alive);
    if (alive) return;
    fired = true;
    onDeadParent(parentPid, pollIntervalMs);
  }, pollIntervalMs);
  timer.unref();
  return {
    clear: () => {
      clearInterval(timer);
    }
  };
}
function createIdleTimer(idleTimeoutMs, log, onTimeout) {
  let timer = null;
  return {
    arm: () => {
      if (timer !== null) clearTimeout(timer);
      if (idleTimeoutMs <= 0) return;
      timer = setTimeout(() => {
        log("idle_timeout", { idle_timeout_ms: idleTimeoutMs });
        onTimeout();
      }, idleTimeoutMs);
      timer.unref();
    },
    clear: () => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
    }
  };
}

// packages/lsp-core/src/missing-dependency-result.ts
function missingDependencyResult(error, details) {
  const message = handleMissingDependencyError(error);
  if (!message) return null;
  return {
    content: [{ type: "text", text: message }],
    details: {
      ...details,
      error: message,
      errorKind: "missing_dependency",
      ...availabilityDetails(error)
    }
  };
}
function availabilityDetails(error) {
  const availability = missingDependencyAvailability(error);
  return availability === null ? {} : { availability };
}
function missingDependencyAvailability(error) {
  if (!(error instanceof LspServerLookupError) || error.lookup === void 0) return null;
  const context = lspRequestContext();
  switch (error.lookup.status) {
    case "not_configured":
      return {
        kind: "not_configured",
        extension: error.lookup.extension,
        availableServers: [...error.lookup.availableServers],
        projectConfigPaths: [...context.projectConfigPaths],
        userConfigPath: context.userConfigPath,
        installDecisionTool: context.capabilities.installDecisionTool
      };
    case "not_installed":
      return {
        kind: "not_installed",
        serverId: error.lookup.server.id,
        command: [...error.lookup.server.command],
        extensions: [...error.lookup.server.extensions],
        installHint: error.lookup.installHint,
        installDecisionTool: context.capabilities.installDecisionTool,
        installDecisionsPath: context.installDecisionsPath,
        decision: loadInstallDecision(error.lookup.server.id)?.decision ?? null
      };
    default: {
      const exhaustive = error.lookup;
      return exhaustive;
    }
  }
}

// packages/lsp-core/src/lsp/bun-project-checks.ts
var BIN_SUFFIXES = process.platform === "win32" ? [".exe", ".bunx", ".cmd", ""] : [""];
var DIGESTED_BINARY_MAX_BYTES = 1024 * 1024;

// packages/lsp-core/src/tools/diagnostics.ts
function asDiagnosticArray(result) {
  if (!result) return [];
  if (Array.isArray(result)) return result;
  return result.items ?? [];
}
async function executeLspDiagnostics(params, signal, bunOptions = {}) {
  const filePath = requireString(params, "filePath");
  const severity = severityFilter(params);
  try {
    const absPath = resolveReadablePathInsideContext(filePath);
    if (isDirectoryPath(absPath)) {
      const extension = inferExtensionFromDirectory(absPath);
      if (!extension) {
        const message = `No supported source files found in directory: ${absPath}`;
        const details3 = {
          filePath,
          severity,
          mode: "directory",
          diagnostics: [],
          totalDiagnostics: 0,
          truncated: false,
          error: message,
          errorKind: "no_files"
        };
        return text(message, details3);
      }
      const output2 = await aggregateDiagnosticsForDirectory(
        absPath,
        extension,
        severity,
        void 0,
        signal === void 0 ? {} : { signal }
      );
      const details2 = {
        filePath,
        severity,
        mode: "directory",
        diagnostics: [],
        totalDiagnostics: output2.totalDiagnostics,
        truncated: false,
        fileFailures: [...output2.fileFailures],
        ...output2.unconfirmedFiles.length ? { unconfirmedFiles: output2.unconfirmedFiles } : {}
      };
      return text(output2.output, details2);
    }
    const result = await withLspClient(
      filePath,
      async (client, _workspaceRoot, resolvedFilePath) => client.diagnostics(resolvedFilePath, signal),
      "diagnostics",
      clientOptions(signal)
    );
    if (result.transientError) {
      const message = result.transientError.message;
      const details2 = {
        filePath,
        severity,
        mode: "file",
        diagnostics: [],
        totalDiagnostics: 0,
        truncated: false,
        error: message,
        errorKind: result.transientError.kind
      };
      return text(message, details2, true);
    }
    const diagnostics = filterDiagnosticsBySeverity(asDiagnosticArray(result), severity);
    const total = diagnostics.length;
    const truncated = total > DEFAULT_MAX_DIAGNOSTICS;
    const limited = truncated ? diagnostics.slice(0, DEFAULT_MAX_DIAGNOSTICS) : diagnostics;
    const found = total === 0 ? "No diagnostics found" : [
      ...truncated ? [`Found ${total} diagnostics (showing first ${DEFAULT_MAX_DIAGNOSTICS}):`] : [],
      ...limited.map(formatDiagnostic)
    ].join("\n");
    const output = result.unconfirmed === void 0 ? found : `${result.unconfirmed.message}
${found}`;
    const details = {
      filePath,
      severity,
      mode: "file",
      diagnostics: diagnostics.map((diagnostic) => ({ file: absPath, diagnostic })),
      totalDiagnostics: total,
      truncated,
      ...result.unconfirmed === void 0 ? {} : { unconfirmed: result.unconfirmed.message }
    };
    return text(output, details);
  } catch (error) {
    const missingDependency = missingDependencyResult(error, fileFailureDetails(filePath, severity));
    if (missingDependency) return missingDependency;
    throw error;
  }
}
function fileFailureDetails(filePath, severity) {
  return { filePath, severity, mode: "file", diagnostics: [], totalDiagnostics: 0, truncated: false };
}

// packages/lsp-core/src/tools/rename.ts
async function executeLspPrepareRename(params, signal) {
  const filePath = requireString(params, "filePath");
  const line = requireNumber(params, "line");
  const character = requireNumber(params, "character");
  try {
    const result = await withLspClient(
      filePath,
      async (client, _workspaceRoot, resolvedFilePath) => client.prepareRename(resolvedFilePath, line, character, signal),
      "prepareRename",
      clientOptions(signal)
    );
    const details = { filePath, line, character, result };
    return text(formatPrepareRenameResult(result), details);
  } catch (error) {
    const missingDependency = missingDependencyResult(error, {
      filePath,
      line,
      character,
      result: null
    });
    if (missingDependency) return missingDependency;
    throw error;
  }
}
async function executeLspRename(params, signal) {
  const filePath = requireString(params, "filePath");
  const line = requireNumber(params, "line");
  const character = requireNumber(params, "character");
  const newName = requireString(params, "newName");
  try {
    const result = await withLspClient(
      filePath,
      async (client, _workspaceRoot, resolvedFilePath) => client.rename(resolvedFilePath, line, character, newName, signal),
      "rename",
      clientOptions(signal)
    );
    const details = { filePath, line, character, newName, apply: result.apply, edit: result.edit };
    return text(formatApplyResult(result.apply), details, !result.apply.success);
  } catch (error) {
    const missingDependency = missingDependencyResult(error, {
      filePath,
      line,
      character,
      newName,
      apply: null,
      edit: null
    });
    if (missingDependency) return missingDependency;
    throw error;
  }
}

// packages/lsp-core/src/tools/schema.ts
function objectSchema(properties, required = []) {
  return {
    type: "object",
    properties,
    required
  };
}

// packages/lsp-core/src/tools/status.ts
async function executeLspStatus() {
  const servers = getAllServers();
  const snapshots = getLspManager().getSnapshot();
  const installed = servers.filter((server) => server.installed && !server.disabled);
  const configuredLines = servers.map((server) => {
    const state = server.disabled ? "disabled" : server.installed ? "installed" : "missing";
    return `- ${server.id}: ${state}; source=${server.source}; extensions=${server.extensions.join(", ")}`;
  });
  const activeLines = snapshots.map((snapshot) => {
    const state = snapshot.alive ? snapshot.isInitializing ? "initializing" : "alive" : "dead";
    return `- ${snapshot.serverId}: ${state}; root=${snapshot.root}; refs=${snapshot.refCount}`;
  });
  const lines = [
    `Configured LSP servers: ${servers.length}`,
    `Installed LSP servers: ${installed.length}`,
    "",
    ...configuredLines,
    "",
    `Active LSP clients: ${snapshots.length}`,
    ...activeLines
  ];
  return text(lines.join("\n"), { servers, snapshots });
}

// packages/lsp-core/src/tools/definitions.ts
var LSP_MCP_TOOLS = [
  {
    name: "status",
    aliases: ["lsp_status"],
    title: "LSP Status",
    description: "List configured and active LSP servers without starting a new language server.",
    inputSchema: objectSchema({}),
    execute: executeLspStatus
  },
  {
    name: "diagnostics",
    aliases: ["lsp_diagnostics"],
    title: "LSP Diagnostics",
    description: "Get errors, warnings, and hints for a source file or directory.",
    inputSchema: objectSchema(
      {
        filePath: { type: "string", description: "File or directory path to check." },
        severity: {
          type: "string",
          enum: ["error", "warning", "information", "hint", "all"],
          description: "Severity filter. Defaults to all."
        }
      },
      ["filePath"]
    ),
    execute: executeLspDiagnostics
  },
  /* {
    name: "goto_definition",
    aliases: ["lsp_goto_definition"],
    title: "LSP Goto Definition",
    description: "Find where a symbol is defined.",
    inputSchema: objectSchema(
      {
        filePath: { type: "string", description: "Source file containing the symbol." },
        line: { type: "number", description: "1-based line number." },
        character: { type: "number", description: "0-based column." },
      },
      ["filePath", "line", "character"],
    ),
    execute: executeLspGotoDefinition,
  },
  {
    name: "find_references",
    aliases: ["lsp_find_references"],
    title: "LSP Find References",
    description: "Find references of a symbol across the workspace.",
    inputSchema: objectSchema(
      {
        filePath: { type: "string", description: "Source file containing the symbol." },
        line: { type: "number", description: "1-based line number." },
        character: { type: "number", description: "0-based column." },
        includeDeclaration: { type: "boolean", description: "Include the declaration. Defaults to true." },
      },
      ["filePath", "line", "character"],
    ),
    execute: executeLspFindReferences,
  },
  {
    name: "symbols",
    aliases: ["lsp_symbols"],
    title: "LSP Symbols",
    description: "List document symbols or search workspace symbols.",
    inputSchema: objectSchema(
      {
        filePath: { type: "string", description: "File path used as LSP context." },
        scope: {
          type: "string",
          enum: ["document", "workspace"],
          description: "Use document for file outline or workspace for project-wide search.",
        },
        query: { type: "string", description: "Workspace symbol query." },
        limit: { type: "number", description: "Maximum number of symbols to return." },
      },
      ["filePath", "scope"],
    ),
    execute: executeLspSymbols,
  }, */
  {
    name: "prepare_rename",
    aliases: ["lsp_prepare_rename"],
    title: "LSP Prepare Rename",
    description: "Check whether a symbol can be renamed at a position.",
    inputSchema: objectSchema(
      {
        filePath: { type: "string", description: "Source file path." },
        line: { type: "number", description: "1-based line number." },
        character: { type: "number", description: "0-based column." }
      },
      ["filePath", "line", "character"]
    ),
    execute: executeLspPrepareRename
  },
  {
    name: "rename",
    aliases: ["lsp_rename"],
    title: "LSP Rename",
    description: "Rename a symbol across the workspace and apply the returned workspace edit.",
    inputSchema: objectSchema(
      {
        filePath: { type: "string", description: "Source file path." },
        line: { type: "number", description: "1-based line number." },
        character: { type: "number", description: "0-based column." },
        newName: { type: "string", description: "New symbol name." }
      },
      ["filePath", "line", "character", "newName"]
    ),
    execute: executeLspRename
  }
  /* {
    name: "format",
    aliases: ["lsp_format"],
    title: "LSP Format",
    description: "Format a source file with its language server and write the returned edits to disk.",
    inputSchema: objectSchema(
      {
        filePath: { type: "string", description: "Source file path to format." },
      },
      ["filePath"],
    ),
    execute: executeLspFormat,
  },
  {
    name: "install_decision",
    aliases: ["lsp_install_decision"],
    title: "LSP Install Decision",
    description:
      "Record whether the user allowed or declined installing a missing LSP server. Record 'declined' when the user declines, or has not explicitly asked for LSP installation, to silence future prompts.",
    inputSchema: objectSchema(
      {
        server_id: {
          type: "string",
          description: "The LSP server id from the not-installed message (e.g. 'rust').",
        },
        decision: {
          type: "string",
          enum: ["declined", "allowed"],
          description: "'declined' silences future prompts; 'allowed' pre-authorizes installation.",
        },
      },
      ["server_id", "decision"],
    ),
    execute: executeLspInstallDecision,
  }, */
];

// packages/lsp-core/src/tools/runtime.ts
async function executeLspTool(name, params, signal) {
  const tool = LSP_MCP_TOOLS.find((candidate) => matchesToolName(candidate, name));
  if (!tool) throw new Error(`Unknown LSP tool: ${name}`);
  return tool.execute(params, signal);
}
function matchesToolName(tool, name) {
  return tool.name === name || (tool.aliases?.includes(name) ?? false);
}
function coerceToolArguments(value) {
  return isRecord8(value) ? value : {};
}

// packages/lsp-core/src/mcp.ts
var SERVER_NAME = "lsp";
var SERVER_VERSION = "0.1.0";
var PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
async function handleLspMcpRequest(input, options = {}) {
  if (!isPlainRecord(input)) {
    return errorResponse(null, -32600, "Invalid Request");
  }
  const id = jsonRpcId(input["id"]);
  const method = input["method"];
  if (method === "notifications/initialized") return void 0;
  if (method === "ping") return successResponse(id, {});
  if (method === "initialize") {
    const protocolVersion = requestedProtocolVersion(input["params"]);
    return successResponse(id, {
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      protocolVersion
    });
  }
  if (method === "tools/list") {
    return successResponse(id, { tools: LSP_MCP_TOOLS.map(describeTool) });
  }
  if (method === "tools/call") {
    return handleToolCall(id, input["params"], options.signal);
  }
  return errorResponse(id, -32601, `Method not found: ${String(method)}`);
}
async function runMcpStdioServer(input = process.stdin, output = process.stdout, options = {}) {
  const requestContext = createStandaloneMcpRequestContext();
  await runJsonRpcStdioServer({
    input,
    output,
    // Idle stays disabled: hosts of this CLI (legacy opencode configs and
    // standalone lsp-tools-mcp users) have no evidenced respawn for an exited
    // stdio server; opencode in particular marks it failed without retry.
    idleTimeoutMs: 0,
    parentWatchdog: options.parentWatchdog ?? {},
    handler: (request) => runWithRequestContext(requestContext, () => handleLspMcpRequest(request)),
    handlerOptions: void 0
  });
}
async function handleToolCall(id, params, signal) {
  if (!isPlainRecord(params) || typeof params["name"] !== "string") {
    return errorResponse(id, -32602, "tools/call requires params.name");
  }
  try {
    const args = coerceToolArguments(params["arguments"]);
    const { waitMs } = args;
    const answer = executeLspTool(params["name"], args, signal);
    const late = { content: [{ type: "text", text: `No answer within ${waitMs} ms.` }], details: {} };
    const result = await (typeof waitMs === "number" ? Promise.race([answer, new Promise((resolve13) => setTimeout(resolve13, waitMs, late).unref())]) : answer);
    return successResponse(id, {
      content: result.content,
      isError: result.isError ?? false,
      details: result.details
    });
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error;
    }
    return successResponse(id, {
      content: [{ type: "text", text: error.message }],
      isError: true
    });
  }
}
function describeTool(tool) {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: { readOnlyHint: tool.name !== "rename" }
  };
}
function requestedProtocolVersion(params) {
  const requested = isPlainRecord(params) ? params["protocolVersion"] : void 0;
  return typeof requested === "string" && PROTOCOL_VERSIONS.includes(requested) ? requested : "2025-06-18";
}

// packages/lsp-core/src/post-edit/file-location.ts
import { homedir as homedir3, tmpdir } from "node:os";
import { dirname as dirname12, resolve as resolve12 } from "node:path";
function classifyPostEditFileLocation(filePath, options) {
  const file = canonicalizeExistingOrNearestAncestor(resolve12(options.cwd, filePath));
  if (canonicalDirectories(options.agentDirs).some((directory) => isPathInside(directory, file))) {
    return "agent_config";
  }
  const projectRoot = nearestMarkedAncestor(dirname12(file));
  const tempRoot = canonicalDirectories(options.tempDirs ?? defaultTempDirectories()).find(
    (directory) => isPathInside(directory, file)
  );
  if (tempRoot !== void 0) {
    const ownProject = projectRoot !== void 0 && projectRoot !== tempRoot && isPathInside(tempRoot, projectRoot);
    return ownProject ? "project" : "temp";
  }
  if (projectRoot === void 0) return "outside_project";
  return canonicalDirectories(options.homeDirs ?? [homedir3()]).includes(projectRoot) ? "outside_project" : "project";
}
function defaultTempDirectories() {
  return process.platform === "win32" ? [tmpdir()] : [tmpdir(), "/tmp"];
}
function canonicalDirectories(directories) {
  return directories.map((directory) => canonicalizeExistingOrNearestAncestor(directory));
}

// packages/lsp-tools-mcp/src/cli.ts
async function main() {
  const [command = "mcp", ...rest] = argv.slice(2);
  if (await runCommand(command, ...rest)) return;
  try {
    if (command === "mcp") {
      await runMcpStdioServer();
      return;
    }
    stderr.write("Usage: lsp.mjs [mcp | launch <.ext> | missing <file> | decide <server> <declined|allowed>]\n");
    process.exitCode = 2;
  } finally {
    await disposeDefaultLspManager();
  }
}
main().catch(async (error) => {
  stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}
`);
  await disposeDefaultLspManager();
  process.exitCode = 1;
});
