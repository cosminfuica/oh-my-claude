---
name: visualize
description: "Builds a self-contained HTML page (chart, table, diagram, dashboard) to show beside a reply. Use before publishing one with the Artifact tool, or whenever an answer reads better as a page than as prose."
---

# Visualize

A page shown beside a reply appears in the reader's theme and is read in a few seconds. It earns its place only by being clearer than the paragraph it replaces. This skill owns what is particular to such a page. The data work belongs to `data-scientist` and the design work to `frontend`: load those skills for their parts instead of improvising them here.

## The loop

Do these in order. Never show a page you have not looked at.

1. **Data: load `data-scientist`.** Compute every figure at its source, at the grain the reader needs: SQL in the database when the data lives in one, DuckDB or Polars over files, and only the aggregate the chart draws comes back. Follow `${CLAUDE_PLUGIN_ROOT}/skills/data-scientist/references/visualization.md` for which chart answers which question, where a day starts, and the cross-check. Keep the query: every number on the page must trace back to it.
2. **Design: load `frontend`.** Use it for hierarchy, type, spacing and states. `frontend` exempts an inline page from its `DESIGN.md` gate, Lighthouse audit and research lanes, and the constraints below replace them: the page brings no fonts of its own and takes its colors from the palette block.
3. **Build one self-contained page** under the constraints below and the Draft guard in `frontend`. Give each role its own class name, prefixed or scoped under its chart's parent selector: a short global class such as `.k` that a KPI grid and a bar segment share styles both, and lifted every cache bar off its baseline in one shipped page.
4. **Lint before you render.** Run `node "${CLAUDE_PLUGIN_ROOT}/skills/frontend/scripts/check-draft-guard.mjs" <page file>` (write a page you built as a string to a file first). Exit 1 means a coloured edge bar, an accent outline, promotional filler copy, an emoji icon, a hype badge, or a hard-coded vanity stat is in the page: remove it and rerun. Nothing is previewed or shown until it exits 0.
5. **Preview and look.** Render the page file through the `browser` skill with the script below, in dark and in light, at 1000 px and at 390 px: all four views every time, because a page checked in one theme or one width ships broken in another. In each view, measure two things on every chart: the largest bar's rendered height against value ÷ axis maximum × plot height, and each legend swatch's computed colour against its series' colour. Then check that the first and last axis labels are whole. The draft-guard lint cannot catch a misdrawn bar; only these measurements do. Open each screenshot with the Read tool, read the console, fix what you see, and preview again.
6. **Show it** with the `Artifact` tool when the session has it. That sends the page to claude.ai, where it stays private to the user until they share it, so ask first when the page holds data the user would not expect to leave the machine. Without the tool, keep the file where the user can find it and give its absolute path as a link: the desktop app opens it in the Browser pane. Then write only what the page does not already say.

The preview script. Write it outside the project and run it with `node`:

```js
import { writeFile } from "node:fs/promises"
import { launchBrowser, loadOmowright } from "${CLAUDE_PLUGIN_ROOT}/skills/browser/scripts/omowright.mjs"
const { omowright } = await loadOmowright()
const browser = await launchBrowser()
try {
  const page = await browser.newTab("about:blank")
  for (const width of [1000, 390]) {
    await omowright.emulate(page, { width, height: 900, deviceScaleFactor: 2, mobile: width === 390, hasTouch: width === 390 })
    for (const colorScheme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme })
      await page.goto("file:///abs/page.html", { waitUntil: "load" })
      const measured = await page.evaluate(() => ({
        clipped: document.documentElement.scrollWidth > innerWidth,
        bars: [...document.querySelectorAll(".chart-bar")].map((bar) => bar.getBoundingClientRect().height),
        colors: [...document.querySelectorAll(".chart-bar, .chart-swatch")].map((el) => getComputedStyle(el).backgroundColor),
      }))   // use the page's own class names
      console.log(width, colorScheme, measured, await page.console.logs({ levels: ["error", "warning"] }))
      await writeFile(`/abs/preview/${width}-${colorScheme}.png`, await page.screenshot({ fullPage: true }))
    }
  }
} finally {
  await browser.close()
}
```

## Constraints of the page

- **No network.** Inline every script, style, font and image (`data:` URIs); an artifact's sandbox blocks most requests and a saved file must work offline, so a CDN library can leave a blank chart. Draw with hand-written SVG when a library cannot be inlined.
- **One palette, both themes.** Color only through custom properties that the page declares once. Use the project's own palette when it has one, otherwise this block. A literal color anywhere else holds in one theme only. `light-dark()` follows the theme only when the page declares `:root { color-scheme: light dark; }`; without it every color renders its light value in the dark theme.

  ```css
  :root {
    color-scheme: light dark;
    --background: light-dark(#ffffff, #0b0b0c); --foreground: light-dark(#18181b, #ededef);
    --muted: light-dark(#f4f4f5, #1c1c1f); --muted-foreground: light-dark(#5b5b64, #a1a1aa);
    --card: light-dark(#ffffff, #141416); --border: light-dark(#e4e4e7, #2a2a2e);
    --primary: light-dark(#1d4ed8, #60a5fa); --accent: light-dark(#eef2ff, #1e2a4a);
    --destructive: light-dark(#b91c1c, #f87171); --warning: light-dark(#b45309, #fbbf24); --success: light-dark(#15803d, #4ade80);
    --chart-1: light-dark(#2563eb, #60a5fa); --chart-2: light-dark(#0d9488, #2dd4bf); --chart-3: light-dark(#d97706, #fbbf24);
    --chart-4: light-dark(#9333ea, #c084fc); --chart-5: light-dark(#e11d48, #fb7185); --chart-6: light-dark(#4d7c0f, #a3e635);
    --font-sans: system-ui, sans-serif; --font-mono: ui-monospace, monospace; --radius: 8px;
  }
  ```
- **Part of the reply, not a card.** Fluid width with a small outer padding of its own, and no border or banner. Give charts fixed pixel heights, not heights that scale with the width. Draw bars as HTML elements in a fixed-height container, each sized as a percentage of it, not as a fluid SVG stretched with `preserveAspectRatio="none"`, which stretches its text and strokes too. Put axis labels in HTML, positioned by percentage: centre the inner labels on their tick, but align the first label's left edge and the last label's right edge to the chart's edges, or both clip at 390 px.
- **Readable without scripts.** Some viewers open an HTML file with scripts off. Put the figure itself in markup or SVG, and use scripts only for interaction.
- **Traceable.** Show how the numbers were computed in a small, muted "How this was computed" block (the query or aggregation), and state caveats near the figure when they change how a number reads: dropped rows, a partial window (today's unfinished day, marked on its own bar with a lighter fill or hatch and a label, not only in a subtitle), a small sample. Name the second source the figures were checked against.
- **Designed empty and error states.** No data, or a failed query, is stated in the same visual language, never as a blank frame.
- **Links.** Keep data out of link addresses.

## Before you show it

- The title, in the heading and in `<title>`, states the finding, not the dataset name.
- Axis labels carry units, numbers use tabular figures and a sensible precision, and nothing clips at 390 px.
- The series colors separate in both themes, and the console is clean.
