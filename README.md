# Oh My Claude

Oh My Claude brings the workflows of [omo](https://github.com/code-yeongyu/oh-my-openagent) (oh-my-openagent, native edition 5.1.188) to Claude Code as one standalone plugin. Type `ulw` to build and verify a change, `/ulw-plan` to plan one, or `mass ulw` to split work over many agents.

The plugin uses Claude Code's own agents, workflows, memory, language server support and hooks. It never starts omo, reads its settings or needs it installed.

## Install

You need Claude Code 2.1.358 or newer and Git. The bundled command line tools also need Node.js 22.18 or newer on your `PATH`.

```
/plugin marketplace add cosminfuica/oh-my-claude
/plugin install oh-my-claude@oh-my-claude
```

Start a new session afterwards. To try a checkout without installing it, run `claude --plugin-dir plugins/oh-my-claude`.

Newer versions do not come by themselves. Open `/plugin`, go to **Marketplaces** and select `oh-my-claude` to update now or to turn on auto-update.

Some parts work only when their tool is there: [ast-grep](https://ast-grep.github.io) for structural search, `gh` for the GitHub skill, Chrome for browser checks, and a language server for each language you want diagnostics in. `/lsp-setup` helps with the last one.

## Use

| Type this | What happens |
| --- | --- |
| `ulw fix the CSV parser` | Sizes the risk, sets criteria, builds, tests the real thing, reviews and cleans up. |
| `/ulw-plan add an offline export` | Explores, asks only what it cannot find out, and writes one plan file after you approve. |
| `/ulw-execute offline-export` | Works through that plan and keeps going until every box is checked. |
| `/ulw-loop repair the streaming parser` | Runs a longer job as goals with recorded evidence and checkpoints. |
| `/ulw-research compare these two libraries` | Sends out a research swarm and writes a report whose claims are checked. |
| `mass ulw the three adapters and their tests` | Runs a graph of dependent tasks on parallel agents. |
| `/hyperplan design a resumable import` | Lets five critics argue before a plan is written. |
| `/review-work` | Reviews what you just built from several sides and gives one verdict. |

`/ulw-plan`, `/hyperplan` and `/ulw-research` can cost several dollars, or a good part of the usage limit of your subscription, even for a small task.

More skills load by themselves when they fit: `browser`, `debugging`, `frontend`, `programming`, `git`, `github`, `refactor`, `remove-ai-slops`, `visual-qa` and others. `/onboarding` gives a short tour.

These commands help along the way:

| Command | What it does |
| --- | --- |
| `/stop-continuation` | Ends the automatic turns for plans, loops, goals and todos in this session. `/ulw-execute`, `/ulw-loop` or `/goal resume` switches them on again. That is saved when the running turn ends. To close Claude Code before that, use `/stop-all`. |
| `/stop-all` | Does the same, and also ends the agents, workflows, commands and watches that still run. |
| `/goal pause`, `/goal resume`, `/goal clear` | Act on a goal that Claude set. A goal you set with Claude Code's own `/goal` ends with `/goal clear`. |
| `/answer` | Answers a question that Claude left open above the prompt box. The number of a choice works too, and so does a reply that you begin to type while you see the question. |
| `/todo` | Shows and edits the to-do list. The open phase of the list and the goal also stand above the prompt box. `[-]` or `Ctrl+X Ctrl+A` folds them away. |
| `/side-panel` | Opens a column with the state of the session. |
| `/handoff` | Starts a fresh session with a short brief of this one. |
| `/files`, `/rules` | List the files that this session read and changed, and the rule files that apply. |
| `/remember`, `/search` | Save a note for later sessions, and search earlier ones. |
| `/agreements`, `/people` | Show and change your standing agreements with Claude, and show the notes about people. To change such a note, ask Claude. |
| `/dream`, `/memory-doctor` | Tidy the notes of several sessions, and check the notes. |
| `/reflect` | Draws lessons from this session. It costs model calls, so it works only after you set `"memory": { "reflection": { "enabled": true } }`. |
| `/goal-wake lanes` | Holds back a goal's regular looks while agents still run. `/goal-wake default` brings them back. |

A prompt with a single `.` tells Claude to go on with unfinished work. In plan mode a plan, loop, goal or to-do list starts no turn by itself. After Esc, or a No to a permission question, Claude waits for you too. Agents and task graphs that still run go on then, and each result starts a turn. `/stop-all` ends them. A No to a step of an agent does not stop the work, the agent reports it.

In T3 Code, Cancel in a permission question makes Claude wait too, and Decline refuses only that step. The Stop button also ends the agents and commands in the background, because the app then closes Claude Code. When you go back to an earlier message, a stop or a pause from after it no longer holds. The app takes no `/goal pause` and `/goal resume`, so use `/stop-continuation` and `/goal continue`. It stops a running turn for `/goal continue`, as its Stop button does. Most other commands wait until the turn is over. The app does not show the notes of the plugin, for example that a goal has paused. `/goal` shows how the goal stands.

In a script, `claude -p` stops agents and workflows that still run ten minutes after the last turn. Set `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0` for long runs such as `/hyperplan` or `mass ulw`.

On a Team or Enterprise login Claude Code skips some hooks of a plugin that you installed yourself, so the reply format is not added. Run `/output-style oh-my-claude:Oh My Claude` in each project there, or set `"outputStyle": "oh-my-claude:Oh My Claude"` in `~/.claude/settings.json` for all of them. The comparison page names the other effects.

## Settings

Everything works without settings. To change something, create `~/.claude/oh-my-claude/settings.jsonc` for all projects or `.oh-my-claude/settings.jsonc` for one project. The project file wins, except that the lists `disabled_components`, `disabled_skills` and `exclude_models` of both files add up. Only your own file can switch off `kill-guard`.

```jsonc
{
  // Never use these models. Agents that prefer them take the next best one.
  "exclude_models": ["claude-fable-*"],
  "categories": {
    // Model and effort per kind of work.
    "quick": { "model": "sonnet", "effort": "low" },
    // A kind of your own. Claude is offered an agent of this name.
    "release-notes": { "description": "Writes release notes.", "prompt_append": "Group the changes by area." }
  },
  // Switch off single parts or skills.
  "disabled_components": ["init-deep-advisor"],
  "disabled_skills": ["visualize"],
  // Remove the slashes when `ulw` in a prompt should not start ultrawork mode. `/ultrawork` still does then.
  // "keyword_detector": { "disabled_keywords": ["ultrawork"] },
  // Hide NAME=value secrets, bearer tokens, private keys and known kinds of tokens in the output of commands.
  // A password in YAML, JSON or a web address stays visible. Off by default, as in omo.
  "tools": { "bash": { "redactSecretsInOutput": true } }
}
```

`architect`, `visual-engineering` and `plan-consultant` start on Fable. The first line above moves the last two to Opus and leaves `architect` without a model, so give it one under `categories` if you want to keep it. With `"model": "inherit"` an agent takes the model of the conversation or agent that starts it. The reviewers take the model you set for `unspecified-high`, `deep` or `unspecified-low`, and `/reflect` and `/dream` the one of `unspecified-low`. Entries for `reflection` and `dream` themselves do nothing. `prompt_append` also takes the address of a file in the project, such as `file://docs/release-style.md`. `/omc-doctor` shows the model of every agent, and whether the programs the plugin needs are there.

The parts you can switch off are `ultrawork`, `reply-contract`, `todo`, `goal`, `continuation`, `delegation`, `memory`, `rules`, `edits`, `comment-checker`, `lsp`, `claim-receipt`, `kill-guard`, `loop-guard`, `stream-rules`, `reply-language`, `ask-user`, `handoff`, `stop`, `background-age`, `files`, `tps`, `manual-continue`, `output-secrets`, `git-master`, `github-cli-reminder`, `fallback-architect`, `progress`, `side-panel`, `operator-alerts`, `evidence-retention`, `init-deep-advisor`, `tips` and `onboarding`. `tps` is the line with speed and cache hits under each answer, and `progress` is the list above the prompt box. All keys and their defaults are at the top of [config.ts](plugins/oh-my-claude/hooks/config.ts).

## Permissions

omo runs every tool without asking, unless you chose a stricter `permissionPreset` or wrote `permission` rules. This plugin leaves that to your permission mode, with three exceptions:

- Its tools for to-dos, goals and open questions, and the one that stops the session, never ask.
- Its loop program never asks while it works on the loop of the current session. It writes nothing but the loop's own files.
- Its search and language server tools read without a question whatever Claude Code's Read tool may. When you have a deny or ask rule for `Read`, a search through a folder asks first.

context7 and grep.app are web services, so Claude Code asks before it sends them a query. To allow them for good, add `mcp__plugin_oh-my-claude_context7__*` and `mcp__plugin_oh-my-claude_grep_app__*` to `permissions.allow` in your Claude Code settings.

## Where things are kept

| Path | Content |
| --- | --- |
| `.oh-my-claude/` in your project | Plans, drafts, rules, loop state and evidence. Evidence is deleted after 30 days, unless you set `"evidence": { "retention_days": 0 }`. Add the folder to `.gitignore`, or commit only `plans/`, `rules/` and `settings.jsonc`. |
| `~/.claude/oh-my-claude/` | Your settings, the history of memory changes, which also holds notes you deleted, and one small file per session with the claims of success in Claude's answers |
| Claude Code's auto memory folder | Notes, agreements and people. The plugin adds recall, history and a check for secrets. |

## Coming from omo

- Plan files have the same format. `mkdir -p .oh-my-claude && cp -R .omo/plans .oh-my-claude/` carries yours over.
- `omo.jsonc` is not read, so copy what you need into the settings file above. Some keys have another name: `reasoning` is `effort`, a list of `models` is one `model`, and `memory.reflection.trigger.step_count` is `memory.reflection.step_count`. A key that the plugin does not know is named when a session starts.
- Write a model without its provider and level. `anthropic/claude-opus-5-6:high` becomes `"model": "claude-opus-5-6", "effort": "high"`.
- `~/.omo/agent/settings.json` is not read either. Its `todo.firstTurnPlan` and `todo.turnEndBackstop` are `todo.first_turn_plan` and `todo.turn_end_backstop` here. The first takes `true` or `false`, so `"off"` becomes `false`. `disabled_components` switches off the tips and the kill guard.
- Claude Code reads skills only from `~/.claude/skills` and from `.claude/skills` in a project. Link or move yours there from `~/.agents/skills`, `.agents/skills`, `~/.omo/agent/skills` and `.omo/skills`.
- Move prompt templates to `~/.claude/commands` or `.claude/commands`. In them write `$ARGUMENTS` for `$@`, `$0` for `$1`, `$1` for `$2` and so on. Defaults such as `${1:-x}` do not exist.
- Move the text of `~/.omo/agent/AGENTS.md` to `~/.claude/CLAUDE.md`, and rule files from `.omo/rules` to `.oh-my-claude/rules` and from `~/.omo/rules` to `~/.claude/oh-my-claude/rules`.
- Add the servers of your `mcp.json` again with `claude mcp add`, and with `--scope user` those you want in every project. Set your hooks and `permission` rules again in your Claude Code settings.
- Notes that omo saved stay in `~/.omo/memory`.
- Scripts that read `PI_SESSION_ID` or `PI_REASONING_LEVEL` find `CLAUDE_CODE_SESSION_ID` and `CLAUDE_EFFORT` in their place.

## Switch it off or remove it

`/plugin disable oh-my-claude@oh-my-claude` switches the plugin off, and `/plugin uninstall oh-my-claude@oh-my-claude` removes it. Its two folders in the table above stay until you delete them.

## What is the same and what is not

[docs/parity.md](docs/parity.md) lists every omo feature with what does the job here, and names the ones left out.

## Development

```sh
npm install
npm run validate   # manifest, skills, agents, hooks and types
npm run test:mod   # hooks, inside Claude Code's test runner
npm test           # bundled programs, workflows and texts
```

The programs under `plugins/oh-my-claude` that come from omo's TypeScript are built with `npm run build -- <checkout>`, once with a checkout of oh-my-openagent and once with one of [senpi](https://github.com/code-yeongyu/senpi), omo's engine. The build stops when a checkout is not at the pinned commit.

## Licence

This is a modified, independent port and has no connection to the omo project or to Anthropic. Most skill texts and several programs come from oh-my-openagent under the [Sustainable Use License 1.0](plugins/oh-my-claude/licenses/oh-my-openagent.md). You may use them only for your own internal business, non-commercial or personal purposes, and pass them on only free of charge and for non-commercial purposes. [NOTICE.md](plugins/oh-my-claude/NOTICE.md) lists each part and its terms. Code written for this port is under [Apache 2.0](LICENSE).
