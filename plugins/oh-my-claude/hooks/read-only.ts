// Decides whether a Bash command only reads. It follows the shell that agents really write: lists, pipes, quotes,
// substitutions, loops and redirections. What it cannot follow counts as a write.
// shortcut: judges words as written, so a write hidden in a variable or a brace list passes. It keeps an agent in its
// role and is no sandbox. Switch on Claude Code's sandbox where the agent must not be trusted.

type Words = string[]

const SAYS_VERSION = /^(node|npm|npx|pnpm|yarn|bun|deno|ruby|php|perl|make|gcc|clang)$/

const OPENERS = new Set(['if', 'then', 'elif', 'else', 'while', 'until', 'do', '!', '{', 'time'])
const CLOSERS = new Set(['fi', 'done', '}'])

/** Splits a script into its simple commands, those inside substitutions too. Throws on what it cannot follow. */
function commandsOf(script: string): Words[] {
  const commands: Words[] = []
  let at = 0
  const rest = () => script.slice(at)
  const refuse = (what: string): never => {
    throw new Error(what)
  }

  function list(end: '' | ')'): void {
    let words: Words = []
    const finish = () => {
      if (words.length > 0) commands.push(words)
      words = []
    }
    while (at < script.length) {
      const char = script.charAt(at)
      const redirect = /^(?:&>>?|\d*(?:<<<|<<|<&|<|>>|>&|>\||>)(?!\())\s*/.exec(rest())?.[0]
      if (char === end) {
        at++
        return finish()
      } else if (redirect !== undefined) {
        at += redirect.length
        const target = word()
        if (/^\d*<<(?!<)/.test(redirect)) refuse('a here-document')
        // `2>&1` names a descriptor, `> 1` a file.
        const isSafe = /^\/dev\/(null|stdout|stderr)$/.test(target) || (/&\s*$/.test(redirect) && /^(\d|-)$/.test(target))
        if (redirect.includes('>') && !isSafe) refuse(`> ${target}`)
      } else if (rest().startsWith('<(')) {
        at += 2
        list(')')
        words.push('<()')
      } else if (char === '(') {
        if (!words.every((one) => OPENERS.has(one))) refuse(`${words.join(' ')}(`)
        at++
        list(')')
      } else if (/[;&|\n]/.test(char)) {
        at++
        finish()
      } else if (char === '#') at += rest().search(/\n|$/)
      else if (/\s/.test(char)) at++
      else if (rest().startsWith('\\\n')) at += 2
      else if (/[<>)]/.test(char)) refuse(rest().slice(0, 40))
      else words.push(word())
    }
    if (end !== '') refuse(`a missing ${end}`)
    finish()
  }

  function substitution(): void {
    const plain = /^(?:\$\(\([^()`]*\)\)|`([^`\\]*)`)/.exec(rest())
    if (plain) {
      at += plain[0].length
      if (plain[1] !== undefined) commands.push(...commandsOf(plain[1]))
    } else if (rest().startsWith('$(')) {
      at += 2
      list(')')
    } else refuse('nested backquotes')
  }

  function word(): string {
    let text = ''
    let quote = ''
    while (at < script.length) {
      const char = script.charAt(at)
      if (quote === "'" || quote === "$'") {
        if (quote === "$'" && char === '\\') {
          const escape = /^\\([ntr\\'"])/.exec(rest())?.[0] ?? refuse('an escape in $\'\'')
          text += escape
          at += escape.length
          continue
        }
        if (char === "'") quote = ''
        else text += char
      } else if (char === '\\') {
        const next = script.charAt(++at)
        if (quote === '"' && !/["\\$`\n]/.test(next)) text += char
        if (next !== '\n') text += next
      } else if (char === '"') quote = quote === '"' ? '' : '"'
      else if (char === '`' || rest().startsWith('$(')) {
        substitution()
        text += '$()'
        continue
      } else if (/^\$\{[\s|]/.test(rest())) refuse(rest().slice(0, 40))
      else if (quote === '' && (char === "'" || rest().startsWith("$'"))) {
        quote = char === "'" ? "'" : "$'"
        at += quote.length - 1
      } else if (quote === '' && /[\s;&|<>()]/.test(char)) return text
      else text += char
      at++
    }
    return quote === '' ? text : refuse(`a missing ${quote}`)
  }

  list('')
  return commands
}

const words = (text: string): Set<string> => new Set(text.split(/\s+/))

/** Programs that write nothing, whatever their arguments. */
const READERS = words(`[ [[ test : true false echo printf cd pwd ls cat head tail wc nl tac rev grep egrep fgrep zgrep
  zcat gzcat cut tr paste join comm column fold expand diff cmp cksum md5 md5sum shasum sha256sum stat file basename
  dirname realpath readlink which type whereis whoami id uname sw_vers nproc date cal du df ps pgrep lsof seq sleep jq
  strings od hexdump printenv read break continue exit wait shift local export set unset expr`)

/** Programs that read unless an argument matches. */
const WRITES_WITH: Record<string, RegExp> = {
  rg: /^--(pre|hostname-bin)(=|$)/,
  fd: /^(-[a-zA-Z]*[xX]|--exec(-batch)?(=|$))/,
  sort: /^(-[a-zA-Z]*o|--output|--compress-program)/,
  tree: /^-[a-zA-Z]*o/,
  base64: /^(-o|--output)/,
  yq: /^(-[a-nq-zA-Z]*[is]|--in-?place|--split-exp)/,
  awk: /^(-[fi]|--(file|include))|\bsystem\s*\(|\|\s*getline|\|&|@load|@\w+\s*\(|\bprintf?\b("(\\.|[^"\\])*"|[^;}\n"|>])*(>|\|(?!\|))/,
  'ast-grep': /^(-U|--update-all|-i|--interactive|new|lsp)$/,
}

/** Programs that read when the text of their arguments matches. */
const READS_WITH: Record<string, RegExp> = {
  npm: /^(view|info|show|ls|list|why|explain|outdated|root)\b/,
  pnpm: /^(view|info|ls|list|why|outdated|root)\b/,
  yarn: /^(info|list|why)\b/,
  pip: /^(show|list|freeze|index)\b/,
  pip3: /^(show|list|freeze|index)\b/,
  go: /^(version|doc\b.*|env( [A-Z]\w*)*)$/,
  cargo: /^(tree|search|info)\b/,
  docker: /^(ps|images|inspect|logs)\b/,
  env: /^$/,
  uniq: /^(-\S+( |$))*[^- ]*$/,
}

const GIT_READERS = words(`log show diff blame annotate status grep ls-files ls-tree ls-remote rev-parse rev-list
  merge-base cat-file describe shortlog name-rev for-each-ref show-ref show-branch whatchanged count-objects
  check-ignore check-attr diff-tree diff-index diff-files range-diff cherry var version`)
const GIT_READS_WITH: Record<string, RegExp> = {
  remote: /^(-v|--verbose|(show|get-url)\b.*)?$/,
  stash: /^(list|show)\b/,
  config: /^(--(global|local|system|worktree|show-origin|show-scope) )*(--get\S*|--list|-l|get|list|[\w-]+\.[^ ]+$)( |$)/,
  worktree: /^list\b/,
  submodule: /^((status|summary)\b.*)?$/,
  notes: /^((list|show)\b.*)?$/,
  reflog: /^(?!expire|delete|drop|write)/,
  bisect: /^(log|view)\b/,
  'symbolic-ref': /^(-q |--short )*[^- ]+$/,
}
/** `git branch` and `git tag` list with these, and filter by names after one of the second kind. */
const GIT_LISTS = /^(-[arvil]+|-n\d*|--(all|remotes|list|show-current|verbose|ignore-case|(sort|format|column)=.*))$/
const GIT_FILTERS = /^(-l|--list|--(no-)?(contains|merged)(=.*)?|--points-at(=.*)?)$/
const GIT_CHANGES = /^(-[a-zA-Z]*[dDmMcCfusF]|--(delete|move|copy|force|edit-description|(un)?set-upstream.*|sign|file.*))$/

const CURL_SWITCHES = /^(-[fIiLsSv]+|--(fail|fail-with-body|head|include|location|compressed|no-progress-meter|silent|show-error|verbose|version))$/
const CURL_VALUES = /^(-[fIiLsSv]*[mAHrwoX]|--(connect-timeout|max-time|retry|retry-delay|user-agent|header|range|write-out|output|request))$/

/** An address, a command that prints, deletes or substitutes, or what joins them. No `w`, `r`, `e`. */
const SED_READS = /^(?:[\s;{}!,$\d+~]|\/(?:\\.|[^/\\])*\/I?|[pdqQlDPhHgGxnN=]|[sy]([^\w\s\\])(?:\\.|(?!\1)[^\\])*\1(?:\\.|(?!\1)[^\\])*\1[gpiIm\d]*)*$/

/** A setting of these runs a program or loads code. */
const RISKY_NAME = /^(GIT|GH|LD|DYLD|BASH|RIPGREP)_|PAGER|EDITOR|^(PATH|ENV|IFS|LESSOPEN)$/

function gitReads(args: Words): boolean {
  let at = 0
  for (; args[at]?.startsWith('-'); at++) {
    const flag = args[at] ?? ''
    if (flag === '--version') return true
    if (flag.startsWith('--config-env')) return false
    if (/^(-C|-c|--git-dir|--work-tree)$/.test(flag)) at++
    if (flag === '-c' && !/^(color\.|core\.quotepath=)/i.test(args[at] ?? '')) return false
  }
  const [command = '', ...rest] = args.slice(at)
  if (rest.some((arg) => /^--(output|ext-diff)(=|$)/.test(arg))) return false
  if (command === 'branch' || command === 'tag')
    return rest.some((arg) => GIT_FILTERS.test(arg))
      ? !rest.some((arg) => GIT_CHANGES.test(arg))
      : rest.every((arg) => GIT_LISTS.test(arg))
  // Git takes a long option by its first letters: these are `--open-files-in-pager`, `--upload-pack` and `--exec`.
  if (command === 'grep') return !rest.some((arg) => /^(-[a-dg-zA-Z]*O|--op)/.test(arg))
  if (command === 'ls-remote') return !rest.some((arg) => /^--(u|exe)/.test(arg))
  return GIT_READERS.has(command) || matches(GIT_READS_WITH, command, rest)
}

function ghReads(args: Words): boolean {
  const [command = '', action = ''] = args
  if (command === 'search') return true
  if (command !== 'api')
    return /^(view|list|status|diff|checks)$/.test(action) && !/^(auth|secret)$/.test(command) && !args.includes('--web')
  if (args.some((arg) => /^(\/?graphql|--input.*)$/.test(arg))) return false
  const method = /(?:^| )(?:-X ?|--method[ =])(\S+)/.exec(args.join(' '))?.[1]
  return method ? /^(get|head)$/i.test(method) : !args.some((arg) => /^(-[fF]|--(raw-)?field)/.test(arg))
}

function curlReads(args: Words): boolean {
  let hasUrl = false
  for (let at = 0; at < args.length; at++) {
    const arg = args[at] ?? ''
    if (arg.startsWith('https://')) hasUrl = true
    else if (CURL_VALUES.test(arg)) {
      const value = args[++at] ?? ''
      if (value.startsWith('@') || value.includes('%output')) return false
      if (/(o|--output)$/.test(arg) && !/^(-|\/dev\/null)$/.test(value)) return false
      if (/(X|--request)$/.test(arg) && !/^(GET|HEAD)$/.test(value)) return false
    } else if (!CURL_SWITCHES.test(arg)) return false
  }
  return hasUrl || args.includes('--version')
}

function findReads(args: Words): boolean {
  return args.every((arg, index) => {
    if (/^-(delete|fprint.*|fls)$/.test(arg)) return false
    if (!/^-(exec|ok)(dir)?$/.test(arg)) return true
    const command = args.slice(index + 1)
    const end = command.findIndex((one) => one === ';' || one === '+')
    return reads(command.slice(0, end < 0 ? undefined : end))
  })
}

function sedReads(args: Words): boolean {
  if (args.some((arg) => /^(-[a-zA-Z]*[iIf]|--(in-place|file|expression))/.test(arg))) return false
  const given = args.filter((_, index) => /^-[nErsu]*e$/.test(args[index - 1] ?? ''))
  const scripts = given.length > 0 ? given : args.filter((arg) => !arg.startsWith('-')).slice(0, 1)
  return scripts.every((script) => SED_READS.test(script))
}

const matches = (rules: Record<string, RegExp>, name: string, args: Words): boolean =>
  Object.hasOwn(rules, name) && rules[name]!.test(args.join(' '))

const isRiskySetting = (word: string): boolean => {
  const [, name, value] = /^(\w+)=([\s\S]*)$/.exec(word) ?? []
  return name !== undefined && RISKY_NAME.test(name) && !/^(cat|0|1|)$/.test(value ?? '')
}

function reads(command: Words): boolean {
  let at = 0
  while (OPENERS.has(command[at] ?? '') || /^\w+=/.test(command[at] ?? '')) at++
  if (command.slice(0, at).some(isRiskySetting)) return false
  const [program, ...args] = command.slice(at)
  if (program === undefined || CLOSERS.has(program) || program === 'for') return true
  if (READERS.has(program)) return !(program === 'export' && args.some(isRiskySetting))
  if (args.length === 1 && /^(--version|--help|-[Vh])$/.test(args[0] ?? '')) return !program.includes('/')
  // Elsewhere, as in `pytest -v`, it asks for more output.
  if (args.length === 1 && args[0] === '-v' && SAYS_VERSION.test(program)) return true
  if (Object.hasOwn(WRITES_WITH, program)) return !args.some((arg) => WRITES_WITH[program]!.test(arg))
  if (matches(READS_WITH, program, args)) return true
  // These run another command, which then has to read as well.
  if (program === 'env') return reads(args)
  if (program === 'command') return /^-[vV]$/.test(args[0] ?? '') || reads(args)
  if (program === 'timeout') return reads(args.slice(1))
  if (program === 'xargs') {
    while (args[0]?.startsWith('-')) if (/^-[nIPLds]$/.test(args.shift() ?? '')) args.shift()
    return reads(args)
  }
  if (program === 'git') return gitReads(args)
  if (program === 'gh') return ghReads(args)
  if (program === 'curl') return curlReads(args)
  if (program === 'find') return findReads(args)
  return program === 'sed' && sedReads(args)
}

/** The part of a Bash command that does more than read, or undefined when all of it reads. */
export function writingPart(script: string): string | undefined {
  try {
    return commandsOf(script)
      .find((command) => !reads(command))
      ?.join(' ')
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
