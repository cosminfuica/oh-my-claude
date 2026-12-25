# Memory

The user asks Claude to remember something, and Claude writes a note into Claude Code's memory folder of the project. The plugin keeps a history of every note, refuses notes that hold a secret, and searches earlier conversations.

## Sub-features

- `memory-remember` asks Claude to save a text, and commits the note to the history.
- `memory-secret` refuses a note with a password or key in it.
- `memory-search` finds words in this and earlier conversations.
- `memory-doctor` reports on the notes and their history.

## How to get to it (user POV)

- Type `/remember <text>`.
- Type `/search <words>`.
- Type `/memory-doctor`.
- Let Claude write a note by itself. The history and the check for secrets work then too.

## Driving it with lab

Preconditions:

- `lab start`.
- The shell knows both folders. Their names come from the path of the lab's project:

```sh
KEY=$(cd /tmp/omc-lab-1/project && pwd -P | tr -c 'a-zA-Z0-9\n' '-')
CONFIG=$(cd /tmp/omc-lab-1/config && pwd -P)
NOTES="$CONFIG/projects/$KEY/memory"
HISTORY="$CONFIG/oh-my-claude/memory-history/$KEY"
```

- **Empty.** Run `lab type '/memory-doctor'`. There is nothing yet: `lab wait 'memory \(0 notes\)'`.
- **Remember.** Let the model write a note. Run `lab model "[{\"call\":\"Write\",\"input\":{\"file_path\":\"$NOTES/deploy.md\",\"content\":\"---\\ndescription: Where the deploy runs\\n---\\nThe deploy runs from the blue machine.\\n\"}},{\"say\":\"Saved it.\"}]"` and `lab type '/remember the deploy runs from the blue machine'`. The request appears and the note is written: `lab wait 'MEMORY REQUEST'` and `lab wait 'Saved it'`.
- **Second view.** Read the note and its history. Run `grep 'blue machine' "$NOTES/deploy.md"` and `git --git-dir="$HISTORY" log --stat --format='%an: %s'`. The newest commit is `oh-my-claude: create deploy.md`.
- **Secret.** Let the model write a password. Run `lab model "[{\"call\":\"Write\",\"input\":{\"file_path\":\"$NOTES/key.md\",\"content\":\"password = \\\"hunter2hunter2\\\"\\n\"}},{\"say\":\"It was refused.\"}]"` and `lab type 'and the password'`. The write is refused with the reason: `lab wait 'key.md contains secret-like content'`. The file does not exist: `test ! -e "$NOTES/key.md"`.
- **Search.** Run `lab type '/search blue machine'`. The results name the session: `lab wait 'Search: "blue machine" - \d+ results?'`.
- **Doctor.** Run `lab type '/memory-doctor'`. It counts the note and has checked the history: `lab wait 'memory \(1 note\)'` and `lab wait 'git fsck passed'`.
- **Proof.** Run `lab save memory/remember`. Add the note and the output of `git log` yourself, because they are outside the project: `cp "$NOTES/deploy.md" /tmp/omc-lab-1/evidence/memory/remember/`.

## Gotchas

- `/remember` sends a prompt. The note exists only when the model writes it.
- Claude Code adds frontmatter of its own to the note, so compare the text and not the whole file.
- The doctor warns that `MEMORY.md` has no line for the note. That is right here, because the script writes none.
- The secret in this recipe is made up. Never put a real one into a lab.
