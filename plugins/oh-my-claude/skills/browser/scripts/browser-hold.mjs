#!/usr/bin/env node
// Keeps one browser open under a name, so that several scripts can work on the same page:
//
//   node browser-hold.mjs <name> [--headed]
//
// Prints `READY <name>` and runs until a script sends `Browser.close` or this process is stopped.
import { launchBrowser } from "./omowright.mjs"

const [name, flag] = process.argv.slice(2)
if (!name || name.startsWith("-") || (flag && flag !== "--headed")) {
  console.error("usage: node browser-hold.mjs <name> [--headed]")
  process.exit(2)
}
const browser = await launchBrowser({ name, browserArgs: flag ? [] : ["--headless"] })
const closed = new Promise((resolve) => browser.browserProcess.once("exit", resolve))
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, () => void browser.close())
console.log(`READY ${name}`)
await closed
await browser.close()
