import type { EngineInterface } from 'claude-code'

/** What is settled in this process, by session: extensions looked up already, and notes given. */
const settled = new Set<string>()

export async function missingServer($: EngineInterface, path: string): Promise<string | undefined> {
  const session = await $.session.id()
  const extension = `${session} ${/\.?[^./\\]+$/.exec(path)?.[0].toLowerCase()}`
  if (settled.has(extension)) return undefined
  settled.add(extension)
  const argv = ['node', `${$.plugin.root}/mcp/start.mjs`, 'lsp', 'missing', path]
  // Without Node there is nothing to say here: the servers that need it have failed already.
  const found = await $.process.run(argv, { cwd: await $.session.root() }).catch(() => undefined)
  // The file lies outside every project. The next one with this extension may not.
  if (found?.exitCode === 2) settled.delete(extension)
  const text = found?.exitCode === 0 ? found.stdout : ''
  if (text === '' || settled.has(`${session} ${text}`)) return undefined
  settled.add(`${session} ${text}`)
  return `LSP note for ${path} (the edit itself is not affected):\n${text}`
}

/** A compacted conversation has lost its notes, so they may come again. */
export function serversCompacted(): void {
  settled.clear()
}
