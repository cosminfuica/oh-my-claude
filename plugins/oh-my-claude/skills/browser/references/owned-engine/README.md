# The owned engine

A browser **your code launches and owns**, driven over CDP by omowright with its own profile. The
opposite of the attached engine: no user logins, full control.

```js
import { writeFile } from "node:fs/promises"
import { launchBrowser, loadOmowright } from "$SKILL_DIR/scripts/omowright.mjs"
const { omowright } = await loadOmowright()
const browser = await launchBrowser({ dialogPolicy: { accept: true } })
try {
  const page = await browser.newTab("https://example.com/")
  const tree = omowright.compactSnapshot(await page.snapshot())   // ALWAYS compact before a model reads it
  await page.locator("e3").click()                                 // refs come straight from the snapshot
  await writeFile("shot.png", await page.screenshot())
} finally {
  await browser.close()                                            // also deletes the profile: a leftover one is a logged-in browser nobody watches
}
```

`launchBrowser` takes `connectPipe`'s options. It defaults `browserPath` to an installed browser (never a
guessed path) and `browserArgs` to `["--headless"]`, and it owns the profile. **Never pass
`--user-data-dir` or a profile yourself:** on macOS omowright refuses it (`Managed Chromium owns its
disposable profile and keychain switches`), and a wrong path opens the user's real profile. Underneath,
`connectPipe` launches over `--remote-debugging-pipe`: no listening port, stdio drained, the
process reaped on `close()`. `connect("http://127.0.0.1:<port>")` attaches to the DevTools endpoint
of a browser something else launched; attaches to the same browser in one process share one
connection, and `close()` releases only your handle (the last release disconnects).

A page that must outlive one script needs a named browser: `scripts/browser-hold.mjs` and
`connectNamed(name)`, SKILL.md rule 2. It listens on a loopback port, unlike the pipe. It does not
start on Windows, where omowright's name lock needs Bun; put the whole flow in one script there.

`connectCloakProfile({ profileDir })` launches CloakBrowser with a pinned
fingerprint seed — the stealth path for WAF and bot-scored targets, where the attached engine's
console capture would be a signal.

On macOS `connectCloakProfile` stops with the profile error above, because it passes a profile of its
own. There, launch the same binary on a throwaway profile, without the pinned seed:
`launchBrowser({ browserPath: omowright.findCloakBrowserPath() })`. It throws when CloakBrowser is not
installed: say so, and never use another browser as a silent substitute.

## When it is the right engine

| Reason | Why the attached engine cannot |
|---|---|
| A throwaway or pinned synthetic profile | the attached engine is the user's real profile |
| Bot-scoring or fingerprint evasion | you do not get to configure the user's browser |
| Solving a challenge widget programmatically | needs coordinate control and OCR |
| Reading the network instead of the DOM | needs request interception on your own target |
| A QA flight trace (steps, HAR, screenshots) | recording someone's real session is not acceptable |
| Headless or unattended runs | the user's browser is on their desk |

For anything that needs the user's login, the attached engine wins. For extracting text from a
blocked URL, neither: use the `ultimate-browsing` skill.

## The page

The page is Playwright-shaped: `goto`, `snapshot`, `locator(ref | css)`, `click`, `fill`,
`press`, `hover`, `check`, `selectOption`, `dragTo`, `setInputFiles`, `screenshot`, `pdf`,
`evaluate`, `keyboard`, `mouse`, `frameLocator`, `getByRole` / `getByText` / `getByLabel`, and the
waits `waitForFunction(fn, arg, { timeout })`, `waitForResponse` / `waitForRequest`, `waitForURL`,
`waitForLoadState`, `locator.waitFor`. Write the PNG that `page.screenshot()` returns yourself: omowright moves
a `path` under `/tmp` to another folder. A locator's `screenshot()` is WebP with an
8 px margin unless you pass `{ type: "png", margin: 0 }`. `page.emulateMedia({ colorScheme, reducedMotion })` sets
media features; raw `Emulation.*` CDP is never needed. A snapshot is an accessibility tree
with virtual refs (`[ref=e3]`, cross-origin frames as `f1e3`); `compactSnapshot()` drops the refs
map, about half the bytes. Readiness is a content probe (body plus interactive elements, landmarks
or text), not a timer; `goto(url, { waitUntil: "commit" })` is the escape hatch for empty pages.

## Reference

- [ladder.md](ladder.md) — the escalation ladder, viewport pinning, `createCua`, `createCaptcha`
- [network.md](network.md) — `createNetworkSnoop`, `collectWhileScrolling`, `createTrace`, `createRoutes`
- [frames-and-humans.md](frames-and-humans.md) — `snapshotWithFrames`, `describeLayers`, dialog policy, `emulate`, `requestHuman`

The omowright repository's own agent guide and its `presets/*`
is the authoritative, longer treatment of each; these pages are the routing summary.
