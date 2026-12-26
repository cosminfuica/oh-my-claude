---
name: verify-automatic-turns
description: Checks that a turn the plugin starts by itself (for a plan, a ulw-loop, a goal, open to-dos or language server errors) never starts after the person stopped it, wrote, or said No. Use before you finish a change to hooks/turns.ts, to the turn.complete, prompt.submit, prompt.change, session.stop, session.append, session.load, state.set, tool.call, turn.start or turn.step hooks in hooks/register.ts, or to stopContinuation, goalTurnEnd, goalTurn or stopCommand. Use it also when Claude goes on although somebody told it to stop.
---

# Verify automatic turns

**Property.** A turn that the plugin decided on before the person last stopped it, wrote, or said No does not start. `turns.ts` promises it in its own words: "A turn decided before the last time must not start." After a stop, Esc or a No nothing starts by itself until the person says how to go on.

**Harm.** Claude goes on editing files, running commands and using up the plan after the person told it to stop.

Ordinary tests rarely reach the cases that break this. The plugin decides on a turn, sends a prompt, and Claude Code starts the turn later. The person can act at any point in between.

## Run the check

```sh
node .omo/skills/verify-automatic-turns/check.mjs
```

It takes about 40 seconds. It needs Claude Code 2.1.358 or newer, Node.js 22.18 or newer, Git, and either Java 11 or newer or [mise](https://mise.jdx.dev). The first run downloads TLC 1.7.4 into `~/.cache` and compares its checksum.

Each property is checked twice. TLC tries every order of events in the model `AutomaticTurns.tla`, within the bounds in `AutomaticTurns.cfg`. `plugins/oh-my-claude/tests/turns.test.ts` replays orders of events on the real hooks. In its tests of `DecisionYields` the person acts at every single call that the plugin makes to Claude Code while it decides. `npm run test:mod` runs that file too.

The result has to be `OK: every property holds.` with exit code 0. Any other line needs you:

| The check says | It means | Do this |
| --- | --- | --- |
| `<property> is broken on the real hooks` | The code breaks the property. | The titles below the property say when the person acts. Fix the code. |
| `this test of turns.test.ts fails` | The code breaks a test beside the properties. | Its title says what it holds. Fix the code. |
| `<property> is broken in the model` | The model has an order of events that breaks the property. | Follow [Tell a bug from a modeling error](#tell-a-bug-from-a-modeling-error). |
| `the model without <check> no longer breaks <property>` | A change to the model took away its power to find this break. | Undo that change and make it another way. |
| `Changed since the sync commit` | Covered code differs from what somebody last confirmed. This alone does not fail the check. | Read the diff and compare it with the table below. |
| `The sync commit is not in this clone` | A squash or a rebase gave the commit another name. This alone does not fail the check. | Find the commit that brought the same change with `git log -- plugins/oh-my-claude/hooks/turns.ts`, and put its hash below. |

## Act it out in the real Claude Code

After a change to `startTurn()`, `ownTurn()`, `callOff()`, `noteStep()`, `takeTyped()`, `noteDelivery()`, `noteRefusal()`, `noteStop()`, `noteTurnEnd()` or the hooks on `tool.call`, `turn.step`, `session.load` and `state.set`, run this too:

```sh
node .omo/skills/verify-automatic-turns/real-stops.mjs
```

It takes about 20 seconds, needs tmux, no login, and costs nothing. In 16 real sessions with a scripted model, somebody stops the plugin, writes, presses Esc or says No while an automatic turn is on its way, or goes back to the first message after a stop. Three of the sessions run in a host without a terminal, such as T3 Code. The script looks at what the model is asked next. Every line has to begin with `ok`.

The check above runs the hooks in Claude Code's test kit. The kit starts no turn while the end of the one before still works, tells the end of every turn at once, gives no turn a second try, and puts back nothing that the plugin kept. It does not know what a host names as the sender of a message either. Several versions of the code passed the check and failed here.

## Does my change touch it?

Sync commit: `91cbb0d2d2ad628fed0f062db3e684523554ecc81223ec4ef657bc1625f0da48`, confirmed on 2026-12-26 with Claude Code 2.1.358.

Your change touches the verified code when it changes a row of this table, or when it adds another caller of `startTurn()`, `startLater()`, `dropTurn()` or `$.prompt.submit()`. File names are relative to `plugins/oh-my-claude/`. One action of the model is the code between two `await`s.

| File | Code | Action in the model |
| --- | --- | --- |
| `hooks/turns.ts` | `startTurn()` up to `$.prompt.submit()` | `StartTurn` |
| `hooks/turns.ts` | `startTurn()` once `$.prompt.submit()` has answered, for a prompt that a timer sent | `TimerPromptIsIn` |
| `hooks/turns.ts` | `startTurn()` where Claude Code has refused the prompt. The plugin then waits for the person again | None. The model lets the prompt wait on |
| `hooks/turns.ts` | `dropTurn()` | `DropTurn` |
| `hooks/turns.ts` | `ownTurn()` for a prompt of the person | `PersonWrites` |
| `hooks/turns.ts` | `sendAnswer()` and `sendTheirs()` for an answer to a question of the plugin | `PersonWrites` |
| `hooks/turns.ts` | `noteBoxText()`, when the words are back in the prompt box | `PersonTakesBack` |
| `hooks/turns.ts` | `ownTurn()` for the plugin's own prompt, `promptRefused()` | `HookHearsOwnPrompt` |
| `hooks/turns.ts` | `callOff()` | `AutomaticTurnStarts`, `LateTurnStarts` |
| `hooks/turns.ts` | `noteStep()`, and `takeTyped()` once `callOff()` has let the turn go on | `KnownAtStart`, `TurnStarts` |
| `hooks/turns.ts` | `noteDelivery()` before a later request of a turn | `RequestTakesIn` |
| `hooks/turns.ts` | `noteDelivery()` before the first request of a turn, which happens after a compaction | `CompactionTakesIn` |
| `hooks/turns.ts` | `callOff()`, where the output of a `!` command ends the wait | `PersonResumes` |
| `hooks/turns.ts` | `mayStart()` in `callOff()` | `IsHeldBack` |
| `hooks/turns.ts` | `sendLate()` | `LatePromptLeaves` |
| `hooks/turns.ts` | `noteRefusal()`, which calls `dropTurn()` | `PersonSaysNo` |
| `hooks/turns.ts` | `noteAnswer()`, where a choice in a dialog ends the wait after a No | `PersonResumes` |
| `hooks/turns.ts` | `noteStop()` | `PersonPressesEsc` |
| `hooks/turns.ts` | `noteTurnEnd()`, where the wait after a No in that very turn begins | `TurnEndIsTold` |
| `hooks/turns.ts` | `endWait()` | `EndWait` |
| `hooks/turns.ts` | the callback in `startLater()` up to `isOccupied()` | `TimerAsks` |
| `hooks/turns.ts` | from `later?.timer !== timer` to `before = interruptions` | `TimerGoesOn` |
| `hooks/turns.ts` | `decide()` and `interruptions !== before` | `TimerDecides` |
| `hooks/turns.ts` | from `interruptions === before` after `$.session.append()` | `TimerSubmits` |
| `hooks/register.ts` | the `session.stop` hook, which calls `noteStop()` before anything else | `PersonPressesEsc` |
| `hooks/register.ts` | the `turn.complete` hook up to `noteTurnEnd(ended)` | `TurnEndIsTold` |
| `hooks/register.ts` | the `turn.complete` hook where `isBusy()` says that the next turn has asked already | `TurnEndDoesNothing` |
| `hooks/register.ts` | the last `if` of the `turn.complete` hook | `TurnEndStartsTurn` |
| `hooks/register.ts` | `noteStep()`, `callOff()` and `takeTyped()` in the hook on `turn.step`, `wasOver` in the one on `turn.complete` | `OtherTurnStarts`, `LateTurnStarts`, `AutomaticTurnStarts` |
| `hooks/register.ts` | the `prompt.submit` hook, which calls `ownTurn()` before anything else can start the turn | `PersonWrites`, `WakePromptLeaves`, `HookHearsOwnPrompt` |
| `hooks/register.ts` | the first line of the hook on `turn.step`, for a turn that Esc has ended already | None. The model lets such a turn start, and `callOff()` has to end it |
| `hooks/register.ts` | the `session.append` hook, which calls `noteDelivery()` | `RequestTakesIn`, `CompactionTakesIn` |
| `hooks/register.ts` | the `state.set` hooks for `continuation` and `goal`, and `goalBack()` in `hooks/goal.ts`. They keep a stop when Claude Code puts back older state | None. Nothing in the model takes back `stopped` but the person |
| `hooks/register.ts` | the `session.load` hook. It ends the wait in a conversation that is left, and keeps a stop when the person goes back to the first message, where Claude Code drops it | None. The model has one conversation |
| `hooks/register.ts` | the `prompt.change` hook, which calls `noteBoxText()` | `PersonTakesBack` |
| `hooks/register.ts` | the `tool.call` hook, which calls `noteRefusal()` as soon as the signal of the call is aborted, and `noteAnswer()` for the answer of any other call | `PersonSaysNo`, `PersonResumes` |
| `hooks/continuation.ts` | `stopContinuation()`: `dropTurn()` and `stopped: true` in one step | `PersonStops` |
| `hooks/continuation.ts` | `continuationTurnEnd()`, which notes the plan's turn beside `stopped` | `TurnEndNotesTurn` |
| `hooks/continuation.ts` | `continuationPrompt()`, which switches automatic turns on again | `PersonWrites` |
| `hooks/stop.ts` | `stopCommand()`, `stopEverything()` | `PersonStops` |
| `hooks/goal.ts` | `goLater()` in `goalTurnEnd()`, `goalFailed()` and `lookLater()` | `TurnEndArmsTimer` |
| `hooks/goal.ts` | `goalTurn()`, which starts nothing while `isHeld()` | `TimerDecides` |
| `hooks/goal.ts` | `beginGoal()`, which switches automatic turns on again and may set a timer with `goLater()` | `PersonResumes` |

The other actions are steps of Claude Code. `engine-facts.mjs` checks them on the real program:

```sh
node .omo/skills/verify-automatic-turns/engine-facts.mjs
```

It takes about 30 seconds and needs tmux too. Run it when Claude Code was updated or when a counterexample hangs on a step of Claude Code. A line that says `CHANGED` names the action to correct. A line that names a function of `turns.ts`, such as `callOff()`, says what the code itself relies on, so a change there breaks the plugin and not only the model.

## Properties

To stop means `/stop-continuation`, `/stop-all`, Esc, Ctrl+C or the Stop button of an app.

| Property | In plain words | What keeps it in the code |
| --- | --- | --- |
| `DecisionYields` | You stop or write while the plugin still decides. That turn never starts. | The two comparisons of `interruptions`, in `turn.complete` and in `startLater()`, and the look at `later?.timer` |
| `WaitingTurnYields` | You stop or write while the turn that follows the last one waits in the queue. It never starts. | `ownTurn()` drops a prompt when nothing is `owed`, and `callOff()` would end its turn |
| `WaitingTimerTurnYields` | The same for a turn that the goal's timer sent. | `callOff()` compares `interruptions` with the count that the prompt carries |
| `NoIsHeeded` | You say No to a permission question while an automatic turn is decided or waits. It never starts. | `noteRefusal()` counts the No with `dropTurn()`, and the wait after a No would hold the turn back too |
| `StartingTurnYields` | You stop or write after the prompt has left the queue and before its turn asks the model. It never does. | `callOff()`, as above |
| `WaitIsKept` | You stop the work or say No. Nothing starts by itself until you say how to go on, neither a turn nor what a timer has to say. The result of an agent may have a turn in between, and words that you take back count for nothing. | `callOff()` asks `mayStart()`. That knows a stop by command from the saved state, Esc from `noteStop()`, and a No from `noteTurnEnd()`, `noteStep()` or `noteBoxText()`. `takeTyped()` and `noteDelivery()` tell apart which words can still be taken back. `continuationTurnEnd()` never writes over a stop, and the hooks on `state.set` and `session.load` keep Claude Code from doing it |
| `WordsAreAnswered` | What you type gets an answer. As a rule it has a turn of its own. When Claude Code compacts the conversation at the start of an automatic turn, that turn takes your words in, and then it runs. | `callOff()` lets a turn go on when `noteDelivery()` has noted words for its first request |

The gap in `StartingTurnYields` is up to 3 seconds long in the terminal, and longer in a host: Claude Code waits that long for the hooks on the end of the turn before. A turn that is called off still shows its line in the chat, but the model is not asked and nothing follows from it. When the plugin decides again while a prompt waits, that prompt stands for the new turn.

`NeverFromATurnEnd`, `NeverFromATimer` and `NeverFromALateText` are no promises. They must break, or the model starts no automatic turns at all.

## Tell a bug from a modeling error

1. Read the path with the pstack `/statechart` skill. It tells the shortest way to each break in plain words. It stops early on a model of this size, so let `check.mjs` decide which properties hold.
2. Walk the path: open the code of each action in the table and ask whether that step can happen there. For a step of Claude Code run `engine-facts.mjs`. A step that cannot happen is a modeling error. Correct that action.
3. If every step can happen, it is a bug. Write the path as a test in `tests/turns.test.ts` under the name of the property. The test must fail. Then fix the code, not the property.
4. If the real hooks or the real program break a property that holds in the model, the model lacks a step. After you fix the code, add that step.

## Change the model with the code

1. Change the actions of the rows that your change touches. Keep one stretch between two `await`s as one action. Write them from the code, before you look at a result.
2. When you add a check to the code, give it a name with `Has()` in the model, and add a line to `MUST_BREAK` in `check.mjs` that leaves it out. When you remove a check, remove both.
3. Change a property only when the promise changed on purpose, and say in your summary which text says so.
4. Run the check. Then remove your new safeguard from the code once and run it again. It must fail. Put the safeguard back.
5. Update the tables above. Move the sync commit forward only to a commit that contains the change, and only after you compared the model with the code at that commit.

`/maintain-formal-verification-skill` does this for changes that nobody checked.

## What a pass does not cover

- **Bounds.** The person acts up to three times, and up to five turns and compactions start.
- **Texts that come in together.** Claude Code joins all prompts of a plugin that wait behind a running turn into one turn, names the last, and starts none when a hook refuses one. So `ownTurn()` refuses a prompt that gave way only when it waits alone, and `hasAnswer` keeps a turn when the person's answer is in it. `AutomaticTurns.tla` starts each text alone. `turns.test.ts` and `ask-user.test.tsx` have the other cases.
- **Plan mode.** A turn that waits already still starts when the person switches to plan mode. Only the decision asks for the mode.
- **A stop of the call alone.** The signal of a call says the same as after a No when another plugin answers the call before the tool does, and when the safety check of Claude Code stops a reply whose command runs. Claude is asked again in the same turn, and `noteStep()` forgets it. The answer of the command can come after that, so it counts for nothing. `AutomaticTurns.tla` ends the turn with every No, and `goal.test.ts` has the other case.
- **An approved plan that clears the context.** Claude Code stops the call of `ExitPlanMode` itself then and opens another conversation. That looks like a No, so the hook on `session.load` ends the wait there. `continuation.test.ts` has the case. The choice exists only with `"showClearContextOnPlanAccept": true` in the settings of Claude Code.
- **Words that go along with a Yes.** After a No, an agent's result can start a turn that asks for a permission. Words that the person adds to their Yes there do not end the wait. Their next message does.
- **Text without a turn.** The prompt of a turn that is called off stays in the conversation with its instructions. Claude reads them above the person's next message.
- **Whether a turn should start.** The limits and guards of `goal.ts`, `todo.ts` and `continuation.ts` are not in the model. It lets the plugin decide on a turn at any time.
- **Assumptions.** Claude Code answers calls to `$.state` in the order they are made. After Esc it refuses the plugin's prompts until something that the person sends begins a turn. Words that go into a turn that runs do not count. `engine-facts.mjs` checks that, and the model does not rely on it. A choice in a dialog does not count for Claude Code, so `noteAnswer()` ends the wait after a No and not the one after Esc. A host on the Agent SDK names nobody as the sender of words that enter a turn that runs. A No that ends the turn aborts the signal of its call, in the terminal and in such a host. A No with words does neither, and nor does Decline in T3 Code. The answer of an aborted call can come in a later turn, or never when the hook of another plugin works on. `claude -p`, Team and Enterprise logins, and `/clear` or `/resume` in the middle of a decision were not measured.
