import { LEAD, wordPattern } from './mask'

/** A skill that a parent workflow runs on. It has no keyword: it rides on every request for its parent. */
type Companion = { skill: string; role: string; instruction: string }

type Target = {
  skill: string
  pattern: RegExp
  instruction: string
  companions?: readonly Companion[]
  /** A request form that settles the mode, instead of asking the model whether the person meant it. */
  binding?: RegExp
}

const RESEARCH_COMPANIONS: readonly Companion[] = [
  {
    skill: 'browser',
    role: "reads its sources in the user's browser through the browser skill",
    instruction: 'open the prompt of every web lane with "First invoke the Skill tool with `oh-my-claude:browser`."',
  },
  {
    skill: 'ultimate-browsing',
    role: "sends the hosts the user's browser cannot open to the ultimate-browsing skill",
    instruction:
      'open the prompt of a lane that must reach a blocked host with "First invoke the Skill tool with `oh-my-claude:ultimate-browsing`."',
  },
]

/** A question mark after the keyword, the full-width one included, makes the prompt a question. */
const NO_QUESTION = String.raw`(?![\s\S]*[?\uFF1F])`
/** A `.` must end the sentence: "run mass ulw.ts again" names a file. `\0` is a masked address. */
const FOLLOW = String.raw`(?=\s*(?:$|[,!:;\n\0]|\.(?:\s|$)|(?:to|on|for|with|and|now|here)\b))${NO_QUESTION}`
/** "mass ulw 돌려줘": one request ending that closes the sentence. */
const KOREAN_VERB = String.raw`\s*(?:(?:으로|로|를|을)\s*)?(?:돌려줘|실행해줘|써줘|해줘|돌려|실행해)(?=\s*(?:[.!\n]|$))${NO_QUESTION}`

/** Binds what follows `LEAD`: the skill's own command, a listed verb directly before the keyword, or the Korean form. */
const bindingForms = (command: string, keyword: string): RegExp =>
  new RegExp(
    [
      String.raw`${LEAD}\/(?:skill:)?${command}(?=\s|$)${NO_QUESTION}`,
      String.raw`${LEAD}(?:run|start|use|do|execute)\s+${keyword}${FOLLOW}`,
      String.raw`${LEAD}${keyword}${KOREAN_VERB}`,
    ].join('|'),
    'i',
  )

const MASS_KEYWORD = String.raw`(?:mass[\s-]*ulw|ulw[\s-]*mass|mulw)`
/** `mulw` and `meth` also stand in for the `ulw` half: "mulw research" asks for both skills. */
const MASS_ALIAS = String.raw`(?:mass[\s-]*ulw|ulw[\s-]*mass|mulw|meth)`

const TARGETS: readonly Target[] = [
  {
    skill: 'mass-ulw',
    pattern: wordPattern(MASS_ALIAS),
    instruction:
      "dispatch each phase's dependency-ordered lanes as one run of the Workflow tool, start a new run per phase rather than one graph for the whole job, and when a ulw-loop or ulw-execute contract is active let it own the goal",
    binding: bindingForms(String.raw`(?:mass-ulw|mulw)`, String.raw`${MASS_KEYWORD}(?:[\s-]*research)?`),
  },
  {
    skill: 'ulw-plan',
    pattern: wordPattern(String.raw`ulw[\s-]*plan`),
    instruction: 'run the explore-first planning workflow and produce one decision-complete work plan',
  },
  {
    skill: 'ulw-loop',
    pattern: wordPattern(String.raw`ulw[\s-]*loop`),
    instruction: 'run the goal-driven ultrawork loop with evidence-bound execution',
  },
  {
    skill: 'ulw-research',
    pattern: wordPattern(String.raw`(?:ulw|${MASS_ALIAS})[\s-]*research`),
    instruction: 'orchestrate team-first maximum-saturation research',
    companions: RESEARCH_COMPANIONS,
    binding: bindingForms(
      String.raw`(?:ulw-research|(?:mass-ulw|mulw)\s+research)`,
      String.raw`(?:ulw|${MASS_KEYWORD})[\s-]*research`,
    ),
  },
]

const invoke = (skill: string): string => `the \`oh-my-claude:${skill}\` skill with the Skill tool`

const ignoreWhenOnlyDiscussed = (skill: string): string =>
  `If ${skill} is only being discussed, quoted, or relayed from another session, ignore this pointer.`

function pointer({ skill, instruction }: Target, extra: string): string {
  return `<omo-${skill}-pointer>This message mentions ${skill}. If the user of this session is asking to run ${skill}, invoke ${invoke(skill)} and follow it: ${instruction}. ${ignoreWhenOnlyDiscussed(skill)}${extra}</omo-${skill}-pointer>`
}

function mode({ skill, instruction }: Target, isMassMode: boolean): string {
  const planning = skill === 'mass-ulw' ? ' and read its references/planning.md in full' : ''
  let dispatch = ''
  if (skill === 'mass-ulw')
    dispatch =
      " The work runs as Workflow tool runs, their nodes executing in dependency-ordered waves; doing the job inline, or through one-off Agent spawns while the Workflow tool is available, does not satisfy this request. Where the ultrawork directive's general delegation guidance differs, this mode decides how lanes are dispatched."
  else if (isMassMode)
    dispatch = ' mass-ulw mode is active in the same message, so run the research waves as its Workflow runs.'
  return `<omo-${skill}-mode>The user of this session invoked ${skill} in their own words, so this turn runs in ${skill} mode. This is binding: the block is produced only for the skill's slash command or a prompt that opens with a request to run it. Before any other tool call this turn, invoke ${invoke(skill)}, unless its command already loaded it${planning}, then follow the skill: ${instruction}.${dispatch}</omo-${skill}-mode>`
}

function companionPointer(parent: string, { skill, role, instruction }: Companion, isBound: boolean): string {
  const load = `${invoke(skill)} in the same turn as the ${parent} skill and ${instruction}`
  const text = isBound
    ? `Invoke ${load}`
    : `If the user of this session is asking to run ${parent}, invoke ${load} ${ignoreWhenOnlyDiscussed(parent)}`
  return `<omo-${skill}-pointer>${parent} ${role}. ${text}</omo-${skill}-pointer>`
}

/**
 * What the model reads beside a prompt that names one of the ulw skills: a conditional pointer per mention, or a
 * binding mode block for a request. `command` is the bundled skill the prompt's own slash command loads, `visible`
 * the prompt with its quoted regions masked.
 */
export function skillPointers(
  visible: string,
  command: string | undefined,
  disabledSkills: readonly string[],
  loop: { root: string; sessionId: string },
): string[] {
  const isEnabled = ({ skill }: { skill: string }) => !disabledSkills.includes(skill)
  const named = TARGETS.filter(isEnabled)
    .map((target) => ({ target, isBound: target.binding?.test(visible) === true }))
    .filter(({ target, isBound }) => isBound || target.pattern.test(visible))
  const isMassMode = named.some(({ target, isBound }) => target.skill === 'mass-ulw' && isBound)
  const extra = ` Drive every ulw-loop operation through its program: node "${loop.root}/scripts/ulw-loop.mjs" "${loop.sessionId}" <operation> '<json>'. This session's state lives under .oh-my-claude/ulw-loop/${loop.sessionId}/.`
  return [
    ...named
      .filter(({ target, isBound }) => isBound || target.skill !== command)
      .map(({ target, isBound }) =>
        isBound ? mode(target, isMassMode) : pointer(target, target.skill === 'ulw-loop' ? extra : ''),
      ),
    ...named.flatMap(({ target, isBound }) =>
      (target.companions ?? [])
        .filter((companion) => isEnabled(companion) && companion.skill !== command)
        .map((companion) => companionPointer(target.skill, companion, isBound)),
    ),
  ]
}
