# ATTRIBUTION / NOTICE

This skill (`browser`) comes from oh-my-openagent 5.1.188 and is adapted to Claude Code: Claude in Chrome
is the first way to the user's own browser, the examples are Node scripts, `scripts/omowright.mjs` has a
launch helper, `scripts/browser-hold.mjs` is new, and the part for omo's desktop app is gone. It is
project-original documentation plus a copy of one library it drives.

## omowright — bundled

The owned engine and the client for BrowserSkill both come from **omowright** 0.5.4.

- Upstream: the `omowright` package (npm, https://github.com/code-yeongyu/omowright).
- License: MIT
- What ships here, byte for byte as in oh-my-openagent 5.1.188: `runtime/omowright/index.js` (the library
  bundled into one ESM file, including its `ws` and `zod` dependencies), `runtime/omowright/page-bundle.js`
  (the in-page snapshot script it reads at import time), `runtime/omowright/LICENSE` (omowright's MIT text)
  and `manifest.json` with the version and file digests. `THIRD-PARTY.txt` adds the licences of `ws` and
  `zod`.
- `scripts/omowright.mjs` loads this copy and no other: it reads no environment variable and no
  installed package. The bundle itself has no lookup in omo's folders.

## BrowserSkill — driven, not vendored

The second attached engine reaches the user's browser through **BrowserSkill** by Tencent.

- Upstream: https://github.com/Tencent/BrowserSkill
- License: MIT
- What ships here: nothing of BrowserSkill's. omowright speaks the daemon's IPC protocol (BrowserSkill
  v0.7.1 uses protocol `2.1`, backward-compatible with `2.0`); the user installs the `bsk` CLI from
  upstream's own installer (run by `scripts/browser-install.mjs`) and the extension from the Chrome
  Web Store / Edge Add-ons listings (registered by the same script through Chrome's
  external-extension mechanism) or, for Firefox 153+ MV3 (Standard Mode and WebDriver BiDi Enhanced
  Mode), from upstream's GitHub Releases. This package never bundles a browser binary or an
  extension payload.

## Owned-engine references

`references/owned-engine/` summarizes omowright's own skill and presets (escalation ladder,
network-first reading, frames, dialogs, human handoff) as routing text; the library's repository
is the authoritative treatment.
