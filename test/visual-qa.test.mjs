import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { promisify } from 'node:util'
import { launchBrowser, loadOmowright } from '../plugins/oh-my-claude/skills/browser/scripts/omowright.mjs'
import { driveInput, redactor } from '../plugins/oh-my-claude/skills/visual-qa/scripts/web-terminal-visual-qa.mjs'

const scripts = join(import.meta.dirname, '../plugins/oh-my-claude/skills/visual-qa/scripts')
const { omowright } = await loadOmowright()
const noBrowser = omowright.detectBrowsers().length === 0 && 'no Chromium-family browser is installed'
const scratch = await mkdtemp(join(tmpdir(), 'omc-visual-qa-'))
after(() => rm(scratch, { recursive: true, force: true }))

const run = (script, ...args) =>
  promisify(execFile)(process.execPath, [join(scripts, script), ...args], { cwd: scratch }).then(
    ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
    ({ code, stdout, stderr }) => ({ code, stdout, stderr }),
  )

test('image-diff measures two small screenshots', { skip: noBrowser }, async () => {
  const browser = await launchBrowser()
  try {
    const page = await browser.newTab('about:blank')
    for (const [name, half] of Object.entries({ before: 'white', after: 'black' })) {
      await page.setContent(`<body style="margin:0;background:white"><div id="b" style="width:80px;height:40px">
        <div style="width:40px;height:40px;background:${half}"></div></div>`)
      await writeFile(join(scratch, `${name}.png`), await page.locator('#b').screenshot({ type: 'png', margin: 0 }))
    }
  } finally {
    await browser.close()
  }
  const same = JSON.parse((await run('visual-qa.mjs', 'image-diff', 'before.png', 'before.png')).stdout)
  assert.deepEqual([same.dimensionsMatch, same.diffRatio, same.similarityScore], [true, 0, 100])
  const other = JSON.parse((await run('visual-qa.mjs', 'image-diff', 'before.png', 'after.png')).stdout)
  assert.deepEqual([other.dimensionsMatch, other.diffRatio, other.similarityScore], [true, 0.5, 50])
  assert.equal(other.hotspots[0].x, 0)
})

test('tui-check counts wide characters as two columns', async () => {
  await writeFile(join(scratch, 'pane.txt'), '핵심 자료 ok\n')
  const { stdout } = await run('visual-qa.mjs', 'tui-check', 'pane.txt', '--cols', '10')
  const report = JSON.parse(stdout)
  assert.deepEqual([report.maxWidth, report.expectedColumns, report.overflowLines.length], [12, 10, 1])
})

test('visual-qa reports a missing image as an error', async () => {
  const { code, stderr } = await run('visual-qa.mjs', 'image-diff', 'none.png', 'none.png')
  assert.equal(code, 1)
  assert.match(stderr, /visual-qa error: .*none\.png/)
})

test('the terminal evidence never keeps a secret', () => {
  const redact = redactor(['p.ss'], ['id-\\d+'])
  assert.equal(redact('token=abc123 next'), 'token=[REDACTED] next')
  assert.equal(redact('{"authorization": "Bearer abc"}'), '{"authorization": "Bearer [REDACTED]"}')
  assert.equal(redact('p.ss pass id-42'), '[REDACTED] pass [REDACTED]')
})

test('terminal input tokens become keys, control bytes or typed text', async () => {
  const sent = []
  const page = {
    evaluate: async (_send, data) => sent.push(['byte', data]),
    locator: () => ({ boundingBox: async () => ({ x: 0, y: 0, width: 10, height: 10 }) }),
    keyboard: { press: async (key) => sent.push(['press', key]), type: async (text) => sent.push(['type', text]) },
    mouse: { move: async () => {}, wheel: async (_x, y) => sent.push(['wheel', y]) },
  }
  await driveInput(page, ['ls {x}', '{Enter}', '{Ctrl+C}', '{CtrlSlashByte}', '{WheelDown}', '{nope}'], 0, 100)
  assert.deepEqual(sent, [
    ['type', 'ls {x}'],
    ['press', 'Enter'],
    ['press', 'Control+c'],
    ['byte', '\u001f'],
    ['wheel', 720],
    ['type', '{nope}'],
  ])
})

const missing = ['node-pty', '@xterm/xterm', '@xterm/addon-unicode11'].filter((name) => {
  try {
    createRequire(join(scripts, 'visual-qa.mjs')).resolve(name)
  } catch {
    return true
  }
})
const noTerminal = missing.length > 0 && `not in NODE_PATH: ${missing.join(', ')}`

test('a command in a real pty is captured through xterm.js', { skip: noBrowser || noTerminal }, async () => {
  const command = 'printf "password=hunter2 \\033[31mred\\033[0m\\n"; read line; echo "got $line"; sleep 5'
  const input = ['--input', '{WaitFor:red}', '--input', 'hi', '--input', '{Enter}', '--input', '{WaitFor:got hi}']
  const target = ['--title', 't', '--command', command, '--evidence-dir', 'tui', '--dwell-ms', '100']
  const { code, stderr } = await run('web-terminal-visual-qa.mjs', ...target, ...input)
  assert.equal(code, 0, stderr)
  assert.match(await readFile(join(scratch, 'tui/terminal.txt'), 'utf8'), /password=\[REDACTED\] red[^]*got hi/)
  assert.equal((await readFile(join(scratch, 'tui/terminal.png'))).toString('latin1', 1, 4), 'PNG')
  assert.ok(!(await readFile(join(scratch, 'tui/metadata.json'), 'utf8')).includes('hunter2'))
})

test('without node-pty and xterm.js the capture says what to install', { skip: !noTerminal && 'installed' }, async () => {
  const { code, stderr } = await run('web-terminal-visual-qa.mjs', '--title', 't', '--command', 'ls', '--evidence-dir', 'x')
  assert.equal(code, 1)
  assert.match(stderr, /Install node-pty and xterm\.js as the visual-qa skill's TUI step says/)
  assert.ok(!existsSync(join(scratch, 'x')))
})
