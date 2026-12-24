import type { ApiMessage, On } from 'claude-code'
import { type Engine, mock } from 'claude-code/testing'

const DONE = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
const SETTINGS = '/w/.oh-my-claude/settings.jsonc'

/** A project under `/w` in memory. `world.run` answers for every program: output, a result, or why it did not start. */
export function project(on: On, files: Record<string, string> = {}) {
  const disk = new Map(Object.entries(files))
  const world = {
    disk,
    calls: [] as (readonly string[])[],
    messages: [] as ApiMessage[],
    logs: [] as string[],
    run: (_argv: readonly string[], _stdin: string): string | Partial<typeof DONE> | { deny: string } => '',
    /** Writes the project's settings and has them read, as at the next prompt. */
    settings: async ($: Engine, settings: object) => {
      disk.set(SETTINGS, JSON.stringify(settings))
      await $.prompt.submit({ text: 'next', wait: false, origin: { kind: 'composer' } })
    },
  }
  mock.env(on, { HOME: '/home/me' })
  on('ui.log', (_, e) => {
    world.logs.push(e.text)
    return { value: undefined }
  })
  on('session.root', () => ({ value: '/w' }))
  on('session.messages', () => ({ value: world.messages }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('fs.read', (_, e) => (disk.has(e.path) ? { value: disk.get(e.path)! } : { deny: 'ENOENT' }))
  on('fs.exists', (_, e) => ({ value: disk.has(e.path) }))
  on('fs.stat', (_, e) =>
    disk.has(e.path)
      ? { value: { kind: 'file', size: disk.get(e.path)!.length, mtimeMs: 0, isLink: false } }
      : { deny: 'failed: ENOENT' },
  )
  on('fs.list', (_, e) => {
    const below = [...disk.keys()].filter((path) => path.startsWith(`${e.path}/`))
    const names = new Set(below.map((path) => path.slice(e.path.length + 1).split('/')[0]!))
    return { value: [...names].map((name) => ({ name, kind: 'file' as const, size: 0, mtimeMs: 0, isLink: false })) }
  })
  on('fs.write', (_, e) => {
    disk.set(e.path, e.text)
    return { value: undefined }
  })
  on('process.run', (_, e) => {
    world.calls.push(e.argv)
    const run = world.run(e.argv, e.init?.stdin ?? '')
    if (typeof run === 'object' && 'deny' in run) return run
    return { value: { ...DONE, ...(typeof run === 'string' ? { stdout: run } : run) } }
  })
  on('tool.call', (_, e) => {
    if (e.tool === 'Write') disk.set(e.file_path, e.content)
    return { result: {} }
  })
  return world
}
