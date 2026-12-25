# To-dos and goal

Claude keeps a to-do list and can set a goal for the session. Both stand above the prompt box while they are open. The user can read and edit the list with `/todo`, and pause, resume or clear the goal with `/goal`.

## Sub-features

- `todo-show` draws the list above the prompt box, with the current task marked.
- `todo-remind` sends Claude back to open tasks twice, then tells the user.
- `todo-edit` adds and closes tasks from the prompt.
- `goal-pause`, `goal-resume` and `goal-clear` act on a goal that Claude set.

## How to get to it (user POV)

- Ask for work with several steps. Claude makes the list and the goal.
- Type `/todo`, `/todo append "<task>"`, `/todo done <task>` or `/todo help`.
- Type `/goal`, `/goal pause`, `/goal resume` or `/goal clear`.

## Driving it with lab

Preconditions:

- `lab start`.

- **Show.** Let the model make a list and a goal, and keep the turn open. Run `lab model '[{"call":"mcp__oh-my-claude__todo","input":{"op":"init","items":["Write the parser","Test the parser"]}},{"call":"mcp__oh-my-claude__create_goal","input":{"objective":"ship the parser"}},{"say":"Planned.","hold":true}]'` and `lab type 'plan the parser'`. Both appear above the prompt box: `lab wait 'Pursuing goal'` and `lab wait '\[•\] Write the parser'`.
- **Pause.** Run `lab type '/goal pause'`. The line changes: `lab wait 'Goal paused \(/goal resume\)'`.
- **Remind.** Let the turn end with open tasks. Run `lab release`. Two turns start by themselves, then the user is told: `lab wait 'Agent stopped with 2 open todo tasks'`.
- **Edit.** Add a task and close one. Run `lab type '/todo append "Document the parser"'`, `lab wait 'Appended to Tasks: Document the parser'`, `lab type '/todo done Write the parser'` and `lab wait 'Marked completed: Write the parser'`. The list above the prompt box follows: `lab wait '\[✓\] Write the parser'` and `lab wait '\[•\] Test the parser'`.
- **Proof.** Run `lab save todos-and-goal/edit`.
- **Resume.** Run `lab model '[{"say":"Back at it.","hold":true}]'` and `lab type '/goal resume'`. The goal starts a turn: `lab wait 'Continue working toward the active goal'`. The model gets the objective: `lab wait 'untrusted_objective' requests`.
- **Clear.** Run `lab type '/goal clear'` and `lab release`. The goal is gone: `lab wait 'Goal cleared'`.

## Gotchas

- `/todo append` takes the first of several words for the phase. `/todo append Write docs` makes the task `Docs` in a phase `Write`. Put the task in quotes.
- A goal that the user sets with Claude Code's own `/goal` is another one. The plugin's pause and resume do not work on it.
- `/goal clear` leaves the to-do list, so the two reminders come once more after it.
