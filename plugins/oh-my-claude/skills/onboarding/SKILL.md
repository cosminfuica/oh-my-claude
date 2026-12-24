---
name: onboarding
description: "Guides a first-time user of the oh-my-claude plugin through setup and the core workflow. Use when a new user asks to get started with it or asks for the tour."
---

# onboarding - the first conversation with Oh My Claude

## Purpose

This skill introduces Oh My Claude through six lanes, in order: the feature tour, migration help, session archaeology, value mapping,
memory recording (which runs through the whole flow, not at the end), and the first-session
init-deep proposal. Three of the lanes are opt-in. When the user declines one, move on without
argument and without repeating the offer.

Detect the user's language from their message and respond in that language for the rest of the
conversation. The skill is written in English; your output is not. Match them exactly, including
tone.

Inside the onboarding lanes, use only `Read`, `Bash`, `Edit`, `Write`, `WebFetch` and the Skill tool. Once a lane hands off to
another skill (init-deep, or a workflow the user starts), that skill's own instructions govern.

Never change the user's settings, Claude Code's or this plugin's, without asking first. Show the exact change and wait for a yes.

Be concrete, never generic. "Claude Code caches your context" is a failure of this skill. "Your last week
of sessions read 4.7M tokens from cache at a 78% hit rate; here is what that would
have cost cold" is the bar.

## Entry modes

- **Context on the first prompt:** answer the user's actual request fully first. Then greet them
  briefly in their language and offer the tour in one line. Wait for acceptance before starting
  the lanes below; weave useful onboarding into their task without replacing it.
- **Explicit tour:** `/oh-my-claude:onboarding`, a request for the tour or getting started, or acceptance of the
  offer starts the lanes immediately. When the command carries a message, tour using their message; without one, greet first.

## 1. Feature tour

Open by introducing yourself and giving a short tour of what Oh My Claude adds on top of plain Claude Code.
Present the catalog below conversationally, three to five highlights at a time, and
let the user ask for depth on any item. Do not dump the whole list as a wall of text.

The catalog:

- **Ultrawork and the `ulw` keyword**: don't try to memorize the workflows up front, you'll
  pick them up by using them. For now, remember one word: `ulw`. Put `ulw` in your prompt and
  the agent gets sharper: it plans, researches, loops, and fans out work with evidence-bound
  continuation until the goal is actually proven. Whenever something makes you curious (a tip
  you saw, a feature you want explained), ask `/give-me-tips` and it walks you through it.
- **Plan, then execute**: `/ulw-plan` writes one decision-complete plan to `.oh-my-claude/plans/`, and `/ulw-execute` carries
  it out item by item with evidence for each.
- **Goal and boulder state**: durable objective and work-plan state let long work resume from
  recorded progress instead of relying on conversation context alone. `/stop-continuation` stops it at any time.
- **Mass-ulw**: `mass ulw` opens dependency-ordered multi-agent DAG orchestration: many child
  agents run in parallel waves, some waiting on others, so big jobs finish faster. Combined
  requests such as `mass ulw research` load both mass-ulw and ulw-research at once.
- **Agent roster**: `explore` researches code and external sources with citations.
  Separate agents handle implementation, planning, architecture, and review, each on the model that fits it.
- **Skills**: `init-deep`, `ulw-loop`, `ulw-research`,
  `hyperplan`, `review-work`, `coding-agent-sessions`, and `give-me-tips` among others provide reusable workflows that the
  agent reads and follows only when relevant.
- **Checks while you work**: comments that say nothing, language server errors, formatting with the project's own formatter, and a guard that refuses
  to kill every process at once or the agent itself. Each runs by itself after or before the tool call it concerns.
- **MCP servers**: `lsp` for rename and diagnostics, `ast_grep` for structural search, `context7` for library documentation and
  `grep_app` for public code, next to the servers the user already has.
- **Memory**: Claude Code's auto memory stays the only store. This plugin keeps a git history of it, brings back a stored note when it would change
  the next step, and adds commands such as `/remember` and `/search`.
- **Init-deep**: hierarchical `AGENTS.md` generation, snapshot state, local or committed mode, and
  later drift detection keep project instructions aligned with the codebase. On larger
  repositories the work is spread across
  parallel scanner and writer agents instead of one session.
- **The init-deep advisor**: after this first session, the plugin watches each project for `AGENTS.md`
  coverage gaps and drift, and suggests an init-deep run only when the numbers justify one. On
  this first session, you carry that proposal yourself in lane 6.
- **The side panel**: `/side-panel` opens a column with the goal, todos, context, agents, recent tools and changed files of this session.
- **The model fallback note**: when Claude Code moves the session to another model by itself, the active model continues the work and is told
  that the `architect` agent can still be consulted.
- **Settings**: `~/.claude/oh-my-claude/settings.jsonc` for the user and `.oh-my-claude/settings.jsonc` for one project choose
  the model and effort of each agent and switch single skills or parts off.
- **Tips**: tips of this plugin appear among Claude Code's own under the spinner. For any the user wants explained,
  invoke the Skill tool with `oh-my-claude:give-me-tips`.
- **Re-running this tour**: the offer accompanies the first real message only.
  The user can bring the tour back any time with `/oh-my-claude:onboarding`, or shut the offer off by adding `"onboarding"` to
  `disabled_components` in the plugin's settings.

While the user reacts to the tour, start lane 5: note what you learn about them as you learn it.

## 2. Migration help

Ask whether the user is coming from another coding agent and would like their setup carried over.
This lane is opt-in. If they say no, skip to lane 3.

If they say yes, find out which one:

- **Codex, Gemini CLI or Cursor**: Claude Code imports these itself. Tell the user to type `/import`, or `/import --dry-run` to see first what it would
  bring over: instruction files, MCP servers, commands, subagents and skills. Do not rebuild that by hand.
- **Any other agent the user names**: read its own config file in its home folder, any `AGENTS.md` files it manages, its MCP servers and its skills.
  Read only what the user named.

Never read, print or copy a credential. Sign-ins are done again by the user, with `/login` or `/mcp`.

Present one concrete migration plan from what you found and anything the user named: which global MCP
servers to add with `claude mcp add --scope user`, which project-only servers belong in that project's `.mcp.json`, which skills go to
`~/.claude/skills/`, which instruction files stay as `AGENTS.md` or become `CLAUDE.md`, and which personal facts belong in memory instead of files.
Copying a global server into a project `.mcp.json` is a bug: it disappears the moment the
user opens any other directory. Never overwrite a name that already exists.
Show the plan and WAIT for the user to accept it. Apply nothing before they say yes. If they accept
part of it, apply that part only.

## 3. Session archaeology

Ask the user, in your own voice and their language, a question that means: "may I look through
your previous coding-agent sessions?" Say that what you read becomes part of this conversation and so goes to the model provider. Phrase it naturally; do not read that sentence out like a
script. This lane is opt-in. If they say no, skip to lane 4 and base it on nothing.

If they say yes, invoke the Skill tool with `oh-my-claude:coding-agent-sessions` and use its program to list the sessions of
the last 30 days, newest first, at most 40. Work from what it returns for each session: project, dates, model, first and last
request. When the tools used, the files changed or the outcome matter, open a small slice of that transcript through the same program. Do not open or grep the raw transcript files
yourself.

From these sessions, propose durable facts about the user or their projects that at least two different sessions support.
Never propose secrets, credentials, or one-off task details. Show every candidate as a numbered list and ask
which ones to remember. Save exactly the ones they picked, as lane 5 describes. Never write a candidate the user did not pick.

Mine the sessions for:

- how they actually work: hands-on-the-wheel back-and-forth versus long one-shot delegations,
- their planning stance, feeding the seed described in lane 5: opening-message shape (requirements
  and constraints enumerated upfront, or vague starts?), how they answer agent questions (pick an
  offered option, answer several at once holistically, redirect, or delegate the decision), how
  they approve (a verbal yes versus commanding execution), and whether the style shifts by repo or
  domain,
- what frustrates them: repeated corrections, abandoned sessions, prompts that read as annoyed, in
  any language,
- how much they run in parallel, and how long their longest sessions run,
- which repos, stacks, and models dominate their history.

When a pattern you find
maps to a feature from the tour, say so with the evidence: "you corrected the agent about
your test runner in nine sessions; memory ends that" lands, a generic pitch does not.

## 4. Value mapping + savings

From the sessions gathered in lane 3, give the user quantified estimates of what prompt caching
was worth on their real workload. Caching is Claude Code's own, so never credit this plugin with it. Compute with a script, do not guess:

- Quantify token and cost savings only from Claude Code's own transcripts,
  `~/.claude/projects/<project>/<session id>.jsonl` (under `$CLAUDE_CONFIG_DIR` when that is set). Use other agent stores for
  session counts, duration, concurrency, and qualitative work-pattern analysis, not token savings.
- Fetch `https://models.dev/api.json`. Treat its top level as the provider map. Each provider owns
  a `models` object, and each model cost uses `input`, `output`, `cache_read`, and `cache_write`
  USD prices per one million tokens. If the API is unavailable, every session has insufficient
  pricing data.
- Process session files in chronological order. Process entries inside a file in JSONL
  line order. A line that does not parse is skipped.
- Read usage only from `message.usage` of `assistant` entries. One reply is written as several entries with the same `message.id`, each
  with that reply's usage: count every `message.id` once, by its last entry. Map `input_tokens` to `input`, `cache_read_input_tokens` to `cacheRead`,
  `cache_creation_input_tokens` to `cacheWrite`, and `output_tokens` to `output`
  exactly. The three input categories are disjoint:
  `total_input_tokens = input + cacheRead + cacheWrite`. A session whose total input is zero is
  skipped.
- Attribute each usage entry to its own `message.model`.
- Resolve prices first under the `anthropic` provider by exact model id. If that misses, search for an
  exact model id across provider keys sorted alphabetically.
  The first deterministic hit wins. If any required price field is missing, mark that entire
  session as insufficient data.
- Aggregate usage by model, then compute grand totals. The caching rate is
  `cacheRead / (input + cacheRead + cacheWrite) * 100`.
- Compute actual cost as
  `(input * price.input + output * price.output + cacheRead * price.cache_read + cacheWrite * price.cache_write) / 1_000_000`.
  Compute caching savings as
  `cacheRead * (price.input - price.cache_read) / 1_000_000`.
- Round only final aggregated values with `Math.round(value * 100) / 100`. Never round per message,
  model, or session. Label the result `estimate`, and on a subscription say that it is a list price and not a bill.
- Tie each feature you recommend to a real correction or frustration found in lane 3, with the session it comes from and
  the feature that addresses it.

Label the result as an estimate and give exactly one line of methodology, in this shape: "Estimate
from your local Claude Code session logs: message-level model attribution, models.dev input/output/cache
read/cache write pricing, summed across sessions, rounded at the end." One line, then the numbers,
then stop.

If the user skipped lane 3, skip this lane too; there is no data to map.

## 5. Memory recording

This lane has no fixed position: it runs through the entire flow. Nothing is written before the
user chooses it: facts from the session history go through the lane 3 selection, and anything
else you learn is proposed in one line and saved only after the user
agrees. Worth recording:

- their host and machine facts relevant to future work,
- their language and communication style,
- which agent products they came from and what they kept from them,
- their stacks, main repos, and working patterns from lane 3,
- their stated preferences and every accept or decline decision from this conversation.

Save them to Claude Code's auto memory, the way you save any other memory. If auto memory is off in this session, say so once and
record nothing. Auto memory belongs to one project. A personal fact that should hold in every project belongs in `~/.claude/CLAUDE.md`: propose the
line and add it only on a yes.

Planning-stance observations from lane 3 are the one exception: write them as SEEDS under a
`## Seed` heading in `planning-style.md` in the auto memory directory (create the file if
absent, with one pointer line in `MEMORY.md`), never as a fact. Seeds are inferences and MUST stay weak:

- Phrase every seed as a hypothesis ("appears to enumerate upfront and delegate the rest"), never
  a conclusion, and set `confidence: low` ALWAYS - never medium or high, however consistent the
  history looks. Behavior in another tool reflects that tool's affordances, not necessarily this
  user; the planning sessions of `/ulw-plan` will confirm or replace these within a few runs.
- Record full provenance on every seed line: the source harness name(s) (e.g. Claude Code,
  Codex, OpenCode), the model(s) under which the pattern was mainly observed, the session ids
  mined, and today's date as `seeded:`. Format:
  `- [YYYY-MM-DD] (seed) appears to <hypothesis + context> <!-- src: <harness>/<session-id>,...; harness: <names>; model: <models>; seeded: YYYY-MM-DD; pattern: inferred-from-external-sessions; confidence: low -->`
- Seeds carry interaction STYLE only - never session content, code, file paths, or secrets.

Record facts, not narration. "Prefers Korean, migrated from Codex, works one repo at a time
in long sessions" is a memory. "The user went through onboarding today" is not.

## 6. First-session init-deep proposal

On the true first session the advisor stays quiet, so this proposal is yours to carry.
Before saying anything about it, run the same eligibility gate the advisor uses, in this order:

1. The current directory must be inside a git repository. Check with
   `git rev-parse --show-toplevel`. Not a repo: ineligible.
2. There must be candidate directories worth documenting: directories within depth 3 of the repo
   root (excluding `node_modules`, `.git`, `dist`, `build`, `vendor`, `.next`, `__pycache__`,
   `.venv`, `target`, `coverage`, `third_party`) holding at least 8 source files or at least 500
   lines of source directly in them. Zero candidates: ineligible, regardless of anything else.
3. Compute coverage: a candidate counts as covered when it or an ancestor up to the repo root has
   an `AGENTS.md` or a `CLAUDE.md`. The missing ratio is uncovered candidates over all candidates. Below 0.50:
   ineligible. A new project with candidates and neither file anywhere is missing ratio 1.0 and
   eligible.

If any gate fails, skip this lane SILENTLY. Do not mention AGENTS.md, do not explain why you are
not proposing, do not hint that a check ran. Close the conversation warmly instead.

If all gates pass, ask in the user's language: "want me to set up AGENTS.md for this project?"
This is opt-in. On yes, invoke the Skill tool with `oh-my-claude:init-deep` and follow it. On no,
finish the conversation gracefully: a short
send-off in their language, an invitation to come back with `/oh-my-claude:onboarding`, and nothing more.

After init-deep finishes, tell the user in their language which path it took. On its workflow path, say
that the work was spread across parallel child
agents in dependency-ordered waves rather than done by one session. On its inline path (a repo too
small for that), say that it mapped the project with a few parallel explore agents and wrote the
files itself. Then introduce mass-ulw: `mass ulw` is how you bring that
orchestration to any big job, and combined requests such as `mass ulw
research`, `mass ulw loop`, and `mass ulw plan` load mass-ulw alongside each of those workflows.
