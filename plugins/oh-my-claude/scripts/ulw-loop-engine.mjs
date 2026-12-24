// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/omo-codex/plugin/components/ulw-loop/src/sdk.ts. Do not edit.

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
    const child3 = spawnChild(argv[0], argv.slice(1), {
      cwd,
      env,
      timeout,
      stdio: ["ignore", pipe(stdout), pipe(stderr)]
    });
    return {
      stdout: child3.stdout && Readable.toWeb(child3.stdout),
      stderr: child3.stderr && Readable.toWeb(child3.stderr),
      get signalCode() {
        return child3.signalCode;
      },
      exited: new Promise((resolve5, reject) => {
        child3.once("error", reject);
        child3.once("close", (code) => resolve5(code ?? 1));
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

// packages/omo-codex/plugin/components/ulw-loop/src/checkpoint.ts
import { existsSync as existsSync5, statSync as statSync3 } from "node:fs";
import { readFile as readFile4 } from "node:fs/promises";
import { resolve as resolve4 } from "node:path";

// packages/omo-codex/plugin/components/ulw-loop/src/codex-goal-snapshot.ts
import { existsSync } from "node:fs";
import { readFile as readFile2 } from "node:fs/promises";
import { resolve } from "node:path";
var CodexGoalSnapshotError = class extends Error {
};
function safeObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function safeString(value) {
  return typeof value === "string" ? value : "";
}
function safeStatusString(value) {
  return typeof value === "string" ? value.trim() : "";
}
function normalizeStatus(value) {
  const status = safeStatusString(value).toLowerCase();
  if (status === "complete" || status === "completed" || status === "done") return "complete";
  if (status === "cancelled" || status === "canceled") return "cancelled";
  if (status === "failed" || status === "failure") return "failed";
  if (status === "paused") return "paused";
  if (status === "usage_limited") return "usage_limited";
  if (status === "budget_limited") return "budget_limited";
  if (status === "active" || status === "in_progress" || status === "pending" || status === "running") return "active";
  return "unknown";
}
function normalizeObjective(value) {
  return value.replace(/\s+/g, " ").trim();
}
function parseCodexGoalSnapshot(value) {
  const root = safeObject(value);
  const goalValue = Object.hasOwn(root, "goal") ? root["goal"] : value;
  if (goalValue === null || goalValue === void 0 || goalValue === false) {
    return { available: false, raw: value };
  }
  const goal3 = safeObject(goalValue);
  const objective = safeString(
    goal3["objective"] ?? goal3["goal"] ?? goal3["description"] ?? goal3["title"] ?? root["objective"] ?? root["title"]
  );
  const status = normalizeStatus(goal3["status"] ?? root["status"]);
  return {
    available: Boolean(objective || status !== "unknown"),
    ...objective ? { objective } : {},
    status,
    raw: value
  };
}
async function readCodexGoalSnapshotInput(raw, cwd = process.cwd()) {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();
  try {
    return parseCodexGoalSnapshot(JSON.parse(trimmed));
  } catch {
    const path = resolve(cwd, trimmed);
    if (!existsSync(path)) {
      throw new CodexGoalSnapshotError(`Codex goal snapshot is neither valid JSON nor a readable path: ${trimmed}`);
    }
    try {
      return parseCodexGoalSnapshot(JSON.parse(await readFile2(path, "utf-8")));
    } catch (error) {
      throw new CodexGoalSnapshotError(
        `Codex goal snapshot path does not contain valid JSON: ${trimmed}${error instanceof Error ? ` (${error.message})` : ""}`
      );
    }
  }
}
function reconcileCodexGoalSnapshot(snapshot, options) {
  const effectiveSnapshot = snapshot ?? { available: false, raw: null };
  const errors = [];
  const warnings = [];
  const nextActions = [];
  const expected = options.expectedObjective;
  if (!effectiveSnapshot.available) {
    nextActions.push(`call get_goal; if none, create_goal with codexObjective "${expected}" verbatim`);
    return { ok: errors.length === 0, snapshot: effectiveSnapshot, warnings, nextActions, errors };
  }
  const normalized = (objectives) => new Set(objectives.map(normalizeObjective).filter(Boolean));
  const accepted = normalized([expected, ...options.acceptedObjectives ?? []]);
  const acknowledged = normalized(options.acknowledgedObjectives ?? []);
  const actual = normalizeObjective(effectiveSnapshot.objective ?? "");
  let unacknowledgedObjective;
  if (actual && !accepted.has(actual) && !acknowledged.has(actual)) {
    warnings.push(`driver_objective_differs: expected "${expected}", got "${actual}".`);
    unacknowledgedObjective = actual;
  }
  const actualStatus = effectiveSnapshot.status ?? "unknown";
  if (actualStatus === "paused" || actualStatus === "usage_limited" || actualStatus === "budget_limited") {
    nextActions.push("the goal is paused: it resumes when the user writes again");
  }
  if (actualStatus === "complete")
    nextActions.push(`driver closed early: call create_goal with codexObjective "${expected}" verbatim`);
  return {
    ok: errors.length === 0,
    snapshot: effectiveSnapshot,
    warnings,
    nextActions,
    errors,
    ...unacknowledgedObjective === void 0 ? {} : { unacknowledgedObjective }
  };
}
function formatCodexGoalReconciliation(reconciliation) {
  const parts = [...reconciliation.errors, ...reconciliation.nextActions, ...reconciliation.warnings];
  return parts.join(" ");
}

// packages/omo-codex/plugin/components/ulw-loop/src/driver-objective-ack.ts
function normalizeDriverObjective(value) {
  return value.replace(/\s+/g, " ").trim();
}
function acknowledgedDriverObjectives(plan) {
  return plan.acknowledgedDriverObjectives ?? [];
}
function acknowledgeDriverObjective(plan, objective) {
  if (objective === void 0) return false;
  const normalized = normalizeDriverObjective(objective);
  if (!normalized || acknowledgedDriverObjectives(plan).includes(normalized)) return false;
  plan.acknowledgedDriverObjectives = [...acknowledgedDriverObjectives(plan), normalized];
  return true;
}

// packages/omo-codex/plugin/components/ulw-loop/src/paths.ts
import { isAbsolute, join as join2, relative, sep } from "node:path";

// packages/omo-codex/plugin/components/ulw-loop/src/constants.ts
var ULW_LOOP_DIR = ".oh-my-claude/ulw-loop";
var ULW_LOOP_BRIEF = "brief.md";
var ULW_LOOP_GOALS = "goals.json";
var ULW_LOOP_LEDGER = "ledger.jsonl";
var ULW_LOOP_STATE_LOCK = ".state.lock";
var ULW_LOOP_STEERING_MUTATION_KINDS = [
  "add_subgoal",
  "split_subgoal",
  "reorder_pending",
  "revise_pending_wording",
  "revise_criterion",
  "annotate_ledger",
  "mark_blocked_superseded"
];
var ULW_LOOP_SUCCESS_CRITERION_USER_MODELS = [
  "happy",
  "edge",
  "regression",
  "adversarial"
];

// packages/omo-codex/plugin/components/ulw-loop/src/runtime.ts
var UlwLoopError = class extends Error {
  constructor(message, code, opts) {
    super(message, opts?.cause === void 0 ? void 0 : { cause: opts.cause });
    this.name = "UlwLoopError";
    this.code = code;
    if (opts?.details !== void 0) {
      this.details = opts.details;
    }
  }
};
function iso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}

// packages/omo-codex/plugin/components/ulw-loop/src/paths.ts
function normalizeUlwLoopSessionId(sessionId) {
  const trimmed = sessionId?.trim();
  if (!trimmed) return null;
  const pathSegments = trimmed.split(/[\\/]+/).filter((segment) => segment.length > 0 && segment !== "." && segment !== "..");
  const candidate = (pathSegments.length > 0 ? pathSegments.join("-") : trimmed).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^\.+/, "").replace(/^[.-]+|[.-]+$/g, "");
  return candidate.length > 0 ? candidate : null;
}
function ulwLoopRelativeDir(scope) {
  const sessionId = normalizeUlwLoopSessionId(scope?.sessionId);
  return sessionId === null ? ULW_LOOP_DIR : `${ULW_LOOP_DIR}/${sessionId}`;
}
function ulwLoopDir(repoRoot, scope) {
  return join2(repoRoot, ulwLoopRelativeDir(scope));
}
function ulwLoopBriefRelativePath(scope) {
  return `${ulwLoopRelativeDir(scope)}/${ULW_LOOP_BRIEF}`;
}
function ulwLoopGoalsRelativePath(scope) {
  return `${ulwLoopRelativeDir(scope)}/${ULW_LOOP_GOALS}`;
}
function ulwLoopLedgerRelativePath(scope) {
  return `${ulwLoopRelativeDir(scope)}/${ULW_LOOP_LEDGER}`;
}
function ulwLoopGoalsPath(repoRoot, scope) {
  return join2(ulwLoopDir(repoRoot, scope), ULW_LOOP_GOALS);
}
function ulwLoopStateLockPath(repoRoot, scope) {
  return join2(ulwLoopDir(repoRoot, scope), ULW_LOOP_STATE_LOCK);
}
function repoRelative(absolutePath, repoRoot) {
  const slashPrefix = `${repoRoot}/`;
  const backslashPrefix = `${repoRoot}\\`;
  if (absolutePath.startsWith(slashPrefix)) return absolutePath.slice(slashPrefix.length).split("\\").join("/");
  if (absolutePath.startsWith(backslashPrefix))
    return absolutePath.slice(backslashPrefix.length).split("\\").join("/");
  return absolutePath.split("\\").join("/");
}
function ulwLoopEvidenceRoot(scope) {
  const sessionId = normalizeUlwLoopSessionId(scope?.sessionId);
  return sessionId === null ? ".oh-my-claude/evidence" : `.oh-my-claude/evidence/ulw/${sessionId}`;
}
function ulwLoopAttemptEvidenceDir(goalId, attempt, scope) {
  const sessionId = normalizeUlwLoopSessionId(scope?.sessionId);
  if (sessionId === null) {
    throw new UlwLoopError(
      `Evidence for ${goalId} attempt ${attempt} needs a session scope; pass --session-id <id> so the attempt directory lives under .oh-my-claude/evidence/ulw/<id>/.`,
      "ULW_LOOP_SESSION_SCOPE_REQUIRED",
      { details: { goalId, attempt } }
    );
  }
  return `.oh-my-claude/evidence/ulw/${sessionId}/${goalId}/a${attempt}`;
}
var PLATFORM_PATH_API = { relative, isAbsolute, sep };
function isWithinAttemptDir(absolutePath, attemptRoot, pathApi = PLATFORM_PATH_API) {
  const relativePath = pathApi.relative(attemptRoot, absolutePath);
  if (relativePath === "") return true;
  if (relativePath === ".." || relativePath.startsWith(`..${pathApi.sep}`)) return false;
  return !pathApi.isAbsolute(relativePath);
}

// packages/omo-codex/plugin/components/ulw-loop/src/goal-status.ts
var ULW_LOOP_AGGREGATE_CODEX_OBJECTIVE = aggregateCodexObjectiveForScope();
function aggregateCodexObjectiveForScope(scope) {
  return `Complete the durable ulw-loop plan in ${ulwLoopGoalsRelativePath(scope)}, including later accepted/appended stories, under the original brief constraints; use ${ulwLoopLedgerRelativePath(scope)} as the audit trail.`;
}
function codexGoalMode(plan) {
  return plan.codexGoalMode ?? "per_story";
}
function isResolvedStatus(status) {
  return status === "complete";
}
function isMemberResolved(goal3, plan) {
  return isResolvedStatus(goal3.status) || isSupersededResolved(goal3, plan);
}
function isSupersededResolved(goal3, plan) {
  if (goal3.steeringStatus !== "superseded") return false;
  const replacements = goal3.supersededBy ?? [];
  if (replacements.length === 0) return false;
  return replacements.every((id) => {
    const replacement = plan.goals.find((candidate) => candidate.id === id);
    return replacement !== void 0 && isResolvedStatus(replacement.status);
  });
}
function isCompletionBlocking(goal3, plan) {
  if (goal3.steeringStatus === "superseded") return !isSupersededResolved(goal3, plan);
  if (goal3.steeringStatus === "blocked") return true;
  return !isResolvedStatus(goal3.status);
}
function isCompletionBlockingForFinalCandidate(candidate, finalCandidate, plan) {
  if (candidate.id === finalCandidate.id) return false;
  if (candidate.steeringStatus === "superseded") {
    const replacements = candidate.supersededBy ?? [];
    if (replacements.length === 0) return true;
    return !replacements.every((id) => {
      if (id === finalCandidate.id) return true;
      const replacement = plan.goals.find((goal3) => goal3.id === id);
      return replacement !== void 0 && isResolvedStatus(replacement.status);
    });
  }
  return isCompletionBlocking(candidate, plan);
}
function isUlwLoopDone(plan) {
  if (plan.aggregateCompletion?.status === "complete") return true;
  return plan.goals.every((goal3) => !isCompletionBlocking(goal3, plan));
}
function isFinalRunCompletionCandidate(plan, goal3) {
  return isCompletionBlocking(goal3, plan) && plan.goals.every((candidate) => !isCompletionBlockingForFinalCandidate(candidate, goal3, plan));
}
function aggregateCodexObjective(plan) {
  return plan.codexObjective ?? ULW_LOOP_AGGREGATE_CODEX_OBJECTIVE;
}
function expectedCodexObjective(plan, goal3) {
  return codexGoalMode(plan) === "aggregate" ? aggregateCodexObjective(plan) : goal3.objective;
}
function compatibleCodexObjectives(plan) {
  return [aggregateCodexObjective(plan), ...plan.codexObjectiveAliases ?? []];
}
function hasAllCriteriaPass(goal3) {
  return goal3.successCriteria.length > 0 && goal3.successCriteria.every((criterion) => criterion.status === "pass");
}
function isEssentialCriterion(criterion) {
  return criterion.essential ?? true;
}
function essentialCriteriaOf(goal3) {
  const explicit = goal3.successCriteria.filter(isEssentialCriterion);
  if (explicit.length > 0) return explicit;
  const happy = goal3.successCriteria.find((criterion) => criterion.userModel === "happy");
  return happy === void 0 ? [] : [happy];
}
function hasEssentialCriteriaPass(goal3) {
  const criteria = essentialCriteriaOf(goal3);
  return criteria.length > 0 && criteria.every((criterion) => criterion.status === "pass");
}

// packages/omo-codex/plugin/components/ulw-loop/src/checkpoint-codex-validation.ts
async function validateCheckpointCodexGoal(input) {
  const snapshot = await readCodexGoalSnapshotInput(input.raw, input.repoRoot);
  const expected = expectedCodexObjective(input.plan, input.goal);
  const reconciliation = reconcileCodexGoalSnapshot(snapshot, {
    expectedObjective: expected,
    acknowledgedObjectives: acknowledgedDriverObjectives(input.plan),
    ...codexGoalMode(input.plan) === "aggregate" ? { acceptedObjectives: compatibleCodexObjectives(input.plan) } : {}
  });
  if (!reconciliation.ok) throw new CodexGoalSnapshotError(formatCodexGoalReconciliation(reconciliation));
  return {
    raw: snapshot?.raw,
    nextActions: reconciliation.nextActions,
    warnings: reconciliation.warnings,
    ...reconciliation.unacknowledgedObjective === void 0 ? {} : { unacknowledgedObjective: reconciliation.unacknowledgedObjective }
  };
}
function combineCheckpointValidationErrors(codexError, gateError) {
  return new UlwLoopError(`${codexError.message}
${gateError.message}`, "ULW_LOOP_QUALITY_GATE_INVALID", {
    details: { ...codexError.details ?? {}, ...gateError.details ?? {} }
  });
}

// packages/omo-codex/plugin/components/ulw-loop/src/evidence-artifacts.ts
import { existsSync as existsSync2 } from "node:fs";
import { isAbsolute as isAbsolute2, relative as relative2, resolve as resolve2, sep as sep2 } from "node:path";
function fail(message, code, details) {
  throw new UlwLoopError(message, code, { details });
}
function stored(repoRoot, absolute) {
  const rel = relative2(repoRoot, absolute);
  const inside = rel !== "" && !rel.startsWith("..") && !isAbsolute2(rel);
  return inside ? rel.split(sep2).join("/") : absolute;
}
function resolveEvidenceArtifacts(repoRoot, artifacts) {
  if (artifacts === void 0) return void 0;
  const seen = /* @__PURE__ */ new Set();
  const resolved = [];
  for (const [index, candidate] of artifacts.entries()) {
    const path = typeof candidate === "string" ? candidate.trim() : "";
    if (!path) fail(`Artifact ${index + 1} must be a non-empty path.`, "ULW_LOOP_ARGUMENT_INVALID", { index });
    const absolute = resolve2(repoRoot, path);
    if (!existsSync2(absolute))
      fail(
        `Evidence artifact does not exist: ${path} (resolved to ${absolute}).`,
        "ULW_LOOP_EVIDENCE_ARTIFACT_MISSING",
        {
          path,
          resolved: absolute
        }
      );
    const value = stored(repoRoot, absolute);
    if (!seen.has(value)) {
      seen.add(value);
      resolved.push(value);
    }
  }
  return resolved;
}

// packages/omo-codex/plugin/components/ulw-loop/src/plan-commit.ts
import { AsyncLocalStorage as AsyncLocalStorage2 } from "node:async_hooks";
import { randomUUID as randomUUID2 } from "node:crypto";
import { linkSync, mkdirSync as mkdirSync3, renameSync, rmSync, writeFileSync as writeFileSync2 } from "node:fs";
import { rename, writeFile as writeFile2 } from "node:fs/promises";
import { join as join6 } from "node:path";

// packages/omo-codex/plugin/components/ulw-loop/src/evidence-ignore.ts
import { lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { join as join4 } from "node:path";

// packages/omo-codex/plugin/components/ulw-loop/src/plan-log.ts
import { existsSync as existsSync3, readdirSync as readdirSync2, readFileSync } from "node:fs";
import { join as join3 } from "node:path";
function hasCode(error, code) {
  return error instanceof Error && "code" in error && error.code === code;
}
function readOptional(path) {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (hasCode(error, "ENOENT")) return void 0;
    throw error;
  }
}
function logNames(dir) {
  try {
    return readdirSync2(join3(dir, "revisions")).filter((name) => /^\d{8,}\.json$/.test(name)).sort();
  } catch (error) {
    if (hasCode(error, "ENOENT")) return [];
    throw error;
  }
}
function readRecord(dir, name) {
  try {
    const record = JSON.parse(readFileSync(join3(dir, "revisions", name), "utf8"));
    return record.version === 1 && Number.isInteger(record.revision) && record.plan?.version === 1 && Array.isArray(record.plan.goals) && Array.isArray(record.ledger) ? record : void 0;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return void 0;
  }
}
function readRecords(dir) {
  const records = [];
  for (const name of logNames(dir)) {
    const record = readRecord(dir, name);
    if (record !== void 0) records.push(record);
  }
  return records.sort((a, b) => a.revision - b.revision);
}
function readNewestRecord(dir) {
  const names = logNames(dir).sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));
  for (const name of names) {
    const record = readRecord(dir, name);
    if (record !== void 0) return record;
  }
  return void 0;
}
function reconcilePlan(dir) {
  const raw = readOptional(join3(dir, "goals.json"));
  let cached;
  if (raw !== void 0) {
    try {
      cached = JSON.parse(raw);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  const latest = readNewestRecord(dir);
  if (latest === void 0) return cached;
  if (cached === void 0) return latest.plan;
  if ((cached.revision ?? 0) > latest.revision) return cached;
  if (cached.revision === void 0 || cached.revision === latest.revision) {
    const published = new Set(latest.plan.goals.map((goal3) => goal3.id));
    if (Array.isArray(cached.goals) && cached.goals.some((goal3) => !published.has(goal3.id)))
      return { ...cached, revision: latest.revision };
  }
  return latest.plan;
}
function assertProjectionComplete(plan, ledger) {
  const present = new Set(plan.goals.map((goal3) => goal3.id));
  const missing = /* @__PURE__ */ new Set();
  for (const entry of ledger)
    if (entry.kind === "goal_added" && entry.goalId !== void 0 && !present.has(entry.goalId))
      missing.add(entry.goalId);
  if (missing.size === 0) return;
  throw new UlwLoopError(
    `Refusing to rewrite goals.json: the ledger records goals the plan projection lacks (${[...missing].join(", ")}). Restore those goals into the newest revisions/ record (keeping plan.revision equal to its file number) before mutating this run.`,
    "ULW_LOOP_PROJECTION_TRUNCATED",
    { details: { missingGoalIds: [...missing] } }
  );
}
function planExists(repoRoot, scope) {
  const dir = ulwLoopDir(repoRoot, scope);
  return existsSync3(join3(dir, "goals.json")) || logNames(dir).length > 0;
}

// packages/omo-codex/plugin/components/ulw-loop/src/evidence-ignore.ts
function ensureEvidenceIgnored(repoRoot) {
  const workspace = join4(repoRoot, ".oh-my-claude");
  const root = join4(workspace, "evidence");
  try {
    if (!lstatSync(workspace).isDirectory()) throw new Error(".oh-my-claude is not a real directory");
    try {
      mkdirSync(root);
    } catch (error) {
      if (!hasCode(error, "EEXIST")) throw error;
    }
    if (!lstatSync(root).isDirectory()) throw new Error(".oh-my-claude/evidence is not a real directory");
    try {
      writeFileSync(join4(root, ".gitignore"), "*\n", { flag: "wx" });
    } catch (error) {
      if (!hasCode(error, "EEXIST")) throw error;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[ulw-loop] could not set up .oh-my-claude/evidence/.gitignore: ${message}
`);
  }
}

// packages/omo-codex/plugin/components/ulw-loop/src/ledger.ts
import { join as join5 } from "node:path";
function readLedgerAt(dir) {
  const entries = /* @__PURE__ */ new Map();
  const lines = (readOptional(join5(dir, "ledger.jsonl")) ?? "").split(/\r?\n/);
  let reached = 0;
  for (const [index, line] of lines.entries()) {
    if (line.trim().length === 0) continue;
    try {
      const entry = JSON.parse(line);
      entry.revision = entry.revision || reached;
      reached = Math.max(reached, entry.revision);
      entry.id ??= `legacy-${index + 1}`;
      entries.set(entry.id, entry);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  for (const record of readRecords(dir))
    for (const [seq, entry] of record.ledger.entries()) {
      const id = entry.id ?? `${record.revision}-${seq}`;
      entries.set(id, { ...entry, revision: record.revision, id });
    }
  const reset = reconcilePlan(dir)?.ledgerResetRevision ?? 0;
  const sequence = (entry) => Number(entry.id?.split("-").at(-1) ?? 0);
  return [...entries.values()].filter((entry) => (entry.revision ?? 0) >= reset).sort((a, b) => (a.revision ?? 0) - (b.revision ?? 0) || sequence(a) - sequence(b));
}
function readLedger(repoRoot, scope) {
  return readLedgerAt(ulwLoopDir(repoRoot, scope));
}

// packages/omo-codex/plugin/components/ulw-loop/src/plan-io.ts
import { AsyncLocalStorage } from "node:async_hooks";
import { readdirSync as readdirSync3 } from "node:fs";

// packages/omo-codex/plugin/components/ulw-loop/src/plan-missing-recovery.ts
var ULW_LOOP_CREATE_GOALS_COMMAND = 'omo-agent-toolkit ulw-loop create-goals --brief "<brief>" --json';
function createGoalsAction(surface) {
  return surface === "omo-senpi" ? `ulw-loop createGoals '{"brief":"<brief>"}'` : ULW_LOOP_CREATE_GOALS_COMMAND;
}
function planMissingRecovery(existingSessionIds, surface = "lazycodex") {
  const lines = [`Recovery: bootstrap the plan with \`${createGoalsAction(surface)}\`.`];
  if (existingSessionIds.length === 0) return { message: lines.join("\n") };
  lines.push(
    surface === "omo-senpi" ? `Existing ulw-loop session ids under .oh-my-claude/ulw-loop/: ${existingSessionIds.join(", ")}. The state belongs to one session; resume the owning session to target its plan.` : `Existing ulw-loop session ids under .oh-my-claude/ulw-loop/: ${existingSessionIds.join(", ")}. Re-run with \`--session-id <id>\` to target one of them.`
  );
  return { message: lines.join("\n"), details: { existingSessionIds } };
}
function planMissingError(planPath, existingSessionIds, surface = "lazycodex") {
  const recovery = planMissingRecovery(existingSessionIds, surface);
  return new UlwLoopError(`No ulw-loop plan found at ${planPath}.
${recovery.message}`, "ULW_LOOP_PLAN_MISSING", {
    ...recovery.details === void 0 ? {} : { details: recovery.details }
  });
}

// packages/omo-codex/plugin/components/ulw-loop/src/state-lock.ts
import { randomUUID } from "node:crypto";
import { closeSync, ftruncateSync, mkdirSync as mkdirSync2, openSync, readFileSync as readFileSync2, statSync as statSync2, unlinkSync, writeSync } from "node:fs";
import { dirname as dirname2 } from "node:path";
var ULW_LOOP_LOCK_TIMEOUT_CODE = "ULW_LOOP_LOCK_TIMEOUT";
var DEFAULT_TIMEOUT_MS = 1e4;
var DEFAULT_STALE_MS = 6e4;
var DEFAULT_LEASE_MS = 3e4;
var SLEEP_CELL = new Int32Array(new SharedArrayBuffer(4));
var systemClock = {
  now: Date.now,
  schedule(fn, ms) {
    const timer = setTimeout(fn, ms);
    return {
      unref: () => {
        timer.unref();
      },
      cancel: () => clearTimeout(timer)
    };
  }
};
async function withStateLock(lockPath, fn, options = {}) {
  const holder = await acquireAsync(lockPath, options);
  const clock = options.clock ?? systemClock;
  let timer;
  let heartbeatError;
  const beat = () => {
    try {
      holder.record.leaseUntil = clock.now() + (options.leaseMs ?? DEFAULT_LEASE_MS);
      writeRecord(holder);
      schedule();
    } catch (error) {
      heartbeatError = error;
    }
  };
  const schedule = () => {
    if (options.heartbeatMs === 0) return;
    timer = clock.schedule(beat, options.heartbeatMs ?? (options.leaseMs ?? DEFAULT_LEASE_MS) / 3);
    timer.unref();
  };
  schedule();
  try {
    const result = await fn(holder.record.token);
    if (heartbeatError !== void 0) throw heartbeatError;
    return result;
  } finally {
    timer?.cancel();
    closeSync(holder.fd);
    release(lockPath, holder.record.token);
  }
}
async function acquireAsync(lockPath, options) {
  const clock = options.clock ?? systemClock;
  const deadline = clock.now() + (options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  mkdirSync2(dirname2(lockPath), { recursive: true });
  for (let attempt = 0; ; ) {
    const outcome = attemptOnce(lockPath, options, clock.now(), options.leaseMs ?? DEFAULT_LEASE_MS);
    if (outcome.kind === "acquired") return outcome.holder;
    if (outcome.kind === "retry") continue;
    if (clock.now() >= deadline) throw lockTimeout(lockPath, options);
    await new Promise((resolve5) => clock.schedule(resolve5, backoffMs(attempt)));
    attempt += 1;
  }
}
function attemptOnce(lockPath, options, now, leaseMs) {
  try {
    const holder = tryCreate(lockPath, now, leaseMs);
    if (holder !== null) return { kind: "acquired", holder };
    const snapshot = readSnapshot(lockPath, now);
    if (snapshot === null) return { kind: "retry" };
    const record = snapshot.record;
    const stale = record === null ? snapshot.ageMs > (options.staleMs ?? DEFAULT_STALE_MS) : !isProcessAlive(record.pid) || record.leaseUntil !== void 0 && now > record.leaseUntil;
    if (stale && reclaim(lockPath, snapshot.raw)) return { kind: "retry" };
    return { kind: "wait" };
  } catch (error) {
    if (hasCode2(error, "EINTR")) return { kind: "wait" };
    throw error;
  }
}
function writeRecord(holder) {
  const buf = Buffer.from(JSON.stringify(holder.record));
  ftruncateSync(holder.fd, 0);
  let offset = 0;
  while (offset < buf.length) {
    const written = writeSync(holder.fd, buf, offset, buf.length - offset, offset);
    if (written === 0) throw new Error("State lock write made no progress.");
    offset += written;
  }
}
function tryCreate(lockPath, now, leaseMs) {
  let fd;
  try {
    fd = openSync(lockPath, "wx");
  } catch (error) {
    if (hasCode2(error, "EEXIST")) return null;
    throw error;
  }
  const record = {
    pid: process.pid,
    createdAt: new Date(now).toISOString(),
    token: randomUUID(),
    ...leaseMs === void 0 ? {} : { leaseUntil: now + leaseMs }
  };
  const holder = { fd, record };
  try {
    writeRecord(holder);
  } catch (error) {
    closeSync(fd);
    try {
      unlinkSync(lockPath);
    } catch (cleanup) {
      if (!hasCode2(cleanup, "ENOENT")) throw cleanup;
    }
    throw error;
  }
  return holder;
}
function readSnapshot(lockPath, now) {
  try {
    const raw = readFileSync2(lockPath, "utf8");
    return { raw, record: parseRecord(raw), ageMs: now - statSync2(lockPath).mtimeMs };
  } catch (error) {
    if (hasCode2(error, "ENOENT")) return null;
    throw error;
  }
}
function parseRecord(raw) {
  try {
    const record = JSON.parse(raw);
    if (typeof record !== "object" || record === null) return null;
    if (!("pid" in record) || typeof record.pid !== "number" || !Number.isInteger(record.pid) || record.pid <= 0)
      return null;
    if (!("createdAt" in record) || typeof record.createdAt !== "string") return null;
    if (!("token" in record) || typeof record.token !== "string" || record.token.length === 0) return null;
    return {
      pid: record.pid,
      createdAt: record.createdAt,
      token: record.token,
      ..."leaseUntil" in record && typeof record.leaseUntil === "number" ? { leaseUntil: record.leaseUntil } : {}
    };
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}
function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (hasCode2(error, "ESRCH")) return false;
    if (hasCode2(error, "EPERM")) return true;
    throw error;
  }
}
function reclaim(lockPath, expectedRaw) {
  const current = readSnapshot(lockPath, Date.now());
  if (current === null) return true;
  if (current.raw !== expectedRaw) return false;
  try {
    unlinkSync(lockPath);
  } catch (error) {
    if (hasCode2(error, "EPERM") || hasCode2(error, "EACCES")) return false;
    if (!hasCode2(error, "ENOENT")) throw error;
  }
  return true;
}
function release(lockPath, token) {
  if (readSnapshot(lockPath, Date.now())?.record?.token !== token) return;
  try {
    unlinkSync(lockPath);
  } catch (error) {
    if (!hasCode2(error, "ENOENT")) throw error;
  }
}
function backoffMs(attempt) {
  return Math.min(100, 5 * 2 ** attempt) + Math.random() * 5;
}
function lockTimeout(lockPath, options) {
  const holder = readSnapshot(lockPath, Date.now())?.record;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const owner = holder == null ? "another process" : `pid ${holder.pid}`;
  return new UlwLoopError(
    `ulw-loop state lock ${lockPath} is held by ${owner} for more than ${timeoutMs}ms. The lock owner is still alive. Wait for its lease to expire (${options.leaseMs ?? DEFAULT_LEASE_MS} ms) and try again; never delete a lock owned by a live process.`,
    ULW_LOOP_LOCK_TIMEOUT_CODE,
    { details: { lockPath, timeoutMs, ...holder == null ? {} : { holderPid: holder.pid } } }
  );
}
function hasCode2(error, code) {
  return error instanceof Error && "code" in error && error.code === code;
}

// packages/omo-codex/plugin/components/ulw-loop/src/plan-io.ts
function readLedger2(repoRoot, scope) {
  const lockPath = ulwLoopStateLockPath(repoRoot, scope);
  if (heldLocks.getStore()?.has(lockPath)) {
    assertStateLockOwned(lockPath);
    materializeSync(ulwLoopDir(repoRoot, scope));
  }
  return readLedger(repoRoot, scope);
}
var LEGACY_OBJECTIVE_PREFIX = `Complete all ulw-loop stories in ${ULW_LOOP_DIR}/${ULW_LOOP_GOALS}: `;
var LEGACY_OBJECTIVE = `Complete all ulw-loop stories listed in ${ULW_LOOP_DIR}/${ULW_LOOP_GOALS}. Use ${ULW_LOOP_DIR}/${ULW_LOOP_LEDGER} as the durable audit trail.`;
var locks = /* @__PURE__ */ new Map();
var heldLocks = new AsyncLocalStorage();
var lockOptions = new AsyncLocalStorage();
function tokenAt(lockPath) {
  const raw = readOptional(lockPath);
  if (raw === void 0) return void 0;
  try {
    const record = JSON.parse(raw);
    return typeof record === "object" && record !== null && "token" in record && typeof record.token === "string" ? record.token : void 0;
  } catch (error) {
    if (error instanceof SyntaxError) return void 0;
    throw error;
  }
}
function assertStateLockOwned(lockPath) {
  const context = heldLocks.getStore()?.get(lockPath);
  if (context === void 0) return;
  if (tokenAt(lockPath) !== context.token)
    throw new UlwLoopError("The ulw-loop mutation lock changed owners.", "ULW_LOOP_LOCK_LOST");
}
function migrationEntries(plan) {
  for (const context of heldLocks.getStore()?.values() ?? []) {
    const entries = context.migrations.get(plan.goalsPath);
    if (entries !== void 0) {
      context.migrations.delete(plan.goalsPath);
      return entries;
    }
  }
  return [];
}
async function withUlwLoopMutationLock(repoRoot, scopeOrFn, maybeFn, options = {}) {
  const scope = typeof scopeOrFn === "function" ? void 0 : scopeOrFn;
  const fn = typeof scopeOrFn === "function" ? scopeOrFn : maybeFn;
  if (fn === void 0) throw new UlwLoopError("Missing ulw-loop mutation body.", "ULW_LOOP_LOCK_BODY_MISSING");
  const lockKey = `${repoRoot}\0${ulwLoopRelativeDir(scope)}`;
  const lockPath = ulwLoopStateLockPath(repoRoot, scope);
  const locked = () => withStateLock(
    lockPath,
    async (token) => {
      return heldLocks.run(
        new Map([...heldLocks.getStore() ?? [], [lockPath, { token, migrations: /* @__PURE__ */ new Map() }]]),
        async () => {
          for (let attempt = 0; ; attempt += 1) {
            try {
              return await fn();
            } catch (error) {
              if (!(error instanceof UlwLoopError) || error.code !== "ULW_LOOP_PUBLISH_CONFLICT") throw error;
              assertStateLockOwned(lockPath);
              if (attempt !== 0) throw error;
            }
          }
        }
      );
    },
    { ...lockOptions.getStore(), ...options }
  );
  const prior = locks.get(lockKey) ?? Promise.resolve(void 0);
  const run = prior.then(locked, locked);
  const gate = run.then(
    () => void 0,
    () => void 0
  );
  locks.set(lockKey, gate);
  void gate.then(() => {
    if (locks.get(lockKey) === gate) locks.delete(lockKey);
  });
  return run;
}
function readUlwLoopPlanSync(repoRoot, scope) {
  const path = ulwLoopGoalsPath(repoRoot, scope);
  const parsed = reconcilePlan(ulwLoopDir(repoRoot, scope));
  if (parsed === void 0) throw planMissingError(repoRelative(path, repoRoot), listUlwLoopSessionIds(repoRoot));
  if (parsed.version !== 1 || !Array.isArray(parsed.goals))
    throw new UlwLoopError(`Invalid ulw-loop plan at ${repoRelative(path, repoRoot)}.`, "ULW_LOOP_PLAN_INVALID");
  const previousObjective = parsed.codexObjective;
  if ((parsed.codexGoalMode ?? "per_story") === "aggregate" && previousObjective !== void 0 && (previousObjective === LEGACY_OBJECTIVE || previousObjective.startsWith(LEGACY_OBJECTIVE_PREFIX))) {
    parsed.codexObjective = aggregateCodexObjectiveForScope(scope);
    parsed.codexObjectiveAliases = [.../* @__PURE__ */ new Set([...parsed.codexObjectiveAliases ?? [], previousObjective])];
    heldLocks.getStore()?.get(ulwLoopStateLockPath(repoRoot, scope))?.migrations.set(parsed.goalsPath, [
      {
        at: iso(),
        kind: "aggregate_objective_migrated",
        before: { codexObjective: previousObjective },
        after: { codexObjective: parsed.codexObjective }
      }
    ]);
  }
  return parsed;
}
async function readUlwLoopPlan(repoRoot, scope) {
  if (heldLocks.getStore()?.has(ulwLoopStateLockPath(repoRoot, scope))) {
    assertStateLockOwned(ulwLoopStateLockPath(repoRoot, scope));
    await materialize(ulwLoopDir(repoRoot, scope));
  }
  return readUlwLoopPlanSync(repoRoot, scope);
}
function listUlwLoopSessionIds(repoRoot) {
  try {
    return readdirSync3(ulwLoopDir(repoRoot), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch {
    return [];
  }
}
function isSteeringKind(value) {
  return value === "steering_accepted" || value === "steering_rejected" || value === "criteria_revised" || value === "batch_updated";
}
async function findAcceptedSteeringLedgerEntry(repoRoot, key, scope) {
  return readLedger2(repoRoot, scope).find(
    (entry) => isSteeringKind(entry.kind) && entry.steering?.invariant.accepted === true && (entry.idempotencyKey === key || entry.steering.idempotencyKey === key || entry.steering.promptSignature === key)
  );
}

// packages/omo-codex/plugin/components/ulw-loop/src/plan-commit.ts
var hooks = new AsyncLocalStorage2();
async function beforePlanMutation() {
  await hooks.getStore()?.beforeMutation?.();
}
async function writeViewFile(path, content) {
  await (hooks.getStore()?.writeView ?? writeFile2)(path, content);
}
async function commit(repoRoot, scope, mutation) {
  const { plan } = mutation;
  const dir = ulwLoopDir(repoRoot, scope);
  assertStateLockOwned(ulwLoopStateLockPath(repoRoot, scope));
  await hooks.getStore()?.beforeCommit?.();
  const next = (plan.revision ?? 0) + 1;
  const brief = plan.brief ?? readOptional(join6(dir, "brief.md")) ?? "";
  const entries = [...migrationEntries(plan), ...mutation.entries].map((entry, seq) => ({
    ...entry,
    revision: next,
    id: `${next}-${seq}`
  }));
  const record = {
    version: 1,
    revision: next,
    plan: { ...plan, revision: next, brief },
    ledger: entries
  };
  mkdirSync3(join6(dir, "revisions"), { recursive: true });
  mkdirSync3(join6(dir, "tmp"), { recursive: true });
  const temp = join6(dir, "tmp", `${process.pid}-${randomUUID2()}.json`);
  try {
    writeFileSync2(temp, `${JSON.stringify(record)}
`, { flag: "wx" });
    try {
      (hooks.getStore()?.link ?? linkSync)(temp, join6(dir, "revisions", `${String(next).padStart(8, "0")}.json`));
    } catch (error) {
      if (hasCode(error, "EEXIST"))
        throw new UlwLoopError("Another writer published the read revision.", "ULW_LOOP_PUBLISH_CONFLICT", {
          cause: error
        });
      if (["EPERM", "ENOTSUP", "EXDEV"].some((code) => hasCode(error, code)))
        throw new UlwLoopError(
          "Immutable ulw-loop publication requires atomic hard links.",
          "ULW_LOOP_PUBLISH_UNSUPPORTED_FS",
          { cause: error }
        );
      throw error;
    }
  } finally {
    rmSync(temp, { force: true });
  }
  plan.revision = next;
  plan.brief = brief;
  for (const [index, entry] of mutation.entries.entries())
    Object.assign(entry, entries[index + entries.length - mutation.entries.length]);
  await hooks.getStore()?.afterCommit?.();
  await materialize(dir);
  ensureEvidenceIgnored(repoRoot);
}
function viewContents(dir) {
  const plan = reconcilePlan(dir);
  if (plan === void 0 || readRecords(dir).length === 0) return [];
  const ledger = readLedgerAt(dir);
  assertProjectionComplete(plan, ledger);
  const views = [
    ["goals.json", `${JSON.stringify(plan, null, 2)}
`],
    ["ledger.jsonl", ledger.length === 0 ? "" : `${ledger.map((entry) => JSON.stringify(entry)).join("\n")}
`],
    ["brief.md", plan.brief ?? readOptional(join6(dir, "brief.md")) ?? ""]
  ];
  return views.filter(([name, content]) => readOptional(join6(dir, name)) !== content);
}
function materializeSync(dir) {
  for (const [name, content] of viewContents(dir)) {
    mkdirSync3(join6(dir, "tmp"), { recursive: true });
    const temp = join6(dir, "tmp", `${process.pid}-${randomUUID2()}-${name}`);
    try {
      writeFileSync2(temp, content, { flag: "wx" });
      renameSync(temp, join6(dir, name));
    } finally {
      rmSync(temp, { force: true });
    }
  }
}
async function materialize(dir) {
  for (const [name, content] of viewContents(dir)) {
    mkdirSync3(join6(dir, "tmp"), { recursive: true });
    const temp = join6(dir, "tmp", `${process.pid}-${randomUUID2()}-${name}`);
    try {
      await writeViewFile(temp, content);
      await rename(temp, join6(dir, name));
    } finally {
      rmSync(temp, { force: true });
    }
  }
}

// packages/omo-codex/plugin/components/ulw-loop/src/evidence.ts
function ulwLoopFail(message, code, details) {
  throw new UlwLoopError(message, code, { details });
}
function ledgerKind(status) {
  switch (status) {
    case "pass":
      return "evidence_captured";
    case "fail":
      return "criterion_failed";
    case "blocked":
      return "criterion_blocked";
    default:
      return ulwLoopFail("Invalid criterion status.", "ULW_LOOP_CRITERION_STATUS_INVALID", { status });
  }
}
function findGoal(plan, goalId) {
  const goal3 = plan.goals.find((candidate) => candidate.id === goalId);
  return goal3 ?? ulwLoopFail(`UlwLoop goal not found: ${goalId}.`, "ULW_LOOP_GOAL_NOT_FOUND", { goalId });
}
function findCriterion(goal3, criterionId2) {
  const criterion = goal3.successCriteria.find((candidate) => candidate.id === criterionId2);
  return criterion ?? ulwLoopFail(`Success criterion not found: ${criterionId2}.`, "ULW_LOOP_CRITERION_NOT_FOUND", {
    goalId: goal3.id,
    criterionId: criterionId2
  });
}
function nonEmptyEvidence(evidence) {
  const trimmed = evidence.trim();
  return trimmed || ulwLoopFail("Evidence must be a non-empty string.", "ULW_LOOP_EVIDENCE_REQUIRED", {});
}
async function recordEvidence(repoRoot, args, scope) {
  return withUlwLoopMutationLock(repoRoot, scope, async () => {
    const plan = await readUlwLoopPlan(repoRoot, scope);
    const goal3 = findGoal(plan, args.goalId);
    const criterion = findCriterion(goal3, args.criterionId);
    const evidence = nonEmptyEvidence(args.evidence);
    const artifacts = resolveEvidenceArtifacts(repoRoot, args.artifacts);
    const kind = ledgerKind(args.status);
    const prevStatus = criterion.status;
    const capturedAt = iso();
    criterion.status = args.status;
    criterion.capturedEvidence = evidence;
    criterion.capturedAt = capturedAt;
    if (args.notes !== void 0) criterion.notes = args.notes;
    if (artifacts !== void 0) criterion.artifacts = artifacts;
    else delete criterion.artifacts;
    goal3.updatedAt = capturedAt;
    plan.updatedAt = capturedAt;
    const ledgerEntry2 = {
      at: capturedAt,
      kind,
      goalId: goal3.id,
      criterionId: criterion.id,
      criterionStatus: args.status,
      evidence,
      capturedEvidence: evidence,
      ...artifacts === void 0 ? {} : { artifacts },
      before: { status: prevStatus },
      after: { goalId: goal3.id, criterionId: criterion.id, status: args.status, evidence, capturedAt, prevStatus }
    };
    await commit(repoRoot, scope, { plan, entries: [ledgerEntry2] });
    return { plan, goal: goal3, criterion, ledgerEntry: ledgerEntry2 };
  });
}
function unresolvedCriteriaOf(goal3) {
  return goal3.successCriteria.filter((criterion) => criterion.status !== "pass");
}
function unresolvedEssentialCriteriaOf(goal3) {
  const essentialCriteria = new Set(essentialCriteriaOf(goal3).map((criterion) => criterion.id));
  return goal3.successCriteria.filter(
    (criterion) => essentialCriteria.has(criterion.id) && criterion.status !== "pass"
  );
}
function requireAllCriteriaPass(goal3) {
  if (hasAllCriteriaPass(goal3)) return;
  throw new UlwLoopError(`Goal ${goal3.id} has unresolved success criteria.`, "ulw_loop_criteria_not_all_pass", {
    details: {
      goalId: goal3.id,
      unresolved: unresolvedCriteriaOf(goal3).map((criterion) => ({ id: criterion.id, status: criterion.status }))
    }
  });
}
function requireAllPlanCriteriaPass(plan) {
  const unresolved = plan.goals.flatMap(
    (goal3) => unresolvedCriteriaOf(goal3).map((criterion) => ({
      goalId: goal3.id,
      id: criterion.id,
      status: criterion.status
    }))
  );
  if (unresolved.length === 0) return;
  throw new UlwLoopError("Ulw-loop aggregate has unresolved success criteria.", "ulw_loop_criteria_not_all_pass", {
    details: { unresolved }
  });
}
function requireEssentialCriteriaPass(goal3) {
  if (hasEssentialCriteriaPass(goal3)) return;
  throw new UlwLoopError(
    `Goal ${goal3.id} has unresolved essential success criteria.`,
    "ulw_loop_criteria_not_all_pass",
    {
      details: {
        goalId: goal3.id,
        unresolved: unresolvedEssentialCriteriaOf(goal3).map((criterion) => ({
          id: criterion.id,
          status: criterion.status
        }))
      }
    }
  );
}

// packages/omo-codex/plugin/components/ulw-loop/src/quality-gate-artifacts.ts
import { resolve as resolve3 } from "node:path";

// packages/omo-codex/plugin/components/ulw-loop/src/quality-gate-fields.ts
var PLACEHOLDER_PATTERN = /^(?:<replace:[^>]+>|placeholder|todo|tbd|n\/a|stub)$/i;
var activeCollector;
function withQualityGateCollector(operation) {
  const previous = activeCollector;
  const collector = { defects: [], poisonedFields: /* @__PURE__ */ new Set(), poisonedArtifactKinds: /* @__PURE__ */ new Set() };
  activeCollector = collector;
  try {
    const result = operation();
    if (collector.defects.length === 0) return result;
    throwQualityGateDefects(collector.defects);
  } finally {
    activeCollector = previous;
  }
}
function throwQualityGateDefects(defects) {
  const uniqueDefects = [
    ...new Map(defects.map((defect) => [`${defect.field}\0${defect.message}`, defect])).values()
  ];
  const fields = uniqueDefects.slice(0, 25);
  const truncated = uniqueDefects.length > fields.length;
  const message = [
    `Final quality gate has ${fields.length}${truncated ? "+" : ""} validation defects:`,
    ...fields.map((item) => `- ${item.field}: ${item.message}`)
  ].join("\n");
  throw new UlwLoopError(message, "ULW_LOOP_QUALITY_GATE_INVALID", {
    details: { field: fields[0]?.field, fields, ...truncated ? { truncated: true } : {} }
  });
}
function invalid(message, field) {
  if (activeCollector === void 0)
    throw new UlwLoopError(message, "ULW_LOOP_QUALITY_GATE_INVALID", { details: { field } });
  activeCollector.defects.push({ field, message });
  activeCollector.poisonedFields.add(field);
  return void 0;
}
function isPoisoned(field) {
  return activeCollector?.poisonedFields.has(field) ?? false;
}
function markPoisonedArtifactKind(id) {
  activeCollector?.poisonedArtifactKinds.add(id);
}
function isPoisonedArtifactKind(id) {
  return activeCollector?.poisonedArtifactKinds.has(id) ?? false;
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function section(value, field) {
  if (isRecord(value)) return value;
  invalid(
    `Final quality gate is missing ${field} evidence (accepted input: a bare object with manualQa/gateReview/iteration/criteriaCoverage and optional codeReview, or the same object under a top-level "qualityGate" key).`,
    field
  );
  return {};
}
function textField(value, field) {
  if (typeof value !== "string" || value.trim() === "") {
    invalid(`Final quality gate requires non-empty ${field}.`, field);
    return "";
  }
  const trimmed = value.trim();
  if (PLACEHOLDER_PATTERN.test(trimmed)) invalid(`Final quality gate rejects placeholder ${field}.`, field);
  return trimmed;
}
function numberField(value, field) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  invalid(`Final quality gate requires numeric ${field}.`, field);
  return 0;
}
function stringArray(value, field) {
  if (!Array.isArray(value) || value.length === 0) {
    invalid(`Final quality gate requires ${field}.`, field);
    return [];
  }
  return value.map((item) => textField(item, field));
}
function emptyBlockers(value, field) {
  if (Array.isArray(value) && value.length === 0) return [];
  invalid(`${field} must be empty.`, field);
  return [];
}
function literal(value, expected, field) {
  if (value === expected) return expected;
  invalid(`${field} must be ${String(expected)}.`, field);
  return expected;
}

// packages/omo-codex/plugin/components/ulw-loop/src/quality-gate-artifacts.ts
var SUPPORTED_SURFACES = ["cli", "http", "tmux", "browser", "gui", "data"];
var SUPPORTED_KINDS = [
  "cli-transcript",
  "log",
  "screenshot",
  "image",
  "http-dump",
  "data-diff"
];
var COMPATIBLE_KINDS = {
  cli: ["cli-transcript", "log"],
  tmux: ["cli-transcript", "log"],
  http: ["http-dump"],
  browser: ["screenshot", "image"],
  gui: ["screenshot", "image"],
  data: ["data-diff"]
};
function isSupportedSurface(value) {
  return SUPPORTED_SURFACES.some((surface) => surface === value);
}
function isSupportedKind(value) {
  return SUPPORTED_KINDS.some((kind) => kind === value);
}
function surfaceField(value, field) {
  if (isSupportedSurface(value)) return value;
  invalid(`${field} must be a supported manual QA surface (${SUPPORTED_SURFACES.join(", ")}).`, field);
  return "cli";
}
function kindField(value, field) {
  if (isSupportedKind(value)) return value;
  invalid(
    `${field} must be a supported artifact kind (${SUPPORTED_KINDS.join(", ")}); review/QA reports belong in codeReview.reportPath or gateReview.reportPath, not artifactRefs.`,
    field
  );
  return "log";
}
function compatibleKindsFor(surface) {
  return COMPATIBLE_KINDS[surface];
}
function artifactCompatible(surface, kind) {
  return compatibleKindsFor(surface).includes(kind);
}
function checkFile(path, field, opts) {
  if (opts?.repoRoot === void 0 || opts.fs === void 0 || isPoisoned(field)) return;
  const absolute = resolve3(opts.repoRoot, path);
  if (!opts.fs.existsSync(absolute)) {
    invalid(`${field} must point to an existing artifact.`, field);
    return;
  }
  if (opts.fs.statSync(absolute).size <= 0) invalid(`${field} must point to a non-empty artifact.`, field);
  if (opts.currentAttemptDir !== void 0 && !isWithinAttemptDir(absolute, resolve3(opts.repoRoot, opts.currentAttemptDir)))
    invalid(
      `${field} (${path}) must point to an artifact from the current attempt (${opts.currentAttemptDir}).`,
      field
    );
}
function artifactMap(refs) {
  const byId = /* @__PURE__ */ new Map();
  for (const ref of refs) {
    if (byId.has(ref.id)) invalid(`manualQa.artifactRefs contains duplicate ${ref.id}.`, "manualQa.artifactRefs");
    byId.set(ref.id, ref);
  }
  return byId;
}
function parseArtifactRefs(value, opts) {
  if (!Array.isArray(value) || value.length === 0) {
    invalid("manualQa.artifactRefs must not be empty.", "manualQa.artifactRefs");
    return [];
  }
  return value.flatMap((item, index) => {
    const prefix = `manualQa.artifactRefs[${index}]`;
    const ref = section(item, prefix);
    if (isPoisoned(prefix)) return [];
    const pathField = `${prefix}.path`;
    const idField = `${prefix}.id`;
    const kindFieldName = `${prefix}.kind`;
    const descriptionField = `${prefix}.description`;
    const path = textField(ref["path"], pathField);
    const id = textField(ref["id"], idField);
    const kind = kindField(ref["kind"], kindFieldName);
    if (isPoisoned(kindFieldName)) markPoisonedArtifactKind(id);
    const description = textField(ref["description"], descriptionField);
    checkFile(path, pathField, opts);
    return [{ id, kind, description, path }];
  });
}
function referencedArtifacts(value, field, byId) {
  const ids = stringArray(value, field);
  if (isPoisoned(field)) return [];
  return ids.flatMap((id) => {
    const artifact = byId.get(id);
    if (artifact === void 0) {
      invalid(`${field} references unknown artifact ${id}.`, field);
      return [];
    }
    return [artifact];
  });
}

// packages/omo-codex/plugin/components/ulw-loop/src/quality-gate-verdicts.ts
function passedVerdict(value, field) {
  if (value === "not_applicable") {
    invalid(`${field} must not be not_applicable.`, field);
    return "passed";
  }
  return literal(value, "passed", field);
}
function codeQualityStatusField(value, field) {
  if (value === "CLEAR" || value === "WATCH") return value;
  invalid(`${field} must be CLEAR or WATCH.`, field);
  return "CLEAR";
}
function adversarialVerdict(row, field) {
  const value = row["verdict"];
  if (value === "passed") return { verdict: "passed" };
  if (value === "not_applicable") {
    return { verdict: "not_applicable", reason: textField(row["reason"], `${field}.reason`) };
  }
  invalid(`${field} must be passed or not_applicable with a reason.`, field);
  return { verdict: "passed" };
}

// packages/omo-codex/plugin/components/ulw-loop/src/surface.ts
import { existsSync as existsSync4, readFileSync as readFileSync3 } from "node:fs";
import { dirname as dirname3, join as join7 } from "node:path";
import { fileURLToPath } from "node:url";
var REVIEWER_ROLES_BY_SURFACE = {
  lazycodex: {
    codeReview: "lazycodex-code-reviewer",
    manualQa: "lazycodex-qa-executor",
    gateReview: "lazycodex-gate-reviewer"
  },
  "omo-senpi": {
    codeReview: "omo-native-code-reviewer",
    manualQa: "omo-native-qa-executor",
    gateReview: "omo-native-gate-reviewer"
  }
};
var LEGACY_REVIEWER_AGENT_ALIASES = {
  "omo-senpi-code-reviewer": REVIEWER_ROLES_BY_SURFACE["omo-senpi"].codeReview,
  "omo-senpi-qa-executor": REVIEWER_ROLES_BY_SURFACE["omo-senpi"].manualQa,
  "omo-senpi-gate-reviewer": REVIEWER_ROLES_BY_SURFACE["omo-senpi"].gateReview
};
var CANONICAL_GATE_REVIEW_NAMES = Object.values(REVIEWER_ROLES_BY_SURFACE).map((roles) => roles.gateReview);
var GATE_REVIEWER_AGENT_NAMES = /* @__PURE__ */ new Set([
  ...CANONICAL_GATE_REVIEW_NAMES,
  ...Object.entries(LEGACY_REVIEWER_AGENT_ALIASES).filter(([, canonical]) => CANONICAL_GATE_REVIEW_NAMES.includes(canonical)).map(([legacy]) => legacy)
]);
var REQUIRED_GATE_SECTIONS_BY_SURFACE = {
  lazycodex: ["manualQa", "gateReview", "iteration", "criteriaCoverage"],
  "omo-senpi": ["manualQa", "gateReview", "iteration", "criteriaCoverage"]
};
var OPTIONAL_GATE_SECTIONS_BY_SURFACE = {
  lazycodex: ["codeReview"],
  "omo-senpi": []
};
var GATE_SECTION_BY_ACCEPTOR = {
  lazycodex: {
    codeReview: [REVIEWER_ROLES_BY_SURFACE.lazycodex.codeReview, "main-session"],
    manualQa: [REVIEWER_ROLES_BY_SURFACE.lazycodex.manualQa, "main-session"],
    gateReview: [
      REVIEWER_ROLES_BY_SURFACE.lazycodex.gateReview,
      "category:deep",
      // Legacy split names (#16620): gate evidence written before the merge still names them.
      "category:deep-high",
      "category:deep-low",
      "category:unspecified-high",
      "category:unspecified-low",
      "main-session"
    ]
  },
  "omo-senpi": {
    manualQa: ["main-session"],
    gateReview: [
      "oh-my-claude:gate-reviewer",
      "oh-my-claude:unspecified-high",
      "oh-my-claude:unspecified-low",
      "category:deep",
      // Legacy split names (#16620): gate evidence written before the merge still names them.
      "category:deep-high",
      "category:deep-low",
      "category:unspecified-high",
      "category:unspecified-low"
    ]
  }
};
var SURFACE_MARKER_FILENAME = "surface.json";
var SURFACE_ENV_KEY = "OMO_AGENT_TOOLKIT_SURFACE";
function parseSurface(value) {
  return value === "lazycodex" || value === "omo-senpi" ? value : null;
}
function resolveToolkitSurface(options) {
  const env = options?.env ?? process.env;
  const fromEnv = parseSurface(env[SURFACE_ENV_KEY]);
  if (fromEnv !== null) return fromEnv;
  const entryDir = options?.entryDir ?? dirname3(fileURLToPath(import.meta.url));
  const markerPath = join7(entryDir, SURFACE_MARKER_FILENAME);
  return readMarkerSurface(markerPath) ?? "lazycodex";
}
function readMarkerSurface(markerPath) {
  try {
    if (!existsSync4(markerPath)) return null;
    const parsed = JSON.parse(readFileSync3(markerPath, "utf8"));
    return parseSurface(parsed["surface"]);
  } catch (error) {
    if (error instanceof Error) return null;
    throw error;
  }
}

// packages/omo-codex/plugin/components/ulw-loop/src/quality-gate-blockers.ts
var BLOCKER_FIELD_KEYS = "blocker blockerSignature blockerEvidence blockerOccurrences blockedAt".split(" ");
var URL_PATTERN = /https?:\/\/\S+/g;
var PUNCTUATION_PATTERN = /[`"'()[\]{}:,;]/g;
var WHITESPACE_PATTERN = /\s+/g;
var AUTH_PATTERN = /\b(auth\w*|credential\w*|token|permission\w*|scope\w*|access|unauthorized|forbidden|401|403)\b/;
var MISSING_PATTERN = /\b(unset|missing|required|requires|without|omit\w*|not set|not available|no read packages|read packages)\b/;
var GHCR_PATTERN = /\b(ghcr|github container registry|read packages|imagepullsecret|package api|anonymous|container image)\b/;
var GHCR_401_PATTERN = /\b(401|unauthorized|anonymous pull|authentication required)\b/;
var GHCR_403_PATTERN = /\b(403|forbidden|read packages|package api)\b/;
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function normalizeBlockerEvidence(evidence) {
  const withoutUrls = evidence.toLowerCase().replace(URL_PATTERN, " ");
  const withoutPunctuation = withoutUrls.replace(PUNCTUATION_PATTERN, " ");
  return withoutPunctuation.replace(WHITESPACE_PATTERN, " ").trim();
}
function classifyExternalAuthorizationBlocker(evidence) {
  const normalized = normalizeBlockerEvidence(evidence);
  if (!normalized || !AUTH_PATTERN.test(normalized) || !MISSING_PATTERN.test(normalized)) return null;
  if (!GHCR_PATTERN.test(normalized)) return "EXTERNAL_AUTHORIZATION_REQUIRED";
  const status401 = GHCR_401_PATTERN.test(normalized) ? "HTTP_401_ANONYMOUS" : null;
  const status403 = GHCR_403_PATTERN.test(normalized) ? "HTTP_403_NO_READ_PACKAGES" : null;
  const status = [status401, status403].filter((part) => part !== null).join("+");
  return `GHCR_PULL_ACCESS:${status || "AUTHORIZATION_REQUIRED"}:GHCR_VISIBILITY_OR_CREDENTIAL_REQUIRED`;
}
function nestedBlockerSignature(goal3) {
  const blocker = Reflect.get(goal3, "blocker");
  const signature = isRecord2(blocker) ? blocker["signature"] : null;
  return typeof signature === "string" ? signature : null;
}
function sameBlockerOccurrences(plan, signature) {
  return plan.goals.filter((goal3) => goal3.blockerSignature === signature || nestedBlockerSignature(goal3) === signature).length;
}
function clearGoalBlockerFields(goal3) {
  for (const key of BLOCKER_FIELD_KEYS) Reflect.deleteProperty(goal3, key);
}

// packages/omo-codex/plugin/components/ulw-loop/src/quality-gate.ts
function reviewerAcceptorField(value, surface, sectionName) {
  const field = `${sectionName}.by`;
  const accepted = GATE_SECTION_BY_ACCEPTOR[surface][sectionName];
  if (typeof value !== "string" || value.trim() === "") {
    textField(value, field);
    return accepted?.[0] ?? "";
  }
  const actual = textField(value, field);
  if (accepted === void 0 || !accepted.includes(actual))
    invalid(`${field} must be one of ${accepted?.join(", ") ?? "the configured reviewers"}.`, field);
  return actual;
}
function validateQualityGate(input, opts) {
  return withQualityGateCollector(() => validateQualityGateUncollected(input, opts));
}
function validateQualityGateUncollected(input, opts) {
  const surface = opts?.reviewerSurface ?? "lazycodex";
  const raw = input;
  const gate = section(
    raw && typeof raw === "object" && "qualityGate" in raw ? raw["qualityGate"] : input,
    "qualityGate"
  );
  for (const name of REQUIRED_GATE_SECTIONS_BY_SURFACE[surface]) section(gate[name], name);
  for (const name of Object.keys(gate)) {
    if (name === "codeReview" && !OPTIONAL_GATE_SECTIONS_BY_SURFACE[surface].includes(name))
      invalid("The gate has no codeReview lane.", name);
  }
  if (surface === "omo-senpi" && gate["codeReview"] !== void 0)
    invalid("The gate has no codeReview lane.", "codeReview");
  const manualQa = section(gate["manualQa"], "manualQa");
  const gateReview = section(gate["gateReview"], "gateReview");
  const iteration = section(gate["iteration"], "iteration");
  const coverage = section(gate["criteriaCoverage"], "criteriaCoverage");
  const codeReview = gate["codeReview"] !== void 0 ? section(gate["codeReview"], "codeReview") : void 0;
  const manualQaBy = reviewerAcceptorField(manualQa["by"], surface, "manualQa");
  const gateReviewBy = reviewerAcceptorField(gateReview["by"], surface, "gateReview");
  const manualQaEvidence = textField(manualQa["evidence"], "manualQa.evidence");
  const gateReviewEvidence = textField(gateReview["evidence"], "gateReview.evidence");
  const totalCriteria = numberField(coverage["totalCriteria"], "criteriaCoverage.totalCriteria");
  const passCount = numberField(coverage["passCount"], "criteriaCoverage.passCount");
  if (!isPoisoned("criteriaCoverage.passCount") && passCount < totalCriteria)
    invalid("criteriaCoverage.passCount must cover totalCriteria.", "criteriaCoverage.passCount");
  const artifactRefs = parseArtifactRefs(manualQa["artifactRefs"], opts);
  const byId = artifactMap(artifactRefs);
  const surfaceEvidence = parseSurfaceEvidence(manualQa["surfaceEvidence"], byId);
  const adversarialCases = parseAdversarialCases(manualQa["adversarialCases"], byId);
  const gateReportPath = textField(gateReview["reportPath"], "gateReview.reportPath");
  if (!isPoisoned("gateReview.reportPath")) checkFile(gateReportPath, "gateReview.reportPath", opts);
  const common = {
    manualQa: {
      by: manualQaBy,
      status: literal(manualQa["status"], "passed", "manualQa.status"),
      evidence: manualQaEvidence,
      surfaceEvidence,
      adversarialCases,
      artifactRefs
    },
    gateReview: {
      by: gateReviewBy,
      recommendation: literal(gateReview["recommendation"], "APPROVE", "gateReview.recommendation"),
      reportPath: gateReportPath,
      evidence: gateReviewEvidence,
      blockers: emptyBlockers(gateReview["blockers"], "gateReview.blockers")
    },
    iteration: {
      fullRerun: literal(iteration["fullRerun"], true, "iteration.fullRerun"),
      status: literal(iteration["status"], "passed", "iteration.status"),
      rerunCommands: stringArray(iteration["rerunCommands"], "iteration.rerunCommands"),
      evidence: textField(iteration["evidence"], "iteration.evidence")
    },
    criteriaCoverage: {
      totalCriteria,
      passCount,
      originalIntent: textField(coverage["originalIntent"], "criteriaCoverage.originalIntent"),
      desiredOutcome: textField(coverage["desiredOutcome"], "criteriaCoverage.desiredOutcome"),
      userOutcomeReview: textField(coverage["userOutcomeReview"], "criteriaCoverage.userOutcomeReview"),
      adversarialClassesCovered: stringArray(
        coverage["adversarialClassesCovered"],
        "criteriaCoverage.adversarialClassesCovered"
      )
    }
  };
  if (surface === "omo-senpi") return { surface, ...common };
  if (codeReview === void 0) return { surface, ...common };
  const codeReportPath = textField(codeReview["reportPath"], "codeReview.reportPath");
  checkFile(codeReportPath, "codeReview.reportPath", opts);
  return {
    surface,
    ...common,
    codeReview: {
      by: reviewerAcceptorField(codeReview["by"], surface, "codeReview"),
      recommendation: literal(codeReview["recommendation"], "APPROVE", "codeReview.recommendation"),
      codeQualityStatus: codeQualityStatusField(codeReview["codeQualityStatus"], "codeReview.codeQualityStatus"),
      reportPath: codeReportPath,
      evidence: textField(codeReview["evidence"], "codeReview.evidence"),
      blockers: emptyBlockers(codeReview["blockers"], "codeReview.blockers")
    }
  };
}
function parseSurfaceEvidence(value, byId) {
  if (!Array.isArray(value) || value.length === 0) {
    invalid("manualQa.surfaceEvidence must not be empty.", "manualQa.surfaceEvidence");
    return [];
  }
  return value.flatMap((item, index) => {
    const row = section(item, `manualQa.surfaceEvidence[${index}]`);
    if (isPoisoned(`manualQa.surfaceEvidence[${index}]`)) return [];
    const surface = surfaceField(row["surface"], `manualQa.surfaceEvidence[${index}].surface`);
    const artifacts = referencedArtifacts(
      row["artifactRefs"],
      `manualQa.surfaceEvidence[${index}].artifactRefs`,
      byId
    );
    for (const artifact of artifacts) {
      if (isPoisoned(`manualQa.surfaceEvidence[${index}].surface`) || isPoisonedArtifactKind(artifact.id)) continue;
      if (!artifactCompatible(surface, artifact.kind)) {
        invalid(
          `manualQa.surfaceEvidence ${surface} artifact ${artifact.kind} is incompatible; surface "${surface}" accepts artifact kinds: ${compatibleKindsFor(surface).join(", ")}.`,
          "manualQa.surfaceEvidence"
        );
      }
    }
    return {
      id: textField(row["id"], `manualQa.surfaceEvidence[${index}].id`),
      criterionRef: textField(row["criterionRef"], `manualQa.surfaceEvidence[${index}].criterionRef`),
      surface,
      invocation: textField(row["invocation"], `manualQa.surfaceEvidence[${index}].invocation`),
      verdict: passedVerdict(row["verdict"], `manualQa.surfaceEvidence[${index}].verdict`),
      artifactRefs: artifacts.map((artifact) => artifact.id)
    };
  });
}
function parseAdversarialCases(value, byId) {
  if (!Array.isArray(value) || value.length === 0) {
    invalid("manualQa.adversarialCases must not be empty.", "manualQa.adversarialCases");
    return [];
  }
  return value.flatMap((item, index) => {
    const row = section(item, `manualQa.adversarialCases[${index}]`);
    if (isPoisoned(`manualQa.adversarialCases[${index}]`)) return [];
    const artifacts = referencedArtifacts(
      row["artifactRefs"],
      `manualQa.adversarialCases[${index}].artifactRefs`,
      byId
    );
    const verdictInfo = adversarialVerdict(row, `manualQa.adversarialCases[${index}]`);
    return {
      id: textField(row["id"], `manualQa.adversarialCases[${index}].id`),
      criterionRef: textField(row["criterionRef"], `manualQa.adversarialCases[${index}].criterionRef`),
      scenario: textField(row["scenario"], `manualQa.adversarialCases[${index}].scenario`),
      expectedBehavior: textField(row["expectedBehavior"], `manualQa.adversarialCases[${index}].expectedBehavior`),
      verdict: verdictInfo.verdict,
      ...verdictInfo.reason === void 0 ? {} : { reason: verdictInfo.reason },
      artifactRefs: artifacts.map((artifact) => artifact.id)
    };
  });
}

// packages/omo-codex/plugin/components/ulw-loop/src/cli-arg-parser.ts
import { readFile as readFile3 } from "node:fs/promises";
var VALUE_FLAGS = new Set(
  "--brief --brief-file --session-id --codex-goal-mode --validation-batch-json --goal --goal-id --criterion-id --status --evidence --notes --codex-goal-json --quality-gate-json --kind --rationale --title --objective --target-goal-id --source --after-json --directive-json --directive-file --idempotency-key --proposals-json".split(
    " "
  )
);
var SUBCOMMANDS = new Set(
  "create-goals status complete-goals criteria record-evidence checkpoint steer add-goal record-review-blockers".split(
    " "
  )
);
function looksLikeJson(value) {
  const trimmed = value.trim();
  return trimmed.startsWith("{") || trimmed.startsWith("[");
}
async function readJsonInput(value) {
  if (value === void 0) return void 0;
  try {
    return JSON.parse(looksLikeJson(value) ? value : await readFile3(value, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    throw new UlwLoopError(`Invalid JSON input: ${message}`, "ULW_LOOP_JSON_INPUT_INVALID", { cause: error });
  }
}

// packages/omo-codex/plugin/components/ulw-loop/src/validation-batch.ts
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function read(value, key) {
  return Object.entries(value).find(([name]) => name === key)?.[1];
}
function text(value, key) {
  const candidate = read(value, key);
  return typeof candidate === "string" && candidate.trim().length > 0 ? candidate.trim() : void 0;
}
function strings(value, key) {
  const candidate = read(value, key);
  return Array.isArray(candidate) && candidate.every((item) => typeof item === "string" && item.trim().length > 0) ? candidate.map((item) => item.trim()) : void 0;
}
async function parseValidationBatches(input, goals) {
  const raw = await readJsonInput(input);
  if (raw === void 0) return void 0;
  if (!Array.isArray(raw)) fail2("validationBatchesJson must be a JSON array.");
  const batches = raw.map(batchFromObject);
  validateBatches(batches, goals);
  return batches;
}
function batchFromObject(value) {
  if (!isObject(value)) fail2("validation batch entries must be objects.");
  const batchId = text(value, "batchId");
  const memberIds = strings(value, "memberIds");
  const finalGoalId = text(value, "finalGoalId");
  if (batchId === void 0) fail2("validation batch requires batchId.");
  if (memberIds === void 0 || memberIds.length < 2) fail2("validation batch requires at least two memberIds.");
  if (finalGoalId === void 0) fail2("validation batch requires finalGoalId.");
  return { batchId, memberIds, finalGoalId };
}
function validateBatches(batches, goals) {
  const goalIds = new Set(goals.map((goal3) => goal3.id));
  const batchIds = /* @__PURE__ */ new Set();
  const members = /* @__PURE__ */ new Set();
  for (const batch of batches) {
    if (batchIds.has(batch.batchId)) fail2(`duplicate validation batch id: ${batch.batchId}.`);
    batchIds.add(batch.batchId);
    if (new Set(batch.memberIds).size !== batch.memberIds.length)
      fail2(`validation batch ${batch.batchId} has duplicate memberIds.`);
    if (!batch.memberIds.includes(batch.finalGoalId))
      fail2(
        `validation batch ${batch.batchId} finalGoalId must be a member.`,
        "ULW_LOOP_VALIDATION_BATCH_FINAL_NOT_MEMBER"
      );
    for (const memberId of batch.memberIds) {
      if (!goalIds.has(memberId))
        fail2(
          `validation batch ${batch.batchId} references unknown goal: ${memberId}.`,
          "ULW_LOOP_VALIDATION_BATCH_MEMBER_UNKNOWN"
        );
      if (members.has(memberId))
        fail2(`goal appears in multiple validation batches: ${memberId}.`, "ULW_LOOP_VALIDATION_BATCH_OVERLAP");
      members.add(memberId);
    }
  }
}
function updateBatchesAfterSupersede(plan, targetId, replacementIds) {
  if (replacementIds.length === 0 || plan.validationBatches === void 0) return;
  plan.validationBatches = plan.validationBatches.map((batch) => {
    if (!batch.memberIds.includes(targetId)) return batch;
    const memberIds = batch.memberIds.flatMap((id) => id === targetId ? [...replacementIds] : [id]);
    const replacementFinalGoalId = replacementIds[replacementIds.length - 1] ?? batch.finalGoalId;
    const finalGoalId = batch.finalGoalId === targetId ? replacementFinalGoalId : batch.finalGoalId;
    return { batchId: batch.batchId, memberIds, finalGoalId };
  });
}
function batchUpdateLedgerEntry(before, after3, at) {
  if (JSON.stringify(before.validationBatches ?? []) === JSON.stringify(after3.validationBatches ?? [])) return null;
  return {
    at,
    kind: "batch_updated",
    before: before.validationBatches ?? [],
    after: after3.validationBatches ?? [],
    message: "Validation batch membership updated after steering."
  };
}
function batchOf(plan, goalId) {
  return plan.validationBatches?.find((batch) => batch.memberIds.includes(goalId));
}
function batchClosedBy(plan, goalId) {
  const batch = batchOf(plan, goalId);
  return batch?.finalGoalId === goalId ? batch : void 0;
}
function requireBatchFinalReady(plan, goal3) {
  const batch = batchClosedBy(plan, goal3.id);
  if (batch === void 0) return;
  const open = batch.memberIds.filter((id) => id !== goal3.id && !memberResolved(plan, id));
  if (open.length > 0)
    throw new UlwLoopError("Validation batch has unresolved members.", "ULW_LOOP_VALIDATION_BATCH_OPEN", {
      details: { batchId: batch.batchId, open }
    });
}
function requireAllValidationBatchesClosed(plan, closingGoalId) {
  const open = (plan.validationBatches ?? []).filter(
    (batch) => batch.memberIds.some((id) => id !== closingGoalId && !memberResolved(plan, id))
  );
  if (open.length > 0)
    throw new UlwLoopError("Validation batches remain open.", "ULW_LOOP_VALIDATION_BATCH_OPEN", {
      details: { batchIds: open.map((batch) => batch.batchId) }
    });
}
function requireBatchGate(plan, goal3, gate) {
  const batch = batchClosedBy(plan, goal3.id);
  if (batch === void 0) return;
  const members = batch.memberIds.map((id) => plan.goals.find((item) => item.id === id)).filter((item) => item !== void 0);
  const pending = members.flatMap(
    (member) => member.successCriteria.filter((criterion) => criterion.status !== "pass").map((criterion) => `${member.id}:${criterion.id}`)
  );
  if (pending.length > 0)
    throw new UlwLoopError(
      "Validation batch criteria remain pending.",
      "ULW_LOOP_VALIDATION_BATCH_CRITERIA_PENDING",
      { details: { batchId: batch.batchId, pending } }
    );
  const totalCriteria = members.reduce((sum, member) => sum + member.successCriteria.length, 0);
  const passCount = members.reduce(
    (sum, member) => sum + member.successCriteria.filter((criterion) => criterion.status === "pass").length,
    0
  );
  if (gate.criteriaCoverage.totalCriteria !== totalCriteria || gate.criteriaCoverage.passCount !== passCount)
    throw new UlwLoopError(
      "Validation batch gate coverage does not match member criteria.",
      "ULW_LOOP_VALIDATION_BATCH_GATE_MISMATCH",
      { details: { batchId: batch.batchId, expected: { totalCriteria, passCount }, actual: gate.criteriaCoverage } }
    );
}
function memberResolved(plan, goalId) {
  const goal3 = plan.goals.find((candidate) => candidate.id === goalId);
  return goal3 !== void 0 && isMemberResolved(goal3, plan);
}
function fail2(message, code = "ULW_LOOP_VALIDATION_BATCH_INVALID") {
  throw new UlwLoopError(message, code);
}

// packages/omo-codex/plugin/components/ulw-loop/src/checkpoint.ts
var QUALITY_GATE_FS = { existsSync: existsSync5, statSync: statSync3 };
function ulwLoopFail2(message, code) {
  throw new UlwLoopError(message, code);
}
function nonEmptyEvidence2(value) {
  const trimmed = value.trim();
  return trimmed || ulwLoopFail2("Evidence must be a non-empty string.", "ulw_loop_evidence_required");
}
function findGoal2(plan, goalId) {
  const goal3 = plan.goals.find((candidate) => candidate.id === goalId);
  return goal3 ?? ulwLoopFail2(`Unknown ulw-loop id: ${goalId}.`, "ulw_loop_goal_not_found");
}
async function readJsonInput2(raw, repoRoot) {
  if (raw === void 0 || raw.trim() === "") return void 0;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  const path = resolve4(repoRoot, trimmed);
  if (!existsSync5(path))
    return ulwLoopFail2("Quality gate JSON is neither valid JSON nor a readable path.", "ulw_loop_json_input_invalid");
  try {
    return JSON.parse(await readFile4(path, "utf8"));
  } catch (error) {
    return ulwLoopFail2(
      `Quality gate path does not contain valid JSON${error instanceof Error ? `: ${error.message}` : "."}`,
      "ulw_loop_json_input_invalid"
    );
  }
}
function makeAggregateCompletion(now, evidence, codexGoal) {
  return { status: "complete", completedAt: now, evidence, codexGoal };
}
function applyBlockedOrFailed(goal3, plan, status, evidence, now) {
  const signature = classifyExternalAuthorizationBlocker(evidence);
  const occurrences = signature === null ? 0 : sameBlockerOccurrences(plan, signature) + 1;
  const needsDecision = signature !== null && occurrences >= 3;
  goal3.status = needsDecision ? "needs_user_decision" : status;
  goal3.updatedAt = now;
  if (status === "failed" || needsDecision) {
    goal3.failedAt = now;
    goal3.failureReason = evidence;
  }
  if (status === "blocked" || needsDecision) goal3.blockedReason = evidence;
  if (signature !== null) {
    goal3.blockerSignature = signature;
    goal3.blockerOccurrenceCount = occurrences;
    goal3.requiredExternalDecision = `Resolve external authorization: ${signature}`;
  }
  if (needsDecision) goal3.nonRetriable = true;
  if (plan.activeGoalId === goal3.id) delete plan.activeGoalId;
}
function ledgerKind2(status, goal3, aggregateCompletion) {
  if (aggregateCompletion !== void 0) return "aggregate_completed";
  if (status === "complete") return "goal_completed";
  if (goal3.status === "needs_user_decision") return "goal_needs_user_decision";
  return status === "blocked" ? "goal_blocked" : "goal_failed";
}
function buildLedger(now, args, goal3, qualityGate, codexGoal, aggregateCompletion) {
  const watch = qualityGate?.surface === "lazycodex" && qualityGate.codeReview?.codeQualityStatus === "WATCH";
  const entry = {
    at: now,
    kind: ledgerKind2(args.status, goal3, aggregateCompletion),
    goalId: goal3.id,
    status: goal3.status,
    evidence: watch && qualityGate.surface === "lazycodex" ? `${args.evidence} | codeQuality=WATCH: ${qualityGate.codeReview?.evidence ?? ""}` : args.evidence
  };
  if (codexGoal !== void 0) entry.codexGoal = codexGoal;
  if (qualityGate !== void 0) entry.qualityGate = qualityGate;
  if (goal3.blockerSignature !== void 0) entry.blockerSignature = goal3.blockerSignature;
  if (goal3.blockerOccurrenceCount !== void 0) entry.blockerOccurrenceCount = goal3.blockerOccurrenceCount;
  if (goal3.requiredExternalDecision !== void 0) entry.requiredExternalDecision = goal3.requiredExternalDecision;
  return entry;
}
async function checkpointUlwLoop(repoRoot, args, scope, dependencies) {
  return withUlwLoopMutationLock(repoRoot, scope, async () => {
    const plan = await readUlwLoopPlan(repoRoot, scope);
    const goal3 = findGoal2(plan, args.goalId);
    const evidence = nonEmptyEvidence2(args.evidence);
    const now = iso();
    let aggregateCompletion;
    let qualityGate;
    let codexGoal;
    let nextActions = [];
    let warnings = [];
    if (args.status === "complete") {
      const aggregate = codexGoalMode(plan) === "aggregate";
      const final = isFinalRunCompletionCandidate(plan, goal3);
      const closesBatch = batchClosedBy(plan, goal3.id) !== void 0;
      if (final) {
        requireAllCriteriaPass(goal3);
        requireAllPlanCriteriaPass(plan);
        requireAllValidationBatchesClosed(plan, goal3.id);
      } else if (aggregate) requireEssentialCriteriaPass(goal3);
      else requireAllCriteriaPass(goal3);
      let codexValidationError;
      try {
        const validation = await validateCheckpointCodexGoal({
          repoRoot,
          plan,
          goal: goal3,
          raw: args.codexGoalJson,
          evidence,
          ...scope === void 0 ? {} : { scope }
        });
        codexGoal = validation.raw;
        nextActions = validation.nextActions;
        warnings = validation.warnings;
        acknowledgeDriverObjective(plan, validation.unacknowledgedObjective);
      } catch (error) {
        if (!(error instanceof UlwLoopError)) throw error;
        codexValidationError = error;
      }
      if (closesBatch) requireBatchFinalReady(plan, goal3);
      if (closesBatch && args.qualityGateJson === void 0)
        throw new UlwLoopError(
          "Validation batch final checkpoint requires qualityGateJson.",
          "ULW_LOOP_VALIDATION_BATCH_GATE_REQUIRED"
        );
      if (final) aggregateCompletion = makeAggregateCompletion(now, evidence, codexGoal);
      if (final || aggregateCompletion !== void 0 || closesBatch) {
        try {
          qualityGate = validateQualityGate(await readJsonInput2(args.qualityGateJson, repoRoot), {
            repoRoot,
            fs: QUALITY_GATE_FS,
            reviewerSurface: dependencies?.surface ?? resolveToolkitSurface(),
            ...plan.evidenceLayoutVersion === 2 ? { currentAttemptDir: ulwLoopAttemptEvidenceDir(goal3.id, goal3.attempt, scope) } : {}
          });
          requireBatchGate(plan, goal3, qualityGate);
        } catch (error) {
          if (!(error instanceof UlwLoopError) || codexValidationError === void 0) throw error;
          throw combineCheckpointValidationErrors(codexValidationError, error);
        }
      }
      if (codexValidationError !== void 0) throw codexValidationError;
      goal3.status = "complete";
      goal3.completedAt = now;
      goal3.evidence = evidence;
      delete goal3.failedAt;
      delete goal3.failureReason;
      clearGoalBlockerFields(goal3);
      if (plan.activeGoalId === goal3.id) delete plan.activeGoalId;
    } else applyBlockedOrFailed(goal3, plan, args.status, evidence, now);
    goal3.updatedAt = now;
    if (aggregateCompletion !== void 0) plan.aggregateCompletion = aggregateCompletion;
    if (aggregateCompletion !== void 0)
      nextActions = [...nextActions, 'aggregate complete: now update_goal({status:"complete"})'];
    plan.updatedAt = now;
    const ledgerEntry2 = buildLedger(now, args, goal3, qualityGate, codexGoal, aggregateCompletion);
    const entries = [ledgerEntry2];
    const closedBatch = args.status === "complete" ? batchClosedBy(plan, goal3.id) : void 0;
    if (closedBatch !== void 0)
      entries.push({ at: now, kind: "batch_closed", goalId: goal3.id, message: closedBatch.batchId });
    await commit(repoRoot, scope, { plan, entries });
    return aggregateCompletion === void 0 ? { plan, goal: goal3, ledgerEntry: ledgerEntry2, nextActions, warnings } : { plan, goal: goal3, ledgerEntry: ledgerEntry2, aggregateCompletion, nextActions, warnings };
  });
}

// packages/omo-codex/plugin/components/ulw-loop/src/checkpoint-template.ts
function artifactPath(base, name) {
  return `${base}/${name}`;
}
function gateTemplate(surface, base, goalId) {
  const artifacts = [
    {
      id: "artifact-cli",
      kind: "cli-transcript",
      description: "<replace:artifact description>",
      path: artifactPath(base, "cli-transcript.txt")
    },
    {
      id: "artifact-data",
      kind: "data-diff",
      description: "<replace:artifact description>",
      path: artifactPath(base, "data-diff.txt")
    }
  ];
  const manualQa = {
    by: "main-session",
    status: "passed",
    evidence: "<replace:manual QA evidence>",
    surfaceEvidence: [
      {
        id: "surface-cli",
        criterionRef: "<replace:criterion id>",
        surface: "cli",
        invocation: "<replace:command>",
        verdict: "passed",
        artifactRefs: ["artifact-cli"]
      },
      {
        id: "surface-data",
        criterionRef: "<replace:criterion id>",
        surface: "data",
        invocation: "<replace:command>",
        verdict: "passed",
        artifactRefs: ["artifact-data"]
      }
    ],
    adversarialCases: [
      {
        id: "<replace:adversarial case id>",
        criterionRef: "<replace:criterion id>",
        scenario: "<replace:scenario>",
        expectedBehavior: "<replace:expected behavior>",
        verdict: "not_applicable",
        reason: "<replace:reason>",
        artifactRefs: ["artifact-cli"]
      }
    ],
    artifactRefs: artifacts
  };
  const common = {
    manualQa,
    gateReview: {
      by: surface === "omo-senpi" ? "oh-my-claude:gate-reviewer" : "main-session",
      recommendation: "APPROVE",
      reportPath: artifactPath(base, `${goalId}-gate-review.md`),
      evidence: "<replace:gate review evidence>",
      blockers: [],
      notes: []
    },
    iteration: {
      fullRerun: true,
      status: "passed",
      rerunCommands: ["<replace:verification command>"],
      evidence: "<replace:iteration evidence>"
    },
    criteriaCoverage: {
      totalCriteria: 0,
      passCount: 0,
      originalIntent: "<replace:original intent>",
      desiredOutcome: "<replace:desired outcome>",
      userOutcomeReview: "<replace:user outcome review>",
      adversarialClassesCovered: ["<replace:adversarial class>"]
    }
  };
  return common;
}
async function checkpointTemplate(repoRoot, scope, goalId, dependencies) {
  const plan = await readUlwLoopPlan(repoRoot, scope);
  const surface = dependencies?.surface ?? resolveToolkitSurface();
  const targetId = goalId ?? plan.activeGoalId;
  const active = plan.goals.find((goal3) => goal3.id === targetId);
  if (goalId !== void 0 && active === void 0)
    throw new UlwLoopError(`Unknown ulw-loop id: ${goalId}.`, "ULW_LOOP_GOAL_NOT_FOUND", { details: { goalId } });
  const hasAttempt = plan.evidenceLayoutVersion === 2 && active !== void 0;
  const attemptDir = hasAttempt ? ulwLoopAttemptEvidenceDir(active.id, active.attempt, scope) : ".oh-my-claude/evidence";
  const guidance = [
    "codexGoalJson requires goal.objective to equal the plan's codexObjective verbatim; do not paraphrase it.",
    "Fill every <replace:...> value with plausible non-empty evidence and use real, non-empty artifact files.",
    'Passing codexGoalJson example: {"goal":{"objective":"<plan codexObjective verbatim>","status":"complete"}}.',
    'Passing qualityGateJson example requires gateReview {"by":"oh-my-claude:gate-reviewer","recommendation":"APPROVE","evidence":"review passed","reportPath":"<attemptDir>/<goalId>-gate-review.md","blockers":[],"notes":[]}, manualQa.artifactRefs objects, iteration, and criteriaCoverage.',
    ...surface === "lazycodex" ? [
      "Self-review defaults: manualQa.by and gateReview.by are main-session. Alternatives: manualQa.by accepts lazycodex-qa-executor; gateReview.by accepts lazycodex-gate-reviewer, category:deep, category:unspecified-high, or category:unspecified-low. Optional codeReview.by accepts lazycodex-code-reviewer or main-session."
    ] : [],
    ...hasAttempt ? [] : ["This plan is evidence-layout v1; artifacts go under .oh-my-claude/evidence/."]
  ].join(" ");
  return {
    qualityGateTemplate: gateTemplate(surface, attemptDir, active?.id ?? "<replace:goal id>"),
    codexGoalTemplate: {
      goal: { objective: plan.codexObjective ?? "<replace:codex objective>", status: "complete" }
    },
    guidance,
    ...hasAttempt ? { attemptDir } : {}
  };
}

// packages/omo-codex/plugin/components/ulw-loop/src/success-criteria-input.ts
function invalid2(message, details) {
  throw new UlwLoopError(`Invalid successCriteria: ${message}`, "ULW_LOOP_ARGUMENT_INVALID", { details });
}
function isUserModel(value) {
  return typeof value === "string" && ULW_LOOP_SUCCESS_CRITERION_USER_MODELS.some((model) => model === value);
}
function requireText(value, field, index) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed || invalid2(`entry ${index + 1} needs a non-empty ${field}.`, { index, field });
}
function criterionId(index) {
  return `C${String(index + 1).padStart(3, "0")}`;
}
function criteriaFromInput(input) {
  if (input.length === 0) invalid2("provide at least one criterion or omit the field for placeholders.", { count: 0 });
  return input.map((entry, index) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry))
      return invalid2(`entry ${index + 1} must be an object.`, { index });
    const record = { ...entry };
    const userModel = record["userModel"] ?? "happy";
    if (!isUserModel(userModel))
      return invalid2(
        `entry ${index + 1} userModel must be one of ${ULW_LOOP_SUCCESS_CRITERION_USER_MODELS.join(", ")}.`,
        {
          index,
          userModel: String(userModel)
        }
      );
    const essential = record["essential"];
    if (essential !== void 0 && typeof essential !== "boolean")
      return invalid2(`entry ${index + 1} essential must be a boolean.`, { index });
    return {
      id: criterionId(index),
      scenario: requireText(record["scenario"], "scenario", index),
      userModel,
      expectedEvidence: requireText(record["expectedEvidence"], "expectedEvidence", index),
      essential: essential ?? true,
      capturedEvidence: null,
      status: "pending"
    };
  });
}

// packages/omo-codex/plugin/components/ulw-loop/src/plan-goal-factory.ts
function cleanLine(line) {
  return line.replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, "").trim();
}
function normalizeObjective2(value) {
  return value.replace(/\s+/g, " ").trim();
}
function titleFromObjective(objective, fallback) {
  const firstLine = objective.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? fallback;
  return firstLine.length > 72 ? `${firstLine.slice(0, 69).trimEnd()}...` : firstLine;
}
function normalizeGoalId(title, index) {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36).replace(/-+$/g, "");
  return `G${String(index + 1).padStart(3, "0")}${slug ? `-${slug}` : ""}`;
}
function assertNonEmpty(value, label) {
  const trimmed = value?.trim();
  if (!trimmed) throw new UlwLoopError(`Missing ${label}.`, "ULW_LOOP_ARGUMENT_MISSING");
  return trimmed;
}
function truncateObjective(objective) {
  return objective.length > 80 ? `${objective.slice(0, 77).trimEnd()}...` : objective;
}
function replaceVia(goalId, id, surface) {
  return surface === "omo-senpi" ? `Replace via ulw-loop steer '{"kind":"revise_criterion","source":"finding","goalId":"${goalId}","criterionId":"${id}","scenario":"<scenario>","expectedEvidence":"<proof>","evidence":"<why>","rationale":"<why>"}' (or pass successCriteria to addGoal)` : `Replace via omo-agent-toolkit ulw-loop steer --kind revise_criterion --goal-id ${goalId} --criterion-id ${id} --scenario "<scenario>" --expected-evidence "<proof>" --evidence "<why>" --rationale "<why>"`;
}
function seedDefaultSuccessCriteria(goalIndex, objective, options = {}) {
  const subject = truncateObjective(normalizeObjective2(objective) || `Goal ${goalIndex + 1}`);
  const goalId = options.goalId ?? `G${String(goalIndex + 1).padStart(3, "0")}`;
  const surface = options.surface ?? "omo-senpi";
  const rows = [
    ["happy", `happy path for: ${subject}`, `observable happy-path proof for goal ${goalIndex + 1}`, true],
    ["edge", "edge case (boundary/empty/malformed)", `boundary or malformed-input proof for: ${subject}`, true],
    [
      "regression",
      "regression: adjacent surface still works",
      `regression proof for neighboring behavior after: ${subject}`,
      false
    ]
  ];
  return rows.map(([userModel, scenario, proof, essential], index) => {
    const id = criterionId(index);
    return {
      id,
      scenario,
      userModel,
      expectedEvidence: `${replaceVia(goalId, id, surface)} with ${proof}.`,
      essential,
      capturedEvidence: null,
      status: "pending"
    };
  });
}
function deriveGoalCandidates(brief) {
  const bulletGoals = brief.split(/\r?\n/).map((line) => ({ original: line, cleaned: normalizeObjective2(cleanLine(line)) })).filter(({ cleaned }) => cleaned.length > 0 && cleaned.length <= 1200).filter(
    ({ original, cleaned }, index, all) => /^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(original) && all.findIndex((candidate) => candidate.cleaned === cleaned) === index
  ).map(({ cleaned }) => cleaned);
  const paragraphs = brief.split(/\n\s*\n/).map(normalizeObjective2).filter((paragraph) => paragraph.length > 0 && !paragraph.startsWith("#"));
  const selected = (bulletGoals.length > 0 ? bulletGoals : paragraphs).length > 0 ? bulletGoals.length > 0 ? bulletGoals : paragraphs : ["Complete the requested project objective."];
  return selected.map((objective, index) => ({
    title: titleFromObjective(objective, `Goal ${index + 1}`),
    objective
  }));
}
function makeGoal(title, objective, index, now, options = {}) {
  const cleanTitle = assertNonEmpty(title, "title");
  const cleanObjective = assertNonEmpty(objective, "objective");
  const id = normalizeGoalId(cleanTitle, index);
  const successCriteria = options.successCriteria === void 0 ? seedDefaultSuccessCriteria(index, cleanObjective, {
    goalId: id,
    ...options.surface === void 0 ? {} : { surface: options.surface }
  }) : criteriaFromInput(options.successCriteria);
  return {
    id,
    title: cleanTitle,
    objective: cleanObjective,
    status: "pending",
    successCriteria,
    attempt: 0,
    createdAt: now,
    updatedAt: now
  };
}
function appendGoalToPlan(plan, title, objective, now, options = {}) {
  const goal3 = makeGoal(title, objective, plan.goals.length, now, options);
  plan.goals.push(goal3);
  plan.updatedAt = now;
  return goal3;
}

// packages/omo-codex/plugin/components/ulw-loop/src/plan-crud.ts
function isScheduleEligible(goal3) {
  return goal3.steeringStatus !== "superseded" && goal3.steeringStatus !== "blocked";
}
function clearGoalBlockerFields2(goal3) {
  for (const key of [
    "blockedReason",
    "blockerSignature",
    "blockerOccurrenceCount",
    "requiredExternalDecision",
    "nonRetriable",
    "failedAt",
    "failureReason"
  ])
    delete goal3[key];
}
async function createUlwLoopPlan(repoRoot, args, scope, surface = "lazycodex") {
  return withUlwLoopMutationLock(repoRoot, scope, async () => {
    let existing;
    if (planExists(repoRoot, scope)) {
      try {
        existing = await readUlwLoopPlan(repoRoot, scope);
      } catch (error) {
        if (!args.force) throw error;
      }
    }
    if (!args.force && existing !== void 0) {
      if (isUlwLoopDone(existing)) throw completedPlanExistsError(scope, surface);
      throw new UlwLoopError(
        `Refusing to overwrite existing ${ulwLoopGoalsRelativePath(scope)}; pass force: true to recreate it.`,
        "ULW_LOOP_PLAN_EXISTS"
      );
    }
    const now = iso();
    const goals = deriveGoalCandidates(args.brief).map(
      (goal3, index) => makeGoal(goal3.title, goal3.objective, index, now, { surface })
    );
    const plan = {
      version: 1,
      revision: existing?.revision ?? 0,
      ledgerResetRevision: (existing?.revision ?? 0) + 1,
      brief: args.brief.endsWith("\n") ? args.brief : `${args.brief}
`,
      evidenceLayoutVersion: 2,
      createdAt: now,
      updatedAt: now,
      briefPath: ulwLoopBriefRelativePath(scope),
      goalsPath: ulwLoopGoalsRelativePath(scope),
      ledgerPath: ulwLoopLedgerRelativePath(scope),
      codexGoalMode: args.codexGoalMode ?? "aggregate",
      goals
    };
    const validationBatches = await parseValidationBatches(args.validationBatchesJson, goals);
    if (validationBatches !== void 0) plan.validationBatches = validationBatches;
    if (plan.codexGoalMode === "aggregate") plan.codexObjective = aggregateCodexObjectiveForScope(scope);
    await beforePlanMutation();
    await commit(repoRoot, scope, {
      plan,
      entries: [{ at: now, kind: "plan_created", message: `${goals.length} goal(s) created` }]
    });
    return plan;
  });
}
function completedPlanExistsError(scope, surface) {
  return new UlwLoopError(
    [
      `Existing ulw-loop aggregate is already complete at ${ulwLoopGoalsRelativePath(scope)}.`,
      ...surface === "omo-senpi" ? [
        'Start a new run in a new Claude Code session or call `ulw-loop createGoals \'{"brief":"<brief>","force":true}\'` to recreate.'
      ] : [
        "Start a new run with `omo-agent-toolkit ulw-loop create-goals --session-id <new-id> ...` to isolate fresh state.",
        "Use --force only when you intentionally want to overwrite the completed evidence."
      ]
    ].join(" "),
    "ULW_LOOP_PLAN_EXISTS_COMPLETE"
  );
}
async function addUlwLoopGoal(repoRoot, args, scope, surface = "lazycodex") {
  return withUlwLoopMutationLock(repoRoot, scope, async () => {
    const plan = await readUlwLoopPlan(repoRoot, scope);
    const now = iso();
    const goal3 = appendGoalToPlan(plan, args.title, args.objective, now, {
      surface,
      ...args.successCriteria === void 0 ? {} : { successCriteria: args.successCriteria }
    });
    await commit(repoRoot, scope, {
      plan,
      entries: [{ at: now, kind: "goal_added", goalId: goal3.id, status: goal3.status, message: goal3.title }]
    });
    return { plan, goal: goal3 };
  });
}
async function startNextUlwLoop(repoRoot, args = {}, scope) {
  return withUlwLoopMutationLock(repoRoot, scope, async () => {
    const plan = await readUlwLoopPlan(repoRoot, scope);
    const now = iso();
    if (plan.aggregateCompletion?.status === "complete") return { done: true, plan };
    const existing = plan.goals.find((goal3) => goal3.status === "in_progress" && isScheduleEligible(goal3));
    if (existing) return { plan, goal: existing, resumed: true };
    const entries = [];
    let next = plan.goals.find((goal3) => goal3.status === "pending" && isScheduleEligible(goal3));
    if (!next && args.retryFailed) {
      next = plan.goals.find((goal3) => goal3.status === "failed" && !goal3.nonRetriable && isScheduleEligible(goal3));
      if (next)
        entries.push({
          at: now,
          kind: "goal_retried",
          goalId: next.id,
          status: "pending",
          ...next.failureReason ? { message: next.failureReason } : {}
        });
    }
    if (!next) return { done: true, plan };
    next.status = "in_progress";
    next.attempt += 1;
    next.startedAt = now;
    clearGoalBlockerFields2(next);
    next.updatedAt = now;
    plan.activeGoalId = next.id;
    plan.updatedAt = now;
    entries.push({
      at: now,
      kind: "goal_started",
      goalId: next.id,
      status: next.status,
      message: `Attempt ${next.attempt}`
    });
    await commit(repoRoot, scope, { plan, entries });
    return { plan, goal: next, resumed: false };
  });
}
function summarizeUlwLoopPlan(plan) {
  const countStatus = (status) => plan.goals.filter((goal3) => goal3.status === status).length;
  const countCriteria = (status) => plan.goals.reduce(
    (sum, goal3) => sum + goal3.successCriteria.filter((criterion) => criterion.status === status).length,
    0
  );
  return {
    total: plan.goals.length,
    pending: countStatus("pending"),
    in_progress: countStatus("in_progress"),
    complete: countStatus("complete"),
    failed: countStatus("failed"),
    blocked: countStatus("blocked"),
    review_blocked: countStatus("review_blocked"),
    needs_user_decision: countStatus("needs_user_decision"),
    superseded: plan.goals.filter((goal3) => goal3.steeringStatus === "superseded").length,
    criteria: {
      total: plan.goals.reduce((sum, goal3) => sum + goal3.successCriteria.length, 0),
      pass: countCriteria("pass"),
      pending: countCriteria("pending"),
      fail: countCriteria("fail"),
      blocked: countCriteria("blocked")
    }
  };
}

// packages/omo-codex/plugin/components/ulw-loop/src/review-blockers.ts
var BLOCKER_FIELDS = "blockedReason blockerSignature blockerOccurrenceCount requiredExternalDecision nonRetriable failedAt failureReason completedAt blocker blockerEvidence blockerOccurrences blockedAt".split(
  " "
);
function ulwLoopError(message, code) {
  throw new UlwLoopError(message, code);
}
function nextGoalId(plan) {
  const max = plan.goals.reduce((current, goal3) => {
    const digits = /^G(\d+)/u.exec(goal3.id)?.[1];
    return digits === void 0 ? current : Math.max(current, Number(digits));
  }, 0);
  return `G${String(max + 1).padStart(3, "0")}`;
}
function appendBlockerGoal(plan, args, now) {
  const index = plan.goals.length;
  const id = nextGoalId(plan);
  const goal3 = {
    id,
    title: args.title,
    objective: args.objective,
    status: "pending",
    successCriteria: seedDefaultSuccessCriteria(index, args.objective, { goalId: id }),
    attempt: 0,
    createdAt: now,
    updatedAt: now
  };
  plan.goals.push(goal3);
  return goal3;
}
async function recordFinalReviewBlockers(repoRoot, args, scope) {
  return withUlwLoopMutationLock(repoRoot, scope, async () => {
    const plan = await readUlwLoopPlan(repoRoot, scope);
    const goal3 = plan.goals.find((candidate) => candidate.id === args.goalId);
    if (goal3 === void 0) ulwLoopError(`Unknown ulw-loop id: ${args.goalId}`, "ulw_loop_goal_not_found");
    if (goal3.status !== "in_progress") ulwLoopError(`${goal3.id} is ${goal3.status}.`, "ulw_loop_goal_not_in_progress");
    if (!isFinalRunCompletionCandidate(plan, goal3))
      ulwLoopError(`${goal3.id} is not final.`, "ulw_loop_not_final_story");
    const snapshot = await readCodexGoalSnapshotInput(args.codexGoalJson, repoRoot);
    const reconciliation = reconcileCodexGoalSnapshot(snapshot, {
      expectedObjective: expectedCodexObjective(plan, goal3),
      acceptedObjectives: compatibleCodexObjectives(plan),
      acknowledgedObjectives: acknowledgedDriverObjectives(plan)
    });
    if (!reconciliation.ok) throw new CodexGoalSnapshotError(formatCodexGoalReconciliation(reconciliation));
    acknowledgeDriverObjective(plan, reconciliation.unacknowledgedObjective);
    const now = iso();
    for (const field of BLOCKER_FIELDS) Reflect.deleteProperty(goal3, field);
    goal3.status = "review_blocked";
    goal3.reviewBlockedAt = now;
    goal3.evidence = args.evidence;
    goal3.updatedAt = now;
    if (plan.activeGoalId === goal3.id) delete plan.activeGoalId;
    const newGoal = appendBlockerGoal(plan, args, now);
    plan.updatedAt = now;
    const codexGoal = snapshot?.raw;
    const blockedEntry = {
      at: now,
      kind: "goal_review_blocked",
      goalId: goal3.id,
      status: goal3.status,
      evidence: args.evidence,
      codexGoal
    };
    const addedEntry = {
      at: now,
      kind: "goal_added",
      goalId: newGoal.id,
      status: newGoal.status,
      evidence: args.evidence,
      message: newGoal.title
    };
    const summaryEntry = {
      at: now,
      kind: "goal_review_blocked",
      goalId: goal3.id,
      status: goal3.status,
      evidence: args.evidence,
      codexGoal,
      message: `Review blockers recorded; appended ${newGoal.id}.`
    };
    Reflect.set(summaryEntry, "kind", "blocker_recorded");
    const ledgerEntries = [blockedEntry, addedEntry, summaryEntry];
    await commit(repoRoot, scope, { plan, entries: ledgerEntries });
    return {
      plan,
      blockedGoal: goal3,
      newGoal,
      ledgerEntries,
      nextActions: reconciliation.nextActions,
      warnings: reconciliation.warnings
    };
  });
}

// packages/omo-codex/plugin/components/ulw-loop/src/status-next-actions.ts
function statusNextActions(plan, surface = "lazycodex") {
  const actions = [];
  const active = plan.goals.find((goal3) => goal3.id === plan.activeGoalId);
  if (plan.goals.length === 0) actions.push(`No goals yet: bootstrap with \`${createGoalsAction(surface)}\`.`);
  else if (active !== void 0) actions.push(...activeGoalActions(plan, active, surface));
  for (const goal3 of plan.goals.filter((candidate) => candidate.status === "review_blocked"))
    actions.push(
      surface === "omo-senpi" ? `${goal3.id} is review_blocked: capture the reviewer verdict with \`ulw-loop recordReviewBlockers '{"goalId":"${goal3.id}","title":"<title>","objective":"<objective>","evidence":"<verdict>"}'\`.` : `${goal3.id} is review_blocked: capture the reviewer verdict with \`omo-agent-toolkit ulw-loop record-review-blockers --goal-id ${goal3.id} --title "<title>" --objective "<objective>" --evidence "<verdict>" --codex-goal-json '<get_goal json>'\`.`
    );
  if (plan.evidenceLayoutVersion !== 2 || active === void 0)
    actions.push("plan is evidence-layout v1; artifacts go under .oh-my-claude/evidence/");
  return actions;
}
function activeGoalActions(plan, active, surface) {
  const unresolved = active.successCriteria.filter((criterion) => criterion.status !== "pass");
  if (unresolved.length > 0)
    return [
      surface === "omo-senpi" ? `${active.id} has ${unresolved.length} unresolved criterion(s) (${unresolved.map((criterion) => criterion.id).join(", ")}): record proof with \`ulw-loop recordEvidence '{"goalId":"${active.id}","criterionId":"<id>","status":"pass","evidence":"<observable proof>"}'\`.` : `${active.id} has ${unresolved.length} unresolved criterion(s) (${unresolved.map((criterion) => criterion.id).join(", ")}): record proof with \`omo-agent-toolkit ulw-loop record-evidence --goal-id ${active.id} --criterion-id <id> --status pass --evidence "<observable proof>"\`.`
    ];
  if (hasAllCriteriaPass(active) && isFinalRunCompletionCandidate(plan, active))
    return [
      surface === "omo-senpi" ? `${active.id} passes every criterion and is the final story: complete the driver goal, then call \`ulw-loop checkpoint '{"goalId":"${active.id}","printTemplate":true}'\` to build the final quality gate. Use the currentAttemptDir from status for all quality-gate artifacts.` : `${active.id} passes every criterion and is the final story: update_goal complete, then checkpoint --print-template to build the final quality gate. Use status --json's currentAttemptDir for all quality-gate artifacts.`
    ];
  return [
    surface === "omo-senpi" ? `${active.id} passes every criterion: close it with \`ulw-loop checkpoint '{"goalId":"${active.id}","status":"complete","evidence":"<proof>"}'\`. Put quality-gate artifacts under the currentAttemptDir from status.` : `${active.id} passes every criterion: close it with \`omo-agent-toolkit ulw-loop checkpoint --goal-id ${active.id} --status complete --evidence "<proof>" --codex-goal-json '<get_goal json>'\`. Put quality-gate artifacts under the currentAttemptDir shown by status --json.`
  ];
}

// packages/omo-codex/plugin/components/ulw-loop/src/steering-mutations.ts
var read2 = (value, key) => Object.entries(value).find(([name]) => name === key)?.[1];
var isText = (value) => typeof value === "string" && value.trim().length > 0;
var text2 = (value, key) => {
  const candidate = read2(value, key);
  return isText(candidate) ? candidate.trim() : void 0;
};
var isModel = (value) => typeof value === "string" && ULW_LOOP_SUCCESS_CRITERION_USER_MODELS.some((model) => model === value);
var after = (proposal) => {
  const candidate = read2(proposal, "after");
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate) ? candidate : void 0;
};
var revised = (proposal, direct, nested) => text2(proposal, direct) ?? text2(after(proposal) ?? proposal, nested);
var targets = (proposal) => proposal.targetGoalIds ?? [proposal.targetGoalId ?? text2(proposal, "goalId") ?? ""].filter(Boolean);
var child = (value) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const title = text2(value, "title");
  const objective = text2(value, "objective");
  return title === void 0 || objective === void 0 ? null : { title, objective };
};
var children = (proposal) => {
  const direct = proposal.childGoals;
  if (direct !== void 0 && direct.length > 0) return direct;
  const nested = after(proposal);
  const fromAfter = nested === void 0 ? void 0 : read2(nested, "children");
  return Array.isArray(fromAfter) ? fromAfter.map(child).filter((item) => item !== null) : [];
};
var goal = (plan, id) => id === void 0 ? void 0 : plan.goals.find((item) => item.id === id);
function nextId(plan, offset) {
  const max = plan.goals.reduce((current, item) => {
    const digits = /^G(\d+)(?:-|$)/u.exec(item.id)?.[1];
    return digits === void 0 ? current : Math.max(current, Number(digits));
  }, 0);
  return `G${String(max + offset).padStart(3, "0")}`;
}
function makeGoal2(plan, childGoal, evidence, now, offset, surface = "lazycodex") {
  const id = nextId(plan, offset);
  const digits = /^G(\d+)/u.exec(id)?.[1];
  const goalIndex = digits === void 0 ? plan.goals.length + offset - 1 : Number(digits) - 1;
  return {
    id,
    title: childGoal.title,
    objective: childGoal.objective,
    status: "pending",
    successCriteria: seedDefaultSuccessCriteria(goalIndex, childGoal.objective, { goalId: id, surface }),
    attempt: 0,
    createdAt: now,
    updatedAt: now,
    evidence
  };
}
function reviseWording(plan, proposal, now) {
  const target = goal(plan, targets(proposal)[0]);
  if (target === void 0) return;
  target.title = revised(proposal, "revisedTitle", "title") ?? target.title;
  target.objective = revised(proposal, "revisedObjective", "objective") ?? target.objective;
  target.steeringEvidence = proposal.evidence;
  target.steeringRationale = proposal.rationale;
  target.updatedAt = now;
}
function splitOrBlock(plan, proposal, now, surface = "lazycodex") {
  const target = goal(plan, targets(proposal)[0]);
  if (target === void 0) return;
  const replacements = children(proposal).map(
    (item, index) => makeGoal2(plan, item, proposal.evidence, now, index + 1, surface)
  );
  target.steeringEvidence = proposal.evidence;
  target.steeringRationale = proposal.rationale;
  target.updatedAt = now;
  if (replacements.length === 0) {
    target.status = "blocked";
    target.steeringStatus = "blocked";
    target.blockedReason = proposal.blockedReason ?? proposal.rationale;
  } else {
    target.steeringStatus = "superseded";
    target.supersededBy = replacements.map((item) => item.id);
    for (const item of replacements) item.supersedes = [target.id];
    plan.goals.splice(plan.goals.indexOf(target) + 1, 0, ...replacements);
    updateBatchesAfterSupersede(
      plan,
      target.id,
      replacements.map((item) => item.id)
    );
  }
  if (plan.activeGoalId === target.id) delete plan.activeGoalId;
}
function reviseCriterion(plan, proposal, now) {
  const target = goal(plan, targets(proposal)[0]);
  const index = target?.successCriteria.findIndex((item) => item.id === proposal.criterionId) ?? -1;
  const current = target?.successCriteria[index];
  if (target === void 0 || current === void 0) return;
  const model = read2(proposal, "userModel");
  target.successCriteria[index] = {
    ...current,
    scenario: text2(proposal, "scenario") ?? current.scenario,
    expectedEvidence: text2(proposal, "expectedEvidence") ?? current.expectedEvidence,
    userModel: isModel(model) ? model : current.userModel
  };
  target.updatedAt = now;
}

// packages/omo-codex/plugin/components/ulw-loop/src/steering-snapshot.ts
function buildSteeringPlanSnapshot(plan, changedGoalIds) {
  const snapshot = {
    updatedAt: plan.updatedAt,
    goalCount: plan.goals.length,
    goalIds: plan.goals.map((goal3) => goal3.id),
    goals: plan.goals.filter((goal3) => changedGoalIds.has(goal3.id))
  };
  return plan.activeGoalId === void 0 ? snapshot : { ...snapshot, activeGoalId: plan.activeGoalId };
}
function changedGoalIdsBetween(before, after3) {
  const beforeById = new Map(before.goals.map((goal3) => [goal3.id, goal3]));
  const changed = /* @__PURE__ */ new Set();
  for (const goal3 of after3.goals) {
    const prior = beforeById.get(goal3.id);
    if (prior === void 0 || JSON.stringify(prior) !== JSON.stringify(goal3)) changed.add(goal3.id);
    beforeById.delete(goal3.id);
  }
  for (const id of beforeById.keys()) changed.add(id);
  return changed;
}

// packages/omo-codex/plugin/components/ulw-loop/src/steering.ts
var SOURCES = ["user_prompt_submit", "finding", "cli"];
var PROTECTED = /* @__PURE__ */ new Set([
  "aggregateCompletion",
  "codexObjective",
  "codexObjectiveAliases",
  "acknowledgedDriverObjectives",
  "originalConstraints",
  "qualityGate",
  "status",
  "completedAt",
  "completionStatus"
]);
var isObject2 = (value) => typeof value === "object" && value !== null;
var isPlain = (value) => isObject2(value) && !Array.isArray(value);
var read3 = (value, key) => Object.entries(value).find(([name]) => name === key)?.[1];
var isText2 = (value) => typeof value === "string" && value.trim().length > 0;
var text3 = (value, key) => {
  const candidate = read3(value, key);
  return isText2(candidate) ? candidate.trim() : void 0;
};
var isKind = (value) => typeof value === "string" && ULW_LOOP_STEERING_MUTATION_KINDS.some((kind) => kind === value);
var isSource = (value) => typeof value === "string" && SOURCES.some((source) => source === value);
var isModel2 = (value) => typeof value === "string" && ULW_LOOP_SUCCESS_CRITERION_USER_MODELS.some((model) => model === value);
var texts = (value, key) => {
  const candidate = read3(value, key);
  return Array.isArray(candidate) && candidate.every((item) => typeof item === "string") ? candidate : [];
};
function targets2(proposal) {
  const many = texts(proposal, "targetGoalIds");
  const one = text3(proposal, "targetGoalId") ?? text3(proposal, "goalId");
  return many.length > 0 ? many : one === void 0 ? [] : [one];
}
var after2 = (proposal) => {
  const candidate = read3(proposal, "after");
  return isPlain(candidate) ? candidate : void 0;
};
var revised2 = (proposal, direct, nested) => text3(proposal, direct) ?? text3(after2(proposal) ?? proposal, nested);
function child2(value) {
  if (!isPlain(value)) return null;
  const title = text3(value, "title");
  const objective = text3(value, "objective");
  if (title === void 0 || objective === void 0) return null;
  return { title, objective };
}
function childValues(proposal) {
  const direct = read3(proposal, "childGoals");
  if (Array.isArray(direct) && direct.length > 0) return direct;
  const nested = after2(proposal);
  const fromAfter = nested === void 0 ? void 0 : read3(nested, "children");
  return Array.isArray(fromAfter) ? fromAfter : [];
}
var pendingOrder = (proposal) => {
  const direct = texts(proposal, "pendingOrder");
  return direct.length > 0 ? direct : texts(after2(proposal) ?? proposal, "pendingGoalIds");
};
function hasProtected(value) {
  if (!isObject2(value)) return false;
  for (const [key, childValue] of Object.entries(value))
    if (PROTECTED.has(key) || key.toLowerCase().includes("complete") || hasProtected(childValue)) return true;
  return false;
}
function allText(value) {
  if (typeof value === "string") return value;
  return isObject2(value) ? Object.values(value).map(allText).filter(Boolean).join("\n") : "";
}
function weakens(value) {
  const valueText = allText(value).toLowerCase();
  return /\b(skip|bypass|weaken|remove|omit|auto[-\s]?complete|mark complete|complete faster)\b/.test(valueText) && /\b(test|tests|verification|review|quality gate|complete|completion)\b/.test(valueText);
}
function auditFor(proposal, reasons) {
  const object = isPlain(proposal) ? proposal : void 0;
  const kindRaw = object === void 0 ? void 0 : read3(object, "kind");
  const sourceRaw = object === void 0 ? void 0 : read3(object, "source");
  const evidence = object === void 0 ? "" : text3(object, "evidence") ?? "";
  const rationale = object === void 0 ? "" : text3(object, "rationale") ?? "";
  const audit = {
    kind: isKind(kindRaw) ? kindRaw : "annotate_ledger",
    source: isSource(sourceRaw) ? sourceRaw : "cli",
    targetGoalIds: object === void 0 ? [] : targets2(object),
    evidence,
    rationale,
    invariant: {
      accepted: reasons.length === 0,
      structuralInvariantAccepted: reasons.length === 0,
      evidenceBackedNecessity: evidence.length > 0 && rationale.length > 0,
      noEasierCompletion: !weakens(proposal),
      rejectedReasons: reasons,
      reasons
    }
  };
  if (object === void 0) return audit;
  const criterionId2 = text3(object, "criterionId");
  const directiveText = text3(object, "directiveText");
  const promptSignature = text3(object, "promptSignature");
  const idempotencyKey = text3(object, "idempotencyKey");
  if (criterionId2 !== void 0) audit.criterionId = criterionId2;
  if (directiveText !== void 0) audit.directiveText = directiveText;
  if (promptSignature !== void 0) audit.promptSignature = promptSignature;
  if (idempotencyKey !== void 0) audit.idempotencyKey = idempotencyKey;
  return audit;
}
function validateUlwLoopSteeringProposal(plan, proposal) {
  const reasons = [];
  if (!isPlain(proposal)) reasons.push("proposal must be an object");
  const object = isPlain(proposal) ? proposal : {};
  const kind = read3(object, "kind");
  if (!isKind(kind)) reasons.push(`invalid kind: ${String(kind)}`);
  if (!isSource(read3(object, "source"))) reasons.push(`invalid source: ${String(read3(object, "source"))}`);
  if (text3(object, "evidence") === void 0) reasons.push("missing evidence");
  if (text3(object, "rationale") === void 0) reasons.push("missing rationale");
  if (hasProtected(proposal)) reasons.push("protected payload");
  if (weakens(proposal)) reasons.push("weakened completion");
  if (isUlwLoopDone(plan)) reasons.push("plan already complete");
  if (isKind(kind)) validateKind(plan, object, kind, reasons);
  return auditFor(proposal, reasons);
}
function goal2(plan, id) {
  return id === void 0 ? void 0 : plan.goals.find((item) => item.id === id);
}
function validateKind(plan, proposal, kind, reasons) {
  const target = goal2(plan, targets2(proposal)[0]);
  if (kind === "add_subgoal" && (text3(proposal, "title") === void 0 || text3(proposal, "objective") === void 0))
    reasons.push("add_subgoal requires title/objective");
  if ((kind === "split_subgoal" || kind === "revise_pending_wording" || kind === "mark_blocked_superseded") && target === void 0)
    reasons.push(`${kind} requires target`);
  if ((kind === "split_subgoal" || kind === "revise_pending_wording") && target !== void 0 && target.status !== "pending")
    reasons.push(`${kind} requires pending target`);
  const rawChildren = childValues(proposal);
  if (kind === "split_subgoal" && rawChildren.length === 0) reasons.push("split_subgoal requires children");
  if ((kind === "split_subgoal" || kind === "mark_blocked_superseded") && rawChildren.some((item) => child2(item) === null))
    reasons.push(`${kind} children require title/objective`);
  if (kind === "reorder_pending") validateOrder(plan, proposal, reasons);
  if (kind === "revise_pending_wording" && revised2(proposal, "revisedTitle", "title") === void 0 && revised2(proposal, "revisedObjective", "objective") === void 0)
    reasons.push("revise_pending_wording requires update");
  if (kind === "revise_criterion") validateCriterion(plan, proposal, reasons);
}
function validateOrder(plan, proposal, reasons) {
  const requested = pendingOrder(proposal);
  const pending = plan.goals.filter((item) => item.status === "pending" && item.steeringStatus === void 0).map((item) => item.id);
  if (requested.length === 0) reasons.push("reorder_pending requires ids");
  if (new Set(requested).size !== requested.length) reasons.push("duplicate pending id");
  if (requested.some((id) => !pending.includes(id))) reasons.push("unknown pending id");
}
function validateCriterion(plan, proposal, reasons) {
  const target = goal2(plan, targets2(proposal)[0]);
  const criterionId2 = text3(proposal, "criterionId");
  if (target === void 0) reasons.push("revise_criterion requires goalId");
  else if (criterionId2 === void 0 || target.successCriteria.every((item) => item.id !== criterionId2))
    reasons.push("revise_criterion requires criterionId");
  const model = read3(proposal, "userModel");
  if (read3(proposal, "scenario") === void 0 && read3(proposal, "expectedEvidence") === void 0 && model === void 0)
    reasons.push("revise_criterion requires update");
  if (model !== void 0 && !isModel2(model)) reasons.push("invalid userModel");
}
function applySteeringMutation(plan, proposal, audit, surface = "lazycodex") {
  const next = structuredClone(plan);
  if (!audit.invariant.accepted) return next;
  const now = proposal.now?.toISOString() ?? iso();
  if (proposal.kind === "add_subgoal")
    next.goals.push(
      makeGoal2(
        next,
        { title: proposal.title ?? "", objective: proposal.objective ?? "" },
        proposal.evidence,
        now,
        1,
        surface
      )
    );
  if (proposal.kind === "reorder_pending") {
    const order = pendingOrder(proposal);
    next.goals = [
      ...order.map((id) => goal2(next, id)).filter((item) => item !== void 0),
      ...next.goals.filter((item) => !order.includes(item.id))
    ];
  }
  if (proposal.kind === "revise_pending_wording") reviseWording(next, proposal, now);
  if (proposal.kind === "split_subgoal" || proposal.kind === "mark_blocked_superseded")
    splitOrBlock(next, proposal, now, surface);
  if (proposal.kind === "revise_criterion") reviseCriterion(next, proposal, now);
  if (proposal.kind !== "annotate_ledger") next.updatedAt = now;
  return next;
}
async function steerUlwLoop(repoRoot, proposal, scope, surface = "lazycodex") {
  return withUlwLoopMutationLock(repoRoot, scope, async () => {
    const plan = await readUlwLoopPlan(repoRoot, scope);
    const key = proposal.idempotencyKey ?? proposal.promptSignature;
    const prior = key === void 0 ? void 0 : await findAcceptedSteeringLedgerEntry(repoRoot, key, scope);
    if (prior?.steering !== void 0) {
      const { before: _before, after: _after, ...compactPrior } = prior.steering;
      return { plan, accepted: true, audit: { ...compactPrior, deduped: true }, rejectedReasons: [], deduped: true };
    }
    const audit = validateUlwLoopSteeringProposal(plan, proposal);
    const accepted = audit.invariant.accepted;
    const next = accepted ? applySteeringMutation(plan, proposal, audit, surface) : plan;
    const finalAudit = { ...audit };
    if (accepted) {
      const changed = changedGoalIdsBetween(plan, next);
      finalAudit.before = buildSteeringPlanSnapshot(plan, changed);
      finalAudit.after = buildSteeringPlanSnapshot(next, changed);
    }
    const at = proposal.now?.toISOString() ?? iso();
    const batchEntry = accepted ? batchUpdateLedgerEntry(plan, next, at) : null;
    const entries = [ledgerEntry(proposal, finalAudit, at)];
    if (batchEntry !== null) entries.push(batchEntry);
    await commit(repoRoot, scope, { plan: next, entries });
    return {
      plan: next,
      accepted,
      audit: finalAudit,
      rejectedReasons: audit.invariant.rejectedReasons,
      deduped: false
    };
  });
}
function ledgerEntry(proposal, audit, at) {
  const entry = {
    at,
    kind: audit.invariant.accepted ? proposal.kind === "revise_criterion" ? "criteria_revised" : "steering_accepted" : "steering_rejected",
    evidence: proposal.evidence,
    message: proposal.rationale,
    steering: audit,
    mutationKind: proposal.kind
  };
  const goalId = audit.targetGoalIds[0];
  if (goalId !== void 0) entry.goalId = goalId;
  if (proposal.criterionId !== void 0) entry.criterionId = proposal.criterionId;
  if (proposal.idempotencyKey !== void 0) entry.idempotencyKey = proposal.idempotencyKey;
  return entry;
}

// packages/omo-codex/plugin/components/ulw-loop/src/sdk/manifest.ts
var ULW_LOOP_OPERATIONS = [
  "help",
  "create-goals",
  "status",
  "complete-goals",
  "checkpoint",
  "steer",
  "add-goal",
  "criteria",
  "record-evidence",
  "record-review-blockers"
];
var CRITERION_INPUT = '{ scenario: string, expectedEvidence: string, userModel?: "happy" | "edge" | "regression" | "adversarial", essential?: boolean }';
var STEER_KINDS = '"add_subgoal" | "split_subgoal" | "reorder_pending" | "revise_pending_wording" | "revise_criterion" | "annotate_ledger" | "mark_blocked_superseded"';
var ULW_LOOP_MANIFEST = {
  version: 1,
  name: "ulw-loop",
  operations: [
    {
      name: "help",
      method: "help",
      mutating: false,
      description: "Return this manifest: every operation with its method name, argument fields, and what it does.",
      args: {}
    },
    {
      name: "create-goals",
      method: "createGoals",
      mutating: true,
      description: "Create the session plan from a brief; one goal per bullet, each seeded with placeholder criteria until revised.",
      args: {
        brief: "string",
        codexGoalMode: '"aggregate" | "per_story"?',
        force: "boolean?",
        validationBatchesJson: "string?"
      }
    },
    {
      name: "status",
      method: "status",
      mutating: false,
      description: "Read the plan, its summary, structured nextActions, the stable evidenceRoot, and the active goal's currentAttemptDir.",
      args: {}
    },
    {
      name: "complete-goals",
      method: "completeGoals",
      mutating: true,
      description: "Acquire the next eligible goal or resume the in-progress one; returns { done: true } once the aggregate is complete.",
      args: { retryFailed: "boolean?" }
    },
    {
      name: "checkpoint",
      method: "checkpoint",
      mutating: true,
      description: "Close the goal as complete, failed, or blocked with evidence; the final goal also needs the quality gate. printTemplate returns that gate's template instead.",
      args: {
        goalId: "string",
        status: '"complete" | "failed" | "blocked"',
        evidence: "string",
        codexGoalJson: "string?",
        qualityGateJson: "string?",
        printTemplate: "true? (with goalId? only)"
      }
    },
    {
      name: "steer",
      method: "steer",
      mutating: true,
      description: "Propose an evidence-backed plan mutation; revise_criterion replaces a criterion's scenario, expectedEvidence, or userModel.",
      args: {
        kind: STEER_KINDS,
        source: '"finding" | "user_prompt_submit" | "cli"',
        evidence: "string",
        rationale: "string",
        goalId: "string?",
        criterionId: "string? (revise_criterion)",
        scenario: "string? (revise_criterion)",
        expectedEvidence: "string? (revise_criterion)",
        userModel: '"happy" | "edge" | "regression" | "adversarial"? (revise_criterion)',
        title: "string? (add_subgoal)",
        objective: "string? (add_subgoal)",
        childGoals: "{ title: string, objective: string }[]? (split_subgoal)",
        revisedTitle: "string? (revise_pending_wording)",
        revisedObjective: "string? (revise_pending_wording)",
        pendingOrder: "string[]? (reorder_pending)",
        blockedReason: "string? (mark_blocked_superseded)",
        idempotencyKey: "string?"
      }
    },
    {
      name: "add-goal",
      method: "addGoal",
      mutating: true,
      description: "Append a goal; pass successCriteria to define its criteria in the same call, otherwise placeholders name the revise call.",
      args: { title: "string", objective: "string", successCriteria: `${CRITERION_INPUT}[]?` }
    },
    {
      name: "criteria",
      method: "criteria",
      mutating: false,
      description: "List one goal's success criteria with their status and captured evidence.",
      args: { goalId: "string" }
    },
    {
      name: "record-evidence",
      method: "recordEvidence",
      mutating: true,
      description: "Record a criterion's pass, fail, or blocked evidence; artifacts must exist (resolved against the session cwd) and are stored with the criterion and the ledger entry.",
      args: {
        goalId: "string",
        criterionId: "string",
        status: '"pass" | "fail" | "blocked"',
        evidence: "string",
        notes: "string?",
        artifacts: "string[]?"
      }
    },
    {
      name: "record-review-blockers",
      method: "recordReviewBlockers",
      mutating: true,
      description: "Mark the final goal review_blocked and append the blocker goal the reviewer verdict names.",
      args: { goalId: "string", title: "string", objective: "string", evidence: "string", codexGoalJson: "string?" }
    }
  ]
};

// packages/omo-codex/plugin/components/ulw-loop/src/sdk/factory.ts
function validateCodexGoalJson(raw) {
  if (raw === void 0) return;
  try {
    JSON.parse(raw);
  } catch (error) {
    throw new UlwLoopError(
      `Invalid codexGoal: ${error instanceof Error ? error.message : "not valid JSON"}`,
      "ULW_LOOP_CODEX_GOAL_JSON_INVALID",
      { cause: error }
    );
  }
}
function validateContext(context) {
  if (!context.cwd.trim()) throw new UlwLoopError("cwd is required.", "ULW_LOOP_CWD_REQUIRED");
  const sessionId = context.sessionId.trim();
  if (!sessionId)
    throw new UlwLoopError("ULW_LOOP_SESSION_ID_REQUIRED: sessionId is required.", "ULW_LOOP_SESSION_ID_REQUIRED");
  const normalizedSessionId = normalizeUlwLoopSessionId(sessionId);
  if (normalizedSessionId === null || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(sessionId))
    throw new UlwLoopError(
      "ULW_LOOP_SESSION_ID_INVALID: sessionId normalizes to null.",
      "ULW_LOOP_SESSION_ID_INVALID"
    );
  if (context.surface !== "omo-senpi" && context.surface !== "lazycodex")
    throw new UlwLoopError("surface must be omo-senpi or lazycodex.", "ULW_LOOP_SURFACE_INVALID");
}
function errorDetails(error) {
  const details = error.details === void 0 ? void 0 : Object.fromEntries(Object.entries(error.details).map(([key, value]) => [key, String(value).includes("[object ") ? JSON.stringify(value) : String(value)]));
  return details === void 0 ? { code: error.code, message: error.message } : { code: error.code, message: error.message, details };
}
function failure(operation, error) {
  return { ok: false, operation, error: errorDetails(error) };
}
function caught(operation, error) {
  return failure(operation, error instanceof UlwLoopError ? error : new UlwLoopError(error.message, "ULW_LOOP_ERROR"));
}
function isKnownRequest(request) {
  return ULW_LOOP_MANIFEST.operations.some((operation) => operation.name === request.operation);
}
function unreachable(value) {
  throw new UlwLoopError(`Unhandled operation: ${String(value)}`, "ULW_LOOP_OPERATION_UNHANDLED");
}
function stringsFrom(result, key) {
  if (!(key in result)) return [];
  const value = Object.entries(result).find(([name]) => name === key)?.[1];
  return Array.isArray(value) ? value.filter((item) => typeof item === "string").slice(0, 8) : [];
}
function checkpointWithValidatedSnapshot(context, scope, args) {
  validateCodexGoalJson(args.codexGoalJson);
  return checkpointUlwLoop(context.cwd, args, scope, { surface: context.surface });
}
function createAgentToolkit(context, deps = {}) {
  validateContext(context);
  const scope = { sessionId: context.sessionId };
  const notify = async (operation, response) => {
    if (deps.hooks?.onOperation !== void 0) await deps.hooks.onOperation({ operation, context, response });
    return response;
  };
  const invoke = async (operation, fn) => {
    try {
      const result = await fn();
      const nextActions = typeof result === "object" && result !== null ? stringsFrom(result, "nextActions") : [];
      const warnings = typeof result === "object" && result !== null ? stringsFrom(result, "warnings") : [];
      return await notify(operation, {
        ok: true,
        operation,
        result,
        nextActions,
        ...warnings.length === 0 ? {} : { warnings }
      });
    } catch (error) {
      if (error instanceof UlwLoopError && error.code === "ULW_LOOP_PLAN_MISSING" && context.surface === "omo-senpi")
        return notify(
          operation,
          failure(
            operation,
            planMissingError(
              ulwLoopGoalsRelativePath(scope),
              listUlwLoopSessionIds(context.cwd),
              context.surface
            )
          )
        );
      const response = caught(operation, error instanceof Error ? error : new Error("ULW_LOOP_ERROR"));
      return notify(operation, response);
    }
  };
  const toolkit = {
    dispatch: async (request) => {
      if (!isKnownRequest(request))
        return failure(
          request.operation,
          new UlwLoopError(`Unknown operation: ${request.operation}`, "ULW_LOOP_OPERATION_UNKNOWN")
        );
      switch (request.operation) {
        case "help":
          return toolkit.help();
        case "create-goals":
          return toolkit.createGoals(request.args);
        case "status":
          return toolkit.status();
        case "complete-goals":
          return toolkit.completeGoals(request.args);
        case "checkpoint":
          return toolkit.checkpoint(request.args);
        case "steer":
          return toolkit.steer(request.args);
        case "add-goal":
          return toolkit.addGoal(request.args);
        case "criteria":
          return toolkit.criteria(request.args);
        case "record-evidence":
          return toolkit.recordEvidence(request.args);
        case "record-review-blockers":
          return toolkit.recordReviewBlockers(request.args);
        default:
          return unreachable(request);
      }
    },
    help: () => invoke("help", async () => ULW_LOOP_MANIFEST),
    createGoals: (args) => invoke("create-goals", () => createUlwLoopPlan(context.cwd, args, scope, context.surface)),
    status: () => invoke("status", async () => {
      const plan = await readUlwLoopPlan(context.cwd, scope);
      const active = plan.goals.find((goal3) => goal3.id === plan.activeGoalId);
      return {
        plan,
        summary: summarizeUlwLoopPlan(plan),
        nextActions: statusNextActions(plan, context.surface),
        evidenceRoot: ulwLoopEvidenceRoot(scope),
        // Attempt directories are an evidence-layout v2 concept; a v1 plan must not advertise one.
        ...active === void 0 || plan.evidenceLayoutVersion !== 2 ? {} : { currentAttemptDir: ulwLoopAttemptEvidenceDir(active.id, active.attempt, scope) }
      };
    }),
    completeGoals: (args = {}) => invoke("complete-goals", () => startNextUlwLoop(context.cwd, args, scope)),
    checkpoint: (args) => invoke(
      "checkpoint",
      () => args.printTemplate === true ? checkpointTemplate(context.cwd, scope, args.goalId, { surface: context.surface }) : checkpointWithValidatedSnapshot(context, scope, args)
    ),
    steer: (args) => invoke("steer", () => steerUlwLoop(context.cwd, args, scope, context.surface)),
    addGoal: (args) => invoke("add-goal", () => addUlwLoopGoal(context.cwd, args, scope, context.surface)),
    criteria: (args) => invoke("criteria", async () => {
      const plan = await readUlwLoopPlan(context.cwd, scope);
      const goal3 = plan.goals.find((candidate) => candidate.id === args.goalId);
      if (goal3 === void 0)
        throw new UlwLoopError(`Unknown ulw-loop id: ${args.goalId}.`, "ULW_LOOP_GOAL_NOT_FOUND");
      return { goalId: goal3.id, criteria: goal3.successCriteria };
    }),
    recordEvidence: (args) => invoke("record-evidence", () => recordEvidence(context.cwd, args, scope)),
    recordReviewBlockers: (args) => invoke("record-review-blockers", () => recordFinalReviewBlockers(context.cwd, args, scope))
  };
  return toolkit;
}
export {
  ULW_LOOP_MANIFEST,
  ULW_LOOP_OPERATIONS,
  createAgentToolkit
};
