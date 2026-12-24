// Judges the real arguments of a kill while a command runs. It signals nothing.
//
//   node check.mjs <pid that would send the signal> kill|pkill|killall [argument...]
//
// Exits with 0 to let it run and with 126 to refuse it, which it explains on stderr. Any other status means that
// nothing was judged. Without arguments it prints the path of this Node, which proves that the judge loads.
import { spawnSync } from 'node:child_process'
import { judgeArgv } from './judge.mjs'
import { createProcessView, spawnSyncFromNode } from './processes.mjs'

const [vantage, ...argv] = process.argv.slice(2)
if (vantage === undefined) console.log(process.execPath)
else {
  const agentPid = Number(process.env.CLAUDE_PID)
  let isSlow = false
  const run = spawnSyncFromNode((file, args, options) => {
    const result = spawnSync(file, args, { ...options, maxBuffer: 2 ** 26 })
    isSlow ||= result.error?.code === 'ETIMEDOUT'
    return result
  })
  let view
  const NOT_JUDGED = 3
  if (!(agentPid > 0 && Number(vantage) > 0 && argv.length > 0)) process.exit(NOT_JUDGED)
  const verdict = judgeArgv(argv, {
    platform: process.platform,
    agentPid,
    vantage: { kind: 'process', pid: Number(vantage) },
    shell: 'argv',
    // Inside a sandbox `ps` may not start. When it is only slow, the judge refuses what it cannot decide without it.
    view: () => (view ??= createProcessView(process.platform, run)) ?? (isSlow ? undefined : process.exit(NOT_JUDGED)),
  })
  if (verdict.action === 'refuse') {
    console.error(verdict.message)
    process.exitCode = 126
  } else if (isSlow) process.exitCode = NOT_JUDGED
}
