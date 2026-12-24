import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SKILL = fileURLToPath(new URL('../plugins/oh-my-claude/skills/ulw-plan', import.meta.url))
const SCRIPT = join(SKILL, 'scripts/scaffold-plan.mjs')

function project(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ulw-plan-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function scaffold(cwd, args, script = SCRIPT) {
  const { status, stdout, stderr } = spawnSync('node', [script, ...args], { cwd, encoding: 'utf8' })
  return { status, stdout, stderr }
}

const read = (dir, kind) => readFileSync(join(dir, '.oh-my-claude', kind, 'demo.md'), 'utf8')
const files = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)

test('writes the draft first, the plan after approval, and nothing else', (t) => {
  const dir = project(t)

  assert.deepEqual(scaffold(dir, ['demo', '--unclear', '--draft-only', '--review-required']), {
    status: 0,
    stdout:
      'created: .oh-my-claude/drafts/demo.md\n' +
      'next: record intent, findings, decisions, review state, and the approval gate in the draft; create the plan only after approval.\n',
    stderr: '',
  })
  assert.deepEqual(files(dir), ['demo.md'])
  const draft = read(dir, 'drafts')
  assert.match(
    draft,
    /^---\nslug: demo\nstatus: drafting\nintent: unclear\nreview_required: true\nplan_path: \.oh-my-claude\/plans\/demo\.md\nplan_sha256: null\nreview_round_id: null\nreview_round_limit: 5\npending-action: write and review \.oh-my-claude\/plans\/demo\.md\nreview:\n  plan_reviewer:\n    status: pending\n/,
  )
  assert.match(draft, /\n## Approval gate\nstatus: drafting\n/)

  assert.equal(
    scaffold(dir, ['demo', '--unclear']).stdout,
    'exists: .oh-my-claude/drafts/demo.md\n' +
      'created: .oh-my-claude/plans/demo.md\n' +
      'next: record findings/decisions in the draft, then APPEND task batches into the "## Todos" region of the plan; fill "## TL;DR (For humans)" LAST.\n',
  )
  assert.equal(read(dir, 'drafts'), draft)
  assert.equal(files(dir).length, 2)
})

test('the plan has the grammar that ulw-execute and the continuation read', (t) => {
  const dir = project(t)
  scaffold(dir, ['demo'])
  const plan = read(dir, 'plans')
  const headings = plan.match(/^## .+$/gm)

  assert.deepEqual(headings, [
    '## TL;DR (For humans)',
    '## Scope',
    '## Verification strategy',
    '## Execution strategy',
    '## Todos',
    '## Final verification wave',
    '## Commit strategy',
    '## Success criteria',
  ])
  assert.deepEqual(plan.match(/^- \[ \] .+$/gm), [
    '- [ ] 1. <title>',
    '- [ ] F1. Plan compliance audit',
    '- [ ] F2. Code quality review',
    '- [ ] F3. Real manual QA',
    '- [ ] F4. Ideal-state fidelity',
  ])
  const workflow = readFileSync(join(SKILL, 'references/full-workflow.md'), 'utf8')
  const documented = workflow.slice(workflow.indexOf('### Plan template'), workflow.indexOf('### Final verification wave'))
  assert.deepEqual(documented.match(/^## .+$/gm).slice(0, 8), headings)
})

test('a second run keeps the work, and a reset needs --force to drop it', (t) => {
  const dir = project(t)
  scaffold(dir, ['demo'])
  const path = join(dir, '.oh-my-claude/plans/demo.md')
  const edited = read(dir, 'plans').replace('- [ ] 1. <title>', '- [x] 1. real work')
  writeFileSync(path, edited)

  assert.equal(
    scaffold(dir, ['demo']).stdout,
    'exists: .oh-my-claude/drafts/demo.md\n' +
      'exists: .oh-my-claude/plans/demo.md\n' +
      'skeleton already present - left untouched. APPEND task batches into the "## Todos" region; the human "## TL;DR (For humans)" stays on top.\n',
  )
  assert.equal(scaffold(dir, ['demo', '--reset']).status, 1)
  assert.equal(read(dir, 'plans'), edited)
  assert.match(scaffold(dir, ['demo', '--reset', '--force']).stdout, /^reset: \.oh-my-claude\/plans\/demo\.md$/m)
  assert.doesNotMatch(read(dir, 'plans'), /real work/)
})

test('refuses bad arguments, foreign files and symlinks that leave the project', (t) => {
  const dir = project(t)
  const refused = (args, message) => {
    const run = scaffold(dir, args)
    assert.equal(run.status, 1)
    assert.match(run.stderr, message)
  }
  refused(['Bad_Slug'], /^invalid slug "Bad_Slug" - use lowercase letters, digits, and hyphens only$/m)
  refused(['../evil'], /^invalid slug/)
  refused([], /^usage: scaffold-plan\.mjs <slug>/)
  refused(['demo', '--nope'], /^unknown flag: --nope$/m)
  assert.deepEqual(readdirSync(dir), [])

  const outside = project(t)
  mkdirSync(join(dir, '.oh-my-claude/drafts'), { recursive: true })
  symlinkSync(outside, join(dir, '.oh-my-claude/plans'))
  refused(['demo'], /^refused: path component is a symlink: /)
  writeFileSync(join(outside, 'victim.md'), 'keep')
  symlinkSync(join(outside, 'victim.md'), join(dir, '.oh-my-claude/drafts/link.md'))
  refused(['link', '--draft-only'], /^refused: target is a symlink: /)
  writeFileSync(join(dir, '.oh-my-claude/drafts/notes.md'), 'my own notes')
  refused(['notes', '--draft-only'], /exists and is not a ulw-plan artifact/)
  assert.deepEqual(readdirSync(outside), ['victim.md'])
  assert.equal(readFileSync(join(outside, 'victim.md'), 'utf8'), 'keep')
})

test('runs when the plugin folder is reached through a symlink', (t) => {
  const dir = project(t)
  symlinkSync(SKILL, join(dir, 'skill'))
  assert.match(scaffold(dir, ['demo'], join(dir, 'skill/scripts/scaffold-plan.mjs')).stdout, /^created: /)
})
