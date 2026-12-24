#!/usr/bin/env node
// Prints a stored graph definition, ready to run: load-dag.mjs <name> [--suffix <text>]
import { readFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { parseArgs } from 'node:util'

async function main() {
  const { values, positionals } = parseArgs({ options: { suffix: { type: 'string' } }, allowPositionals: true })
  const [name = ''] = positionals
  if (positionals.length !== 1 || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name))
    throw new Error(`invalid definition name "${positionals.join(' ')}" (letters, digits, dot, dash, underscore).`)

  const { OH_MY_CLAUDE_DAG_LIBRARY = '', CLAUDE_CONFIG_DIR, HOME, USERPROFILE } = process.env
  const dirs = [
    ...OH_MY_CLAUDE_DAG_LIBRARY.split(delimiter).filter(Boolean),
    join(process.cwd(), '.oh-my-claude', 'dags'),
    join(CLAUDE_CONFIG_DIR ?? join(HOME ?? USERPROFILE ?? '', '.claude'), 'oh-my-claude', 'dags'),
  ]
  let text
  for (const dir of dirs) text ??= await readFile(join(dir, `${name}.json`), 'utf8').catch(() => undefined)
  if (text === undefined) throw new Error(`definition "${name}" not found. Searched: ${dirs.join(', ')}`)

  const definition = JSON.parse(text)
  if (typeof definition.key !== 'string' || definition.key === '')
    throw new Error(`definition "${name}" needs a non-empty string key (the base key).`)
  if (!Array.isArray(definition.nodes) || definition.nodes.length === 0)
    throw new Error(`definition "${name}" needs a non-empty nodes array.`)

  const datetime = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
  const suffix = values.suffix ?? datetime
  const key = suffix === '' ? definition.key : `${definition.key}-${suffix}`
  const fill = (_, value) =>
    typeof value === 'string'
      ? value
          .replaceAll('{{key}}', () => key)
          .replaceAll('{{date}}', datetime.slice(0, 8))
          .replaceAll('{{datetime}}', datetime)
      : value
  console.log(JSON.stringify({ ...JSON.parse(JSON.stringify(definition, fill)), key }, null, 2))
}

main().catch((error) => {
  console.error(`dag library: ${error.message}`)
  process.exitCode = 1
})
