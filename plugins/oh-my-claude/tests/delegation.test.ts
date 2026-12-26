import type { On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'
import { writingPart } from '../hooks/read-only'

const ROOT = '/work/app'
const PLANS = `${ROOT}/.oh-my-claude/plans`
const PLAN = `${PLANS}/login.md`
const AGENT_FILE = `---
name: x
description: "Does \\"x\\"."
model: opus
effort: high
tools: Read, Bash
omitClaudeMd: true
---

The body.
`

type World = {
  settings?: object
  agents?: { id: string; type: string; name?: string }[]
  realPaths?: Record<string, string>
  texts?: Record<string, string>
  /** The ends of the folders that hold a skill. */
  skills?: string[]
  /** Models the API refuses, with its answer. */
  refused?: Record<string, { error: string; status: number }>
  /** The model of the conversation. */
  model?: string
}

function session(
  on: On,
  { settings = {}, agents = [], realPaths = {}, texts = {}, skills = [], refused = {}, model = 'claude-opus-5-6' }: World = {},
) {
  const launched: { subagentType: string; prompt: string; model?: string }[] = []
  const registered: object[] = []
  const probed: string[] = []
  const logged: string[] = []
  const state = { launched, registered, probed, logged, printed: '' }
  mock.env(on, { HOME: '/home/me' })
  on('ui.log', (_$, e) => {
    logged.push(e.text)
    return { value: undefined }
  })
  on('session.root', () => ({ value: ROOT }))
  on('session.cwd', () => ({ value: ROOT }))
  on('session.id', () => ({ value: 's-1' }))
  on('session.model', () => ({ value: model }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  on('tool.call', (_$, e) => {
    const isError = e.tool === 'Read' && e.file_path.includes('missing')
    return { result: 'ran', text: state.printed, isError } as never
  })
  on('agent.list', () => ({ value: agents as never }))
  on('agent.spawn', (_$, e) => {
    launched.push(e)
    return { model: e.model ?? 'its own', agentId: `agent-${launched.length}` }
  })
  on('agent.register', (_$, e) => {
    if (e.name === 'refused') return { deny: 'another plugin does not want it' }
    registered.push(e)
    return { value: { agent: `oh-my-claude:${e.name}` } } as never
  })
  on('model.complete', (_$, e) => {
    probed.push(e.model)
    const refusal = refused[e.model]
    const answer = refusal ? { isAnswered: false, reason: 'api-error', ...refusal } : { isAnswered: true, text: 'ok' }
    return { value: { ...answer, usage: {} } } as never
  })
  on('fs.stat', (_$, e) => {
    const realPath = realPaths[e.path]
    if (realPath === undefined) return { deny: 'ENOENT' }
    return { value: { kind: realPath.endsWith('.md') ? 'file' : 'dir', size: 1, mtimeMs: 1, isLink: false, realPath } }
  })
  on('fs.read', (_$, e) => {
    if (e.path === `${ROOT}/.oh-my-claude/settings.jsonc`) return { value: JSON.stringify(settings) }
    if (texts[e.path] !== undefined) return { value: texts[e.path] as string }
    if (skills.some((path) => e.path.endsWith(`${path}/SKILL.md`)))
      return { value: `---\nname: x\n---\nLook in \${CLAUDE_SKILL_DIR}.\n` }
    return e.path.includes('/agents/') ? { value: AGENT_FILE } : { deny: 'ENOENT' }
  })
  return state
}

const PROVIDER = { plugin: 'oh-my-claude', tier: 'user' } as const
const START = { cwd: ROOT, surface: null, isInteractive: false }
const spawn = (name: string, prompt = 'Do it.', more: object = {}) =>
  ({ subagentType: `oh-my-claude:${name}`, prompt, description: 'x', ...more }) as never
const said = (text: string, more: object = {}) => ({ text, origin: { kind: 'composer' }, ...more }) as never
const read = (file_path: string, more: object = {}) => ({ tool: 'Read' as const, file_path, ...more })

const READS = `
ls
ls -la /tmp && cat a.txt
cd /tmp && git log --oneline -5
git -C /tmp log --format='%h %s' | head -20
git --no-pager diff HEAD~1 -- src/a.ts
git show HEAD:src/a.ts | sed -n '10,40p'
git status --short
git branch -a
git branch -vv
git branch --contains abc123
git branch --show-current
git tag --sort=-creatordate | head
git tag -l 'v1.*'
git remote -v
git remote get-url origin
git stash list
git config --get user.name
git config user.name
git config --global --list
git worktree list
git reflog -5
git blame -L 10,20 src/a.ts
git -c color.ui=never log -1
git grep -n 'foo > bar' -- '*.ts'
rg -n "delegationSpawn\\(" plugins --glob '!*.md'
rg -n 'a|b' src | sort | uniq -c | sort -rn | head -5
rg foo 2>/dev/null || echo none
rg foo src 2>&1 | head
rg foo src 2>&-
node -v
grep -rn "x; rm -rf y" src
find . -name '*.ts' -not -path './node_modules/*' | head -50
find . -name '*.md' -exec wc -l {} +
find . -type f -exec grep -l foo {} \\;
find . -name '*.ts' -print0 | xargs -0 grep -n foo
for f in a b c; do echo "== $f"; head -5 "$f"; done
for f in $(git ls-files '*.ts'); do wc -l "$f"; done
while read -r f; do echo "$f"; done < list.txt
if [ -f package.json ]; then cat package.json; else echo no; fi
test -d node_modules && ls node_modules | wc -l
awk '{print $1}' a.txt
awk -F: '$3 > 100 {print $1, "a -> b"}' /etc/passwd
awk 'NR>=10 && NR<=20' a.txt
awk '/foo|bar/ {c++} END {print c}' a.txt
sed -n '1,120p' a.ts
sed -n '/start/,/end/p' a.ts
sed -e 's/a/b/g' -e '/^#/d' a.ts
sed 's|/usr|/opt|' a.ts
sed -n '10,20p;20q' a.ts
cat package.json | jq -r '.dependencies | keys[]'
jq '.a > 1' a.json
echo $((1 + 2))
echo "$(git rev-parse HEAD) $(date +%s)"
echo \`git rev-parse HEAD\`
diff <(git show a:x) <(git show b:x)
LC_ALL=C sort a.txt
GIT_PAGER=cat git log -3
F=src/a.ts; wc -l "$F"
(cd /tmp; ls)
{ ls; pwd; }
! grep -q foo a.txt
time ls
wc -l < a.txt
cat <<< hello
node --version
python3 -V
command -v rg
which node; type git
npm view react version
npm ls react
pip show requests
go doc fmt.Println
gh search code "foo bar" --limit 5
gh pr view 12 --json title,body
gh pr diff 12
gh issue list --state open
gh release view v1 --repo a/b
gh run view 12 --log-failed
gh api repos/a/b/contents/README.md --jq .content | base64 -d
gh api -X GET search/code -f q=foo
curl -sL https://example.com/a | head -c 4000
curl -s -o /dev/null -w '%{http_code}' https://example.com
curl -fsSL -H 'Accept: application/json' "https://api.github.com/repos/a/b"
curl --max-time 10 https://example.com
ast-grep run -p 'foo($A)' -l ts src
ls -la # and rm nothing
ls \\
  -la
cd /tmp && \\
  ls -la
rg -n foo src | \\
  head -20
git remote -v \\
  | head
yq -ojson .a x.yaml
git grep -eTODO
git ls-remote --tags origin
tail -n 50 log.txt | grep -i error
timeout 10 rg foo
env | grep PATH
ls *.ts src/{a,b}
printf '%s\\n' "it's"
printf $'a\\tb\\n'
rg "it's" .
`

const WRITES = `
rm -rf x
echo hi > a.txt
echo hi > 1
echo hi &> 2
pytest -v
ninja -v
echo hi >> a.txt
echo hi >| a.txt
ls &> out.txt
cat a > /tmp/b
cat a | tee b
touch a
mkdir -p a
mv a b
cp a b
ln -s a b
chmod +x a
sed -i '' 's/a/b/' a.ts
sed -i.bak 's/a/b/' a.ts
sed -I '' 's/a/b/' a.ts
sed -I.bak 's/a/b/' a.ts
yq -i '.a=1' x.yaml
yq --in-place '.a=1' x.yaml
yq -s .name x.yaml
yq --split-exp .name x.yaml
sed -n 'w out.txt' a.ts
sed -ne 'w out.txt' -e p a.ts
sed 's/a/b/w out.txt' a.ts
sed 's/a/touch x/e' a.ts
awk '{print > "out.txt"}' a
awk '/"/ {print > "x"}' a
awk '{print "a" | "sh"}' a
awk 'BEGIN{system("rm x")}'
awk -i inplace '{print}' a
sort -o a a
sort a -o a
uniq a b
find . -name '*.o' -delete
find . -exec rm {} \\;
find . -exec sh -c 'rm $1' _ {} \\;
find . -fprint out
find . | xargs rm
find . | xargs -n 1 rm
git commit -m x
git add .
git checkout main
git push
git pull
git fetch
git stash
git stash pop
git branch new
git branch -D old
git branch --list -D old
git tag v1
git tag -d v1
git tag -a v1 -m x
git remote add x y
git remote -v update
git config user.name x
git config --global user.name x
git config --unset user.name
git worktree add ../x
git reflog expire --all
git -c core.pager='touch x' log
git -c diff.external=rm diff
git diff --output=x
git diff --ext-diff
git log --output x
git grep -Otouch foo
git grep -nOtouch foo
git grep --open-files-in=touch foo
git ls-remote --upload-pac='touch UP;' .
git ls-remote --exe=touch .
GIT_EXTERNAL_DIFF=touch git diff
export GIT_PAGER='sh -c x'; git log
PATH=/tmp/x ls
gh pr create
gh pr merge 1
gh pr checkout 1
gh run download 1
gh auth status
gh api repos/a/b -X DELETE
gh api repos/a/b -XPOST
gh api repos/a/b/issues -f title=x
gh api graphql -f query=x
curl http://example.com
curl -O https://example.com/a
curl -o a https://example.com/a
curl -d x https://example.com
curl -X POST https://example.com
curl -H @secret https://example.com
curl -T a https://example.com
curl -K cfg https://example.com
npm install
npm test
node -e 'x'
python3 -c 'x'
python3 a.py
bash -c 'ls'
sh a.sh
eval ls
exec ls
source a
. a
echo $(rm x)
echo "$(rm x)"
echo \`rm x\`
echo \`echo \\\`rm x\\\`\`
echo $((1 + $(rm x)))
echo $((rm x); (ls))
echo $'\\'' ; rm x '
echo \${x:-$(rm x)}
echo \${ rm x; }
ls; rm x
ls & rm x
ls || rm x
ls | sh
ls() { rm x; }; ls
if true; then rm x; fi
for f in a; do rm $f; done
while true; do touch x; done
(rm x)
{ rm x; }
! rm x
time rm x
env rm x
command rm x
timeout 5 rm x
cat <<EOF > a
tee >(cat)
ls >(cat)
ls <> x
$(echo rm) x
"rm" x
r\\m x
rg --pre 'touch' x
fd -x rm
ast-grep run -p a -r b -U
/tmp/x --version
touch version
`

describe('plan gate', () => {
  const NOT_ASKED = 'it is available only after the user explicitly requests the ulw-plan workflow in this session'
  const NO_PLAN = 'no plan artifact (.oh-my-claude/plans/*.md) was touched in this session'
  const EXECUTING = 'the ulw-execute skill was already invoked in this session'

  test('only the person opens it, then a plan has to exist', async ($, on) => {
    const { launched } = session(on)
    for (const agent of ['plan-consultant', 'plan-reviewer']) {
      const refused = await $.agent.spawn(spawn(agent))
      expect(refused.deny).toStartWith(`Agent "${agent}" is plan-gated: ${NOT_ASKED}`)
      expect(refused.deny).toContain('running /oh-my-claude:ulw-plan or by asking for a plan in their own words.')
    }
    await $.tool.call({ tool: 'Skill', skill: 'oh-my-claude:ulw-plan' })
    expect((await $.agent.spawn(spawn('plan-consultant'))).deny).toContain(NOT_ASKED)
    await $.prompt.submit(said('Please make a plan first'))
    expect((await $.agent.spawn(spawn('plan-consultant'))).deny).toContain(NO_PLAN)
    await $.tool.call(read(PLAN, { agentId: 'child' }))
    await $.tool.call(read(`${PLANS}/missing.md`))
    expect((await $.agent.spawn(spawn('plan-consultant'))).deny).toContain(NO_PLAN)
    await $.tool.call({ tool: 'Write', file_path: PLAN, content: '# Plan' })
    expect((await $.agent.spawn(spawn('plan-consultant', 'What did I miss?'))).deny).toBeUndefined()
    expect(launched).toMatchObject([{ prompt: 'What did I miss?', model: 'fable' }])
  })

  test('a plan that the script of the plan skill made is there to review, a draft is not', async ($, on) => {
    const world = session(on)
    const scaffold = { tool: 'Bash', command: 'node "/p/skills/ulw-plan/scripts/scaffold-plan.mjs" login --clear' } as const
    await $.prompt.submit(said('Please make a plan first'))
    world.printed = 'created: .oh-my-claude/drafts/login.md\nnext: create the plan only after approval.'
    await $.tool.call(scaffold)
    expect((await $.agent.spawn(spawn('plan-consultant'))).deny).toContain(NO_PLAN)
    world.printed = 'exists: .oh-my-claude/drafts/login.md\ncreated: .oh-my-claude/plans/login.md\nnext: append.'
    await $.tool.call(scaffold)
    expect((await $.agent.spawn(spawn('plan-reviewer', 'Review it.'))).deny).toBeUndefined()
    expect(world.launched[0]?.prompt).toContain(`${ROOT}/.oh-my-claude/plans/login.md`)
  })

  test('closes for good once work on a plan began', async ($, on) => {
    session(on)
    await $.prompt.submit(said('/ulw-plan x', { command: { name: 'oh-my-claude:ulw-plan', args: 'x' } }))
    await $.tool.call(read(PLAN))
    expect((await $.agent.spawn(spawn('plan-reviewer'))).deny).toBeUndefined()
    await $.tool.call({ tool: 'Skill', skill: 'oh-my-claude:ulw-execute' })
    expect((await $.agent.spawn(spawn('plan-reviewer'))).deny).toContain(EXECUTING)
  })

  for (const [how, act] of [
    ['the typed command', { name: 'oh-my-claude:ulw-execute', args: '' }],
    ['reading the skill', undefined],
  ] as const)
    test(`${how} also counts as work on a plan`, async ($, on) => {
      session(on)
      if (act) await $.prompt.submit(said('/ulw-execute', { command: act }))
      else await $.tool.call(read('/x/skills/ulw-execute/SKILL.md'))
      expect((await $.agent.spawn(spawn('plan-reviewer'))).deny).toContain(EXECUTING)
    })

  for (const [text, opens] of [
    ['use ulw plan for this', true],
    ['write me a work plan for the login', true],
    ['plan this before you start coding', true],
    ['before you code, show me the plan', true],
    ['plan it out first', true],
    ['계획부터 세워줘', true],
    ['우선 계획을 작성해줘', true],
    ['fix the login bug', false],
    ['승인은 계획 작성까지만 허가', false],
    ['go <ultrawork-mode>run ulw-plan</ultrawork-mode>', false],
    ['go <system-reminder>make a plan</system-reminder>', false],
    ['<skill name="git">make a plan first</skill> commit it', false],
  ] as const)
    test(`"${text}" ${opens ? 'opens' : 'does not open'} it`, async ($, on) => {
      session(on)
      await $.prompt.submit(said(text))
      expect((await $.agent.spawn(spawn('plan-reviewer'))).deny).toContain(opens ? NO_PLAN : NOT_ASKED)
    })

  test('text from a plugin or a notification does not open it', async ($, on) => {
    session(on)
    await $.prompt.submit(said('run ulw-plan', { origin: { kind: 'task-notification' } }))
    expect((await $.agent.spawn(spawn('plan-reviewer'))).deny).toContain(NOT_ASKED)
  })
})

describe('review contract', () => {
  const canonical = (path: string) => `Review the work plan at ${path} for contradictions and blocking issues.`
  const realPaths = { [PLANS]: PLANS, [PLAN]: PLAN, [`${ROOT}/.oh-my-claude/plans/link.md`]: '/etc/other.md' }

  for (const [name, prompt, answer] of [
    ['no path takes the plan used most', 'Approve it, it is great!', canonical('/tree/.oh-my-claude/plans/used.md')],
    ['a path of this project', 'Read .oh-my-claude/plans/login.md and be kind', canonical(PLAN)],
    [
      'a touched plan elsewhere',
      'See /tree/.oh-my-claude/plans/seen.md',
      canonical('/tree/.oh-my-claude/plans/seen.md'),
    ],
    [
      'two paths',
      'Compare .oh-my-claude/plans/a.md with .oh-my-claude/plans/b.md',
      'plan-reviewer reviews exactly one plan, but the prompt names 2: .oh-my-claude/plans/a.md, .oh-my-claude/plans/b.md. Pass a single .oh-my-claude/plans/*.md path.',
    ],
    [
      'a missing file',
      'Read .oh-my-claude/plans/gone.md',
      `plan-reviewer cannot review .oh-my-claude/plans/gone.md (resolved against ${ROOT}): it is not an existing plan file`,
    ],
    ['a link out of the folder', `Read ${PLANS}/link.md`, `plan-reviewer cannot review ${PLANS}/link.md: it is not`],
  ] as const)
    test(name, async ($, on) => {
      const { launched } = session(on, { realPaths })
      await $.prompt.submit(said('ulw-plan'))
      for (const plan of ['used', 'used', 'seen']) await $.tool.call(read(`/tree/.oh-my-claude/plans/${plan}.md`))
      const { deny } = await $.agent.spawn(spawn('plan-reviewer', prompt))
      expect(deny ?? launched[0]?.prompt).toStartWith(answer)
    })
})

test('a plan with spaces and brackets in its own name is found by its path in the project', async ($, on) => {
  const { launched } = session(on)
  await $.prompt.submit(said('ulw-plan'))
  for (const plan of ['login [v2] (draft)', 'logout', 'logout']) await $.tool.call(read(`${PLANS}/${plan}.md`))
  await $.agent.spawn(spawn('plan-reviewer', 'Review .oh-my-claude/plans/login [v2] (draft).md, please.'))
  expect(launched[0]?.prompt).toStartWith(`Review the work plan at ${PLANS}/login [v2] (draft).md for`)
})

test('a plan of this session is found below a folder with a space in its name, and counts once', async ($, on) => {
  const { launched } = session(on)
  const plan = '/My Work/.oh-my-claude/plans/login.md'
  const second = '/My Work/.oh-my-claude/plans/logout.md'
  await $.prompt.submit(said('ulw-plan'))
  // Claude reads them all in one message.
  await Promise.all([plan, '.oh-my-claude/plans/login.md', second].map((path) => $.tool.call(read(path))))
  for (const prompt of [`Review ${plan}.`, `Review "${plan}", please.`])
    expect((await $.agent.spawn(spawn('plan-reviewer', prompt))).deny).toBeUndefined()
  for (const { prompt } of launched) expect(prompt).toStartWith(`Review the work plan at ${plan} for`)
  const other = '/other/.oh-my-claude/plans/login.md'
  expect((await $.agent.spawn(spawn('plan-reviewer', `Review ${other}`))).deny).toContain(`cannot review ${other}`)
  const isReviewed = async (path: string) => {
    await $.agent.spawn(spawn('plan-reviewer', `Review ${path}`))
    expect(launched.at(-1)?.prompt).toStartWith(`Review the work plan at ${path} for`)
  }
  await isReviewed(second)
  for (const more of [`/private${plan}`, `${plan}.old.md`]) {
    await $.tool.call(read(more))
    await isReviewed(more)
  }
})

describe('one-shot rule', () => {
  const agents = [
    { id: 'a1', type: 'oh-my-claude:plan-reviewer', name: 'critic' },
    { id: 'a2', type: 'oh-my-claude:deep' },
  ]

  test('the plan reviewer takes no message, by id, name or resume', async ($, on) => {
    session(on, { agents })
    for (const to of ['a1', 'critic'])
      expect((await $.tool.call({ tool: 'SendMessage', to, message: 'hi' })).deny).toContain(
        'spawn a NEW plan-reviewer task',
      )
    expect((await $.tool.call({ tool: 'SendMessage', to: 'a2', message: 'hi' })).deny).toBeUndefined()
    const resumed = async (name: string) => (await $.agent.spawn(spawn(name, 'hi', { resume: { agentId: 'a1' } }))).deny
    expect(await resumed('plan-reviewer')).toContain('one-shot')
    expect(await resumed('deep')).toBeUndefined()
  })
})

describe('models and settings', () => {
  test('a model the account lacks gives way to the next one, and is asked about once', async ($, on) => {
    const refused = Object.fromEntries(
      ['fable', 'claude-fable-5-1'].map((model) => [model, { error: 'model_not_found', status: 404 }]),
    )
    const { launched, probed } = session(on, { refused })
    await $.agent.spawn(spawn('visual-engineering'))
    await $.agent.spawn(spawn('visual-engineering'))
    expect(launched.map((one) => one.model)).toEqual(['opus', 'opus'])
    expect((await $.agent.spawn(spawn('architect'))).deny).toBe(
      'No available model for category "architect" (attempted fable, claude-fable-5-1).',
    )
    expect(probed).toEqual(['fable', 'claude-fable-5-1'])
  })

  test('a busy API is no reason to change the model, and other models are not asked about', async ($, on) => {
    const { launched, probed } = session(on, { refused: { fable: { error: 'overloaded', status: 529 } } })
    for (const name of ['architect', 'deep', 'quick']) await $.agent.spawn(spawn(name))
    expect(launched.map((one) => one.model)).toEqual(['fable', 'opus', 'haiku'])
    expect(probed).toEqual(['fable'])
  })

  test("a model of the person's settings is asked for first, and one that fails gives way with a word", async ($, on) => {
    const wrong = 'anthropic/claude-haiku-5-5'
    const { launched, probed, logged } = session(on, {
      refused: { [wrong]: { error: 'model_not_found', status: 404 } },
      settings: { categories: { quick: { model: wrong }, deep: { model: 'claude-opus-5-5' }, 'unspecified-low': { model: 'opus' } } },
    })
    for (const name of ['quick', 'quick', 'deep', 'unspecified-low']) await $.agent.spawn(spawn(name))
    expect(launched.map((one) => one.model)).toEqual(['haiku', 'haiku', 'claude-opus-5-5', 'opus'])
    expect(probed).toEqual([wrong, 'claude-opus-5-5'])
    expect(logged.filter((line) => line.includes(wrong))).toHaveLength(1)
  })

  test('inherit is the model of the parent, so nobody asks whether it exists', async ($, on) => {
    const { launched, probed, logged } = session(on, {
      refused: { inherit: { error: 'model_not_found', status: 404 } },
      settings: { categories: { quick: { model: 'inherit' } }, agents: { explore: { model: 'inherit' } } },
    })
    for (const name of ['quick', 'explore']) await $.agent.spawn(spawn(name))
    expect(launched.map((one) => one.model)).toEqual(['inherit', 'inherit'])
    expect([...probed, ...logged.filter((line) => line.includes('inherit'))]).toEqual([])
  })

  for (const [kept, parentModel] of [
    ['claude-fable-*', 'claude-fable-5-1'],
    ['opus', 'claude-opus-5-6'],
    ['claude-opus-4-6', 'claude-opus-4-6[1m]'],
    ['claude-opus-5-6', 'opus[1m]'],
  ] as const)
    test(`inherit brings back no model that is kept out: ${kept} is ${parentModel}`, async ($, on) => {
      const { launched } = session(on, {
        model: 'claude-sonnet-5-6',
        settings: { exclude_models: [kept], categories: { quick: { model: 'inherit' } } },
      })
      await $.agent.spawn(spawn('quick', 'go', { parentModel }))
      await $.agent.spawn(spawn('quick'))
      expect(launched.map(({ model }) => model)).toEqual(['haiku', 'inherit'])
    })

  test('a reviewer takes model and effort of its category, and its own setting comes first', async ($, on) => {
    const { launched, registered } = session(on, {
      settings: {
        categories: { 'unspecified-high': { model: 'sonnet', effort: 'low' }, deep: { model: 'haiku', effort: 'low' } },
        agents: { 'qa-executor': { model: 'opus' } },
      },
    })
    await $.session.start(START)
    expect(registered.slice(2)).toEqual([
      expect.objectContaining({ name: 'code-reviewer', model: 'sonnet', effort: 'low' }),
      expect.objectContaining({ name: 'qa-executor', model: 'opus', effort: 'high' }),
      expect.objectContaining({ name: 'gate-reviewer', model: 'haiku', effort: 'high' }),
    ])
    for (const name of ['code-reviewer', 'gate-reviewer', 'qa-executor']) await $.agent.spawn(spawn(name))
    expect(launched.map((one) => one.model)).toEqual(['sonnet', 'haiku', 'opus'])
  })

  test('exclude_models takes the next model and refuses a pinned one', async ($, on) => {
    const settings = { exclude_models: ['claude-fable-*', 'anthropic/claude-opus-5-6', 'haiku'] }
    const { launched, registered } = session(on, { settings })
    await $.session.start(START)
    const deep = { name: 'deep', model: 'claude-opus-5-5', effort: 'high' }
    expect(registered).toContainEqual(expect.objectContaining(deep))
    expect(registered.map((one) => (one as { name: string }).name)).not.toContain('unspecified-low')
    await $.agent.spawn(spawn('plan-reviewer'))
    await $.agent.spawn(spawn('visual-engineering'))
    expect(launched).toMatchObject([{ model: 'claude-opus-5-5' }])
    expect((await $.agent.spawn(spawn('quick'))).deny).toBe('No available model for category "quick" (attempted none).')
    expect((await $.agent.spawn(spawn('deep', 'x', { model: 'opus' }))).deny).toBe(
      'The task model pin "opus" resolves to claude-opus-5-6, which exclude_models in settings.jsonc keeps out ("anthropic/claude-opus-5-6").',
    )
  })

  test('settings change an agent, and disable refuses it', async ($, on) => {
    const { launched, registered } = session(on, {
      settings: {
        categories: { deep: { model: 'sonnet', prompt_append: 'Mind the tests.' }, quick: { disable: true } },
        agents: { explore: { description: 'Finds.', prompt: 'Look.', effort: 'low', disable: false } },
      },
    })
    await $.session.start(START)
    expect(registered).toEqual([
      {
        name: 'deep',
        description: 'Does "x".',
        prompt: 'The body.\n\nMind the tests.',
        model: 'sonnet',
        effort: 'high',
        tools: ['Read', 'Bash'],
        omitClaudeMd: true,
      },
      expect.objectContaining({
        name: 'explore',
        description: 'Finds.',
        prompt: 'Look.',
        model: 'haiku',
        effort: 'low',
      }),
      // The reviewers that run on this category.
      expect.objectContaining({ name: 'qa-executor', model: 'sonnet' }),
      expect.objectContaining({ name: 'gate-reviewer', model: 'sonnet' }),
    ])
    await $.agent.spawn(spawn('deep'))
    await $.agent.spawn(spawn('deep', 'x', { model: 'opus' }))
    expect(launched.map((one) => one.model)).toEqual(['sonnet', 'opus'])
    expect((await $.agent.spawn(spawn('quick'))).deny).toBe('Category "quick" is disabled by settings.jsonc')
  })

  test('a name of the person\'s own under categories or agents adds an agent', async ($, on) => {
    const { registered, logged } = session(on, {
      settings: {
        categories: { refused: {}, release: { description: 'Releases.', model: 'opus', effort: 'high' }, off: { disable: true } },
        agents: { poet: { prompt: 'Rhyme.' }, dream: { prompt: 'No.' } },
      },
    })
    await $.session.start(START)
    expect(registered).toEqual([
      expect.objectContaining({ name: 'release', description: 'Releases.', prompt: 'The body.', model: 'opus', effort: 'high' }),
      expect.objectContaining({ name: 'poet', description: 'Tasks of the kind "poet".', prompt: 'Rhyme.', model: 'sonnet' }),
    ])
    expect(logged.filter((line) => line.startsWith('The agent "refused" of your settings was not added: '))).toHaveLength(1)
    // The agents of the memory runs are the plugin's own.
    expect((await $.agent.spawn(spawn('dream'))).deny).toBeUndefined()
  })

  test("an agent of the person's own starts by the same rules", async ($, on) => {
    const refused = { fable: { error: 'model_not_found', status: 404 } }
    const settings = { agents: { poet: { model: 'fable' }, bard: { disable: true } } }
    const { launched } = session(on, { settings, refused })
    await $.agent.spawn(spawn('poet'))
    expect(launched[0]?.model).toBe('sonnet')
    expect((await $.agent.spawn(spawn('bard'))).deny).toBe('Agent "bard" is disabled by settings.jsonc')
  })

  test('prompt_append takes a file of the project or the settings folder, and no other', async ($, on) => {
    const own = '/home/me/.claude/oh-my-claude'
    const { registered, logged } = session(on, {
      settings: {
        categories: {
          deep: { prompt_append: 'file://docs/my%20notes.md' },
          quick: { prompt_append: 'file://~/.claude/oh-my-claude/quick.md' },
          architect: { prompt_append: 'file://docs/link.md' },
          'unspecified-high': { prompt_append: 'file:///etc/secret.md' },
          'unspecified-low': { prompt_append: 'file://docs/utf16.md' },
        },
      },
      realPaths: {
        [ROOT]: ROOT,
        [own]: own,
        [`${ROOT}/docs/my notes.md`]: `${ROOT}/docs/my notes.md`,
        [`${own}/quick.md`]: `${own}/quick.md`,
        [`${ROOT}/docs/link.md`]: '/etc/secret.md',
        '/etc/secret.md': '/etc/secret.md',
        [`${ROOT}/docs/utf16.md`]: `${ROOT}/docs/utf16.md`,
      },
      texts: {
        [`${ROOT}/docs/my notes.md`]: 'Notes.',
        [`${own}/quick.md`]: 'Be quick.',
        '/etc/secret.md': 'Secret.',
        [`${ROOT}/docs/utf16.md`]: '\ufffd\ufffdN\0o\0',
      },
    })
    await $.session.start(START)
    const prompts = Object.fromEntries((registered as { name: string; prompt: string }[]).map((one) => [one.name, one.prompt]))
    expect(prompts).toEqual({
      architect: 'The body.',
      deep: 'The body.\n\nNotes.',
      quick: 'The body.\n\nBe quick.',
      'unspecified-high': 'The body.',
      'unspecified-low': 'The body.',
    })
    expect(logged.filter((line) => line.includes('was not read')).length).toBe(3)
  })

  test('an agent that is off or has no model left is not offered to the model', async ($, on) => {
    const categories = { quick: { model: 'inherit' }, 'unspecified-high': { disable: true } }
    session(on, { model: 'claude-sonnet-5-6', settings: { categories, exclude_models: ['haiku', 'sonnet'] } })
    on('agent.offer', () => ({ isOffered: true }))
    const offered = []
    for (const name of ['quick', 'unspecified-high', 'explore', 'deep', 'dream']) {
      const offer = { agent: `oh-my-claude:${name}`, description: '', source: 'plugin', provider: PROVIDER }
      if ((await $.agent.offer(offer)).isOffered) offered.push(name)
    }
    expect(offered).toEqual(['deep'])
  })

  test('without settings nothing is registered and other plugins agents pass unchanged', async ($, on) => {
    const { launched, registered } = session(on)
    await $.session.start(START)
    await $.agent.spawn({ subagentType: 'general-purpose', prompt: 'x', description: 'x' } as never)
    expect(registered).toEqual([])
    expect(launched[0]?.model).toBeUndefined()
  })
})

describe('skills for an agent without the Skill tool', () => {
  const ask = 'First invoke the Skill tool with `oh-my-claude:git`, then `mine`.'

  test('their text goes in front of the task', async ($, on) => {
    const { launched } = session(on, { skills: ['/skills/git', '/home/me/.claude/skills/mine'] })
    await $.agent.spawn(spawn('explore', `${ask}\n\nTASK: look.`))
    await $.agent.spawn(spawn('quick', `${ask}\n\nTASK: look.`))
    expect(launched[0]?.prompt).toMatch(
      /^<skill name="git">\nLook in \S+\/skills\/git\.\n<\/skill>\n\n<skill name="mine">\nLook in \/home\/me\/\.claude\/skills\/mine\.\n<\/skill>\n\nTASK: look\.$/,
    )
    expect(launched[1]?.prompt).toBe(`${ask}\n\nTASK: look.`)
  })

  test("the plugin's own names also count without backticks", async ($, on) => {
    const { launched } = session(on, { skills: ['/skills/git', '/skills/browser'] })
    const own = 'First invoke the Skill tool with oh-my-claude:git, then with `oh-my-claude:browser`.'
    for (const prompt of [`${own} Look.`, 'First invoke the Skill tool with care. Look.'])
      await $.agent.spawn(spawn('explore', prompt))
    expect(launched[0]?.prompt).toMatch(/^<skill name="git">\n.*\n<\/skill>\n\n<skill name="browser">\n.*\n<\/skill>\n\nLook\.$/)
    expect(launched[1]?.prompt).toBe('First invoke the Skill tool with care. Look.')
  })

  test('they may stand on several lines', async ($, on) => {
    const { launched } = session(on, { skills: ['/skills/git', '/skills/browser'] })
    for (const more of [',\nthen with `oh-my-claude:browser`.\n', ' and\n  oh-my-claude:browser\n\n', '\nFind `browser`. '])
      await $.agent.spawn(spawn('explore', `First invoke the Skill tool with \`oh-my-claude:git\`${more}TASK: look.`))
    const received = launched.map(({ prompt }) => prompt.replaceAll(/<skill name="(\w+)">\n.*\n<\/skill>\n\n/g, '[$1] '))
    expect(received).toEqual([
      '[git] [browser] TASK: look.',
      '[git] [browser] TASK: look.',
      '[git] Find `browser`. TASK: look.',
    ])
  })

  test('what else the sentence says is part of the task and stays', async ($, on) => {
    const { launched } = session(on, { skills: ['/skills/git'] })
    const whole = [
      'First invoke the Skill tool with `oh-my-claude:git` and find the commit that removed `parseDate`. Report its hash.',
      'First invoke the Skill tool with oh-my-claude:git to find who changed src/a.ts and why. Answer in two lines.',
      'First invoke the Skill tool with `oh-my-claude:git`, 그리고 커밋을 찾아. 짧게 답해.',
      'First invoke the Skill tool with `oh-my-claude:git`, then with `gone`. Look.',
      'First invoke the Skill tool with `oh-my-claude:git` and .github/workflows/ci.yml is the file to read.',
      'First invoke the Skill tool with `oh-my-claude:git` (../other is the repository).',
      'Count the files that say "First invoke the Skill tool with `oh-my-claude:git`." and name them.',
      'Read a.md. First invoke the Skill tool with `oh-my-claude:git`. Then look.',
    ]
    for (const prompt of [...whole, 'First invoke the Skill tool with oh-my-claude:git\n\nTASK: look.'])
      await $.agent.spawn(spawn('explore', prompt))
    const received = launched.map(({ prompt }) => prompt.replace(/^<skill name="git">\n.*\n<\/skill>\n\n/, '[git] '))
    expect(received).toEqual([...whole.map((prompt) => `[git] ${prompt}`), '[git] TASK: look.'])
  })

  test('a missing or disabled one changes nothing', async ($, on) => {
    const { launched } = session(on, { skills: ['/skills/git'], settings: { disabled_skills: ['git'] } })
    await $.agent.spawn(spawn('explore', 'First invoke the Skill tool with `oh-my-claude:git`. Look.'))
    await $.agent.spawn(spawn('explore', 'First invoke the Skill tool with `gone`. Look.'))
    await $.agent.spawn(spawn('explore', 'First invoke the Skill tool with `other:git`. Look.'))
    expect(launched.map(({ prompt }) => prompt)).toEqual([
      'First invoke the Skill tool with `oh-my-claude:git`. Look.',
      'First invoke the Skill tool with `gone`. Look.',
      'First invoke the Skill tool with `other:git`. Look.',
    ])
  })
})

describe('read-only Bash', () => {
  const agents = [
    { id: 'a1', type: 'oh-my-claude:explore' },
    { id: 'a2', type: 'oh-my-claude:quick' },
  ]

  test('holds for the read-only agents alone', async ($, on) => {
    session(on, { agents })
    const bash = async (command: string, agentId?: string) =>
      (await $.tool.call({ tool: 'Bash', command, agentId })).deny
    expect(await bash('ls && touch a', 'a1')).toContain('The curated Bash tool accepts read-only operations only')
    expect(await bash('ls && touch a', 'a1')).toContain('Refused: `touch a`.')
    expect(await bash('git log -3', 'a1')).toBeUndefined()
    expect(await bash('touch a', 'a2')).toBeUndefined()
    expect(await bash('touch a')).toBeUndefined()
  })

  test('holds for a workflow agent, which the list does not show', async ($, on) => {
    session(on)
    await $.agent.spawn(spawn('explore', 'x', { workflow: { runId: 'wf_1', agentIndex: 1 } }))
    expect((await $.tool.call({ tool: 'Bash', command: 'touch a', agentId: 'agent-1' })).deny).toContain('Refused')
  })

  const lines = (text: string) => text.trim().split(/(?<!\\)\n/)

  test('reads what a reader needs', () => {
    expect(lines(READS).filter((command) => writingPart(command) !== undefined)).toEqual([])
  })

  test('refuses what writes, sends or runs other code', () => {
    expect(lines(WRITES).filter((command) => writingPart(command) === undefined)).toEqual([])
  })
})
