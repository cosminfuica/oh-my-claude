---
name: verify-oh-my-claude
description: Runs the oh-my-claude plugin in the real Claude Code terminal, in a throwaway home and against a scripted model, so you can drive a change and see it as a user does, without a login and without cost. Use after a change to the hooks, commands, skills or agents in plugins/oh-my-claude, to reproduce a report about ultrawork, plans, goals, to-dos, questions or memory, and when you need proof of what Claude Code shows and what the model gets.
---

# Verify oh-my-claude

A user meets this plugin in Claude Code's terminal: typed prompts, slash commands, and the lines above the prompt box. This skill opens that terminal in a lab. Claude Code, the plugin, its tools, the files and Git are real. Only the model is a script, so each run repeats exactly.

The tests cover the other surfaces: `npm run test:mod` for the hooks, `npm test` for the bundled programs and MCP servers (run `npm ci` once before), and `npm run validate` for the manifest.

## Launch

The lab needs Claude Code 2.1.358 or newer, Node.js 22.18 or newer, Git and tmux. It was proven on macOS only. Run everything from the root of the repo.

```sh
lab() { node .omo/skills/verify-oh-my-claude/scripts/lab.mjs /tmp/omc-lab-1 "$@"; }
lab start
```

Put the first line at the top of every shell call, because a new shell does not know it. The folder must be new or empty. Keep its path short and below `/tmp`, because tmux refuses long socket paths. For a second lab beside the first, take another folder.

`start` returns once the hooks have loaded and the prompt box is there. It ends with the line of the doctor. It takes these options:

| Option | Effect |
| --- | --- |
| `--plan` | The project has an active work plan `lab` of this session, with two open tasks. |
| `--host` | Starts Claude Code as a host on the Agent SDK does, such as T3 Code. There is no prompt box, `lab type` sends a message, and the screen shows lines of JSON. |
| `--allow '<rule>'` | Adds a permission rule, such as `'Bash(sleep:*)'`. Repeat it for more. Without a rule Claude Code asks, as it does for a user. |
| `-- <arguments>` | Hands the rest to `claude`. |

Claude Code loads the TypeScript of the hooks as it is, so a change needs no build. Start a new lab after each change.

## Doctor

```sh
lab doctor
```

It only reads. Run it first when something looks off. `ok:` names the version, the folder the plugin came from, the port of the scripted model, and how many answers are held. Anything else is the reason why this lab is not worth driving: Claude Code has exited, the plugin came from another folder, or its hooks did not load. Then run `lab stop` and start again.

The plugin has a doctor of its own, which a user can run too: `lab type '/omc-doctor'`, then `lab wait 'PASS node'`.

## Drive

| Command | What it does |
| --- | --- |
| `lab type '<text>'` | Types a prompt or a slash command and presses Enter. |
| `lab key <key>` | Presses a key by its tmux name: `Escape`, `Down`, `C-c`, `2`. |
| `lab wait '<regular expression>' [screen\|requests\|debug] [seconds]` | Waits until the text is there, for up to 20 seconds. Fails with the screen when it does not come. |
| `lab screen` | Prints the screen. |
| `lab requests` | Prints one line per request to the model: who asked, what was new, and the scripted answer. |
| `lab model '<JSON list>' [agent]` | Queues answers of the model. |
| `lab release [agent]` | Lets held answers go. |

Each request of the main conversation takes the next answer from the queue, and `Done.` when it is empty. Agents have a queue of their own. An answer is one of these:

```json
[
	{ "say": "Text that ends the turn." },
	{ "call": "Bash", "input": { "command": "ls", "description": "list files" } },
	{ "say": "Comes only after lab release.", "hold": true }
]
```

`"hold": true` keeps a turn running for as long as you need, so you can act in the middle of it without a sleep. `"tokens": 195000` says that the request had so many tokens. Then Claude Code compacts the conversation before the next request, but not one that is very short, so queue a `call` before that answer. The summary takes an answer from the queue too, such as `{ "say": "<summary>What was done.</summary>" }`. For all this start the lab with `-- --settings '{"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"100000"}}'`.

The recipes for each feature are in [features/README.md](features/README.md). Read the feature's file before you drive it.

## Evidence

```sh
lab save automatic-turns/stop
```

This writes `/tmp/omc-lab-1/evidence/automatic-turns/stop/` with `screen.txt`, `requests.jsonl` (all that the model got) and `project-state/` (the project's `.oh-my-claude/`).

- Type what a user types. Do not write the plugin's state by hand. `--plan` is the only seed.
- Save while the action and its result are both on the screen. The terminal has 100 rows and keeps no history.
- Check the effect beside the screen: the request, the file, the commit.
- The script proves what the plugin does. It does not prove that Claude follows an instruction. That takes a real login and uses up the person's plan, so ask them first.
- Never drive the person's own session.

A lab reaches only this machine. The plugin's two web servers, context7 and grep.app, are switched off in it. This was checked on 2026-12-25 by listing the open connections during a run.

## Cleanup

```sh
lab stop
ls /tmp/omc-lab-1/evidence
```

`stop` ends the lab's own tmux server, waits until its processes are gone, and removes what `start` made. The evidence stays. Run it after a failed drive too. Delete the folder when nobody needs the evidence any more.

## Helpers

- `scripts/lab.mjs <run folder> <command>` is the program behind `lab`.
- `scripts/model.mjs` is the scripted model. `lab start` runs it.

`/maintain-verification-skill` keeps this skill and its feature map true to the plugin.
