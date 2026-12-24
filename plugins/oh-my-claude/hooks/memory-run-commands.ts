import type { EngineInterface } from 'claude-code'
import type { Config } from './config'
import { startRun } from './memory-runs'
import type { RunRequest } from './memory-talks'

/** Splits a command's arguments into words, `--flag value`, `--flag=value` and flags that take no value. */
export function parseArgs(args: string, booleans: readonly string[] = []): { words: string[]; flags: Map<string, string> } {
  const words: string[] = []
  const flags = new Map<string, string>()
  const tokens = args.split(/\s+/).filter((token) => token !== '')
  while (tokens.length > 0) {
    const token = tokens.shift() ?? ''
    const [, name, value] = /^--([^=]+)(?:=(.*))?$/.exec(token) ?? []
    if (name === undefined) words.push(token)
    else if (value !== undefined) flags.set(name, value)
    else flags.set(name, booleans.includes(name) || tokens[0]?.startsWith('--') ? '' : (tokens.shift() ?? ''))
  }
  return { words, flags }
}

const listed = (value: string | undefined): string[] => [
  ...new Set((value ?? '').split(',').map((one) => one.trim()).filter((one) => /^[\w-]+$/.test(one))),
]

export async function reflectCommand($: EngineInterface, config: Config, folder: string, args: string): Promise<string> {
  if (!config.memory.reflection.enabled)
    return 'reflection is disabled; set memory.reflection.enabled to true in ~/.claude/oh-my-claude/settings.jsonc to enable it'
  const { words, flags } = parseArgs(args)
  const recent = flags.has('recent') ? Number.parseInt(flags.get('recent') ?? '', 10) : undefined
  if (recent !== undefined && !(recent > 0))
    return '--recent expects a positive integer, for example /reflect --recent 5'
  const conversations = listed(flags.get('conversation'))
  const focus = words.join(' ')
  const started = await startRun($, config, folder, 'reflection', {
    trigger: 'manual',
    ...(focus === '' ? {} : { focus }),
    ...(recent === undefined ? {} : { recent }),
    ...(conversations.length === 0 ? {} : { conversations }),
  })
  if ('problem' in started) return started.problem
  const scope = [
    ...(recent === undefined ? [] : [`recent ${recent}`]),
    ...(conversations.length === 0 ? [] : [`conversations ${conversations.join(', ')}`]),
    ...(focus === '' ? [] : [`focus "${focus}"`]),
  ]
  const suffix = scope.length === 0 ? '' : ` (${scope.join('; ')})`
  return `reflection run ${started.id} reserved${suffix}; it starts at the next idle boundary`
}

/** It works by hand while automatic dreams are off. */
export async function dreamCommand($: EngineInterface, config: Config, folder: string, args: string): Promise<string> {
  const { words, flags } = parseArgs(args, ['auto'])
  const modes = ['auto', 'recent', 'conversation', 'from'].filter((flag) => flags.has(flag))
  if (modes.length > 1) return 'choose exactly one of --auto, --recent, --conversation, or --from'
  const focus = words.join(' ')
  const request: RunRequest = { trigger: 'dream', ...(focus === '' ? {} : { focus }) }
  for (const flag of ['to', 'recent', 'conversation', 'from'])
    if (flags.get(flag) === '') return `--${flag} requires a value`
  const target = flags.get('to')
  if (target !== undefined) {
    if (/^(?:\/|[a-z]:[\\/])/i.test(target)) return '--to must be a memory-repo-relative document path'
    if (target.split('/').some((part) => part === '..' || part === '.' || part === '' || part === '.git'))
      return '--to must be a memory-repo-relative document path without traversal'
    if (!target.endsWith('.md')) return '--to must target a .md document in the memory repo'
    request.target = target
  }
  if (flags.has('recent')) {
    request.recent = Number(flags.get('recent'))
    if (!Number.isInteger(request.recent) || request.recent <= 0) return '--recent expects a positive integer'
  }
  if (flags.has('conversation')) {
    request.conversations = listed(flags.get('conversation'))
    if (request.conversations.length === 0) return '--conversation expects one or more comma-separated ids'
  }
  if (flags.has('from')) {
    const path = /^transcript:(.+)$/.exec(flags.get('from') ?? '')?.[1]
    if (path === undefined) return '--from expects transcript:<path> to a Claude Code session JSONL file'
    request.from = path.startsWith('/') ? path : `${await $.session.cwd()}/${path}`
    if ((await $.fs.stat(request.from).catch(() => undefined))?.kind !== 'file')
      return '--from transcript:<path> must name a Claude Code session JSONL file'
  }
  const started = await startRun($, config, folder, 'dream', request)
  if ('id' in started) return `dream run ${started.id} reserved`
  return flags.has('recent') && started.problem.startsWith('dream found no')
    ? '--recent found no unreflected conversations'
    : started.problem
}
