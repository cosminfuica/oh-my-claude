#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/frontend/scripts/perfection/check-draft-guard.ts. Do not edit.

// scripts/shims/bun.mjs
import { spawn as spawnChild } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, createReadStream, readdirSync, realpathSync, statSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, dirname, extname, join, matchesGlob } from "node:path";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { crc32 } from "node:zlib";
var TYPES = {
  ".7z": "application/x-7z-compressed",
  ".apk": "application/vnd.android.package-archive",
  ".asc": "application/pgp-signature",
  ".bz2": "application/x-bzip2",
  ".deb": "application/x-debian-package",
  ".dmg": "application/x-apple-diskimage",
  ".exe": "application/x-msdownload",
  ".gz": "application/gzip",
  ".html": "text/html;charset=utf-8",
  ".jar": "application/java-archive",
  ".jpg": "image/jpeg",
  ".json": "application/json;charset=utf-8",
  ".md": "text/markdown",
  ".msi": "application/x-msdownload",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".rpm": "application/x-redhat-package-manager",
  ".sig": "application/pgp-signature",
  ".svg": "image/svg+xml",
  ".tar": "application/x-tar",
  ".txt": "text/plain;charset=utf-8",
  ".wasm": "application/wasm",
  ".xml": "application/xml",
  ".xz": "application/x-xz",
  ".zip": "application/zip"
};
var isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};
var realFolder = (path) => {
  try {
    return statSync(path).isDirectory() ? realpathSync(path) : void 0;
  } catch {
    return void 0;
  }
};
function* expand(root, folder, [segment, ...rest], onlyFiles, trail) {
  if (segment === "**") yield* expand(root, folder, rest, onlyFiles, trail);
  const name = new RegExp(
    `^${segment.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`,
    "s"
  );
  let entries = [];
  try {
    entries = readdirSync(join(root, folder), { withFileTypes: true });
  } catch {
  }
  for (const entry of entries) {
    if (!name.test(entry.name)) continue;
    const path = join(folder, entry.name);
    if (segment !== "**" && rest.length === 0) {
      if (!onlyFiles || entry.isFile() || isFile(join(root, path))) yield path;
      continue;
    }
    if (entry.isFile()) continue;
    const real = entry.isDirectory() ? join(trail.at(-1), entry.name) : realFolder(join(root, path));
    if (real === void 0 || trail.includes(real)) continue;
    yield* expand(root, path, segment === "**" ? [segment, ...rest] : rest, onlyFiles, [...trail, real]);
  }
}
var Bun = {
  argv: process.argv,
  hash: { crc32: (data) => crc32(data) },
  sleep: (ms) => sleep(ms),
  stdin: { stream: () => Readable.toWeb(process.stdin) },
  file: (path) => ({
    type: TYPES[extname(path).toLowerCase()] ?? "application/octet-stream",
    text: () => readFile(path, "utf8"),
    bytes: () => readFile(path),
    arrayBuffer: async () => new Uint8Array(await readFile(path)).buffer,
    stream: () => createReadStream(path),
    exists: async () => isFile(path)
  }),
  async write(path, data) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  },
  which(command) {
    for (const folder of (process.env.PATH ?? "").split(delimiter)) {
      const path = join(folder, command);
      try {
        accessSync(path, constants.X_OK);
        if (isFile(path)) return path;
      } catch {
      }
    }
    return null;
  },
  spawn(argv, { cwd, env, timeout, stdout, stderr }) {
    const pipe = (option) => option === "pipe" ? "pipe" : "ignore";
    const child = spawnChild(argv[0], argv.slice(1), {
      cwd,
      env,
      timeout,
      stdio: ["ignore", pipe(stdout), pipe(stderr)]
    });
    return {
      stdout: child.stdout && Readable.toWeb(child.stdout),
      stderr: child.stderr && Readable.toWeb(child.stderr),
      get signalCode() {
        return child.signalCode;
      },
      exited: new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", (code) => resolve(code ?? 1));
      })
    };
  },
  CryptoHasher: class {
    constructor(algorithm) {
      this.hash = createHash(algorithm);
    }
    update(data) {
      this.hash.update(data);
      return this;
    }
    digest(encoding) {
      return this.hash.digest(encoding);
    }
  },
  Glob: class {
    constructor(pattern) {
      this.pattern = pattern;
    }
    // Node's globSync skips hidden names and linked folders, and upstream's scan asks for both.
    *scanSync({ cwd, onlyFiles }) {
      yield* expand(cwd, "", this.pattern.split("/"), onlyFiles, [realpathSync(cwd)]);
    }
    match(path) {
      return matchesGlob(path, this.pattern);
    }
  }
};

// packages/shared-skills/skills/frontend/scripts/perfection/check-draft-guard.ts
import { readFileSync } from "node:fs";

// packages/shared-skills/skills/frontend/scripts/perfection/accent-stripes/findings.ts
var RULE_MESSAGES = {
  "edge-stripe": "coloured one-side border on a box, rounded or square",
  "pseudo-bar": "coloured ::before/::after bar along one side of a box",
  "inset-shadow-stripe": "inset box-shadow stripe along one side of a box",
  "gradient-stripe": "hard-stop gradient band along one edge of a box",
  "accent-outline": "accent-tinted full outline on a rounded card"
};
function lineLocator(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text.charAt(i) === "\n") starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = lo + hi + 1 >> 1;
      if ((starts[mid] ?? 0) <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: offset - (starts[lo] ?? 0) + 1 };
  };
}

// packages/shared-skills/skills/frontend/scripts/perfection/accent-stripes/css-parse.ts
function blankComments(text, lineComments) {
  let out = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  if (lineComments)
    out = out.replace(/(^|[^:"'])\/\/[^\n]*/g, (m, lead) => lead + " ".repeat(m.length - lead.length));
  return out;
}
function splitTopLevel(value, separator) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of value) {
    if (ch === "(" || ch === "[") depth += 1;
    if (ch === ")" || ch === "]") depth -= 1;
    const splits = depth === 0 && (separator === "," ? ch === "," : /\s/.test(ch));
    if (splits) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}
function resolveSelector(parent, child) {
  if (!parent) return child;
  const parents = splitTopLevel(parent, ",");
  return splitTopLevel(child, ",").flatMap((c) => parents.map((p) => c.includes("&") ? c.replaceAll("&", p) : `${p} ${c}`)).join(", ");
}
function nearestSelector(stack) {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const frame = stack[i];
    if (frame && !frame.selector.startsWith("@")) return frame.selector;
  }
  return void 0;
}
function addStatement(frame, statement, offset) {
  const text = statement.trim();
  if (!frame || !text) return;
  if (text.startsWith("@apply")) {
    frame.applyOffset ??= offset;
    frame.applyClasses.push(
      ...text.slice("@apply".length).replace(/!important/g, "").split(/\s+/).filter(Boolean)
    );
    return;
  }
  const colon = text.indexOf(":");
  if (colon <= 0) return;
  frame.declarations.push({
    prop: text.slice(0, colon).trim().toLowerCase(),
    value: text.slice(colon + 1).trim(),
    offset
  });
}
function parseCss(source, baseOffset = 0, lineComments = false) {
  const text = blankComments(source, lineComments);
  const rules = [];
  const stack = [];
  let buffer = "";
  let bufferStart = -1;
  let parens = 0;
  let quote = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (quote) {
      buffer += ch;
      if (ch === quote && text.charAt(i - 1) !== "\\") quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    if (ch === "(") parens += 1;
    if (ch === ")") parens -= 1;
    if (parens > 0 || quote || ch !== "{" && ch !== "}" && ch !== ";") {
      if (bufferStart < 0 && /\S/.test(ch)) bufferStart = i;
      buffer += ch;
      continue;
    }
    const top = stack[stack.length - 1];
    if (ch === "{") {
      const raw = buffer.trim();
      const selector = raw.startsWith("@") ? raw : resolveSelector(nearestSelector(stack), raw);
      stack.push({ selector, declarations: [], applyClasses: [], offset: baseOffset + Math.max(bufferStart, 0) });
    } else if (ch === ";") addStatement(top, buffer, baseOffset + Math.max(bufferStart, 0));
    else {
      addStatement(top, buffer, baseOffset + Math.max(bufferStart, 0));
      const done = stack.pop();
      if (done && !done.selector.startsWith("@")) rules.push(done);
    }
    buffer = "";
    bufferStart = -1;
  }
  return rules;
}

// packages/shared-skills/skills/frontend/scripts/perfection/accent-stripes/color.ts
var HUES = [
  "red",
  "orange",
  "amber",
  "yellow",
  "lime",
  "green",
  "emerald",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
  "rose"
];
var STATUS_WORDS = [
  "accent",
  "brand",
  "destructive",
  "danger",
  "error",
  "warning",
  "warn",
  "success",
  "info",
  "alert",
  "highlight",
  "positive",
  "negative",
  "critical",
  "attention",
  "tint"
];
var NEUTRAL_WORDS = [
  "slate",
  "gray",
  "grey",
  "zinc",
  "neutral",
  "stone",
  "black",
  "white",
  "transparent",
  "current",
  "currentcolor",
  "inherit",
  "initial",
  "unset",
  "border",
  "divider",
  "separator",
  "line",
  "hairline",
  "muted",
  "subtle",
  "input",
  "surface",
  "background",
  "bg",
  "card",
  "base",
  "outline"
];
var INK_WORDS = ["text", "fg", "foreground", "ink", "content", "label", "body"];
var NAMED_NEUTRAL = /* @__PURE__ */ new Set([
  "black",
  "white",
  "gray",
  "grey",
  "silver",
  "gainsboro",
  "whitesmoke",
  "lightgray",
  "lightgrey",
  "darkgray",
  "darkgrey",
  "dimgray",
  "dimgrey",
  "slategray",
  "slategrey",
  "lightslategray",
  "darkslategray",
  "snow",
  "ivory",
  "linen",
  "transparent",
  "currentcolor",
  "inherit",
  "initial",
  "unset",
  "none"
]);
var NAMED_CHROMATIC = /* @__PURE__ */ new Set([
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "violet",
  "indigo",
  "teal",
  "cyan",
  "magenta",
  "fuchsia",
  "pink",
  "gold",
  "lime",
  "navy",
  "crimson",
  "tomato",
  "coral",
  "royalblue",
  "dodgerblue",
  "deepskyblue",
  "steelblue",
  "seagreen",
  "limegreen",
  "orangered",
  "hotpink",
  "deeppink",
  "darkorange",
  "goldenrod",
  "turquoise",
  "orchid",
  "salmon",
  "maroon",
  "olive",
  "aqua",
  "rebeccapurple",
  "mediumpurple",
  "slateblue",
  "tan"
]);
var CHROMA_THRESHOLD = 0.2;
function classifyName(name) {
  const parts = name.toLowerCase().replace(/^-+/, "").split(/[-_/.\s]+/).filter(Boolean);
  if (parts.some((p) => HUES.includes(p) || STATUS_WORDS.includes(p))) return "chromatic";
  if (parts.includes("primary") || parts.includes("secondary")) {
    if (parts.some((p) => INK_WORDS.includes(p) || NEUTRAL_WORDS.includes(p))) return "neutral";
    return parts.includes("primary") ? "chromatic" : "unknown";
  }
  if (parts.some((p) => NEUTRAL_WORDS.includes(p) || INK_WORDS.includes(p))) return "neutral";
  return "unknown";
}
function chromaFromRgb(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return (max - min) / 255 > CHROMA_THRESHOLD ? "chromatic" : "neutral";
}
function parseNumbers(args) {
  return args.split(/[\s,/]+/).filter(Boolean).map((n) => n.endsWith("%") ? Number.parseFloat(n) / 100 : Number.parseFloat(n));
}
function classifyFunction(fn, args) {
  const raw = args.split(/[\s,/]+/).filter(Boolean);
  const n = parseNumbers(args);
  if (n.some((x) => Number.isNaN(x))) return "unknown";
  if (fn === "rgb" || fn === "rgba") {
    const scale = (i) => raw[i]?.endsWith("%") ? (n[i] ?? 0) * 255 : n[i] ?? 0;
    return chromaFromRgb(scale(0), scale(1), scale(2));
  }
  if (fn === "hsl" || fn === "hsla") {
    const s = raw[1]?.endsWith("%") ? n[1] ?? 0 : (n[1] ?? 0) / 100;
    const l = raw[2]?.endsWith("%") ? n[2] ?? 0 : (n[2] ?? 0) / 100;
    return (1 - Math.abs(2 * l - 1)) * s > CHROMA_THRESHOLD ? "chromatic" : "neutral";
  }
  if (fn === "oklch") return (n[1] ?? 0) > 0.05 ? "chromatic" : "neutral";
  if (fn === "lch") return (n[1] ?? 0) > 20 ? "chromatic" : "neutral";
  return "unknown";
}
function classifyColor(input) {
  const value = input.trim().toLowerCase().replace(/\s*!important$/, "");
  const hex = /^#([0-9a-f]{3,8})$/.exec(value);
  if (hex?.[1]) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return "unknown";
    const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
    return chromaFromRgb(r ?? 0, g ?? 0, b ?? 0);
  }
  const varMatch = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(value);
  if (varMatch?.[1]) {
    const byName = classifyName(varMatch[1]);
    if (byName !== "unknown" || !varMatch[2]) return byName;
    return classifyColor(varMatch[2]);
  }
  const theme = /^theme\(\s*['"]?([\w.-]+)['"]?\s*\)$/.exec(value);
  if (theme?.[1]) return classifyName(theme[1]);
  const fn = /^([a-z]+)\((.*)\)$/.exec(value);
  if (fn?.[1] && fn[2] !== void 0) return classifyFunction(fn[1], fn[2]);
  if (NAMED_NEUTRAL.has(value)) return "neutral";
  if (NAMED_CHROMATIC.has(value)) return "chromatic";
  return "unknown";
}
function looksLikeColor(token) {
  const t = token.toLowerCase();
  return t.startsWith("#") || /^(rgba?|hsla?|oklch|oklab|lch|lab|color-mix|var|theme)\(/.test(t) || NAMED_NEUTRAL.has(t) || NAMED_CHROMATIC.has(t);
}
var COLOR_IN_VALUE = /#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|oklch|lch)\([^)]*\)|var\(--[\w-]+(?:,[^)]*)?\)|\b[a-z]+\b/gi;
function containsChromatic(value) {
  return (value.match(COLOR_IN_VALUE) ?? []).some((c) => looksLikeColor(c) && classifyColor(c) === "chromatic");
}
function classifyUtilityColor(fragment) {
  if (fragment.startsWith("[") && fragment.endsWith("]")) {
    const inner = fragment.slice(1, -1).replace(/^color:/, "").replace(/_/g, " ");
    return classifyColor(inner);
  }
  const bare = fragment.replace(/\/[\w.[\]]+$/, "");
  const head = bare.split("-")[0] ?? "";
  if (HUES.includes(head)) return "chromatic";
  return classifyName(bare);
}

// packages/shared-skills/skills/frontend/scripts/perfection/accent-stripes/declarations.ts
var MIN_STRIPE_PX = 2;
var MAX_BAR_PX = 8;
var SIDES = ["top", "right", "bottom", "left"];
var LOGICAL_SIDE = {
  top: "top",
  right: "right",
  bottom: "bottom",
  left: "left",
  "block-start": "top",
  "inline-end": "right",
  "block-end": "bottom",
  "inline-start": "left"
};
function parseLength(token) {
  const keyword = { thin: 1, medium: 3, thick: 5 };
  const t = token.trim().toLowerCase();
  if (t in keyword) return keyword[t];
  const m = /^(-?\d*\.?\d+)(px|rem|em)?$/.exec(t);
  if (!m?.[1]) return void 0;
  const n = Number.parseFloat(m[1]);
  return m[2] === "rem" || m[2] === "em" ? n * 16 : n;
}
function percent(token) {
  const m = token ? /^(\d*\.?\d+)%$/.exec(token.trim()) : null;
  return m?.[1] ? Number.parseFloat(m[1]) : void 0;
}
function boxValues(value) {
  const v = splitTopLevel(value, " ");
  const [a = "", b = a, c = a, d = b] = v;
  return [a, b, c, d];
}
function parseEdgeShorthand(value) {
  const edge = {};
  for (const token of splitTopLevel(value, " ")) {
    if (looksLikeColor(token)) edge.color = classifyColor(token);
    else if (/^(none|hidden)$/i.test(token)) edge.hidden = true;
    else {
      const length = parseLength(token);
      if (length !== void 0) edge.width = length;
    }
  }
  return edge;
}
function collectEdges(declarations) {
  const edges = new Map(SIDES.map((s) => [s, {}]));
  const merge = (side, patch) => edges.set(side, { ...edges.get(side), ...patch });
  let imageChromatic = false;
  for (const { prop, value } of declarations) {
    if (prop === "border-image" || prop === "border-image-source") imageChromatic = containsChromatic(value);
    else if (prop === "border") SIDES.forEach((s) => merge(s, parseEdgeShorthand(value)));
    else if (prop === "border-width")
      boxValues(value).forEach((v, i) => merge(SIDES[i] ?? "top", { width: parseLength(v) ?? 0 }));
    else if (prop === "border-color")
      boxValues(value).forEach((v, i) => merge(SIDES[i] ?? "top", { color: classifyColor(v) }));
    else {
      const m = /^border-(top|right|bottom|left|block-start|block-end|inline-start|inline-end)(?:-(width|color))?$/.exec(prop);
      const side = m?.[1] ? LOGICAL_SIDE[m[1]] : void 0;
      if (!side) continue;
      if (m?.[2] === "width") merge(side, { width: parseLength(value) ?? 0 });
      else if (m?.[2] === "color") merge(side, { color: classifyColor(value) });
      else merge(side, parseEdgeShorthand(value));
    }
  }
  if (imageChromatic) {
    for (const side of SIDES) if ((edges.get(side)?.width ?? 0) > 0) merge(side, { color: "chromatic" });
  }
  return edges;
}
var CORNER_LONGHAND = {
  "top-left": "tl",
  "top-right": "tr",
  "bottom-right": "br",
  "bottom-left": "bl",
  "start-start": "tl",
  "start-end": "tr",
  "end-end": "br",
  "end-start": "bl"
};
var nonZero = (token) => (parseLength(token) ?? percent(token) ?? 1) > 0;
function roundedCorners(declarations) {
  const corners = /* @__PURE__ */ new Set();
  for (const { prop, value } of declarations) {
    if (prop === "border-radius") {
      const [tl, tr, br, bl] = boxValues(value.split("/")[0] ?? "");
      const values = [
        ["tl", tl],
        ["tr", tr],
        ["br", br],
        ["bl", bl]
      ];
      for (const [corner2, v] of values) {
        if (nonZero(v)) corners.add(corner2);
        else corners.delete(corner2);
      }
      continue;
    }
    const m = /^border-([a-z]+-[a-z]+)-radius$/.exec(prop);
    const corner = m?.[1] ? CORNER_LONGHAND[m[1]] : void 0;
    if (!corner) continue;
    if (nonZero(splitTopLevel(value, " ")[0] ?? "0")) corners.add(corner);
    else corners.delete(corner);
  }
  return corners;
}
var isStripe = (e) => !e.hidden && (e.width ?? 0) >= MIN_STRIPE_PX && e.color === "chromatic";
function hasEdgeStripe(declarations) {
  const edges = [...collectEdges(declarations).values()];
  if (!edges.some(isStripe)) return false;
  const first = edges[0];
  const uniform = edges.every((e) => e.width === first?.width && e.color === first?.color && e.hidden === first?.hidden);
  return !uniform;
}
function isInsetRing(value) {
  return splitTopLevel(value, ",").some((layer) => {
    const tokens = splitTopLevel(layer, " ");
    if (!tokens.some((t) => t.toLowerCase() === "inset")) return false;
    const [x = 0, y = 0, blur = 0, spread = 0] = tokens.map(parseLength).filter((n) => n !== void 0);
    return x === 0 && y === 0 && blur === 0 && spread >= MIN_STRIPE_PX && tokens.some((t) => looksLikeColor(t) && classifyColor(t) === "chromatic");
  });
}
function hasAccentOutline(declarations) {
  const image = declarations.some(({ prop }) => prop === "border-image" || prop === "border-image-source");
  const edges = [...collectEdges(declarations).values()];
  const frame = !image && edges.every((e) => isStripe(e) && e.width === edges[0]?.width);
  return frame || declarations.some(({ prop, value }) => prop === "box-shadow" && isInsetRing(value));
}
function hasRadius(declarations) {
  return roundedCorners(declarations).size > 0;
}
function isInsetShadowStripe(value) {
  return splitTopLevel(value, ",").some((layer) => {
    const tokens = splitTopLevel(layer, " ");
    if (!tokens.some((t) => t.toLowerCase() === "inset")) return false;
    const lengths = tokens.map(parseLength).filter((n) => n !== void 0);
    const [x = 0, y = 0, blur = 0] = lengths;
    const oneSided = Math.abs(x) >= MIN_STRIPE_PX !== Math.abs(y) >= MIN_STRIPE_PX && (x === 0 || y === 0);
    return oneSided && blur === 0 && tokens.some((t) => looksLikeColor(t) && classifyColor(t) === "chromatic");
  });
}
function hasInsetShadowStripe(declarations) {
  return declarations.some(({ prop, value }) => prop === "box-shadow" && isInsetShadowStripe(value));
}
var isBackground = (prop) => prop === "background" || prop === "background-color" || prop === "background-image";
function backgroundIsChromatic(declarations) {
  return declarations.some(({ prop, value }) => isBackground(prop) && containsChromatic(value));
}
function isPseudoBar(declarations) {
  if (!backgroundIsChromatic(declarations)) return false;
  const get = (name) => declarations.findLast((d) => d.prop === name)?.value;
  const has = (name) => get(name) !== void 0;
  const thin = (name) => {
    const n = parseLength(get(name) ?? "");
    return n !== void 0 && n > 0 && n <= MAX_BAR_PX;
  };
  const long = (name, a, b) => (percent(get(name)) ?? 0) >= 50 || has(a) && has(b) || has("inset");
  return thin("width") && long("height", "top", "bottom") || thin("height") && long("width", "left", "right");
}

// packages/shared-skills/skills/frontend/scripts/perfection/accent-stripes/gradient.ts
function linearGradientBodies(value) {
  const bodies = [];
  for (const m of value.matchAll(/(?<![\w-])linear-gradient\(/gi)) {
    const start = (m.index ?? 0) + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < value.length && depth > 0; i += 1) {
      if (value.charAt(i) === "(") depth += 1;
      if (value.charAt(i) === ")") depth -= 1;
    }
    bodies.push(value.slice(start, i - 1));
  }
  return bodies;
}
function stopsOf(body) {
  return splitTopLevel(body, ",").flatMap((arg) => {
    const [color = "", ...positions] = splitTopLevel(arg, " ");
    if (!looksLikeColor(color)) return [];
    return [{ chromatic: classifyColor(color) === "chromatic", positions }];
  });
}
function edgeOf(position) {
  if (position === void 0) return void 0;
  const far = /^calc\(\s*100%\s*-\s*([\d.]+(?:px|rem|em)?)\s*\)$/i.exec(position);
  if (far?.[1]) {
    const px2 = parseLength(far[1]);
    return px2 === void 0 ? void 0 : { far: px2 };
  }
  const px = parseLength(position);
  return px === void 0 ? void 0 : { near: px };
}
var nearPx = (edge) => edge && "near" in edge ? edge.near : void 0;
var farPx = (edge) => edge && "far" in edge ? edge.far : void 0;
var isBand = (px) => px !== void 0 && px > 0 && px <= MAX_BAR_PX;
function isEdgeBand(stops) {
  return stops.some((stop, i) => {
    if (!stop.chromatic) return false;
    const end = nearPx(edgeOf(stop.positions.at(-1)));
    const nextStart = nearPx(edgeOf(stops[i + 1]?.positions[0]));
    if (isBand(end) && nextStart !== void 0 && nextStart <= end) return true;
    const start = farPx(edgeOf(stop.positions[0]));
    const prevEnd = farPx(edgeOf(stops[i - 1]?.positions.at(-1)));
    return isBand(start) && prevEnd !== void 0 && prevEnd <= start;
  });
}
function isTiled(declarations) {
  return declarations.some(
    ({ prop, value }) => prop === "background-size" && splitTopLevel(value, ",").some((layer) => splitTopLevel(layer, " ").some((t) => parseLength(t) !== void 0))
  );
}
function hasGradientEdgeBand(declarations) {
  if (isTiled(declarations)) return false;
  return declarations.some(
    ({ prop, value }) => isBackground(prop) && linearGradientBodies(value).some((body) => isEdgeBand(stopsOf(body)))
  );
}

// packages/shared-skills/skills/frontend/scripts/perfection/accent-stripes/tailwind.ts
var EXEMPT_VARIANT = /^(?:[\w-]+-)?(focus-visible|invalid|user-invalid|aria-invalid|aria-\[invalid[^\]]*\])$/;
var BORDER_STYLE = /* @__PURE__ */ new Set(["solid", "dashed", "dotted", "double", "hidden", "none"]);
var SPACING_PX = { px: 1, "0.5": 2, "1": 4, "1.5": 6, "2": 8 };
function splitVariants(token) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of token) {
    if (ch === "[") depth += 1;
    if (ch === "]") depth -= 1;
    if (ch === ":" && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts;
}
function toUtility(token) {
  const parts = splitVariants(token.trim());
  const util = (parts.pop() ?? "").replace(/^!|!$/g, "").replace(/^-/, "");
  if (!util || parts.some((v) => EXEMPT_VARIANT.test(v))) return void 0;
  const layer = parts.includes("before") ? "before" : parts.includes("after") ? "after" : "base";
  return { util, layer };
}
function arbitraryPx(value) {
  return value.startsWith("[") && value.endsWith("]") ? parseLength(value.slice(1, -1)) : void 0;
}
var SIDE_TOUCHES = {
  t: ["tl", "tr"],
  r: ["tr", "br"],
  b: ["br", "bl"],
  l: ["tl", "bl"],
  s: ["tl", "bl"],
  e: ["tr", "br"],
  x: ["tl", "tr", "br", "bl"],
  y: ["tl", "tr", "br", "bl"],
  bs: ["tl", "tr"],
  be: ["br", "bl"],
  tl: ["tl"],
  tr: ["tr"],
  br: ["br"],
  bl: ["bl"],
  ss: ["tl"],
  se: ["tr"],
  ee: ["br"],
  es: ["bl"]
};
var ALL = ["tl", "tr", "br", "bl"];
var SIDE = /^(?:[tlrbsexy]|bs|be)-/;
function isWide(width) {
  if (!width) return false;
  return ((/^\d+$/.test(width) ? Number.parseInt(width, 10) : arbitraryPx(width)) ?? 0) >= MIN_STRIPE_PX;
}
function isWideSide(util) {
  return isWide(/^border-(?:[tlrbsexy]|bs|be)-(\d+|\[[^\]]+\])$/.exec(util)?.[1]);
}
function roundedCorners2(utils) {
  const corners = /* @__PURE__ */ new Set();
  for (const util of utils) {
    const m = /^rounded(?:-(tl|tr|br|bl|ss|se|ee|es|[trblse]))?(?:-(.+))?$/.exec(util);
    if (!m) continue;
    const touched = m[1] ? SIDE_TOUCHES[m[1]] ?? [] : ALL;
    const off = m[2] === "none" || m[2] === "0" || m[2] === "[0]" || m[2] === "[0px]";
    for (const c of touched) {
      if (off) corners.delete(c);
      else corners.add(c);
    }
  }
  return corners;
}
function colorIsChromatic(fragment) {
  if (!fragment || BORDER_STYLE.has(fragment) || /^\d+$/.test(fragment)) return false;
  if (fragment.startsWith("[") && arbitraryPx(fragment) !== void 0) return false;
  return classifyUtilityColor(fragment) === "chromatic";
}
function borderColorIsChromatic(util) {
  return colorIsChromatic(/^border(?:-(?:[tlrbsexy]|bs|be))?-(.+)$/.exec(util)?.[1]);
}
function hasOutline(utils) {
  const border = utils.some((u) => isWide(/^border-(\d+|\[[^\]]+\])$/.exec(u)?.[1]));
  const borderColor = utils.some((u) => {
    const fragment = /^border-(.+)$/.exec(u)?.[1];
    return fragment !== void 0 && !SIDE.test(fragment) && colorIsChromatic(fragment);
  });
  const ring = utils.some((u) => isWide(/^ring-(\d+|\[[^\]]+\])$/.exec(u)?.[1]));
  const ringColor = utils.some((u) => {
    const fragment = /^ring-(.+)$/.exec(u)?.[1];
    return fragment !== void 0 && !/^(?:inset|offset-)/.test(fragment) && colorIsChromatic(fragment);
  });
  return border && borderColor || ring && ringColor;
}
function thinBar(utils, axis) {
  return utils.some((u) => {
    const m = new RegExp(`^${axis}-(px|0\\.5|1|1\\.5|2|\\[[^\\]]+\\])$`).exec(u);
    if (!m?.[1]) return false;
    const px = SPACING_PX[m[1]] ?? arbitraryPx(m[1]);
    return px !== void 0 && px > 0 && px <= MAX_BAR_PX;
  });
}
function longBar(utils, axis) {
  const full = axis === "h" ? ["h-full", "inset-y-0", "inset-0"] : ["w-full", "inset-x-0", "inset-0"];
  const pair = axis === "h" ? ["top-0", "bottom-0"] : ["left-0", "right-0"];
  return utils.some((u) => full.includes(u)) || pair.every((p) => utils.includes(p));
}
function isPseudoBar2(utils) {
  const chromaticBg = utils.some((u) => u.startsWith("bg-") && classifyUtilityColor(u.slice(3)) === "chromatic");
  return chromaticBg && (thinBar(utils, "w") && longBar(utils, "h") || thinBar(utils, "h") && longBar(utils, "w"));
}
function checkClassSet(tokens, hostRounded = false) {
  const utilities = tokens.map(toUtility).filter((u) => u !== void 0);
  const base = utilities.filter((u) => u.layer === "base").map((u) => u.util);
  const found = [];
  if (base.some(isWideSide) && base.some(borderColorIsChromatic)) found.push("edge-stripe");
  else if ((hostRounded || roundedCorners2(base).size > 0) && hasOutline(base)) found.push("accent-outline");
  const shadows = base.filter((u) => u.startsWith("shadow-[") && u.endsWith("]"));
  if (shadows.some((u) => isInsetShadowStripe(u.slice("shadow-[".length, -1).replace(/_/g, " ")))) {
    found.push("inset-shadow-stripe");
  }
  for (const layer of ["before", "after"]) {
    const utils = utilities.filter((u) => u.layer === layer).map((u) => u.util);
    if (isPseudoBar2(utils) && !found.includes("pseudo-bar")) found.push("pseudo-bar");
  }
  return found;
}
function looksLikeClassList(text) {
  return /(?:^|\s)(?:[\w-]+:)*(?:rounded|border-|ring-|shadow-\[|(?:before|after):)/.test(text);
}

// packages/shared-skills/skills/frontend/scripts/perfection/accent-stripes/markup.ts
var UNITLESS = /* @__PURE__ */ new Set([
  "opacity",
  "z-index",
  "flex",
  "flex-grow",
  "flex-shrink",
  "font-weight",
  "line-height",
  "order"
]);
var ROUNDED_CLASS = /(?:^|[\s"'`:])rounded(?:-(?!none\b)[\w[\]./-]+)?(?=[\s"'`]|$)/;
function styleBlocks(text) {
  return [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => ({
    css: m[1] ?? "",
    offset: (m.index ?? 0) + m[0].indexOf(">") + 1
  }));
}
var CSS_TEMPLATE_TAG = /(?:\bstyled(?:\.\w+|\([^()]*\))(?:\.attrs\([^)]*\))?|\bcss|\bcreateGlobalStyle|\binjectGlobal|<style[^>]*>\s*\{)\s*$/;
var CSS_TEMPLATE_HOST = ".css-in-js-host";
function blankInterpolations(body) {
  let out = "";
  let depth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body.charAt(i);
    if (depth === 0 && ch === "$" && body.charAt(i + 1) === "{") {
      depth = 1;
      out += "  ";
      i += 1;
    } else if (depth > 0) {
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      out += ch === "\n" ? "\n" : " ";
    } else out += ch;
  }
  return out;
}
function cssTemplates(text) {
  const blocks = [];
  for (const m of text.matchAll(/`((?:\\.|[^`\\])*)`/g)) {
    const start = m.index ?? 0;
    if (!CSS_TEMPLATE_TAG.test(text.slice(Math.max(0, start - 120), start))) continue;
    const prefix = `${CSS_TEMPLATE_HOST}{`;
    blocks.push({ css: `${prefix}${blankInterpolations(m[1] ?? "")}}`, offset: start + 1 - prefix.length });
  }
  return blocks;
}
function stripInterpolation(literal) {
  return literal.replace(/\$\{[^}]*\}/g, " ");
}
function tagNameAt(text, offset) {
  const open = text.lastIndexOf("<", offset);
  if (open < 0 || text.slice(open, offset).includes(">")) return "";
  return /^<([A-Za-z][\w.-]*)/.exec(text.slice(open))?.[1] ?? "";
}
function tokensOf(text) {
  return text.split(/\s+/).filter(Boolean);
}
function readBalanced(text, start) {
  const literals = [];
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (ch === '"' || ch === "'" || ch === "`") {
      const close = text.indexOf(ch, i + 1);
      if (close < 0) return { end: text.length, literals };
      literals.push(stripInterpolation(text.slice(i + 1, close)));
      i = close;
    } else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return { end: i + 1, literals };
    }
  }
  return { end: text.length, literals };
}
function classGroups(text, scanLiterals) {
  const groups = [];
  const covered = [];
  for (const m of text.matchAll(/(?:^|[\s{(,])(?::class|class:list|className|class|tw)\s*=\s*/g)) {
    const start = (m.index ?? 0) + m[0].length;
    const ch = text.charAt(start);
    if (ch === '"' || ch === "'") {
      const close = text.indexOf(ch, start + 1);
      if (close < 0) continue;
      groups.push({ tokens: tokensOf(text.slice(start + 1, close)), offset: start, tag: tagNameAt(text, start) });
      covered.push([start, close]);
    } else if (ch === "{") {
      const { end, literals } = readBalanced(text, start);
      groups.push({ tokens: literals.flatMap(tokensOf), offset: start, tag: tagNameAt(text, start) });
      covered.push([start, end]);
    }
  }
  if (!scanLiterals) return groups;
  for (const m of text.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
    const offset = m.index ?? 0;
    if (covered.some(([a, b]) => offset >= a && offset <= b)) continue;
    const body = stripInterpolation(m[2] ?? "");
    if (looksLikeClassList(body)) groups.push({ tokens: tokensOf(body), offset, tag: "" });
  }
  return groups;
}
function kebab(key) {
  return key.replace(/^["']|["']$/g, "").replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}
function objectDeclarations(source) {
  const pattern = /([A-Za-z]+|"[\w-]+"|'[\w-]+')\s*:\s*("[^"]*"|'[^']*'|`[^`$]*`|-?\d+(?:\.\d+)?)/g;
  return [...source.matchAll(pattern)].map((m) => {
    const prop = kebab(m[1] ?? "");
    const raw = m[2] ?? "";
    const numeric = /^-?\d/.test(raw);
    const value = numeric ? UNITLESS.has(prop) ? raw : `${raw}px` : raw.slice(1, -1);
    return { prop, value };
  });
}
function cssDeclarations(source) {
  return source.split(";").map((d) => d.split(/:(.*)/s)).filter((p) => p.length >= 2 && Boolean(p[0]?.trim())).map(([prop, value]) => ({ prop: prop.trim().toLowerCase(), value: value.trim() }));
}
function tagIsRounded(text, offset, end) {
  const open = text.lastIndexOf("<", offset);
  const close = text.indexOf(">", end);
  if (open < 0) return false;
  return ROUNDED_CLASS.test(text.slice(open, close < 0 ? end : close));
}
function inlineStyles(text) {
  const styles = [];
  for (const m of text.matchAll(/\bstyle\s*=\s*\{\{([\s\S]*?)\}\}/g)) {
    const offset = m.index ?? 0;
    const end = offset + m[0].length;
    styles.push({
      declarations: objectDeclarations(m[1] ?? ""),
      offset,
      tagRounded: tagIsRounded(text, offset, end),
      tag: tagNameAt(text, offset)
    });
  }
  for (const m of text.matchAll(/\bstyle\s*=\s*(["'])([\s\S]*?)\1/g)) {
    const offset = m.index ?? 0;
    const body = (m[2] ?? "").trim();
    const declarations = body.startsWith("{") ? objectDeclarations(body) : cssDeclarations(body);
    styles.push({
      declarations,
      offset,
      tagRounded: tagIsRounded(text, offset, offset + m[0].length),
      tag: tagNameAt(text, offset)
    });
  }
  return styles;
}

// packages/shared-skills/skills/frontend/scripts/perfection/accent-stripes/selector.ts
var EXEMPT_STATE = /:(focus-visible|invalid|user-invalid)\b|\[aria-invalid|\.(is-invalid|has-error|was-validated)\b/i;
var EXEMPT_TAGS = /* @__PURE__ */ new Set(["table", "thead", "tbody", "tfoot", "tr", "th", "td", "hr", "input", "select", "textarea"]);
function lastCompound(part) {
  const pieces = part.replace(/[>+~]/g, " ").split(/\s+(?![^[(]*[\])])/).filter(Boolean);
  return pieces[pieces.length - 1] ?? "";
}
function parseCompound(part) {
  const raw = lastCompound(part);
  const pseudoElement = /::?(before|after)\b/i.test(raw);
  const bare = raw.replace(/::?[\w-]+(\([^)]*\))?/g, "").replace(/\[[^\]]*\]/g, "");
  return {
    tag: (/^[a-z][\w-]*/i.exec(bare)?.[0] ?? "").toLowerCase(),
    classes: [...bare.matchAll(/\.([\w-]+)/g)].map((m) => m[1] ?? ""),
    ids: [...bare.matchAll(/#([\w-]+)/g)].map((m) => m[1] ?? ""),
    pseudoElement
  };
}
function isExemptTag(tag) {
  return EXEMPT_TAGS.has(tag.toLowerCase());
}
function isExemptSelector(part) {
  if (EXEMPT_STATE.test(part)) return true;
  return isExemptTag(parseCompound(part).tag);
}
function selectorParts(selector) {
  return splitTopLevel(selector, ",");
}
function compoundCovers(general, specific) {
  if (general.pseudoElement) return false;
  if (general.classes.length + general.ids.length === 0 && !general.tag) return false;
  if (general.tag && general.tag !== specific.tag) return false;
  return general.classes.every((c) => specific.classes.includes(c)) && general.ids.every((id) => specific.ids.includes(id));
}

// packages/shared-skills/skills/frontend/scripts/perfection/accent-stripes/lint.ts
var STYLESHEET = /\.(?:css|scss|less|pcss|postcss)$/i;
var SCRIPT = /\.(?:[cm]?[jt]sx?)$/i;
function cssRulesOf(file) {
  if (STYLESHEET.test(file.path)) return parseCss(file.text, 0, !/\.css$/i.test(file.path));
  const blocks = SCRIPT.test(file.path) ? cssTemplates(file.text) : styleBlocks(file.text);
  return blocks.flatMap((b) => parseCss(b.css, b.offset, true));
}
function ruleHasRadius(rule) {
  return hasRadius(rule.declarations) || rule.applyClasses.some((c) => /^rounded(?:-|$)/.test(c) && !/none$/.test(c));
}
function radiusIndex(rules) {
  return rules.filter(ruleHasRadius).flatMap((r) => selectorParts(r.selector).map(parseCompound));
}
function isRoundedHost(part, rule, index) {
  if (ruleHasRadius(rule)) return true;
  const host = parseCompound(part);
  return index.some((general) => compoundCovers(general, host));
}
var EDGE_PROP = /^border(?:-(?:top|right|bottom|left|block|inline|width|color|image)(?:-[\w-]+)?)?$/;
var OUTLINE_PROP = /^(?:border(?:-width|-color)?|box-shadow)$/;
var BACKGROUND_PROP = /^background(?:-color|-image)?$/;
function declarationOffset(declarations, prop, fallback) {
  return declarations.find((d) => prop.test(d.prop) && !d.prop.endsWith("radius"))?.offset ?? fallback;
}
function declarationHits(declarations, rounded, fallback) {
  const hits = [];
  if (hasEdgeStripe(declarations))
    hits.push({ id: "edge-stripe", offset: declarationOffset(declarations, EDGE_PROP, fallback) });
  else if (rounded && hasAccentOutline(declarations))
    hits.push({ id: "accent-outline", offset: declarationOffset(declarations, OUTLINE_PROP, fallback) });
  if (hasInsetShadowStripe(declarations))
    hits.push({ id: "inset-shadow-stripe", offset: declarationOffset(declarations, /^box-shadow$/, fallback) });
  if (hasGradientEdgeBand(declarations))
    hits.push({ id: "gradient-stripe", offset: declarationOffset(declarations, BACKGROUND_PROP, fallback) });
  return hits;
}
function checkRule(rule, index) {
  const found = /* @__PURE__ */ new Map();
  const add = (hit) => found.set(hit.id, found.get(hit.id) ?? hit.offset);
  for (const part of selectorParts(rule.selector)) {
    if (isExemptSelector(part)) continue;
    if (parseCompound(part).pseudoElement) {
      if (isPseudoBar(rule.declarations))
        add({ id: "pseudo-bar", offset: declarationOffset(rule.declarations, BACKGROUND_PROP, rule.offset) });
      continue;
    }
    const rounded = isRoundedHost(part, rule, index);
    declarationHits(rule.declarations, rounded, rule.offset).forEach(add);
    for (const id of checkClassSet(rule.applyClasses, rounded)) add({ id, offset: rule.applyOffset ?? rule.offset });
  }
  return [...found].map(([id, offset]) => ({ id, offset }));
}
function excerptAt(text, offset) {
  const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
  const lineEnd = text.indexOf("\n", offset);
  return text.slice(lineStart, lineEnd < 0 ? void 0 : lineEnd).trim().slice(0, 140);
}
function lintFiles(files) {
  const rulesByFile = new Map(files.map((f) => [f.path, cssRulesOf(f)]));
  const index = radiusIndex([...rulesByFile.values()].flat());
  const findings = [];
  for (const file of files) {
    const locate = lineLocator(file.text);
    const seen = /* @__PURE__ */ new Set();
    const report = (offset, rule) => {
      const at = locate(offset);
      const key = `${at.line}:${rule}`;
      if (seen.has(key)) return;
      seen.add(key);
      findings.push({ file: file.path, ...at, rule, excerpt: excerptAt(file.text, offset) });
    };
    for (const rule of rulesByFile.get(file.path) ?? []) {
      for (const hit of checkRule(rule, index)) report(hit.offset, hit.id);
    }
    if (STYLESHEET.test(file.path)) continue;
    for (const group of classGroups(file.text, SCRIPT.test(file.path))) {
      if (isExemptTag(group.tag)) continue;
      for (const id of checkClassSet(group.tokens)) report(group.offset, id);
    }
    for (const style of inlineStyles(file.text)) {
      if (isExemptTag(style.tag)) continue;
      const rounded = style.tagRounded || roundedCorners(style.declarations).size > 0;
      for (const hit of declarationHits(style.declarations, rounded, style.offset)) report(style.offset, hit.id);
    }
  }
  return findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
}

// packages/shared-skills/skills/frontend/scripts/perfection/collect-files.ts
import { readdirSync as readdirSync2, statSync as statSync2 } from "node:fs";
import { join as join2 } from "node:path";
var SCANNED = /\.(?:css|scss|less|pcss|postcss|html?|[cm]?[jt]sx?|vue|svelte|astro)$/i;
var SKIPPED_DIRS = /* @__PURE__ */ new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".astro",
  ".turbo",
  ".cache",
  "coverage",
  "vendor",
  ".vercel",
  ".output"
]);
var MAX_BYTES = 1e6;
function statOrNull(path) {
  try {
    return statSync2(path);
  } catch {
    return null;
  }
}
function entriesOrNull(path) {
  try {
    return readdirSync2(path);
  } catch {
    return null;
  }
}
function collectFiles(targets) {
  const paths = [];
  const missing = [];
  const walk = (path, explicit) => {
    const stat = statOrNull(path);
    if (!stat) {
      if (explicit) missing.push(path);
      return;
    }
    if (stat.isDirectory()) {
      const entries = entriesOrNull(path);
      if (entries === null) {
        if (explicit) missing.push(path);
        return;
      }
      for (const entry of entries) {
        if (!SKIPPED_DIRS.has(entry)) walk(join2(path, entry), false);
      }
      return;
    }
    const minified = /\.min\.[a-z]+$/i.test(path) || path.endsWith(".d.ts");
    if (SCANNED.test(path) && !minified && stat.size <= MAX_BYTES) paths.push(path);
  };
  for (const target of targets) walk(target, true);
  return { paths, missing };
}

// packages/shared-skills/skills/frontend/scripts/perfection/draft-guard/findings.ts
var DRAFT_RULE_MESSAGES = {
  "promo-copy": "promotional filler in visible copy; say what the screen does or shows instead",
  "emoji-icon": "emoji used as an icon or bullet; use an SVG icon from the project's icon set, or nothing",
  "decorative-badge": "badge or chip carrying a hype label instead of a state; remove it or show a real status",
  "vanity-stat": "stat tile with a marketing-form number (10x, 500+, 24/7); show the measured figure with its unit and period, or remove the tile"
};

// packages/shared-skills/skills/frontend/scripts/perfection/draft-guard/text-nodes.ts
var NEVER_RENDERED = /<(script|style|pre|code|textarea|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->|\{\/\*[\s\S]*?\*\/\}/gi;
var HTML_TEMPLATE = /<template\b(?![^>]*\s(?:x-[\w-]+|v-[\w-]+|[:@#][\w.-]+))[^>]*>[\s\S]*?<\/template\s*>/gi;
var TAG = /<(\/?)([A-Za-z][\w.:-]*)((?:[^>"'{}]|"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})*)>/g;
var CLASS_ATTR = /\b(?:class|className)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{((?:[^{}]|\{[^{}]*\})*)\})/;
var STRING_LITERAL = /["'`]([^"'`]*)["'`]/g;
var ANNOUNCED_NAME = /(?:^|\s)(?:aria-label|title|alt|placeholder)\s*=/g;
var VALUE_NAME = /(?:^|\s)value\s*=/;
var LITERAL_VALUE = /^\s*(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})/;
var HIDDEN_ATTR = /(?:^|\s)hidden(?=\s|=|\/|$)/;
var STATE_ATTR = /(?:^|\s)(?:data-status|data-state|aria-(?:current|selected|pressed|checked|expanded|busy|invalid|disabled|valuenow))\s*=/;
var ATTR_VALUES = /"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\}/g;
var STAT_COMPONENT = /^(?:Stats?|Metrics?|Kpis?|KPIs?)(?:[A-Z]\w*)?$/;
var STAT_CLASS = /^(?:stat|stats|metric|metrics|kpi)(?:$|[-_])/;
var VOID_TAGS = /* @__PURE__ */ new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr"
]);
var JSX_LEAD = /* @__PURE__ */ new Set(["(", "[", "{", "}", ",", ":", "?", "=", ">", "&", "|", ";"]);
function blank(text, pattern) {
  return text.replace(pattern, (m) => m.replace(/[^\n]/g, " "));
}
function classesOf(attrs) {
  const m = CLASS_ATTR.exec(attrs);
  if (!m) return [];
  const literal = m[1] ?? m[2];
  const raw = literal ?? [...(m[3] ?? "").matchAll(STRING_LITERAL)].map((s) => s[1] ?? "").join(" ");
  return raw.split(/\s+/).filter(Boolean);
}
function isStatElement(element) {
  return STAT_COMPONENT.test(element.name) || element.classes.some((c) => STAT_CLASS.test(c));
}
function closeTo(stack, tag) {
  const at = stack.map((e) => e.tag).lastIndexOf(tag);
  if (at >= 0) stack.length = at;
}
function opensJsx(text, start, name, attrs) {
  if (/^\s*,|^\s+extends\b/.test(attrs)) return false;
  if (/^(?:const|in|out)$/.test(name) && /^\s+[A-Za-z_$]/.test(attrs)) return false;
  const before = text.slice(0, start).trimEnd();
  if (before === "" || /\b(?:return|yield|default)$/.test(before)) return true;
  return JSX_LEAD.has(before.at(-1) ?? "");
}
function literalAfter(attrs, from) {
  const m = LITERAL_VALUE.exec(attrs.slice(from));
  if (!m) return null;
  const value = m[1] ?? m[2] ?? m[3] ?? "";
  return { value, at: from + m[0].lastIndexOf(value) };
}
function keepLiterals(segment) {
  return segment.replace(/\{[^{}]*\}/g, (m) => {
    const lit = /^\{\s*(["'`])([^"'`]*)\1\s*\}$/.exec(m);
    if (!lit) return " ".repeat(m.length);
    const inner = lit[2] ?? "";
    const at = m.indexOf(lit[1] ?? "") + 1;
    return " ".repeat(at) + inner + " ".repeat(m.length - at - inner.length);
  });
}
function textNodes(source, kind) {
  const text = kind === "html" ? blank(blank(source, NEVER_RENDERED), HTML_TEMPLATE) : blank(source, NEVER_RENDERED);
  const nodes = [];
  const stack = [];
  let hiddenDepth = 0;
  let cursor = 0;
  const flush = (end) => {
    if (stack.length === 0 || hiddenDepth > 0) return;
    const segment = keepLiterals(text.slice(cursor, end));
    if (segment.trim()) nodes.push({ kind: "text", text: segment, offset: cursor, stack: [...stack] });
  };
  for (const m of text.matchAll(TAG)) {
    const start = m.index ?? 0;
    const [whole, closing, rawName = "", attrs = ""] = m;
    const end = start + whole.length;
    if (kind === "jsx" && !closing && stack.length === 0 && !opensJsx(text, start, rawName, attrs)) continue;
    flush(start);
    cursor = end;
    const tag = rawName.toLowerCase();
    if (closing) {
      const at = stack.map((e) => e.tag).lastIndexOf(tag);
      if (at >= 0 && hiddenDepth > at) hiddenDepth = 0;
      closeTo(stack, tag);
      continue;
    }
    const names = attrs.replace(ATTR_VALUES, (v) => " ".repeat(v.length));
    const element = { tag, name: rawName, classes: classesOf(attrs), stateful: STATE_ATTR.test(names) };
    const attrsAt = start + 1 + rawName.length;
    const hidden = hiddenDepth > 0 || HIDDEN_ATTR.test(names);
    if (!hidden) {
      for (const a of names.matchAll(ANNOUNCED_NAME)) {
        const lit2 = literalAfter(attrs, (a.index ?? 0) + a[0].length);
        if (lit2?.value.trim())
          nodes.push({ kind: "label", text: lit2.value, offset: attrsAt + lit2.at, stack: [...stack, element] });
      }
      const v = isStatElement(element) ? VALUE_NAME.exec(names) : null;
      const lit = v ? literalAfter(attrs, v.index + v[0].length) : null;
      if (lit?.value.trim())
        nodes.push({ kind: "value", text: lit.value, offset: attrsAt + lit.at, stack: [...stack, element] });
    }
    if (VOID_TAGS.has(tag) || attrs.trimEnd().endsWith("/")) continue;
    stack.push(element);
    if (hiddenDepth === 0 && HIDDEN_ATTR.test(names)) hiddenDepth = stack.length;
  }
  return nodes;
}

// packages/shared-skills/skills/frontend/scripts/perfection/draft-guard/rules.ts
var PROMO_PHRASES = new RegExp(
  [
    String.raw`\bseamless(?:ly)?\b`,
    String.raw`\beffortless(?:ly)?\b`,
    String.raw`\bsupercharge[sd]?\b`,
    String.raw`\bunlock (?:the (?:full )?power|the full potential|your (?:full )?potential)\b`,
    String.raw`\bat a glance\b`,
    String.raw`\bcutting[- ]edge\b`,
    String.raw`\bgame[- ]chang(?:er|ing)\b`,
    String.raw`\brevolutioni[sz]e\b`,
    String.raw`\bnext[- ]level\b`,
    String.raw`\bworld[- ]class\b`,
    String.raw`\belevate your\b`,
    "\uD55C\uB208\uC5D0",
    "\uC190\uC27D\uAC8C",
    "\uC2A4\uB9C8\uD2B8\uD55C",
    "\uD601\uC2E0\uC801\uC778"
  ].join("|"),
  "giu"
);
var EMOJI = new RegExp("\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\uFE0F", "u");
var EMOJI_ALL = new RegExp("\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\uFE0F?", "gu");
var NUMERIC_ENTITY = /&#(?:x([0-9a-f]+)|(\d+));/gi;
var BADGE_CLASS = /^(?:badge|chip|pill|tag)(?:$|[-_])/;
var BADGE_COMPONENT = /^(?:Badge|Chip|Pill|Tag)$/;
var HYPE_LABEL = /^(?:new!?|hot|trending|popular|featured|ai|ai[- ]powered|premium|recommended|best|신규|인기|추천|베스트)$/i;
var AMOUNT = String.raw`(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,]\d+)?`;
var MARKETING_NUMBER = new RegExp(String.raw`^(?:[$€£¥₩]?${AMOUNT}\s*(?:[kmb]|%)?\s*\+|${AMOUNT}\s*[x×]|24\/7)$`, "i");
var isBadge = (element) => element !== void 0 && !element.stateful && (BADGE_COMPONENT.test(element.name) || element.classes.some((c) => BADGE_CLASS.test(c)));
function leadingOffset(node) {
  return node.offset + (node.text.length - node.text.trimStart().length);
}
function emojiOffset(text) {
  const direct = EMOJI.exec(text);
  if (direct) return direct.index;
  for (const m of text.matchAll(NUMERIC_ENTITY)) {
    const code = m[1] === void 0 ? Number(m[2]) : Number.parseInt(m[1], 16);
    if (Number.isInteger(code) && code <= 1114111 && EMOJI.test(String.fromCodePoint(code))) return m.index ?? 0;
  }
  return null;
}
function checkNode(node) {
  const hits = [];
  const label = node.text.trim();
  if (node.kind !== "value") {
    for (const m of node.text.matchAll(PROMO_PHRASES))
      hits.push({ rule: "promo-copy", offset: node.offset + (m.index ?? 0) });
    const emoji = emojiOffset(node.text);
    if (emoji !== null) hits.push({ rule: "emoji-icon", offset: node.offset + emoji });
  }
  if (node.kind === "text" && isBadge(node.stack.at(-1)) && HYPE_LABEL.test(label.replace(EMOJI_ALL, "").trim())) {
    hits.push({ rule: "decorative-badge", offset: leadingOffset(node) });
  }
  if (node.kind !== "label" && node.stack.some(isStatElement) && MARKETING_NUMBER.test(label)) {
    hits.push({ rule: "vanity-stat", offset: leadingOffset(node) });
  }
  return hits;
}

// packages/shared-skills/skills/frontend/scripts/perfection/draft-guard/lint.ts
function markupKind(path) {
  if (/\.html?$/i.test(path)) return "html";
  if (/\.[cm]?[jt]sx$/i.test(path)) return "jsx";
  if (/\.(?:vue|svelte|astro)$/i.test(path)) return "sfc";
  return null;
}
function excerptAt2(text, offset) {
  const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
  const lineEnd = text.indexOf("\n", offset);
  return text.slice(lineStart, lineEnd < 0 ? void 0 : lineEnd).trim().slice(0, 140);
}
function lintDraft(files) {
  const findings = [];
  for (const file of files) {
    const kind = markupKind(file.path);
    if (kind === null) continue;
    const locate = lineLocator(file.text);
    const seen = /* @__PURE__ */ new Set();
    for (const node of textNodes(file.text, kind)) {
      for (const hit of checkNode(node)) {
        const at = locate(hit.offset);
        const key = `${hit.offset}:${hit.rule}`;
        if (seen.has(key)) continue;
        seen.add(key);
        findings.push({ file: file.path, ...at, rule: hit.rule, excerpt: excerptAt2(file.text, hit.offset) });
      }
    }
  }
  return findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
}

// packages/shared-skills/skills/frontend/scripts/perfection/check-draft-guard.ts
var MESSAGES = { ...RULE_MESSAGES, ...DRAFT_RULE_MESSAGES };
function main(argv) {
  const json = argv.includes("--json");
  const targets = argv.filter((a) => a !== "--json");
  if (targets.length === 0) {
    process.stderr.write(`usage: node "${import.meta.filename}" [--json] <file-or-dir>...
`);
    return 2;
  }
  const { paths, missing } = collectFiles(targets);
  if (missing.length > 0) {
    process.stderr.write(`check-draft-guard: cannot read ${missing.join(", ")}
`);
    return 2;
  }
  const files = paths.map((path) => ({ path, text: readFileSync(path, "utf8") }));
  const findings = [...lintFiles(files), ...lintDraft(files)].sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column
  );
  if (json) process.stdout.write(`${JSON.stringify(findings, null, 2)}
`);
  else {
    for (const f of findings) {
      process.stdout.write(`${f.file}:${f.line}:${f.column}  ${f.rule}  ${MESSAGES[f.rule]}
    > ${f.excerpt}
`);
    }
    const summary = findings.length === 0 ? "clean" : `${findings.length} finding(s); fix each before visual QA`;
    process.stdout.write(`check-draft-guard: ${paths.length} file(s), ${summary}
`);
  }
  return findings.length === 0 ? 0 : 1;
}
process.exitCode = main(process.argv.slice(2));
