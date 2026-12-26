// Every name, path and tool that a shipped text mentions must exist in this plugin or in Claude Code.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const plugin = process.env.PLUGIN_DIR ?? fileURLToPath(new URL('../plugins/oh-my-claude', import.meta.url))

const texts = ['skills', 'agents', 'output-styles', 'workflows']
  .filter((folder) => existsSync(join(plugin, folder)))
  .flatMap((folder) => readdirSync(join(plugin, folder), { recursive: true }).map((file) => join(folder, file)))
  .filter((file) => /\.(md|js)$/.test(file) && !file.includes('/vendor/') && !file.includes('/runtime/'))
  .map((file) => ({ file, text: readFileSync(join(plugin, file), 'utf8') }))

function problems(pattern, wrong, files = texts) {
  const found = []
  for (const { file, text } of files)
    for (const match of text.matchAll(pattern)) {
      const reason = wrong(match, file)
      if (reason) found.push(`${file}:${text.slice(0, match.index).split('\n').length} ${reason}`)
    }
  return found
}

const none = (found) => assert.equal(found.length, 0, `${found.length} problems\n${found.join('\n')}`)

// Texts that name another product's files or fields as their subject.
const EXPECTED = [
  [/^skills\/coding-agent-sessions\//, /./],
  [/\/ATTRIBUTION\.md$/, /./],
  // The graph format is upstream's, so saved graphs keep working.
  [/^skills\/mass-ulw\/|^workflows\/run-dag\.js$/, /^(load_skills|task_summary)$/],
]

test('no text needs a tool, variable or folder of omo itself', () => {
  const omoOnly =
    /\b(?:senpi|OmO|agentToolkit|omo-agent-toolkit|load_skills|team_(?:create|delete|send_message|task_\w+|shutdown_request)|request_user_input|waitForAnswer|task_(?:output|send|cancel|summary)|background_output|bash_output|kill_bash|look_at|show_html_page|desktop_html_preview|x_search|lsp_(?:diagnostics|goto_definition|find_references|symbols|prepare_rename|rename)|ast_grep_(?:search|replace)|js[ -]eval|eval[ -]cell|OMO_(?!ULW_LOOP_STEER)[A-Z_]+|PI_[A-Z_]+)\b|\btask\((?=category|subagent_type|\{|tasks)|\btool\.(?:read|bash|monitor|workflow|look_at|request_user_input)\b|~?\/?\.omo\b|\$omo:|\/skill:/g
  none(
    problems(omoOnly, ([word], file) =>
      EXPECTED.some(([path, words]) => path.test(file) && words.test(word)) ? undefined : word,
    ),
  )
})

test('no script asks for bun', () => {
  const scripts = readdirSync(plugin, { recursive: true }).filter((file) => /\.m?[jt]s$/.test(file))
  assert.ok(scripts.length > 100)
  assert.deepEqual(scripts.filter((file) => /^#!.*\bbun\b/.test(readFileSync(join(plugin, file), 'utf8').slice(0, 99))), [])
})

test('every agent, skill and workflow that a text names is bundled', () => {
  const names = new Set([
    ...readdirSync(join(plugin, 'skills')),
    ...texts.filter(({ file }) => file.startsWith('agents/')).map(({ file }) => basename(file, '.md')),
    ...texts.filter(({ file }) => file.startsWith('workflows/')).map(({ text }) => /\bname: '([^']+)'/.exec(text)?.[1]),
  ])
  none(problems(/\boh-my-claude:([a-z][a-z-]*[a-z])/g, ([whole, name]) => (names.has(name) ? undefined : whole)))
})

test('every MCP tool that a text names is served', () => {
  const served = new Set([
    ...['todo', 'create_goal', 'update_goal', 'get_goal'].map((tool) => `mcp__oh-my-claude__${tool}`),
    ...['search', 'rewrite', 'scan'].map((tool) => `mcp__plugin_oh-my-claude_ast_grep__${tool}`),
    ...['diagnostics', 'prepare_rename', 'rename', 'status'].map((tool) => `mcp__plugin_oh-my-claude_lsp__${tool}`),
    ...['resolve-library-id', 'query-docs'].map((tool) => `mcp__plugin_oh-my-claude_context7__${tool}`),
    'mcp__plugin_oh-my-claude_grep_app__searchGitHub',
  ])
  // `server__{a,b}` names two tools.
  const named = ([, server, list, one]) => (list?.split(/,\s*/) ?? [one]).map((tool) => `${server}${tool}`)
  none(
    problems(/\b(mcp__(?:plugin_)?oh-my-claude(?:_\w+?)?__)(?:\{([^}]*)\}|(\w+(?:-\w+)*))/g, (match) =>
      named(match).find((name) => !served.has(name)),
    ),
  )
})

test('plugin variables are used only where Claude Code fills them in', () => {
  none(
    problems(/\$\{CLAUDE_(?:SKILL_DIR|PLUGIN_ROOT|PLUGIN_DATA|SESSION_ID)\}/g, ([name], file) =>
      /^skills\/[^/]+\/SKILL\.md$|^agents\//.test(file) ? undefined : `${name} is not filled in here`,
    ),
  )
})

test('every bundled file that a text points at exists', () => {
  const skills = readdirSync(join(plugin, 'skills'))
  const skillOf = (file) => file.split('/').slice(0, 2).join('/')
  // These are other people's documents, kept whole. They describe their own folders.
  const own = texts.filter(({ file }) => !file.startsWith('skills/frontend/references/design/'))
  none([
    ...problems(
      /\$\{?(CLAUDE_SKILL_DIR|CLAUDE_PLUGIN_ROOT|SKILL_DIR)\}?\/([\w./-]*[\w-])/g,
      ([whole, base, path], file) =>
        existsSync(join(plugin, base === 'CLAUDE_PLUGIN_ROOT' ? '' : skillOf(file), path)) ? undefined : whole,
      own,
    ),
    // A quoted path counts from the file itself, from its skill, or from a skill named beside it.
    ...problems(
      /(?:\]\(|`)((?:\.\.?\/|references\/|scripts\/)[\w./-]+\.\w+)(?:#[\w-]*)?(?:\)|`)/g,
      (match, file) => {
        const lines = match.input.split('\n')
        const at = match.input.slice(0, match.index).split('\n').length - 1
        const beside = lines.slice(Math.max(0, at - 1), at + 1).join('\n')
        const named = skills.filter((skill) => beside.includes(skill)).map((skill) => `skills/${skill}`)
        return [dirname(file), skillOf(file), ...named].some((from) => existsSync(join(plugin, from, match[1])))
          ? undefined
          : match[1]
      },
      own,
    ),
  ])
})

test('every skill and agent declares a name that matches its place, and a description', () => {
  const declared = texts.filter(({ file }) => /^skills\/[^/]+\/SKILL\.md$|^agents\/[^/]+\.md$/.test(file))
  assert.ok(declared.length > 0)
  none(
    declared.flatMap(({ file, text }) => {
      const head = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? ''
      const place = file.startsWith('skills/') ? basename(dirname(file)) : basename(file, '.md')
      const name = /^name: *"?([\w-]+)"?$/m.exec(head)?.[1]
      return [
        ...(name === place ? [] : [`${relative('.', file)} name is ${name}`]),
        ...(/^description:/m.test(head) ? [] : [`${file} has no description`]),
        // registerAgent() in delegation.ts reads it as JSON.
        ...(file.startsWith('agents/') && !/^description: "(?:[^"\\]|\\.)+"$/m.test(head) ? [`${file} needs its description in quotes`] : []),
      ]
    }),
  )
})

test('the README names every part that can be switched off', () => {
  const [, parts] = /export const PARTS = \[([^\]]*)\]/.exec(readFileSync(join(plugin, 'hooks/config.ts'), 'utf8'))
  const [, named] = /The parts you can switch off are ([^.]*)\./.exec(readFileSync(join(plugin, '../../README.md'), 'utf8'))
  assert.deepEqual(named.match(/[\w-]+(?=`)/g), parts.match(/[\w-]+(?=')/g))
})
