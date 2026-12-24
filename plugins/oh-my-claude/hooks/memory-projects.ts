import type { EngineInterface } from 'claude-code'
import { folderName, pathInside, projectsFolder, readNotes } from './memory-store'

const MAX_NOTES = 30

export function renderProject(folder: string, memory: string, notes: readonly { path: string; description: string }[]): string {
  return [
    `\n[Project memory: ${folder}]`,
    'This project keeps its own memory from earlier sessions. Consult it actively: read any note below that bears on the work before relying on assumptions.',
    `Notes live under ${memory}; open one with the Read tool at that directory plus the path shown.`,
    ...notes.slice(0, MAX_NOTES).map(({ path, description }) => `- ${path}: ${description}`),
    ...(notes.length > MAX_NOTES ? [`- +${notes.length - MAX_NOTES} more`] : []),
  ].join('\n')
}

let told = { session: '', folders: new Set<string>() }

/** Lets the notes of nested projects be told again, because a compaction has removed them from the conversation. */
export function forgetProjects(): void {
  told = { session: '', folders: new Set() }
}

/**
 * The notes of the nested project that holds `path`, once per session. `CLAUDE.md` files of nested folders are Claude
 * Code's own to load.
 */
export async function projectNotes($: EngineInterface, own: string, path: string): Promise<string[]> {
  const session = await $.session.id()
  if (told.session !== session) told = { session, folders: new Set() }
  const root = await $.session.root()
  const parts = ((await pathInside($, root, path)) ?? '').split('/').slice(0, -1)
  const projects = await projectsFolder($)
  for (let depth = parts.length; depth > 0; depth -= 1) {
    const folder = `${root}/${parts.slice(0, depth).join('/')}`
    if (told.folders.has(folder)) return []
    const memory = `${projects}/${folderName(folder)}/memory`
    const notes = memory === own ? [] : await readNotes($, memory)
    if (notes.length === 0) continue
    told.folders.add(folder)
    return [renderProject(folder, memory, notes)]
  }
  return []
}
