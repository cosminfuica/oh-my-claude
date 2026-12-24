# Waiting for CI and workflow runs

**SUBSCRIBE TO THE END STATE AND KEEP WORKING.** Never use `gh pr checks --watch`, `gh run watch`, a `while sleep` loop, one fixed sleep followed by a single check, or repeated `pr checks` calls. Each of those either holds a foreground tool call or guesses when CI ends.

## Pick the shape by how long the wait can run

**Under about 4 minutes: run it in the foreground.** Pass Bash a `timeout` of 300000, because its default is 2 minutes.

```sh
node "<skill-root>/scripts/github.mjs" pr wait --repo o/n --number 42 --head-sha <sha> --timeout-minutes 4
```

**Longer (full CI, release workflows): the same command in the background.** Call Bash with `run_in_background: true` and a `timeout` of 3480000 (58 minutes). Its end is the event that wakes you: the notification names the exit status and the output file, and that file holds the JSON. Replace `<skill-root>` with this skill's own directory, as in SKILL.md.

```sh
node "<skill-root>/scripts/github.mjs" pr wait --repo o/n --number 42 --head-sha <sha> --timeout-minutes 55
```

- **Let the wait finish before Bash stops it.** A session that runs unattended stops a background command after 30 minutes or less unless you pass `timeout`, and after 7,200,000 ms (2 hours) at the latest. Keep `--timeout-minutes` times 60,000 below that `timeout`, so the program can still print its verdict.
- Keep working on whatever does not depend on the result. When the notification arrives, read the output file for `verdict`, `failing` (name, state, `runId`, url), `pending` and `headSha`.
- For a run id, use `run wait --repo o/n --run-id <id>` the same way. It returns `verdict`, `run` and `failedJobs` with their failed steps.
- A wait ends with the session. After a restart, start it again on the same head.
- **THE EXIT STATUS FOLLOWS THE VERDICT**, as gh's does: `pr wait` and `run wait` exit 0 for `pass`, 8 for `timeout` and 1 for any other verdict; `pr checks` exits 1 when a returned check failed or was cancelled, 8 when one is pending, else 0. So `pr wait ... && <next step>` stops on red. A background command that ends with status 1 or 8 is an answer, not a crash.
- One wait is one background command. Use Monitor instead when a single watch has to report more than once, for example on every new comment.

**From an MCP client:** `pr_wait` and `run_wait` block for the whole wait, so give the call a timeout above `timeoutMinutes`.

## Inputs that decide the result

- **PASS `--head-sha` WHENEVER THE WAIT GUARDS A MERGE.** Take it from the `pr view` you verified, or from `git rev-parse HEAD` right after your own push. A fresh push takes a few seconds to show on the PR, so a mismatch counts as still starting for `--grace-seconds` (default 120). A head that still differs after that returns `head_moved`, instead of green checks for a commit you never looked at.
- **RUN ONE WAIT PER PR AT A TIME.** Each `pr wait` poll is one GraphQL call against a shared budget.
- Defaults: poll every 30 s (minimum 10), `--timeout-minutes` 60 (always pass your own), `--fail-fast` on. Zero checks count as still starting for `--grace-seconds`, then return `no_checks`.
- Inside `--grace-seconds`, `pass` needs the same set of checks on two polls in a row, and the base branch's required checks that have not reported count as `pending`; so a wait started right after a push does not pass on one early status. A check re-run on the same head counts once, by its newest run.
- `run wait` needs a run id. Get it from a `pr checks` check's `runId` or from a `run list` item's `id` after `run dispatch`. After `run rerun`, pass `--attempt` (the previous attempt + 1) so the old attempt's result is not read.

## After the verdict

| Verdict | Next step |
|---|---|
| `pass` | `pr merge --match-head-sha <headSha of the result>`. A head that moved since then refuses with kind `conflict`. |
| `fail` | `run logs --run-id <runId from failing> --grep '##\[error\]'` shows the cause. Fix it at the root, push, then start a new wait on the new head. |
| `head_moved` | Someone pushed. Re-read `pr view`, verify again, and wait on the new `headSha`. |
| `no_checks` | **DO NOT MERGE ON AN EMPTY ROLLUP.** Check that the workflows trigger for this branch or event with `run list --sha <sha>`. |
| `timeout` | Read `pending` and inspect the runs with `run view`. If checks are still pending on the same head, start only the wait again. If the head changed, verify it first. **Do not restart CI.** |
