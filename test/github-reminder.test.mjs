import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'esbuild'

const plugin = fileURLToPath(new URL('../plugins/oh-my-claude/', import.meta.url))
const program = `${plugin}skills/github/scripts/github.mjs`

test('every command the reminder names exists in the github program, with its flags', async () => {
  const bundle = await build({ entryPoints: [`${plugin}hooks/github.ts`], bundle: true, format: 'esm', write: false })
  const { PROGRAM_COMMANDS } = await import(`data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`)
  await Promise.all(
    Object.values(PROGRAM_COMMANDS).map(async (command) => {
      const words = command.split(' ')
      const { stdout } = await promisify(execFile)(process.execPath, [program, ...words.slice(0, 2), '--help'])
      assert.ok(stdout.startsWith(`github ${words[0]} ${words[1]}:`), command)
      const required = [...stdout.matchAll(/^ {2}(--[\w-]+) .*\(required\)/gm)].map(([, flag]) => flag)
      const named = words.filter((word) => word.startsWith('--'))
      for (const flag of named) assert.match(stdout, new RegExp(`^ {2}${flag} `, 'm'), `${command}: ${flag}`)
      assert.deepEqual(
        required.filter((flag) => !named.includes(flag)),
        [],
        `${command}: missing required flags`,
      )
    }),
  )
})
