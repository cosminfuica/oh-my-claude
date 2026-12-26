import type { EngineInterface, ToolCallResult } from 'claude-code'

/** A tool call that ran, as opposed to one that was refused. */
export type ToolAnswer = Extract<ToolCallResult, { deny?: undefined }>

/** The project folder that holds plans, notes, loop state and evidence. */
export const STATE_DIR = '.oh-my-claude'

export const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** True for a prompt a person sent, false for notifications, peers, schedules and this plugin. */
export const isHuman = ({ kind }: { readonly kind: string }): boolean =>
  kind === 'composer' || kind === 'bridge' || kind === 'sdk'

/** Whether the prompt box holds a message again. Claude Code puts it there trimmed, on lines of its own above the draft. */
export const isBackIn = (box: string, message: string): boolean =>
  message.trim() !== '' && `\n${box.trim()}\n`.includes(`\n${message.trim()}\n`)

export async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Whether a value is an object with keys, as opposed to a list. */
export const isTree = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The share of letter pairs that two texts have in common, from 0 to 1 (Sørensen-Dice). */
export function likeness(a: string, b: string): number {
  const left = new Map<string, number>()
  for (let i = 0; i < a.length - 1; i++) left.set(a.slice(i, i + 2), (left.get(a.slice(i, i + 2)) ?? 0) + 1)
  let shared = 0
  for (let i = 0; i < b.length - 1; i++) {
    const count = left.get(b.slice(i, i + 2)) ?? 0
    if (count === 0) continue
    left.set(b.slice(i, i + 2), count - 1)
    shared++
  }
  return (2 * shared) / (a.length + b.length - 2)
}

/** Reads a file, or answers undefined when it is missing or unreadable. */
export async function readText($: EngineInterface, path: string): Promise<string | undefined> {
  return $.fs.read(path).catch(() => undefined)
}

/** The text of a file, or undefined when there is none. Throws when it is there but unreadable, so nobody writes over it. */
export async function textIfThere($: EngineInterface, path: string): Promise<string | undefined> {
  try {
    return await $.fs.read(path)
  } catch (error) {
    // A link that leads nowhere, for example to a disk that is not mounted, has the kind `other`, also when it is the folder.
    const folder = path.slice(0, path.lastIndexOf('/'))
    const [file, above] = await Promise.all(
      [path, folder].map((one) => $.fs.stat(one).then(({ kind }): string => kind, errorText)),
    )
    if (!file?.endsWith('ENOENT') || above === 'other') throw error
    return undefined
  }
}

export async function claudeFolder($: EngineInterface): Promise<string> {
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? '~'
  return (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${home}/.claude`
}

/** The instructions of the skill in a folder, as the Skill tool would load them. */
export async function skillText($: EngineInterface, folder: string): Promise<string> {
  const text = await $.fs.read(`${folder}/SKILL.md`)
  return text
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replaceAll('${CLAUDE_SKILL_DIR}', folder)
    .replaceAll('${CLAUDE_PLUGIN_ROOT}', $.plugin.root)
    .replaceAll('${CLAUDE_SESSION_ID}', await $.session.id())
    .trim()
}
