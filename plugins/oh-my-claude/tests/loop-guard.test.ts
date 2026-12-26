import type { On } from 'claude-code'
import { describe, expect, type Engine, test } from 'claude-code/testing'
import { asksModel, command, end, OWN, request, ROOT, say, SESSION, world } from './world'

const STATUS = { tool: 'Bash', command: 'git status', description: 'x' } as const
const HARD_STOP = 'Loop guard interrupted the turn after blocking 3 repeated calls to Bash.'
const RECOVER =
  'Do not retry any of the blocked arguments. Reuse prior results, or re-plan from the current goal and choose a genuinely different target or tool.'
const refused = (count: number, tool = 'Bash') =>
  `Loop guard blocked repeated call ${count} to \`${tool}\` after two warnings for this loop. Reuse the existing result, stop repeating this call, and re-plan from the current goal or choose a different tool.`

type Call = Parameters<Engine['tool']['call']>[0]

function session(on: On, files?: Record<string, string>) {
  const w = Object.assign(world(on, files), { ran: 0, aborted: [] as string[], canAbort: true })
  on('tool.call', () => {
    w.ran++
    return { result: {} }
  })
  on('ui.toast', () => ({ value: undefined }))
  on('turn.start', (_$, { turnId }) => ({ turnId }))
  on('turn.abort', (_$, e) => {
    if (!w.canAbort) return { deny: `turn ${e.turnId} is not running` }
    w.aborted.push(e.turnId)
    return { value: undefined }
  })
  return w
}

/** Makes calls one after the other. Answers for each what the guard said: nothing, the headline, or the refusal. */
async function make($: Engine, calls: readonly Call[]): Promise<(string | undefined)[]> {
  const said: (string | undefined)[] = []
  for (const call of calls) {
    const { deny, context } = await $.tool.call(call)
    said.push(deny ?? context?.find((note) => note.startsWith('LOOP GUARD'))?.split(':')[0])
  }
  return said
}
const times = (count: number, call: Call): Call[] => Array.from({ length: count }, () => call)
const at = (line: number): Call => ({ tool: 'Read', file_path: '/w/src/app.ts', offset: line, limit: 200 })
const quiet = (count: number) => Array.from({ length: count }, () => undefined)
const IDENTICAL = 'LOOP GUARD - IDENTICAL TOOL CALLS'

async function step($: Engine, turnId = 't', agentId?: string): Promise<string> {
  let words = ''
  const request = { turnId, index: 1, model: 'm', messageCount: 3, ...(agentId && { agentId }) }
  for await (const chunk of $.turn.step(request)) if (chunk.kind === 'text') words += chunk.text
  return words
}
const cutOff = { reason: 'aborted', isAborted: true }

describe('the same call again and again', () => {
  test('starts no new turn after /stop-continuation', async ($, on) => {
    const w = session(on)
    const presentation = { isFullscreen: false, columns: 80 }
    await $.command.run({ command: 'stop-continuation', args: '', origin: { kind: 'composer' }, presentation })
    await make($, times(9, STATUS))
    await step($, 'first')
    expect(w.aborted).toEqual(['first'])
    expect(await end($, w, '', cutOff)).toBe(undefined)
  })

  test('gets two reminders, three refusals and one new turn, and then the person has to write', async ($, on) => {
    const w = session(on)
    await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'find it' })
    await $.tool.call({ tool: 'mcp__oh-my-claude__todo', op: 'init', items: ['Look'] })
    const said = await make($, times(9, STATUS))
    expect(said).toEqual([...quiet(2), IDENTICAL, ...quiet(2), IDENTICAL, refused(1), refused(2), refused(3)])
    expect(w.ran).toBe(6)
    expect(w.logs).toEqual([
      '⚠ Loop guard · identical calls ×3 (Bash) · Same tool, same arguments, again. The agent was told to reuse the result or change the call.',
      '⚠ Loop guard · identical calls ×6 (Bash) · Same tool, same arguments, again. The agent was told to reuse the result or change the call.',
      '! Loop guard · turn interrupted (Bash) · The agent ignored two warnings and repeated 3 calls after blocking began.',
    ])
    expect(await step($, 'first')).toBe('')
    expect(w.aborted).toEqual(['first'])
    const next = await end($, w, '', { ...cutOff, turnId: 'first' })
    expect(next?.text).toBe(HARD_STOP)
    expect(next?.context).toEqual([
      `The loop guard stopped the previous turn because you kept calling \`Bash\` with arguments that had already been blocked. ${RECOVER}`,
    ])
    expect(await asksModel($, w, `The oh-my-claude plugin sent a message:\n${HARD_STOP}`, 'second')).toBe(true)
    // The new turn makes the same call. Neither the guard nor the goal and the todo list start another one.
    expect(await make($, [STATUS])).toEqual([refused(4)])
    expect(await step($, 'second')).toBe(HARD_STOP.replace('3', '4'))
    expect(w.aborted).toEqual(['first', 'second'])
    expect(await end($, w, '', { ...cutOff, turnId: 'second' })).toBe(undefined)
    expect((await $.tool.call({ tool: 'mcp__oh-my-claude__get_goal' })).result).toContain('"status": "paused"')
    // The person stopped nothing, so a report may still start a turn.
    expect(await asksModel($, w, OWN, 'report')).toBe(true)
    expect(await end($, w, 'Shall I go on?', { turnId: 'report' })).toBe(undefined)
    // The person has read all of it once.
    expect(w.logs).toHaveLength(3)
    await say($, w, 'try again')
    await request($)
    expect(await make($, [STATUS])).toEqual([undefined])
    // The goal leaves the person ten seconds after a turn of their own.
    expect(await end($, w)).toBe(undefined)
    await w.clock.advance(10_000)
    expect(w.prompts.at(-1)?.text).toBe('Continue working toward the active goal.')
    // This time the person stops the turn, so a report has to wait.
    await request($)
    await end($, w, '', cutOff)
    expect(await asksModel($, w, OWN, 'late')).toBe(false)
    expect(w.aborted).toEqual(['first', 'second', 'late'])
  })

  test('leaves a question open that was asked in the turn', async ($, on) => {
    on('session.surfaces', () => ({ value: ['terminal'] }))
    on('ui.notify', () => ({ value: { isSent: true, channel: 'terminal_bell' } }))
    const w = session(on)
    const questions = [{ header: 'Name', question: 'What is it called?', multiSelect: false }]
    await step($, 'first')
    await $.tool.call({ tool: 'mcp__oh-my-claude__ask_user_question', tool_use_id: 'q', questions })
    await make($, times(9, STATUS))
    await step($, 'first')
    expect((await end($, w, '', { ...cutOff, turnId: 'first' }))?.text).toBe(HARD_STOP)
    expect((await command($, 'answer')).text).toContain('What is it called?')
  })

  test('starts counting afresh after another call, and a new turn that goes on gets no more words', async ($, on) => {
    const w = session(on)
    await make($, times(8, STATUS))
    expect(await make($, [at(1), ...times(3, STATUS)])).toEqual([...quiet(3), IDENTICAL])
    await make($, times(6, STATUS))
    await step($)
    expect((await end($, w, '', cutOff))?.text).toBe(HARD_STOP)
    expect(await make($, [at(1)])).toEqual([undefined])
    expect(await step($)).toBe('')
    expect(w.aborted).toHaveLength(1)
    expect(await end($, w)).toBe(undefined)
  })

  test('ends the turn for the rest of the same message too', async ($, on) => {
    const w = session(on)
    await make($, times(9, STATUS))
    expect(await make($, [STATUS, at(1)])).toEqual([HARD_STOP, HARD_STOP])
    expect(w.ran).toBe(6)
  })

  test('leaves it to the person after they stopped the turn or wrote themselves', async ($, on) => {
    const w = session(on)
    await make($, times(9, STATUS))
    expect(await end($, w, '', cutOff)).toBe(undefined)
    await say($, w, 'go on')
    await make($, times(9, STATUS))
    await say($, w, 'no, look at the log', { turnId: 't' })
    expect(await step($)).toBe('')
    expect(w.aborted).toEqual([])
  })

  test('brings no new turn after one that could not be ended', async ($, on) => {
    const w = session(on)
    w.canAbort = false
    await make($, times(9, STATUS))
    await step($)
    expect(await end($, w, 'All done.')).toBe(undefined)
  })

  test('is the same call with its arguments in another order and other words for the person', async ($, on) => {
    session(on)
    const page = { tool: 'mcp__docs__page', name: 'a', size: { w: 1, h: 2 } } as const
    const turned = { tool: 'mcp__docs__page', size: { h: 2, w: 1 }, name: 'a' } as const
    expect((await make($, [page, turned, page])).at(-1)).toBe(IDENTICAL)
    const look = (description: string) => ({ ...STATUS, description })
    expect((await make($, [look('Look'), look('Look again'), look('And again')])).at(-1)).toBe(IDENTICAL)
  })

  test('is refused before the kill guard and says so beside its refusal', async ($, on) => {
    session(on)
    const all: Call = { tool: 'Bash', command: 'kill -9 -1', description: 'x' }
    const said = await make($, times(7, all))
    expect(said[1]).toMatch(/kill-guard\] refused[^]*settings\.jsonc\.$/)
    expect(said[2]).toMatch(/kill-guard\] refused[^]*\n\nLOOP GUARD - IDENTICAL TOOL CALLS/)
    expect(said[6]).toBe(refused(1))
  })

  test('has its own advice when it asks what a background task has written', async ($, on) => {
    session(on)
    const look: Call = { tool: 'Read', file_path: '/private/tmp/claude-501/p/s/tasks/b1x.output' }
    expect((await make($, times(7, look)))[6]).toBe(
      'Loop guard blocked repeated call 1 to `Read` after two warnings for this loop. Stop polling this target. If you need to wait for a change, arm a monitor or rely on a completion notification when this mode supports it; otherwise re-plan or choose a different tool.',
    )
  })
})

const list = (server?: string): Call => ({ tool: 'ListMcpResourcesTool', ...(server && { server }) })
const pages = (tool: Call, other: Call): Call[] => Array.from({ length: 3 }, () => [tool, other]).flat()

describe('other loops', () => {
  test('are named with the engine’s words', async ($, on) => {
    const w = session(on)
    const last = async (calls: readonly Call[]) => {
      await say($, w, 'next')
      const answers = []
      for (const call of calls) answers.push((await $.tool.call(call)).context?.join('\n'))
      expect(answers.slice(0, -1)).toEqual(quiet(calls.length - 1))
      return answers.at(-1)?.split('\n')[0]
    }
    expect(await last([1, 201, 401, 601, 801].map(at))).toBe(
      'LOOP GUARD - NEAR-IDENTICAL TOOL CALLS: your last 5 calls to `Read` had arguments about 96% identical (bigram similarity over canonical args). This may be legitimate batch work - or it may be a lazy loop that only LOOKS like progress. Attention check:',
    )
    expect(await last(pages(STATUS, at(1)))).toBe(
      'LOOP GUARD - REPEATING TOOL-CALL PATTERN: your recent tool calls repeat the cycle [Bash -> Read] 3 times (period 2). A fixed rotation usually means waiting, guessing, or searching without a discriminator:',
    )
    expect(await last([list('a'), list(), list(), list('a'), list('a'), list()])).toBe(
      'LOOP GUARD - REPEATED RESOURCE DISCOVERY: you called `ListMcpResourcesTool` at least 3 times each with the same named server and with no server filter.',
    )
    expect(w.logs).toEqual([
      '⚠ Loop guard · near-identical calls ×5 (Read) · Argument similarity ~96%. The agent was told to verify this is distinct work, not a lazy loop.',
      '⚠ Loop guard · repeating pattern ×3 (period 2) · Tool-call cycle [Bash -> Read]. The agent was told to break the rotation or justify the progress.',
      '⚠ Loop guard · repeated resource discovery (ListMcpResourcesTool) · The agent was told to reuse the scoped and unfiltered listings instead of reissuing them.',
    ])
  })

  test('are never refused, except a search that lists the same resources by turns', async ($, on) => {
    const w = session(on)
    await make($, Array.from({ length: 24 }, () => [STATUS, at(1)]).flat())
    expect(w.ran).toBe(48)
    await make($, Array.from({ length: 6 }, () => [list('a'), list()]).flat())
    expect(w.ran).toBe(60)
    const [first, second, other] = await make($, [list('a'), list(), list('b')])
    expect(first).toContain(refused(1, 'ListMcpResourcesTool'))
    expect(second).toContain(refused(2, 'ListMcpResourcesTool'))
    expect(other).toBe(undefined)
  })
})

const PAGE = { tool: 'mcp__claude-in-chrome__computer', tabId: 3 } as const
const LOOK: Call = { ...PAGE, action: 'screenshot' }

describe('work that only looks like a loop', () => {
  const names = ['parser', 'renderer', 'session', 'config', 'index', 'router']
  const run = (program: string): Call => ({ tool: 'Bash', command: `node "${program}`, description: 'x' })
  // Its reminder names the plugin's folder, which each row makes its calls from.
  const OPEN_LOOP = '{"revision":1,"goals":[{"id":"G001","title":"x","status":"pending","successCriteria":[]}]}'
  const work: Record<string, (root: string) => Call[]> = {
    'the tests after each edit': () =>
      names.flatMap((name): Call[] => [
        { tool: 'Edit', file_path: '/w/src/app.ts', old_string: 'x', new_string: name, replace_all: false },
        { tool: 'Bash', command: 'npm test', description: 'Run the tests' },
      ]),
    'the same edit in many files': () =>
      names.map((name) => ({
        tool: 'Edit',
        file_path: `/w/packages/server/src/${name}.ts`,
        old_string: "import { log } from './logger'",
        new_string: "import { log } from './log'",
        replace_all: false,
      })),
    'one agent for each file': () =>
      names.map((name) => ({
        tool: 'Agent',
        description: `Clean ${name}.ts`,
        prompt: `First invoke the Skill tool with \`oh-my-claude:remove-ai-slops\`. Clean one file: /w/src/${name}.ts`,
        subagent_type: 'oh-my-claude:deep',
        run_in_background: true,
      })),
    'the same question to many pages': () =>
      names.map((name) => ({
        tool: 'WebFetch',
        url: `https://docs.example.com/guide/${name}`,
        prompt: 'Quote every sentence that names a setting, with its default value.',
      })),
    'the evidence of a loop goal': (root) =>
      names.map((_, i) =>
        run(`${root}/scripts/ulw-loop.mjs" "s" recordEvidence '{"goalId":"G001","criterionId":"C00${i}"}'`),
      ),
    'issue after issue': (root) =>
      names.map((_, i) => run(`${root}/skills/github/scripts/github.mjs" issue view --repo a/b --number 12${i}`)),
    'waiting for what comes next': () => times(12, { tool: 'Poll' }),
    'a look after each scroll or key': () => [
      ...pages({ ...PAGE, action: 'scroll', scroll_direction: 'down', scroll_amount: 5 }, LOOK),
      ...pages({ ...PAGE, action: 'key', text: 'Tab' }, LOOK),
      ...pages({ tool: 'mcp__computer-use__scroll', coordinate: [4, 3], scroll_direction: 'down' }, LOOK),
      ...pages({ tool: 'mcp__computer-use__app_key', app: 'Notes', combo: 'down' }, LOOK),
    ],
  }
  for (const [name, calls] of Object.entries(work))
    test(`${name}`, async ($, on) => {
      const w = session(on, { [`.oh-my-claude/ulw-loop/${SESSION}/goals.json`]: OPEN_LOOP })
      const [, root = ''] = /node "(.*?)\/scripts\//.exec(await say($, w, 'go on', { turnId: 't' })) ?? []
      expect(root).not.toBe('')
      const made = calls(root)
      expect(await make($, made)).toEqual(quiet(made.length))
      expect(w.logs).toEqual([])
    })

  test('but not a click that does nothing', async ($, on) => {
    session(on)
    expect((await make($, times(3, { ...PAGE, action: 'left_click', coordinate: [9, 9] }))).at(-1)).toBe(IDENTICAL)
  })

  test('the same check at every wake-up, but not in the plugin’s own turns', async ($, on) => {
    const w = session(on)
    const wakeUps = [
      { kind: 'scheduled-trigger' },
      { kind: 'task-notification' },
      { kind: 'plugin', name: 'other' },
      { kind: 'peer' },
    ] as const
    const noticed: boolean[] = []
    for (const origin of wakeUps) {
      await say($, w, 'watch it')
      let isNoticed = false
      for (let i = 0; i < 4; i++) {
        await say($, w, 'check', { origin })
        isNoticed ||= (await make($, [STATUS]))[0] !== undefined
      }
      noticed.push(isNoticed)
    }
    expect(noticed).toEqual([false, false, true, true])
    // News that comes while the model works does not stop its loop.
    await say($, w, 'watch it')
    await make($, times(2, STATUS))
    await say($, w, 'done', { origin: { kind: 'task-notification' }, turnId: 't' })
    expect(await make($, [STATUS])).toEqual([IDENTICAL])
  })
})

test('an agent has a history of its own, and its run ends with the reason', async ($, on) => {
  const w = session(on)
  const its = { ...STATUS, agentId: 'a1' }
  // The main turn runs all the while.
  await request($)
  await make($, times(2, STATUS))
  const said = await make($, times(9, its))
  expect(said.slice(5)).toEqual([IDENTICAL, refused(1), refused(2), `${refused(3)} ${RECOVER}`])
  expect(await step($, 'its', 'a1')).toBe('')
  expect(await make($, [its])).toEqual([refused(4)])
  expect(await step($, 'its', 'a1')).toBe(HARD_STOP.replace('3', '4'))
  await end($, w, HARD_STOP, { agentId: 'a1' })
  // A message to it starts a new run.
  expect(await make($, [its])).toEqual([undefined])
  expect(w.aborted).toEqual([])
  expect(w.logs).toEqual([])
  expect(await make($, [STATUS])).toEqual([IDENTICAL])
})

test('disabled_components switches it off', async ($, on) => {
  const w = session(on, { [`${ROOT}/.oh-my-claude/settings.jsonc`]: '{"disabled_components":["loop-guard"]}' })
  await say($, w, 'go')
  expect(await make($, times(10, STATUS))).toEqual(quiet(10))
})
