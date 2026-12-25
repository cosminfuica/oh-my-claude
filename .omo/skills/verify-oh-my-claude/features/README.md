# Verification map of oh-my-claude

This folder is the maintained source for verifying what a user can do with the plugin. Read this page before you drive the app, then use the file of the feature as the recipe.

## Baseline preconditions

- `lab` is the shell function from [SKILL.md](../SKILL.md), with a folder of its own for this run.
- `lab start` ended with `ok:`, with the options that the recipe names.
- `lab doctor` names the plugin folder of the checkout that you want to verify.

## Driving conventions

- Start every recipe in a new lab. The plugin remembers a session's state, so a second recipe in the same lab proves less.
- Take every command literally. Keep the quotes.
- Queue the model's answers before you type the prompt that uses them.
- Wait for a text, never for a time.
- A slash command that you type while a turn runs works at once, but Claude Code shows its answer only when the turn is over.

## Proof and skip reporting

- Save with `lab save <feature>/<sub-feature>` while the action and its result are on the screen.
- Name the entry point that you used. A proof through one entry point does not cover the others.
- Report a step that did not work with the command and what `lab wait` printed. Do not change the recipe to make it pass.

## Feature entry contract

Each file starts with a title and one paragraph on what the user sees. Four sections follow in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with lab`, and `Gotchas`. The third starts with `Preconditions:` and pairs each action with an exact command and a result that you can observe.

## Features

- [Ultrawork](./ultrawork.md) covers the `ulw` keyword, `/ultrawork`, and mentions that must not count.
- [Automatic turns](./automatic-turns.md) covers a work plan that goes on by itself, `/stop-continuation` and `/stop-all`.
- [To-dos and goal](./todos-and-goal.md) covers the list above the prompt box, `/todo`, and `/goal`.
- [Open questions](./open-questions.md) covers a question that waits above the prompt box and the four ways to answer it.
- [Memory](./memory.md) covers `/remember`, `/search`, `/memory-doctor`, the history, and the check for secrets.

Not mapped yet: `/side-panel`, `/handoff`, `/ulw-plan`, `/ulw-execute`, `/ulw-loop`, `/ulw-research`, `mass ulw`, `/hyperplan`, `/review-work`, `/files`, `/rules`, `/agreements`, `/people`, `/dream`, `/reflect`, `/goal-wake`, the kill guard, the language servers, and the settings file.
