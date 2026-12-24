#!/usr/bin/env node
// The ulw-loop program: node ulw-loop.mjs <session id> <operation> ['<json>' | -]
// `-` reads the JSON from standard input. Prints upstream's answer as one JSON value, exit code 1 when refused.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createAgentToolkit, ULW_LOOP_MANIFEST } from './ulw-loop-engine.mjs'

const [session = '', name = 'help', json = '{}'] = process.argv.slice(2)
const spec = ULW_LOOP_MANIFEST.operations.find((one) => one.name === name || one.method === name)
const operation = spec?.name ?? name

function refuse(code, message) {
  throw Object.assign(new Error(message), { code })
}

/** The folder that holds this session's loop: this one, one above it, or the checkout a git worktree belongs to. */
function projectRoot() {
  const holder = (folder) => {
    if (existsSync(join(folder, '.oh-my-claude/ulw-loop', session, 'goals.json'))) return folder
    return dirname(folder) === folder ? undefined : holder(dirname(folder))
  }
  const checkout = () => {
    const ask = ['rev-parse', '--path-format=absolute', '--git-common-dir']
    try {
      return holder(dirname(execFileSync('git', ask, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()))
    } catch {
      return undefined // Not a git repository, or no git.
    }
  }
  return holder(process.cwd()) ?? checkout() ?? process.cwd()
}

function readArgs() {
  let args
  try {
    args = JSON.parse(json === '-' ? readFileSync(0, 'utf8') : json)
  } catch (error) {
    refuse('ULW_LOOP_JSON_INPUT_INVALID', `Invalid JSON input: ${error.message}`)
  }
  if (typeof args !== 'object' || args === null || Array.isArray(args))
    refuse('ULW_LOOP_JSON_INPUT_INVALID', 'Invalid JSON input: expected an object')
  // The engine wants JSON inside JSON for these. A plain object is what a caller naturally sends.
  for (const [field, value] of Object.entries(args))
    if (field.endsWith('Json') && typeof value === 'object') args[field] = JSON.stringify(value)
  return args
}

const CHOICE_CODES = {
  'create-goals': 'ULW_LOOP_CODEX_GOAL_MODE_INVALID',
  checkpoint: 'ULW_LOOP_STATUS_INVALID',
  'record-evidence': 'ULW_LOOP_CRITERION_STATUS_INVALID',
}

/** Upstream's callers are typed. A command line is not, and the engine would store a wrong status or mode as it is. */
function checkArgs(args) {
  const fields = Object.keys(spec.args)
  const unknown = Object.keys(args).find((field) => !fields.includes(field))
  if (unknown) refuse('ULW_LOOP_ARGUMENT_INVALID', `Unknown field ${unknown}; expected ${fields.join(', ') || 'none'}.`)
  for (const [field, type] of Object.entries(spec.args)) {
    const [, kind, optional] = /^(.*?)(\?(?: \(.*\))?)?$/.exec(type)
    const value = args[field]
    if (value === undefined) {
      if (optional === undefined && args.printTemplate !== true)
        refuse('ULW_LOOP_ARGUMENT_MISSING', `Missing ${field}.`)
    } else if (kind.startsWith('"')) {
      const choices = kind.split(' | ').map((one) => JSON.parse(one))
      if (!choices.includes(value))
        refuse(CHOICE_CODES[operation], `Invalid ${field}; expected one of ${choices.join(', ')}.`)
    } else if (kind.endsWith('[]') ? !Array.isArray(value) : typeof value !== kind.replace('true', 'boolean'))
      refuse('ULW_LOOP_ARGUMENT_INVALID', `Invalid ${field}; expected ${kind}.`)
  }
}

async function run() {
  if (operation === 'help') {
    const usage = {
      command: `node "${process.argv[1]}" "<session id>" <operation> '<json>'`,
      stdin: `write - in place of '<json>' to read it from standard input`,
    }
    return { ok: true, operation, result: { ...ULW_LOOP_MANIFEST, usage }, nextActions: [] }
  }
  const cwd = projectRoot()
  const toolkit = createAgentToolkit({ cwd, sessionId: session, surface: 'omo-senpi' })
  const args = readArgs()
  // The engine answers a wrong steering proposal itself, and writes the rejection to the ledger.
  if (spec && operation !== 'steer') checkArgs(args)
  const answer = await toolkit.dispatch({ operation, args })
  if (answer.ok && operation === 'status') answer.result.binding = { cwd, sessionId: session }
  return answer
}

const answer = await run().catch(({ code = 'ULW_LOOP_ERROR', message }) => ({
  ok: false,
  operation,
  error: { code, message },
}))
console.log(JSON.stringify(answer))
process.exitCode = answer.ok ? 0 : 1
