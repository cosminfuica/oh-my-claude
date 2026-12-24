import type { EngineInterface, PromptSubmitInput, ToolCallInput } from 'claude-code'
import {
  judgeCommand,
  type KillGuardContext,
  type KillGuardVerdict,
  type ProcessRow,
  parsePsRows,
  protectedSet,
  refuse,
  type SelectResult,
} from '../scripts/kill-guard/judge.mjs'
import type { Config } from './config'
import { claudeFolder, errorText } from './shared'

/** One word of a shell command. `dynamic` marks a word that only the shell can complete. */
export type Word = { text: string; dynamic: boolean }

/** One command of a shell line, without its assignments, keywords and wrappers such as `bash -c`. */
export type ShellCommand = { name: string; path: string; args: Word[]; assigned: string[]; isElevated: boolean }

const KEYWORDS = new Set(['!', '{', '}', 'if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until'])
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh'])
/** Commands that run another one, with their short flags that take a value. */
const WRAPPERS: Record<string, string> = {
  command: '',
  builtin: '',
  exec: 'a',
  nohup: '',
  time: 'of',
  nice: 'n',
  stdbuf: 'ioe',
  caffeinate: 'tw',
  setsid: '',
  sudo: 'ughpCDrtUT',
  doas: 'uC',
  env: 'uC',
  timeout: 'sk',
  xargs: 'ILnPsdEa',
}
/** Their long flags whose value is the next word. */
const VALUED_LONG = /^--(?:signal|kill-after|user|group|chdir|unset|adjustment|max-args|max-procs)$/

/** Every command a shell line runs, also those inside `$(...)`, `bash -c` and `eval`. Heredoc bodies are data. */
export function shellCommands(source: string, depth = 0): ShellCommand[] {
  const found: ShellCommand[] = []
  const match = (pattern: RegExp, at: number): RegExpExecArray | null => {
    pattern.lastIndex = at
    return pattern.exec(source)
  }
  const after = (mark: string, at: number): number => {
    const end = source.indexOf(mark, at)
    return end < 0 ? source.length : end + mark.length
  }

  const unwrap = (words: Word[], inherited: string[] = [], isElevated = false): ShellCommand[] => {
    const assigned = [...inherited]
    let start = 0
    for (; start < words.length; start++) {
      const { text } = words[start]!
      if (/^[A-Za-z_]\w*\+?=/.test(text)) assigned.push(text)
      // Its name comes next, then what it runs.
      else if (text === 'function') start++
      else if (!KEYWORDS.has(text)) break
    }
    const first = words[start]
    // `$HOME/bin/x` still names its program.
    if (first === undefined || (first.dynamic && !first.text.includes('/'))) return []
    const args = words.slice(start + 1)
    const name = first.text.slice(first.text.lastIndexOf('/') + 1)
    if (SHELLS.has(name) || name === 'eval') {
      const flag = args.findIndex(({ text }) => /^-[a-z]*c$/.test(text))
      if (flag < 0 && name !== 'eval') return [{ name, path: first.text, args, assigned, isElevated }]
      const script = name === 'eval' ? args : args.slice(flag + 1, flag + 2)
      if (depth >= 3) return []
      return shellCommands(script.map(({ text }) => text).join(' '), depth + 1).map((command) => ({
        ...command,
        assigned: [...assigned, ...command.assigned],
        isElevated: isElevated || command.isElevated,
      }))
    }
    // `command -v` only looks a name up.
    if (name === 'command' && /^-[pvV]*[vV]/.test(args[0]?.text ?? '')) return []
    const valued = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name] : undefined
    if (valued === undefined) return [{ name, path: first.text, args, assigned, isElevated }]
    let at = 0
    while (args[at]?.text.startsWith('-')) {
      const flag = args[at++]!.text
      if (flag === '--') break
      if (VALUED_LONG.test(flag)) at++
      if (!flag.startsWith('--') && [...flag].findIndex((letter) => valued.includes(letter)) === flag.length - 1) at++
    }
    const isSudo = name === 'sudo' || name === 'doas'
    return unwrap(args.slice(name === 'timeout' ? at + 1 : at), assigned, isElevated || isSudo)
  }

  const read = (start: number, close: string): number => {
    let words: Word[] = []
    let word: Word | undefined
    let isTarget = false
    let heredocs: string[] = []
    let i = start
    const add = (text: string, dynamic = false): void => {
      word = { text: (word?.text ?? '') + text, dynamic: dynamic || (word?.dynamic ?? false) }
    }
    const endWord = (): void => {
      if (word === undefined) return
      if (!isTarget) words.push(word)
      isTarget = false
      word = undefined
    }
    const endCommand = (): void => {
      endWord()
      found.push(...unwrap(words))
      words = []
    }
    /** A `$` or a backtick, which mean the same inside double quotes. */
    const expand = (): void => {
      const name = match(/\$(?:\w+|[@*#?$!-])/y, i)
      add(source[i] === '$' && name === null && !/^\$[({']/.test(source.slice(i, i + 2)) ? '$' : '', true)
      if (source[i] === '`') i = read(i + 1, '`')
      else if (source.startsWith('$((', i)) i = after('))', i)
      else if (source.startsWith('$(', i)) i = read(i + 2, ')')
      else if (source.startsWith('${', i)) i = after('}', i)
      else i += name?.[0].length ?? 1
    }

    while (i < source.length) {
      const char = source[i]!
      if (char === close) {
        endCommand()
        return i + 1
      }
      if (char === '#' && word === undefined) i = match(/[^\n]*/y, i)![0].length + i
      else if (char === '\\') {
        if (source[i + 1] !== '\n') add(source[i + 1] ?? '')
        i += 2
      } else if (char === "'") {
        const end = after("'", i + 1)
        add(source.slice(i + 1, end - 1))
        i = end
      } else if (char === '"') {
        add('')
        for (i++; i < source.length && source[i] !== '"';) {
          if (source[i] === '$' || source[i] === '`') expand()
          else if (source[i] === '\\' && '$`"\\\n'.includes(source[i + 1] ?? '')) {
            if (source[i + 1] !== '\n') add(source[i + 1]!)
            i += 2
          } else add(source[i++]!)
        }
        i++
      } else if (char === '$' || char === '`') expand()
      else if (/^[<>]\(/.test(source.slice(i, i + 2))) {
        add('', true)
        i = read(i + 2, ')')
      } else if (char === '<' || char === '>' || source.startsWith('&>', i)) {
        if (/^\d+$/.test(word?.text ?? '')) word = undefined
        endWord()
        const heredoc = match(/<<(?!<)-?[ \t]*\\?(["']?)([^\s"'|&;<>()`]+)\1/y, i)
        if (heredoc !== null) heredocs.push(heredoc[2]!)
        else isTarget = true
        i += (heredoc ?? match(/&>>?|<<<|>[>|&]?|<[>&]?/y, i))![0].length
      } else if (char === '(' && word?.text.endsWith('=')) {
        add('', true)
        i = after(')', i)
      } else if (char === '(') {
        endCommand()
        i = read(i + 1, ')')
      } else if (/[;&|)\n]/.test(char)) {
        endCommand()
        i += match(/&&|\|[|&]|[\s\S]/y, i)![0].length
        if (char !== '\n') continue
        for (const delimiter of heredocs)
          while (i < source.length) {
            const line = match(/[^\n]*/y, i)![0]
            i += line.length + 1
            if (line.trim() === delimiter) break
          }
        heredocs = []
      } else if (/\s/.test(char)) {
        endWord()
        i++
      } else {
        add(char, /[*?[]/.test(char))
        i++
      }
    }
    endCommand()
    return i
  }

  read(0, '')
  return found
}

type Machine = { platform: string; agentPid: number; rows: ProcessRow[] }
const UNKNOWN: Machine = { platform: 'unknown', agentPid: 0, rows: [] }

/**
 * This computer and its processes. A child's parent is this very agent.
 * shortcut: without `ps`, as in a small container, only the agent and pid 1 are known, read /proc if that ever hurts.
 */
async function readMachine($: EngineInterface): Promise<Machine> {
  const list = 'echo "$PPID $(uname)"; exec ps -A -o pid=,ppid=,pgid=,sess=,uid=,ucomm=,args='
  try {
    const { stdout } = await $.process.run(['/bin/sh', '-c', list], { timeoutMs: 5000 })
    const [, pid = '', system = ''] = /^(\d+) (\w+)/.exec(stdout) ?? []
    return { platform: system.toLowerCase(), agentPid: Number(pid), rows: parsePsRows(stdout) }
  } catch {
    return (await $.env.get('OS')) === 'Windows_NT' ? { ...UNKNOWN, platform: 'win32' } : UNKNOWN
  }
}

const freshShell = ({ platform, agentPid, rows }: Machine, view: KillGuardContext['view']): KillGuardContext => ({
  platform,
  agentPid,
  agentPpid: rows.find(({ pid }) => pid === agentPid)?.ppid,
  vantage: { kind: 'fresh-session' },
  shell: 'bash',
  view,
})

/** Whether the shells of the model can judge a kill again, with its real arguments. Unset until one starts. */
type Shells = { machine: Machine; canJudge: boolean }
let shells: Promise<Shells> | undefined

/**
 * Switches that judging on, through the variables that `scripts/kill-guard/env.sh` reads. Without Node the shells still
 * protect numbers. A program that did not answer in time is asked again at the next command.
 */
async function guardShells($: EngineInterface): Promise<Shells> {
  const machine = await readMachine($)
  if (machine.agentPid === 0) {
    if (machine.platform !== 'win32') shells = undefined
    return { machine, canJudge: false }
  }
  const folder = `${$.plugin.root}/scripts/kill-guard`
  const node = await $.process.run(['node', `${folder}/check.mjs`], { timeoutMs: 5000 }).then(
    ({ exitCode, stdout }) => (exitCode === 0 ? stdout.trim() : undefined),
    (error) => {
      if (!errorText(error).includes('ENOENT')) shells = undefined
      return undefined
    },
  )
  const pids = [...protectedSet(freshShell(machine, () => undefined), machine.rows).keys()]
  const set = [
    await $.env.set('OH_MY_CLAUDE_KILL_GUARD_PROTECTED', pids.join(',')),
    await $.env.set('OH_MY_CLAUDE_KILL_GUARD_NODE', node),
    await $.env.set('OH_MY_CLAUDE_KILL_GUARD', folder),
  ]
  return { machine, canJudge: node !== undefined && set.every(({ deny }) => deny === undefined) }
}

/**
 * Whether the shells of this session load `env.sh`: only when the SessionStart hook has left its line for them. It has
 * not run when the plugin came into a running session.
 */
async function shellsLoadGuard($: EngineInterface): Promise<boolean> {
  const folder = `${await claudeFolder($)}/session-env/${await $.session.id()}`
  for (const { name } of await $.fs.list(folder).catch(() => []))
    if ((await $.fs.read(`${folder}/${name}`).catch(() => '')).includes('OH_MY_CLAUDE_KILL_GUARD/env.sh')) return true
  return false
}

/** Switches it off for the shells that start from now on, also when an outer Claude Code session switched it on. */
export async function releaseShells($: EngineInterface): Promise<void> {
  shells = undefined
  await $.env.set('OH_MY_CLAUDE_KILL_GUARD', undefined).catch(() => undefined)
}

async function pgrep($: EngineInterface, args: string[]): Promise<SelectResult> {
  try {
    const { exitCode, stdout } = await $.process.run(['pgrep', ...args], { timeoutMs: 5000 })
    if (exitCode > 1) return { ok: false, reason: `pgrep exited ${exitCode}` }
    return { ok: true, pids: (stdout.match(/^\d+$/gm) ?? []).map(Number) }
  } catch {
    return { ok: false, reason: 'pgrep did not finish' }
  }
}

/** The body of a here-document with a quoted mark is plain text, where an apostrophe would end the judge's reading. */
const HEREDOC_TEXT = /(<<-?[ \t]*(['"])([\w.-]+)\2[^\n]*\n)[\s\S]*?^([ \t]*\3)$/gm

/** On macOS a login shell puts /usr/bin before the guard's folder, and a line can do that by itself. */
const RESETS_PATH =
  /(?<![\w.])(?:ba|z|k|da)?sh\s+(?:[-\w]+\s+)*?(?:-\w*l|--login|-o\s+login)|\bPATH=|\/\.?(?:z|bash_)?profile\b|path_helper|\bcommand\s+-p/

const KILL = /^(?:kill|pkill|killall)$/

/** A command in words that the judge can read. */
const plain = (name: string, args: Word[]): string =>
  [name, ...args.map(({ text, dynamic }) => `'${text.replaceAll("'", "'\\''")}'${dynamic ? '"$x"' : ''}`)].join(' ')

/** Each `pgrep` that a kill in the same line takes its targets from. By then they are mere numbers. */
function feeders(line: string, commands: ShellCommand[]): ShellCommand[] {
  const last = commands.findLastIndex(
    ({ name, args }) =>
      KILL.test(name) && (args.some(({ dynamic }) => dynamic) || !args.some(({ text }) => /^[^-]/.test(text))),
  )
  if (last < 0) return []
  // `done < <(pgrep ...)` stands behind the loop that reads it.
  return (line.includes('<(') ? commands : commands.slice(0, last)).filter(({ name }) => name === 'pgrep')
}

/** Refuses a kill that would reach every process, or one that the agent lives in. */
export async function guardsBeforeTool($: EngineInterface, e: ToolCallInput): Promise<string | undefined> {
  if (e.tool !== 'Bash' && e.tool !== 'Monitor') return undefined
  const started = await (shells ??= guardShells($).catch(() => ({ machine: UNKNOWN, canJudge: false })))
  if (!e.command?.includes('kill')) return undefined
  let { machine } = started
  const isJudgedLater = started.canJudge && !RESETS_PATH.test(e.command) && (await shellsLoadGuard($))
  const command = e.command
    .replace(HEREDOC_TEXT, '$1$4')
    // The parent of these shells is the agent. While its number is unknown, that of another protected process will do.
    .replace(/\$(?:PPID\b|\{PPID\})/g, String(machine.agentPid || 1))

  let isFresh = false
  const selected = new Map<string, SelectResult>()
  const judge = async (line: string): Promise<KillGuardVerdict> => {
    for (;;) {
      let isAsked = false
      const wanted: string[][] = []
      const select = (args: string[]): SelectResult => {
        const known = selected.get(args.join('\0'))
        if (known === undefined) wanted.push(args)
        return known ?? { ok: true, pids: [] }
      }
      const view = () => {
        isAsked = true
        // What cannot be listed here is left to the shell when that judges too.
        return machine.rows.length > 0 || isJudgedLater ? { rows: machine.rows, select } : undefined
      }
      const verdict = judgeCommand(line, freshShell(machine, view))
      // The judge cannot wait for a program, so it is asked again with what `ps` and then `pgrep` found.
      if (isAsked && !isFresh) {
        const now = await readMachine($)
        if (now.agentPid !== 0) machine = now
        isFresh = true
      } else if (wanted.length === 0) return verdict
      else for (const args of wanted) selected.set(args.join('\0'), await pgrep($, args))
    }
  }

  /** Where nothing judges a name later, it has to be known now. A number stays free. */
  const denial = (verdict: KillGuardVerdict, isLast: boolean): string | undefined => {
    if (verdict.action === 'refuse') return verdict.message
    if (verdict.action !== 'defer' || !isLast || !/pattern|option/.test(verdict.reason)) return undefined
    return refuse('R5', `${verdict.reason}, and nothing judges it then`, 'Write the value out literally.').message
  }

  const first = await judge(command)
  if (first.action === 'refuse' || machine.platform === 'win32') return denial(first, false)
  const commands = shellCommands(command)
  for (const { args } of feeders(command, commands)) {
    if (args.some(({ text }) => SHELLS.has(text.replace(/^[\^-]+|\$$/g, ''))))
      return refuse('R2', 'it finds the shells of other sessions too').message
    const deny = denial(await judge(plain('pkill', args)), true)
    if (deny !== undefined) return deny
  }
  if (first.action === 'allow' || !first.reason.includes('parsed')) return denial(first, !isJudgedLater)
  // The judge cannot read a function, a `case` or a command from a variable, but each kill in there by itself.
  for (const { name, path, args, isElevated } of commands)
    if (KILL.test(name)) {
      const deny = denial(await judge(plain(isElevated ? `sudo ${path}` : path, args)), !isJudgedLater)
      if (deny !== undefined) return deny
    }
  return undefined
}

const PLUGIN = 'oh-my-claude'
const switchedOff = (name: string) => `The skill ${PLUGIN}:${name} is switched off in the "disabled_skills" setting.`

/** A person's own skill of that name stays free. */
export async function disabledSkill($: EngineInterface, e: ToolCallInput, config: Config): Promise<string | undefined> {
  if (e.tool !== 'Skill') return undefined
  const name = e.skill.replace(`${PLUGIN}:`, '')
  if (!config.disabled_skills.includes(name)) return undefined
  if (name === e.skill && (await $.command.list()).some((one) => one.name === name && one.plugin !== PLUGIN))
    return undefined
  return switchedOff(name)
}

export function disabledCommand({ command }: PromptSubmitInput, config: Config): string | undefined {
  const [plugin, name = ''] = command?.name.split(':') ?? []
  return plugin === PLUGIN && config.disabled_skills.includes(name) ? switchedOff(name) : undefined
}

export function withoutDisabledSkills(listing: string, config: Config): string {
  // The model would start the mode by itself when it reads the keyword that the person switched off.
  const isOff = config.keyword_detector.disabled_keywords.includes('ultrawork')
  const hidden = isOff ? [...config.disabled_skills, 'ultrawork'] : config.disabled_skills
  const isDisabled = (entry: string) => hidden.some((name) => entry.startsWith(`- ${PLUGIN}:${name}:`))
  return listing
    .split(/\n(?=- )/)
    .filter((entry) => !isDisabled(entry))
    .join('\n')
}
