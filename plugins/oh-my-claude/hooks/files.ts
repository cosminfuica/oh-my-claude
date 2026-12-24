import type { CommandRunInput, CommandRunResult, CommandSpec, EngineInterface, SessionMessage } from 'claude-code'

export const FILES_COMMANDS: readonly CommandSpec[] = [
  { name: 'files', description: 'Show files read/written/edited in this session' },
]

const COMPACTED = { plugin: 'oh-my-claude', key: 'files_compacted' } as const
const LETTERS: Record<string, string> = { Read: 'R', Write: 'W', Edit: 'E', NotebookEdit: 'E' }

/** The files that answered calls name, on top of the `known` ones, each with its letters. The newest is last. */
function filesOf(messages: readonly SessionMessage[], known: Record<string, string> = {}): Map<string, string> {
  const files = new Map(Object.entries(known))
  for (const { tool, input, text } of messages.flatMap(({ toolUses }) => toolUses)) {
    const letter = LETTERS[tool]
    const path = input.file_path ?? input.notebook_path
    if (letter === undefined || typeof path !== 'string' || text === undefined) continue
    const letters = files.get(path) ?? ''
    files.delete(path)
    files.set(path, letters.includes(letter) ? letters : letters + letter)
  }
  return files
}

/** Keeps the files of the messages that a compaction takes away. */
export async function filesCompacted($: EngineInterface, messages: readonly SessionMessage[]): Promise<void> {
  const files = filesOf(messages, (await $.state.get(COMPACTED)).value)
  await $.state.set(COMPACTED, Object.fromEntries(files), { lasts: 'transcript' })
}

/** Every file of the main conversation once, newest first, with R, W and E for read, written and edited. */
export async function sessionFiles($: EngineInterface): Promise<[path: string, letters: string][]> {
  const messages = await $.session.messages()
  return [...filesOf('deny' in messages ? [] : messages, (await $.state.get(COMPACTED)).value)].reverse()
}

export async function filesCommand($: EngineInterface, _e: CommandRunInput): Promise<CommandRunResult> {
  const lines = (await sessionFiles($)).map(
    ([path, letters]) => `${['R', 'W', 'E'].filter((one) => letters.includes(one)).join('')} ${path}`,
  )
  return { text: lines.join('\n') || 'No files read/written/edited in this session', isTextDisplayOnly: true }
}
