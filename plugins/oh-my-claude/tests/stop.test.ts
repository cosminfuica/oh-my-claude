import type { AgentInfo, On, ToolCallInput, ToolCallResult } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'
import { stopReport } from '../hooks/stop'
import { command, end, request, ROOT, say, SESSION, world } from './world'

const OFF =
  "Automatic continuation is off for this session. Run /ulw-execute or /ulw-loop to switch it on again. A goal set with Claude Code's own /goal goes on until /goal clear."
const REFUSED = 'You may not stop this.'
const CRON = { id: 'cron', prompt: 'check the deploy' }

function tools(on: On, answers: Partial<Record<string, ToolCallResult>> = {}, jobs: object[] = [CRON]) {
  const stopped: string[] = []
  on('tool.call', (_$, e: ToolCallInput) => {
    const input: Record<string, unknown> = { ...e }
    if (e.tool === 'Bash') return { result: { backgroundTaskId: 'shell' } }
    if (e.tool === 'Monitor') return { result: { taskId: 'watch' } }
    if (e.tool === 'Workflow') return { result: { taskId: 'flow', workflowName: 'audit' } }
    if (e.tool === 'CronList') return { result: { jobs } }
    const id = String(input.task_id ?? input.id)
    stopped.push(id)
    return answers[id] ?? { result: {} }
  })
  return stopped
}
const run = ($: Engine) => command($, 'stop-all')
const start = async ($: Engine) => {
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'dev server', run_in_background: true })
  await $.tool.call({ tool: 'Monitor', command: 'tail -f x', description: 'errors', timeout_ms: 1 })
  await $.tool.call({ tool: 'Workflow', script: 'x' })
}
const agent = (id: string, more: Partial<AgentInfo> = {}): Partial<AgentInfo> => ({
  id,
  status: 'running',
  description: `look at ${id}`,
  ...more,
})

test('ends the goal and all that runs, names it, and starts no turn', async ($, on) => {
  const w = world(on)
  const stopped = tools(on)
  w.agents = [agent('a'), agent('done', { status: 'completed' }), agent('own', { spawnedBy: 'oh-my-claude' })]
  await start($)
  await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'ship it' })
  const { text, context } = await run($)
  expect(text).toBe(`Stopped 6 item(s):
- goal: goal "ship it"
- terminal: background shell "dev server", monitor "errors"
- agents: workflow "audit", agent "look at a"
- schedule: scheduled prompt "check the deploy"

${OFF}`)
  expect(context?.[0]).toContain('Start none of it again unless they ask.')
  expect(stopped).toEqual(['flow', 'a', 'shell', 'watch', 'cron'])
  expect(await end($, w)).toBe(undefined)
  await say($, w, 'hello')
  expect(await end($, w)).toBe(undefined)
  stopped.length = 0
  w.agents = []
  await run($)
  expect(stopped).toEqual(['cron'])
})

test('ends all that runs also when the disk takes no note of the paused plan', async ($, on) => {
  const file = '.oh-my-claude/boulder.json'
  on('fs.rename', { to: `${ROOT}/${file}` }, () => ({ deny: 'failed: ENOSPC' }))
  const work = { active_plan: 'p.md', plan_name: 'p', status: 'active', session_ids: [`claude:${SESSION}`] }
  world(on, { [file]: JSON.stringify({ schema_version: 2, active_work_id: 'p-1', works: { 'p-1': work } }) })
  const stopped = tools(on)
  await start($)
  const { text } = await run($)
  expect(text).toStartWith('Stopped 4 item(s):')
  expect(text).toMatch(/for this session\. The plan could not be paused: .*ENOSPC.*\. Run /)
  expect(stopped).toEqual(['flow', 'shell', 'watch', 'cron'])
})

for (const how of ['is still running after 120s. It was', 'was'])
  test(`ends MCP calls in the background, also one of the running turn: "${how} moved"`, async ($, on) => {
    world(on)
    const text = `MCP tool "slow/export" ${how} moved to the background as task new and keeps running. To stop it, use TaskStop with task_id "new". Note: it does not survive exiting this session.`
    const stopped: string[] = []
    on('tool.call', (_$, e) => {
      if (e.tool === 'mcp__slow__export') return { result: [{ type: 'text', text }], text }
      if (e.tool === 'TaskStop') stopped.push(String(e.task_id))
      return { result: {} }
    })
    const old = { id: 'old', type: 'MCP task', status: 'running', description: 'slow/import' }
    await $.classic.Stop({ stop_hook_active: false, background_tasks: [old] })
    await $.tool.call({ tool: 'mcp__slow__export' })
    expect((await run($)).text).toContain(
      'Stopped 2 item(s):\n- terminal: MCP task "slow/import", MCP task "slow/export"\n',
    )
    expect(stopped).toEqual(['old', 'new'])
  })

test('says what could not be stopped, and nothing of what had ended before', async ($, on) => {
  world(on)
  tools(on, {
    shell: { deny: REFUSED },
    watch: { result: {}, isError: true, text: '<tool_use_error>No task found with ID: watch</tool_use_error>' },
    cron: { deny: REFUSED },
  })
  await start($)
  expect((await run($)).text).toBe(`Stopped 1 item(s):
- agents: workflow "audit"
Could not stop 2 item(s):
- terminal: background shell "dev server": ${REFUSED}
- schedule: scheduled prompt "check the deploy": ${REFUSED}

${OFF}`)
  expect((await run($)).text).toContain(`Stopped nothing.
Could not stop 2 item(s):
- terminal: background shell "dev server": ${REFUSED}
`)
})

test('leaves a schedule that is stored for the project, and says so', async ($, on) => {
  world(on)
  const stopped = tools(on, {}, [{ ...CRON, durable: true }])
  expect((await run($)).text).toContain(
    '- schedule: scheduled prompt "check the deploy": it is stored for the project, so another session may own it',
  )
  expect(stopped).toEqual([])
})

test('ends the running turn first, and waits for it but not for the next one', async ($, on) => {
  const w = world(on)
  const order: string[] = []
  on('turn.start', (_$, { turnId }) => ({ turnId }))
  on('turn.abort', async (_$, { turnId }) => {
    order.push(`abort ${turnId}`)
    return { value: undefined }
  })
  on('tool.call', (_$, e) => {
    order.push(e.tool)
    return { result: {} }
  })
  await $.turn.start({ turnId: 't', text: 'go' })
  const answer = run($)
  await w.clock.settle()
  expect(order).toEqual(['abort t'])
  await end($, w, '', { reason: 'aborted', isAborted: true })
  await $.turn.start({ turnId: 'queued', text: 'and then' })
  await w.clock.advance(100)
  expect(order).toEqual(['abort t', 'CronList'])
  await answer
})

test('names the turn that it ended', async ($, on) => {
  const w = world(on)
  const jobs = [CRON]
  tools(on, { cron: { deny: REFUSED } }, jobs)
  on('turn.abort', async () => {
    await end($, w, '', { reason: 'aborted', isAborted: true })
    return { value: undefined }
  })
  await request($)
  expect((await run($)).text).toStartWith('Stopped the turn and nothing else.\nCould not stop 1 item(s):\n')
  await $.tool.call({ tool: 'mcp__oh-my-claude__create_goal', objective: 'ship it' })
  await request($)
  expect((await run($)).text).toStartWith('Stopped the turn and 1 item(s):\n- goal: goal "ship it"\n')
  jobs.pop()
  await request($)
  expect((await run($)).text).toStartWith('Stopped the turn. Nothing else was running.\n')
  expect((await run($)).text).toStartWith('Stopped: nothing was running.\n')
})

test('a command that answers late is waited for and stopped, one that does not answer is named', async ($, on) => {
  const w = world(on)
  const stopped: string[] = []
  let start = (_answer: ToolCallResult) => {}
  on('tool.call', (_$, e) => {
    if (e.tool === 'Bash') return new Promise<ToolCallResult>((resolve) => (start = resolve))
    if (e.tool === 'TaskStop') stopped.push(String(e.task_id))
    return { result: {} }
  })
  const call = $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'dev server' })
  await w.clock.settle()
  const first = run($)
  await w.clock.advance(15_000)
  expect((await first).text).toContain(`Stopped nothing.
Could not stop 1 item(s):
- terminal: background shell "dev server": it has not answered yet, run /stop-all again in a moment
`)
  const second = run($)
  await w.clock.advance(1000)
  start({ result: { backgroundTaskId: 'shell' } })
  await call
  await w.clock.advance(500)
  expect((await second).text).toContain('Stopped 1 item(s):\n- terminal: background shell "dev server"\n')
  expect(stopped).toEqual(['shell'])
})

test('the report of an agent that was stopped here starts no turn, any other one does', async ($, on) => {
  const w = world(on)
  tools(on)
  on('agent.report', (_$, { text }) => ({ text }))
  w.agents = [agent('a')]
  await run($)
  const report = (status: 'stopped' | 'completed', agentId = 'a') =>
    $.agent.report({ agentId, subagentType: 'fork', provider: { plugin: 'core', tier: 'core' }, status, text: 'x' })
  expect(await report('completed', 'b')).toEqual({ text: 'x' })
  expect(await report('stopped')).toEqual({ consumed: 'the session was stopped' })
  expect(await report('stopped')).toEqual({ text: 'x' })
})

test('the tool does the same, for the main conversation only', async ($, on) => {
  world(on)
  const stopped = tools(on)
  await start($)
  const call = (more: object) => $.tool.call({ tool: 'mcp__oh-my-claude__stop_session', ...more })
  expect((await call({ agentId: 'a' })).deny).toContain('Only the main conversation can stop the session.')
  expect(stopped).toEqual([])
  expect((await call({})).result).toContain('Stopped 4 item(s):\n- terminal: background shell "dev server"')
})

test('the report with nothing in it, and a long name', () => {
  const owner = { name: 'terminal', stopped: [], failed: [] }
  expect(stopReport([owner])).toBe('Stopped: nothing was running.')
  expect(stopReport([{ ...owner, failed: [{ kind: 'monitor', label: 'x', reason: 'no' }] }])).toBe(
    'Stopped nothing.\nCould not stop 1 item(s):\n- terminal: monitor "x": no',
  )
  expect(stopReport([{ ...owner, stopped: [{ kind: 'monitor', label: `a\n${'b'.repeat(70)}` }] }])).toBe(
    `Stopped 1 item(s):\n- terminal: monitor "a ${'b'.repeat(55)}..."`,
  )
})
