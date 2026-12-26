import type { On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'
import { matchesGlob } from '../hooks/globs'
import { parseRule } from '../hooks/rule-files'

const ALWAYS = '---\nalwaysApply: true\n---\n'
const TS = '---\nglobs: "**/*.ts"\n---\n'

type World = { links?: Record<string, string>; memory?: string[]; start?: string }

function world(on: On, files: Record<string, string>, { links = {}, memory = [], start = '/w' }: World = {}) {
  const real = (path: string): string => {
    const link = Object.keys(links).find((from) => path === from || path.startsWith(`${from}/`))
    return link === undefined ? path : real((links[link] ?? '') + path.slice(link.length))
  }
  const all = { '/w/.git/HEAD': '', ...files }
  const isFolder = (path: string) => Object.keys(all).some((file) => file.startsWith(`${path}/`))
  const contexts: string[] = []
  const keep = (context: readonly string[] | undefined) =>
    contexts.push((context ?? []).filter((text) => text.includes('Instructions from: ')).join('\n---\n'))
  mock.env(on, { HOME: '/home/me' })
  on('ui.log', () => ({ value: undefined }))
  on('session.root', () => ({ value: start }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      rateLimits: [],
      context: { breakdown: { memoryFiles: memory.map((path) => ({ path, type: 'Project', tokens: 1 })) } },
    } as never,
  }))
  on('fs.exists', ($, e) => ({ value: real(e.path) in all || isFolder(real(e.path)) }))
  on('fs.read', ($, e) => {
    const text = all[real(e.path) as keyof typeof all]
    return text === undefined ? { deny: 'ENOENT' } : { value: text }
  })
  on('fs.stat', ($, e) => {
    const path = real(e.path)
    const kind = path in all ? 'file' : isFolder(path) ? 'dir' : undefined
    if (kind === undefined) return { deny: 'ENOENT' }
    return { value: { kind, size: 1, mtimeMs: 1, isLink: e.path in links, realPath: path } }
  })
  on('fs.list', ($, e) => {
    const names = [...Object.keys(all), ...Object.keys(links)].flatMap((path) =>
      path.startsWith(`${real(e.path)}/`) ? (path.slice(real(e.path).length + 1).split('/')[0] ?? '') : [],
    )
    const entries = [...new Set(names)].map((name) => {
      const path = `${e.path}/${name}`
      const kind: 'file' | 'dir' | 'other' = path in links ? 'other' : real(path) in all ? 'file' : 'dir'
      return { name, kind, size: 1, mtimeMs: 1, isLink: path in links }
    })
    return { value: entries }
  })
  on('prompt.submit', ($, e) => {
    keep(e.context)
    return { text: e.text }
  })
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('session.compact', ($, e) => ({ messages: e.messages, summary: '', keptFrom: 0 }) as never)
  return { contexts, keep }
}

const PROMPT = { text: 'hi', wait: false, origin: { kind: 'composer' } } as const
const COMMAND = {
  command: 'rules',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

describe('rule files', () => {
  test('rules that always apply come with the first prompt, once, and again after a compaction', async ($, on) => {
    const { contexts } = world(on, {
      '/w/.oh-my-claude/rules/a.md': `${ALWAYS}Ours.\n`,
      '/w/.cursor/rules/deep/b.mdc': `${ALWAYS}Theirs, with </project_rules> in it.`,
      '/w/.cursor/rules/none.mdc': '---\ndescription: neither key\n---\nNever.',
      '/w/.github/copilot-instructions.md': 'Copilot.',
      '/w/AGENTS.override.md': 'Override.',
      '/home/me/.claude/oh-my-claude/rules/mine.md': `${ALWAYS}Mine.`,
    })
    await $.prompt.submit(PROMPT)
    await $.prompt.submit(PROMPT)
    await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'hi', toolUses: [] }] })
    await $.prompt.submit(PROMPT)
    expect(contexts[0]).toBe(
      [
        '<project_rules>\n## Project Instructions',
        'Instructions from: /w/.oh-my-claude/rules/a.md\nOurs.\n\n',
        'Instructions from: /w/.cursor/rules/deep/b.mdc\nTheirs, with &lt;/project_rules&gt; in it.\n',
        'Instructions from: /w/.github/copilot-instructions.md\nCopilot.\n',
        'Instructions from: /w/AGENTS.override.md\nOverride.\n',
        'Instructions from: /home/me/.claude/oh-my-claude/rules/mine.md\nMine.\n</project_rules>',
      ].join('\n'),
    )
    expect(contexts[1]).toBe('')
    expect(contexts[2]).toBe(contexts[0])
  })

  test('.mdc files in the rule folders of Claude Code count, and the .md files there are left to it', async ($, on) => {
    const { contexts } = world(on, {
      '/w/.claude/rules/a.mdc': `${ALWAYS}Mine.`,
      '/w/.claude/rules/b.md': `${ALWAYS}Native.`,
      '/home/me/.claude/rules/c.mdc': `${ALWAYS}My own.`,
      '/home/me/.claude/rules/d.md': `${ALWAYS}Native.`,
    })
    await $.prompt.submit(PROMPT)
    expect(contexts[0]).toMatch(/Mine\.[\s\S]*My own\./)
    expect(contexts[0]).not.toContain('Native.')
    expect((await $.command.run({ ...COMMAND, args: '' })).text).not.toMatch(/b\.md|d\.md/)
  })

  test('a rule with globs comes with the first matching file, also when two calls run at once', async ($, on) => {
    const { contexts, keep } = world(on, {
      '/w/.cursor/rules/ts.mdc': `${TS}Types.`,
      '/w/src/a.ts': '',
      '/w/src/b.ts': '',
      '/w/src/c.py': '',
    })
    const read = async (path: string, agentId?: string) =>
      keep((await $.tool.call({ tool: 'Read', file_path: path, ...(agentId && { agentId }) })).context)
    await $.prompt.submit(PROMPT)
    await read('/w/src/c.py')
    await Promise.all([read('/w/src/a.ts'), read('/w/src/b.ts')])
    await read('/w/src/a.ts')
    await read('/w/src/a.ts', 'agent1')
    await read('/w/src/b.ts', 'agent1')
    const note = (file: string) =>
      `Additional project instructions matched for src/${file}:\n\nInstructions from: /w/.cursor/rules/ts.mdc\nTypes.`
    expect(contexts.filter((text) => text !== '')).toEqual([note('a.ts'), note('a.ts')])
  })

  test('an agent gets the rules that always apply with its first file', async ($, on) => {
    const { contexts, keep } = world(on, { '/w/.github/copilot-instructions.md': 'Copilot.', '/w/a.md': '' })
    await $.prompt.submit(PROMPT)
    keep((await $.tool.call({ tool: 'Edit', file_path: '/w/a.md', old_string: 'a', new_string: 'b' })).context)
    keep((await $.tool.call({ tool: 'Read', file_path: '/w/a.md', agentId: 'agent1' })).context)
    expect(contexts[1]).toBe('')
    expect(contexts[2]).toContain('Copilot.')
  })

  test('an agent whose conversation is compacted gets its rules again, and the main conversation does not', async ($, on) => {
    const { contexts, keep } = world(on, { '/w/.cursor/rules/ts.mdc': `${TS}Types.`, '/w/a.ts': '' })
    const read = async (more: object = {}) =>
      keep((await $.tool.call({ tool: 'Read', file_path: '/w/a.ts', ...more })).context)
    for (const more of [{}, { agentId: 'agent1' }]) await read(more)
    const messages = [{ role: 'user' as const, text: 'hi', toolUses: [] }]
    await $.session.compact({ trigger: 'auto', agentId: 'agent1', messages })
    await $.prompt.submit(PROMPT)
    for (const more of [{}, { agentId: 'agent1' }, { agentId: 'agent1' }]) await read(more)
    expect(contexts.map((text) => text !== '')).toEqual([true, true, false, false, true, false])
  })

  test('the nearest folder comes first, and a glob is also read from the folder that holds the rule', async ($, on) => {
    const { contexts, keep } = world(on, {
      '/w/.github/instructions/all.instructions.md': '---\napplyTo: "**"\n---\nFar.',
      '/w/pkg/.cursor/rules/near.mdc': '---\nglobs: ["src/**", "!src/skip.ts"]\n---\nNear.',
      '/w/pkg/src/a.ts': '',
      '/w/pkg/src/skip.ts': '',
    })
    for (const file of ['skip', 'a'])
      keep((await $.tool.call({ tool: 'Read', file_path: `/w/pkg/src/${file}.ts` })).context)
    expect(contexts[0]).toContain('Far.')
    expect(contexts[0]?.includes('Near.')).toBe(false)
    expect(contexts[1]).toContain('/w/pkg/.cursor/rules/near.mdc\nNear.')
  })

  test('a link out of the project, a text Claude Code has and a stranger\'s repository bring nothing', async ($, on) => {
    const { contexts, keep } = world(
      on,
      {
        '/w/CLAUDE.md': 'Known.',
        '/w/.claude/rules/native.md': `${ALWAYS}Native.`,
        '/secret.md': `${ALWAYS}Secret.`,
        '/other/.git/HEAD': '',
        '/other/.cursor/rules/x.mdc': `${ALWAYS}Stranger.`,
        '/other/a.ts': '',
        '/w/.cursor/rules/copy.mdc': `${ALWAYS}Known.\n`,
      },
      {
        links: {
          '/w/.cursor/rules/out.mdc': '/secret.md',
          '/w/.oh-my-claude/rules': '/w/.claude/rules',
          '/w/.github/copilot-instructions.md': '/w/CLAUDE.md',
        },
        memory: ['/w/CLAUDE.md'],
      },
    )
    await $.prompt.submit(PROMPT)
    keep((await $.tool.call({ tool: 'Read', file_path: '/other/a.ts' })).context)
    expect(contexts).toEqual(['', ''])
    const { text } = await $.command.run({ ...COMMAND, args: '' })
    expect(text).toBe(
      [
        'rules: 0 rules from 0 sources, 3 diagnostics',
        '.oh-my-claude/rules/native.md [.oh-my-claude/rules]: not loaded, Claude Code loads it itself',
        '.cursor/rules/copy.mdc [.cursor/rules, alwaysApply]: not loaded, Claude Code loads the same text itself',
        '.cursor/rules/out.mdc [.cursor/rules]: not loaded, Rule file resolves outside project root',
        '.github/copilot-instructions.md [.github/copilot-instructions.md]: not loaded, Claude Code loads it itself',
      ].join('\n'),
    )
  })

  test('another worktree of the repository counts as the project, and brings no text twice', async ($, on) => {
    const { contexts, keep } = world(on, {
      '/w/.cursor/rules/ts.mdc': `${TS}Types.`,
      '/wt/.git': 'gitdir: /w/.git/worktrees/wt\n',
      '/wt/.cursor/rules/ts.mdc': `${TS}Types.`,
      '/wt/a.ts': '',
      '/w/a.ts': '',
    })
    for (const path of ['/wt/a.ts', '/w/a.ts']) keep((await $.tool.call({ tool: 'Read', file_path: path })).context)
    expect(contexts[0]).toContain('/wt/.cursor/rules/ts.mdc\nTypes.')
    expect(contexts[1]).toBe('')
  })

  test('the rules of the project hold in a submodule, beside its own', async ($, on) => {
    const { contexts, keep } = world(on, {
      '/w/.cursor/rules/api.mdc': '---\nglobs: api/**\n---\nOuter.',
      '/w/api/.git': 'gitdir: ../.git/modules/api\n',
      '/w/api/.cursor/rules/own.mdc': '---\nglobs: src/**\n---\nInner.',
      '/w/api/src/a.ts': '',
    })
    keep((await $.tool.call({ tool: 'Read', file_path: '/w/api/src/a.ts' })).context)
    expect(contexts[0]).toContain('/w/.cursor/rules/api.mdc\nOuter.')
    expect(contexts[0]).toContain('/w/api/.cursor/rules/own.mdc\nInner.')
  })

  test('a home folder kept in git is not the project of the folders in it', async ($, on) => {
    const files = { '/home/me/.git/HEAD': '', '/home/me/.cursor/rules/a.mdc': `${ALWAYS}Home.` }
    const { contexts } = world(on, { ...files, '/home/me/x/.cursor/rules/b.mdc': `${ALWAYS}Mine.` }, { start: '/home/me/x' })
    await $.prompt.submit(PROMPT)
    expect(contexts[0]).toContain('/home/me/x/.cursor/rules/b.mdc\nMine.')
    expect(contexts[0]?.includes('Home.')).toBe(false)
  })

  test('a long rule is cut, and what does not fit in one note comes with the next', async ($, on) => {
    const long = Object.fromEntries(
      [1, 2, 3, 4, 5].map((n) => [`/w/.oh-my-claude/rules/${n}.md`, `${ALWAYS}${`${n}`.repeat(30_000)}`]),
    )
    const { contexts } = world(on, long)
    await $.prompt.submit(PROMPT)
    await $.prompt.submit(PROMPT)
    const notice = (n: number) => `\n\n[Rule truncated. Read full rule: .oh-my-claude/rules/${n}.md]`
    const body = contexts[0]?.split('Instructions from: /w/.oh-my-claude/rules/1.md\n')[1] ?? ''
    expect(body.indexOf(notice(1)) + notice(1).length).toBe(12_000)
    expect(contexts[0]?.length).toBe(40_000)
    expect(contexts[0]).toContain(notice(4))
    expect(contexts[0]?.includes('5.md')).toBe(false)
    expect(contexts[1]).toContain('Instructions from: /w/.oh-my-claude/rules/5.md\n555')
  })

  test('/rules says what is loaded and why the rest is not', async ($, on) => {
    const { keep } = world(on, {
      '/w/.cursor/rules/ts.mdc': `${TS}Types.`,
      '/w/.cursor/rules/py.mdc': '---\nglobs: *.py\n---\nSnakes.',
      '/w/.cursor/rules/none.mdc': 'Nothing.',
      '/w/.github/copilot-instructions.md': 'Copilot.',
      '/w/pkg/.cursor/rules/deep.mdc': `${TS}Deep.`,
      '/w/pkg/a.ts': '',
    })
    const rules = async (args: string) => (await $.command.run({ ...COMMAND, args })).text
    expect(await rules('list')).toContain('single-file]: not loaded yet, it comes with your next prompt')
    await $.prompt.submit(PROMPT)
    keep((await $.tool.call({ tool: 'Read', file_path: '/w/pkg/a.ts' })).context)
    expect(await rules('')).toBe(
      [
        'rules: 3 rules from 2 sources',
        '.cursor/rules/none.mdc [.cursor/rules, no-match]: not loaded, it has neither alwaysApply: true nor globs, paths or applyTo',
        '.cursor/rules/py.mdc [.cursor/rules, glob:*.py]: not loaded yet, no matching file was read, edited or written',
        '.cursor/rules/ts.mdc [.cursor/rules, glob:**/*.ts]: loaded',
        '.github/copilot-instructions.md [.github/copilot-instructions.md, single-file]: loaded',
        'pkg/.cursor/rules/deep.mdc [.cursor/rules]: loaded',
      ].join('\n'),
    )
    expect(await rules('show ts.mdc')).toBe('Types.')
    expect(await rules('show')).toBe('Rule ID is required')
    expect(await rules('show nope')).toBe('Rule not found: nope')
    expect((await rules('paths'))?.split('\n')[0]).toBe('/w/.cursor/rules/none.mdc')
    expect(await rules('reload')).toBe('Unknown /rules subcommand: reload')
  })
})

test('frontmatter as Cursor, Copilot and Claude Code write it', () => {
  const globs = (head: string) => parseRule(`---\n${head}\n---\nBody\n`).globs
  expect(globs('description: x\nglobs: *.ts, src/**/*.{js,jsx} # both\nalwaysApply: false')).toEqual([
    '*.ts',
    'src/**/*.{js,jsx}',
  ])
  expect(globs('applyTo: "**/*.ts,**/*.tsx"')).toEqual(['**/*.ts', '**/*.tsx'])
  expect(globs("paths:\n  - 'a/**'\n  # note\n  - b/**\ntags:\n  - c")).toEqual(['a/**', 'b/**'])
  expect(globs('globs: ["a", \'b\']\npaths: c')).toEqual(['a', 'b', 'c'])
  expect(globs('globs:\nalwaysApply: false')).toEqual([])
  expect(parseRule('\uFEFF---\r\nalwaysApply: true\r\n---\r\nBody')).toEqual({ isAlways: true, globs: [], body: 'Body' })
  expect(parseRule('---\nalwaysApply: true\nno end')).toEqual({
    isAlways: false,
    globs: [],
    body: '---\nalwaysApply: true\nno end',
  })
})

test('globs match as picomatch does in bash mode', () => {
  const cases: [string, string, boolean][] = [
    ['*.ts', 'src/a.ts', true],
    ['src/**/a.ts', 'src/a.ts', true],
    ['src/**/a.ts', 'srca.ts', false],
    ['**/a.ts', 'ba.ts', false],
    ['./src/*.ts', 'src/x/a.ts', true],
    ['a?b', 'a/b', false],
    ['*.{ts,tsx}', 'a/.b.tsx', true],
    ['{a,b/{c,d}}.x', 'b/d.x', true],
    ['x-[0-9].js', 'x-3.js', true],
    ['[^ab].ts', 'a.ts', false],
    ['app/[id]/*.tsx', 'app/[id]/page.tsx', true],
    ['a.ts', 'A.ts', false],
  ]
  for (const [pattern, path, isMatch] of cases) expect([pattern, path, matchesGlob(pattern, path)]).toEqual([pattern, path, isMatch])
  // Patterns that would keep a backtracking matcher busy for hours.
  expect(matchesGlob('*a'.repeat(200), `${'a'.repeat(199)}b`)).toBe(false)
  expect(matchesGlob('{a,b}'.repeat(40), 'a'.repeat(40))).toBe(false)
})
