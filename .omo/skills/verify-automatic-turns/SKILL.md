---
name: verify-automatic-turns
description: Checks that a turn the plugin starts by itself (for a plan, a ulw-loop, a goal, open to-dos or language server errors) never starts after the person stopped it, wrote, or said No. Use before you finish a change to hooks/turns.ts, to the turn.complete, prompt.submit, turn.start or turn.step hooks in hooks/register.ts, or to stopContinuation, goalTurnEnd, goalTurn or stopCommand. Use it also when Claude goes on although somebody told it to stop.
---

# Verify automatic turns

**Property.** A turn that the plugin decided on before the person last stopped it, wrote, or said No does not start. `turns.ts` promises it in its own words: "A turn decided before the last time must not start."

**Harm.** Claude goes on editing files, running commands and using up the plan after the person told it to stop.

Ordinary tests rarely reach the cases that break this. The plugin decides on a turn, sends a prompt, and Claude Code starts the turn later. The person can act at any point in between.

## Run the check

```sh
node .omo/skills/verify-automatic-turns/check.mjs
```

It takes about 10 seconds. It needs Claude Code 2.1.358 or newer, Node.js 22.18 or newer, Git, and either Java 11 or newer or [mise](https://mise.jdx.dev). The first run downloads TLC 1.7.4 into `~/.cache` and compares its checksum.

Each property is checked twice. TLC tries every order of events in the model `AutomaticTurns.tla`, within the bounds in `AutomaticTurns.cfg`. `plugins/oh-my-claude/tests/turns.test.ts` replays orders of events on the real hooks. In its tests of `DecisionYields` the person acts at every single call that the plugin makes to Claude Code while it decides. `npm run test:mod` runs that file too.

The result has to be `OK: every property holds.` with exit code 0. Any other line needs you:

| The check says | It means | Do this |
| --- | --- | --- |
| `<property> is broken on the real hooks` | The code breaks the property. | The titles below the property say when the person acts. Fix the code. |
| `<property> is broken in the model` | The model has an order of events that breaks the property. | Follow [Tell a bug from a modeling error](#tell-a-bug-from-a-modeling-error). |
| `the model without <check> no longer breaks <property>` | A change to the model took away its power to find this break. | Undo that change and make it another way. |
| `Changed since the sync commit` | Covered code differs from what somebody last confirmed. This alone does not fail the check. | Read the diff and compare it with the table below. |
| `The sync commit is not in this clone` | A squash or a rebase gave the commit another name. This alone does not fail the check. | Find the commit that brought the same change with `git log -- plugins/oh-my-claude/hooks/turns.ts`, and put its hash below. |

## Act it out in the real Claude Code

After a change to `startTurn()`, `ownTurn()`, `callOff()` or the hook on `turn.step`, run this too:

```sh
node .omo/skills/verify-automatic-turns/real-stops.mjs
```

It takes about 15 seconds, needs tmux, no login, and costs nothing. In five real sessions with a scripted model, somebody stops the plugin, writes or says No while an automatic turn is on its way. The script looks at what the model is asked next. Every line has to begin with `ok`.

The check above runs the hooks in Claude Code's test kit. The kit starts no turn while the end of the one before still works, and gives no turn a second try. A version of `callOff()` that passed the check failed here for both reasons.

## Does my change touch it?

Sync commit: `8a4e7f7313b597fed18b10072479aa7c15a3f1f2e45f6674682e890163881bf8`, confirmed on 2026-12-25 with Claude Code 2.1.358.

Your change touches the verified code when it changes a row of this table, or when it adds another caller of `startTurn()`, `startLater()`, `dropTurn()` or `$.prompt.submit()`. File names are relative to `plugins/oh-my-claude/`. One action of the model is the code between two `await`s.

| File | Code | Action in the model |
| --- | --- | --- |
| `hooks/turns.ts` | `startTurn()` up to `$.prompt.submit()` | `StartTurn` |
| `hooks/turns.ts` | `startTurn()` once `$.prompt.submit()` has answered, for a prompt that a timer sent | `TimerPromptIsIn` |
| `hooks/turns.ts` | `dropTurn()` | `DropTurn` |
| `hooks/turns.ts` | `ownTurn()` for a prompt of the person | `PersonWrites` |
| `hooks/turns.ts` | `ownTurn()` for the plugin's own prompt, `promptRefused()` | `HookHearsOwnPrompt` |
| `hooks/turns.ts` | `callOff()` | `AutomaticTurnStarts` |
| `hooks/turns.ts` | `noteAnswer()`, which calls `dropTurn()` for a No | `PersonSaysNo` |
| `hooks/turns.ts` | the callback in `startLater()` up to `isOccupied()` | `TimerAsks`, `IsOccupied` |
| `hooks/turns.ts` | from `later?.timer !== timer` to `before = interruptions` | `TimerGoesOn` |
| `hooks/turns.ts` | `decide()` and `interruptions !== before` | `TimerDecides` |
| `hooks/turns.ts` | from `interruptions === before` after `$.session.append()` | `TimerSubmits` |
| `hooks/register.ts` | the `turn.complete` hook up to `noteTurnEnd(ended)` | `TurnEndIsTold` |
| `hooks/register.ts` | the last `if` of the `turn.complete` hook | `TurnEndStartsTurn` |
| `hooks/register.ts` | `callOff()` in the hook on `turn.step`, `isCalledOff()` in the one on `turn.complete` | `AutomaticTurnStarts` |
| `hooks/register.ts` | the `prompt.submit` hook, which calls `ownTurn()` before anything else can start the turn | `PersonWrites`, `WakeTurnStarts`, `HookHearsOwnPrompt` |
| `hooks/continuation.ts` | `stopContinuation()`: `dropTurn()` and `stopped: true` in one step | `PersonStops` |
| `hooks/continuation.ts` | `continuationPrompt()`, which switches automatic turns on again | `PersonWrites` |
| `hooks/stop.ts` | `stopCommand()`, `stopEverything()` | `PersonStops` |
| `hooks/goal.ts` | `startLater()` in `goalTurnEnd()` and `lookLater()` | `TurnEndArmsTimer` |
| `hooks/goal.ts` | `goalTurn()`, which starts nothing while `isHeld()` | `TimerDecides` |
| `hooks/goal.ts` | `beginGoal()`, which switches automatic turns on again | `PersonResumes` |

The other actions are steps of Claude Code. `engine-facts.mjs` checks them on the real program:

```sh
node .omo/skills/verify-automatic-turns/engine-facts.mjs
```

It takes about 30 seconds and needs tmux too. Run it when Claude Code was updated or when a counterexample hangs on a step of Claude Code. A line that says `CHANGED` names the action to correct. The lines about `callOff()` name what the code itself relies on, so a change there breaks the plugin and not only the model.

## Properties

| Property | In plain words | What keeps it in the code |
| --- | --- | --- |
| `DecisionYields` | You stop or write while the plugin still decides. That turn never starts. | The two comparisons of `interruptions`, in `turn.complete` and in `startLater()`, and the look at `later?.timer` |
| `WaitingTurnYields` | You stop or write while the turn that follows the last one waits in the queue. It never starts. | `ownTurn()` drops a prompt when nothing is `owed`, and `callOff()` would end its turn |
| `WaitingTimerTurnYields` | The same for a turn that the goal's timer sent. | `callOff()` compares `interruptions` with the count that the prompt carries |
| `NoIsHeeded` | You say No to a permission question while an automatic turn is decided or waits. It never starts. | `noteAnswer()` counts the No with `dropTurn()` |
| `StartingTurnYields` | You stop or write after the prompt has left the queue and before its turn asks the model. It never does. | `callOff()`, as above |

The last gap is up to 3 seconds long: Claude Code waits that long for the hooks on the end of the turn before. A turn that is called off still shows its line in the chat, but the model is not asked and nothing follows from it. When the plugin decides again while a prompt waits, that prompt stands for the new turn.

`NeverFromATurnEnd` and `NeverFromATimer` are no promises. They must break, or the model starts no automatic turns at all.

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

- **Bounds.** The person acts up to three times, and up to five turns and compactions start. One agent works all the time or not at all.
- **Other ways to start a turn.** `sendAnswer()` tells the model that a question ran out of time, and `reportAges()` reports old background commands. Both look at `stopped` once and send their prompt without `startTurn()`.
- **Text without a turn.** The prompt of a turn that is called off stays in the conversation with its instructions. Claude reads them above the person's next message.
- **Whether a turn should start.** The limits and guards of `goal.ts`, `todo.ts` and `continuation.ts` are not in the model. It lets the plugin decide on a turn at any time.
- **Assumptions.** Claude Code answers calls to `$.state` in the order they are made. It keeps Esc safe itself, which `engine-facts.mjs` checks. `claude -p`, Team and Enterprise logins, and `/clear` or `/resume` in the middle of a decision were not measured.
