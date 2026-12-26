import type { EngineInterface, Register } from 'claude-code'
import { advisorStart } from './advisor'
import { MEMORY_AGENTS, RUNGS } from './agents'
import { alertsTurnEnd, alertsTurnFailed } from './alerts'
import {
  answerCommand,
  ASK_COMMANDS,
  ASK_TOOLS,
  askBack,
  askChange,
  askedAnew,
  askEdit,
  askPrompt,
  askRead,
  askStopped,
  askTool,
  askTurnEnd,
  isAskOn,
  renderQuestion,
} from './ask-user'
import { awaitCall, noteRunning, noteStarted, planReports } from './background'
import { type Loaded, loadConfig, type Part } from './config'
import {
  CONTINUATION_COMMANDS,
  continuationCommand,
  continuationCompacted,
  continuationPrompt,
  continuationStart,
  continuationTurnEnd,
  switchOff,
} from './continuation'
import { replyContract } from './contract'
import {
  delegationAfterTool,
  delegationBeforeTool,
  delegationPrompt,
  delegationSpawn,
  delegationSpawned,
  delegationStart,
  isUsable,
} from './delegation'
import { diagnosticsPrompt, diagnosticsTurnEnd, noteRequest } from './diagnostics'
import { DOCTOR_COMMANDS, omcDoctor } from './doctor'
import { editsAfterTool } from './edits'
import { fallbackPrompt, fallbackSwitched } from './fallback'
import { FILES_COMMANDS, filesCommand, filesCompacted } from './files'
import { gitSkillText } from './git'
import { githubAfterTool } from './github'
import {
  GOAL_COMMANDS,
  goalBack,
  goalCommand,
  goalCompacted,
  goalPrompt,
  goalResumed,
  goalResuming,
  goalSpent,
  goalStarted,
  goalStopped,
  goalTool,
  goalTurnEnd,
  goalWakeCommand,
  noteFailure,
  wakeGoal,
} from './goal'
import { GOAL_TOOLS } from './goal-text'
import { disabledCommand, disabledSkill, guardsBeforeTool, releaseShells, withoutDisabledSkills } from './guards'
import {
  drawBrief,
  HANDOFF_COMMANDS,
  handoffCommand,
  handoffOpened,
  handoffPrompt,
  handoffTurnEnd,
} from './handoff'
import { loopGuardBeforeTool, loopGuardPrompt, loopGuardStep, loopGuardTurnEnd, withNote } from './loop-guard'
import {
  MEMORY_COMMANDS,
  memoryAfterTool,
  memoryBeforeTool,
  memoryCommand,
  memoryCompacted,
  memoryPrompt,
  memoryStart,
  memoryTurnEnd,
} from './memory'
import { isRunAgent, runRefusal } from './memory-runs'
import { onboardingPrompt, onboardingStart, onboardingTurnEnd } from './onboarding'
import { redactAnswer } from './output-secrets'
import {
  PANE_IDS,
  PANEL_COMMANDS,
  panelAfterTool,
  panelBeforeTool,
  panelCommand,
  panelPrompt,
  panelSpawn,
  panelStart,
  panelTurnEnd,
  renderPanel,
} from './panel'
import { runsUnasked } from './permissions'
import { renderProgress } from './progress'
import { receiptsCompacted, receiptsPrompt, receiptsSpawn, receiptsTurnEnd } from './receipts'
import {
  replyLanguageAfterTool,
  replyLanguageCompacted,
  replyLanguagePrompt,
  replyLanguageRequest,
} from './reply-language'
import { resumePrompt } from './resume'
import { RULES_COMMANDS, rulesAfterTool, rulesCommand, rulesCompacted, rulesPrompt } from './rules'
import { serversCompacted } from './servers'
import { errorText } from './shared'
import { STOP_COMMANDS, STOP_TOOLS, stopCommand, stopTakesReport, stopTool } from './stop'
import {
  interrupted,
  streamRulesAgentStop,
  streamRulesCut,
  streamRulesPrompt,
  streamRulesReply,
  streamRulesRequest,
  streamRulesRow,
  streamRulesTurnEnd,
  untilCollapse,
} from './stream-rules'
import { chooseTip } from './tips'
import {
  takeGoalHint,
  TODO_COMMANDS,
  TODO_TOOLS,
  todoCommand,
  todoCompacted,
  todoPrompt,
  todoTool,
  todoTurnEnd,
} from './todo'
import { timeStep, tpsTurnEnd } from './tps'
import {
  answerRefused,
  callOff,
  dropTurn,
  endWait,
  isBusy,
  isPlanMode,
  isStopped,
  isWaiting,
  noteAnswer,
  noteAsk,
  noteBackgroundWork,
  noteBoxText,
  noteDelivery,
  noteRefusal,
  noteStep,
  noteStop,
  noteTurnEnd,
  noteTurnStart,
  ownTurn,
  promptRefused,
  startTurn,
  takeTyped,
  timesInterrupted,
} from './turns'
import { ultraworkAfterTool, ultraworkCompacted, ultraworkPrompt } from './ultrawork'

let loading: Promise<Loaded> | undefined

/** Settings are read again at every prompt, so an edit applies without a restart. */
const settings = ($: EngineInterface): Promise<Loaded> => (loading ??= loadConfig($))

const OWN_TOOLS = new Set([...TODO_TOOLS, ...GOAL_TOOLS].map(({ name }) => `mcp__oh-my-claude__${name}`))

let reported = ''

function reportProblems($: EngineInterface, { problems }: Loaded): void {
  const text = problems.join('; ')
  if (text !== '' && text !== reported) $.ui.log(`configuration diagnostics: ${text}`)
  reported = text
}

/**
 * Runs one component's part of an event. A component that is switched off or that fails adds nothing,
 * and the others still run.
 */
async function part<T>(
  $: EngineInterface,
  { config }: Loaded,
  name: Part | 'skills' | 'commands',
  run: () => Promise<T>,
): Promise<T | undefined> {
  if (config.disabled_components.includes(name)) return undefined
  try {
    return await run()
  } catch (error) {
    $.ui.log(`${name}: ${errorText(error)}`, { to: 'debug' })
    return undefined
  }
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    loading = loadConfig($, true)
    const loaded = await settings($)
    const { config, problems } = loaded
    reported = ''
    reportProblems($, loaded)
    if (config.disabled_components.includes('kill-guard'))
      $.ui.log('kill guard off: agent commands may signal any process')
    for (const [name, tools] of [
      ['todo', TODO_TOOLS],
      ['goal', GOAL_TOOLS],
      ['stop', STOP_TOOLS],
      ['ask-user', isAskOn(config) ? ASK_TOOLS : []],
    ] as const)
      for (const tool of tools) await part($, loaded, name, () => $.tool.register(tool))
    for (const [name, commands] of [
      ['todo', TODO_COMMANDS],
      ['goal', GOAL_COMMANDS],
      ['stop', STOP_COMMANDS],
      ['ask-user', isAskOn(config) ? ASK_COMMANDS : []],
      ['files', FILES_COMMANDS],
      ['memory', MEMORY_COMMANDS],
      ['handoff', HANDOFF_COMMANDS],
      ['side-panel', PANEL_COMMANDS],
      // These also have an answer without their part.
      ['commands', [...CONTINUATION_COMMANDS, ...RULES_COMMANDS, ...DOCTOR_COMMANDS]],
    ] as const)
      for (const command of commands) await part($, loaded, name, () => $.command.register(command))
    await part($, loaded, 'delegation', () => delegationStart($, config))
    await part($, loaded, 'memory', () => memoryStart($, config))
    await part($, loaded, 'side-panel', () => panelStart($, config))
    await part($, loaded, 'onboarding', () => onboardingStart($, e))
    await part($, loaded, 'init-deep-advisor', () => advisorStart($, e))
    // A setting that could not be read must never delete evidence the person meant to keep.
    if (problems.length === 0) await part($, loaded, 'evidence-retention', () => continuationStart($, config))
    await part($, loaded, 'goal', async () => goalStarted($))
    return started
  })

  on('session.attach', async ($, e, next) => {
    const attached = await next(e)
    const loaded = await settings($)
    await part($, loaded, 'side-panel', () => panelStart($, loaded.config))
    return attached
  })

  // /clear, /resume and a plan that clears the context name no messages to keep. What the person stopped lies in the
  // conversation that they leave. A branch names some, and goes on with the same work. A rewind stays in the conversation
  // and names that too.
  on('session.load', async ($, e, next) => {
    const isRewind = e.id !== undefined && e.messages !== undefined
    if (!e.messages?.length) {
      dropTurn()
      if (!isRewind) endWait()
    }
    const isOff = await isStopped($)
    const loaded = await next(e)
    // At the first message nothing was kept yet, and there Claude Code drops a stop without a `state.set`.
    if (isRewind && isOff) await switchOff($)
    return loaded
  })

  on('classic.SessionStart', { source: ['resume', 'fork', 'clear'] }, async ($, e, next) => {
    const answer = await next(e)
    const loaded = await settings($)
    await part($, loaded, 'handoff', () => handoffOpened($, e, loaded.config))
    return answer
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    const text = await part($, await settings($), 'reply-contract', () => replyContract($, e))
    if (text === undefined) return composed
    return { sections: [...composed.sections, { id: 'oh-my-claude:reply-contract', text, scope: 'session' }] }
  })

  on('prompt.submit', async ($, submitted, next) => {
    loading = undefined
    const loaded = await settings($)
    const { config } = loaded
    reportProblems($, loaded)
    if (config.disabled_components.includes('kill-guard')) await releaseShells($)
    const drop = await part($, loaded, 'skills', async () => disabledCommand(submitted, config))
    if (drop !== undefined) return { drop }
    const own = ownTurn($, submitted)
    if (own !== undefined && 'drop' in own) {
      promptRefused()
      return own
    }
    const e = own === undefined ? submitted : { ...submitted, text: own.text }
    diagnosticsPrompt(e)
    loopGuardPrompt(e)
    const context = [
      ...(e.context ?? []),
      ...(own?.hidden === undefined ? [] : [own.hidden]),
      ...((await part($, loaded, 'manual-continue', () => resumePrompt($, e))) ?? []),
      ...((await part($, loaded, 'rules', () => rulesPrompt($, e))) ?? []),
      ...((await part($, loaded, 'delegation', () => delegationPrompt($, e))) ?? []),
      ...((await part($, loaded, 'ultrawork', () => ultraworkPrompt($, e, config))) ?? []),
      ...((await part($, loaded, 'continuation', () => continuationPrompt($, e))) ?? []),
      ...((await part($, loaded, 'goal', () => goalPrompt($, e))) ?? []),
      ...((await part($, loaded, 'todo', () => todoPrompt($, e, config))) ?? []),
      ...((await part($, loaded, 'fallback-architect', () => fallbackPrompt($, e, config))) ?? []),
      ...((await part($, loaded, 'claim-receipt', () => receiptsPrompt($, e, config))) ?? []),
      ...((await part($, loaded, 'memory', () => memoryPrompt($, e, config))) ?? []),
      ...((await part($, loaded, 'onboarding', () => onboardingPrompt($, e))) ?? []),
      ...((await part($, loaded, 'ask-user', () => askPrompt($, e))) ?? []),
    ]
    await part($, loaded, 'side-panel', () => panelPrompt($, e))
    await part($, loaded, 'handoff', () => handoffPrompt($, e))
    await part($, loaded, 'stream-rules', () => streamRulesPrompt(e))
    await part($, loaded, 'reply-language', () => replyLanguagePrompt($, e))
    const sent = await next(context.length > 0 ? { ...e, context } : e)
    if (sent.drop !== undefined) {
      promptRefused()
      await answerRefused($, e.text, sent.drop)
      await part($, loaded, 'ask-user', () => askBack($, e.text))
    }
    return sent
  })

  // As it takes a message back, and on a rewind, Claude Code puts back what the plugin kept. A stop since then stays.
  on('state.set', { plugin: 'oh-my-claude', key: 'continuation' }, ($, e, next) =>
    next(next.origin.plugin === 'engine' && e.previous?.stopped ? { ...e, value: e.previous } : e),
  )
  on('state.set', { plugin: 'oh-my-claude', key: 'goal' }, ($, e, next) =>
    next(next.origin.plugin === 'engine' ? { ...e, value: goalBack(e.value, e.previous) } : e),
  )
  // A question comes back with the time of then, which can be over by now.
  on('state.set', { plugin: 'oh-my-claude', key: 'questions' }, async ($, e, next) => {
    if (next.origin.plugin !== 'engine') return next(e)
    const now = await $.clock.now()
    return next({ ...e, value: e.value.map((one) => askedAnew(one, now)) })
  })

  on('prompt.edit', { text: '' }, ($, e, next) => {
    askEdit(e)
    return next(e)
  })

  on('prompt.change', async ($, e, next) => {
    if (e.origin.kind === 'engine') noteBoxText(e.text)
    await part($, await settings($), 'ask-user', () => askChange($, e))
    return next(e)
  })

  on('prompt.attachment', { type: 'hook_additional_context' }, async ($, e, next) => {
    await part($, await settings($), 'ask-user', () => askRead($, e))
    return next(e)
  })

  on('prompt.attachment', { type: 'skill_listing' }, async ($, e, next) => {
    const loaded = await settings($)
    const text = await part($, loaded, 'skills', async () => withoutDisabledSkills(e.text, loaded.config))
    return next({ ...e, text: text ?? e.text })
  })

  on('tool.call', async ($, e, next) => {
    const loaded = await settings($)
    const { config } = loaded
    const repeat = await part($, loaded, 'loop-guard', () => loopGuardBeforeTool($, e, next.origin))
    if (repeat?.deny !== undefined) return withNote({ deny: repeat.deny }, repeat.note)
    // The plugin's own calls are no work of the conversation: they take no notes and show in no list.
    if (next.origin.plugin === $.plugin.name) return withNote(await next(e), repeat?.note)
    const deny =
      (await part($, loaded, 'skills', () => disabledSkill($, e, config))) ??
      (await part($, loaded, 'kill-guard', () => guardsBeforeTool($, e))) ??
      (await part($, loaded, 'delegation', () => delegationBeforeTool($, e))) ??
      (await part($, loaded, 'memory', () => memoryBeforeTool($, e, config)))
    if (deny !== undefined) return withNote({ deny }, repeat?.note)
    await part($, loaded, 'side-panel', () => panelBeforeTool($, e))
    if (e.tool === 'AskUserQuestion' && e.agentId === undefined) noteAsk()
    // The signal tells at once that the call is stopped. Its answer can come after the next request, or never.
    next.signal.addEventListener('abort', () => noteRefusal(e))
    const ran = await awaitCall(e, next(e))
    if (!next.signal.aborted && noteAnswer(e, ran.text)) await part($, loaded, 'goal', () => wakeGoal($))
    const answer = (await part($, loaded, 'output-secrets', async () => redactAnswer(e, ran, config))) ?? ran
    if (answer.deny !== undefined) return withNote(answer, repeat?.note)
    if (await noteStarted($, e, answer)) await part($, loaded, 'background-age', () => planReports($))
    const notes = [
      ...((await part($, loaded, 'edits', () => editsAfterTool($, e, answer, config))) ?? []),
      ...((await part($, loaded, 'rules', () => rulesAfterTool($, e, answer))) ?? []),
      ...((await part($, loaded, 'github-cli-reminder', () => githubAfterTool($, e, config))) ?? []),
      ...((await part($, loaded, 'ultrawork', () => ultraworkAfterTool($, e, answer))) ?? []),
      ...((await part($, loaded, 'memory', () => memoryAfterTool($, e, answer, config))) ?? []),
    ]
    notes.push(...((await part($, loaded, 'reply-language', () => replyLanguageAfterTool($, e, answer, notes))) ?? []))
    await part($, loaded, 'delegation', () => delegationAfterTool($, e, answer))
    await part($, loaded, 'side-panel', () => panelAfterTool($, config))
    const noted = notes.length > 0 ? { ...answer, context: [...(answer.context ?? []), ...notes] } : answer
    return withNote(noted, repeat?.note)
  })

  // Answered at tool.run, because only there the model can read a shorter text than the person sees. In plan mode
  // nothing but plain reads gets that far, but a list or a goal changes no file.
  for (const { name } of TODO_TOOLS) {
    on('tool.run', { tool: `mcp__oh-my-claude__${name}` }, async ($, e) => todoTool($, e, (await settings($)).config))
    on('tool.call', { tool: `mcp__oh-my-claude__${name}` }, async ($, e, next) =>
      (await isPlanMode($)) ? todoTool($, e, (await settings($)).config) : next(e),
    )
  }
  for (const { name } of GOAL_TOOLS) {
    on('tool.run', { tool: `mcp__oh-my-claude__${name}` }, async ($, e) => goalTool($, e, (await settings($)).config))
    on('tool.call', { tool: `mcp__oh-my-claude__${name}` }, async ($, e, next) =>
      (await isPlanMode($)) ? goalTool($, e, (await settings($)).config) : next(e),
    )
  }
  for (const { name } of ASK_TOOLS)
    on('tool.call', { tool: `mcp__oh-my-claude__${name}` }, async ($, e) => {
      const loaded = await settings($)
      const answer = await part($, loaded, 'ask-user', () => askTool($, e, loaded.config))
      return answer ?? { deny: 'The question could not be shown. Ask it in your answer.' }
    })

  for (const { name } of STOP_TOOLS)
    on('tool.call', { tool: `mcp__oh-my-claude__${name}` }, async ($, e) => stopTool($, e))

  on('agent.spawn', async ($, e, next) => {
    const loaded = await settings($)
    const launch = (await part($, loaded, 'delegation', () => delegationSpawn($, e, loaded.config))) ?? e
    if ('deny' in launch) return launch
    const checked = (await part($, loaded, 'claim-receipt', () => receiptsSpawn($, launch, loaded.config))) ?? launch
    const spawned = await next(checked)
    await part($, loaded, 'delegation', () => delegationSpawned($, checked, spawned))
    await part($, loaded, 'side-panel', () => panelSpawn($, checked, spawned))
    return spawned
  })

  // The model does not see an agent that the settings switch off or leave without a model: its launch would be refused.
  for (const name of Object.keys(RUNGS))
    on('agent.offer', { agent: `oh-my-claude:${name}` }, async ($, e, next) => {
      const loaded = await settings($)
      const isOffered = await part($, loaded, 'delegation', async () =>
        isUsable(name, loaded.config, await $.session.model()),
      )
      return isOffered === false ? { isOffered } : next(e)
    })

  // Memory runs are the plugin's own: the model is not offered their agents and gets no report of them.
  for (const agent of MEMORY_AGENTS) {
    on('agent.offer', { agent }, async () => ({ isOffered: false }))
    on('agent.report', { subagentType: agent }, async () => ({ consumed: 'a memory run reports to the person' }))
  }
  on('agent.report', async ($, e, next) =>
    stopTakesReport(e) ? { consumed: 'the session was stopped' } : next(e),
  )
  // Nobody can answer a question of theirs either, so what stays in the run's own folder goes on and the rest does not.
  on('tool.check', async ($, e, next) => {
    if (await isRunAgent($, e.agentId)) {
      const reason = await runRefusal($, e.agentId, e.tool, e.input)
      return reason === undefined ? { decision: 'allow' } : { decision: 'deny', reason }
    }
    // The person is not asked about each change of the plugin's own lists.
    if (OWN_TOOLS.has(e.tool)) return { decision: 'allow' }
    const verdict = await next(e)
    return (await runsUnasked($, e, verdict)) ? { decision: 'allow' } : verdict
  }).catch(async ($, e, next) =>
    (await isRunAgent($, e.agentId))
      ? { decision: 'deny', reason: 'memory: refused: the call could not be checked' }
      : next(e),
  )

  on('turn.start', async ($, e, next) => {
    noteTurnStart(e)
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    // Esc has ended the turn already. What Claude Code still raises for it asks nothing.
    if (next.signal.aborted) return yield* next(e)
    const { turnId, index } = e
    const cut = { turnId, index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as const
    if (e.agentId === undefined) {
      noteStep(turnId)
      const wasWaiting = isWaiting()
      if (index === 0 && (await callOff($, turnId))) {
        yield { kind: 'stop', stopReason: 'end_turn', usage: null }
        return cut
      }
      // A `!` command of the person has ended the wait, as a message does.
      if (wasWaiting && !isWaiting()) await part($, await settings($), 'goal', () => wakeGoal($))
      noteRequest()
      takeTyped(turnId)
      takeGoalHint()
      replyLanguageRequest()
    }
    const loaded = await settings($)
    const answer = await part($, loaded, 'loop-guard', () => loopGuardStep($, e))
    if (answer !== undefined) {
      if (answer !== '') yield { kind: 'text', index: 0, text: answer }
      yield { kind: 'stop', stopReason: 'end_turn', usage: null }
      return { ...cut, answer }
    }
    if ((await part($, loaded, 'stream-rules', () => streamRulesRequest(e.agentId))) === 'stop') {
      yield* interrupted()
      return cut
    }
    const reply = next(e)
    const stream = e.agentId === undefined ? timeStep(turnId, reply) : reply
    const isWatched = !loaded.config.disabled_components.includes('stream-rules')
    const collapse = isWatched ? yield* untilCollapse(stream, e.agentId) : undefined
    if (collapse !== undefined) {
      $.ui.log(`stream-rules: ${collapse.reason}`, { to: 'debug' })
      if (collapse.calledTool) await part($, loaded, 'stream-rules', () => streamRulesCut($, e.agentId))
      return cut
    }
    const step = isWatched ? await reply.result : yield* stream
    const { usage } = step
    await part($, loaded, 'stream-rules', () => streamRulesReply(step, e.agentId))
    if (e.agentId === undefined && usage) await part($, loaded, 'goal', () => goalSpent($, usage))
    return step
  })

  on('session.append', { door: 'response' }, async ($, e, next) => {
    const message = await part($, await settings($), 'stream-rules', () => streamRulesRow(e))
    return next(message === undefined ? e : { ...e, message })
  })

  on('session.append', { door: 'delivery' }, ($, e, next) => {
    noteDelivery(e)
    return next(e)
  })

  on('classic.SubagentStop', async ($, e, next) => {
    const answer = await next(e)
    if (answer.block !== undefined || answer.preventContinuation) return answer
    const block = await part($, await settings($), 'stream-rules', () => streamRulesAgentStop(e.agent_id))
    return block === undefined ? answer : { ...answer, block }
  })

  on('session.stop', async ($, e, next) => {
    const questions = noteStop()
    const loaded = await settings($)
    await part($, loaded, 'goal', () => goalStopped($))
    await part($, loaded, 'ask-user', () => askStopped($, questions))
    return next(e)
  })

  on('turn.complete', async ($, ended, next) => {
    const before = timesInterrupted()
    const { end: e, asked, dropped, wasOver } = noteTurnEnd(ended)
    const done = await next(ended)
    const loaded = await settings($)
    const { config } = loaded
    await part($, loaded, 'claim-receipt', () => receiptsTurnEnd($, e, config))
    await part($, loaded, 'operator-alerts', () => alertsTurnEnd($, e, config))
    await part($, loaded, 'memory', () => memoryTurnEnd($, e, config))
    await part($, loaded, 'onboarding', () => onboardingTurnEnd($, e))
    await part($, loaded, 'side-panel', () => panelTurnEnd($, e, config))
    await part($, loaded, 'handoff', () => handoffTurnEnd($, e, config))
    await part($, loaded, 'ask-user', () => askTurnEnd($, e, dropped))
    await part($, loaded, 'tps', () => tpsTurnEnd($, e))
    // Claude Code may tell of the end only once the next turn asks. The end of that one decides what follows.
    if (e.agentId === undefined && isBusy()) {
      if (isWaiting()) await part($, loaded, 'goal', () => goalStopped($))
      return done
    }
    // One continuation at most: a plan or loop outranks a goal, and a goal outranks open todos. Any of them
    // brings the language server's findings along, so those are asked for only when none goes on. A reminder for a
    // reply that only repeated itself comes before them all, and nothing follows where it did not help.
    const reminder = await part($, loaded, 'stream-rules', () => streamRulesTurnEnd($, e))
    if (reminder === 'stop') {
      await part($, loaded, 'goal', () => goalStopped($))
      return done
    }
    const turn =
      (await part($, loaded, 'loop-guard', async () => loopGuardTurnEnd(ended))) ??
      reminder ??
      (await part($, loaded, 'continuation', () => continuationTurnEnd($, e, before))) ??
      (await part($, loaded, 'goal', () => goalTurnEnd($, e, wasOver))) ??
      (asked ? undefined : await part($, loaded, 'todo', () => todoTurnEnd($, e, config))) ??
      (await part($, loaded, 'lsp', () => diagnosticsTurnEnd($, e)))
    // The person may write or stop it while the language server is asked.
    if (turn === undefined || (await isStopped($)) || timesInterrupted() !== before) return done
    // Not awaited: it settles only once the next turn has started.
    void startTurn($, turn, () => part($, loaded, 'goal', () => goalStopped($)))
    // Claude Code skips the plugin's own hook on a prompt, and with it what only the model reads, when it hears of the
    // prompt after this hook is over. An answer to one more call says that it has heard of it.
    await $.session.info()
    return done
  })

  on('classic.SessionStart', async ($, e, next) => {
    goalResuming(e)
    const answer = await next(e)
    await part($, await settings($), 'goal', async () => goalResumed($))
    return answer
  })

  on('classic.Stop', async ($, e, next) => {
    noteBackgroundWork(e)
    noteRunning(e)
    return next(e)
  })

  on('classic.StopFailure', async ($, e, next) => {
    noteFailure(e)
    const answer = await next(e)
    const loaded = await settings($)
    await part($, loaded, 'operator-alerts', () => alertsTurnFailed($, e, loaded.config))
    return answer
  })

  on('session.compact', async ($, e, next) => {
    const compacted = await next(e)
    if (e.trigger === 'precompute' || compacted.skip !== undefined) return compacted
    const loaded = await settings($)
    await part($, loaded, 'rules', () => rulesCompacted($, e.agentId))
    if (e.agentId !== undefined) return compacted
    serversCompacted()
    await part($, loaded, 'files', () => filesCompacted($, e.messages))
    await part($, loaded, 'claim-receipt', () => receiptsCompacted($))
    await part($, loaded, 'memory', () => memoryCompacted($))
    const notes = [
      ...((await part($, loaded, 'ultrawork', () => ultraworkCompacted($))) ?? []),
      ...((await part($, loaded, 'continuation', () => continuationCompacted($))) ?? []),
      ...((await part($, loaded, 'goal', () => goalCompacted($))) ?? []),
      ...((await part($, loaded, 'todo', () => todoCompacted($))) ?? []),
      ...((await part($, loaded, 'reply-language', () => replyLanguageCompacted($))) ?? []),
    ]
    if (notes.length === 0) return compacted
    return { ...compacted, messages: [...compacted.messages, { role: 'user', text: notes.join('\n\n'), toolUses: [] }] }
  })

  on('skill.prompt', { skill: 'oh-my-claude:git' }, async ($, e, next) => {
    const answer = await next(e)
    const loaded = await settings($)
    const text = await part($, loaded, 'git-master', () => gitSkillText(answer.text, loaded.config))
    return { text: text ?? answer.text }
  })

  on('classic.PostModelSwitch', async ($, e, next) => {
    const answer = await next(e)
    await part($, await settings($), 'fallback-architect', () => fallbackSwitched($, e))
    return answer
  })

  for (const { name } of CONTINUATION_COMMANDS)
    on('command.run', { command: name }, async ($, e) => continuationCommand($, e, (await settings($)).config))
  for (const { name } of STOP_COMMANDS) on('command.run', { command: name }, async ($, e) => stopCommand($, e))
  for (const { name } of FILES_COMMANDS) on('command.run', { command: name }, async ($, e) => filesCommand($, e))
  for (const { name } of TODO_COMMANDS) on('command.run', { command: name }, async ($, e) => todoCommand($, e))
  for (const { name } of GOAL_COMMANDS) on('command.run', { command: name }, async ($, e) => goalWakeCommand($, e))
  on('command.run', { command: 'goal' }, async ($, e, next) => {
    const answer = await part($, await settings($), 'goal', () => goalCommand($, e))
    return answer ?? next(e)
  })
  for (const { name } of RULES_COMMANDS)
    on('command.run', { command: name }, async ($, e) => rulesCommand($, e, (await settings($)).config))
  for (const { name } of DOCTOR_COMMANDS)
    on('command.run', { command: name }, async ($) => omcDoctor($, await settings($)))
  for (const { name } of PANEL_COMMANDS)
    on('command.run', { command: name }, async ($, e) => panelCommand($, e, (await settings($)).config))
  for (const { name } of HANDOFF_COMMANDS)
    on('command.run', { command: name }, async ($, e) => handoffCommand($, e, (await settings($)).config))
  for (const { name } of ASK_COMMANDS) on('command.run', { command: name }, async ($, e) => answerCommand($, e))
  for (const { name } of MEMORY_COMMANDS)
    on('command.run', { command: name }, async ($, e) => memoryCommand($, e, (await settings($)).config))

  on('ui.render', { component: 'Pane', requestId: PANE_IDS }, async ($, e, next) =>
    renderPanel($, e, next, (await settings($)).config),
  )

  on('ui.render', { plugin: 'oh-my-claude', component: 'brief' }, async ($, e) => drawBrief($, e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const loaded = await settings($)
    const question = (await part($, loaded, 'ask-user', () => renderQuestion($, e, next))) ?? (await next(e))
    return (await part($, loaded, 'progress', () => renderProgress($, e, question, loaded.config))) ?? question
  })

  on('ui.tip', async ($, e, next) => {
    const tip = await part($, await settings($), 'tips', () => chooseTip($, e))
    return tip ?? next(e)
  })
}
