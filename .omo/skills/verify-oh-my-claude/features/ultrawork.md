# Ultrawork

A user types `ulw` in a prompt, and Claude gets the full instructions of ultrawork mode with it. Later prompts with the keyword bring a short reminder instead. The screen shows only what the user typed. The difference is in what the model gets.

## Sub-features

- `ultrawork-keyword` sends the instructions with the first prompt that has the keyword.
- `ultrawork-reminder` sends a reminder with later ones, and not the instructions again.
- `ultrawork-command` does the same as the keyword through a slash command.
- `ultrawork-mention` sends nothing for a keyword that is only quoted.

## How to get to it (user POV)

- Type `ulw` or `ultrawork` anywhere in a prompt.
- Type `/ultrawork <task>`.

## Driving it with lab

Preconditions:

- `lab start`, one lab for the keyword and another for the command.

- **Keyword.** Type a task with the keyword. Run `lab type 'ulw fix the CSV parser'`. The model gets the instructions: `lab wait 'the keyword that turns on ultrawork mode' requests`. The turn ends: `lab wait 'Done\.'`.
- **Reminder.** Type the keyword again. Run `lab type 'ulw and now the tests'`. The model gets the reminder: `lab wait '<omo-ultrawork-reminder>' requests`.
- **Mention.** Ask about the word in quotes. Run `lab type 'what does the word "ulw" mean here'`. The request arrives: `lab wait 'mean here' requests`.
- **Count.** Check that the instructions went out once. Run `lab requests`, and count them with `grep -c 'the keyword that turns on ultrawork mode' /tmp/omc-lab-1/requests.jsonl`. The count is `1`. The last request has neither the instructions nor the reminder.
- **Proof.** Run `lab save ultrawork/keyword`. `requests.jsonl` holds what the model got.
- **Command, in the other lab.** Type the command. Run `lab type '/ultrawork fix the CSV parser'`. The model gets the skill itself: `lab wait '<ultrawork-mode>' requests`. The turn ends: `lab wait 'Done\.'`.
- **Keyword after the command.** Run `lab type 'ulw and the tests'`. The model gets only the reminder: `lab wait '<omo-ultrawork-reminder>' requests`.

## Gotchas

- Nothing on the screen tells that the mode is on. Look at the requests.
- The scripted model does not follow the instructions, so no notepad, goal or to-do list appears.
- `lab requests` leaves reminders out of its short lines. Search `requests.jsonl` for them.
- After a compaction the next keyword brings the full instructions again.
