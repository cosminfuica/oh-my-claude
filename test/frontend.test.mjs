import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { loadOmowright } from '../plugins/oh-my-claude/skills/browser/scripts/omowright.mjs'
import * as sdk from '../plugins/oh-my-claude/skills/frontend/scripts/detect.mjs'

const scripts = join(import.meta.dirname, '../plugins/oh-my-claude/skills/frontend/scripts')
const { omowright } = await loadOmowright()
const noBrowser = omowright.findBrowserBinary() === null && 'no Chrome, Chromium, Edge or Brave is installed'

const cwd = await mkdtemp(join(tmpdir(), 'omc-frontend-'))
after(() => rm(cwd, { recursive: true, force: true }))
const files = {
  'bad.css': '.card { border-left: 4px solid #6366f1; border-radius: 8px; }\n',
  'bad.jsx': '<h2>Seamlessly manage your team</h2>\n',
  'good.css': '.card { border: 1px solid #ddd; }\n',
  'bad.html': `<!doctype html><html lang="en"><title>Team</title>
<style>body { margin: 24px } .box { width: 600px } .faint { color: #bbb }</style>
<h1>Team</h1><h3>Members</h3><div class="box"><p class="faint">Three people can edit this project today.</p></div>`,
}
await Promise.all(Object.entries(files).map(([name, text]) => writeFile(join(cwd, name), text)))

const run = (script, ...args) =>
  new Promise((resolve) => {
    execFile(process.execPath, [script, ...args], { cwd }, (error, stdout, stderr) =>
      resolve({ code: error ? error.code : 0, stdout, stderr }),
    )
  })

test('the draft guard names each tell and fails', async () => {
  const guard = join(scripts, 'check-draft-guard.mjs')
  assert.deepEqual(await run(guard, 'bad.css', 'bad.jsx'), {
    code: 1,
    stderr: '',
    stdout: `bad.css:1:9  edge-stripe  coloured one-side border on a box, rounded or square
    > .card { border-left: 4px solid #6366f1; border-radius: 8px; }
bad.jsx:1:5  promo-copy  promotional filler in visible copy; say what the screen does or shows instead
    > <h2>Seamlessly manage your team</h2>
check-draft-guard: 2 file(s), 2 finding(s); fix each before visual QA
`,
  })
  assert.deepEqual(await run(guard, 'good.css'), {
    code: 0,
    stderr: '',
    stdout: 'check-draft-guard: 1 file(s), clean\n',
  })
  assert.deepEqual(await run(guard, 'gone.css'), {
    code: 2,
    stderr: 'check-draft-guard: cannot read gone.css\n',
    stdout: '',
  })
})

test('the accent stripe check looks at stripes only', async () => {
  const { code, stdout } = await run(join(scripts, 'check-accent-stripes.mjs'), 'bad.css', 'bad.jsx')
  assert.equal(code, 1)
  assert.match(stdout, /^bad\.css:1:9 {2}edge-stripe /)
  assert.match(stdout, /\ncheck-accent-stripes: 2 file\(s\), 1 accent stripe\(s\); drop the stripe or outline: /)
})

test('usage lines show the command that works', async () => {
  for (const name of ['check-draft-guard', 'check-accent-stripes', 'detect']) {
    const { code, stderr } = await run(join(scripts, `${name}.mjs`))
    assert.equal(code, 2)
    assert.ok(stderr.includes(`usage: node "${join(scripts, `${name}.mjs`)}" [--json]`), stderr)
  }
})

test('the detector reads source files without a browser', async () => {
  const { code, stdout } = await run(join(scripts, 'detect.mjs'), 'bad.css')
  assert.equal(code, 1)
  assert.match(stdout, /^bad\.css:1:9 {2}warning {2}side-tab {2}border-left: 4px solid #6366f1\n/)
  assert.match(stdout, /\nfrontend-detect: 1 finding\(s\): 0 error, 1 warning, 0 advisory\n$/)
})

test('the detector finds what the browser drew', { skip: noBrowser }, async () => {
  const { code, stdout } = await run(join(scripts, 'detect.mjs'), '--json', 'bad.html')
  assert.equal(code, 1)
  assert.deepEqual(
    JSON.parse(stdout).map(({ ruleId, severity, location }) => [ruleId, severity, location.viewport.width]),
    [
      ['skipped-heading', 'warning', 1440],
      ['low-contrast', 'error', 1440],
      ['viewport-reflow', 'error', 390],
    ],
  )
})

test('a script can call the detector itself', { skip: noBrowser }, async () => {
  const html = '<!doctype html><title>x</title><p>Hi</p><script>throw new Error("boom")</script>'
  const findings = await sdk.detectPage({ kind: 'html', html }, { viewports: [{ width: 390, height: 844 }] })
  assert.ok(findings.some(({ ruleId, snippet }) => ruleId === 'script-error' && snippet.includes('boom')))
  assert.equal(sdk.hasFailures(findings), true)
})

test('the detector says when no browser is installed', async () => {
  const skills = join(cwd, 'skills')
  await mkdir(join(skills, 'browser/scripts'), { recursive: true })
  const stub = 'export const loadOmowright = async () => ({ omowright: { findBrowserBinary: () => null } })\n'
  await writeFile(join(skills, 'browser/scripts/omowright.mjs'), stub)
  await cp(join(scripts, 'detect.mjs'), join(skills, 'frontend/scripts/detect.mjs'))
  const { code, stderr } = await run(join(skills, 'frontend/scripts/detect.mjs'), 'bad.html')
  assert.equal(code, 2)
  assert.match(stderr, /^frontend-detect: render failed for file:.*bad\.html: no browser is installed\. Install Google/)
})
