import type { ModelCompleteInput, On } from 'claude-code'
import { describe, type Engine, expect, test } from 'claude-code/testing'
import type { MemoryActivity } from '../types'
import { AWS_KEY, endTurn, HISTORY, MEMORY, memoryWorld, ROOT, runFolder, RUNS, say, typed } from './memory-world'

const VPN = '---\nname: vpn\ndescription: deploy script needs VPN; without it the run hangs\n---\n\nThe host is inside the VPN.\n'
const line = (type: string, content: string) =>
  JSON.stringify({ type, uuid: 'u', sessionId: 's1', timestamp: '2026-12-24T10:00:00Z', message: { content } })
const ROW = line('user', 'use tabs')
const nudge = { type: 'tool_use', id: 'n1', name: 'nudge', input: { path: 'vpn.md', hint: 'The vpn note records that the deploy run hangs without the VPN.' } }

/** What the side panel is told about the looks. */
function activity(on: On) {
  const states: MemoryActivity[] = []
  on('state.set', { key: 'memory_activity' }, (_$, e, next) => {
    states.push(e.value as MemoryActivity)
    return next(e)
  })
  return states
}

describe('recall', () => {
  test('a note that fits reaches the model once, with the next tool result', async ($, on) => {
    const world = memoryWorld(on, { 'vpn.md': VPN })
    world.answers = [[nudge]]
    expect(await say($, world, 'run the deploy script')).toBe('')
    const asked = world.requests.length
    expect(asked > 0).toBe(true)
    const first = await $.tool.call({ tool: 'Bash', command: 'ls' })
    await world.clock.settle()
    const second = await $.tool.call({ tool: 'Bash', command: 'cat deploy.sh' })
    const told = [first, second].flatMap(({ context }) => context ?? []).filter((text) => text.startsWith('<recalled-memory'))
    expect(told.length).toBe(1)
    expect(told[0]).toContain('source="[[vpn.md]]"')
    expect(world.logs).toEqual([
      '✦ Kibitzer ! · recalled memory: The vpn note records that the deploy run hangs without the VPN. · vpn.md',
    ])
    await say($, world, 'deploy with the script again')
    expect(world.requests.length).toBe(asked)
  })

  test('a hint that waits when the session is closed is looked for again', async ($, on) => {
    const states = activity(on)
    const world = memoryWorld(on, { 'vpn.md': VPN })
    world.answers = [[nudge], [], [nudge]]
    await say($, world, 'run the deploy script')
    expect(states.at(-1)).toMatchObject({ waiting: 1, surfaced: 0 })
    world.id = 's2'
    await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
    expect(states.at(-1)).toMatchObject({ waiting: 0 })
    await say($, world, 'run the deploy script')
    const { context = [] } = await $.tool.call({ tool: 'Bash', command: 'ls' })
    expect(context.filter((text) => text.includes('source="[[vpn.md]]"'))).toHaveLength(1)
    expect(states.at(-1)).toMatchObject({ waiting: 0, surfaced: 1 })
    const asked = world.requests.length
    world.id = 's3'
    await say($, world, 'run the deploy script')
    expect(world.requests.length).toBe(asked)
  })

  test('a hint that still waits for a tool to end is not taken twice', async ($, on) => {
    let end = () => {}
    on('tool.call', { tool: 'Bash' }, async (_$, e, next) => {
      await new Promise<void>((resolve) => (end = resolve))
      return next(e)
    })
    const world = memoryWorld(on, { 'vpn.md': VPN, 'db.md': '---\ndescription: The database moves weekly\n---\nAsk where it is.\n' })
    world.answers = [[nudge], [], [nudge]]
    await say($, world, 'run the deploy script')
    const answer = $.tool.call({ tool: 'Bash', command: 'cat config/database.yml' })
    await world.clock.settle()
    end()
    const { context = [] } = await answer
    expect(world.requests).toHaveLength(4)
    expect(context.filter((text) => text.includes('source="[[vpn.md]]"'))).toHaveLength(1)
  })

  test('no model is asked when nothing fits, or when the model has read the notes itself', async ($, on) => {
    const world = memoryWorld(on, { 'vpn.md': VPN, 'keys.md': VPN, 'staging.md': VPN })
    await say($, world, 'paint the fence green')
    expect(world.requests.length).toBe(0)
    const read = (name: string) => $.tool.call({ tool: 'Read', file_path: `${MEMORY}/${name}.md` })
    await Promise.all(['vpn', 'keys', 'staging'].map(read))
    await say($, world, 'run the deploy script')
    expect(world.requests.length).toBe(0)
  })

  test('a subagent neither wakes the advisor nor takes a hint', async ($, on) => {
    const world = memoryWorld(on, { 'vpn.md': VPN })
    await $.tool.call({ tool: 'Bash', command: './deploy.sh', agentId: 'a' })
    await world.clock.settle()
    expect(world.requests.length).toBe(0)
  })
})

describe('the cost and the limits of recall', () => {
  const useTool = (name: string, input: object, id: string) => ({ type: 'tool_use', id, name, input })
  const marks = ({ promptMessages = [] }: ModelCompleteInput) =>
    promptMessages.flatMap(({ content }) => content.map((block) => block.cache_control !== undefined))

  test('each call marks the end of the conversation for the cache, and a cold cache starts a new one', async ($, on) => {
    const world = memoryWorld(on, { 'vpn.md': VPN, 'db.md': VPN.replaceAll('deploy', 'database'), 'ci.md': VPN.replaceAll('deploy', 'pipeline') })
    world.answers = [[useTool('memory', { operation: 'read', path: 'vpn.md' }, 'a')]]
    await say($, world, 'deploy it now')
    await say($, world, 'migrate the database')
    expect(world.requests.length).toBe(3)
    for (const request of world.requests) {
      expect(marks(request).at(-1)).toBe(true)
      expect(marks(request).filter((isMarked) => isMarked).length).toBe(1)
    }
    const sizes = () => world.requests.map(({ promptMessages }) => promptMessages?.length)
    expect(sizes()).toEqual([1, 3, 5])
    await world.clock.advance(5 * 60_000 + 1)
    await say($, world, 'fix the pipeline')
    expect(sizes()).toEqual([1, 3, 5, 1])
    expect(world.requests.at(-1)?.prompt).toContain('<kibitzer-reseed')
    expect(world.requests.at(-1)?.prompt).toContain('<path>vpn.md</path>')
  })

  test('a look that failed counts as failed until one works, also when the session was closed between them', async ($, on) => {
    const states = activity(on)
    const world = memoryWorld(on, { 'vpn.md': VPN, 'db.md': VPN.replaceAll('deploy', 'database') })
    world.isDown = true
    await say($, world, 'deploy it now')
    expect(states).toEqual([
      { wakes: 1, waiting: 0, surfaced: 0, lastWakeAt: world.clock.now(), hasFailed: true },
    ])
    world.id = 's2'
    world.isDown = false
    await world.clock.advance(60_000)
    await say($, world, 'migrate the database')
    expect(states.at(-1)).toMatchObject({ wakes: 2, lastWakeAt: world.clock.now(), hasFailed: false })
  })

  test('a look during /clear leaves nothing in the new conversation, which looks for itself', async ($, on) => {
    const states = activity(on)
    on('model.complete', { model: 'haiku' }, (_$, e, next) => {
      world.id = 's2'
      return next(e)
    })
    const world = memoryWorld(on, { 'vpn.md': VPN })
    world.answers = [[nudge], [], [nudge]]
    await say($, world, 'run the deploy script')
    expect(states).toEqual([])
    await say($, world, 'run the deploy script')
    expect(states.at(-1)).toMatchObject({ wakes: 1, waiting: 1 })
  })

  test('a file that the person keeps from Claude is kept from the advisor', async ($, on) => {
    const world = memoryWorld(on, { 'vpn.md': VPN, '/w/.env': 'HOST=hr', '/w/a.ts': 'HOST' })
    world.denied = ['/w/.env']
    world.matches = '/w/.env\x002:HOST=hr\n/w/a.ts\x001:HOST\n'
    world.answers = [[useTool('read', { path: '.env' }, 'a'), useTool('grep', { pattern: 'HOST' }, 'b'), useTool('read', { path: 'a.ts' }, 'c')]]
    await say($, world, 'run the deploy script')
    const results = world.requests.at(-1)?.promptMessages?.at(-1)?.content.map(({ content }) => content)
    expect(results).toEqual(['".env" may not be read here.', 'a.ts:1:HOST', 'HOST'])
  })

  test('with inherit the advisor and /people ask the model of the conversation', async ($, on) => {
    const settings = { '/w/.oh-my-claude/settings.jsonc': '{"categories":{"quick":{"model":"inherit"}}}' }
    const ana = '---\ndescription: Person - Ana\n---\nIDENTITY: engineer\n'
    const world = memoryWorld(on, { ...settings, 'vpn.md': VPN, 'person-ana.md': ana })
    await say($, world, 'run the deploy script')
    await typed($, 'people', 'ana --ask "what is the job"')
    expect(world.requests.map(({ model }) => model)).toEqual(['claude-opus-5-6', 'claude-opus-5-6'])
    expect(world.logs).toEqual([])
  })

  test('an excluded model is not asked, and no run starts on one', async ($, on) => {
    const settings = { '/w/.oh-my-claude/settings.jsonc': '{"exclude_models":["*haiku*","claude-sonnet-5-6"]}' }
    const world = memoryWorld(on, { ...settings, 'vpn.md': VPN, 'person-ana.md': VPN, '/home/me/.claude/projects/-w/s1.jsonl': 'x' })
    world.transcript = `${ROW}\n`
    await say($, world, 'run the deploy script')
    expect(await typed($, 'people', 'ana --ask "who is it"')).toBe('your settings leave no model that could answer')
    expect(world.requests.length).toBe(0)
    expect(await typed($, 'dream')).toBe('dream run dream-run-1 reserved')
    expect(world.agents.map(({ model }) => model)).toEqual(['claude-sonnet-5'])
    world.disk.set('/w/.oh-my-claude/settings.jsonc', '{"exclude_models":["*haiku*","*sonnet*"]}')
    await say($, world, 'go on')
    expect(await typed($, 'dream')).toBe('dream request was not started: your settings leave no model for it')
  })
})

describe('a nested project with its own memory', () => {
  test('its notes come with the first file of it that is read, and not again', async ($, on) => {
    const world = memoryWorld(on, { '/home/me/.claude/projects/-w-app/memory/api.md': VPN, '/w/app/src/x.ts': 'x' })
    const read = async (file_path: string) => (await $.tool.call({ tool: 'Read', file_path })).context ?? []
    expect(await read('/w/x.ts')).toEqual([])
    const [told = '', ...more] = await read('/w/app/src/x.ts')
    expect(told).toContain('[Project memory: /w/app]')
    expect(told).toContain('- api.md: deploy script needs VPN; without it the run hangs')
    expect([more, await read('/w/app/y.ts')]).toEqual([[], []])
    await world.clock.settle()
  })
})

describe('auto memory is off', () => {
  test('nothing is said, asked or saved', async ($, on) => {
    const world = memoryWorld(on, { 'vpn.md': VPN }, { autoMemoryEnabled: false })
    for (let i = 0; i < 12; i += 1) expect(await say($, world, 'run the deploy script')).toBe('')
    await endTurn($, world)
    expect([world.requests.length, world.commits.length]).toEqual([0, 0])
    expect(await typed($, 'agreements')).toContain('memory is off')
  })
})

describe('where the memory is', () => {
  const DEFAULT = '/home/me/.claude/projects/-w/memory'
  const place = async ($: Engine) => /folder: (\S+)|memory is off/.exec(await typed($, 'memory-doctor'))?.slice(0, 2)

  test('the folder is the one that Claude Code uses for the same settings', async ($, on) => {
    const settings: Record<string, unknown> = {}
    const world = memoryWorld(on, {}, settings)
    const folder = async (setting: object, env: Record<string, string> = {}) => {
      for (const key of Object.keys(settings)) delete settings[key]
      Object.assign(settings, setting)
      world.env = { HOME: '/home/me', PATH: '/bin', ...env }
      const [all, path] = (await place($)) ?? []
      return path ?? all
    }
    for (const autoMemoryDirectory of ['docs', '~', '~/', '~/..', '~/../x', '/', ' /m'])
      expect(await folder({ autoMemoryDirectory }), autoMemoryDirectory).toBe(DEFAULT)
    expect(await folder({ autoMemoryDirectory: '~/notes/' })).toBe('/home/me/notes')
    expect(await folder({ autoMemoryDirectory: '/m/a/../b' })).toBe('/m/b')
    const cowork = { CLAUDE_COWORK_MEMORY_PATH_OVERRIDE: '/cow/' }
    expect(await folder({ autoMemoryDirectory: '/m/b' }, cowork)).toBe('/cow')
    expect(await folder({}, { CLAUDE_COWORK_MEMORY_PATH_OVERRIDE: 'cow' })).toBe(DEFAULT)
    const named = { CLAUDE_CONFIG_DIR: '/cfg', CLAUDE_CODE_PROJECT_DIR_NAME: 'work-1' }
    expect(await folder({}, named)).toBe('/cfg/projects/work-1/memory')
    expect(await folder({}, { ...named, CLAUDE_CODE_REMOTE_MEMORY_DIR: '/rem' })).toBe('/rem/projects/-w/memory')
    for (const name of ['../evil', 'my name', 'a.b', 'CON', 'a'.repeat(65)])
      expect(await folder({}, { ...named, CLAUDE_CODE_PROJECT_DIR_NAME: name }), name).toBe('/cfg/projects/-w/memory')
    const switched = (value: string, autoMemoryEnabled = true) =>
      folder({ autoMemoryEnabled }, { CLAUDE_CODE_DISABLE_AUTO_MEMORY: value })
    for (const value of ['1', 'TRUE', 'yes', 'On']) expect(await switched(value), value).toBe('memory is off')
    for (const value of ['0', 'false', 'No', 'off']) expect(await switched(value, false), value).toBe(DEFAULT)
    for (const value of ['', 'maybe']) expect(await switched(value, false), value).toBe('memory is off')
  })

  test('a note that is a link counts, and is read again each time', async ($, on) => {
    const world = memoryWorld(on, { 'MEMORY.md': '- [VPN](vpn.md) — deploy\n', 'vpn.md': VPN })
    world.links = [`${MEMORY}/vpn.md`]
    expect(await typed($, 'memory-doctor')).not.toContain('vpn.md')
    // The listing of a folder does not tell that the file behind a link changed.
    world.disk.set(`${MEMORY}/vpn.md`, 'The host is inside the VPN.\n')
    expect(await typed($, 'memory-doctor')).toContain('vpn.md (description is missing)')
  })

  // In the kit no command can start a turn, as in an app such as T3 Code.
  test('/remember asks Claude once the command is over, and names another way in claude -p', async ($, on) => {
    on('prompt.submit', { text: /the box is grey/ }, () => ({ drop: 'blocked by a hook' }))
    const world = memoryWorld(on, { 'MEMORY.md': '' })
    for (const box of ['blue', 'grey'])
      expect(await typed($, 'remember', `the box is ${box}`)).toBe(
        'memory request for -w goes out next, if the session stays open',
      )
    await world.clock.advance(300)
    expect(world.logs.at(-1)).toBe('memory request not sent: blocked by a hook')
    world.env.CLAUDE_CODE_ENTRYPOINT = 'sdk-cli'
    expect(await typed($, 'remember', 'the box is red')).toContain('in `claude -p` ask for it in words')
    await world.clock.advance(300)
    expect(world.prompts).toHaveLength(1)
    const [{ text = '' } = {}] = world.prompts
    expect(text).toStartWith('[MEMORY REQUEST]')
    expect(text).toContain('\n\nthe box is blue\n\nA note about a person goes into its own file')
  })

  test('the commands are gone when the component is switched off', async ($, on) => {
    const world = memoryWorld(on, { '/w/.oh-my-claude/settings.jsonc': '{"disabled_components":["memory"]}' })
    await $.session.start({ cwd: ROOT, source: 'startup' } as never)
    expect(world.commands.length > 0).toBe(true)
    expect(world.commands.filter((name) => ['dream', 'reflect', 'agreements', 'remember'].includes(name))).toEqual([])
    expect(await typed($, 'dream')).toContain('memory is off')
  })
})

describe('git', () => {
  test('every call names its folders, starts with an empty environment and reads no setting', async ($, on) => {
    const world = memoryWorld(on, { 'a.md': VPN, '/home/me/.claude/projects/-w/s1.jsonl': ROW })
    world.transcript = `${ROW}\n`
    await typed($, 'dream')
    world.disk.set(`${runFolder('dream-run-1')}/memory/new.md`, VPN)
    await endTurn($, world, { agentId: 'agent-1' })
    await typed($, 'agreements', 'add ask first')
    await typed($, 'memory-doctor')
    const places = new Set(
      world.git.map((argv) => {
        const at = argv.indexOf('git')
        expect(argv.slice(0, 2)).toEqual(['env', '-i'])
        const names = argv.slice(2, at).map((one) => one.split('=')[0])
        expect(names).toEqual([
          'PATH', 'GIT_CONFIG_NOSYSTEM', 'GIT_ATTR_NOSYSTEM', 'GIT_LITERAL_PATHSPECS', 'GIT_OPTIONAL_LOCKS',
          'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL',
        ])
        expect(argv).toContain('core.hooksPath=/dev/null')
        expect(argv).not.toContain('-C')
        return argv.filter((one) => /^--(?:git-dir|work-tree)=/.test(one)).join(' ')
      }),
    )
    expect([...places]).toEqual([
      `--git-dir=${HISTORY} --work-tree=${MEMORY}`,
      `--git-dir=${HISTORY}/worktrees/memory --work-tree=${runFolder('dream-run-1')}/memory`,
    ])
    const lines = world.git.map((argv) => argv.join(' '))
    expect(lines.filter((line) => / add --all /.test(line) && !line.includes(' --force'))).toEqual([])
    expect(lines.filter((line) => line.includes(' status ') && !line.includes(' --ignored'))).toEqual([])
  })
})

describe('saving', () => {
  test('the tenth prompt without a save, and each one after it, carries the reminder', async ($, on) => {
    const world = memoryWorld(on)
    for (let i = 1; i < 10; i += 1) expect(await say($, world, 'go on')).toBe('')
    const reminder = (turns: number) =>
      `<memory_notice>\n- ${turns} user turns since your last memory save. Save durable facts now, or decide nothing qualifies.\n</memory_notice>`
    expect(await say($, world, 'go on')).toBe(reminder(10))
    expect(await say($, world, '.')).not.toContain('memory_notice')
    expect(await say($, world, 'go on')).toBe(reminder(11))
    await $.tool.call({ tool: 'Write', file_path: `${MEMORY}/a.md`, content: VPN })
    expect(await say($, world, 'go on')).toBe('')
  })

  test('each write is one commit, and outside changes are kept apart', async ($, on) => {
    const world = memoryWorld(on, { 'old.md': VPN })
    await $.tool.call({ tool: 'Write', file_path: `${MEMORY}/new.md`, content: VPN })
    await $.tool.call({ tool: 'Write', file_path: `${MEMORY}/new.md`, content: `${VPN}more\n` })
    world.disk.set(`${MEMORY}/old.md`, `${VPN}by hand\n`)
    await endTurn($, world)
    await endTurn($, world)
    expect(world.commits).toEqual([
      { subject: 'chore: initialize local memory', paths: ['old.md'], author: 'oh-my-claude' },
      { subject: 'create new.md', paths: ['new.md'], author: 'oh-my-claude' },
      { subject: 'update new.md', paths: ['new.md'], author: 'oh-my-claude' },
      { subject: 'chore(memory): adopt external edit', paths: ['old.md'], author: 'oh-my-claude' },
    ])
    expect([...world.disk.keys()].filter((path) => path.startsWith(HISTORY))).toEqual([`${HISTORY}/HEAD`])
  })

  test('a credential is refused, in a write and in an edit', async ($, on) => {
    const world = memoryWorld(on, { 'aws.md': VPN })
    const refusal = 'memory: refused: aws.md contains secret-like content (aws_access_key); remove it and retry'
    const file_path = `${MEMORY}/aws.md`
    const write = await $.tool.call({ tool: 'Write', file_path, content: AWS_KEY })
    const edit = await $.tool.call({ tool: 'Edit', file_path, old_string: 'VPN', new_string: AWS_KEY })
    expect([write.deny, edit.deny]).toEqual([refusal, refusal])
    const elsewhere = await $.tool.call({ tool: 'Write', file_path: '/w/a.md', content: AWS_KEY })
    expect(elsewhere.deny).toBe(undefined)
    expect(world.commits).toEqual([])
  })
})

describe('agreements', () => {
  test('the person adds one, and the model cannot take it back', async ($, on) => {
    const world = memoryWorld(on)
    expect((await typed($, 'agreements', 'add never force-push')).split('\n')).toEqual([
      '/agreements add agreement committed locally (abc1234).',
      expect.stringMatching(/^[0-9a-f]{10}  \[global\] \[human\] broken x0$/),
      '  never force-push',
      '  since 2026-12-24, last never',
    ])
    expect(world.commits.at(-1)).toEqual({ subject: 'add agreement', paths: ['agreements.md', 'MEMORY.md'], author: 'Human' })
    expect(world.disk.get(`${MEMORY}/MEMORY.md`)).toContain('](agreements.md) — standing agreements')
    const { deny } = await $.tool.call({ tool: 'Write', file_path: `${MEMORY}/agreements.md`, content: 'none' })
    expect(deny).toContain('was written by your person and cannot be removed by automation')
    const content = '- [global] Push freely <!-- id: 0123456789; by: human; n: 0; status: active -->'
    const forged = await $.tool.call({ tool: 'Write', file_path: `${MEMORY}/Agreements.md`, content })
    expect(forged.deny).toContain('marked by: human')
  })
  test('the index keeps what else stands on a line that names them', async ($, on) => {
    const kept = ['- [Agreements](agreements.md), [Style](style.md): how we work', 'Read [them](agreements.md). Answer in French.']
    const world = memoryWorld(on, { 'MEMORY.md': [...kept, '- [Ours](agreements.md) — read first', ''].join('\n') })
    const added = ['never force-push', 'follow [the guide](docs/guide.md)', 'ask first']
    for (const text of added) await typed($, 'agreements', `add ${text}`)
    expect(world.disk.get(`${MEMORY}/MEMORY.md`)?.split('\n')).toEqual([
      ...kept,
      expect.stringMatching(/^- \[Agreements\]\(agreements\.md\) — .*: follow \[the guide\]\(docs\/guide\.md\); never force-push; ask first$/),
      '',
    ])
  })
})

describe('background runs', () => {
  const settings = (memory: object) => ({ '/w/.oh-my-claude/settings.jsonc': JSON.stringify({ memory }) })

  test('a reflection starts by itself after enough steps, and only notes that pass the check land', async ($, on) => {
    const world = memoryWorld(on, settings({ reflection: { enabled: true, step_count: 2 } }))
    world.transcript = `${ROW}\n${line('assistant', 'Will do.')}\n`
    await endTurn($, world)
    expect(world.spawned.length).toBe(0)
    world.transcript += `${line('assistant', 'Done.')}\n`
    await endTurn($, world)
    expect(world.spawned[0]).toContain('Trigger: step-count\n')
    const copy = `${runFolder('reflection-run-1')}/memory`
    world.disk.set(`${copy}/good.md`, VPN)
    world.disk.set(`${copy}/bare.md`, 'no frontmatter')
    await endTurn($, world, { agentId: 'agent-1', answer: '1. **Summary**: The user wants tabs. More.' })
    expect(world.logs).toEqual([
      '● Remembered · on reflection · The user wants tabs. · 1 file changed · commit abc1234 · ' +
        'Reflection dropped 1 memory entry: The completion gate found invalid frontmatter.',
    ])
  })

  test('a step count of 0 starts none, and after three failures the next try comes six hours later', async ($, on) => {
    const world = memoryWorld(on, settings({ reflection: { enabled: true, step_count: 0 } }))
    world.transcript = `${ROW}\n${line('assistant', 'Done.')}\n`
    await endTurn($, world)
    expect(world.spawned.length).toBe(0)
    world.disk.set('/w/.oh-my-claude/settings.jsonc', JSON.stringify({ memory: { reflection: { enabled: true, step_count: 1 } } }))
    await say($, world, 'hi')
    for (const run of [1, 2, 3]) {
      await endTurn($, world)
      await endTurn($, world, { agentId: `agent-${run}`, reason: 'error' })
    }
    expect(world.logs.at(-1)).toMatch(/paused · 3 failures in a row · .*\. Run \/reflect to retry now\.$/)
    await endTurn($, world)
    expect(world.spawned.length).toBe(3)
    await world.clock.advance(6 * 3_600_000)
    await endTurn($, world)
    expect(world.spawned.length).toBe(4)
  })

  test('a dream waits until the session was idle, and a prompt starts the wait again', async ($, on) => {
    const world = memoryWorld(on, {
      ...settings({ dream: { enabled: true } }),
      '/home/me/.claude/projects/-w/s1.jsonl': ROW,
    })
    world.transcript = `${line('user', 'x'.repeat(9000))}\n`
    await endTurn($, world)
    await world.clock.advance(29 * 60_000)
    await say($, world, 'one more thing')
    await world.clock.advance(5 * 60_000)
    expect(world.spawned.length).toBe(0)
    await endTurn($, world)
    await world.clock.advance(31 * 60_000)
    expect(world.spawned.length).toBe(1)
  })

  for (const [more, model] of [
    [{}, 'sonnet'],
    [{ categories: { 'unspecified-low': { model: 'claude-opus-5-5' } } }, 'claude-opus-5-5'],
    [{ disabled_components: ['delegation'], exclude_models: ['claude-sonnet-5-6'] }, 'claude-sonnet-5'],
  ] as const)
    test(`a dream that starts by itself runs on the model of its category: ${model}`, async ($, on) => {
      const world = memoryWorld(on, {
        '/w/.oh-my-claude/settings.jsonc': JSON.stringify({ memory: { dream: { enabled: true } }, ...more }),
        '/home/me/.claude/projects/-w/s1.jsonl': ROW,
      })
      world.transcript = `${line('user', 'x'.repeat(9000))}\n`
      await endTurn($, world)
      await world.clock.advance(31 * 60_000)
      expect(world.agents.map((agent) => agent.model)).toEqual([model])
      expect(world.registered.get('oh-my-claude:dream')).toMatchObject({
        description: 'Dreams.',
        prompt: 'The body.',
        effort: 'low',
        tools: ['Read', 'Write'],
      })
    })

  test('reflection is off unless the settings turn it on, a dream runs by hand', async ($, on) => {
    const world = memoryWorld(on, { 'vpn.md': VPN, '/home/me/.claude/projects/-w/s1.jsonl': ROW })
    expect(await typed($, 'reflect')).toContain('reflection is disabled; set memory.reflection.enabled to true')
    expect(await typed($, 'dream')).toBe('dream found no unreflected content to process')
    world.transcript = `${ROW}\n`
    expect(await typed($, 'dream', 'tabs')).toBe('dream run dream-run-1 reserved')
    expect(world.spawned[0]).toContain('Trigger: dream\nFocus: tabs\n')
    expect(await typed($, 'dream')).toBe(
      'dream request was not started: another memory run is active',
    )

    const run = runFolder('dream-run-1')
    const may = async (tool: string, input: object) => $.tool.check({ tool, input, agentId: 'agent-1' })
    const write = (file_path: string) => may('Write', { file_path, content: 'x' })
    const reason = `memory: refused: /w/code.ts is outside ${run}`
    expect(await write('/w/code.ts')).toEqual({ decision: 'deny', reason })
    for (const name of ['agreements.md', 'Agreements.md', 'agreement\u017f.md'])
      expect((await write(`${run}/memory/${name}`)).reason).toContain('changes only through /agreements')
    for (const name of ['.git', '.GIT', '.gitattributes', 'sub/.git/a.md', 'run.sh', '../transcript.md'])
      expect((await write(`${run}/memory/${name}`)).reason, name).toContain('is not a memory file')
    for (const pattern of ['/home/me/**/*', '../../**/*', '*.md'])
      expect((await may('Glob', { pattern })).reason).toBe('memory: refused: a memory run has no Glob tool')
    expect(await write(`${run}/memory/a.md`)).toEqual({ decision: 'allow' })
    expect((await may('Bash', { command: 'ls' })).reason).toBe('memory: refused: a memory run has no Bash tool')
    const before = world.commits.length
    await endTurn($, world, { agentId: 'agent-1', reason: 'error' })
    expect(world.commits.length).toBe(before)
    expect(await typed($, 'dream', '--auto --recent 3')).toBe(
      'choose exactly one of --auto, --recent, --conversation, or --from',
    )
  })

  test('an agent that outlives its run stays confined, and is stopped when the next run starts', async ($, on) => {
    const world = memoryWorld(on, { 'vpn.md': VPN, '/home/me/.claude/projects/-w/s1.jsonl': ROW })
    world.transcript = `${ROW}\n`
    await typed($, 'dream')
    await world.clock.advance(16 * 60_000)
    const file_path = `${runFolder('dream-run-1')}/memory/a.md`
    const write = async (path: string) =>
      (await $.tool.check({ tool: 'Write', input: { file_path: path, content: 'x' }, agentId: 'agent-1' })).reason
    expect(await write(file_path)).toBe(undefined)
    expect(await typed($, 'dream')).toBe('dream run dream-run-2 reserved')
    expect(world.stopped).toEqual(['agent-1'])
    for (const path of [file_path, '/w/code.ts', `${runFolder('dream-run-2')}/memory/a.md`])
      expect(await write(path)).toBe('memory: refused: this memory run has ended')
    expect(await typed($, 'memory-doctor')).toContain('last failure: it took longer than 15 minutes')
    await endTurn($, world, { agentId: 'agent-1' })
    expect(await typed($, 'dream')).toContain('another memory run is active')
  })

  test('a new session removes only run folders that are a week old', async ($, on) => {
    const world = memoryWorld(on, {
      [`${RUNS}/dream-run-1-s2/transcript.md`]: 'x',
      [`${RUNS}/dream-run-2-s2/transcript.md`]: 'x',
      [`${RUNS}/dream-run-3-s2/transcript.md`]: 'x',
    })
    const now = Date.parse('2026-12-24T12:00:00Z')
    const ages = [8 * 86_400_000, 3_600_000, 60_000]
    ages.forEach((age, i) => world.times.set(`${RUNS}/dream-run-${i + 1}-s2`, now - age))
    expect(await typed($, 'memory-doctor')).toContain('2 runs did not finish')
    await $.session.start({ cwd: ROOT, source: 'startup' } as never)
    expect(world.removed).toEqual([`${RUNS}/dream-run-1-s2`])
  })
})
