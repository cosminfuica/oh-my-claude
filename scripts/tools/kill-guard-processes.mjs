const view = 'src/core/kill-guard/process-view.ts'

/**
 * A name may hold spaces. `ucomm` is the kernel's name, which upstream shows on macOS too, in a column of 15 or 16
 * characters. `comm` is the start of the path there.
 */
export const WHOLE_NAMES = [
  view,
  'const first = rest.trim().split(/\\s+/)[0] ?? "";',
  'const first = /^(.{15}\\S?) /.exec(rest)?.[1]?.trim() ?? rest.split(/\\s/)[0] ?? "";',
]

export default {
  upstream: 'senpi',
  entry: `packages/coding-agent/${view}`,
  exports: `export { createProcessView, spawnSyncFromNode } from './process-view.ts'`,
  outfile: 'scripts/kill-guard/processes.mjs',
  inject: [],
  patches: [
    // It needs Bun. Upstream reads `ps` too when it runs on Node.
    [view, 'import { readDarwinRows } from "./darwin-process-table.ts";', ''],
    [view, '\tif (platform === "darwin") rows = readDarwinRows(Date.now() + KILL_GUARD_DEADLINE_MS);\n', ''],
    [view, 'uid=,comm=,args="]', 'uid=,ucomm=,args="]'],
    WHOLE_NAMES,
  ],
}
