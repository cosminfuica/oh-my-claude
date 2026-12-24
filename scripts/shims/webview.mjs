// Bun.WebView's calls for the page detector, on the omowright library in the browser skill and an installed Chrome.
import { join } from 'node:path'

const LOADED =
  'document.readyState === "complete" || new Promise((done) => addEventListener("load", () => done(true)))'

class View {
  constructor(page) {
    this.page = page
  }
  async navigate(url) {
    const page = await this.page
    // goto's own wait for `load` leaves a 30 second timer running when the address cannot be opened.
    await page.goto(url, { waitUntil: 'commit' })
    await page.evaluate(LOADED)
  }
  async cdp(method, params) {
    const page = await this.page
    return page.cdp.send(method, params, await page.resolveSessionId())
  }
  async evaluate(expression) {
    return (await this.page).evaluate(expression)
  }
  async close() {
    // A page that never opened has already failed the render, so there is nothing left to close or report.
    const page = await this.page.catch(() => undefined)
    // After a failed navigation omowright still re-applies the viewport, and prints a stack trace if the page is gone.
    await page?.evaluate('1').catch(() => undefined)
    await page?.close()
  }
}

/** One headless browser for all views of a renderer. It starts with the first view and keeps its files in `folder`. */
export function createBrowser(folder) {
  let running
  const launch = async () => {
    const { loadOmowright } = await import(new URL('../../browser/scripts/omowright.mjs', import.meta.url).href)
    const { omowright } = await loadOmowright()
    const browserPath = omowright.findBrowserBinary()
    if (!browserPath) {
      throw new Error('no browser is installed. Install Google Chrome, Chromium, Edge or Brave and run it again.')
    }
    const browserArgs = ['--headless', '--no-first-run']
    // omowright makes its own throwaway profile on macOS and refuses this switch there.
    if (process.platform !== 'darwin') browserArgs.push(`--user-data-dir=${join(folder, 'profile')}`)
    return { omowright, browser: await omowright.connectPipe({ browserPath, browserArgs, storageRoot: folder }) }
  }
  const open = async ({ width, height }) => {
    const { omowright, browser } = await (running ??= launch())
    const page = await browser.newTab('about:blank')
    await omowright.emulate(page, { width, height, deviceScaleFactor: 1, mobile: false, hasTouch: false })
    return page
  }
  return {
    view: (viewport) => new View(open(viewport)),
    async close() {
      const launched = await running?.catch(() => undefined)
      await launched?.browser.close()
    },
  }
}
