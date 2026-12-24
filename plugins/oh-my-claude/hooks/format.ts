import type { EngineInterface } from 'claude-code'
import type { Config } from './config'
import { pathInside } from './memory-store'
import { errorText, readText } from './shared'

type Formatter = { tool: string; args: (path: string) => string[]; isInPlace?: true }

// Before 2.6, Biome drops accents and breaks emoji in what it prints, so it writes the file itself.
const BIOME: Formatter = { tool: 'biome', args: (path) => ['format', '--write', path], isInPlace: true }
const PRETTIER: Formatter = { tool: 'prettier', args: (path) => ['--stdin-filepath', path] }
const RUSTFMT: Formatter = { tool: 'rustfmt', args: () => [] }
const GOFMT: Formatter = { tool: 'gofmt', args: () => [] }
const RUFF: Formatter = { tool: 'ruff', args: (path) => ['format', '--stdin-filename', path, '-'] }

const LOCAL_PROGRAMS = [
  {
    markers: /^(?:package\.json|bun\.lockb?|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/,
    folders: ['node_modules/.bin'],
  },
  {
    markers: /^(?:pyproject\.toml|requirements\.txt|setup\.py|setup\.cfg|Pipfile|\.?ruff\.toml)$/,
    folders: ['.venv/bin', 'venv/bin', '.env/bin'],
  },
]

/** The first marker decides alone. */
export function detectFormatter(markers: readonly string[], path: string, pyproject = ''): Formatter | undefined {
  const has = (...names: string[]) => names.some((name) => markers.includes(name))
  if (has('biome.json', 'biome.jsonc')) return BIOME
  if (markers.some((name) => name.startsWith('.prettierrc') || name.startsWith('prettier.config.'))) return PRETTIER
  if (has('rustfmt.toml', 'Cargo.toml')) return path.endsWith('.rs') ? RUSTFMT : undefined
  if (has('go.mod')) return path.endsWith('.go') ? GOFMT : undefined
  const usesRuff = has('ruff.toml') || (has('pyproject.toml') && /^\s*\[tool\.ruff\]/m.test(pyproject))
  return usesRuff && path.endsWith('.py') ? RUFF : undefined
}

const languageOf = (path: string): string => {
  const extension = path.slice(path.lastIndexOf('.') + 1)
  return { ts: 'typescript', tsx: 'typescript', py: 'python' }[extension] ?? extension
}

const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/'))

/** Tells rustfmt the crate's edition, which only `cargo fmt` looks up. Without it rustfmt assumes 2015. */
async function rustEdition($: EngineInterface, path: string, root: string): Promise<string[]> {
  for (let folder = folderOf(path); folder.length >= root.length; folder = folderOf(folder)) {
    const manifest = (await readText($, `${folder}/Cargo.toml`)) ?? ''
    const edition = /^\s*edition\s*=\s*"(\d{4})"/m.exec(manifest)?.[1]
    if (edition) return ['--edition', edition]
  }
  return []
}

/** A project's own copy of a program, up to the repository's root, else its name for the search path. */
async function findProgram($: EngineInterface, program: string, start: string): Promise<string> {
  for (let folder = start; folder !== ''; folder = folderOf(folder)) {
    const names = (await $.fs.list(folder).catch(() => [])).map(({ name }) => name)
    for (const { markers, folders } of LOCAL_PROGRAMS)
      if (names.some((name) => markers.test(name)))
        for (const one of folders) {
          const path = `${folder}/${one}/${program}`
          if (await $.fs.exists(path)) return path
        }
    if (names.includes('.git')) break
  }
  return program
}

/** Only a changed file or a missing formatter gives a note. */
export async function formatFile(
  $: EngineInterface,
  path: string,
  { mode, languages, maxFileBytes, timeoutMs }: Config['formatOnMutation'],
): Promise<string | undefined> {
  if (mode === 'off' || languages[languageOf(path)] === false) return undefined
  const root = await $.session.root()
  // A file of another project follows its own style.
  const shown = await pathInside($, root, path)
  if (shown === undefined) return undefined
  const markers = (await $.fs.list(root)).map(({ name }) => name)
  const pyproject = markers.includes('pyproject.toml') ? await $.fs.read(`${root}/pyproject.toml`) : ''
  const formatter = detectFormatter(markers, path, pyproject)
  if (formatter === undefined || (await $.fs.stat(path)).size > maxFileBytes) return undefined
  const ignored = await $.process.run(['git', 'check-ignore', '-q', '--', path], { cwd: root }).catch(() => undefined)
  if (ignored?.exitCode === 0) return undefined

  const before = await $.fs.read(path)
  // Claude Code also edits UTF-16 files, and written back from here such a file would be damaged.
  if (before.includes('\ufffd')) return undefined
  const program = await findProgram($, formatter.tool, root)
  const isRust = formatter === RUSTFMT
  const args = isRust ? await rustEdition($, path, root) : formatter.args(path)
  let after: string
  try {
    // The others go through standard input and output, so one that fails cannot damage the file.
    const run = await $.process.run([program, ...args], {
      cwd: isRust ? folderOf(path) : root,
      timeoutMs,
      ...(!formatter.isInPlace && { stdin: before }),
    })
    if (run.exitCode !== 0 || run.isStdoutTruncated) return undefined
    after = formatter.isInPlace ? await $.fs.read(path) : run.stdout
  } catch (error) {
    const isMissing = errorText(error).includes('failed to start')
    return isMissing && mode === 'required' ? `Formatter ${formatter.tool} is unavailable for ${shown}` : undefined
  }
  if (after === '' || after === before) return undefined
  if (!formatter.isInPlace) {
    if ((await $.fs.read(path)) !== before) return undefined
    await $.fs.write(path, after)
  }
  const lines = after.split('\n').length - before.split('\n').length
  return `(Oh My Claude) auto-formatted ${shown} with ${formatter.tool} (+${Math.max(0, lines)}/-${Math.max(0, -lines)} lines). File content changed; re-read before exact-text edits.`
}
