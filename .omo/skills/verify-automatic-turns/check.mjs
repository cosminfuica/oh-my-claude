#!/usr/bin/env node
// Checks on a model and on the real hooks that no automatic turn starts against the person's word.
// SKILL.md explains the result. usage: node .omo/skills/verify-automatic-turns/check.mjs
import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PROPERTIES = [
  'DecisionYields',
  'WaitingTurnYields',
  'WaitingTimerTurnYields',
  'NoIsHeeded',
  'StartingTurnYields',
  'WaitIsKept',
  'WordsAreAnswered',
]
/** What must break in the model, or it has lost the power to find anything: [the checks left out, the property]. */
const MUST_BREAK = [
  [['the count at the turn end'], 'DecisionYields'],
  [['the count after appending'], 'DecisionYields'],
  [['the look at the timer'], 'DecisionYields'],
  // Either of the two is enough.
  [['the look at what is owed', 'the count at the start'], 'WaitingTurnYields'],
  [['the count at the start'], 'WaitingTimerTurnYields'],
  // Here too.
  [['the count of a No', 'the wait at the start'], 'NoIsHeeded'],
  [['the count at the start'], 'StartingTurnYields'],
  [['the count of an Esc'], 'DecisionYields'],
  [['the wait at the start'], 'WaitIsKept'],
  [['the No whose end is not told'], 'WaitIsKept'],
  [['the No at the turn end'], 'WaitIsKept'],
  [['the turn of a No'], 'WaitIsKept'],
  [['the words that were taken back'], 'WaitIsKept'],
  [['the words before the first request'], 'WaitIsKept'],
  [['the words that a request took in'], 'WaitIsKept'],
  [['the Esc as it happens'], 'WaitIsKept'],
  [['the stop beside what is noted'], 'WaitIsKept'],
  [['the words that a compaction took in'], 'WordsAreAnswered'],
  [[], 'NeverFromATurnEnd'],
  [[], 'NeverFromATimer'],
  [[], 'NeverFromALateText'],
]
const TLC = 'https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar'
const TLC_SHA256 = '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88'
const JAVA = 'java@temurin-21.0.13+9.0.LTS'

const here = fileURLToPath(new URL('.', import.meta.url))
const repo = fileURLToPath(new URL('../../../', import.meta.url))
const plugin = join(repo, 'plugins/oh-my-claude')
const scratch = mkdtempSync(join(tmpdir(), 'verify-automatic-turns-'))

async function tlcJar() {
  const folder = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'tla2tools-1.7.4')
  const jar = join(folder, 'tla2tools.jar')
  if (!existsSync(jar)) {
    const bytes = Buffer.from(await (await fetch(TLC)).arrayBuffer())
    if (createHash('sha256').update(bytes).digest('hex') !== TLC_SHA256) throw new Error(`${TLC} is not the file this check was made with`)
    mkdirSync(folder, { recursive: true })
    writeFileSync(`${jar}.${process.pid}`, bytes)
    renameSync(`${jar}.${process.pid}`, jar)
  }
  return jar
}

/** Java from the PATH, or else from mise. macOS has a `java` that only says that there is none. */
function javaCommand() {
  if (spawnSync('java', ['-version']).status === 0) return ['java']
  if (spawnSync('mise', ['--version']).status === 0) return ['mise', 'exec', JAVA, '--', 'java']
  throw new Error('TLC needs Java 11 or newer, or mise to fetch it')
}

/** Searches the model without some checks. Answers whether all the properties hold, and else the way to break one. */
function runModel([java, ...before], jar, without, properties, workers = 1) {
  const folder = mkdtempSync(join(scratch, 'model-'))
  cpSync(join(here, 'AutomaticTurns.tla'), join(folder, 'AutomaticTurns.tla'))
  const config = readFileSync(join(here, 'AutomaticTurns.cfg'), 'utf8')
    .replace('Without = {}', `Without = {${without.map((check) => `"${check}"`).join(', ')}}`)
    .replace(/INVARIANTS[\s\S]*?(?=CHECK_DEADLOCK)/, `INVARIANTS ${properties.join(' ')}\n`)
  writeFileSync(join(folder, 'AutomaticTurns.cfg'), config)
  // TLC unpacks its own modules into the temporary folder, where runs at the same time would meet.
  const machine = [...before, `-Djava.io.tmpdir=${folder}`, '-Xmx1g', '-XX:+UseParallelGC', '-cp', jar]
  const args = [...machine, 'tlc2.TLC', '-workers', String(workers), 'AutomaticTurns']
  return new Promise((resolve, reject) =>
    execFile(java, args, { cwd: folder, maxBuffer: 1 << 26 }, (_error, out) => {
      if (/Invariant \w+ is violated/.test(out))
        resolve({ holds: false, steps: [...out.matchAll(/^State \d+: <(\w+) line/gm)].map(([, action]) => action) })
      else if (out.includes('No error has been found')) resolve({ holds: true })
      else reject(new Error(`TLC did not finish:\n${out}`))
    }),
  )
}

/** One search does for all properties while they hold. Else each is searched alone, with the shortest way to break it. */
async function runCode(java, jar) {
  const all = await runModel(java, jar, [], PROPERTIES, 'auto')
  return all.holds ? PROPERTIES.map(() => all) : Promise.all(PROPERTIES.map((one) => runModel(java, jar, [], [one])))
}

/** Runs turns.test.ts alone, on a copy of the plugin. Answers the titles that failed for each property, and the others. */
function runReplays() {
  const copy = join(scratch, 'plugin')
  cpSync(plugin, copy, { recursive: true, filter: (from) => from !== join(plugin, 'tests') })
  mkdirSync(join(copy, 'tests'))
  for (const name of ['world.ts', 'turns.test.ts']) cpSync(join(plugin, 'tests', name), join(copy, 'tests', name))
  return new Promise((resolve, reject) =>
    execFile('claude', ['plugin', 'test', copy], { maxBuffer: 1 << 26 }, (_error, out, problem) => {
      const ran = [...out.matchAll(/^\((pass|fail)\) (?:(\w+): )?(.*) \[/gm)]
      const failed = (isIts) => ran.filter(([, how, property]) => how === 'fail' && isIts(property)).map(([, , , title]) => title)
      const missing = PROPERTIES.filter((name) => !ran.some(([, , property]) => property === name))
      if (missing.length > 0) reject(new Error(`no replay ran for ${missing.join(', ')}:\n${out}${problem}`))
      else resolve({ of: (name) => failed((property) => property === name), others: failed((property) => !PROPERTIES.includes(property)) })
    }),
  )
}

/** Says when covered files differ from the commit at which somebody last confirmed the model. */
function syncNote() {
  const skill = readFileSync(join(here, 'SKILL.md'), 'utf8')
  const [, sync] = /^Sync commit: `(\w+)`/m.exec(skill)
  const files = [...skill.matchAll(/^\| `(hooks\/[\w./-]+)`/gm)].map(([, file]) => file)
  const diff = spawnSync('git', ['diff', '--name-only', '--relative', sync, '--', ...files], { cwd: plugin, encoding: 'utf8' })
  if (diff.status !== 0) return `\nThe sync commit ${sync} is not in this clone. See SKILL.md.`
  const changed = diff.stdout.split('\n').filter(Boolean).join(', ')
  return changed && `\nChanged since the sync commit ${sync}: ${changed}. Compare the model with the change, see SKILL.md.`
}

try {
  const [java, jar] = [javaCommand(), await tlcJar()]
  const [model, broken, replays] = await Promise.all([
    runCode(java, jar),
    Promise.all(MUST_BREAK.map(([without, property]) => runModel(java, jar, without, [property]))),
    runReplays(),
  ])
  const problems = []
  const word = (holds) => (holds ? 'holds ' : 'BROKEN')
  console.log('property                 model   real hooks')
  PROPERTIES.forEach((name, i) => {
    const isKept = replays.of(name).length === 0
    console.log(`${name.padEnd(24)} ${word(model[i].holds)}  ${word(isKept)}`)
    if (!model[i].holds) console.log(`  model: ${model[i].steps.join(' > ')}`)
    for (const title of replays.of(name)) console.log(`  real hooks: ${title}`)
    if (!isKept) problems.push(`${name} is broken on the real hooks`)
    if (!model[i].holds) problems.push(`${name} is broken in the model`)
  })
  for (const title of replays.others) problems.push(`this test of turns.test.ts fails: ${title}`)
  MUST_BREAK.forEach(([without, name], i) => {
    const left = without.length === 0 ? '' : ` without ${without.join(' and ')}`
    if (broken[i].holds) problems.push(`the model${left} no longer breaks ${name}, so a pass proves nothing`)
  })
  const note = syncNote()
  if (note) console.log(note)
  console.log(problems.length === 0 ? '\nOK: every property holds.' : `\nNOT OK:\n- ${problems.join('\n- ')}`)
  process.exitCode = problems.length === 0 ? 0 : 1
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
