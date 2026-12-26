import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadWorkflow } from './workflow.mjs'

const runDag = await loadWorkflow('run-dag')
const node = (id, dependsOn, more) => ({ id, category: 'quick', prompt: `TASK: ${id}. STOP WHEN: done.`, dependsOn, ...more })
const graph = (...nodes) => ({ key: 'k', name: 'N', nodes })
const states = (result) => Object.fromEntries(Object.entries(result.nodes).map(([id, { state }]) => [id, state]))

function fakeAgent(answers = {}) {
  const events = []
  const calls = {}
  const agent = async (prompt, options) => {
    const id = /TASK: ([\w-]+)/.exec(prompt)[1]
    calls[id] = { prompt, options }
    events.push(`${id}+`)
    const { after, text = `${id} said`, error } = answers[id] ?? {}
    do await new Promise((resolve) => setTimeout(resolve, 1))
    while (after && !events.includes(after))
    events.push(`${id}-`)
    if (error) throw new Error(error)
    return text
  }
  return { agent, events, calls }
}

test('a node starts when its own dependencies are done, not when a whole wave is', { timeout: 5000 }, async () => {
  const { agent, events, calls } = fakeAgent({ slow: { after: 'd-' }, b: { after: 'c+' }, c: { after: 'b+' } })
  const result = await runDag({ definition: graph(node('a'), node('slow'), node('b', ['a']), node('c', ['a']), node('d', ['b', 'c'])) }, agent)
  assert.equal(result.status, 'completed')
  assert.equal(result.summary, 'DAG "N" completed: 5 completed, 0 failed, 0 skipped (5 total).')
  assert.ok(events.indexOf('a-') < events.indexOf('b+'))
  assert.ok(events.indexOf('b-') < events.indexOf('d+'))
  assert.ok(events.indexOf('c-') < events.indexOf('d+'))
  assert.deepEqual(['a', 'b', 'd'].map((id) => calls[id].options.phase), ['Wave 1', 'Wave 2', 'Wave 3'])
})

test('nodes run on the plugin agent of their category, with their skills and what their dependencies said', async () => {
  const { agent, calls } = fakeAgent({ a: { text: 'x'.repeat(2500) } })
  const result = await runDag(
    {
      definition: graph(
        node('a', undefined, { label: 'First' }),
        node('b', ['a'], { load_skills: ['oh-my-claude:git', 'mine'], isolation: 'worktree' }),
        node('c', undefined, { category: undefined, subagent_type: 'oh-my-claude:explore', load_skills: 'git' }),
        node('d', undefined, { category: undefined, subagent_type: 'my-agent', model: 'opus' }),
        node('e', undefined, { category: 'oh-my-claude:deep' }),
        node('f', undefined, { category: undefined, subagent_type: 'oh-my-claude:release' }),
        node('review', ['a'], { category: undefined, subagent_type: 'plan-reviewer' }),
      ),
    },
    agent,
  )
  assert.deepEqual(calls.a.options, { label: 'First', phase: 'Wave 1', agentType: 'oh-my-claude:quick' })
  assert.equal(calls.a.prompt, 'TASK: a. STOP WHEN: done.')
  // The skills stand first, where the plugin looks for them, and the task last, so that nothing a dependency said can
  // follow it.
  assert.match(
    calls.b.prompt,
    /^First invoke the Skill tool with `oh-my-claude:git`, then `mine`\.\n\n<dependency-results>[\s\S]*\[a\] \(first 2000 of 2500 characters\)\nx{2000}\n<\/dependency-results>\n\nTASK: b\. STOP WHEN: done\.$/,
  )
  assert.equal(calls.b.options.isolation, 'worktree')
  assert.deepEqual(
    [calls.c, calls.e, calls.f].map(({ options }) => options.agentType),
    ['oh-my-claude:explore', 'oh-my-claude:deep', 'oh-my-claude:release'],
  )
  assert.match(calls.c.prompt, /^First invoke the Skill tool with `git`\.\n\nTASK: c\./)
  assert.deepEqual([calls.d.options.agentType, calls.d.options.model], ['my-agent', 'opus'])
  assert.equal(calls.review.prompt, 'TASK: review. STOP WHEN: done.')
  assert.deepEqual([result.nodes.a.output.length, result.nodes.a.outputChars], [2000, 2500])
  const whole = await runDag({ definition: graph(node('a')), preview: 1e6 }, agent)
  assert.equal(whole.nodes.a.output.length, 2500)
})

test('a failure skips everything behind it and nothing else, and a retry runs only what is not done', async () => {
  const definition = graph(node('a'), node('b', ['a']), node('c', ['b']), node('d'), node('e', ['d']))
  const first = await runDag({ definition }, fakeAgent({ a: { error: 'boom' }, e: { text: null } }).agent)
  assert.deepEqual(states(first), { a: 'failed', b: 'skipped', c: 'skipped', d: 'completed', e: 'failed' })
  assert.equal(first.summary, 'DAG "N" failed: 1 completed, 2 failed, 2 skipped (5 total). First failure at a: boom')
  assert.match(first.directive, /^DAG SUBAGENT COMPLETION - TREAT AS FALSE UNTIL YOU PROVE IT\./)

  for (const completed of [first.nodes, { d: { output: 'd said' } }, JSON.stringify(first.nodes)]) {
    const { agent, events, calls } = fakeAgent()
    const second = await runDag({ definition, completed }, agent)
    assert.deepEqual(events.filter((event) => event.endsWith('+')).sort(), ['a+', 'b+', 'c+', 'e+'])
    assert.deepEqual([second.status, second.nodes.d.reused], ['completed', true])
    assert.match(calls.e.prompt, /\[d\]\nd said/)
  }
  const { agent, events } = fakeAgent()
  await runDag({ definition, completed: ['d'] }, agent)
  assert.ok(!events.includes('d+'))
})

test('an amended node runs again with everything behind it, and an edit to its skills or label does not count', async () => {
  const before = graph(node('a'), node('b', ['a']), node('c', ['b']), node('d'))
  const { nodes: completed } = await runDag({ definition: before }, fakeAgent().agent)
  const started = async (definition) => {
    const { agent, events } = fakeAgent()
    await runDag({ definition, completed }, agent)
    return events.filter((event) => event.endsWith('+')).sort()
  }
  assert.deepEqual(await started(before), [])
  const edited = { prompt: 'TASK: b again. STOP WHEN: done.' }
  assert.deepEqual(await started(graph(node('a'), node('b', ['a'], edited), node('c', ['b']), node('d'), node('new'))), ['b+', 'c+', 'new+'])
  assert.deepEqual(await started(graph(node('a', [], { load_skills: ['git'], label: 'x' }), node('b', ['a']), node('c', ['b']), node('d'))), [])
})

test('a node named like an object property is no special case', async () => {
  const { agent, events } = fakeAgent()
  const result = await runDag({ definition: graph(node('constructor'), node('toString', ['constructor'])) }, agent)
  assert.deepEqual(events, ['constructor+', 'constructor-', 'toString+', 'toString-'])
  assert.equal(result.status, 'completed')
})

test('five agents of one lane run at a time, another lane does not wait for them', async () => {
  let running = 0
  let most = 0
  const order = []
  const agent = async (prompt, { agentType }) => {
    order.push(agentType)
    if (agentType === 'oh-my-claude:deep') return 'ok'
    most = Math.max(most, ++running)
    await new Promise((resolve) => setTimeout(resolve, 5))
    running--
    return 'ok'
  }
  const quick = Array.from({ length: 12 }, (_, at) => node(`q${at}`))
  const result = await runDag({ definition: graph(...quick, node('d', [], { category: 'deep' })) }, agent)
  assert.deepEqual([result.status, most, order.indexOf('oh-my-claude:deep')], ['completed', 5, 5])
})

test('a bad definition is refused with every reason and starts nothing', async () => {
  const refused = async (definition) => {
    const { agent, events } = fakeAgent()
    const result = await runDag({ definition }, agent)
    assert.deepEqual([result.status, events], ['invalid_definition', []])
    return result.errors.join('\n')
  }
  assert.match(await refused(undefined), /needs a key, a name and a list of nodes/)
  assert.equal(await refused(graph()), 'empty_graph: dag has no nodes; a run needs at least one node')
  assert.equal(await refused(graph(node('a', ['c']), node('b', ['a']), node('c', ['b']), node('d', ['c']))), 'cycle: dependency cycle detected: a -> b -> c -> a')
  assert.equal(
    await refused(graph(node('a', ['a', 'x']), node('a'), node('b/c'))),
    [
      'invalid_node_id: node id "b/c" must not be empty, "." or "..", and must not contain "/", "\\", ":" or a NUL byte',
      'duplicate_node_id: duplicate node id "a"',
      'self_dependency: node "a" depends on itself',
      'unknown_dependency: node "a" depends on unknown node "x"',
    ].join('\n'),
  )
  assert.equal(
    await refused(graph(...Array.from({ length: 65 }, (_, at) => node(`n${at}`)))),
    'node_count_exceeded: dag has 65 nodes, exceeding max_nodes_per_run 64',
  )
  assert.equal(
    await refused(graph(node('a', [], { prompt: '\u{1F600}'.repeat(65537) }))),
    'prompt_bytes_exceeded: node "a" prompt is 262148 bytes, exceeding max_prompt_bytes 262144',
  )
  const targets = await refused(
    graph(
      node('a', [], { subagent_type: 'explore' }),
      node('b', [], { category: undefined }),
      node('c', [], { category: 'ultrabrain' }),
      node('d', [], { model: 'opus' }),
      node('e', [], { category: undefined, subagent_type: 'plan-reviewer', model: 'opus' }),
      node('f', [], { prompt: ' ' }),
    ),
  )
  assert.deepEqual(targets.match(/both_targets|no_target|Category "ultrabrain" not found|category_with_model|agent_with_model|prompt is required/g), [
    'both_targets',
    'no_target',
    'Category "ultrabrain" not found',
    'category_with_model',
    'agent_with_model',
    'prompt is required',
  ])
})

test('advice about the prompt contract is returned and logged, and the run still starts', async () => {
  const logged = []
  const result = await runDag({ definition: graph(node('a', [], { prompt: 'TASK: a' }), node('b')) }, fakeAgent().agent, (line) => logged.push(line))
  assert.equal(result.status, 'completed')
  assert.deepEqual(result.warnings, [
    'node "a": prompt is missing a STOP WHEN condition from the mass-ulw node prompt contract',
    'run has 2 nodes but no verification node; a graph that produces work ends with a verification wave (mass-ulw planning reference)',
  ])
  assert.deepEqual(logged.slice(0, 2), result.warnings)
  const checked = await runDag({ definition: graph(node('a'), node('verify-a', ['a'])) }, fakeAgent().agent)
  assert.deepEqual(checked.warnings, [])
})
