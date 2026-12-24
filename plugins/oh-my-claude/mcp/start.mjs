// Starts a bundled program by name. The bundles fail while they load on an older Node, before their own code could
// say why, so this file does.
import { createInterface } from 'node:readline'

const [major, minor] = process.versions.node.split('.').map(Number)
const [name] = process.argv.splice(2, 1)

if (major > 22 || (major === 22 && minor >= 18)) await import(`./${name}.mjs`)
else {
  const message = `Oh My Claude needs Node.js 22.18 or newer. ${process.execPath} is ${process.version}.`
  console.error(message)
  if (process.argv.length > 2) process.exit(1)
  // For an MCP server, Claude Code shows the person an error answer, but only "Connection closed" when it exits.
  for await (const line of createInterface({ input: process.stdin })) {
    const { id } = JSON.parse(line)
    if (id !== undefined) console.log(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message } }))
  }
}
