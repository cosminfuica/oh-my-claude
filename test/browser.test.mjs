import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { runBrowserDoctor } from '../plugins/oh-my-claude/skills/browser/scripts/browser-doctor-report.mjs'
import { launchBrowser, loadOmowright } from '../plugins/oh-my-claude/skills/browser/scripts/omowright.mjs'

const scripts = join(import.meta.dirname, '../plugins/oh-my-claude/skills/browser/scripts')
const { entry, omowright } = await loadOmowright()
const noBrowser = omowright.detectBrowsers().length === 0 && 'no Chromium-family browser is installed'
const scratch = await mkdtemp(join(tmpdir(), 'omc-browser-'))
after(() => rm(scratch, { recursive: true, force: true }))

const page = join(scratch, 'page.html')
await writeFile(page, '<title>Shop</title><label>Name <input id="n"></label><button onclick="document.title=\'Clicked\'">Go</button>')

async function fakeDaemon(browsers = []) {
  const home = await mkdtemp(join(scratch, 'bsk-'))
  await mkdir(join(home, 'run'))
  const server = createServer((socket) => {
    let buffer = ''
    socket.on('data', (chunk) => {
      const frames = (buffer += chunk).split('\n')
      buffer = frames.pop()
      for (const { id, method, params } of frames.map((frame) => JSON.parse(frame))) {
        const status = { daemon_version: '0.4.0', protocol_version: '1.7', browsers, sessions: [] }
        socket.write(`${JSON.stringify({ id, result: method === 'system.status' ? status : { method, params } })}\n`)
      }
    })
  })
  await new Promise((resolve) => server.listen(join(home, 'run/daemon.sock'), resolve))
  server.unref()
  return new omowright.BskIpcClient({ home, autoStart: false })
}

const doctor = async (browsers) =>
  runBrowserDoctor({
    omowright,
    entry,
    doctorOptions: {
      client: await fakeDaemon(browsers),
      platform: 'linux',
      home: scratch,
      env: {},
      bskBin: '/fake/bsk',
      cliVersion: async () => 'bsk 0.4.2',
      exists: () => false,
      signals: { defaultBrowser: null, running: [], lastUsed: {} },
    },
  })
const old = { instance_id: 'abc12345', browser_name: 'chrome', browser_version: '153', extension_version: '0.4.0' }
const current = { instance_id: 'def67890', browser_name: 'edge', browser_version: '153', extension_version: '0.4.2' }

test('the library comes from the plugin', () => {
  assert.ok(entry.endsWith('skills/browser/runtime/omowright/index.js') && existsSync(entry))
  assert.equal(typeof omowright.connectPipe, 'function')
})

test('the doctor names the missing CLI and a command that exists', async () => {
  const env = { HOME: scratch, PATH: '/usr/bin:/bin' }
  const { stdout } = await promisify(execFile)(process.execPath, [join(scripts, 'browser-doctor.mjs'), '--json'], { cwd: tmpdir(), env })
  const { state, remedy } = JSON.parse(stdout)
  assert.equal(state, 'no-cli')
  assert.ok(existsSync(remedy.match(/^Run node "([^"]+)"/)[1]), remedy)
})

test('the installer runs only when it understands every word', async () => {
  for (const word of ['--help', '--jsn']) {
    const run = promisify(execFile)(process.execPath, [join(scripts, 'browser-install.mjs'), word])
    await assert.rejects(run, ({ code, stderr }) => code === 2 && stderr.startsWith('usage: node "'))
  }
})

test('a browser whose only extension is 0.4.0 is not ready', async () => {
  const { state, remedy } = await doctor([old])
  assert.equal(state, 'outdated-extension')
  assert.match(remedy, /0\.4\.1/)
})

test('beside a 0.4.0 browser the remedy names the browser that is up to date', async () => {
  const mixed = await doctor([old, current])
  assert.equal(mixed.state, 'ready')
  assert.match(mixed.remedy, /browser: "def67890"/)
  assert.match(mixed.remedy, /abc12345/)
  assert.doesNotMatch((await doctor([current])).remedy, /browser:/)
})

test('a later script picks a BrowserSkill session up by its id', async () => {
  const session = new omowright.BskSession(await fakeDaemon(), { sessionId: 'ckhg' })
  const call = await session.tool('observe', { max_tokens: 10 })
  assert.deepEqual(call, { method: 'tool.observe', params: { session_id: 'ckhg', max_tokens: 10 } })
})

test('a headless browser reads, clicks and takes a screenshot', { skip: noBrowser, timeout: 60_000 }, async () => {
  const browser = await launchBrowser()
  const profile = browser.browserProcess.spawnargs.find((arg) => arg.startsWith('--user-data-dir=')).split('=')[1]
  try {
    const tab = await browser.newTab(pathToFileURL(page).href)
    await omowright.emulate(tab, 'iphone-14')
    assert.match(omowright.compactSnapshot(await tab.snapshot({ interactive: true })), /- button "Go" \[ref=e\d+\]/)
    await tab.getByRole('button', { name: 'Go' }).click()
    assert.equal(await tab.title(), 'Clicked')
    const png = await tab.screenshot()
    assert.equal(png.readUInt32BE(16), 390 * 3)
  } finally {
    await browser.close()
  }
  assert.equal(existsSync(profile), false, 'the throwaway profile is deleted')
})

test('scripts share a held browser and its page', { skip: noBrowser, timeout: 90_000 }, async () => {
  const home = join(scratch, 'home')
  const hold = spawn(process.execPath, [join(scripts, 'browser-hold.mjs'), 'shop'], { env: { ...process.env, HOME: home } })
  const ended = new Promise((resolve) => hold.once('exit', resolve))
  const [ready] = await new Promise((resolve) => hold.stdout.once('data', (chunk) => resolve([String(chunk)])))
  assert.equal(ready, 'READY shop\n')
  const step = async (body) => {
    const file = join(scratch, 'step.mjs')
    await writeFile(file, `
      import { loadOmowright } from ${JSON.stringify(pathToFileURL(join(scripts, 'omowright.mjs')).href)}
      const { omowright } = await loadOmowright()
      const browser = await omowright.connectNamed('shop')
      const open = async () => browser.attachPage((await browser.listTargets()).find((t) => t.type === 'page' && t.url.endsWith('page.html')).id)
      ${body}
      await browser.close()`)
    return (await promisify(execFile)(process.execPath, [file], { env: { ...process.env, HOME: home } })).stdout
  }
  await step(`await (await browser.newTab(${JSON.stringify(pathToFileURL(page).href)})).locator('#n').fill('Ada')`)
  const last = await step(`console.log(await (await open()).locator('#n').inputValue()); await browser.cdp.send('Browser.close')`)
  assert.equal(last, 'Ada\n')
  assert.equal(await ended, 0)
  assert.equal(existsSync(join(home, '.local/share/omowright/instances/shop.json')), false)
})
