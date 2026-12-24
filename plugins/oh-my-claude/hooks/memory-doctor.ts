import type { EngineInterface } from 'claude-code'
import { git, hasHistory, historyFolder } from './memory-history'
import { redact, scanCredentials } from './memory-secrets'
import { abandonedRuns, runLedger } from './memory-runs'
import { auditNotes, INDEX, projectKey, readNotes } from './memory-store'
import { errorText, readText } from './shared'

type Check = { name: string; level: 'ok' | 'warn' | 'fail'; detail: string }

/** What Claude Code loads of the index at a session's start. */
const INDEX_LINES = 200
const INDEX_BYTES = 25_600

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

async function integrity($: EngineInterface, folder: string): Promise<Check> {
  const name = 'repository-integrity'
  const history = await historyFolder($, folder)
  const repairs =
    `Back up ${history} and ${folder} before attempting repairs. ` +
    'Recover missing Git metadata or objects from a known-good backup if available. ' +
    `Otherwise, verify the last good commit and run git --git-dir=${history} reset --soft <last-good-commit>, ` +
    'which leaves the memory files alone. Do not use git reset --hard.'
  const said = ({ stderr, stdout }: { stderr: string; stdout: string }) =>
    [stderr.trim(), stdout.trim()].filter((part) => part !== '').join('; ').replace(/\r?\n/g, '; ').slice(0, 2000)
  try {
    const tree = await git($, folder, ['ls-tree', '-r', '--name-only', 'HEAD^{commit}'])
    const fsck = await git($, folder, ['fsck', '--full', '--no-dangling', '--no-progress'])
    if (tree.exitCode !== 0)
      return { name, level: 'fail', detail: `HEAD or its tree is unreadable: ${said(tree)}; ${repairs}` }
    if (fsck.exitCode !== 0) return { name, level: 'fail', detail: `git fsck: ${said(fsck)}; ${repairs}` }
    return { name, level: 'ok', detail: 'HEAD and its tree are readable; git fsck passed' }
  } catch (error) {
    return { name, level: 'warn', detail: `could not complete the Git integrity check: ${errorText(error)}` }
  }
}

async function checks($: EngineInterface, folder: string): Promise<Check[]> {
  const [notes, index, isKept, history, ledger, runs] = await Promise.all([
    readNotes($, folder),
    readText($, `${folder}/${INDEX}`),
    hasHistory($, folder),
    historyFolder($, folder),
    runLedger($, folder),
    abandonedRuns($, folder),
  ])
  const found: Check[] = [{ name: 'folder', level: 'ok', detail: `${folder} (${plural(notes.length, 'note')})` }]

  if (isKept) {
    const packs = /^packs: (\d+)$/m.exec((await git($, folder, ['count-objects', '-v'])).stdout)?.[1] ?? '?'
    const detail = `${history} (git packs: ${packs})`
    found.push({ name: 'repository', level: 'ok', detail }, await integrity($, folder))
  } else found.push({ name: 'repository', level: 'ok', detail: `none yet; the first change starts it at ${history}` })

  const findings = auditNotes(notes, index ?? '')
  const invalid = findings.filter(({ code }) => code === 'frontmatter_invalid')
  found.push(
    invalid.length === 0
      ? { name: 'frontmatter', level: 'ok', detail: `${plural(notes.length, 'memory file')} valid` }
      : {
          name: 'frontmatter',
          level: 'fail',
          detail: `${plural(invalid.length, 'invalid file')}: ${invalid.map(({ path, detail }) => `${path} (${detail})`).join('; ')}; fix the frontmatter or remove the file`,
        },
  )
  const lines = (index ?? '').split('\n').length
  const bytes = new TextEncoder().encode(index).length
  const isLong = lines > INDEX_LINES || bytes > INDEX_BYTES
  found.push({
    name: 'index',
    level: isLong ? 'warn' : 'ok',
    detail:
      `${INDEX}: ${plural(lines, 'line')}, ${bytes} bytes` +
      (isLong ? `; only the first ${INDEX_LINES} lines or ${INDEX_BYTES} bytes are loaded, so shorten it` : ''),
  })
  const structural = new Map<string, string[]>()
  for (const { code, path, detail } of findings)
    if (code !== 'frontmatter_invalid') structural.set(code, [...(structural.get(code) ?? []), `${path} -> ${detail}`])
  if (structural.size === 0) found.push({ name: 'audit', level: 'ok', detail: 'no structural issues' })
  for (const [code, issues] of structural)
    found.push({ name: `audit:${code}`, level: 'warn', detail: `${plural(issues.length, 'issue')}: ${issues.join('; ')}` })
  const texts = [...notes.map((one) => [one.path, `${one.description}\n${one.body}`] as const), [INDEX, index ?? ''] as const]
  const secrets = texts.flatMap(([path, text]) =>
    scanCredentials(text).slice(0, 1).map((one) => `${path} (${one.class})`),
  )
  found.push(
    secrets.length === 0
      ? { name: 'secrets', level: 'ok', detail: 'no secret-like content' }
      : { name: 'secrets', level: 'fail', detail: `${secrets.join('; ')}; remove the value and change it where it is used` },
  )
  found.push({
    name: 'abandoned-runs',
    level: runs.length === 0 ? 'ok' : 'warn',
    detail:
      runs.length === 0
        ? 'no abandoned runs'
        : `${plural(runs.length, 'run')} did not finish: ${runs.map(({ path }) => path).join('; ')}; removed after a week`,
  })
  const last = ledger.lastSuccessAt === undefined ? 'never' : new Date(ledger.lastSuccessAt).toISOString()
  found.push({
    name: 'reflection-health',
    level: ledger.failures >= 3 ? 'warn' : 'ok',
    detail:
      `streak ${ledger.failures}; last success ${last}` +
      (ledger.lastFailure === undefined ? '' : `; last failure: ${ledger.lastFailure}`),
  })
  return found
}

export async function doctorCommand($: EngineInterface, folder: string, args: string): Promise<string> {
  if (!['', '--json'].includes(args.trim())) return 'usage: /memory-doctor [--json]'
  const identity = projectKey(folder)
  const found = await checks($, folder)
  const level = (['fail', 'warn'] as const).find((one) => found.some((check) => check.level === one)) ?? 'ok'
  if (args.trim() === '--json') {
    const masked = (_key: string, value: unknown) => (typeof value === 'string' ? redact(value) : value)
    return JSON.stringify({ identity, level, checks: found }, masked, 2)
  }
  const closers = {
    ok: [],
    warn: ['', 'warnings do not block memory; re-run /memory-doctor after addressing them'],
    fail: ['', 'fix the failing checks above, then re-run /memory-doctor'],
  }
  const lines = found.map((check) => `[${check.level}] ${check.name}: ${check.detail}`)
  return redact([`# Memory doctor: ${identity}`, '', ...lines, ...closers[level]].join('\n'))
}
