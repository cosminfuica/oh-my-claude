// Stands in for the Anthropic API, so a verification run needs no login, costs nothing and repeats exactly.
// The main conversation and the agents each take one step from their own script per request. Requests without tools,
// such as the one for a title, get a short fixed answer.
// Started by lab.mjs. usage: node model.mjs <port file> <request log>
import { appendFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'

const [portFile, log] = process.argv.slice(2)
/** Steps not yet taken: { say } or { call, input }. With `hold: true` it answers only once released. `tokens` is what the
 * request is said to have had. */
const steps = { main: [], agent: [] }
const held = { main: [], agent: [] }
let count = 0

const textOf = (content) =>
  typeof content === 'string' ? content : (content ?? []).flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')

function* events(model, { say, call, input = {}, tokens = 10 }) {
  const id = `lab_${++count}`
  const usage = { input_tokens: tokens, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
  const message = { id: `msg_${id}`, type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage }
  yield { type: 'message_start', message }
  const block = call ? { type: 'tool_use', id: `toolu_${id}`, name: call, input: {} } : { type: 'text', text: '' }
  yield { type: 'content_block_start', index: 0, content_block: block }
  const delta = call ? { type: 'input_json_delta', partial_json: JSON.stringify(input) } : { type: 'text_delta', text: say }
  yield { type: 'content_block_delta', index: 0, delta }
  yield { type: 'content_block_stop', index: 0 }
  yield { type: 'message_delta', delta: { stop_reason: call ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }
  yield { type: 'message_stop' }
}

function answer(res, body, step) {
  const all = [...events(body.model, step)]
  if (body.stream) {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const event of all) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    return res.end()
  }
  const content = step.call ? [{ type: 'tool_use', id: `toolu_lab_${count}`, name: step.call, input: step.input ?? {} }] : [{ type: 'text', text: step.say }]
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ...all[0].message, content, stop_reason: step.call ? 'tool_use' : 'end_turn' }))
}

const server = createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const { pathname } = new URL(req.url, 'http://lab')
  const json = (value) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(value))
  }
  const [, lab, action, whose = 'main'] = pathname.split('/')
  if (lab === 'lab' && action === 'steps') return json({ waiting: steps[whose].push(...JSON.parse(raw)) })
  if (lab === 'lab' && action === 'release') return json({ released: held[whose].splice(0).map((go) => go()).length })
  if (lab === 'lab') return json({ steps, held: { main: held.main.length, agent: held.agent.length } })
  if (pathname.endsWith('/count_tokens')) return json({ input_tokens: 10 })
  if (req.method !== 'POST' || !pathname.endsWith('/v1/messages')) return json({})
  const body = JSON.parse(raw)
  // Only the main conversation is offered the tool that asks the person.
  const names = (body.tools ?? []).map(({ name }) => name)
  const who = names.includes('AskUserQuestion') ? 'main' : names.length > 0 ? 'agent' : 'other'
  const step = steps[who]?.shift() ?? { say: 'Done.' }
  // All that came since the model's last answer: Claude Code spreads a prompt and what hooks add to it over several messages.
  const news = body.messages.slice(body.messages.findLastIndex(({ role }) => role === 'assistant') + 1)
  const results = news.flatMap(({ content }) => (Array.isArray(content) ? content : [])).filter(({ type }) => type === 'tool_result')
  const last = news.map(({ content }) => textOf(content)).filter(Boolean).join('\n')
  const record = { at: Date.now(), who, model: body.model, last, results: results.map(({ content }) => textOf(content)), step }
  appendFileSync(log, `${JSON.stringify(record)}\n`)
  if (!step.hold) return answer(res, body, step)
  held[who].push(() => answer(res, body, step))
})
server.listen(0, '127.0.0.1', () => writeFileSync(portFile, String(server.address().port)))
