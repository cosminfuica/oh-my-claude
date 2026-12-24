---
name: browser
description: "Drives a real browser through Claude in Chrome or the bundled omowright library: sites the user is already signed into, forms and clicks, JS-rendered pages, screenshots, web QA, extension popups, a human handoff for login, CAPTCHA or OTP, and a browser you own for scraping, bot-scored targets, network capture and QA traces. Use for any interactive browser task; not for a plain search or an unblocked static fetch."
---

# Browser

Two engines. Choose the engine before you act:

| You need | Engine | Entry point |
|---|---|---|
| A site the user is signed into, a step only they can do | **attached** — the user's own browser | the `mcp__claude-in-chrome__*` tools when this session has them, otherwise BrowserSkill: `connectBrowserSkill()` |
| A tab the user already has open, an extension popup | **attached**, through BrowserSkill | `connectBrowserSkill()` |
| QA of a local or public page, screenshots at device sizes, scraping, network capture, a QA trace, bot-scored targets, headless runs | **owned** — a browser your code launches on a throwaway profile | `launchBrowser()` / `connectCloakProfile()` |
| The tab the user watches beside the chat in the Claude desktop app: QA of an app under development, a sign-in they do themselves in a visible tab | the app's built-in browser, with its own profile | the `mcp__Claude_Browser__*` tools |
| A 403/WAF host neither engine opens, a platform with a native reader, an archive snapshot | neither | the `ultimate-browsing` skill |

**Anything that needs the user's logins is attached.** It works in its own tabs or window inside the
user's own profile, never a copy, and exists only where the user enabled the extension. Never
substitute one engine for the other silently, and **never launch a headless browser because the
attached one is missing**: it has none of the user's sessions. When a site permission or a browser is
refused, that is the user's answer: stop browser work and report it, do not open another browser.

Without the Chrome tools, run `node "${CLAUDE_SKILL_DIR}/scripts/browser-doctor.mjs" --json` before the
first session. `ready` means start with BrowserSkill. Every other state means: relay one step and wait.
With a claude.ai login that step is `/chrome`, which connects the Claude in Chrome extension. Where
Claude in Chrome does not work (an API key, Bedrock, Google Cloud, Foundry, WSL), it is the doctor's
next step: [references/install.md](references/install.md).

omowright ships inside this skill and runs from a Node script. Write each flow to a file in a scratch
folder outside the project, run it with Bash (`node <scratch>/<task>.mjs`), print what you need with
`console.log`, and look at a saved PNG with the Read tool. Every script starts with:

```js
import { launchBrowser, loadOmowright } from "${CLAUDE_SKILL_DIR}/scripts/omowright.mjs"
const { omowright } = await loadOmowright()
```

In every reference file, `$SKILL_DIR` means `${CLAUDE_SKILL_DIR}`; write the absolute path.

## Three rules for both engines

**1. WAIT FOR A STATE, NEVER FOR A CLOCK.** No `sleep`, no `setTimeout` delay, no hand-written
poll loop: a fixed delay fails on a slow page and wastes itself on a fast one. Start the wait
before the action that causes it. `goto`, `newTab` and `navigate` already wait for content, so
nothing follows them.

| Waiting for | Owned | Attached (BrowserSkill) |
|---|---|---|
| Page content appearing or changing | `page.waitForFunction(fn, undefined, { timeout })` (options are the THIRD argument), `page.locator(ref).waitFor()` | `navigate(url, { waitUntil: "networkidle" })`; later, `session.waitForElement(target, { state: "visible", timeoutMs })`, or for any other state `evaluate` a promise that resolves on it (`{ awaitPromise: true, timeoutMs, context }`) |
| The request an action triggers | `const got = page.waitForResponse("**/api/x")`, act, `await got` | `waitForNavigation()` after an action that navigates |
| A feed that loads more as you scroll | `omowright.collectWhileScrolling(page, snoop, { minItems, maxScrolls, extract })` over a `createNetworkSnoop`: [network.md](references/owned-engine/network.md) | `session.scrollTo(target)`, then wait as in the first row |
| A person | `requestHuman(page, { prompt, until })` | `session.requestHelp({ prompt, targets })` |

**2. ONE SCRIPT PER FLOW, AND A LONG WAIT GOES TO THE BACKGROUND.** A launched browser closes with
its script, and a new launch for every step throws the page state away, so put the whole flow in one
script. When you must look before you know the next step, hold one browser open by name. Start this
with Bash and `run_in_background: true`; it prints `READY checkout` and keeps running:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/browser-hold.mjs" checkout     # --headed for a visible window
```

Every later script joins it and finds the same page as the last one left it:

```js
const browser = await omowright.connectNamed("checkout")
const tab = (await browser.listTargets()).find((t) => t.type === "page" && t.url.includes("localhost:3000"))
const page = await browser.attachPage(tab.id)     // the first script opens it instead: await browser.newTab(url)
// each script ends with: await browser.close()   (lets go; the browser stays open)
// the task's last script, on success and failure: await browser.cdp.send("Browser.close"); await browser.close()
```

Refs and `emulate` end with the script that made them: find the element by role and name
(`page.getByRole("button", { name: "Pay" })`), and emulate again. Anything that may run longer than a
Bash call (a person, a deploy, a slow job) is **never awaited in the foreground**. Run that script
with `run_in_background: true` and let it print how the wait ended; the notification at its end wakes
you on success and on timeout alike:

```js
// given: page
await page.waitForFunction(() => !!document.querySelector("[data-user]"), undefined, { timeout: 600_000 })
  .then(() => console.log("signed in"), (e) => console.log(`failed: ${e.message}`))
```

The same shape holds for `requestHelp`, `requestHuman` and any other promise. For a state outside
the page (a dev server, a build) run a command in the background instead:
`until curl -sf localhost:3000 >/dev/null; do sleep 1; done; echo READY`.

**3. READ WITHIN A TOKEN BUDGET.** Read the smallest thing that answers the question:
`find` or `read_page` with `filter: "interactive"` in Claude in Chrome; `session.observe({ maxTokens: 4000 })` in BrowserSkill, and `session.read(target)` for the text, value or attributes of a few nodes; `omowright.compactSnapshot(await page.snapshot({ find: "Checkout" }))`
owned (`{ interactive: true }` for controls only, `{ diff: true }` after an action).
`omowright.snapshotTokens(snapshot).estTokens` measures a tree before you print it. From
`evaluate`, return the fields you need; never print `getHtml()`, `innerHTML` or a page's `innerText`.

## The loop (owned)

```js
// after the two loader lines
import { writeFile } from "node:fs/promises"
const browser = await launchBrowser()                             // headless, on a throwaway profile it deletes at close; bot-scored target: connectCloakProfile() instead
try {
  const page = await browser.newTab("http://localhost:3000/")
  await omowright.emulate(page, "iphone-14")                      // iphone-14 | pixel-7 | ipad-air | desktop-1440
  console.log(omowright.compactSnapshot(await page.snapshot({ interactive: true })))   // role "name" [ref=e7]
  const saved = page.waitForResponse("**/api/cart")
  await page.getByRole("button", { name: "Add to cart" }).click(); await saved          // or page.locator("e7") with a ref of the latest snapshot
  await writeFile("<scratch>/cart.png", await page.screenshot())                        // then open it with Read
} finally {
  await browser.close()
}
```

Launch, network capture, frames, coordinates and CAPTCHA: [references/owned-engine/README.md](references/owned-engine/README.md).

## The loop (attached, Claude in Chrome)

1. **Load the tools in one ToolSearch call** when they are deferred: `select:` and the full names of
   `tabs_context_mcp`, `tabs_create_mcp`, `navigate`, `read_page`, `find`, `computer`, `form_input`,
   `browser_batch` and `tabs_close_mcp`, each with the prefix `mcp__claude-in-chrome__`. For debugging add
   `read_console_messages` and `read_network_requests`.
2. **Work in your own tab.** Call `tabs_context_mcp` first, open a tab with `tabs_create_mcp`, and
   close it with `tabs_close_mcp` at the end, on success and failure. Only tabs in your group are
   reachable; never invent tab ids. A tab the user already has open is a BrowserSkill borrow.
3. **Read, act, read.** Take refs from `read_page` or `find`, act with `computer` or `form_input`, then
   read the changed part again: refs go stale on navigation and large DOM changes. `navigate` waits for
   the page, so no `wait` action follows it. Send steps you can predict together through `browser_batch`.
4. **Evidence:** `computer` with `action: "screenshot"` and `save_to_disk: true` returns a file path.
5. **Two identical failures mean change approach, not retry.** A click that opens an `alert`,
   `confirm` or `prompt` blocks the extension; avoid it, or ask the user to close the dialog.

## The loop (attached, BrowserSkill)

```js
const session = await omowright.connectBrowserSkill({ name: "<task>", focused: false })
const sync = async () => (await session.cooperate("sync")).context_id                      // strict policy: one context per gated action
await session.navigate("https://example.com/", { waitUntil: "load" })                      // the first navigate needs no context
const vom = await session.observe({ maxTokens: 4000 })                                     // @eN refs; shadow DOM and frames included
const { items } = await session.read("a")                                                  // [{ ref, values: { text } }]: no context, no script
await session.hover("a", { context: await sync(), expect: [{ target: "a", field: "text", equals: items[0].values.text }] })
await session.press("End", { context: await sync() })
await session.navigate("https://example.org/", { waitUntil: "load", context: await sync() })
const shot = await session.screenshot()                                                    // { buffer, width, height, captureId }
console.log(session.sessionId)                                                             // the session outlives the script
// the task's last script, on success and failure: await session.stop()                    // returns borrowed tabs
```

A later script takes the same session up by that id:
`const session = new omowright.BskSession(new omowright.BskIpcClient(), { sessionId: "ckhg" })`.

1. **Refs are reissued by every read, `cooperate("sync")` included.** Act on a ref in the cycle you
   read it, or use a CSS selector, which resolves live; navigation and large DOM changes stale all refs.
2. **Two identical failures mean change approach, not retry.** A third identical attempt is a defect.
3. **Sync before every gated action except the first navigate.** Under the default `strict`
   policy a context from `session.cooperate("sync")` is good for one action; reads (`observe`,
   `read`, `snapshot`, `screenshot()`, `waitForElement`, `waitForNavigation`) need none. `expect`
   names facts the extension checks right before the input; a false one refuses the action and
   nothing reaches the page. Under strict that refusal carries `cooperation_sync_required` and
   a message starting `Precondition failed:`, so read the page again instead of waiting. The `target` policy reuses one context
   across DOM actions: [references/commands.md](references/commands.md). On
   `cooperation_sync_required` the person is using the tab:
   `session.cooperate("wait", { timeoutMs: 25_000 })` until `ready`, read again and replan; never
   replay the refused action.
4. **Borrow a user tab explicitly** (`tabList({ scope: "user" })`, `tabBorrow(id)`, `tabReturn(id)`).
   Borrowing prompts the user; never invent tab ids and never repeat a denied borrow.
5. **Always `stop()` the session**, and keep `focused: false`: the browser belongs to someone who is
   probably using it.

Every method, its options, the gated list and the failure codes: [references/commands.md](references/commands.md).

## When a human is the only way through

Login, CAPTCHA, OTP, a payment confirmation, a consent dialog. In Claude in Chrome, tell the user the
one step in your reply, end the turn, and read the page again when they answer. In BrowserSkill, ask
in the page, from a script that runs in the background (rule 2):

```js
// given: session
await session.requestHelp({ prompt: "<what you need done>", targets: ["@e4"], timeoutMs: 300_000 })
  .then((r) => console.log(r.outcome), (e) => console.log(`failed: ${e.message}`))
```

When it ends, read its output and the page again. Respect a `cancelled` or `timed_out` outcome; do not
work around it by changing the extension's automation settings.

## Rules

- **Never read credentials through the page.** No `evaluate` that extracts a password, token,
  cookie or recovery code. The value of the attached engine is that the browser is already signed in.
- **Never clear cookies, cache or site data.** It is the user's real profile; clearing it logs them
  out everywhere. No flow here needs it.
- **Bot-scored or WAF targets never go through the attached engine** — route them to the
  `ultimate-browsing` skill, whose browser tier is `connectCloakProfile()`. The BrowserSkill
  daemon enables console capture on every tab it drives, which is a known automation signal.

## Where the rest lives

| Topic | Read |
|---|---|
| BrowserSkill session methods, targets, options, error codes | [references/commands.md](references/commands.md) |
| BrowserSkill doctor states, installing the CLI, daemon and extension, the one human step | [references/install.md](references/install.md) |
| Agent on one machine, browser on another | [references/remote.md](references/remote.md) |
| Owned engine: launch, snapshot ladder, network, frames, human handoff | [references/owned-engine/README.md](references/owned-engine/README.md) |
| Reading a 1Password vault the user has unlocked | [references/recipes/1password.md](references/recipes/1password.md) |
