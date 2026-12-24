import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import * as omowright from "../runtime/omowright/index.js"

const entry = fileURLToPath(new URL("../runtime/omowright/index.js", import.meta.url))

/** The library this skill bundles, and the path it was loaded from. */
export async function loadOmowright() {
  return { entry, omowright }
}

/**
 * Starts an installed browser, headless unless `browserArgs` says otherwise, on a throwaway profile
 * that is deleted when the browser closes. With `name`, another script can join it through
 * `omowright.connectNamed(name)`. The other options go to `connectPipe`, or to `connectNamed` with a name.
 */
export async function launchBrowser({ name, browserPath, browserArgs = ["--headless"], ...options } = {}) {
  const binary = browserPath ?? omowright.detectBrowsers()[0]?.binary
  if (!binary) throw new Error("no Chromium-family browser is installed on this machine")
  // On macOS omowright makes the throwaway profile and refuses any other. Elsewhere it makes none, and
  // the browser would open the person's own profile.
  const profile = process.platform === "darwin" ? undefined : mkdtempSync(join(tmpdir(), "omowright-"))
  const removeProfile = () => profile && rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  const launch = {
    ...options,
    browserPath: binary,
    browserArgs: ["--no-first-run", ...(profile ? [`--user-data-dir=${profile}`] : []), ...browserArgs],
  }
  try {
    const browser = await (name ? omowright.connectNamed(name, launch) : omowright.connectPipe(launch))
    const close = browser.close.bind(browser)
    browser.close = () => close().finally(removeProfile)
    return browser
  } catch (error) {
    removeProfile()
    throw error
  }
}
