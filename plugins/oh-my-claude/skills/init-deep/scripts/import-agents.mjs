// Usage: import-agents.mjs <local|committed> <AGENTS.md path>...
// Claude Code loads an AGENTS.md by itself only while no CLAUDE.md or CLAUDE.local.md sits beside it or above it.
// Where one does, this adds a file that imports it. A file that exists is never changed, only named.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'

const [mode, ...files] = process.argv.slice(2)
if (!['local', 'committed'].includes(mode) || files.length === 0) {
  console.error('usage: import-agents.mjs <local|committed> <AGENTS.md path>...')
  process.exit(1)
}

// The person's own ~/.claude/CLAUDE.md does not keep a project's AGENTS.md from loading.
const memoryFiles = (dir) =>
  ['CLAUDE.md', 'CLAUDE.local.md', ...(dir === homedir() ? [] : ['.claude/CLAUDE.md'])]
    .map((name) => join(dir, name))
    .filter((path) => existsSync(path))

const hidden = (dir) => memoryFiles(dir).length > 0 || (dirname(dir) !== dir && hidden(dirname(dir)))

for (const file of files.map((path) => resolve(path))) {
  const dir = dirname(file)
  const loads = (path) =>
    realpathSync(path) === realpathSync(file) || /(^|\s)@(\.\.?\/)?AGENTS\.md\b/m.test(readFileSync(path, 'utf8'))
  if (!hidden(dir) || memoryFiles(dir).some(loads)) continue
  const target = join(dir, mode === 'local' ? 'CLAUDE.local.md' : 'CLAUDE.md')
  const name = relative(process.cwd(), target)
  if (existsSync(target)) console.log(`add the line @AGENTS.md to ${name}`)
  else {
    writeFileSync(target, '@AGENTS.md\n')
    console.log(`created ${name}`)
  }
}
