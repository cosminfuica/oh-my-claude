import type { EngineInterface } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'
import { missingServer, serversCompacted } from '../hooks/servers'

const NOT_INSTALLED = "LSP server 'typescript' for .ts, .js is NOT INSTALLED."

/** The part of `$` that missingServer uses. `look` stands in for the program it runs. */
function engine(session: string, look: (path: string) => { exitCode: number; stdout: string }): EngineInterface {
  const run = async (argv: readonly string[]) => look(argv.at(-1) ?? '')
  const session$ = { id: async () => session, root: async () => '/w' }
  return { plugin: { root: '/plugin' }, session: session$, process: { run } } as unknown as EngineInterface
}

describe('missingServer', () => {
  test('gives one note per server, looks an extension up once, and starts over after a compaction', async () => {
    const looked: string[] = []
    const $ = engine('s1', (path) => {
      looked.push(path)
      return { exitCode: 0, stdout: NOT_INSTALLED }
    })
    const note = `LSP note for /w/a.ts (the edit itself is not affected):\n${NOT_INSTALLED}`
    expect(await missingServer($, '/w/a.ts')).toBe(note)
    expect(await missingServer($, '/w/b.TS')).toBe(undefined)
    expect(await missingServer($, '/w/c.js')).toBe(undefined)
    expect(looked).toEqual(['/w/a.ts', '/w/c.js'])
    serversCompacted()
    expect(await missingServer($, '/w/a.ts')).toBe(note)
  })

  test('a file outside every project does not settle its extension', async () => {
    const $ = engine('s2', (path) => ({ exitCode: path.startsWith('/tmp') ? 2 : 0, stdout: NOT_INSTALLED }))
    expect(await missingServer($, '/tmp/a.py')).toBe(undefined)
    expect(await missingServer($, '/w/a.py')).toContain(NOT_INSTALLED)
  })

  test('stays quiet when a server is there, when the look fails, and when there is no Node', async () => {
    expect(await missingServer(engine('s3', () => ({ exitCode: 0, stdout: '' })), '/w/a.go')).toBe(undefined)
    expect(await missingServer(engine('s4', () => ({ exitCode: 1, stdout: 'x' })), '/w/a.go')).toBe(undefined)
    const broken = engine('s5', () => {
      throw new Error('ENOENT node')
    })
    expect(await missingServer(broken, '/w/a.go')).toBe(undefined)
  })
})
