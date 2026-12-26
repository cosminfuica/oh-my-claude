import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { TodoPhase } from '../types'
import { asksQuestion, parseTodoMarkdown, todoMarkdown } from '../hooks/todo'
import { changeTodos } from '../hooks/todo-calls'
import { asksModel, command, end, queue, readsWords, request, result, say, world } from './world'

const LIST = [
  { phase: 'Investigate', items: ['Reproduce bug'] },
  { phase: 'Fix', items: ['Patch parser', 'Run tests'] },
]
const marks = (phases: readonly TodoPhase[]) =>
  phases.flatMap(({ tasks }) => tasks.map(({ status, task }) => `${status} ${task}`))
const after = (...calls: Record<string, unknown>[]) =>
  calls.reduce<TodoPhase[]>((phases, call) => changeTodos(phases, call).phases, [])
const start = after({ op: 'init', list: LIST })
const refusalOf = (phases: readonly TodoPhase[], call: Record<string, unknown>): string => {
  try {
    changeTodos(phases, call)
    return ''
  } catch (error) {
    return error instanceof Error ? error.message : ''
  }
}

describe('todo calls', () => {
  test('init starts the first task, done moves on, and the last one closes the list', () => {
    expect(marks(start)).toEqual(['in_progress Reproduce bug', 'pending Patch parser', 'pending Run tests'])
    const second = changeTodos(start, { op: 'done' }).phases
    expect(marks(second)).toEqual(['completed Reproduce bug', 'in_progress Patch parser', 'pending Run tests'])
    expect(marks(changeTodos(second, { op: 'done', phase: 'Fix' }).phases)).toEqual([
      'completed Reproduce bug',
      'completed Patch parser',
      'completed Run tests',
    ])
  })

  test('start, drop, append and rm', () => {
    expect(marks(changeTodos(start, { op: 'start', task: 'Run tests' }).phases)).toEqual([
      'pending Reproduce bug',
      'pending Patch parser',
      'in_progress Run tests',
    ])
    const dropped = changeTodos(start, { op: 'drop', task: ['Reproduce bug', 'Patch parser'] }).phases
    expect(marks(dropped)).toEqual(['dropped Reproduce bug', 'dropped Patch parser', 'in_progress Run tests'])
    expect(marks(changeTodos(dropped, { op: 'done', phase: 'Fix' }).phases)[1]).toBe('completed Patch parser')
    const added = changeTodos(start, { op: 'append', items: ['Fix lint', 'Run tests'], phase: 'Wrap up' }).phases
    expect(added.at(-1)).toEqual({ phase: 'Wrap up', tasks: [{ task: 'Fix lint', status: 'pending' }] })
    expect(changeTodos(start, { op: 'append', items: ['Fix lint'] }).phases[0]?.tasks).toHaveLength(2)
    expect(changeTodos(start, { op: 'rm', phase: 'Fix' }).phases[1]).toEqual({ phase: 'Fix', tasks: [] })
    expect(marks(changeTodos(start, { op: 'rm' }).phases)).toEqual([])
    expect(changeTodos(start, { op: 'init', list: [] }).phases).toEqual([])
  })

  test('says how it read a call that is not quite right', () => {
    const notes = (phases: TodoPhase[], call: Record<string, unknown>) => changeTodos(phases, call).notes
    const table: [TodoPhase[], Record<string, unknown>, string[]][] = [
      [[], { list: LIST }, ['OP OMITTED: READ AS init. PASS op.']],
      [start, { items: ['a'] }, ['OP OMITTED: READ AS append. PASS op.']],
      [start, { task: 'a' }, ['OP OMITTED: READ AS append. PASS op.', '"task" READ AS ITEMS. PASS "items".']],
      [start, {}, ['OP OMITTED: READ AS view. PASS op.']],
      [start, { op: 'start', task: 'PATCH parser!' }, ['MATCHED "Patch parser" (NEAR). COPY EXACT TEXT.']],
      [start, { op: 'done', phase: 'fix' }, ['MATCHED PHASE "Fix" (NEAR). COPY EXACT NAME.']],
      [start, { op: 'done', items: ['Run tests'] }, ['"items" READ AS TASKS. PASS "task".']],
      [
        start,
        { op: 'done', task: 'Run tests', phase: 'x' },
        ['IGNORED STRAY phase ON done: USED task. PASS task ONLY.'],
      ],
      [start, { op: 'append', list: [{ phase: 'x', items: ['a'] }] }, ['"list" READ AS PHASES FOR append. PASS "items".']],
      [[], { op: 'init', list: [LIST] }, ['DECODED WRAPPED "list" ARRAY.']],
      [[], { op: 'init', items: LIST }, ['READ "items" PHASE RECORDS AS PHASES. PASS "list".']],
      [[], { op: 'init', list: ['a', 'b'] }, ['NAMED 1 "list" ENTRY WITHOUT phase: "Tasks". PASS phase.']],
      [
        [],
        { op: 'init', list: [LIST[0], { phase: 'Investigate', items: ['b'] }] },
        ['MERGED DUPLICATE PHASE "Investigate" IN "list".'],
      ],
    ]
    for (const [phases, call, expected] of table) expect(notes(phases, call)).toEqual(expected)
  })

  test('reads lists that are nested, quoted or misnamed', () => {
    expect(changeTodos([], { list: [LIST] }).phases).toEqual(start)
    expect(changeTodos([], { op: 'init', list: JSON.stringify(LIST) }).phases).toEqual(start)
    expect(changeTodos([], { op: 'init', list: { list: LIST } }).phases).toEqual(start)
    expect(marks(changeTodos([], { op: 'init', items: ['same', 'same'] }).phases)).toEqual(['in_progress same'])
  })

  test('refuses what could mean two things, and names a call that works', () => {
    const table: [Record<string, unknown>, string][] = [
      [
        { op: 'done', task: ['Reproduce bug', 'nope'] },
        'Task "nope" not found. Run: {"op":"done","task":"Reproduce bug"}',
      ],
      [
        { op: 'start', task: 'parser' },
        'Task "parser" not found. Did you mean "Patch parser"? Run: {"op":"start","task":"Patch parser"}',
      ],
      [{ op: 'done', phase: 'x' }, 'Phase "x" not found. Did you mean "Fix"? Run: {"op":"done","phase":"Fix"}'],
      [{ op: ' Done.' }, 'Invalid "op" " Done.": use init, start, done, rm, drop, append or view. Run: {"op":"view"}'],
      [
        { items: LIST },
        'Missing "op": phased "items" can be an init list or phases to append; pass "op" explicitly. Run: {"op":"view"}',
      ],
      [
        { op: 'start', task: ['Patch parser', 'Run tests'] },
        'start takes exactly one task; the call names 2 tasks. Run: {"op":"start","task":"Patch parser"}',
      ],
      [{ op: 'start' }, 'start needs one task text in "task". Run: {"op":"view"}'],
      [
        { task: 'Run tests' },
        'Missing "op": the task texts name existing tasks, so start, done and drop differ. Pass "op" explicitly. Run: {"op":"done","task":"Run tests"}',
      ],
      [
        { op: 'init', task: 'a', phase: 'x' },
        '"init" with only "task" needs a list with no open task; open tasks remain. Pass a non-empty "list" or "items" to replace the list, or append the task. Run: {"op":"append","phase":"x","items":["a"]}',
      ],
      [
        { op: 'finish' },
        'Invalid "op" "finish": use init, start, done, rm, drop, append or view. Run: {"op":"view"}',
      ],
      [{ op: 'init' }, 'init needs a non-empty "list" or at least one task in "items" or "task". Run: {"op":"view"}'],
    ]
    for (const [call, expected] of table) expect(refusalOf(start, call)).toBe(expected)
    expect(refusalOf(start, { op: 'rm', task: '' })).toContain('nothing was removed')
    expect(refusalOf([], { op: 'done', task: 'a' })).toContain('(todo list is empty: was it replaced or not yet created?)')
    expect(refusalOf([], { op: 'done' })).toContain('No open task for done')
  })
})

test('the Markdown form reads back as the same list', () => {
  const list = after({ op: 'init', list: LIST }, { op: 'done' }, { op: 'drop' })
  expect(todoMarkdown(list)).toBe('# Investigate\n- [x] Reproduce bug\n\n# Fix\n- [-] Patch parser\n- [/] Run tests')
  expect(parseTodoMarkdown(todoMarkdown(list))).toEqual({ phases: list, errors: [] })
  expect(todoMarkdown([])).toBe('# Tasks')
  expect(parseTodoMarkdown('text\n- [~] a\n- [?] b\n')).toEqual({
    phases: [{ phase: 'Tasks', tasks: [{ task: 'a', status: 'dropped' }] }],
    errors: [
      'Line 1: unrecognized syntax "text"',
      'Line 3: unknown status marker "[?]" (use [ ], [x], [/], [-])',
    ],
  })
})

test('a question counts only in the last paragraph', () => {
  expect(asksQuestion('Done.\n\nShall I also fix **b**?**')).toBe(true)
  expect(asksQuestion('Which one? 好吗？\n\nDone.')).toBe(false)
  expect(asksQuestion('See a?b.')).toBe(false)
})

const call = ($: Engine, input: object) => $.tool.call({ tool: 'mcp__oh-my-claude__todo', ...input })
const STARTED = { cwd: '/w', surface: 'terminal', isInteractive: true } as const

describe('the todo tool in a session', () => {
  test('answers with the request, the whole list and a handoff cue where one is due', async ($, on) => {
    const w = world(on)
    await say($, w, 'Fix the parser.')
    expect((await call($, { op: 'init', list: LIST })).result).toBe(`Ask: Fix the parser.
Now: Reproduce bug (Investigate)
Next: Patch parser (Fix)

Remaining items (3):
  - Reproduce bug [in_progress] (Investigate)
  - Patch parser [pending] (Fix)
  - Run tests [pending] (Fix)
Overall: 0/3 done, 3 open.
Active phase 1/2 "Investigate" (0/1).
  Investigate:
    - [ ] Reproduce bug (in progress)
  Fix:
    - [ ] Patch parser
    - [ ] Run tests

Handoff due: the plan exists. Before your next tool call, write the Ask / For you / Now / Next block.`)
    const { isError, text } = await call($, { op: 'done', task: 'nope' })
    expect(isError).toBe(true)
    expect(text).toContain('Next: Patch parser (Fix)\n\nErrors: Task "nope" not found. Run: {"op":"view"}\nRemaining items (3):')
    const drop = String((await call($, { op: 'drop', phase: 'Fix' })).result)
    expect(drop).toContain('Active phase 1/2 "Investigate" (0/1): earliest phase with open tasks;')
    expect(drop).toContain('    - [ ] Run tests (dropped)\n\nHandoff due: a phase closed. ')
    const last = await call($, { op: 'done' })
    expect(last.result).toContain('Now: none - all tasks closed\nNext: none\n\nRemaining items: none.\nOverall: 3/3 done, 0 open.')
    expect(last.result).toContain('    - [X] Reproduce bug\n')
    expect(last.result).toContain('Handoff due: every task is closed. ')
  })

  test('the request on top is the one the list was made for', async ($, on) => {
    const w = world(on)
    await say($, w, 'Fix the parser.')
    await call($, { op: 'init', list: LIST })
    await say($, w, `Now write the docs. ${'x'.repeat(200)}`)
    expect((await call($, { op: 'view' })).result).toContain('Ask: Fix the parser.\n')
    const next = String((await call($, { op: 'init', items: ['Write docs'] })).result)
    expect(next).toContain(`Ask: Now write the docs. ${'x'.repeat(180)}… (+20 chars)\nNow: Write docs (Tasks)\nNext: none\n`)
    expect(next).not.toContain('Handoff due')
    expect((await call($, { op: 'rm' })).result).toContain('Now: none - no todo list\nNext: none\n\nTodo list cleared.')
    expect((await call($, { op: 'view' })).result).toContain('Todo list is empty.')
  })

  test('the model reads a change in short, and a reminder of the goal where new work has none', async ($, on) => {
    const w = world(on)
    await say($, w, 'Fix the parser.')
    const read = async (input: object) => {
      const { content, context } = await $.tool.run({ tool: 'mcp__oh-my-claude__todo', tool_use_id: 't', ...input })
      const [block] = content ?? []
      return [block?.type === 'text' ? block.text : undefined, context?.[0]?.split('\n')[0]]
    }
    const [plan, reminder] = await read({ op: 'init', list: LIST })
    expect(plan).toBe(`Ask: Fix the parser.
NOW: Reproduce bug (Investigate)
NEXT: Patch parser (Fix)
0/3 DONE · PHASE 1/2 "Investigate" 0/1

Handoff due: the plan exists. Before your next tool call, write the Ask / For you / Now / Next block.`)
    expect(reminder).toBe('New todo tasks were added, but this thread has no goal registered.')
    // One reminder an answer, however many calls it holds.
    expect((await read({ op: 'append', items: ['Lint'] }))[1]).toBe(undefined)
    await request($)
    expect((await read({ op: 'append', items: ['Format'] }))[1]).toBe(reminder)
    await read({ op: 'rm', task: ['Lint', 'Format'] })
    await request($)
    expect(await read({ op: 'done', task: 'patch parser' })).toEqual([
      '**MATCHED "Patch parser" (NEAR). COPY EXACT TEXT.**\n\nNOW: Reproduce bug (Investigate)\nNEXT: Run tests (Fix)\n1/3 DONE · PHASE 1/2 "Investigate" 0/1 (pointer rewound)',
      undefined,
    ])
    expect(await read({ op: 'view' })).toEqual([undefined, undefined])
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
    expect((await read({ op: 'append', items: ['a'] }))[1]).toBe(undefined)
    await call($, { op: 'rm' })
    await $.tool.call({ tool: 'mcp__oh-my-claude__update_goal', status: 'complete' })
    expect((await read({ op: 'append', items: ['a'] }))[1]).toContain('the registered goal is already complete (stale)')
  })

  test('the person is not asked about a change of the list', async ($, on) => {
    world(on)
    on('tool.check', () => ({ decision: 'ask' }))
    const check = (tool: string) => $.tool.check({ tool, input: {} })
    expect((await check('mcp__oh-my-claude__todo')).decision).toBe('allow')
    expect((await check('mcp__oh-my-claude__update_goal')).decision).toBe('allow')
    expect((await check('Bash')).decision).toBe('ask')
  })

  test('an agent has a list of its own', async ($, on) => {
    const w = world(on)
    await say($, w, 'Fix the parser.')
    await call($, { op: 'init', items: ['Mine'] })
    w.messages = [{ role: 'user', text: 'Only the lexer.', toolUses: [] }]
    const { result } = await call($, { op: 'init', list: LIST, agentId: 'a' })
    expect(String(result).startsWith('Ask: Only the lexer.\nNow: Reproduce bug (Investigate)\n')).toBe(true)
    expect(result).not.toContain('Handoff due')
    expect((await call($, { op: 'view' })).result).toContain('- [ ] Mine (in progress)')
  })
})

describe('first-turn reminder', () => {
  const reminder = 'This is the first request of the session.'

  test('comes with the first request and never again', async ($, on) => {
    const w = world(on)
    expect(await say($, w, 'Fix the parser.')).toContain(reminder)
    expect(await say($, w, 'And the docs.')).toBe('')
  })

  test('not for a question', async ($, on) => {
    expect(await say($, world(on), 'why is the sky blue? ')).toBe('')
  })

  test('not in a one-shot run, which gets no backstop either', async ($, on) => {
    const w = world(on, {}, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' })
    expect(await say($, w, 'Fix the parser.')).toBe('')
    await call($, { op: 'init', items: ['a'] })
    expect(await end($, w)).toBe(undefined)
  })

  test('not in a session that began without the plugin', async ($, on) => {
    const w = world(on)
    w.messages = [{ role: 'assistant', text: 'Hello.', toolUses: [] }]
    expect(await say($, w, 'Fix the parser.')).toBe('')
  })

  test('again after /clear, which leaves its own line in the conversation', async ($, on) => {
    const w = world(on)
    w.messages = [{ role: 'user', text: '<command-name>/clear</command-name>', toolUses: [] }]
    expect(await say($, w, 'Fix the parser.')).toContain(reminder)
  })
})

describe('turn-end backstop', () => {
  test('two reminders, one warning, then silence until a task closes or the person writes', async ($, on) => {
    const w = world(on)
    await say($, w, 'Fix the parser.')
    await call($, { op: 'init', list: LIST })
    const first = await end($, w)
    expect(first?.text).toBe('Continue the open todo work: Reproduce bug (Investigate)')
    expect(first?.context?.[0]).toBe(
      'The turn ended with open todo work and no question to the user. Ask: Fix the parser.. Now: Reproduce bug (Investigate). Next: Patch parser (Fix). Either continue the next open task now with real tool calls, or mark it done/dropped via the todo tool and tell the user in one sentence why you stopped. Do not restate the plan.',
    )
    expect((await end($, w))?.context?.[0]?.startsWith('Second and final reminder. The turn ended')).toBe(true)
    expect(await end($, w)).toBe(undefined)
    expect(await end($, w)).toBe(undefined)
    expect(w.logs).toEqual([
      'Agent stopped with 3 open todo tasks (Now: Reproduce bug (Investigate)): 2 automatic continuations in a row ended without closing a task. Reply to resume it, or close the work with /todo done or /todo drop.',
    ])
    await call($, { op: 'done' })
    expect(await end($, w)).toBeDefined()
    await say($, w, 'go on')
    expect((await end($, w))?.context?.[0]?.startsWith('The turn')).toBe(true)
  })

  test('a reminder that waits behind results counts once', { plugins: [queue] }, async ($, on) => {
    const w = world(on)
    await say($, w, 'Fix the parser.')
    await call($, { op: 'init', list: LIST })
    await end($, w)
    // A task that is closed meanwhile lets the count begin again.
    await call($, { op: 'done' })
    for (let i = 0; i < 3; i++) await result($, w)
    await w.clock.advance(1000)
    expect(w.prompts.at(-1)?.context?.[0]).toStartWith('The turn ended with open todo work')
    await request($)
    await end($, w)
    await w.clock.advance(1000)
    expect(w.prompts.at(-1)?.context?.[0]).toStartWith('Second and final reminder.')
    expect(w.logs).toEqual([])
  })

  test('a reminder that waits goes when /todo closes the last task, and not before', { plugins: [queue] }, async ($, on) => {
    const w = world(on)
    await call($, { op: 'init', list: LIST })
    for (const [args, reminders] of [['append More', 1], ['drop', 0]] as const) {
      await say($, w, 'go on')
      await end($, w)
      const from = w.prompts.length
      await command($, 'todo', args)
      await w.clock.advance(1000)
      expect(w.prompts.slice(from)).toHaveLength(reminders)
    }
  })

  test('and only the reminder of the list goes then', { plugins: [queue] }, async ($, on) => {
    const w = world(on)
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
    await request($)
    await end($, w)
    await call($, { op: 'init', list: LIST })
    await command($, 'todo', 'drop')
    await w.clock.advance(1000)
    expect(w.prompts.at(-1)?.text).toBe('Continue working toward the active goal.')
  })

  test('not after a question, while a monitor watches, or with nothing open', async ($, on) => {
    const w = world(on)
    expect(await end($, w)).toBe(undefined)
    await call($, { op: 'init', items: ['a'] })
    expect(await end($, w, 'Done.\n\nWhich colour?')).toBe(undefined)
    const task = { id: 'm', type: 'monitor', status: 'running', description: '' }
    await $.classic.Stop({ stop_hook_active: false, permission_mode: 'default', background_tasks: [task] })
    expect(await end($, w)).toBe(undefined)
    await $.classic.Stop({ stop_hook_active: false, permission_mode: 'default', background_tasks: [] })
    await call($, { op: 'done' })
    expect(await end($, w)).toBe(undefined)
  })

  test('a teammate holds it back while it works, not while it waits for a message', async ($, on) => {
    const w = world(on)
    await call($, { op: 'init', items: ['a'] })
    // Claude Code calls a teammate's task running until the teammate is gone.
    const task = { id: 't', type: 'teammate', status: 'running', description: '' }
    await $.classic.Stop({ stop_hook_active: false, permission_mode: 'default', background_tasks: [task] })
    w.agents = [{ status: 'running' }]
    expect(await end($, w)).toBe(undefined)
    w.agents = [{ status: 'idle' }]
    expect(await end($, w)).toBeDefined()
  })

  test('not while a prompt typed over the turn waits for its own', async ($, on) => {
    const w = world(on)
    await say($, w, 'do it')
    await call($, { op: 'init', items: ['A', 'B'] })
    await request($)
    await say($, w, 'stop, only answer', { turnId: 't' })
    expect(await end($, w)).toBe(undefined)
    // Their turn begins, and its own end decides again.
    await asksModel($, w, 'stop, only answer', 'theirs')
    expect(await end($, w, 'Stopped. What next?', { turnId: 'theirs' })).toBe(undefined)
    // A prompt that a later request of the same turn takes in waits no more.
    await asksModel($, w, 'What next?', 'next')
    await say($, w, 'also C', { turnId: 'next' })
    await readsWords($, w, 'also C', 'next')
    expect((await end($, w, 'Done.', { turnId: 'next' }))?.text).toContain('Continue the open todo work')
  })

  test('a goal holds it back, but not one of a part that was switched off', async ($, on) => {
    const w = world(on)
    await call($, { op: 'init', items: ['a'] })
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'x' })
    w.disk.set('/w/.oh-my-claude/settings.jsonc', { text: '{"disabled_components":["goal"]}', at: 0 })
    await say($, w, 'hello')
    await request($)
    expect((await end($, w))?.text).toContain('Continue the open todo work')
  })

  test('off by its setting', async ($, on) => {
    const w = world(on, { '.oh-my-claude/settings.jsonc': '{"todo":{"turn_end_backstop":false}}' })
    await call($, { op: 'init', items: ['a'] })
    expect(await end($, w)).toBe(undefined)
  })
})

describe('/todo', () => {
  const type = ($: Engine, args: string) =>
    $.command.run({
      command: 'todo',
      args,
      origin: { kind: 'composer' },
      presentation: { isFullscreen: false, columns: 80 },
    })

  test('changes the list for the person and tells the model', async ($, on) => {
    const w = world(on)
    await $.session.start(STARTED)
    const head = 'Ask: (no user request captured)\nNow: '
    const edited = 'The user manually modified the todo list'
    const kept = 'The user intentionally removed the entries no longer shown below. Do NOT re-add them unless the user explicitly asks.'
    const table: [args: string, text: string, context?: string][] = [
      ['', `${head}none - no todo list\nNext: none\n\nNo todos. Use /todo append <task> to start one.`],
      ['append write docs', 'Appended to Write: Docs', `${edited} (/todo append → Write).\nCurrent todo list:\n\n# Write\n- [ ] Docs`],
      ['append "wrap up" fix lint', 'Appended to Wrap Up: Fix lint'],
      ['append wri more', 'Appended to Write: More'],
      ['start lint', 'Started: Fix lint', `${edited} (/todo start Fix lint).`],
      ['done docs', 'Marked completed: Docs'],
      ['', `${head}Fix lint (Wrap Up)\nNext: More (Write)\n\n# Write\n- [x] Docs\n- [ ] More\n\n# Wrap Up\n- [/] Fix lint`],
      ['start nope', 'No task matched "nope". Use /todo to list current tasks.'],
      ['drop wrap', 'Marked phase Wrap Up abandoned.'],
      ['rm more', 'Removed: More', `${edited} (/todo rm More).\n${kept}\nCurrent todo list:`],
      ['export', 'Wrote todos to /w/TODO.md'],
      ['rm', 'Cleared all todos.', 'Do NOT recreate or re-populate it unless the user explicitly asks'],
      ['copy', 'No todos to copy.'],
      ['import', 'Imported 2 phase(s), 2 task(s) from /w/TODO.md.', `${edited} (/todo import /w/TODO.md).`],
      ['copy', 'Copied todos as Markdown to clipboard.'],
      ['nope', 'Unknown /todo verb "nope".\nUsage: /todo <verb> [args]'],
    ]
    for (const [args, text, context] of table) {
      const answer = await type($, args)
      expect(answer.isTextDisplayOnly).toBe(true)
      expect(answer.text?.slice(0, text.length)).toBe(text)
      if (context !== undefined) expect(answer.context?.[0]).toContain(context)
    }
    expect(w.read('TODO.md')).toBe('# Write\n- [x] Docs\n\n# Wrap Up\n- [-] Fix lint\n')
    expect(w.copied).toBe(w.read('TODO.md'))
    w.hasClipboard = false
    expect((await type($, 'copy')).text).toBe('Not copied: this app has no clipboard for it. /todo export writes a file')
    w.disk.set('/w/TODO.md', { text: '# Mine\nBuy milk\n', at: 0 })
    expect((await type($, 'export')).text).toContain('holds other text')
    expect((await type($, 'import')).text).toBe(
      'Could not parse /w/TODO.md:\n  Line 2: unrecognized syntax "Buy milk"',
    )
  })

  test("an export never replaces a person's own checklist with something left to do", async ($, on) => {
    const w = world(on)
    await type($, 'append fix lint')
    for (const [text, answer] of [
      ['# House\n- [ ] Call the plumber\n', 'holds other text'],
      ['# House\n- [x] Call the plumber\n', 'Wrote todos'],
      ['# House\n\n## Garden\n', 'holds other text'],
      ['# Fix\n- [ ] Lint\n', 'Wrote todos'],
    ] as const) {
      w.disk.set('/w/TODO.md', { text, at: 0 })
      expect((await type($, 'export')).text).toContain(answer)
      expect(w.read('TODO.md') === text).toBe(answer === 'holds other text' || text.includes('Lint'))
    }
  })

  test('an export replaces the one before, whatever left the list since', async ($, on) => {
    const w = world(on)
    for (const args of ['append fix lint', 'append write docs', 'export', 'rm docs']) await type($, args)
    expect((await type($, 'export')).text).toBe('Wrote todos to /w/TODO.md')
    expect(w.read('TODO.md')).toBe('# Fix\n- [/] Lint\n\n# Write\n')
  })

  test('an export never replaces a file that cannot be read', async ($, on) => {
    on('fs.read', { path: '/w/large.md' }, () => ({ deny: 'failed: over 4 MiB' }))
    const w = world(on, { 'large.md': 'My notes' })
    await type($, 'append fix lint')
    expect((await type($, 'export large.md')).text).toMatch(/^Failed to write todos: .*over 4 MiB/)
    expect(w.read('large.md')).toBe('My notes')
  })

  test('edit puts the list into the prompt, and takes it back from there', async ($, on) => {
    world(on)
    let prompt = ''
    on('prompt.fill', (_$, e) => {
      prompt = e.text
      return { isFilled: true }
    })
    await type($, 'append a b')
    await type($, 'edit')
    expect(prompt).toBe('/todo edit\n# A\n- [ ] B')
    expect((await type($, prompt.slice(6))).text).toBe('Todos unchanged.')
    expect((await type($, `${prompt.slice(6)}\nC`)).text).toBe('Could not parse Markdown:\n  Line 3: unrecognized syntax "C"')
    const answer = await type($, `${prompt.slice(6).replace('[ ]', '[x]')}\n- [ ] C`)
    expect(answer.text).toBe('Todos updated: 1 phase(s), 2 task(s).')
    expect(answer.context?.[0]).toContain('(/todo edit).\nCurrent todo list:\n\n# A\n- [x] B\n- [/] C')
  })
})
