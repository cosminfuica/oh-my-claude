import { shellCommands } from '../guards'

export type InvokedKind = 'test' | 'typecheck' | 'lint' | 'build' | 'run' | 'lookup'

const MAX_DEPTH = 3
const SHELLS = new Set(['bash', 'sh', 'zsh'])
const PYTHON_RUNNERS = new Set(['uv', 'poetry', 'pdm', 'pipx', 'hatch', 'rye'])
const PYTHONS = /^python(?:3(?:\.\d+)?)?$/
const TASK_RUNNERS = new Set(['make', 'just', 'task'])
const QA_SCRIPT = /(?:^|\/)scripts\/qa\//
const RUNNERS = new Set(['bun', 'npm', 'pnpm', 'yarn'])
const PACKAGE_EXEC = new Set(['bunx', 'npx', 'pnpx'])
const LOOKUP_TOOLS = new Set(['rg', 'grep', 'egrep', 'cat', 'head', 'tail', 'ls', 'find', 'fd', 'sg', 'ast-grep'])
// ssh options that take a value (`-o BatchMode=yes`, `-p 22`, ...), per ssh(1).
const SSH_VALUE_FLAGS = new Set([...'BbcDEeFIiJLlmOoPpQRSWw'].map((letter) => `-${letter}`))
const CI_API_PATH = /check-runs|check-suites|\/status(?:es)?\b/

/** The words after the options at `from`. An option in `valueFlags` takes the next word with it. */
function skipFlags(argv: readonly string[], from: number, valueFlags?: ReadonlySet<string>): readonly string[] {
  let index = from
  for (let word = argv[index]; word?.startsWith('-'); word = argv[index]) index += valueFlags?.has(word) ? 2 : 1
  return argv.slice(index)
}

/** The remote command of `ssh [options] host command...`: ssh joins the remaining words with spaces. */
const sshRemoteCommand = (argv: readonly string[]): string =>
  skipFlags(argv, 1, SSH_VALUE_FLAGS)
    .slice(1)
    .filter((word, i) => i > 0 || word !== '--')
    .join(' ')

function scriptKind(script: string): InvokedKind | undefined {
  if (/^test(?::|$)/.test(script)) return 'test'
  if (/^(?:typecheck|type-check)(?::|$)/.test(script)) return 'typecheck'
  if (/^lint(?::|$)/.test(script)) return 'lint'
  if (/^build(?::|$)/.test(script)) return 'build'
  return undefined
}

const scriptKinds = (scripts: readonly string[]): InvokedKind[] =>
  scripts.flatMap((script) => {
    const kind = scriptKind(script)
    return kind ? [kind] : []
  })

// GitHub CI readouts (`gh pr checks`, run views, check-run APIs) are test receipts for claims about CI.
function githubKinds(rest: readonly string[]): InvokedKind[] {
  const [first = '', second = ''] = rest
  if (first === 'pr' && second === 'checks') return ['test']
  if (first === 'pr' && second === 'view' && rest.some((arg) => arg.includes('statusCheckRollup'))) return ['test']
  if (first === 'run' && (second === 'view' || second === 'watch')) return ['test']
  if (first === 'api' && rest.some((arg) => CI_API_PATH.test(arg))) return ['test']
  return []
}

function toolKinds(exe: string, rest: readonly string[]): InvokedKind[] {
  const [first = '', second = ''] = rest
  if ((exe === 'bun' || exe === 'node' || exe === 'tsx') && rest.some((arg) => QA_SCRIPT.test(arg))) return ['run']
  if (TASK_RUNNERS.has(exe)) return scriptKinds(skipFlags(rest, 0)).slice(0, 1)
  if (exe === 'vitest' || exe === 'jest' || exe === 'pytest') return ['test']
  if (exe === 'playwright' && first === 'test') return ['test']
  if (exe === 'tsc' || exe === 'tsgo' || exe === 'mypy' || exe === 'pyright') return ['typecheck']
  if (exe === 'eslint' || exe === 'oxlint' || exe === 'ruff') return ['lint']
  if (exe === 'biome' && ['check', 'lint', 'ci'].includes(first)) return ['lint']
  if (exe === 'cargo') {
    if (first === 'test') return ['test']
    if (first === 'check') return ['typecheck']
    if (first === 'clippy') return ['lint']
    if (first === 'build') return ['build']
  }
  if (exe === 'go' && (first === 'test' || first === 'build')) return [first === 'test' ? 'test' : 'build']
  if (exe === 'deno' && first === 'test') return ['test']
  if ((exe === 'vite' || exe === 'next') && first === 'build') return ['build']
  if (exe === 'gh') return githubKinds(rest)
  if (exe === 'vp') {
    if (first === 'test') return ['test']
    if (first === 'check') return ['typecheck', 'lint']
    if (first === 'lint') return ['lint']
    if (first === 'run') return scriptKinds(rest.slice(1))
  }
  if (RUNNERS.has(exe)) {
    if (exe === 'bun' && first === 'test') return ['test']
    if (exe === 'bun' && first === 'check') return ['typecheck']
    if (exe === 'bun' && first === 'build') return ['build']
    if (first === 'run') return scriptKinds([second])
    if (exe !== 'bun' && first === 'test') return ['test']
  }
  // A bare `cat` hands a here-document or a pipe on, as in `git commit -m "$(cat <<EOF`, and looks at no file.
  if (LOOKUP_TOOLS.has(exe) && !(exe === 'cat' && rest.length === 0)) return ['lookup']
  if (exe === 'git' && (first === 'grep' || first === 'show')) return ['lookup']
  return []
}

/** What `uv run` and its like start, which can be a wrapper such as `timeout` again. */
const nestedKinds = (argv: readonly string[], depth: number): InvokedKind[] =>
  invokedKinds(argv.map((word) => `'${word.replaceAll("'", "'\\''")}'`).join(' '), depth)

function wrappedKinds(exe: string, argv: readonly string[], depth: number): InvokedKind[] | undefined {
  if (PYTHON_RUNNERS.has(exe) && argv[1] === 'run') return nestedKinds(skipFlags(argv, 2), depth)
  if (PYTHONS.test(exe)) {
    const module = argv.indexOf('-m')
    if (module !== -1) return nestedKinds(argv.slice(module + 1), depth)
    return argv.some((arg) => QA_SCRIPT.test(arg)) ? ['run'] : []
  }
  if (exe === 'ssh') return depth >= MAX_DEPTH ? [] : invokedKinds(sshRemoteCommand(argv), depth + 1)
  if (SHELLS.has(exe)) return QA_SCRIPT.test(skipFlags(argv, 1)[0] ?? '') ? ['run'] : []
  if (PACKAGE_EXEC.has(exe))
    return nestedKinds(argv.slice(1).filter((arg) => !arg.startsWith('-')), depth)
  if (exe === 'bun' && argv[1] === 'x') return nestedKinds(argv.slice(2), depth)
  if (exe === 'pnpm' && argv[1] === 'exec') return nestedKinds(argv.slice(2), depth)
  return undefined
}

/** Kinds of checks a shell command line actually invokes: the executable and its subcommand decide, never a mention. */
export function invokedKinds(line: string, depth = 0): InvokedKind[] {
  const kinds = shellCommands(line, depth).flatMap(({ name, path, args }): InvokedKind[] => {
    if (QA_SCRIPT.test(path)) return ['run']
    const words = args.map(({ text }) => text)
    return wrappedKinds(name, [path, ...words], depth) ?? toolKinds(name, words)
  })
  return [...new Set(kinds)]
}
