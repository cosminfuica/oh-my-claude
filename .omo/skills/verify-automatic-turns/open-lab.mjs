// Opens a lab of the skill verify-oh-my-claude and watches what it writes, for engine-facts.mjs and real-stops.mjs.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const LAB = fileURLToPath(new URL('../verify-oh-my-claude/scripts/lab.mjs', import.meta.url))

/** The lab runs below `folder`, which has room for what else a script needs. `close` ends the lab and removes it all. */
export function openLab() {
  const folder = mkdtempSync('/tmp/omc-turns-')
  const run = join(folder, 'run')
  const lab = (...args) => execFileSync('node', [LAB, run, ...args], { encoding: 'utf8', env: process.env })
  const read = (name) => (existsSync(join(run, name)) ? readFileSync(join(run, name), 'utf8') : '').split('\n').filter(Boolean).map((line) => JSON.parse(line))
  /** What the main conversation asked the model so far. */
  const requests = () => read('requests.jsonl').filter(({ who }) => who === 'main')
  const answers = (steps, who = 'main') => lab('model', JSON.stringify(steps), who)

  async function until(what, find, seconds = 20) {
    for (const end = Date.now() + seconds * 1000; ; await sleep(50)) {
      const found = find()
      if (found) return found
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}\n${lab('screen')}`)
    }
  }
  const asked = (count) => until(`request ${count} of the main conversation`, () => requests().length >= count)

  /** Claude starts a command in the background that ends during the turn. `steps` then run in the turn about its result. */
  async function startJob(steps) {
    const before = requests().length
    const command = 'sleep 1; touch done.txt'
    answers([{ call: 'Bash', input: { command, description: 'short job', run_in_background: true } }, { say: 'started', hold: true }, ...steps])
    lab('type', 'start the job')
    await asked(before + 2)
    await until('the end of the background command', () => existsSync(join(run, 'project/done.txt')))
    await sleep(1000)
    lab('release')
  }

  function close() {
    if (existsSync(join(run, 'lab.json'))) lab('stop')
    rmSync(folder, { recursive: true, force: true })
  }
  return { folder, project: join(run, 'project'), lab, read, requests, answers, until, asked, startJob, close }
}

/** The permission rules that `startJob` needs. */
export const JOB_RULES = ['--allow', 'Bash(sleep:*)', '--allow', 'Bash(touch done.txt)']
