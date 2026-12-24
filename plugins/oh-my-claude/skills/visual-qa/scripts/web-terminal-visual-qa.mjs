#!/usr/bin/env node
// Renders terminal evidence through a real xterm.js terminal in a headless browser, never through tmux.
// A command runs in a real pty (node-pty), its bytes stream into xterm.js, scripted keys go through the
// browser terminal, and the browser takes a true-color screenshot.
//
// Adapted from script/qa/web-terminal-visual-qa.mjs of oh-my-openagent: omowright drives the browser.
// node-pty and xterm.js are not bundled. SKILL.md installs them once and names their folder in NODE_PATH.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { parseArgs } from "node:util"
import { launchBrowser, loadOmowright } from "../../browser/scripts/omowright.mjs"

const require = createRequire(import.meta.url)

const HELP = `web-terminal-visual-qa

Render terminal/TUI evidence through a REAL xterm.js terminal captured in a browser (true color, no tmux).

Usage:
  node web-terminal-visual-qa.mjs --title "TUI" --command "my-tui" --input "{ArrowDown}" --input "{Enter}" --evidence-dir <dir>
  node web-terminal-visual-qa.mjs --title "Replay" --from-file pane.ansi --evidence-dir <dir>

Inputs:
  --command <command>    Run in a real node-pty and render live in xterm.js. The color path is xterm.js - NEVER tmux.
  --from-file <path>     Render an existing raw terminal byte stream through xterm.js (replay; no interaction).
  --input <token>        Scripted interaction, repeatable, applied in order THROUGH the browser terminal.
                         Literal text is typed; {Enter} {Tab} {Escape} {ArrowDown} {Ctrl+C} etc. are pressed as keys.
                         {WheelUp} and {WheelDown} send real browser mouse-wheel input over the xterm viewport.
                         {CtrlSlashByte} and {Ctrl7Byte} send their shared exact terminal control byte.
                         {WaitFor:<text>} waits until the rendered terminal shows <text> (e.g. the prompt) before
                         the next token; it fails after --wait-for-timeout-ms instead of falling through.
  --cwd <path>           Working directory for --command. Default: current directory.
  --cols <n> / --rows <n>  Terminal geometry. Default: 120 x 32.
  --dwell-ms <n>         Milliseconds to let the TUI settle after input before capture. Default: 1500.
  --key-delay-ms <n>     Pause between --input tokens. Default: 120.
  --wait-for-timeout-ms <n>  Timeout for each {WaitFor:<text>} token. Default: 10000.
  --evidence-dir <path>  Directory for terminal.png, terminal.txt, terminal-ansi.txt, metadata.json.
  --source-label <text>  Safe label for --command metadata. The raw command is never written to metadata.
  --redact <literal>     Literal secret to mask in ALL evidence, PNG included. Repeatable.
  --redact-regex <expr>  JS regex source to mask in ALL evidence, PNG included. Repeatable.

Secret handling:
  Text evidence and the screenshot are redacted before anything is written. When a redaction rule matches, the
  masked stream is re-rendered so the PNG never shows the secret. The raw --command string is never stored.
`

const BUILT_IN_REDACTIONS = [
  /((?:authorization|proxy-authorization):\s*(?:bearer|basic)\s+)[^\s"'<>]+/gi,
  /((?:"|')?(?:authorization|proxy-authorization)(?:"|')?\s*:\s*(?:"|')?(?:bearer|basic)\s+)[^"'\s,}\]\[]+((?:"|')?)/gi,
  /\b((?:api[_-]?key|token|password|secret|access[_-]?token|refresh[_-]?token)=["'])[^\r\n"']+(["'])/gi,
  /\b((?:api[_-]?key|token|password|secret|access[_-]?token|refresh[_-]?token)=)[^\s"'<>]+/gi,
  /\b(?:gh[pousr]_[A-Za-z0-9_]{20,})\b/g,
  /\b(?:github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\b(?:sk-[A-Za-z0-9_-]{20,})\b/g,
]

/** Returns a function that masks the built-in secret shapes, the literals and the regex sources in a text. */
export function redactor(literals = [], sources = []) {
  const own = [...literals.filter(Boolean).map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), ...sources]
  return (text) => {
    const masked = BUILT_IN_REDACTIONS.reduce(
      (current, rule) =>
        current.replace(rule, (_match, prefix, suffix) =>
          typeof prefix === "string" ? `${prefix}[REDACTED]${typeof suffix === "string" ? suffix : ""}` : "[REDACTED]",
        ),
      text,
    )
    return own.reduce((current, source) => current.replace(new RegExp(source, "g"), "[REDACTED]"), masked)
  }
}

const NAMED_KEYS = new Set(
  "Enter Tab Escape Backspace Delete Space ArrowUp ArrowDown ArrowLeft ArrowRight Home End PageUp PageDown".split(" "),
)

async function waitForScreenText(page, text, timeout) {
  if (text === "") throw new Error("{WaitFor:} needs the text to wait for, e.g. {WaitFor:❯}")
  await page
    .waitForFunction((wanted) => window.__screenText().includes(wanted), text, { timeout })
    .catch(() => {
      throw new Error(`{WaitFor:${text}} timed out after ${timeout} ms: the text never appeared in the terminal buffer`)
    })
}

/** Applies the `--input` tokens in order. A token in {Braces} is a key or an action, any other is typed. */
export async function driveInput(page, inputs, keyDelayMs, waitForTimeoutMs) {
  for (const raw of inputs) {
    const key = /^\{(.+)\}$/.exec(raw)?.[1]
    if (key?.startsWith("WaitFor:")) {
      await waitForScreenText(page, key.slice("WaitFor:".length), waitForTimeoutMs)
      continue
    }
    if (key === "CtrlSlashByte" || key === "Ctrl7Byte") {
      await page.evaluate((data) => window.__ptyInput(data), "\u001f")
    } else if (key === "WheelUp" || key === "WheelDown") {
      const box = await page.locator(".xterm-screen").boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.wheel(0, key === "WheelDown" ? 720 : -720)
    } else if (key && NAMED_KEYS.has(key)) {
      await page.keyboard.press(key)
    } else if (key && /^Ctrl\+.$/i.test(key)) {
      await page.keyboard.press(`Control+${key.at(-1).toLowerCase()}`)
    } else {
      await page.keyboard.type(raw)
    }
    await sleep(keyDelayMs)
  }
}

const asset = (name) => readFileSync(require.resolve(name), "utf8")

const pageHtml = (cols, rows) => `<!doctype html><html><head><meta charset="utf-8"><style>
${asset("@xterm/xterm/css/xterm.css")}
html,body{margin:0;padding:0;background:#0b0e14}
#t{padding:8px}
</style></head><body><div id="t"></div>
<script>${asset("@xterm/xterm/lib/xterm.js")}</script>
<script>${asset("@xterm/addon-unicode11/lib/addon-unicode11.js")}</script>
<script>
  const term = new Terminal({
    cols: ${cols}, rows: ${rows}, fontSize: 15,
    fontFamily: 'Menlo, "DejaVu Sans Mono", "Noto Sans Mono CJK KR", monospace',
    allowProposedApi: true, convertEol: false, scrollback: 0,
    theme: { background: '#0b0e14', foreground: '#d7dae0' },
  });
  term.loadAddon(new Unicode11Addon.Unicode11Addon()); term.unicode.activeVersion = '11';
  term.open(document.getElementById('t'));
  window.__write = (data) => new Promise((done) => term.write(data, done));
  window.__reset = () => term.reset();
  window.__screenText = () => {
    const buffer = term.buffer.active; const lines = [];
    for (let i = 0; i < buffer.length; i++) lines.push(buffer.getLine(i).translateToString(true));
    return lines.join('\\n').replace(/\\n+$/, '\\n');
  };
  term.focus();
  term.onData((data) => { if (window.__ptyInput) window.__ptyInput(data); });
</script></body></html>`

async function capture({ command, replay, cwd, cols, rows, inputs, dwellMs, keyDelayMs, waitForTimeoutMs, redact }) {
  const { omowright } = await loadOmowright()
  const html = pageHtml(cols, rows)
  const browser = await launchBrowser({ browserArgs: ["--headless", "--hide-scrollbars", "--force-color-profile=srgb"] })
  let pty
  try {
    const page = await browser.newTab("about:blank")
    await omowright.emulate(page, { width: cols * 10 + 40, height: rows * 20 + 40, deviceScaleFactor: 2, mobile: false, hasTouch: false })
    await page.setContent(html)
    await page.waitForFunction(() => typeof window.__write === "function")
    const write = (data) => page.evaluate((chunk) => window.__write(chunk), data)
    let raw = replay ?? ""
    if (command) {
      await page.exposeFunction("__ptyInput", (data) => pty.write(data))
      // node-pty 1.1 ships this helper without its execute bit.
      const helper = join(dirname(require.resolve("node-pty")), `../prebuilds/${process.platform}-${process.arch}/spawn-helper`)
      if (existsSync(helper)) chmodSync(helper, 0o755)
      pty = require("node-pty").spawn(process.env.SHELL || "bash", ["-lc", command], {
        name: "xterm-256color",
        cols,
        rows,
        cwd,
        env: { ...process.env, TERM: "xterm-256color", COLORTERM: "truecolor" },
      })
      let shown = Promise.resolve()
      pty.onData((data) => {
        raw += data
        shown = shown.then(() => write(data))
      })
      await sleep(400)
      await driveInput(page, inputs, keyDelayMs, waitForTimeoutMs)
      await sleep(dwellMs)
      pty.kill()
      await shown
    }
    // The screenshot must not show a secret either, so a masked stream is drawn again from the start.
    const masked = redact(raw)
    if (!command || masked !== raw) {
      await page.evaluate(() => window.__reset())
      await write(masked)
    }
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))))
    return {
      png: await page.locator(".xterm").screenshot({ type: "png" }),
      text: redact(await page.evaluate(() => window.__screenText())),
      ansi: masked,
      cleanup: pty ? `pty pid ${pty.pid} killed` : "no pty (replay)",
    }
  } finally {
    pty?.kill()
    await browser.close()
  }
}

function positive(name, value) {
  const number = Number(value)
  if (!Number.isInteger(number) || number <= 0) throw new Error(`--${name} must be a positive integer`)
  return number
}

async function main() {
  const text = { type: "string" }
  const list = { type: "string", multiple: true, default: [] }
  const { values } = parseArgs({
    options: {
      help: { type: "boolean", short: "h" },
      title: text,
      command: text,
      "from-file": text,
      input: list,
      cwd: { ...text, default: process.cwd() },
      cols: { ...text, default: "120" },
      rows: { ...text, default: "32" },
      "dwell-ms": { ...text, default: "1500" },
      "key-delay-ms": { ...text, default: "120" },
      "wait-for-timeout-ms": { ...text, default: "10000" },
      "evidence-dir": text,
      "source-label": { ...text, default: "redacted command" },
      redact: list,
      "redact-regex": list,
    },
  })
  if (values.help) return process.stdout.write(HELP)
  for (const name of ["title", "evidence-dir"]) if (!values[name]) throw new Error(`--${name} is required`)
  if (!values.command === !values["from-file"]) throw new Error("choose exactly one of --from-file or --command")

  const fromFile = values["from-file"]
  const cols = positive("cols", values.cols)
  const rows = positive("rows", values.rows)
  const shot = await capture({
    command: values.command,
    replay: fromFile && readFileSync(fromFile, "utf8"),
    cwd: values.cwd,
    cols,
    rows,
    inputs: values.input,
    dwellMs: positive("dwell-ms", values["dwell-ms"]),
    keyDelayMs: positive("key-delay-ms", values["key-delay-ms"]),
    waitForTimeoutMs: positive("wait-for-timeout-ms", values["wait-for-timeout-ms"]),
    redact: redactor(values.redact, values["redact-regex"]),
  })

  const folder = resolve(values["evidence-dir"])
  mkdirSync(folder, { recursive: true })
  const files = {
    png: join(folder, "terminal.png"),
    text: join(folder, "terminal.txt"),
    ansi: join(folder, "terminal-ansi.txt"),
    metadata: join(folder, "metadata.json"),
  }
  const metadata = {
    title: values.title,
    connector: fromFile ? "xterm-replay" : "xterm-node-pty",
    colorPath: "xterm.js (true color; not tmux)",
    browserCapture: "captured",
    source: fromFile ? { kind: "file-replay", path: resolve(fromFile) } : { kind: "command", label: values["source-label"] },
    interaction: values.input,
    redaction: {
      builtInRules: BUILT_IN_REDACTIONS.length,
      literalRules: values.redact.length,
      regexRules: values["redact-regex"].length,
    },
    dimensions: { cols, rows },
    cleanup: shot.cleanup,
    files,
  }
  writeFileSync(files.png, shot.png)
  writeFileSync(files.text, shot.text.endsWith("\n") ? shot.text : `${shot.text}\n`)
  writeFileSync(files.ansi, shot.ansi)
  writeFileSync(files.metadata, `${JSON.stringify(metadata, null, 2)}\n`)
  console.log(`web terminal visual QA evidence:\n${JSON.stringify(files, null, 2)}\ncleanup: ${shot.cleanup}`)
}

// Node 23 and 24.0 have no import.meta.main.
if (import.meta.main !== false) {
  await main().catch((error) => {
    console.error(
      error.code === "MODULE_NOT_FOUND"
        ? `${error.message.split("\n")[0]}. Install node-pty and xterm.js as the visual-qa skill's TUI step says, and name their folder in NODE_PATH.`
        : error.message,
    )
    process.exitCode = 1
  })
}
