import type { EngineInterface, PromptSubmitInput, ToolCallInput } from 'claude-code'
import type { Config } from './config'
import { stripQuotedRegions, wordPattern } from './mask'
import { skillPointers } from './pointers'
import { isHuman, skillText, type ToolAnswer } from './shared'

const ARMED = { plugin: 'oh-my-claude', key: 'ultrawork_armed' } as const
const REMINDED = { plugin: 'oh-my-claude', key: 'ultrawork_fanout_reminded' } as const
const NOTEPAD = { plugin: 'oh-my-claude', key: 'ultrawork_notepad' } as const

const KEYWORD = wordPattern('(?:ultrawork|ulw)')

const REMINDER =
  '<omo-ultrawork-reminder>ultrawork mode is already armed for this session - the ultrawork directive above remains binding; re-read it and continue. If the directive is no longer in your context, invoke the oh-my-claude:ultrawork skill.</omo-ultrawork-reminder>'

/**
 * `ulw plan ...` asks for a plan. Without this a small model takes it for ultrawork alone and changes the code.
 * mass-ulw has no end of its own: it only says how ultrawork hands out the work.
 */
function skillFirst(pointers: readonly string[]): string {
  const [name] = pointers.flatMap((text) => /^<omo-(ulw-[a-z]+)-/.exec(text)?.[1] ?? [])
  if (name === undefined) return ''
  const only = name === 'ulw-plan' ? ' It asks for a plan file and for no other change.' : ''
  return ` The same prompt also names ${name}. When the user asks to run it, your first tool call loads \`oh-my-claude:${name}\` with the Skill tool, before the notepad, the goal and the todos. Its steps, its deliverable and its end replace those of ultrawork mode.${only}`
}

const FANOUT_REMINDER = `ultrawork mode is active and this session just started its todo list. Before working any todo:
1. SIZE the work: weigh the todo count, each task's scope, and the total effort.
2. COMPUTE the fan-out decision: delegate to parallel subagents only when the parallelism gain beats spawn and coordination overhead - independent parts with disjoint write scopes fan out, interdependent or trivial parts do not.
3. TELL the user the decision either way: which parts route to which agents and why fan-out pays off, or why you are working directly. Never delegate silently and never grind through a fan-out-shaped task silently.
4. KEEP the todo list fresh: mark start/done the instant each task transitions, append newly discovered steps the moment they surface, drop abandoned ones. A stale todo list is a defect.`

/** The directive's own command. Only its output names this session's notepad: any other output may name another's. */
const NOTEPAD_CREATION = /\bmktemp\b[^\n]*\bulw-/
/** GNU mktemp fills the X's in place; the macOS one keeps them and adds a suffix. */
const NOTEPAD_PATH =
  /(?:[A-Za-z]:)?[\\/](?:[^\s'"`<>|;,()\\/]+[\\/])*ulw-\d{8}-\d{6}\.[A-Za-z0-9]+\.md(?:\.[A-Za-z0-9]+)?(?![^\s'"`<>|;,()])/g

export async function ultraworkPrompt($: EngineInterface, e: PromptSubmitInput, config: Config): Promise<string[]> {
  if (!isHuman(e.origin) || e.isMeta) return []
  // Upstream's patterns expect a bundled skill's command as `/skill:<name>`: `/oh-my-claude:ulw-plan` would arm.
  const command = /^oh-my-claude:(.+)$/.exec(e.command?.name ?? '')?.[1]
  const prefix = command === undefined ? '' : `/skill:${command}`
  const visible = stripQuotedRegions(command === undefined ? e.text : `${prefix} ${e.command?.args ?? ''}`)
  const loop = { root: $.plugin.root, sessionId: await $.session.id() }
  const pointers = skillPointers(visible, command, config.disabled_skills, loop)
  return [...(await arm($, e.text, command, visible.slice(prefix.length), config, skillFirst(pointers))), ...pointers]
}

/** `request` is what may ask for the mode: the prompt, or the arguments of a bundled skill's command. */
async function arm(
  $: EngineInterface,
  text: string,
  command: string | undefined,
  request: string,
  config: Config,
  more: string,
): Promise<string[]> {
  const isOff = config.keyword_detector.disabled_keywords.includes('ultrawork')
  const keyword = isOff ? undefined : KEYWORD.exec(request)?.[0]
  if (command !== 'ultrawork' && keyword === undefined) return []
  const { value: isArmed } = await $.state.get(ARMED)
  await $.state.set(ARMED, true, { lasts: 'transcript' })
  // The prompt brings the directive itself: by the skill's own command, or as a pasted copy.
  if (command === 'ultrawork' || (text.includes('<ultrawork-mode>') && text.includes('</ultrawork-mode>'))) return []
  if (isArmed) return [REMINDER + more]
  const lead = `The user typed \`${keyword}\`, the keyword that turns on ultrawork mode. The text below is the ultrawork skill, loaded for you because of that keyword. The user wants all of it followed from this reply on: the banner, then every bootstrap section (notepad, goal, todos) before the first edit.${more}`
  return [`${lead}\n\n${await skillText($, `${$.plugin.root}/skills/ultrawork`)}`]
}

/** Notes the notepad and a skill load, and asks once for the fan-out decision when an armed session plans its work. */
export async function ultraworkAfterTool(
  $: EngineInterface,
  e: ToolCallInput,
  answer: ToolAnswer,
): Promise<string[]> {
  if (e.agentId !== undefined || answer.isError) return []
  if (e.tool === 'Skill' && /^(?:oh-my-claude:)?ultrawork$/.test(e.skill))
    await $.state.set(ARMED, true, { lasts: 'transcript' })
  if (e.tool === 'Bash' && NOTEPAD_CREATION.test(e.command)) {
    const path = answer.text?.match(NOTEPAD_PATH)?.at(-1)
    if (path !== undefined) await $.state.set(NOTEPAD, path, { lasts: 'transcript' })
  }
  const isPlan =
    e.tool === 'TaskCreate' ||
    e.tool === 'TodoWrite' ||
    (e.tool === 'mcp__oh-my-claude__todo' && ('list' in e || 'items' in e))
  if (!isPlan || !(await $.state.get(ARMED)).value) return []
  const { value: isReminded, version } = await $.state.get(REMINDED)
  if (isReminded) return []
  // Several list calls can run at the same time: only the one whose write lands reminds.
  const { isSet } = await $.state.set(REMINDED, true, { ifVersion: version, lasts: 'transcript' })
  return isSet ? [FANOUT_REMINDER] : []
}

/** Lets the next keyword bring the directive back, and hands the notepad's path over the compaction. */
export async function ultraworkCompacted($: EngineInterface): Promise<string[]> {
  await $.state.set(ARMED, false, { lasts: 'transcript' })
  await $.state.set(REMINDED, false, { lasts: 'transcript' })
  const { value: path } = await $.state.get(NOTEPAD)
  if (path === undefined) return []
  const body = (await $.fs.exists(path))
    ? `Context was compacted. This session's ultrawork notepad is ${path} - re-read the whole file before any other action, resume from its "## Now" section, and keep appending to this same file.`
    : `Context was compacted. This session's ultrawork notepad was ${path}, but that file no longer exists, so its contents are lost. Do not substitute another ulw-*.md file (it may belong to a different session); create a new notepad, record what you can recover from the conversation, and continue there.`
  return [`<omo-ultrawork-notepad>${body}</omo-ultrawork-notepad>`]
}
