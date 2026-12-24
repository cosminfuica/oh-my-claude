import type { ApiMessage } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'
import { detectFormatter } from '../hooks/format'
import { project } from './project'

const PRETTIER = { '/w/.prettierrc': '', '/w/package.json': '{}', '/w/node_modules/.bin/prettier': '' }
const NOTE =
  '(Oh My Claude) auto-formatted a.ts with prettier (+1/-0 lines). File content changed; re-read before exact-text edits.'

describe('formatter', () => {
  test('the first marker decides alone', () => {
    const tool = (markers: string[], path: string, pyproject?: string) =>
      detectFormatter(markers, path, pyproject)?.tool
    expect(tool(['biome.json', '.prettierrc'], 'a.ts')).toBe('biome')
    expect(tool(['.prettierrc.json'], 'a.ts')).toBe('prettier')
    expect(tool(['prettier.config.mjs'], 'a.md')).toBe('prettier')
    expect(tool(['Cargo.toml'], 'a.rs')).toBe('rustfmt')
    expect(tool(['Cargo.toml', 'go.mod'], 'a.go')).toBe(undefined)
    expect(tool(['go.mod'], 'a.go')).toBe('gofmt')
    expect(tool(['pyproject.toml'], 'a.py', '[tool.ruff]\nline-length=88')).toBe('ruff')
    expect(tool(['pyproject.toml'], 'a.py', '[tool.black]')).toBe(undefined)
    expect(tool(['package.json'], 'a.ts')).toBe(undefined)
  })

  test("writes what the project's own formatter answers and says so", async ($, on) => {
    const world = project(on, PRETTIER)
    world.run = ([program]) => (program === 'git' ? { exitCode: 1 } : 'const a = {\n  b: 1 };\n')
    const { context } = await $.tool.call({ tool: 'Write', file_path: '/w/a.ts', content: 'const a={b:1}\n' })
    expect(context).toEqual([NOTE])
    expect(world.disk.get('/w/a.ts')).toBe('const a = {\n  b: 1 };\n')
    expect(world.calls.at(-1)).toEqual(['/w/node_modules/.bin/prettier', '--stdin-filepath', '/w/a.ts'])
  })

  test('never harms the file: a failed run, a newer edit and an ignored file change nothing', async ($, on) => {
    const world = project(on, PRETTIER)
    await world.settings($, { disabled_components: ['loop-guard'] })
    const write = async (formatter: typeof world.run) => {
      world.run = (argv, stdin) => (argv[0] === 'git' ? { exitCode: 1 } : formatter(argv, stdin))
      return (await $.tool.call({ tool: 'Write', file_path: '/w/a.ts', content: 'const a=1\n' })).context
    }
    expect(await write(() => ({ exitCode: 1, stdout: 'damage' }))).toBe(undefined)
    expect(await write(() => ({ stdout: 'const a', isStdoutTruncated: true }))).toBe(undefined)
    expect(await write(() => '')).toBe(undefined)
    expect(world.disk.get('/w/a.ts')).toBe('const a=1\n')
    const newer = () => {
      world.disk.set('/w/a.ts', 'newer')
      return 'const a = 1\n'
    }
    expect(await write(newer)).toBe(undefined)
    expect(world.disk.get('/w/a.ts')).toBe('newer')
    world.run = () => 'const a = 1\n'
    await $.tool.call({ tool: 'Write', file_path: '/w/a.ts', content: 'const a=1\n' })
    expect(world.disk.get('/w/a.ts')).toBe('const a=1\n')
  })

  test('a file that is not UTF-8 stays as it is', async ($, on) => {
    const world = project(on, PRETTIER)
    world.run = ([program]) => (program === 'git' ? { exitCode: 1 } : 'damage')
    // How a UTF-16 file reads as UTF-8.
    const text = '\ufffd\ufffd*\0 \0\ufffd\0'
    await $.tool.call({ tool: 'Write', file_path: '/w/a.md', content: text })
    expect(world.disk.get('/w/a.md')).toBe(text)
  })

  test('Biome writes the file itself, because what it prints can lose characters', async ($, on) => {
    const world = project(on, { '/w/biome.json': '' })
    world.run = ([program]) => {
      if (program === 'git') return { exitCode: 1 }
      world.disk.set('/w/a.ts', 'const a = "⚠️";\n')
      return 'Formatted 1 file in 2ms. Fixed 1 file.'
    }
    const { context } = await $.tool.call({ tool: 'Write', file_path: '/w/a.ts', content: 'const a="⚠️"\n' })
    expect(context?.[0]).toContain('auto-formatted a.ts with biome (+0/-0 lines)')
    expect(world.disk.get('/w/a.ts')).toBe('const a = "⚠️";\n')
    expect(world.calls.at(-1)).toEqual(['biome', 'format', '--write', '/w/a.ts'])
  })

  test("rustfmt is told the edition of the file's crate", async ($, on) => {
    const world = project(on, {
      '/w/Cargo.toml': '[workspace]\nmembers = ["old", "new"]\n[workspace.package]\nedition = "2021"\n',
      '/w/old/Cargo.toml': '[package]\nedition.workspace = true\n',
      '/w/new/Cargo.toml': '[package]\nedition = "2024"\n',
    })
    world.run = ([program]) => (program === 'git' ? { exitCode: 1 } : 'fn a() {}\n')
    for (const [crate, edition] of [['old', '2021'], ['new', '2024']]) {
      await $.tool.call({ tool: 'Write', file_path: `/w/${crate}/src/a.rs`, content: 'fn a(){}\n' })
      expect(world.calls.at(-1)).toEqual(['rustfmt', '--edition', edition])
    }
  })

  test('a file of another project is left alone', async ($, on) => {
    const world = project(on, PRETTIER)
    world.run = () => ({ exitCode: 1 })
    await $.tool.call({ tool: 'Write', file_path: '/other/a.ts', content: 'const a=1\n' })
    expect(world.calls).toEqual([])
  })

  test('a missing formatter is worth a word only when it is required', async ($, on) => {
    const world = project(on, { '/w/biome.json': '' })
    world.run = ([program]) => (program === 'git' ? { exitCode: 128 } : { deny: 'failed to start: ENOENT' })
    const write = async () => (await $.tool.call({ tool: 'Write', file_path: '/w/a.ts', content: 'a' })).context
    expect(await write()).toBe(undefined)
    await world.settings($, { formatOnMutation: { mode: 'required' } })
    expect(await write()).toEqual(['Formatter biome is unavailable for a.ts'])
    for (const quiet of [{ languages: { typescript: false } }, { maxFileBytes: 0 }, { mode: 'off' }]) {
      await world.settings($, { formatOnMutation: { mode: 'required', ...quiet } })
      expect(await write()).toBe(undefined)
    }
  })
})

describe('comment checker', () => {
  const HEAD = 'comment-checker found issues in /w/a.ts:\nCOMMENT/DOCSTRING DETECTED - IMMEDIATE ACTION REQUIRED\n'

  test('reports the comments a Write brings, then the format', async ($, on) => {
    const world = project(on, PRETTIER)
    world.run = ([program], text) => (program === 'git' ? { exitCode: 1 } : `${text}\n`)
    const { context = [] } = await $.tool.call({ tool: 'Write', file_path: '/w/a.ts', content: 'let a // plain' })
    expect(context.length).toBe(2)
    expect(context[0]!.startsWith(HEAD)).toBe(true)
    expect(context[1]).toBe(NOTE)
  })

  test('reports an edited file once per model response', async ($, on) => {
    const world = project(on, { '/w/a.ts': '' })
    await world.settings($, { disabled_components: ['loop-guard'] })
    const response = (...ids: string[]): ApiMessage => ({
      role: 'assistant',
      content: ids.map((id) => ({ type: 'tool_use', id, name: 'Edit', input: {} })),
    })
    const edit = async (tool_use_id: string) => {
      const [old_string, new_string] = ['let a', 'let a // plain']
      const call = {
        tool: 'Edit',
        tool_use_id,
        file_path: '/w/a.ts',
        old_string,
        new_string,
        replace_all: false,
      } as const
      return (await $.tool.call(call)).context?.length
    }
    world.messages = [response('one', 'two')]
    expect(await edit('one')).toBe(1)
    expect(await edit('two')).toBe(undefined)
    world.messages = [response('one', 'two'), response('three')]
    expect(await edit('three')).toBe(1)
  })

  test('stays quiet for a file or a setting that opts out', async ($, on) => {
    const world = project(on)
    const write = async (content: string) =>
      (await $.tool.call({ tool: 'Write', file_path: '/w/a.ts', content })).context
    expect(await write('// comment-checker-disable-file\nlet a // plain')).toBe(undefined)
    await world.settings($, { disabled_components: ['comment-checker'] })
    expect(await write('let a // plain')).toBe(undefined)
  })
})
