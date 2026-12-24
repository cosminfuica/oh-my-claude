# Browser setup (Web capture)

Capture with a Node script that uses omowright. The library is bundled in the `browser` skill, whose
folder SKILL.md names. Write the script outside the project, run it with Bash, and start it with:

```js
import { writeFile } from "node:fs/promises"
import { launchBrowser, loadOmowright } from "<browser skill folder>/scripts/omowright.mjs"
const { omowright } = await loadOmowright()
```

## Owned engine (default for QA) - the capture matrix

A browser your code launches, with a throwaway profile, pinned viewport and no user state.
`launchBrowser` opens no listening port, and `close()` reaps the process and deletes the profile. One loop produces the
whole matrix the skill requires: phone (true mobile emulation) and desktop, light and dark, top
and scrolled-to-end, plus the reduced-motion variant for motion frames. `page.screenshot()` is a
PNG of the page itself, so no browser chrome can appear in it.

```js
// urls ({ route: url }) and outDir belong to this QA run.
const browser = await launchBrowser()
const media = (page, sid, scheme, motion) => page.cdp.send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: motion }],
}, sid)
let page
try {
  page = await browser.newTab("about:blank")
  const sid = await page.resolveSessionId()
  for (const [route, url] of Object.entries(urls)) {
    for (const device of ["iphone-14", "desktop-1440"]) {        // 390 @ DPR 3, mobile + touch (overlay scrollbars); 1440 @ DPR 1. Add { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false, hasTouch: false } for page layouts.
      await omowright.emulate(page, device)
      for (const scheme of ["light", "dark"]) {
        await media(page, sid, scheme, "no-preference")
        await page.goto(url, { waitUntil: "load" })               // then wait for the page's own ready state (a locator, waitForURL, network snoop), never a sleep
        await writeFile(`${outDir}/${route}-${device}-${scheme}-top.png`, await page.screenshot())
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await writeFile(`${outDir}/${route}-${device}-${scheme}-end.png`, await page.screenshot())
      }
    }
  }
  // Motion frames: drive the state (hover/press/open), then capture rest, ~100 ms and settled; repeat under
  // media(page, sid, scheme, "reduce") for the reduced-motion pass.
} finally {
  if (page) await omowright.emulate(page, null)
  await browser.close()
}
```

Chrome must already be installed; report an absent executable rather than downloading a managed
browser. For bot-scored or WAF targets use CloakBrowser: the `browser` skill's
`references/owned-engine/README.md` covers it, with the way that works on macOS.

## Attached engine (authenticated pages)

When the capture needs the user's login, drive the browser they are signed into instead of
cloning its profile. When the session has the `mcp__claude-in-chrome__*` tools, use them:
`resize_window` to 1440 x 900, then `computer` with `action: "screenshot"` and `save_to_disk: true`. They
have no phone emulation, so take the 390 captures through BrowserSkill below, or mark the `(phone)`
items UNVERIFIED with that reason. Without them, use BrowserSkill for the whole matrix:

```js
const session = await omowright.connectBrowserSkill({ name: "visual-qa capture", focused: false })
const sync = async () => (await session.cooperate("sync")).context_id   // BrowserSkill 0.4: one context per page action
try {
  await session.navigate(url, { waitUntil: "load" })             // first navigation: no sync (it throws on the blank tab)
  await session.resize(1440, 900, { context: await sync() })     // desktop column of the matrix
  await writeFile(`${outDir}/${route}-1440-top.png`, (await session.screenshot()).buffer)   // { buffer, width, height }
  await session.emulate({ overrides: { width: 390, height: 844, mobile: true }, context: await sync() })  // phone column; `off: true` restores
  await writeFile(`${outDir}/${route}-390-top.png`, (await session.screenshot()).buffer)
} finally {
  try { await session.emulate({ off: true, context: await sync() }) }   // a refused sync must not skip stop()
  finally { await session.stop() }
}
```

The attached engine follows the signed-in browser's own colour scheme; switch the OS or browser
theme between the light and dark passes, and record which theme each file carries.

NEVER launch anything against, or clear cookies/cache/site data from, the user's live profile;
the attached engine is the only sanctioned way to a signed-in page. If no extension is connected,
follow the `browser` skill's "attached" part, relay the one human step it names, and wait — do
not fall back to the owned engine for an authenticated criterion.

## Capture at a fixed viewport

Match CSS viewport AND PNG dimensions: pin `deviceScaleFactor` through `emulate` (owned engine).
Attached `resize(width, height)` sets the window size only and leaves the device pixel ratio at the
user's display, so on the attached engine record the capture's DPR (PNG width / CSS viewport width)
and compare against a reference taken at that DPR. Never resize the PNG to force a pass; a 390-wide capture at desktop
DPR with classic scrollbars is not a phone capture. Wait for the specific page state (a locator,
a `waitForURL`, a `createNetworkSnoop(page).waitFor(...)`), not a sleep, then compare:

```sh
node "$SKILL_DIR/scripts/visual-qa.mjs" image-diff reference.png actual.png
```

Inspect `dimensionsMatch` and `diffRatio`, then inspect the image. Close every browser and session
and the fixture server, even on a failed capture; `browser.close()` in the `finally` also removes the owned profile.
