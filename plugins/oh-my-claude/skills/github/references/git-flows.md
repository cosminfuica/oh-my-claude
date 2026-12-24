# git and GitHub in one chain

`git` owns the clone and the program owns GitHub. Run what belongs together in ONE Bash call, so a value read on one side is the value the other side acts on: **the SHA you pushed is the SHA you wait on and the SHA you merge.** A flow split over several calls re-reads state between them and acts on a head somebody else moved.

Every chain below starts from this setup, at the top of the same Bash call. Replace `<skill-root>` as in SKILL.md.

```sh
github() { node "<skill-root>/scripts/github.mjs" "$@"; }
field() { node -p "JSON.parse(require('fs').readFileSync(0, 'utf8'))$1"; } # one value of a JSON answer: field .headSha <<< "$pr"
R=/abs/path/to/clone repo=owner/name number=12                             # the shell's folder is rarely the repo you mean
```

Independent reads go into one message as parallel Bash calls. `--pick` keeps only the fields the next decision needs.

## Where this branch stands

Before pushing, reviewing or answering "is it green": local state, the PR for this branch and its checks, in one read.

```sh
branch=$(git -C "$R" rev-parse --abbrev-ref HEAD)
git -C "$R" status --short --branch
git -C "$R" rev-parse HEAD
pr=$(github pr list --repo "$repo" --head "$branch" --state all --limit 5 --pick number,state,base,headSha) && printf '%s\n' "$pr"
number=$(field '.items[0]?.number ?? ""' <<< "$pr")
[ -z "$number" ] || github pr checks --repo "$repo" --number "$number" --pick headSha,counts
```

A PR `headSha` that is not your `HEAD` means you have unpushed commits, or someone else pushed.

## Push, open the PR, wait, merge

The whole delivery as one chain. `sha` comes from the remote after the push, and nothing later re-reads it. Write the body to a file first, put its path in `body` and the title in `title`, and pass Bash a `timeout` of 300000.

```sh
set -e
branch=$(git -C "$R" rev-parse --abbrev-ref HEAD)
git -C "$R" push -u origin "$branch"
sha=$(git -C "$R" ls-remote origin "refs/heads/$branch" | cut -c1-40)
number=$(github pr create --repo "$repo" --head "$branch" --base main --title "$title" --body-file "$body" | field .number)
github pr wait --repo "$repo" --number "$number" --head-sha "$sha" --timeout-minutes 4 --pick verdict,headSha,failing
github pr merge --repo "$repo" --number "$number" --match-head-sha "$sha"
```

The exit status follows the verdict, so `set -e` stops the chain before the merge on anything but `pass`. CI that runs longer than 4 minutes: keep the lines up to `pr create`, print `$number` and `$sha`, then start the background wait from [waiting.md](waiting.md) with the same SHA and merge when it reports `pass`. A later push to the same PR is the same chain without `pr create`.

## CI is red: from the failed check to the file in your clone

```sh
out=$(mktemp -d)
github pr checks --repo "$repo" --number "$number" --only fail > "$out/checks.json" || true # exits 1 on a red check
field '.checks.map((c) => `${c.name}  ${c.runId ?? c.url}`).join("\n")' < "$out/checks.json"
for run in $(field '.checks.map((c) => c.runId).filter(Boolean).join("\n")' < "$out/checks.json" | sort -u); do
  github run logs --repo "$repo" --run-id "$run" --grep '##\[error\]|\(fail\)|FAILED|Error:' --tail 80
done > "$out/logs.json"
tail -n 120 "$out/logs.json"
grep -oE '[A-Za-z0-9_./-]+\.(tsx?|m?js|py|go|rs)\b' "$out/logs.json" | sed 's#^.*/work/[^/]*/[^/]*/##' | sort -u > "$out/named"
git -C "$R" ls-files | grep -Fxf "$out/named"
```

`pr checks` returns its rows in `checks`, not `items`. The last command prints the files the failing logs name that exist in your clone: open those first. A check with no Actions run (`runId` null) has no log; read its `url`, or `commit checks` then `check annotations` for the line.

## Read someone's PR against your clone, without switching branches

```sh
pr=$(github pr view --repo "$repo" --number "$number" --no-body --pick title,mergeState,base,baseSha,headSha) && printf '%s\n' "$pr"
base=$(field .baseSha <<< "$pr") head=$(field .headSha <<< "$pr")
git -C "$R" fetch origin "$(field .base <<< "$pr")" "refs/pull/$number/head"
git -C "$R" diff --stat "$base...$head"
github pr files --repo "$repo" --number "$number" --pick path
github pr reviews --repo "$repo" --number "$number" --unresolved-only
```

After the fetch, `git show <headSha>:<path>` reads any file at the PR head and `git diff <baseSha>...<headSha> -- <path>` shows one file's change, while your worktree stays where it was. `pr checkout` is for when you need to run the code.

## Will it merge cleanly, and how far behind is it

```sh
pr=$(github pr view --repo "$repo" --number "$number" --no-body --pick base,headSha)
base=$(field .base <<< "$pr") head=$(field .headSha <<< "$pr")
git -C "$R" fetch origin "$base" "refs/pull/$number/head"
github repo compare --repo "$repo" --base "$base" --head "$head" --pick ahead,behind
git -C "$R" merge-tree --write-tree --name-only "$head" "origin/$base"
```

`merge-tree` touches neither the worktree nor the index. Exit 1 lists the conflicted paths after the tree id; exit 0 means a clean merge. `behind` above 0 with no conflicts: `pr update-branch --repo "$repo" --number "$number" --expected-head-sha "$head"`.

## Which pull request brought this line in

```sh
sha=$(git -C "$R" log -S "$needle" --format=%H -1 -- "$file") # or: blame -L <a>,<b> --porcelain -- <file>
github api rest --path "repos/$repo/commits/$sha/pulls" --pick number,title,merged_at,html_url
```

No typed operation maps a commit to its pull requests, so this is one of the few places `api rest` is right. Then `pr view --number <n> --comments 5` gives the discussion that explains the line.

## What merged since the last release

```sh
tag=$(github release view --repo "$repo" | field .tag) # no --tag: the latest
git -C "$R" fetch origin --tags main
git -C "$R" log --first-parent --format='%h %s' "$tag..origin/main"
github release notes --repo "$repo" --tag v-next --previous-tag "$tag" --target main | field .body
```

`release notes` previews the notes GitHub would generate and creates nothing; `--tag` may be a name that does not exist yet.

## Merge a stacked parent without closing its children

With delete-branch-on-merge, merging a parent deletes its branch, and an open child that targets it can be closed instead of retargeted. Retarget first, then merge the parent on the head you verified.

```sh
set -e
parent=$(github pr view --repo "$repo" --number "$number" --no-body --pick head,base,headSha)
base=$(field .base <<< "$parent") head=$(field .head <<< "$parent") sha=$(field .headSha <<< "$parent")
children=$(github pr list --repo "$repo" --base "$head" --state open --pick number)
for child in $(field '.items.map((pr) => pr.number).join("\n")' <<< "$children"); do
  github pr edit --repo "$repo" --number "$child" --base "$base" --pick number
done
github pr merge --repo "$repo" --number "$number" --match-head-sha "$sha"
```
