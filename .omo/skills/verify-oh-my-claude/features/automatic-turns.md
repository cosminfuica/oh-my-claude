# Automatic turns

While a work plan is open, the plugin starts the next turn by itself when a turn ends, and shows one line for it. The user can switch that off for the session, or stop everything that runs.

## Sub-features

- `turns-continue` goes on with the plan and names the next task.
- `turns-stop` switches automatic turns off and pauses the plan.
- `turns-stop-all` also ends the turn, agents, workflows and background commands.

## How to get to it (user POV)

- Work on a plan with `/ulw-execute <plan>`. The lab's `--plan` starts with one that is active.
- Type `/stop-continuation`.
- Type `/stop-all`.

## Driving it with lab

Preconditions:

- `lab start --plan` for the first two sub-features.
- `lab start --plan --allow 'Bash(sleep:*)'` in another lab for the last one.

- **Continue.** Queue two answers and type a prompt. Run `lab model '[{"say":"Looked at it."},{"say":"First automatic turn.","hold":true}]'` and `lab type 'go on'`. One line appears for the automatic turn: `lab wait 'Continue the work plan lab: 2 of 2 checkboxes open, next: 1. First task'`. The model gets the instructions: `lab wait 'oh-my-claude-ulw-execute-continuation' requests`.
- **Stop.** Switch it off while that turn runs. Run `lab type '/stop-continuation'`, then `lab release`. The answer appears: `lab wait 'Automatic continuation is off for this session. Paused: plan lab.'`.
- **Second view.** Read the state file. Run `grep '"status": "paused"' /tmp/omc-lab-1/project/.oh-my-claude/boulder.json`. The plan is paused.
- **It stays off.** Type another prompt. Run `lab type 'hello'` and `lab wait 'hello' requests`, then `lab wait '❯ hello[\s\S]*Done\.'`. Run `lab requests`. The last line has your `hello`, and no `The oh-my-claude plugin sent a message` follows it.
- **Proof.** Run `lab save automatic-turns/stop`.
- **Stop all, in the other lab.** Start a background command and keep the turn open. Run `lab model '[{"call":"Bash","input":{"command":"sleep 300","description":"dev server","run_in_background":true}},{"say":"The server runs.","hold":true}]'` and `lab type 'start the server'`. Wait for the command: `lab wait 'running in background with ID' requests`. Run `lab type '/stop-all'`. The report names what it stopped: `lab wait 'background shell "dev server"'` and `lab wait 'Automatic continuation is off for this session'`.

## Gotchas

- The plan goes on once per state. A second turn that checks no box gets no third one.
- `/stop-all` ends the running turn, so a held answer is gone and `lab release` then says that no answer was held.
- An automatic turn that the user stopped, or wrote before, can still show its line in the chat. No answer follows it, and `lab requests` has no request for it.
- The plan goes on in a host without a terminal too, such as T3 Code. Start one with `lab start --plan --host` and look at `lab requests` in place of the screen.
- This recipe shows only the normal case. The skill `verify-automatic-turns` checks every order in which a stop, a message or a No can meet an automatic turn.
