import { readFile } from 'node:fs/promises'

const AsyncFunction = (async () => {}).constructor

/** Loads a plugin workflow the way Claude Code runs it: the body with `args`, `agent` and the rest as globals. */
export async function loadWorkflow(name) {
  const url = new URL(`../plugins/oh-my-claude/workflows/${name}.js`, import.meta.url)
  const body = (await readFile(url, 'utf8')).replace(/^export const meta/, 'const meta')
  const script = new AsyncFunction('args', 'agent', 'parallel', 'pipeline', 'phase', 'log', body)
  const parallel = (thunks) => Promise.all(thunks.map((thunk) => thunk().catch(() => null)))
  const unused = () => {
    throw new Error('not used by these workflows')
  }
  return (args, agent, log = () => {}) => script(args, agent, parallel, unused, () => {}, log)
}
