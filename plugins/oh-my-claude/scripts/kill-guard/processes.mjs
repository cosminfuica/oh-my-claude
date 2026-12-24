// Built by scripts/build-tools.mjs from senpi d04ebecc, packages/coding-agent/src/core/kill-guard/process-view.ts. Do not edit.

// packages/coding-agent/src/core/kill-guard/process-view.ts
import { readdirSync, readFileSync, statSync } from "node:fs";
var KILL_GUARD_DEADLINE_MS = 2e3;
function spawnSyncFromNode(spawnSync) {
  return (file, args, timeoutMs) => {
    const result = spawnSync(file, args, { timeout: timeoutMs, encoding: "utf8" });
    return result.error === void 0 ? { status: result.status, stdout: result.stdout ?? "" } : void 0;
  };
}
var PS_ROW = /^\s*(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(.*)$/;
function parsePsRows(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    const match = PS_ROW.exec(line);
    if (match === null) continue;
    const rest = match[6] ?? "";
    const first = /^(.{15}\S?) /.exec(rest)?.[1]?.trim() ?? rest.split(/\s/)[0] ?? "";
    rows.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      pgid: Number(match[3]),
      sid: Number(match[4]),
      uid: Number(match[5]),
      comm: first.split("/").pop() ?? first,
      args: rest.trim()
    });
  }
  return rows;
}
function readProcRows(deadline) {
  const rows = [];
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    if (Date.now() > deadline) return void 0;
    try {
      const stat = readFileSync(`/proc/${entry}/stat`, "utf8");
      const close = stat.lastIndexOf(")");
      const fields = stat.slice(close + 2).split(" ");
      rows.push({
        pid: Number(entry),
        ppid: Number(fields[1]),
        pgid: Number(fields[2]),
        sid: Number(fields[3]),
        uid: statSync(`/proc/${entry}`).uid,
        comm: stat.slice(stat.indexOf("(") + 1, close),
        args: readFileSync(`/proc/${entry}/cmdline`, "utf8").replaceAll("\0", " ").trim()
      });
    } catch {
    }
  }
  return rows.length > 0 ? rows : void 0;
}
function readPsRows(spawnSync) {
  const result = spawnSync("ps", ["-A", "-o", "pid=,ppid=,pgid=,sess=,uid=,ucomm=,args="], KILL_GUARD_DEADLINE_MS);
  if (result === void 0 || result.status !== 0) return void 0;
  const rows = parsePsRows(result.stdout);
  return rows.length > 0 ? rows : void 0;
}
function parsePids(text) {
  return text.split("\n").map((line) => line.trim()).filter((line) => /^\d+$/.test(line)).map(Number);
}
function createProcessView(platform, spawnSync) {
  if (platform === "win32") return void 0;
  let rows;
  if (platform === "linux") {
    try {
      rows = readProcRows(Date.now() + KILL_GUARD_DEADLINE_MS);
    } catch {
      rows = void 0;
    }
  }
  rows ??= readPsRows(spawnSync);
  if (rows === void 0) return void 0;
  const select = (args) => {
    const result = spawnSync("pgrep", args, KILL_GUARD_DEADLINE_MS);
    if (result === void 0 || result.status === null) return { ok: false, reason: "pgrep did not finish" };
    if (result.status === 1) return { ok: true, pids: [] };
    if (result.status !== 0) return { ok: false, reason: `pgrep exited ${result.status}` };
    return { ok: true, pids: parsePids(result.stdout) };
  };
  return { rows, select };
}
export {
  createProcessView,
  spawnSyncFromNode
};
