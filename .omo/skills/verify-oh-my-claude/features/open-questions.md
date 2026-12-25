# Open questions

Claude can ask something and go on working. The question stands above the prompt box with its choices and the time that is left. The user answers whenever it suits them, and the answer reaches Claude as a message.

## Sub-features

- `question-show` draws the question, its choices and the countdown while the turn goes on.
- `question-number` answers with the number of a choice.
- `question-type` answers with a reply that the user types while they see the question.
- `question-command` answers with `/answer`.
- `question-skip` dismisses the question.

## How to get to it (user POV)

- Press the number of a choice in an empty prompt box.
- Type a reply and press Enter.
- Type `/answer <number or text>`.
- Type `/answer skip`, or choose `Skip`.

## Driving it with lab

Preconditions:

- `lab start`.
- The model asks four times. Queue it all at once:

```sh
ask() { printf '{"call":"mcp__oh-my-claude__ask_user_question","input":{"questions":[{"header":"Format","question":"%s","multiSelect":false,"options":[{"label":"ISO 8601"},{"label":"Unix time"}]}]}},{"say":"%s"}' "$1" "$2"; }
lab model "[$(ask 'Which date format?' 'One is open.'),{\"say\":\"Got the number.\"},$(ask 'Which time zone?' 'Two is open.'),{\"say\":\"Got the reply.\"},$(ask 'Which encoding?' 'Three is open.'),{\"say\":\"Got the command.\"},$(ask 'Which order?' 'Four is open.'),{\"say\":\"Got the skip.\"}]"
```

- **Show.** Type a prompt. Run `lab type 'build the export'`. The turn goes on beside the question: `lab wait 'One is open'`, `lab wait 'Question pending \(1 unanswered\)'` and `lab wait '2: Unix time'`.
- **Number.** Press the number. Run `lab key 2`. The model gets the choice: `lab wait 'Format: Unix time' requests` and `lab wait 'Got the number'`.
- **Reply.** Run `lab type 'next one'` and `lab wait 'Two is open'`. Type an answer in your own words: `lab type 'use the zone of the server'`. The model gets the words: `lab wait 'Got the reply'`.
- **Command.** Run `lab type 'one more'` and `lab wait 'Three is open'`. Run `lab type '/answer 1'`. The model gets the choice: `lab wait 'Format: ISO 8601' requests` and `lab wait 'Got the command'`.
- **Skip.** Run `lab type 'last one'` and `lab wait 'Four is open'`. Run `lab type '/answer skip'`. The model is told: `lab wait 'The user dismissed' requests` and `lab wait 'Got the skip'`.
- **Proof.** Run `lab save open-questions/answers`.

## Gotchas

- Wait for the end of the turn (`One is open`) before you answer. An answer during the turn goes into that turn, and the queued answers of the model shift.
- The tool refuses a question without `multiSelect`.
- `AskUserQuestion` is Claude Code's own tool and stops the turn. This feature is the plugin's `ask_user_question`.
- A question ends by itself after 30 idle minutes. This recipe does not cover that.
