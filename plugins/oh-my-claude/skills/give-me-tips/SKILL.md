---
name: give-me-tips
description: "Explains any tip in depth, including Tip: lines under the spinner. Use when the user asks about a tip, what a tipped feature does, which tips they can see, or for a few tips."
metadata:
  short-description: Deep, verified, brag-worthy explanations of any tip
---

# give-me-tips - explain any tip, in depth

## Purpose

Claude Code shows the user tips while it works, each drawn as a `Tip:` line under the spinner. This plugin mixes its own
tips into them: every other tip is one of its own. When the user asks about any of them -
"what was that Tip: line", "what does this tip mean", "how does that feature work" - this skill produces a DEEP explanation of that exact tip, in
the USER'S language (match the language they asked in, always).

Specific over generic, every time. "It keeps working on your plan" is a failure of this skill. "When a turn ends with an
answer, the mod reads `.oh-my-claude/boulder.json`, finds the first unchecked item of the plan this session owns, and only
then starts the next turn" is the bar. The user asked
because the tip made them curious; reward that curiosity with the real mechanism, not a summary of
the tip text they already read.

## Query the live tip list FIRST

Never explain from memory. Get the ground truth of what tips exist:

1. Read `${CLAUDE_SKILL_DIR}/tips.json`, the file this plugin's tips are shown from:
   `[{id, text}]`. Match the user's tip against this list by id or by text
   fragment.
2. A tip that is not in that file is one of Claude Code's own. No command lists those. Look the feature up in the
   official documentation, starting from https://code.claude.com/docs/llms.txt, and say that the tip came from Claude Code.

Then - and this is the part most explanations get wrong - **available tips DIFFER per user**. The
file is the superset; what THIS user can actually see is gated by:

- `spinnerTipsEnabled` in the Claude Code `settings.json` files (tips can be off entirely),
- `spinnerTipsOverride` there, which adds tips of their own or their organization's,
- `"tips"` in `disabled_components` of this plugin's settings, which drops only this plugin's tips,
- `disabled_skills` in the same settings: a tip about a skill listed there names something this user has switched off,
- the rotation: this plugin's tips come in the order of the file, so one the user saw returns only after all the others.

This plugin's settings are `~/.claude/oh-my-claude/settings.jsonc` for the user and `.oh-my-claude/settings.jsonc` for the
project, where the project wins. Read them and the `settings.json` files BEFORE explaining, and tell
the user which tips they personally can encounter and why - not the full list as if everyone
sees everything.

## When the user just wants tips

Pick three from the file that fit what they are doing in this session and that they have not used in it. One line each, with the
exact words to type, then offer to explain any of them in depth. Never the whole list.

## Verify before explaining

Never invent behavior. A tip is a one-line promise; the truth lives in code. Before writing the
explanation, read the actual feature implementation:

- this plugin: `${CLAUDE_PLUGIN_ROOT}`. `hooks/` holds the parts that run by themselves, one file per component, and
  `hooks/register.ts` shows when each one runs. `skills/`, `agents/`, `workflows/`, `scripts/` and `mcp/` hold the rest,
- Claude Code itself: its source is not published, so the official documentation is the source of truth.

Cite the concrete file paths or pages you read in your explanation. If the code and the tip text disagree,
the code wins - say so and show what it actually does.

## Tone: BRAG

These tips exist because someone engineered something genuinely impressive, and a flat doc summary
betrays that. Lead with the most impressive engineering behind the tip - the clever detection, the
race that had to be closed, the state machine hiding under one sentence - and showcase it. The user
should finish the explanation feeling like they got a tour of the engine room, not a sticker
reading. Concrete mechanics over adjectives: name the events, the gates, the file paths, the exact
order of operations.

## The model fallback note specifically

When Claude Code itself moves the session away from a Fable model, or back to it, the model gets a hidden note with the
next prompt. The user sees only Claude Code's own message about the switch. When they ask about it, read
`${CLAUDE_PLUGIN_ROOT}/hooks/fallback.ts` and explain from there which switches count, what the note tells the model, and
that `oh-my-claude:architect` stays available for consultation. A switch the user makes with `/model` is their own choice
and gets no note.

## Recalled memories specifically

When the user asks how stored memory resurfaces on its own, or about the memory tip that promises it, explain the
recall advisor from `${CLAUDE_PLUGIN_ROOT}/hooks/memory.ts` and the `memory-*.ts` files beside it. This is NOT the periodic save reminder:
`memory.nudge` asks the agent to WRITE memory every N user prompts, while recall only READS
memory and hands one hint back. Keep the two apart in the explanation. Read the code for the numbers, and cover:

1. **Candidate collection**: a word search over the notes in Claude Code's auto memory folder. No match, no model call.
2. **The judge**: a short run of the model of the `quick` category that may search and read the notes, only when a note is
   new to it. Its instruction is that silence is the default: it speaks only when a stored memory would change the agent's
   next action. Topical similarity alone is rejected.
3. **Limits**: `memory.recall.enabled`, `memory.recall.max_items` and `memory.recall.tool_budget` in this plugin's settings.
4. **Hint contract**: one factual sentence about a note the judge was offered. Secret-like text is rejected, and a memory surfaces at most
   once per session.
5. **Delivery**: a `<recalled-memory>` block that says the memory is a hint, not current state, and must be
   verified. It rides along with the next tool result or prompt.
6. **The visible half**: the `MEMORY` block of the side panel, opened with `/side-panel`, counts the judge's wakes and the notes that surfaced.

What's worth bragging about: a judge that finds nothing says nothing, and that silence
is the designed outcome, not a failure. Turn the whole thing off with
`memory.recall.enabled: false`.
