#!/usr/bin/env node
// Built by scripts/build-tools.mjs from oh-my-openagent b637f603, packages/shared-skills/skills/frontend/scripts/detect/cli.ts. Do not edit.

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
      exited: new Promise((resolve2, reject) => {
        child.once("error", reject);
        child.once("close", (code) => resolve2(code ?? 1));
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

// packages/shared-skills/skills/frontend/scripts/detect/cli.ts
import { readFileSync as readFileSync3 } from "node:fs";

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

// packages/shared-skills/skills/frontend/scripts/detect/core/color.ts
var TRANSPARENT = { r: 0, g: 0, b: 0, a: 0 };
var WHITE = { r: 255, g: 255, b: 255, a: 1 };
var clamp255 = (n) => Math.max(0, Math.min(255, n));
function parseHex(hex) {
  const h = hex.slice(1);
  const full = h.length === 3 || h.length === 4 ? [...h].map((c) => c + c).join("") : h;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(full)) return null;
  const n = (i) => Number.parseInt(full.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? n(6) / 255 : 1 };
}
function channel(token, scale) {
  return token.endsWith("%") ? Number.parseFloat(token) / 100 * scale : Number.parseFloat(token);
}
function oklabToRgb(l, a, b) {
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_
  ];
  const gamma = (c) => clamp255(255 * (c <= 31308e-7 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  return [gamma(lin[0]), gamma(lin[1]), gamma(lin[2])];
}
var mul = (m, v) => {
  const row = (i) => m[i] ?? [0, 0, 0];
  const dot = (r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2];
  return [dot(row(0)), dot(row(1)), dot(row(2))];
};
var XYZ_D65_TO_LINEAR_SRGB = [
  [3.2409699419, -1.5373831776, -0.4986107603],
  [-0.9692436363, 1.8759675015, 0.0415550574],
  [0.0556300797, -0.2039769589, 1.0569715142]
];
var LINEAR_P3_TO_XYZ_D65 = [
  [0.4865709486, 0.2656676932, 0.1982172852],
  [0.2289745641, 0.6917385218, 0.0792869141],
  [0, 0.0451133819, 1.0439443689]
];
var XYZ_D50_TO_D65 = [
  [0.9554734528, -0.0230985368, 0.0632593086],
  [-0.0283697094, 1.009995458, 0.021041399],
  [0.0123140016, -0.0205076964, 1.3303659366]
];
var toLinear = (c) => Math.abs(c) <= 0.04045 ? c / 12.92 : Math.sign(c) * ((Math.abs(c) + 0.055) / 1.055) ** 2.4;
var encode = (lin) => {
  const gamma = (c) => clamp255(255 * (c <= 31308e-7 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  return [gamma(lin[0]), gamma(lin[1]), gamma(lin[2])];
};
function labToRgb(l, a, b) {
  const fy = (l + 16) / 116;
  const [fx, fz] = [fy + a / 500, fy - b / 200];
  const inv = (t) => t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27);
  const xyzD50 = [
    0.3457 / 0.3585 * inv(fx),
    l > 8 ? fy ** 3 : l / (24389 / 27),
    (1 - 0.3457 - 0.3585) / 0.3585 * inv(fz)
  ];
  return encode(mul(XYZ_D65_TO_LINEAR_SRGB, mul(XYZ_D50_TO_D65, xyzD50)));
}
function predefinedToRgb(space, c) {
  if (space === "srgb") return [clamp255(c[0] * 255), clamp255(c[1] * 255), clamp255(c[2] * 255)];
  if (space === "srgb-linear") return encode(c);
  if (space === "display-p3")
    return encode(
      mul(XYZ_D65_TO_LINEAR_SRGB, mul(LINEAR_P3_TO_XYZ_D65, [toLinear(c[0]), toLinear(c[1]), toLinear(c[2])]))
    );
  return null;
}
function parseColor(input) {
  const s = input.trim().toLowerCase();
  if (s === "transparent") return TRANSPARENT;
  if (s.startsWith("#")) return parseHex(s);
  const m = /^(rgba?|color|oklab|oklch|lab|lch)\((.*)\)$/.exec(s);
  if (!m) return null;
  const [, fn, body = ""] = m;
  const [main2 = "", alphaPart] = body.split("/");
  const parts2 = main2.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  const commaAlpha = fn?.startsWith("rgb") && parts2.length === 4 ? parts2[3] : void 0;
  const alphaToken = alphaPart?.trim() ?? commaAlpha;
  const a = alphaToken === void 0 ? 1 : channel(alphaToken, 1);
  if (fn === "rgb" || fn === "rgba")
    return { r: channel(parts2[0] ?? "0", 255), g: channel(parts2[1] ?? "0", 255), b: channel(parts2[2] ?? "0", 255), a };
  if (fn === "color") {
    const rgb = predefinedToRgb(parts2[0] ?? "", [
      channel(parts2[1] ?? "0", 1),
      channel(parts2[2] ?? "0", 1),
      channel(parts2[3] ?? "0", 1)
    ]);
    return rgb ? { r: rgb[0], g: rgb[1], b: rgb[2], a } : null;
  }
  if (fn === "lab" || fn === "lch") {
    const l2 = channel(parts2[0] ?? "0", 100);
    const [q1, q2] = [Number.parseFloat(parts2[1] ?? "0"), Number.parseFloat(parts2[2] ?? "0")];
    const [la, lb] = fn === "lch" ? [q1 * Math.cos(q2 * Math.PI / 180), q1 * Math.sin(q2 * Math.PI / 180)] : [q1, q2];
    const [r2, g2, b2] = labToRgb(l2, la, lb);
    return { r: r2, g: g2, b: b2, a };
  }
  const l = channel(parts2[0] ?? "0", 1);
  const [p1, p2] = [Number.parseFloat(parts2[1] ?? "0"), Number.parseFloat(parts2[2] ?? "0")];
  const [oa, ob] = fn === "oklch" ? [p1 * Math.cos(p2 * Math.PI / 180), p1 * Math.sin(p2 * Math.PI / 180)] : [p1, p2];
  const [r, g, b] = oklabToRgb(l, oa, ob);
  return { r, g, b, a };
}
function blend(top, bottom2) {
  const a = top.a + bottom2.a * (1 - top.a);
  if (a === 0) return TRANSPARENT;
  const mix = (t, b) => (t * top.a + b * bottom2.a * (1 - top.a)) / a;
  return { r: mix(top.r, bottom2.r), g: mix(top.g, bottom2.g), b: mix(top.b, bottom2.b), a };
}
function luminance(c) {
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}
function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}
function toHsl(c) {
  const [r, g, b] = [c.r / 255, c.g / 255, c.b / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}
function colorsIn(value) {
  const out = [];
  for (const m of value.matchAll(/(rgba?|color|oklab|oklch|lab|lch)\([^()]*\)|#[0-9a-f]{3,8}\b/gi)) {
    const c = parseColor(m[0]);
    if (c) out.push(c);
  }
  return out;
}

// packages/shared-skills/skills/frontend/scripts/detect/config.ts
var SETTINGS = ["error", "warning", "advisory", "off"];
var isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var isStringArray = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");
var isNumberArray = (v) => Array.isArray(v) && v.every((x) => typeof x === "number" && Number.isFinite(x));
function parseTokens(v) {
  if (!isRecord(v)) return "designTokens must be an object";
  const { fonts: fonts2, colors: colors2, radii: radii2, fontSizes, ...rest } = v;
  const extra = Object.keys(rest)[0];
  if (extra) return `unknown designTokens key '${extra}'`;
  if (fonts2 !== void 0 && !isStringArray(fonts2)) return "designTokens.fonts must be an array of family names";
  if (colors2 !== void 0 && !isStringArray(colors2)) return "designTokens.colors must be an array of CSS colors";
  if (radii2 !== void 0 && !isNumberArray(radii2)) return "designTokens.radii must be an array of px numbers";
  if (fontSizes !== void 0 && !isNumberArray(fontSizes))
    return "designTokens.fontSizes must be an array of px numbers";
  return {
    ...fonts2 !== void 0 ? { fonts: fonts2 } : {},
    ...colors2 !== void 0 ? { colors: colors2 } : {},
    ...radii2 !== void 0 ? { radii: radii2 } : {},
    ...fontSizes !== void 0 ? { fontSizes } : {}
  };
}
var isSetting = (v) => SETTINGS.some((s) => s === v);
function parseConfig(input) {
  if (!isRecord(input)) return "config must be a JSON object";
  const known = /* @__PURE__ */ new Set(["rules", "allowFonts", "allowEasings", "designTokens"]);
  const unknownKey = Object.keys(input).find((k) => !known.has(k));
  if (unknownKey) return `unknown config key '${unknownKey}'`;
  const { rules, allowFonts, allowEasings, designTokens } = input;
  const tokens2 = designTokens === void 0 ? void 0 : parseTokens(designTokens);
  if (typeof tokens2 === "string") return tokens2;
  const parsedRules = {};
  if (rules !== void 0) {
    if (!isRecord(rules)) return "rules must be an object of rule id -> error|warning|advisory|off";
    for (const [id, setting] of Object.entries(rules)) {
      if (!isSetting(setting)) return `rules.${id} must be one of ${SETTINGS.join(", ")}`;
      parsedRules[id] = setting;
    }
  }
  if (allowFonts !== void 0 && !isStringArray(allowFonts)) return "allowFonts must be an array of family names";
  if (allowEasings !== void 0 && !isStringArray(allowEasings))
    return "allowEasings must be an array of timing functions";
  return {
    ...rules !== void 0 ? { rules: parsedRules } : {},
    ...allowFonts !== void 0 ? { allowFonts } : {},
    ...allowEasings !== void 0 ? { allowEasings } : {},
    ...tokens2 !== void 0 ? { designTokens: tokens2 } : {}
  };
}

// packages/shared-skills/skills/frontend/scripts/detect/detect.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL as pathToFileURL2 } from "node:url";

// packages/shared-skills/skills/frontend/scripts/detect/core/source.ts
var extensionOf = (path) => (/\.([a-z0-9]+)$/i.exec(path)?.[1] ?? "").toLowerCase();
function positionAt(text, offset) {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: offset - lineStart + 1 };
}
function lineAt(text, offset) {
  const start = text.lastIndexOf("\n", offset - 1) + 1;
  const end = text.indexOf("\n", offset);
  return text.slice(start, end === -1 ? text.length : end).trim().slice(0, 160);
}
function cssBlocks(text) {
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, (c) => " ".repeat(c.length));
  const out = [];
  for (const m of stripped.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    if (m.index === void 0) continue;
    out.push({ selector: (m[1] ?? "").trim(), body: m[2] ?? "", offset: m.index + (m[1] ?? "").length + 1 });
  }
  return out;
}

// packages/shared-skills/skills/frontend/scripts/detect/core/page.ts
var IGNORE_ATTRIBUTES = ["data-detect-ignore", "data-impeccable-ignore"];
function px(value) {
  if (value === void 0) return null;
  const m = /^(-?\d*\.?\d+)px$/.exec(value.trim());
  return m?.[1] === void 0 ? null : Number.parseFloat(m[1]);
}
var styleOf = (el, prop) => el.style[prop] ?? "";
function parentOf(snap, el) {
  return el.parent === null ? null : snap.elements[el.parent] ?? null;
}
function* ancestors(snap, el) {
  let cur = parentOf(snap, el);
  while (cur) {
    yield cur;
    cur = parentOf(snap, cur);
  }
}
function* descendants(snap, el) {
  for (const i of el.children) {
    const child = snap.elements[i];
    if (!child) continue;
    yield child;
    yield* descendants(snap, child);
  }
}
var childrenOf = (snap, el) => el.children.map((i) => snap.elements[i]).filter((c) => c !== void 0);
function isRendered(snap, el) {
  if (el.rect.width <= 0 || el.rect.height <= 0) return false;
  if (styleOf(el, "display") === "none" || styleOf(el, "visibility") === "hidden") return false;
  if (Number.parseFloat(styleOf(el, "opacity")) === 0) return false;
  for (const a of ancestors(snap, el)) if (Number.parseFloat(styleOf(a, "opacity")) === 0) return false;
  return true;
}
function isIgnored(snap, el, ruleId) {
  const waives = (e) => IGNORE_ATTRIBUTES.some((name) => {
    const v = e.attributes[name];
    if (v === void 0) return false;
    const ids = v.split(/[\s,]+/).filter(Boolean);
    return ids.length === 0 || ids.includes(ruleId) || ids.includes("all");
  });
  if (waives(el)) return true;
  for (const a of ancestors(snap, el)) if (waives(a)) return true;
  return false;
}
function effectiveBackground(snap, el) {
  const layers = [];
  for (const e of [el, ...ancestors(snap, el)]) {
    const c = parseColor(styleOf(e, "background-color"));
    if (c && c.a > 0) {
      layers.push(c);
      if (c.a >= 1) break;
    }
  }
  return layers.reduceRight((under, top) => blend(top, under), WHITE);
}
var HEADING_TAGS = ["h1", "h2", "h3", "h4", "h5", "h6"];
var isHeading = (el) => HEADING_TAGS.some((tag) => tag === el.tag);
var headingLevel = (el) => isHeading(el) ? Number(el.tag.slice(1)) : null;
var textElements = (snap) => snap.elements.filter((el) => el.ownText !== "" && isRendered(snap, el));
var fontSizePx = (el) => px(styleOf(el, "font-size")) ?? 16;
var shortSnippet = (el) => el.text === "" ? `<${el.tag}>` : `<${el.tag}> ${el.text.slice(0, 80)}`;

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/gradients.ts
function splitLayers(value) {
  const parts2 = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "(") depth++;
    if (value[i] === ")") depth--;
    if (value[i] === "," && depth === 0) {
      parts2.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts2.push(value.slice(start).trim());
  return parts2.filter(Boolean);
}
function gradientStops(value) {
  const out = [];
  for (const layer of splitLayers(value)) {
    if (!/gradient\(/i.test(layer)) continue;
    for (const raw of splitLayers(layer.slice(layer.indexOf("(") + 1, -1))) {
      const match = /^(rgba?|color|oklab|oklch)\([^()]*\)|^#[0-9a-f]{3,8}\b|^transparent\b|^(white|black)\b/i.exec(raw);
      if (!match) continue;
      const literal = match[0].toLowerCase();
      const color = literal === "white" ? WHITE : literal === "black" ? { r: 0, g: 0, b: 0, a: 1 } : parseColor(literal);
      if (!color) continue;
      const position3 = /(-?\d*\.?\d+)%/.exec(raw.slice(match[0].length));
      out.push({ color, raw, position: position3 ? Number(position3[1]) / 100 : null });
    }
  }
  return out;
}
var spread = (c) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
var colorDistance = (a, b) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
var sameColor = (a, b) => colorDistance(a, b) < 12 && Math.abs(a.a - b.a) * 255 < 12;
var opacity = (el) => {
  const n = Number.parseFloat(styleOf(el, "opacity"));
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;
};
var effectiveOpacity = (snapshot, el) => [el, ...ancestors(snapshot, el)].reduce((v, node) => v * opacity(node), 1);
function meanGradient(value) {
  const stops = gradientStops(value);
  const total = stops.reduce((n, s) => n + s.color.a, 0);
  if (stops.length === 0) return null;
  if (total === 0) return TRANSPARENT;
  return {
    r: stops.reduce((n, s) => n + s.color.r * s.color.a, 0) / total,
    g: stops.reduce((n, s) => n + s.color.g * s.color.a, 0) / total,
    b: stops.reduce((n, s) => n + s.color.b * s.color.a, 0) / total,
    a: total / stops.length
  };
}
function backdrop(snapshot, el, ownImage = styleOf(el, "background-image")) {
  const paints = [];
  for (const node of [el, ...ancestors(snapshot, el)]) {
    const image = node === el ? ownImage : styleOf(node, "background-image");
    for (const layer of splitLayers(image)) {
      if (layer.includes("url(")) return null;
      const mean = meanGradient(layer);
      if (mean) {
        paints.push(mean);
        if (mean.a >= 0.99) return paints.reduceRight((under, top) => blend(top, under), WHITE);
      }
    }
    const fill = parseColor(styleOf(node, "background-color"));
    if (fill) {
      paints.push(fill);
      if (fill.a >= 0.99) break;
    }
  }
  return paints.reduceRight((under, top) => blend(top, under), WHITE);
}
function oklch(c) {
  const linear = (v) => v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  const [r, g, b] = [linear(c.r), linear(c.g), linear(c.b)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    )
  };
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/palette-roles.ts
var tellHue = (c) => {
  const { h, s } = toHsl(c);
  return h >= 260 && h <= 310 ? "purple" : h >= 170 && h <= 197 && s >= 0.4 ? "cyan" : null;
};
function paletteVisible(snapshot, el) {
  return el.rect.width > 0 && el.rect.height > 0 && [el, ...ancestors(snapshot, el)].every(
    (node) => styleOf(node, "display") !== "none" && !["hidden", "collapse"].includes(styleOf(node, "visibility"))
  );
}
function roleKey(el, fill) {
  return fill ? `${el.tag}|${Math.round(el.rect.width)}x${Math.round(el.rect.height)}` : `${el.tag}|${fontSizePx(el)}|${styleOf(el, "font-weight")}`;
}
function categoryColor(snapshot, el, fill) {
  const hues = [];
  for (const other of snapshot.elements) {
    if (!paletteVisible(snapshot, other) || roleKey(other, fill) !== roleKey(el, fill)) continue;
    const color = fill ? gradientStops(styleOf(other, "background-image")).find((s) => s.color.a > 0.1 && spread(s.color) > 50)?.color : parseColor(styleOf(other, "color"));
    if (color && spread(color) > 50 && (fill || color.a >= 0.5)) hues.push(toHsl(color).h);
  }
  const distinct = [];
  for (const h of hues.sort((a, b) => a - b)) if (h - (distinct.at(-1) ?? -360) >= 5) distinct.push(h);
  if (distinct.length > 1 && (distinct[0] ?? 0) + 360 - (distinct.at(-1) ?? 0) < 5) distinct.pop();
  const outside = distinct.filter((h) => !(h >= 260 && h <= 310) && !(h >= 170 && h <= 197)).length;
  return distinct.length >= 6 && outside * 2 >= distinct.length;
}
function brandColor(snapshot, ink) {
  return snapshot.elements.some((el) => {
    if (!paletteVisible(snapshot, el)) return false;
    const local = [...ancestors(snapshot, el)].some((a) => a.tag === "main" || a.tag === "article");
    const name = [el.attributes["id"], el.attributes["class"], el.attributes["aria-label"], el.attributes["alt"]].join(" ").toLowerCase();
    const namedLogo = /(?:^|[\s_-])(logo|wordmark|logotype)(?:$|[\s_-])/.test(name) && !/(logos|gallery|grid|wall|list|strip|row|carousel|cloud|title|heading|section)/.test(name);
    if (isHeading(el) && !namedLogo) return false;
    const logo = !local && namedLogo;
    const bar = !local && (["nav", "header"].includes(el.tag) || ["navigation", "banner"].includes(el.attributes["role"] ?? "")) && el.rect.width >= snapshot.viewport.width * 0.5;
    const band = el.rect.width >= snapshot.viewport.width * 0.9 && el.rect.width * el.rect.height >= snapshot.viewport.width * snapshot.viewport.height * 0.2;
    if (!logo && !bar && !band) return false;
    const colors2 = gradientStops(styleOf(el, "background-image")).length === 0 ? [parseColor(styleOf(el, "background-color"))] : [];
    if (logo) {
      const text = el.ownText ? el : snapshot.elements.find(
        (node) => node.ownText && [...ancestors(snapshot, node)].some((a) => a.index === el.index)
      );
      if (text) colors2.push(parseColor(styleOf(text, "color")));
    }
    return colors2.some((c) => {
      if (!c || c.a < 0.9 || spread(c) <= 50) return false;
      const delta = Math.abs(toHsl(c).h - toHsl(ink).h);
      return Math.min(delta, 360 - delta) <= 12;
    });
  });
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/gradient-samples.ts
function length(value, size) {
  if (value.endsWith("%")) return Number.parseFloat(value) * size / 100;
  return px(value);
}
function position(value, space) {
  if (value === "left" || value === "top") return 0;
  if (value === "center") return space / 2;
  if (value === "right" || value === "bottom") return space;
  return length(value, space);
}
function fraction(image, x, y, w, h) {
  const head = splitLayers(image.slice(image.indexOf("(") + 1, -1))[0] ?? "";
  if (image.startsWith("linear-gradient(")) {
    let angle = Math.PI;
    const degrees = /^(-?[\d.]+)deg$/.exec(head);
    if (degrees) angle = Number(degrees[1]) * Math.PI / 180;
    else if (head.startsWith("to ")) {
      const dx = head.includes("right") ? 1 : head.includes("left") ? -1 : 0;
      const dy = head.includes("bottom") ? 1 : head.includes("top") ? -1 : 0;
      if (dx === 0 && dy === 0) return null;
      angle = Math.atan2(dx * (dy === 0 ? 1 : h), -dy * (dx === 0 ? 1 : w));
    } else if (!gradientStops(`linear-gradient(${head})`).length) return null;
    const span = Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle));
    return [((x - w / 2) * Math.sin(angle) - (y - h / 2) * Math.cos(angle)) / span + 0.5, span];
  }
  if (!image.startsWith("radial-gradient(")) return null;
  const hasHead = gradientStops(`linear-gradient(${head})`).length === 0;
  const [size = "", at2 = "50% 50%"] = hasHead ? head.split(/\s+at\s+/) : [];
  const center = at2.split(/\s+/);
  const cx = position(center[0] ?? "50%", w);
  const cy = position(center[1] ?? "50%", h);
  if (cx === null || cy === null) return null;
  const explicit = size.split(/\s+/).filter((s) => /^[-\d.]+(?:px|%)$/.test(s));
  let rx = length(explicit[0] ?? "", w);
  let ry = length(explicit[1] ?? explicit[0] ?? "", h);
  if (rx === null || ry === null) {
    const close = size.includes("closest");
    const dx = close ? Math.min(Math.abs(cx), Math.abs(w - cx)) : Math.max(Math.abs(cx), Math.abs(w - cx));
    const dy = close ? Math.min(Math.abs(cy), Math.abs(h - cy)) : Math.max(Math.abs(cy), Math.abs(h - cy));
    const side = size.includes("side");
    if (size.includes("circle")) rx = ry = side ? close ? Math.min(dx, dy) : Math.max(dx, dy) : Math.hypot(dx, dy);
    else {
      rx = dx * (side ? 1 : Math.SQRT2);
      ry = dy * (side ? 1 : Math.SQRT2);
    }
  }
  return rx > 0 && ry > 0 ? [Math.hypot((x - cx) / rx, (y - cy) / ry), rx] : null;
}
function colorAt(image, x, y, w, h) {
  const sample = fraction(image, x, y, w, h);
  const stops = gradientStops(image);
  if (!sample || stops.length < 2) return null;
  const [t, span] = sample;
  const positions = stops.map((stop) => {
    const token = /(-?[\d.]+)(%|px)\s*$/.exec(stop.raw);
    return token ? Number(token[1]) / (token[2] === "%" ? 100 : span) : null;
  });
  positions[0] ??= 0;
  positions[positions.length - 1] ??= 1;
  let last = 0;
  for (let i = 1; i < positions.length; i++) {
    const end2 = positions[i];
    if (end2 === null || end2 === void 0) continue;
    const start2 = positions[last] ?? 0;
    const edge = Math.max(start2, end2);
    for (let j = last + 1; j <= i; j++) positions[j] = start2 + (edge - start2) * (j - last) / (i - last);
    last = i;
  }
  let upper = positions.findIndex((p) => p !== null && t <= p);
  if (upper < 0) upper = stops.length - 1;
  if (upper === 0) return stops[0]?.color ?? null;
  const a = stops[upper - 1]?.color;
  const b = stops[upper]?.color;
  if (!a || !b) return null;
  const start = positions[upper - 1] ?? 0;
  const end = positions[upper] ?? 1;
  const f = end === start ? 1 : Math.max(0, Math.min(1, (t - start) / (end - start)));
  const alpha2 = a.a * (1 - f) + b.a * f;
  if (alpha2 === 0) return TRANSPARENT;
  const mix = (v, u) => (v * a.a * (1 - f) + u * b.a * f) / alpha2;
  return { r: mix(a.r, b.r), g: mix(a.g, b.g), b: mix(a.b, b.b), a: alpha2 };
}
function gradientSamples(el, text) {
  const images = splitLayers(styleOf(el, "background-image"));
  if (images.some((image) => !/^(?:linear|radial)-gradient\(/.test(image))) return null;
  const border = ["top", "right", "bottom", "left"].map((side) => px(styleOf(el, `border-${side}-width`)) ?? 0);
  const w = el.rect.width - (border[1] ?? 0) - (border[3] ?? 0);
  const h = el.rect.height - (border[0] ?? 0) - (border[2] ?? 0);
  if (w <= 0 || h <= 0) return null;
  const sizes = splitLayers(styleOf(el, "background-size"));
  const positions = splitLayers(styleOf(el, "background-position"));
  const repeats3 = splitLayers(styleOf(el, "background-repeat"));
  const inset = Math.min(1, text.width / 4);
  const xs = [inset, text.width / 6, text.width / 2, text.width * 5 / 6, text.width - inset];
  const colors2 = [];
  for (const fy of [1 / 6, 0.5, 5 / 6])
    for (const fx of xs) {
      let paint = TRANSPARENT;
      for (let i = images.length - 1; i >= 0; i--) {
        const image = images[i];
        if (!image) continue;
        const size = (sizes[i % sizes.length] ?? "auto").split(/\s+/);
        const tw = size[0] === "auto" ? w : length(size[0] ?? "100%", w);
        const th = !size[1] || size[1] === "auto" ? h : length(size[1], h);
        if (tw === null || th === null) return null;
        if (tw <= 0 || th <= 0) continue;
        const pos = (positions[i % positions.length] ?? "0% 0%").split(/\s+/);
        const tx = position(pos[0] ?? "0%", w - tw);
        const ty = position(pos[1] ?? "50%", h - th);
        if (tx === null || ty === null) return null;
        let x = text.x + fx - el.rect.x - (border[3] ?? 0) - tx;
        let y = text.y + text.height * fy - el.rect.y - (border[0] ?? 0) - ty;
        const repeat = repeats3[i % repeats3.length] ?? "repeat";
        if (repeat === "repeat" || repeat === "repeat-x") x = (x % tw + tw) % tw;
        else if (x < 0 || x > tw) continue;
        if (repeat === "repeat" || repeat === "repeat-y") y = (y % th + th) % th;
        else if (y < 0 || y > th) continue;
        const color = colorAt(image, x, y, tw, th);
        if (!color) return null;
        paint = blend(color, paint);
      }
      colors2.push(paint);
    }
  return colors2;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/animation-opacity.ts
function opacityFrames(snapshot, name) {
  const frames = [];
  for (const css of snapshot.cssText) {
    const marker = new RegExp(`@(?:-webkit-)?keyframes\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`).exec(
      css
    );
    if (!marker || marker.index === void 0) continue;
    const open = marker.index + marker[0].length - 1;
    let depth = 1;
    let end = open + 1;
    for (; end < css.length && depth > 0; end++) {
      if (css[end] === "{") depth++;
      if (css[end] === "}") depth--;
    }
    for (const block of cssBlocks(css.slice(open + 1, end - 1))) {
      const value = /(?:^|;)\s*opacity\s*:\s*([\d.]+)/.exec(block.body);
      if (!value) continue;
      for (const selector of block.selector.split(",")) {
        const at2 = selector.trim() === "to" ? 100 : selector.trim() === "from" ? 0 : Number.parseFloat(selector);
        if (Number.isFinite(at2)) frames.push({ at: at2, opacity: Number(value[1]) });
      }
    }
  }
  return frames.sort((a, b) => a.at - b.at);
}
function settled(snapshot, node) {
  let value = opacity(node);
  const names = styleOf(node, "animation-name").split(",").map((n) => n.trim());
  const entries = names.flatMap((name, index) => {
    const frames = !name || name === "none" ? [] : opacityFrames(snapshot, name);
    return frames.length ? [{ name, index, frames }] : [];
  });
  const at2 = (property, index, missing) => {
    const list2 = styleOf(node, property).split(",").map((n) => n.trim());
    return list2[index % list2.length] || missing;
  };
  for (const entry of entries) {
    const count = at2("animation-iteration-count", entry.index, "1");
    const paused = at2("animation-play-state", entry.index, "running") === "paused";
    const composition = at2("animation-composition", entry.index, "replace");
    const vanishes = entry.frames.some((frame) => frame.opacity <= 0.1);
    if (count === "infinite" && paused && value < 0.999 && composition === "replace" && vanishes) return 0;
  }
  if (node.motion.includes("opacity")) {
    const entry = entries.length === 1 ? entries[0] : void 0;
    if (!entry) return 0;
    const count = Number(at2("animation-iteration-count", entry.index, "1"));
    const fill = at2("animation-fill-mode", entry.index, "none");
    const composition = at2("animation-composition", entry.index, "replace");
    const duration = at2("animation-duration", entry.index, "0s");
    const delay = at2("animation-delay", entry.index, "0s");
    const seconds2 = (time) => /^-?[\d.]+m?s$/.test(time) ? Number.parseFloat(time) / (time.endsWith("ms") ? 1e3 : 1) : Number.NaN;
    if (!["forwards", "both"].includes(fill) || composition !== "replace" || !Number.isInteger(count) || count < 1 || at2("animation-play-state", entry.index, "running") !== "running" || !(seconds2(duration) > 0 && Math.max(0, seconds2(delay)) + seconds2(duration) * count <= 60))
      return 0;
    const direction = at2("animation-direction", entry.index, "normal");
    if (!["normal", "reverse", "alternate", "alternate-reverse"].includes(direction)) return 0;
    const last = direction === "normal" || direction === "alternate" && count % 2 === 1 || direction === "alternate-reverse" && count % 2 === 0;
    const frame = entry.frames.find((candidate) => candidate.at === (last ? 100 : 0));
    return frame?.opacity ?? 0;
  }
  for (const entry of entries) {
    const final = entry.frames.at(-1);
    const count = at2("animation-iteration-count", entry.index, "1");
    if (count === "infinite" && final?.at === 100 && final.opacity <= 0.02) return 0;
    if (styleOf(node, "animation-fill-mode") === "" && count !== "infinite" && final?.at === 100 && at2("animation-play-state", entry.index, "running") !== "paused")
      value = final.opacity;
  }
  return value;
}
function textOpacity(snapshot, el) {
  return [el, ...ancestors(snapshot, el)].reduce((value, node) => value * settled(snapshot, node), 1);
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/painted-text.ts
function contains(outer, inner) {
  return inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1;
}
function textRect(el) {
  if (el.lineRects.length === 0) return el.rect;
  const x = Math.min(...el.lineRects.map((r) => r.x));
  const y = Math.min(...el.lineRects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...el.lineRects.map((r) => r.x + r.width)) - x,
    height: Math.max(...el.lineRects.map((r) => r.y + r.height)) - y
  };
}
var zIndex = (el) => Number.parseFloat(styleOf(el, "z-index")) || 0;
function coveredBySibling(snapshot, el) {
  const rect = textRect(el);
  for (const node of [el, ...ancestors(snapshot, el)]) {
    const parent = node.parent === null ? void 0 : snapshot.elements[node.parent];
    if (!parent) continue;
    for (const sibling of childrenOf(snapshot, parent)) {
      if (sibling === node || !isRendered(snapshot, sibling) || effectiveOpacity(snapshot, sibling) < 0.99 || !contains(sibling.rect, rect))
        continue;
      if (!["absolute", "fixed"].includes(styleOf(sibling, "position")) && styleOf(sibling, "z-index") === "auto")
        continue;
      if (zIndex(sibling) < zIndex(node) || zIndex(sibling) === zIndex(node) && sibling.index < node.index) continue;
      const bg = sibling.style["background-color"] ?? "";
      const alpha2 = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(bg);
      const solid = bg.startsWith("rgb(") || bg.startsWith("#") || alpha2 !== null && Number(alpha2[1]) >= 0.99;
      if (solid || ["img", "video", "canvas"].includes(sibling.tag)) return true;
    }
  }
  return false;
}
function maskHides(node, rect) {
  const mask = styleOf(node, "mask-image") || styleOf(node, "-webkit-mask-image");
  if (!mask.includes("linear-gradient")) return false;
  const stops = gradientStops(mask);
  const last = stops.at(-1);
  if (!last || last.color.a > 0.02) return false;
  const terminal = /([\d.]+)(px|%)(?:\s*\))?$/.exec(last.raw);
  if (!terminal) return false;
  const edge = Number(terminal[1]) * (terminal[2] === "%" ? node.rect.height / 100 : 1);
  return rect.y >= node.rect.y + edge;
}
function scrollFrame(snapshot, node) {
  const r = node.rect;
  if (styleOf(node, "position") === "fixed" && r.x <= 1 && r.y <= 1 && r.x + r.width >= snapshot.viewport.width - 1 && r.y + r.height >= snapshot.viewport.height - 1)
    return true;
  if (r.height < snapshot.viewport.height - 1 || node.scroll.scrollHeight <= node.scroll.clientHeight + 1) return false;
  const max = px(styleOf(node, "max-height"));
  if (max !== null && max > snapshot.viewport.height + 1 && Math.abs(r.height - max) <= 1) return false;
  const stack = [...childrenOf(snapshot, node)];
  let read = 0;
  while (stack.length > 0) {
    const child = stack.pop();
    if (!child) break;
    if (++read > 2e3) return true;
    const position3 = styleOf(child, "position");
    if (position3 === "fixed") continue;
    if (position3 === "absolute" && child.rect.height < r.height / 2) continue;
    if (child.rect.y + child.rect.height > r.y + r.height + 1) return true;
    stack.push(...childrenOf(snapshot, child));
  }
  return node.ownText.trim() !== "";
}
function textWhole(snapshot, el) {
  const rect = textRect(el);
  if (el.rect.x < -1 || el.rect.x + el.rect.width > snapshot.viewport.width + 1) return false;
  return ancestors(snapshot, el).every(
    (node) => !["hidden", "clip", "auto", "scroll"].includes(styleOf(node, "overflow-x")) || rect.x >= node.rect.x - 1 && rect.x + rect.width <= node.rect.x + node.rect.width + 1
  );
}
function textPainted(snapshot, el) {
  if (el.rect.width <= 0 || el.rect.height <= 0 || textOpacity(snapshot, el) <= 0.02) return false;
  const rect = textRect(el);
  if ([el, ...ancestors(snapshot, el)].some((node) => styleOf(node, "position") === "fixed") && (rect.x >= snapshot.viewport.width || rect.x + rect.width <= 0))
    return false;
  let left = rect.x;
  let right2 = rect.x + rect.width;
  const viewportFrame = [el, ...ancestors(snapshot, el)].some(
    (node) => styleOf(node, "position") === "fixed" && node.rect.x <= 1 && node.rect.y <= 1 && node.rect.width >= snapshot.viewport.width - 1 && node.rect.height >= snapshot.viewport.height - 1
  );
  for (const node of [el, ...ancestors(snapshot, el)]) {
    if (["hidden", "collapse"].includes(styleOf(node, "visibility")) || styleOf(node, "display") === "none")
      return false;
    if (node.attributes["hidden"] === "until-found" || node.tag === "details" && node.attributes["open"] === void 0 && node !== el && ![el, ...ancestors(snapshot, el)].some((child) => child.tag === "summary" && child.parent === node.index))
      return false;
    if (node.rect.width <= 1 && node.rect.height <= 1 && styleOf(node, "overflow-x") === "hidden") return false;
    const r = node.rect;
    if (["hidden", "clip", "auto", "scroll"].includes(styleOf(node, "overflow-x"))) {
      left = Math.max(left, r.x);
      right2 = Math.min(right2, r.x + r.width);
      const inside = [el, ...ancestors(snapshot, el)].slice(0, [el, ...ancestors(snapshot, el)].indexOf(node));
      const parks = r.width < snapshot.viewport.width - 1 || ["auto", "scroll"].includes(styleOf(node, "overflow-x")) || inside.some((child) => !["", "none"].includes(styleOf(child, "transform")));
      if (right2 <= left || parks && styleOf(node, "text-overflow") !== "ellipsis" && (right2 - left) / rect.width < 0.25)
        return false;
    }
    if (["hidden", "clip"].includes(styleOf(node, "overflow-y")) && !(node.tag === "body" && viewportFrame) && !scrollFrame(snapshot, node) && (rect.y >= r.y + r.height || rect.y + rect.height <= r.y))
      return false;
    if (maskHides(node, rect)) return false;
  }
  return !coveredBySibling(snapshot, el);
}
function pseudoCovers(style, host, rect) {
  if (style["display"] === "none" || ["hidden", "collapse"].includes(style["visibility"] ?? "") || Number.parseFloat(style["opacity"] ?? "1") < 0.9)
    return false;
  if (style["content"] === "none" || style["content"] === "normal") return false;
  const length4 = (value, size, fallback) => value?.endsWith("%") ? Number.parseFloat(value) * size / 100 : px(value) ?? fallback;
  const width = length4(style["width"], host.rect.width, host.rect.width);
  const height = length4(style["height"], host.rect.height, host.rect.height);
  let x = host.rect.x + length4(style["left"], host.rect.width, 0);
  let y = host.rect.y + length4(style["top"], host.rect.height, 0);
  const matrix = /^matrix\(([^)]+)\)/.exec(style["transform"] ?? "");
  if (matrix) {
    const [a = 1, b = 0, c = 0, d = 1, tx = 0, ty = 0] = (matrix[1] ?? "").split(",").map(Number);
    if (Math.abs(a) < 0.01 || Math.abs(d) < 0.01) return false;
    x += tx;
    y += ty;
    if (b !== 0 && c === 0) {
      const conservativeEdge = y + height + Math.min(0, b * width);
      if (rect.y + rect.height > conservativeEdge) return false;
    }
  }
  if (style["scale"]?.startsWith("0")) return false;
  return contains({ x, y, width, height }, rect);
}
function siblingGrounds(snapshot, node, rect) {
  const parent = node.parent === null ? void 0 : snapshot.elements[node.parent];
  if (!parent) return [];
  return childrenOf(snapshot, parent).filter(
    (sib) => sib !== node && sib.index < node.index && zIndex(sib) <= zIndex(node) && isRendered(snapshot, sib) && opacity(sib) > 0 && contains(sib.rect, rect)
  ).sort((a, b) => zIndex(b) - zIndex(a) || b.index - a.index);
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/text-colors.ts
var clipsText = (el) => [styleOf(el, "background-clip"), styleOf(el, "-webkit-background-clip")].some(
  (v) => v.split(",").some((s) => s.trim() === "text")
);
function textInk(snapshot, el) {
  if (!textPainted(snapshot, el) || !/[\p{L}\p{N}]/u.test(el.ownText)) return null;
  if (fontSizePx(el) <= 0 || [el, ...ancestors(snapshot, el)].some((node) => ["video", "audio", "canvas", "iframe"].includes(node.tag)))
    return null;
  if (["script", "style", "title", "option", "noscript", "template"].includes(el.tag)) return null;
  const fill = styleOf(el, "-webkit-text-fill-color");
  const color = parseColor(fill || styleOf(el, "color"));
  if (!color || color.a <= 0.02) return null;
  return { ...color, a: color.a * textOpacity(snapshot, el) };
}
function textBackgrounds(snapshot, el) {
  const layers = [];
  const rect = textRect(el);
  const nodes = [el, ...ancestors(snapshot, el)].flatMap((node) => [node, ...siblingGrounds(snapshot, node, rect)]);
  for (const node of nodes) {
    if (["img", "video", "canvas"].includes(node.tag)) return [];
    const paired = node.before && node.after && contains(node.rect, rect) && node.before.style["background-color"] === node.after.style["background-color"] && node.before.style["background-image"] === node.after.style["background-image"] && [node.before, node.after].every((p) => Number.parseFloat(p.style["opacity"] ?? "1") >= 0.9);
    for (const pseudo of [node.after, node.before]) {
      if (!pseudo || !paired && !pseudoCovers(pseudo.style, node, rect)) continue;
      const hostFill = parseColor(styleOf(node, "background-color"));
      if (Number.parseFloat(pseudo.style["z-index"] ?? "") < 0 && styleOf(node, "z-index") === "auto" && (hostFill?.a ?? 0) >= 1)
        continue;
      const fill2 = parseColor(pseudo.style["background-color"] ?? "");
      const stops2 = gradientStops(pseudo.style["background-image"] ?? "");
      if (stops2.length > 0 && fill2 && fill2.a >= 0.9) {
        return stops2.map((s) => layers.reduceRight((under, top) => blend(top, under), blend(s.color, fill2)));
      }
      if (fill2 && fill2.a >= 0.9) return [layers.reduceRight((under, top) => blend(top, under), fill2)];
    }
    const image = styleOf(node, "background-image");
    if (image.includes("url(")) return [];
    const tile = styleOf(node, "background-size").split(/\s+/);
    const tileWidth = Number.parseFloat(tile[0] ?? "");
    const tileHeight = Number.parseFloat(tile[1] ?? tile[0] ?? "");
    const stops = gradientStops(image);
    const radius2 = /([\d.]+)px/.exec(stops[0]?.raw ?? "");
    const sparseDots = image.startsWith("radial-gradient(") && radius2 !== null && tileWidth > 0 && tileHeight > 0 && Math.PI * Number(radius2[1]) ** 2 / (tileWidth * tileHeight) < 0.5 && (stops[0]?.color.a ?? 0) > 0;
    const parkedImage = tile.some((v) => /^0(?:px|%)?$/.test(v));
    if (image.includes("gradient") && !clipsText(node) && !sparseDots && !parkedImage) {
      const ground = solidGround(snapshot, node);
      const samples = gradientSamples(node, rect);
      if (samples?.every((color) => color.a < 5e-3)) continue;
      return (samples ?? stops.map((s) => s.color)).map(
        (color) => layers.reduceRight((under, top) => blend(top, under), blend(color, ground))
      );
    }
    const rawFill = styleOf(node, "background-color");
    const fill = parseColor(rawFill);
    if (rawFill !== "" && !fill) return [];
    if (fill && fill.a > 0) {
      const a = fill.a * (nodes.includes(node) && ![el, ...ancestors(snapshot, el)].includes(node) ? effectiveOpacity(snapshot, node) : 1);
      layers.push({ ...fill, a });
      if (a >= 1) break;
    }
  }
  return [layers.reduceRight((under, top) => blend(top, under), WHITE)];
}
function solidGround(snapshot, el) {
  const layers = [];
  for (const node of [el, ...ancestors(snapshot, el)]) {
    const c = parseColor(styleOf(node, "background-color"));
    if (c) {
      layers.push(c);
      if (c.a >= 1) break;
    }
  }
  return layers.reduceRight((under, top) => blend(top, under), WHITE);
}

// packages/shared-skills/skills/frontend/scripts/detect/core/shadow.ts
function splitLayers2(value) {
  const layers = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      layers.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  layers.push(value.slice(start).trim());
  return layers.filter(Boolean);
}
function parseShadow(value) {
  if (value.trim() === "" || value.trim() === "none") return [];
  return splitLayers2(value).flatMap((layer) => {
    const colorMatch = /(rgba?|color|oklab|oklch)\([^()]*\)|#[0-9a-f]{3,8}\b|\btransparent\b/i.exec(layer);
    const color = (colorMatch ? parseColor(colorMatch[0]) : null) ?? { r: 0, g: 0, b: 0, a: 1 };
    const rest = colorMatch ? layer.replace(colorMatch[0], " ") : layer;
    const lengths = [...rest.matchAll(/(-?\d*\.?\d+)(px)?(?=\s|$)/g)].map((m) => Number.parseFloat(m[1] ?? "0"));
    if (lengths.length < 2) return [];
    return [
      {
        inset: /\binset\b/.test(rest),
        color,
        x: lengths[0] ?? 0,
        y: lengths[1] ?? 0,
        blur: lengths[2] ?? 0,
        spread: lengths[3] ?? 0
      }
    ];
  });
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/support/css-candidates.ts
function compound(e, selector) {
  const tag = /^[a-z][\w-]*|^\*/i.exec(selector)?.[0];
  if (tag && tag !== "*" && e.tag !== tag.toLowerCase()) return false;
  let rest = selector.slice(tag?.length ?? 0);
  for (const m of rest.matchAll(/([.#])([\w-]+)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g)) {
    if (m[1] === "#" && e.attributes["id"] !== m[2]) return false;
    if (m[1] === "." && !(e.attributes["class"] ?? "").split(/\s+/).includes(m[2] ?? "")) return false;
    if (m[3] && (e.attributes[m[3]] === void 0 || m[4] !== void 0 && e.attributes[m[3]] !== m[4])) return false;
  }
  rest = rest.replace(/([.#])[\w-]+|\[[^\]]+\]/g, "");
  return rest === "";
}
function matchesSelector(s, e, selector) {
  const pieces = selector.trim().replace(/\s*>\s*/g, " > ").split(/\s+/);
  const last = pieces.pop();
  if (!last || !compound(e, last)) return false;
  let current = e;
  while (pieces.length > 0) {
    const part = pieces.pop();
    if (part === ">") {
      const parent = parentOf(s, current);
      const wanted = pieces.pop();
      if (!parent || !wanted || !compound(parent, wanted)) return false;
      current = parent;
    } else {
      const match = [...ancestors(s, current)].find((a) => compound(a, part ?? ""));
      if (!match) return false;
      current = match;
    }
  }
  return true;
}
function cssCandidates(s) {
  const merged = /* @__PURE__ */ new Map();
  for (const css of s.cssText) {
    let text = css;
    for (const match of css.matchAll(/@media[^{]*prefers-reduced-motion\s*:\s*reduce\s*\)[^{]*\{/g)) {
      let end = (match.index ?? 0) + match[0].length;
      let depth = 1;
      const start = match.index ?? 0;
      while (end < css.length && depth > 0) {
        if (css[end] === "{") depth++;
        if (css[end] === "}") depth--;
        end++;
      }
      text = text.replace(css.slice(start, end), "");
    }
    for (const block of cssBlocks(text)) {
      for (const selector of block.selector.split(",").map((v) => v.trim()).filter((v) => v !== "" && !v.startsWith("@"))) {
        const declarations2 = merged.get(selector) ?? {};
        for (const entry of block.body.split(";")) {
          const colon = entry.indexOf(":");
          if (colon >= 0) declarations2[entry.slice(0, colon).trim().toLowerCase()] = entry.slice(colon + 1).trim();
        }
        merged.set(selector, declarations2);
      }
    }
  }
  return merged;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/stock-accent.ts
var colors = ["#7c3aed", "#8b5cf6", "#a855f7", "#9333ea", "#7e22ce", "#6d28d9", "#6366f1", "#764ba2", "#667eea"].map(parseColor).filter((color) => color !== null);
var stock = (color) => color !== null && color.a > 0.1 && colors.some((c) => colorDistance(c, color) <= 8);
function stockAccent(snapshot) {
  const trigger = /(?:^|;)\s*color\s*:[^;]*#(?:7c3aed|8b5cf6|a855f7|9333ea|7e22ce|6d28d9)\b|gradient[^;]*#(?:7c3aed|8b5cf6|a855f7|764ba2|667eea)\b/i;
  const declared = snapshot.elements.some((el) => trigger.test(el.attributes["style"] ?? "") && paletteVisible(snapshot, el)) || snapshot.cssText.some(
    (css) => cssBlocks(css).some(
      (block) => trigger.test(block.body) && block.selector.split(",").some(
        (selector) => snapshot.elements.some(
          (el) => matchesSelector(snapshot, el, selector.trim()) && paletteVisible(snapshot, el)
        )
      )
    )
  );
  if (!declared) return false;
  return snapshot.elements.some((el) => {
    if (!paletteVisible(snapshot, el)) return false;
    if (el.ownText.trim() && stock(parseColor(styleOf(el, "color")))) return true;
    if (stock(parseColor(styleOf(el, "background-color"))) || gradientStops(styleOf(el, "background-image")).some((s) => stock(s.color)))
      return true;
    for (const side of ["top", "right", "bottom", "left"]) {
      if ((px(styleOf(el, `border-${side}-width`)) ?? 0) > 0 && !["none", "hidden"].includes(styleOf(el, `border-${side}-style`)) && stock(parseColor(styleOf(el, `border-${side}-color`))))
        return true;
    }
    if ((px(styleOf(el, "outline-width")) ?? 0) > 0 && !["", "none"].includes(styleOf(el, "outline-style")) && stock(parseColor(styleOf(el, "outline-color"))))
      return true;
    return parseShadow(styleOf(el, "box-shadow")).some(
      (s) => stock(s.color) && [s.x, s.y, s.blur, s.spread].some((n) => n !== 0)
    );
  });
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/color-path.ts
var safeTags = /* @__PURE__ */ new Set([
  "blockquote",
  "nav",
  "a",
  "input",
  "textarea",
  "select",
  "pre",
  "code",
  "span",
  "th",
  "td",
  "tr",
  "li",
  "label",
  "button",
  "hr",
  "html",
  "head",
  "body",
  "script",
  "style",
  "link",
  "meta",
  "title",
  "br",
  "img",
  "svg",
  "path",
  "circle",
  "rect",
  "line",
  "polyline",
  "polygon",
  "g",
  "defs",
  "use"
]);
function bareText(el) {
  if (!safeTags.has(el.tag)) return false;
  const fill = parseColor(styleOf(el, "background-color"));
  return !(el.ownText.trim() && fontSizePx(el) >= 9 && ((fill?.a ?? 0) > 0.5 || styleOf(el, "background-image").includes("gradient")));
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/ai-color-palette.ts
function highlighted(snapshot, el) {
  if (!/mono|consolas|courier/i.test(styleOf(el, "font-family")) || !["pre", "pre-wrap", "break-spaces"].includes(styleOf(el, "white-space")) || !styleOf(el, "display").startsWith("inline"))
    return false;
  const parent = el.parent === null ? void 0 : snapshot.elements[el.parent];
  const ink = parseColor(styleOf(el, "color"));
  if (!parent || !ink) return false;
  return [parent, ...childrenOf(snapshot, parent)].some((node) => {
    if (node === el || node.ownText.trim() === "" || node !== parent && !styleOf(node, "display").startsWith("inline") || !paletteVisible(snapshot, node) || opacity(node) === 0)
      return false;
    const c = parseColor(styleOf(node, "color"));
    return c !== null && c.a > 0 && (Math.abs(c.r - ink.r) + Math.abs(c.g - ink.g) + Math.abs(c.b - ink.b) > 24 || Math.abs(c.a - ink.a) > 0.1);
  });
}
function covered(snapshot, el) {
  return childrenOf(snapshot, el).some((child) => {
    if (!["img", "video"].includes(child.tag) || !paletteVisible(snapshot, child) || styleOf(child, "object-fit") === "contain")
      return false;
    const a = el.rect;
    const b = child.rect;
    return opacity(child) >= 0.95 && b.x <= a.x + 1 && b.y <= a.y + 1 && b.x + b.width >= a.x + a.width - 1 && b.y + b.height >= a.y + a.height - 1;
  });
}
var aiColorPalette = {
  meta: {
    id: "ai-color-palette",
    name: "AI color palette",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "Stock violet and cyan ramps or paired neon inks replace an intentional palette.",
    fixHint: "Choose a distinctive palette and declare its colors as design tokens."
  },
  check: ({ snapshot, config }) => {
    const allowed = config.designTokens?.colors?.map(parseColor).filter((c) => c !== null) ?? [];
    const declared = (c) => allowed.some((token) => colorDistance(c, token) <= 6);
    const purpleDeclared = allowed.some((c) => tellHue(c) === "purple");
    const hits = [];
    const neon = [];
    const tells = /* @__PURE__ */ new Set();
    for (const el of snapshot.elements) {
      if (!paletteVisible(snapshot, el) || !textPainted(snapshot, el) || isIgnored(snapshot, el, "ai-color-palette"))
        continue;
      const image = styleOf(el, "background-image");
      const stops = gradientStops(image).map((s) => s.color);
      const first = stops[0];
      const blurred = [el, ...ancestors(snapshot, el)].some(
        (node) => [...styleOf(node, "filter").matchAll(/blur\(([\d.]+)px\)/g)].some((m) => Number(m[1]) >= 24)
      );
      const samples = gradientSamples(el, el.rect);
      const flat = first !== void 0 && (stops.every((c) => colorDistance(c, first) === 0 && c.a === first.a) || stops.every((c) => colorDistance(c, first) === 0) && stops.every((c) => c.a >= 0.75) || samples !== null && samples.length > 0 && samples.every((c) => samples[0] !== void 0 && sameColor(c, samples[0])));
      if (first && stops.length >= 2 && !flat && !blurred && !clipsText(el) && Math.min(el.rect.width, el.rect.height) >= 8 && el.rect.width * el.rect.height >= 256 && !covered(snapshot, el)) {
        const painted2 = stops.filter((c) => !declared(c) && c.a * opacity(el) >= 0.15 && spread(c) > 50);
        const bands = painted2.map(tellHue).filter((h) => h !== null && !(h === "purple" && purpleDeclared));
        const bridge = painted2.filter((c) => toHsl(c).h > 197 && toHsl(c).h < 260).length;
        if (bands.length > 0 && bands.length * 2 >= painted2.length && (bands.includes("purple") || bands.length * 2 > painted2.length || bridge >= painted2.length - bands.length)) {
          if (!categoryColor(snapshot, el, true)) {
            for (const band2 of bands) if (band2) tells.add(band2);
            hits.push({ element: el, message: "Stock violet or cyan gradient background", snippet: shortSnippet(el) });
          }
        }
      }
      const ink = parseColor(styleOf(el, "color"));
      if (!ink || declared(ink) || el.ownText.trim().length < 2 || highlighted(snapshot, el)) continue;
      const band = tellHue(ink);
      if (!bareText(el) && band === "purple" && !purpleDeclared && spread(ink) > 50 && (["h1", "h2", "h3"].includes(el.tag) || fontSizePx(el) >= 20 && toHsl(ink).s >= 0.3) && !brandColor(snapshot, ink) && !categoryColor(snapshot, el, false)) {
        hits.push({ element: el, message: "Violet text on a heading", snippet: shortSnippet(el) });
      }
      const parent = el.parent === null ? void 0 : snapshot.elements[el.parent];
      const ground = parent ? backdrop(snapshot, parent) : null;
      if (band && !(band === "purple" && purpleDeclared) && ink.a * opacity(el) >= 0.15 && spread(ink) > 80 && ground && luminance(ground) < 0.1 && !categoryColor(snapshot, el, false)) {
        tells.add(band);
        neon.push({ el, hue: band });
      }
    }
    if (tells.size >= 2) {
      for (const { el } of neon)
        if (!categoryColor(snapshot, el, false))
          hits.push({
            element: el,
            message: "Neon text paired with another stock palette hue on dark",
            snippet: shortSnippet(el)
          });
    }
    if (!purpleDeclared && stockAccent(snapshot))
      hits.push({
        element: null,
        message: "Stock violet accent colors appear on the page",
        snippet: "Stock violet accent"
      });
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/cream-palette.ts
var cream = (c) => c !== null && Math.min(c.r, c.g, c.b) >= 209 && c.r >= c.g && c.g >= c.b && c.r - c.b >= 6 && c.r - c.b <= 48;
var CREAM_CLASSES = ["bg-amber-50", "bg-orange-50", "bg-yellow-50", "bg-orange-100"];
var creamPalette = {
  meta: {
    id: "cream-palette",
    name: "Cream / beige palette",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "The page defaults to a warm cream or beige ground.",
    fixHint: "Choose a page surface that follows the project's palette."
  },
  check: ({ snapshot }) => {
    const body = snapshot.elements.find((el) => el.tag === "body");
    const html = snapshot.elements.find((el) => el.tag === "html");
    if (!body) return [];
    let fill = parseColor(styleOf(body, "background-color"));
    if (!fill || fill.a === 0) fill = html ? parseColor(styleOf(html, "background-color")) : null;
    const classes2 = [body, html].flatMap((el) => (el?.attributes["class"] ?? "").split(/\s+/));
    const classCream = classes2.some(
      (c) => CREAM_CLASSES.some((known) => known === c) || c.startsWith("bg-[") && cream(parseColor(c.slice(4, -1).replaceAll("_", " ")))
    );
    if (!cream(fill) && !classCream) return [];
    const bands = snapshot.elements.filter(
      (el) => el !== body && el !== html && isRendered(snapshot, el) && el.rect.width >= snapshot.viewport.width * 0.9
    );
    const covering = bands.filter((el) => {
      const c = parseColor(styleOf(el, "background-color"));
      return c !== null && c.a >= 0.95 && el.rect.height >= snapshot.viewport.height * 0.9;
    }).sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height)[0];
    if (covering) {
      const c = parseColor(styleOf(covering, "background-color"));
      const near = c !== null && Math.min(c.r, c.g, c.b) >= 209 && c.r >= c.g && c.g >= c.b && c.r - c.b >= 2 && c.r - c.b <= 48;
      if (!cream(c) && !near && !bands.some((el) => cream(parseColor(styleOf(el, "background-color"))))) return [];
    }
    return [{ element: body, message: "The page uses a cream or beige background", snippet: "<body>" }];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/glow-forms.ts
function glow(layer, dark) {
  return spread(layer.color) >= 30 && layer.blur > 4 && layer.blur * layer.color.a >= 3 && layer.blur / 2 + layer.spread > 0 && (dark || layer.x === 0 && layer.y === 0);
}
function glowForm(snapshot, hits) {
  const reported = hits.flatMap((hit) => {
    const element = hit.element;
    return element ? ["box-shadow", "text-shadow"].flatMap(
      (p) => parseShadow(styleOf(element, p)).map((layer) => ({ property: p, layer }))
    ) : [];
  });
  const unreported = (property, layer) => !reported.some((r) => r.property === property && colorDistance(r.layer.color, layer.color) < 1);
  for (const host of snapshot.elements) {
    if (!isRendered(snapshot, host) || effectiveOpacity(snapshot, host) <= 0.02 || isIgnored(snapshot, host, "dark-glow"))
      continue;
    const surface = backdrop(snapshot, host);
    const dark = surface !== null && luminance(surface) < 0.1;
    for (const pseudo of [host.before, host.after]) {
      if (!pseudo || ["none", "normal"].includes(pseudo.style["content"] ?? "none") || pseudo.style["display"] === "none" || Number(pseudo.style["opacity"] ?? 1) <= 0.02)
        continue;
      for (const property of ["box-shadow", "text-shadow"]) {
        if (parseShadow(pseudo.style[property] ?? "").some((layer) => glow(layer, dark) && unreported(property, layer))) {
          return {
            element: null,
            message: "A pseudo-element paints a colored shadow glow",
            snippet: "Pseudo-element glow"
          };
        }
      }
    }
  }
  for (const css of snapshot.cssText)
    for (const match of css.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{/g)) {
      let depth = 1;
      const start = (match.index ?? 0) + match[0].length;
      let end = start;
      for (; end < css.length && depth > 0; end++) {
        if (css[end] === "{") depth++;
        if (css[end] === "}") depth--;
      }
      const carriers = snapshot.elements.filter(
        (el) => styleOf(el, "animation-name").split(",").map((n) => n.trim()).includes(match[1] ?? "") && isRendered(snapshot, el) && effectiveOpacity(snapshot, el) > 0.02 && !isIgnored(snapshot, el, "dark-glow")
      );
      if (carriers.length === 0) continue;
      for (const declaration of css.slice(start, end).matchAll(/(?<![-\w])(box-shadow|text-shadow)\s*:\s*([^;{}]+)/g)) {
        const property = declaration[1] ?? "";
        const body = snapshot.elements.find((el) => el.tag === "body");
        const root = body ? backdrop(snapshot, body) : null;
        const dark = root !== null && luminance(root) < 0.1;
        if (parseShadow(declaration[2] ?? "").some(
          (layer) => glow(layer, dark) && unreported(property, layer) && !snapshot.elements.some(
            (el) => parseShadow(styleOf(el, property)).some(
              (own) => own.blur > 4 && colorDistance(own.color, layer.color) < 1
            )
          )
        )) {
          return {
            element: null,
            message: "A running animation declares a colored shadow glow",
            snippet: "Keyframe glow"
          };
        }
      }
    }
  return null;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/dark-glow.ts
var darkGlow = {
  meta: {
    id: "dark-glow",
    name: "Glowing shadow accents",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A colored blurred shadow reads as a decorative glow.",
    fixHint: "Use a neutral elevation shadow or remove the halo."
  },
  check: ({ snapshot }) => {
    const hits = snapshot.elements.flatMap((el) => {
      if (!isRendered(snapshot, el)) return [];
      const parent = el.parent === null ? el : snapshot.elements[el.parent] ?? el;
      const grounds = textBackgrounds(snapshot, {
        ...el,
        lineRects: [el.rect],
        style: { ...el.style, "background-color": "transparent", "background-image": "none" }
      });
      const surface = grounds[0] ?? backdrop(snapshot, parent);
      const dark = surface !== null && luminance(surface) < 0.1;
      return ["box-shadow", "text-shadow"].flatMap((property) => {
        const value = styleOf(el, property);
        if (property === "text-shadow" && parent !== el && value === styleOf(parent, property)) return [];
        const layers = parseShadow(value);
        const lift = surface === null ? null : layers.reduce((sum, layer) => {
          if (spread(layer.color) <= 30 || layer.blur * layer.color.a * opacity(el) < 1.5) return sum;
          const hueDelta = Math.abs(toHsl(layer.color).h - toHsl(surface).h);
          const shade = (layer.x !== 0 || layer.y !== 0) && toHsl(layer.color).l < 0.25 && luminance(layer.color) < luminance(surface) && spread(surface) > 30 && Math.min(hueDelta, 360 - hueDelta) <= 50;
          return sum + (shade ? 0 : 0.5 * layer.color.a * opacity(el) * colorDistance(layer.color, surface));
        }, 0);
        const hit = layers.find((layer) => {
          const extent = layer.blur / 2 + layer.spread;
          const area = el.rect.width * el.rect.height;
          const lit = (el.rect.width + 2 * extent) * (el.rect.height + 2 * extent) - area;
          return !layer.inset && spread(layer.color) > 30 && layer.blur > 4 && extent > 0 && layer.blur * layer.color.a * opacity(el) >= 3 && lit <= area * 2 && (lift === null || lift >= 20) && (layer.x === 0 && layer.y === 0 || dark);
        });
        return hit ? [{ element: el, message: `${property} creates a colored glow`, snippet: shortSnippet(el) }] : [];
      });
    });
    const page = glowForm(snapshot, hits);
    return page ? [...hits, page] : hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/design-system-color.ts
var designSystemColor = {
  meta: {
    id: "design-system-color",
    name: "Color outside DESIGN.md",
    category: "quality",
    severity: "advisory",
    engine: "page",
    description: "A painted color is outside the project's declared palette.",
    fixHint: "Use a declared color token or add the intentional color to the palette."
  },
  check: ({ snapshot, config }) => {
    const tokens2 = config.designTokens?.colors?.map(parseColor).filter((c) => c !== null) ?? [];
    if (tokens2.length === 0) return [];
    const seen = /* @__PURE__ */ new Set();
    const hits = [];
    for (const el of snapshot.elements) {
      if (!isRendered(snapshot, el) || ["head", "title", "meta", "link", "style", "script", "noscript", "template", "source"].includes(el.tag))
        continue;
      const props = ["background-color"];
      if (el.ownText.trim() !== "") props.push("color");
      for (const side of ["top", "right", "bottom", "left"])
        if ((px(styleOf(el, `border-${side}-width`)) ?? 0) > 0) props.push(`border-${side}-color`);
      if ((px(styleOf(el, "outline-width")) ?? 0) > 0) props.push("outline-color");
      for (const prop of props) {
        const raw = styleOf(el, prop);
        const c = parseColor(raw);
        if (!c || c.a <= 0.05 || tokens2.some((token) => colorDistance(c, token) <= 6)) continue;
        const key = `${prop}:${raw}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push({ element: el, message: `${prop} ${raw} is outside the declared palette`, snippet: shortSnippet(el) });
      }
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/gradient-text.ts
function shimmer(snapshot, el) {
  const stops = gradientStops(styleOf(el, "background-image"));
  const first = stops[0];
  const last = stops.at(-1);
  const ink = parseColor(styleOf(el, "color"));
  if (!first || !last || !ink || stops.length < 3 || !sameColor(first.color, ink) || !sameColor(last.color, ink))
    return false;
  let plateau = 0;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    if (a && b && a.position !== null && b.position !== null && sameColor(a.color, ink) && sameColor(b.color, ink))
      plateau += b.position - a.position;
  }
  if (plateau < 0.5 || Number.parseFloat(styleOf(el, "background-size")) <= 100 || !styleOf(el, "background-size").split(/\s+/)[0]?.endsWith("%"))
    return false;
  if (styleOf(el, "animation-play-state") === "paused") return false;
  return styleOf(el, "animation-iteration-count").includes("infinite") && styleOf(el, "animation-name").split(",").some(
    (name) => name.trim() !== "none" && snapshot.cssText.some((css) => {
      const start = css.indexOf(`@keyframes ${name.trim()}`);
      if (start < 0) return false;
      const open = css.indexOf("{", start);
      let depth = 0;
      for (let i = open; i < css.length; i++) {
        if (css[i] === "{") depth++;
        if (css[i] === "}") depth--;
        if (depth === 0) return /background-position/.test(css.slice(open, i));
      }
      return false;
    })
  );
}
var gradientText = {
  meta: {
    id: "gradient-text",
    name: "Gradient text",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A color ramp clipped to text adds decoration to the glyphs.",
    fixHint: "Use a solid text color to keep the emphasis readable."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (!isRendered(snapshot, el) || !textPainted(snapshot, el) || el.text.trim() === "") return [];
    if (bareText(el)) return [];
    const tokens2 = (el.attributes["class"] ?? "").split(/\s+/);
    if (!clipsText(el))
      return tokens2.includes("bg-clip-text") && tokens2.some((token) => /^bg-gradient-to-/.test(token)) ? [{ element: el, message: "Utility classes declare a gradient text treatment", snippet: shortSnippet(el) }] : [];
    if ([styleOf(el, "background-clip"), styleOf(el, "-webkit-background-clip")].every((v) => v !== "text")) return [];
    const image = styleOf(el, "background-image");
    const stops = gradientStops(image);
    const first = stops[0];
    if (!first || !image.includes("gradient") || stops.every((s) => sameColor(s.color, first.color))) return [];
    if (Math.max(...stops.map((s) => s.color.a)) * effectiveOpacity(snapshot, el) < 0.15 || shimmer(snapshot, el))
      return [];
    return [{ element: el, message: "A gradient paints the text", snippet: shortSnippet(el) }];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/gray-on-color.ts
function colored(bg) {
  const lum = luminance(bg);
  const scale = lum >= 0.01 ? 1 : Math.sqrt(0.01 / Math.max(lum, 1e-4));
  const perceptual = oklch(bg);
  return spread(bg) > 40 * scale && (perceptual.l < 0.9 || perceptual.c >= 0.09);
}
var grayOnColor = {
  meta: {
    id: "gray-on-color",
    name: "Gray text on colored background",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Mid-gray ink loses clarity on a chromatic surface.",
    fixHint: "Use a dark shade of the surface hue or a contrasting near-white ink."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (!textPainted(snapshot, el) || bareText(el) || clipsText(el)) return [];
    const color = parseColor(styleOf(el, "color"));
    if (!color) return [];
    const hsl = toHsl(color);
    const gray = hsl.s < 0.2 && hsl.l > 0.3 && hsl.l < 0.85;
    const tokens2 = (el.attributes["class"] ?? "").split(/\s+/);
    const grayClass = tokens2.some((t) => /^text-(gray|slate|zinc|neutral|stone)-[1-6]00(?:\/\d+)?$/.test(t));
    const bgClass = tokens2.some(
      (t) => /^bg-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-([2-9]00|950)(?:\/\d+)?$/.test(
        t
      )
    );
    const classHit = grayClass && bgClass && hsl.l < 0.85 && spread(color) <= 50;
    const backgrounds = textBackgrounds(snapshot, el);
    const computedHit = textInk(snapshot, el) !== null && gray && backgrounds.length > 0 && backgrounds.every(colored);
    if (!classHit && !computedHit) return [];
    const hit = { element: el, message: "Gray ink on a colored surface", snippet: shortSnippet(el) };
    return classHit && computedHit ? [hit, hit] : [hit];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/contrast-pairs.ts
var vendors = [
  {
    name: "Taboola",
    subtree: true,
    ids: ["taboola-", "internal_trc_"],
    prefixes: ["trc_rbox"],
    classes: ["trc_related_container"]
  },
  {
    name: "Swiper",
    subtree: false,
    ids: ["swiper-wrapper-"],
    prefixes: [],
    classes: ["swiper", "swiper-container", "swiper-wrapper", "swiper-slide"]
  },
  {
    name: "Slick",
    subtree: false,
    ids: [],
    prefixes: [],
    classes: ["slick-slider", "slick-list", "slick-track", "slick-slide", "slick-arrow"]
  },
  { name: "Slick", subtree: true, ids: [], prefixes: [], classes: ["slick-dots"] },
  { name: "SuperSlide", subtree: false, ids: [], prefixes: [], classes: ["tempWrap"] },
  { name: "react-fast-marquee", subtree: true, ids: [], prefixes: ["rfm-"], classes: [] },
  {
    name: "Kaltura",
    subtree: true,
    ids: [],
    prefixes: ["playkit-"],
    classes: ["kaltura-player", "kaltura-player-container"]
  }
];
function vendorOf(snapshot, el) {
  for (const vendor of vendors)
    for (const node of vendor.subtree ? [el, ...ancestors(snapshot, el)] : [el]) {
      const classes2 = (node.attributes["class"] ?? "").split(/\s+/);
      if (vendor.ids.some((prefix) => (node.attributes["id"] ?? "").startsWith(prefix)) || classes2.some(
        (token) => vendor.classes.some((name) => name === token) || vendor.prefixes.some((prefix) => token.startsWith(prefix))
      ))
        return vendor.name;
    }
  return null;
}
function distinctPairs(snapshot, hits) {
  const groups = /* @__PURE__ */ new Map();
  const safeOwners = /* @__PURE__ */ new Map();
  for (const hit of hits) {
    if (isIgnored(snapshot, hit.element, "low-contrast")) continue;
    const vendor = vendorOf(snapshot, hit.element);
    if (bareText(hit.element)) {
      if (safeOwners.has(hit.pair) && safeOwners.get(hit.pair) !== vendor) continue;
      safeOwners.set(hit.pair, vendor);
    }
    const key = `${hit.pair}|${vendor ?? "page"}`;
    const group = groups.get(key) ?? [];
    group.push(hit);
    groups.set(key, group);
  }
  return [...groups.values()].flatMap((group) => {
    const whole = group.find((hit) => textWhole(snapshot, hit.element)) ?? group[0];
    const owner = (whole?.element.ownText.match(new RegExp("\\p{L}", "gu"))?.length ?? 0) >= 2 ? whole : group.find(
      (hit) => textWhole(snapshot, hit.element) && (hit.element.ownText.match(new RegExp("\\p{L}", "gu"))?.length ?? 0) >= 2
    ) ?? whole;
    if (!owner) return [];
    return [
      {
        element: owner.element,
        message: `${owner.message}${group.length > 1 ? ` (and ${group.length - 1} more)` : ""}`,
        snippet: owner.snippet
      }
    ];
  });
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/contrast-role.ts
var handwriting = /* @__PURE__ */ new Set([
  "allura",
  "alex brush",
  "arizonia",
  "birthstone",
  "caveat",
  "cedarville cursive",
  "cookie",
  "dawning of a new day",
  "great vibes",
  "herr von muellerhoff",
  "homemade apple",
  "italianno",
  "la belle aurore",
  "meddon",
  "monsieur la doulaise",
  "mr dafoe",
  "mrs saint delafield",
  "ms madi",
  "nothing you could do",
  "pacifico",
  "parisienne",
  "qwigley",
  "reenie beanie",
  "sacramento",
  "satisfy",
  "tangerine",
  "whisper",
  "yellowtail",
  "zeyada"
]);
function version(text) {
  if (text.length > 64) return false;
  let found = false;
  const tokens2 = /\b(?:version|ver\.?|build|release|rev(?:ision)?|commit)\s*[:#]?\s*([0-9a-z][0-9a-z.+_-]*\d[0-9a-z.+_-]*)|(?:^|[\s([])v\d+(?:\.\d+)+(?:[-+][0-9a-z.]+)?|(?:^|[\s([])[a-z]{1,3}\d+\.\d+\.\d+(?:\.\d+)?(?:[-+][0-9a-z.]+)?/gi;
  let rest = text.replace(tokens2, (whole, id) => {
    if (id && (!/^(?:[a-z]?\d+(?:\.\d+)+(?:[-+_][0-9a-z.]+)?|\d+(?:[-+_][0-9a-z.]+)?|[0-9a-f]{7,40})$/i.test(id) || /^(?:19|20)\d\d(?:[-+_]|$)/.test(id)))
      return whole;
    found = true;
    return " ";
  });
  rest = rest.replace(
    /(?:^|[\s([])(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:[-+][0-9a-z.]+)?\b/gi,
    (whole, _major, minor, patch) => {
      if ([minor, patch].some((part) => part.length > 1 && part.startsWith("0"))) return whole;
      found = true;
      return " ";
    }
  );
  return found && rest.replace(
    /\b\d{4}[-./]\d{1,2}[-./]\d{1,2}(?:[\sT]+\d{1,2}(?::\d{2}){0,2})?\b|\b\d{1,2}[-./]\d{1,2}[-./]\d{2,4}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b|\b[0-9a-f]{7,12}\b|[\s\u00b7\u2022|/,()[\]\u2013\u2014-]+/gi,
    ""
  ) === "";
}
function mockup(el) {
  if (["html", "body", "main", "section", "article", "header", "footer", "nav", "aside", "figcaption"].includes(el.tag))
    return false;
  return [el.attributes["class"], el.attributes["id"]].join(" ").split(/\s+/).some((token) => {
    const parts2 = token.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);
    if (parts2.some(
      (part) => ["credit", "credits", "caption", "captions", "title", "heading", "description", "copy"].includes(part)
    ))
      return false;
    return parts2.some((part) => ["mockup", "mockups", "illustration", "illustrations"].includes(part)) || parts2.includes("mock") && parts2.some((part) => ["ui", "window", "browser", "screen", "device", "phone", "app"].includes(part));
  });
}
function contrastRole(snapshot, el) {
  const chain2 = [el, ...ancestors(snapshot, el)];
  const text = el.ownText.trim();
  const words = text.split(/\s+/);
  const sentence = words.length >= 8 || words.length >= 5 && /[.!?\u3002\uff01\uff1f]$/.test(text);
  for (const node of chain2) {
    if (node.tag === "figcaption") break;
    if (node.attributes["role"] === "img" && !chain2.some((n) => n.tag === "svg")) return "decorative";
    if (!sentence && mockup(node)) return "decorative";
  }
  const control2 = chain2.find(
    (node) => ["a", "button", "label", "summary", "select", "option"].includes(node.tag) || ["button", "link", "tab", "menuitem", "option", "checkbox", "radio", "switch"].includes(
      node.attributes["role"] ?? ""
    )
  );
  if (control2?.text.trim() === text) return "copy";
  if (new RegExp("^\\p{L}{1,2}$", "u").test(text) && !["i", "x", "v"].includes(text) && !chain2.some((node) => node.tag === "kbd")) {
    const glyph = textRect(el);
    for (const node of chain2.slice(0, 3)) {
      if (node.text.trim() !== text) break;
      const box = node.rect;
      const fill = parseColor(styleOf(node, "background-color"));
      const paints = (fill?.a ?? 0) > 0.1 || styleOf(node, "background-image") !== "none" || node.tag === "svg";
      const centered = Math.abs(glyph.x + glyph.width / 2 - box.x - box.width / 2) <= box.width * 0.15 && Math.abs(glyph.y + glyph.height / 2 - box.y - box.height / 2) <= box.height * 0.15;
      if (paints && centered && box.width >= 12 && box.width <= 72 && box.height >= 12 && box.height <= 72 && box.width / box.height >= 0.8 && box.width / box.height <= 1.25)
        return "decorative";
    }
  }
  if (chain2.some((node) => /^h[1-6]$/.test(node.tag) || node.attributes["role"] === "heading")) return "copy";
  if (version(text)) return "decorative";
  const marked = chain2.slice(0, 2).some(
    (node) => [node.attributes["class"], node.attributes["id"]].join(" ").split(/\s+/).some(
      (token) => /^(?:[a-z0-9]+(?:-{1,2}|_{1,2}))?(?:signature|autograph|sign-?off)(?:(?:-{1,2}|_{1,2})(?:name|text|line|block|wrap|wrapper|img|image))?$/i.test(
        token
      )
    )
  );
  const family = (styleOf(el, "font-family").split(",")[0] ?? "").replace(/["']/g, "").trim().toLowerCase();
  const script = family === "cursive" || /script|handwriting/.test(family) || handwriting.has(family);
  if (text.length <= 40 && words.length <= (marked ? 4 : 3) && words.every((word) => /^[\p{L}.'-]+$/u.test(word)) && (marked || script && words.every((word) => new RegExp("^\\p{Lu}", "u").test(word))))
    return "decorative";
  return "copy";
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/mockup-roots.ts
var skippedTags = /* @__PURE__ */ new Set([
  "html",
  "body",
  "main",
  "header",
  "footer",
  "nav",
  "aside",
  "section",
  "article",
  "form",
  "dialog",
  "li",
  "tr",
  "td",
  "th",
  "tbody",
  "thead",
  "table",
  "details",
  "summary"
]);
var textTags = /* @__PURE__ */ new Set([
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "a",
  "button",
  "label",
  "summary",
  "legend",
  "caption",
  "figcaption",
  "blockquote",
  "q"
]);
var skippedParts = /* @__PURE__ */ new Set([
  "clone",
  "clones",
  "cloned",
  "copy",
  "duplicate",
  "dup",
  "carousel",
  "embla",
  "flicking",
  "glide",
  "keen",
  "slick",
  "slide",
  "slider",
  "slides",
  "splide",
  "swiper",
  "marquee",
  "ticker",
  "menu",
  "submenu",
  "dropdown",
  "popup",
  "popover",
  "modal",
  "drawer",
  "dialog",
  "tooltip",
  "toast",
  "offcanvas",
  "overlay",
  "nav",
  "navbar",
  "navigation",
  "panel",
  "tab",
  "tabpanel",
  "accordion",
  "collapse",
  "collapsible",
  "intro",
  "splash",
  "loader",
  "preloader",
  "loading",
  "banner",
  "cookie",
  "cookies",
  "consent",
  "sidebar",
  "sidenav",
  "toc"
]);
var hidden = (el) => el.attributes["inert"] !== void 0 || el.attributes["aria-hidden"]?.trim().toLowerCase() === "true";
var squash = (text) => text.replace(/\s/g, "");
var dialog = (el) => el.attributes["aria-modal"] === "true" || /^(?:alert)?dialog$/.test(el.attributes["role"] ?? "") || el.tag === "dialog" && el.attributes["open"] !== void 0;
function structural(el) {
  if (skippedTags.has(el.tag) || el.attributes["aria-modal"] !== void 0 || el.attributes["data-aria-hidden"] !== void 0 || ["fixed", "sticky"].includes(styleOf(el, "position")))
    return false;
  const roles = (el.attributes["role"] ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!roles.every((role) => ["presentation", "none", "img", "figure", "group"].includes(role))) return false;
  const parts2 = [el.attributes["class"], el.attributes["id"]].join(" ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);
  return !parts2.some((part) => skippedParts.has(part));
}
function hasPeer(snapshot, el) {
  const text = squash(el.text);
  if (text && ancestors(snapshot, el).some((node) => squash(node.attributes["aria-label"] ?? "").includes(text)))
    return true;
  const parent = el.parent === null ? void 0 : snapshot.elements[el.parent];
  if (!parent) return false;
  const classes2 = (el.attributes["class"] ?? "").split(/\s+/).filter(Boolean);
  return childrenOf(snapshot, parent).some((peer) => {
    if (peer === el) return false;
    const same2 = peer.tag === el.tag && classes2.every((c) => (peer.attributes["class"] ?? "").split(/\s+/).includes(c)) && classes2.length === 0 === ((peer.attributes["class"] ?? "").trim() === "");
    if (same2 && isRendered(snapshot, peer) && !hidden(peer)) return true;
    if (text && squash(peer.text) === text) return true;
    const picture = /\b(?:demo|demonstration|illustrat\w*|interface|screen ?shots?|mock-?ups?|graphic|animation|animated|preview|image|video|visual|diagram|depict\w*|shows|showing|displayed)\b/i.test(
      peer.text
    );
    return !hidden(peer) && isRendered(snapshot, peer) && peer.text.trim() !== "" && !picture && (peer.rect.width <= 1 || peer.rect.height <= 1);
  });
}
function mockupRoots(snapshot) {
  const roots = /* @__PURE__ */ new Map();
  const pageChars = snapshot.elements.filter((el) => isRendered(snapshot, el)).reduce((sum, el) => sum + squash(el.ownText).length, 0);
  const modals = snapshot.elements.filter((el) => dialog(el) && !hidden(el) && isRendered(snapshot, el));
  for (const el of snapshot.elements) {
    if (el.rect.width < 120 || el.rect.height < 80 || !structural(el)) continue;
    if (/\b(?:screen ?shots?|screen ?captures?|screencaps?|illustrations?|mock-?ups?)\b|\bpreview of\b/i.test(
      el.attributes["aria-label"] ?? ""
    )) {
      roots.set(el.index, "labelled");
    }
    if (!hidden(el) || ancestors(snapshot, el).some((node) => textTags.has(node.tag))) continue;
    const nodes = [el, ...descendants(snapshot, el)];
    if (nodes.length > 3e3 || nodes.some((node) => node.tag === "h1")) continue;
    const fields = nodes.filter(
      (node) => ["input", "select", "textarea"].includes(node.tag) && node.attributes["type"] !== "hidden"
    ).length;
    const runs = nodes.filter((node) => isRendered(snapshot, node) && node.ownText.trim() !== "");
    const links = runs.filter(
      (node) => [node, ...ancestors(snapshot, node)].some(
        (host) => nodes.includes(host) && host.tag === "a" && (host.attributes["href"] ?? "").trim() !== ""
      )
    ).length;
    if (runs.length < 3 || fields >= 2 || fields >= 1 && nodes.some((node) => node.tag === "label") || links * 2 >= runs.length || hasPeer(snapshot, el))
      continue;
    if (modals.some((modal) => !nodes.includes(modal) && ![...ancestors(snapshot, el)].includes(modal))) continue;
    const chars = runs.reduce((sum, node) => sum + squash(node.ownText).length, 0);
    if (pageChars > 0 && chars * 2 < pageChars) roots.set(el.index, "declared");
  }
  return roots;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/placeholder-contrast.ts
function placeholderContrast(snapshot, el) {
  const text = (el.attributes["placeholder"] ?? "").trim();
  if (!["input", "textarea"].includes(el.tag) || !el.placeholder || !text || !textPainted(snapshot, el)) return [];
  if ([el, ...ancestors(snapshot, el)].some(
    (node) => node.attributes["disabled"] !== void 0 || node.attributes["aria-disabled"] === "true"
  ))
    return [];
  if (el.tag === "input" && ["hidden", "checkbox", "radio", "file", "submit", "button", "image", "reset", "range", "color"].includes(
    (el.attributes["type"] ?? "text").toLowerCase()
  ))
    return [];
  const ink = parseColor(el.placeholder.style["color"] ?? "");
  if (!ink || ink.a <= 0.02) return [];
  const backgrounds = textBackgrounds(snapshot, el);
  if (backgrounds.length === 0) return [];
  const size = fontSizePx(el);
  if (size <= 0) return [];
  const words = (styleOf(el, "font-family").split(",")[0] ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);
  const namedBold = words.some(
    (word) => ["bold", "semibold", "demibold", "extrabold", "ultrabold", "heavy", "black"].includes(word)
  );
  const weight = namedBold ? Math.max(700, Number.parseFloat(styleOf(el, "font-weight")) || 400) : Number.parseFloat(styleOf(el, "font-weight"));
  const threshold = size >= 24 || size >= 18.66 && weight >= 700 ? 3 : 4.5;
  const ratio = Math.min(...backgrounds.map((background) => contrastRatio(blend(ink, background), background)));
  return ratio < threshold ? [{ element: el, message: `Placeholder contrast ${ratio.toFixed(2)}:1; needs ${threshold}:1`, snippet: text }] : [];
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/low-contrast.ts
var lowContrast = {
  meta: {
    id: "low-contrast",
    name: "Low contrast text",
    category: "quality",
    severity: "error",
    engine: "page",
    description: "Text falls below the WCAG AA contrast ratio for its size.",
    fixHint: "Increase text and surface contrast to 4.5:1, or 3:1 for large text."
  },
  check: ({ snapshot }) => {
    const mockups = mockupRoots(snapshot);
    const text = distinctPairs(
      snapshot,
      snapshot.elements.flatMap((el) => {
        if ([el, ...ancestors(snapshot, el)].some((node) => mockups.get(node.index) === "declared")) return [];
        if (!textPainted(snapshot, el)) return [];
        if ([el, ...ancestors(snapshot, el)].some(
          (node) => node.attributes["disabled"] !== void 0 || node.attributes["aria-disabled"] === "true"
        ))
          return [];
        const size = fontSizePx(el);
        if (bareText(el) && size < 9) return [];
        const familyWords = (styleOf(el, "font-family").split(",")[0] ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);
        const namedBold = familyWords.some(
          (w) => ["bold", "semibold", "demibold", "extrabold", "ultrabold", "heavy", "black"].includes(w)
        );
        const weight = namedBold ? Math.max(700, Number.parseFloat(styleOf(el, "font-weight")) || 400) : Number.parseFloat(styleOf(el, "font-weight"));
        const threshold = size >= 24 || size >= 18.66 && weight >= 700 ? 3 : 4.5;
        if (clipsText(el) && el.ownText.trim() !== "") {
          const stops = gradientStops(styleOf(el, "background-image"));
          if (stops.length === 0 || stops.some((s) => s.color.a < 0.999)) return [];
          const ground2 = solidGround(snapshot, el);
          const best = Math.max(...stops.map((s) => contrastRatio(s.color, ground2)));
          return best < threshold ? [
            {
              element: el,
              pair: JSON.stringify([stops, ground2, threshold]),
              message: `Gradient text contrast ${best.toFixed(2)}:1; needs ${threshold}:1`,
              snippet: shortSnippet(el)
            }
          ] : [];
        }
        const ink = textInk(snapshot, el);
        if (!ink) return [];
        const backgrounds = textBackgrounds(snapshot, el);
        if (backgrounds.length === 0) return [];
        const ratios = backgrounds.map((bg) => contrastRatio(blend(ink, bg), bg));
        const ratio = Math.min(...ratios);
        if (ratio === 1 && ![el, ...ancestors(snapshot, el)].some(
          (node) => ["a", "button", "input", "select", "textarea"].includes(node.tag) || ["button", "link"].includes(node.attributes["role"] ?? "")
        ))
          return [];
        const control2 = [el, ...ancestors(snapshot, el)].find(
          (node) => node.tag === "button" || node.attributes["role"] === "button"
        );
        if (ratio === 1 && control2 && control2.children.length > 1 && control2.text.trim() === el.text.trim()) return [];
        const shape = size >= 96 && ink.a < 0.25 ? el.text : [el, ...ancestors(snapshot, el)].some((node) => mockups.get(node.index) === "labelled") ? "decorative" : contrastRole(snapshot, el);
        const gradient = bareText(el) ? ancestors(snapshot, el).find(
          (node) => !clipsText(node) && styleOf(node, "background-image").includes("gradient")
        ) : void 0;
        const ground = backgrounds[ratios.indexOf(ratio)];
        const pair = gradient ? JSON.stringify([ink, gradient.index, shape]) : JSON.stringify([ink, ground, threshold, shape]);
        return ratio < threshold ? [
          {
            element: el,
            pair,
            message: `Text contrast ${ratio.toFixed(2)}:1; needs ${threshold}:1`,
            snippet: shortSnippet(el)
          }
        ] : [];
      })
    );
    return [
      ...text,
      ...snapshot.elements.flatMap(
        (el) => [el, ...ancestors(snapshot, el)].some((node) => mockups.get(node.index) === "declared") ? [] : placeholderContrast(snapshot, el)
      )
    ];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/css-scopes.ts
function cssScopes(text, sass = false) {
  if (sass) return sassScopes(text);
  const scopes = [];
  const stack = [];
  let quote = "";
  let boundary = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "{") {
      if (/[$#@]/.test(text[i - 1] ?? "")) {
        let depth = 1;
        while (++i < text.length && depth > 0) {
          if (text[i] === "{") depth++;
          if (text[i] === "}") depth--;
        }
        if (/^\s*(?:&|@|[.#])/.test(text.slice(i))) {
          const parent = stack.at(-1);
          if (parent) parent.boundary = i;
          else boundary = i;
        }
        i--;
        continue;
      }
      const from = stack.at(-1)?.boundary ?? boundary;
      const raw = text.slice(from, i);
      const selector = raw.trim();
      const at2 = from + raw.length - raw.trimStart().length;
      stack.push({ selector, start: at2, content: i + 1, boundary: i + 1, parent: stack.at(-1)?.content ?? null });
    } else if (ch === "}") {
      const open = stack.pop();
      if (open)
        scopes.push({
          selector: open.selector,
          start: open.start,
          end: i,
          body: text.slice(open.content, i),
          parent: null
        });
      const parent = stack.at(-1);
      if (parent) parent.boundary = i + 1;
      else boundary = i + 1;
    } else if (ch === ";" || ch === "`") {
      const parent = stack.at(-1);
      if (parent) parent.boundary = i + 1;
      else boundary = i + 1;
    }
  }
  const rootBody = text.replace(/\{[\s\S]*\}/g, "");
  if (/^\s*(?:[-\w]+\s*:|\$\{)/.test(text) || /^\s*(?:position|border|padding|color|background)[-\w]*\s*:/.test(rootBody))
    scopes.push({ selector: "&", start: 0, end: text.length, body: text, parent: null });
  const ordered = [];
  for (const scope of scopes.sort((a, b) => a.start - b.start || b.end - a.end)) {
    ordered.push({
      ...scope,
      parent: ordered.filter((p) => p.start <= scope.start && p.end > scope.end).sort((a, b) => b.start - a.start)[0] ?? null
    });
  }
  return ordered;
}
function sassScopes(text) {
  const rows = [...text.matchAll(/^.*$/gm)].map((m) => ({ line: m[0], offset: m.index ?? 0 }));
  const scopes = [];
  for (const [i, row] of rows.entries()) {
    const selector = row.line.trim();
    if (!selector || /^(?:[-\w]+\s*:|\$|\/\/)/.test(selector)) continue;
    const indent = row.line.length - row.line.trimStart().length;
    let end = text.length;
    for (const next of rows.slice(i + 1)) {
      if (next.line.trim() && next.line.length - next.line.trimStart().length <= indent) {
        end = next.offset;
        break;
      }
    }
    const bodyRows = rows.slice(i + 1).filter((r) => r.offset < end && r.line.trim());
    const level = Math.min(...bodyRows.map((r) => r.line.length - r.line.trimStart().length));
    const body = bodyRows.filter((r) => r.line.length - r.line.trimStart().length === level).map((r) => r.line).join("\n");
    scopes.push({ selector, start: row.offset + indent, end, body, parent: null });
  }
  const ordered = [];
  for (const s of scopes)
    ordered.push({
      ...s,
      parent: ordered.filter((p) => p.start < s.start && p.end >= s.end).sort((a, b) => b.start - a.start)[0] ?? null
    });
  return ordered;
}
function declarations(body) {
  const out = /* @__PURE__ */ new Map();
  let quote = "";
  let parens = 0;
  let braces = 0;
  let start = 0;
  const push = (end) => {
    const m = /^\s*["']?([-\w]+)["']?\s*:\s*([\s\S]*)$/.exec(body.slice(start, end));
    if (m?.[1] && m[2] !== void 0) out.set(m[1], m[2].trim().replace(/\s*!important\s*$/i, ""));
  };
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = "";
    } else if (ch === "'" || ch === '"' || ch === "`") quote = ch;
    else if (ch === "(" || ch === "[") parens++;
    else if (ch === ")" || ch === "]") parens--;
    else if (ch === "{") braces++;
    else if (ch === "}") {
      braces--;
      if (braces === 0) start = i + 1;
    } else if ((ch === ";" || ch === "\n" || ch === ",") && parens === 0 && braces === 0) {
      push(i);
      start = i + 1;
    }
  }
  if (start < body.length) push(body.length);
  return out;
}
function selectorHost(scope) {
  if (!scope.parent) return scope.selector;
  const parent = selectorHost(scope.parent);
  if (scope.selector.startsWith("@") || scope.selector.startsWith("+")) return parent;
  return scope.selector.includes("&") ? scope.selector.replace(/&/g, parent) : scope.selector;
}
var cleanSelector = (selector) => selector.replace(/::?(?:before|after)\b/g, "").replace(/:(?:hover|focus|active|visited)(?:-[\w-]+)?/g, "").trim();
function selectorMatches(base, target) {
  return base.split(",").some((part) => {
    const a = cleanSelector(part.trim());
    const b = cleanSelector(target.trim());
    if (/::?(?:before|after)/.test(part) !== /::?(?:before|after)/.test(target)) return false;
    if (a === b) return true;
    const tokens2 = a.match(/\[[^\]]+\]|[.#][\w-]+|^[a-z][\w-]*/g);
    return tokens2 !== null && tokens2.every((token) => b.includes(token)) && !/[ >+~]/.test(a);
  });
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/source-color.ts
var named = {
  black: "#000",
  white: "#fff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  dimgray: "#696969",
  dimgrey: "#696969",
  darkgray: "#a9a9a9",
  darkgrey: "#a9a9a9",
  lightgray: "#d3d3d3",
  lightgrey: "#d3d3d3",
  gainsboro: "#dcdcdc",
  whitesmoke: "#f5f5f5",
  red: "#f00",
  blue: "#00f",
  green: "#008000",
  lime: "#0f0",
  yellow: "#ff0",
  orange: "#ffa500",
  purple: "#800080",
  rebeccapurple: "#663399",
  pink: "#ffc0cb",
  teal: "#008080",
  cyan: "#0ff",
  aqua: "#0ff",
  magenta: "#f0f",
  fuchsia: "#f0f",
  coral: "#ff7f50",
  crimson: "#dc143c",
  navy: "#000080",
  maroon: "#800000",
  olive: "#808000"
};
function authoredColor(value) {
  const text = value.trim().toLowerCase();
  const parsed = parseColor(named[text] ?? text);
  if (parsed) return parsed;
  const match = /^(hsla?|hwb)\((.*)\)$/.exec(text);
  if (!match) return null;
  const parts2 = (match[2] ?? "").replace(/[,/]/g, " ").split(/\s+/).filter(Boolean);
  const hue = Number.parseFloat(parts2[0] ?? "0") / (parts2[0]?.endsWith("turn") ? 1 : parts2[0]?.endsWith("rad") ? 2 * Math.PI : 360);
  const s = Number.parseFloat(parts2[1] ?? "0") / 100;
  const l = Number.parseFloat(parts2[2] ?? "0") / 100;
  const alpha2 = parts2[3];
  const a = alpha2 === void 0 ? 1 : Number.parseFloat(alpha2) / (alpha2.endsWith("%") ? 100 : 1);
  const channel2 = (n) => {
    const k = ((n + hue * 12) % 12 + 12) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  if (match[1] !== "hwb") return { r: channel2(0) * 255, g: channel2(8) * 255, b: channel2(4) * 255, a };
  if (s + l >= 1) return { r: 255 * s / (s + l), g: 255 * s / (s + l), b: 255 * s / (s + l), a };
  const pure = authoredColor(`hsl(${hue * 360} 100% 50%)`);
  return pure ? { r: pure.r * (1 - s - l) + 255 * s, g: pure.g * (1 - s - l) + 255 * s, b: pure.b * (1 - s - l) + 255 * s, a } : null;
}
function authoredColors(value) {
  return [...value.matchAll(/(?:rgba?|hsla?|hwb|color|oklab|oklch)\([^()]*\)|#[0-9a-f]{3,8}\b|\b[a-z]+\b/gi)].flatMap(
    (m) => {
      const color = authoredColor(m[0]);
      return color ? [color] : [];
    }
  );
}
function chromatic(value) {
  const color = authoredColor(value) ?? authoredColors(value)[0];
  if (color) return color.a >= 0.1 && Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b) >= 30;
  return !/\b(?:transparent|currentcolor|black|white|gr[ae]y|silver|gainsboro|whitesmoke)\b|url\(/i.test(value);
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/css-effects.ts
function resolveValues(text) {
  const tokens2 = new Map([...text.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));
  let out = text;
  for (let i = 0; i < 8; i++) {
    const next = out.replace(
      /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g,
      (whole, name, fallback) => tokens2.get(name) ?? fallback ?? whole
    );
    if (out === next) break;
    out = next;
  }
  return out;
}
function darkBackground(text) {
  const resolved = resolveValues(text);
  if (/\bbg-(?:gray|slate|zinc|neutral|stone)-(?:9\d{2}|800)\b/.test(resolved)) return true;
  const dark = (value) => {
    const color = authoredColor(value.trim());
    return color !== null && color.a > 0.5 && luminance(color) < 0.1;
  };
  for (const m of resolved.matchAll(/(?<![-\w])background(?:-color)?\s*:\s*([^;{}]+)/gi)) {
    const value = (m[1] ?? "").trim();
    if (/^(?:#(?:[01][0-9a-f]{5}|2[0-3][0-9a-f]{4}|[01][0-9a-f]{2})\b|rgb\(\s*\d{1,2}\s*,\s*\d{1,2}\s*,\s*\d{1,2}\s*\))/i.test(
      value
    ) && dark(value))
      return true;
  }
  const roots = [
    ...[...resolved.matchAll(/(?:^|[}\s,;>])(?:body|html|:root)\s*(?:,[^{]*)?\{([^}]*)\}/gi)].map((m) => m[1] ?? ""),
    ...[...resolved.matchAll(/<body[^>]*\bstyle\s*=\s*"([^"]*)"/gi)].map((m) => m[1] ?? "")
  ];
  return roots.some(
    (scope) => [...scope.matchAll(/(?<![-\w])background(?:-color)?\s*:\s*([^;{}]+)/gi)].some((m) => dark(m[1] ?? ""))
  );
}
function haloOffsets(text) {
  if (!darkBackground(text)) return [];
  const resolved = resolveValues(text);
  const offsets = [];
  for (const m of resolved.matchAll(/(?<![-\w])background(?:-image)?\s*:\s*([^;{}]+)/gi)) {
    const value = m[1] ?? "";
    if (/url\s*\(/i.test(value)) continue;
    for (const g of value.matchAll(/(?<!repeating-)radial-gradient\(/gi)) {
      let end = (g.index ?? 0) + g[0].length;
      let depth = 1;
      for (; end < value.length && depth > 0; end++) {
        if (value[end] === "(") depth++;
        else if (value[end] === ")") depth--;
      }
      const gradient = value.slice(g.index, end);
      if ([...gradient.matchAll(/(-?[\d.]+)px\b/g)].some((p) => Math.abs(Number(p[1])) <= 24)) continue;
      const colors2 = authoredColors(gradient);
      const first = colors2[0];
      const last = /\btransparent\s*(?:[\d.%\s]*)\)$/.test(gradient) ? { a: 0 } : colors2.at(-1);
      if (!first || !last || first.a < 0.7 || last.a > 0.05 || Math.max(first.r, first.g, first.b) - Math.min(first.r, first.g, first.b) < 24)
        continue;
      offsets.push(m.index ?? 0);
    }
  }
  return offsets;
}
function marqueeSelectors(text) {
  const names = [];
  for (const m of text.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{/g)) {
    let depth = 1;
    let end = (m.index ?? 0) + m[0].length;
    for (; end < text.length && depth > 0; end++) {
      if (text[end] === "{") depth++;
      else if (text[end] === "}") depth--;
    }
    const body = text.slice((m.index ?? 0) + m[0].length, end);
    if (/\btranslate(?:X)?\([^)]*(?:-?100|-?50)%/i.test(body)) names.push(m[1] ?? "");
  }
  const found = /* @__PURE__ */ new Set();
  if (/<marquee\b/i.test(text)) found.add("marquee");
  for (const scope of cssScopes(text)) {
    const d = declarations(scope.body);
    const animation = d.get("animation") ?? "";
    if (!/\binfinite\b/.test(animation + " " + (d.get("animation-iteration-count") ?? ""))) continue;
    for (const name of names)
      if ((animation + " " + (d.get("animation-name") ?? "")).split(/[,\s]+/).includes(name))
        found.add(`${scope.selector} ${name}`);
  }
  return [...found];
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/radial-halo.ts
var radialHalo = {
  meta: {
    id: "radial-halo",
    name: "Radial-gradient background halo",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A saturated radial fade decorates a dark surface with a halo.",
    fixHint: "Ground the section with a solid or subtly shifted background."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (!isRendered(snapshot, el)) return [];
    const body = snapshot.elements.find((node) => node.tag === "body");
    const root = body ? parseColor(styleOf(body, "background-color")) : null;
    if (root && root.a > 0.5 && luminance(root) >= 0.1 && !snapshot.cssText.some(darkBackground)) return [];
    const surface = backdrop(snapshot, el, "none");
    if (!surface || luminance(surface) >= 0.1) return [];
    const styles = [el.style, el.before?.style, el.after?.style].filter((s) => s !== void 0);
    const halo = styles.some(
      (style) => splitLayers(style["background-image"] ?? "").some((layer) => {
        if (!layer.startsWith("radial-gradient(")) return false;
        const stops = gradientStops(layer);
        const first = stops[0];
        const last = stops.at(-1);
        if (!first || !last || stops.some(
          (s) => /(?:^|\s)(-?\d*\.?\d+)px/.test(s.raw) && Math.abs(Number.parseFloat(s.raw.slice(s.raw.lastIndexOf(" ") + 1))) <= 24
        ))
          return false;
        return first.color.a >= 0.7 && spread(first.color) >= 24 && last.color.a <= 0.05 && luminance(first.color) > luminance(surface);
      })
    );
    return halo ? [{ element: el, message: "Chromatic radial halo on a dark surface", snippet: shortSnippet(el) }] : [];
  }).slice(0, 1)
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/radial-spotlight-glow.ts
var radialSpotlightGlow = {
  meta: {
    id: "radial-spotlight-glow",
    name: "Decorative radial spotlight glow",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A translucent radial accent floats behind a section's copy.",
    fixHint: "Remove the floating wash or use a deliberate material surface."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (!isRendered(snapshot, el) || el.rect.width < 240 || el.rect.height < 160) return [];
    const layers = splitLayers(styleOf(el, "background-image"));
    const index = layers.findIndex((layer) => layer.startsWith("radial-gradient("));
    if (index < 0) return [];
    const stops = gradientStops(layers[index] ?? "");
    const last = stops.at(-1);
    const colors2 = stops.filter((s) => s.color.a > 0.05);
    if (!last || last.color.a > 0.05 || colors2.length === 0 || colors2.length > 2 || colors2.some((s) => s.color.a >= 0.45))
      return [];
    const surface = backdrop(snapshot, el, layers.slice(index + 1).join(", "));
    const prominent = colors2.some((s) => {
      const a = s.color.a * effectiveOpacity(snapshot, el);
      return spread(s.color) > 24 && a >= 0.14 && (surface === null || contrastRatio(blend({ ...s.color, a }, surface), surface) >= 1.3);
    });
    if (!prominent) return [];
    const behindText = textElements(snapshot).some((text) => {
      const r = text.rect;
      return r.x < el.rect.x + el.rect.width && r.x + r.width > el.rect.x && r.y < el.rect.y + el.rect.height && r.y + r.height > el.rect.y;
    });
    return behindText ? [{ element: el, message: "A radial spotlight glows behind text", snippet: shortSnippet(el) }] : [];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/index.ts
var COLOR_RULES = [
  lowContrast,
  grayOnColor,
  aiColorPalette,
  creamPalette,
  gradientText,
  darkGlow,
  radialHalo,
  radialSpotlightGlow,
  designSystemColor
];

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/support/text-context.ts
var readingTags = ["p", "li", "td", "th", "dd", "blockquote", "figcaption"];
var lineage = (s, e) => [e, ...ancestors(s, e)];
var className = (e) => e.attributes["class"] ?? "";
var mono = (e) => {
  const first = (styleOf(e, "font-family").split(",")[0] ?? "").trim().replace(/^['"]|['"]$/g, "").toLowerCase();
  return ["courier", "courier new", "consolas", "menlo", "monaco", "andale mono", "lucida console"].includes(first) || first.split(/[^a-z0-9]+/).some((w) => ["mono", "monospace", "monospaced", "sfmono"].includes(w));
};
var letters = (text) => [...text].filter((c) => new RegExp("\\p{L}", "u").test(c));
var cjkChar = (c) => /[\u1100-\u11ff\u3040-\u30ff\u3130-\u318f\u31f0-\u31ff\u3400-\u9fff\ua960-\ud7ff\uf900-\ufaff\uff66-\uff9f\u{20000}-\u{3ffff}]/u.test(
  c
);
var cjk = (text) => {
  const sample = [...text].slice(0, 256);
  const count = sample.filter(cjkChar).length;
  return count > 0 && count * 2 >= sample.filter((c) => new RegExp("\\p{L}", "u").test(c)).length;
};
var caps = (text) => {
  const chars = letters(text);
  return chars.some((c) => c.toUpperCase() !== c.toLowerCase()) && chars.every((c) => new RegExp("\\p{Lu}", "u").test(c));
};
function visibleText(s, e) {
  const box = e.rect.width > 0 && e.rect.height > 0 || e.lineRects.some((r) => r.width > 0 && r.height > 0);
  return box && lineage(s, e).every(
    (n) => n.attributes["hidden"] === void 0 && styleOf(n, "display") !== "none" && styleOf(n, "visibility") !== "collapse" && styleOf(n, "visibility") !== "hidden" && styleOf(n, "content-visibility") !== "hidden" && Number.parseFloat(styleOf(n, "opacity")) <= 0.01 === false && ((n.rect.width <= 0 || n.rect.height <= 0) && ["overflow-x", "overflow-y"].some((p) => ["hidden", "clip"].includes(styleOf(n, p)))) === false && /sr-only|visually-?hidden|screen-?reader|a11y-hidden|hidden-visually/i.test(className(n)) === false && /^(script|style|title|noscript|template|head|meta|link|base|param|source|track|datalist|col|colgroup|area)$/.test(
      n.tag
    ) === false && /inset\(\s*(50%|99|100%)/.test(styleOf(n, "clip-path")) === false
  );
}
function control(s, e) {
  return lineage(s, e).some(
    (n) => ["button", "summary", "label", "select", "textarea"].includes(n.tag) || n.tag === "a" && n.attributes["href"] !== void 0 || /^(button|link|tab|menuitem|menuitemcheckbox|menuitemradio|option|checkbox|radio|switch|treeitem)$/.test(
      n.attributes["role"] ?? ""
    ) || n.attributes["tabindex"] !== void 0 && Number(n.attributes["tabindex"]) >= 0 && n.text.length <= 80
  );
}
function headingText(s, e) {
  for (const n of lineage(s, e)) {
    if (isHeading(n) || n.attributes["role"] === "heading") return true;
    if (readingTags.includes(n.tag)) return false;
  }
  return false;
}
function pitch(s, e) {
  let height = px(styleOf(e, "line-height")) ?? 0;
  if (styleOf(e, "display") === "inline") {
    for (const n of ancestors(s, e)) {
      height = Math.max(height, px(styleOf(n, "line-height")) ?? 0);
      if (["inline", "contents"].includes(styleOf(n, "display")) === false) break;
    }
  }
  return height;
}
var smallprint = (s, e) => lineage(s, e).some(
  (n) => ["small", "footer"].includes(n.tag) || /legal|copyright|disclaimer|small-?print|fine-?print|disclosure|footnote/i.test(className(n))
);
function finePrintExempt(s, e) {
  if (fontSizePx(e) <= 0 || fontSizePx(e) >= 15 || lineage(s, e).some((n) => n.tag === "label" || isHeading(n)) || childrenOf(s, e).some((n) => ["input", "select", "textarea", "button"].includes(n.tag)))
    return false;
  const marked = [];
  for (const n of lineage(s, e).slice(0, 4)) {
    if (["html", "body", "main", "article", "form"].includes(n.tag)) break;
    const words = `${className(n)} ${n.attributes["id"] ?? ""}`.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
    if (/(?:^|[-_\s])(legal|fine-?print|small-?print|disclaimers?|footnotes?|disclosures)(?:$|[-_\s])/.test(words) && /(?:type|text|typography|font|fs)[-_]footnote/.test(words) === false)
      marked.push(n);
  }
  if (marked.length === 0 || marked.some(
    (n) => n.tag === "details" || n.tag === "summary" || n.attributes["aria-expanded"] !== void 0 || childrenOf(s, n).some((c) => c.tag === "summary" || c.attributes["aria-expanded"] !== void 0)
  ))
    return false;
  const outer = marked[marked.length - 1];
  if (outer && outer.text.length >= 2e3 && outer.text.length >= (s.elements.find((n) => n.tag === "body")?.text.length ?? 0) * 0.5 && lineage(s, outer).some((n) => n.tag === "footer" || n.attributes["role"] === "contentinfo") === false)
    return false;
  return true;
}
var codeContext = (s, e) => lineage(s, e).some(
  (n) => ["pre", "code", "kbd", "samp", "var", "svg"].includes(n.tag) || n.attributes["aria-hidden"] === "true" || /terminal|console|code|mock|editor|syntax|diff/i.test(className(n))
);
var uiContext = (s, e) => lineage(s, e).some(
  (n) => ["button", "a", "label", "summary", "pre", "nav", "footer"].includes(n.tag) || n.attributes["aria-hidden"] === "true" || /^(button|link|tab|menuitem|option)$/.test(n.attributes["role"] ?? "") || /badge|caption|chip|code|console|diff|label|meta|mock|pill|preview|tag|terminal|writes/i.test(className(n))
);
function buttonBox(s, e) {
  for (const n of lineage(s, e).slice(0, 3)) {
    if (n !== e && n.text.length > 80) return false;
    if (className(n).toLowerCase().split(/\s+/).some((t) => t === "btn" || t.endsWith("-btn") || t.endsWith("_btn")))
      return true;
  }
  return false;
}
var furnitureClass = (value) => value.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase().split(/[-_\s]+/).some((raw) => {
  const part = raw.replace(/[^\p{L}\p{N}]/gu, "");
  return ["pillar", "pillars", "navy"].includes(part) === false && [
    "meta",
    "label",
    "badge",
    "chip",
    "pill",
    "tag",
    "kicker",
    "eyebrow",
    "breadcrumb",
    "timestamp",
    "category",
    "caption",
    "nav"
  ].some((w) => part.startsWith(w) || part.endsWith(w));
});

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/all-caps-body.ts
var allCapsBody = {
  meta: {
    id: "all-caps-body",
    name: "All-caps body text",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Uppercase sentences lose the word shapes readers use to scan prose.",
    fixHint: "Set running copy in sentence case; keep uppercase for headings and short labels."
  },
  check: ({ snapshot }) => snapshot.elements.filter(
    (e) => visibleText(snapshot, e) && isHeading(e) === false && styleOf(e, "text-transform") === "uppercase" && e.ownText.trim().replace(/\s+/g, " ").length >= 80
  ).map((element) => ({
    element,
    message: "Uppercase on 80 or more characters of body copy",
    snippet: shortSnippet(element)
  }))
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/support/font-family.ts
var overusedFonts = [
  "inter",
  "roboto",
  "open sans",
  "lato",
  "montserrat",
  "arial",
  "helvetica",
  "fraunces",
  "instrument sans",
  "instrument serif",
  "geist",
  "geist sans",
  "geist mono",
  "mona sans",
  "plus jakarta sans",
  "space grotesk",
  "recoleta"
];
var genericFonts = ["serif", "sans-serif", "monospace", "cursive", "fantasy", "inherit", "initial", "unset", "revert"];
var platformFonts = [
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "-apple-system",
  "blinkmacsystemfont",
  "segoe ui"
];
var normalizeFont = (value) => value.trim().replace(/^['"]|['"]$/g, "").replace(/\+/g, " ").replace(/\s+/g, " ").toLowerCase();
var canonicalFont = (value) => {
  const normalized = normalizeFont(value);
  const key = normalized.replace(/[-_ ]/g, "");
  return overusedFonts.find((f) => f.replace(/[-_ ]/g, "") === key) ?? normalized;
};
function primaryFont(stack, skipPlatform = false) {
  if (stack.includes("var(")) return "";
  const families = stack.match(/"[^"]*"|'[^']*'|[^,]+/g) ?? [];
  return families.map(normalizeFont).find(
    (f) => f !== "" && genericFonts.includes(f) === false && (skipPlatform === false || platformFonts.includes(f) === false)
  ) ?? "";
}
function brandDomain(font, url) {
  const host = URL.canParse(url) ? new URL(url).hostname.toLowerCase() : "";
  const domains = font === "roboto" ? [
    "google.com",
    "youtube.com",
    "android.com",
    "chromium.org",
    "chrome.com",
    "web.dev",
    "gstatic.com",
    "firebase.google.com"
  ] : ["geist", "geist sans", "geist mono"].includes(font) ? ["vercel.com", "nextjs.org", "v0.app"] : font === "mona sans" ? ["github.com", "githubnext.com"] : [];
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/design-system-font.ts
var designSystemFont = {
  meta: {
    id: "design-system-font",
    name: "Font outside DESIGN.md",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "A text face is absent from the configured typography tokens.",
    fixHint: "Use a configured font token or add the intentional face to designTokens.fonts."
  },
  check: ({ snapshot, config }) => {
    const allowed = config.designTokens?.fonts?.map(normalizeFont);
    if (allowed === void 0 || allowed.length === 0) return [];
    const seen = /* @__PURE__ */ new Set();
    return snapshot.elements.flatMap((element) => {
      const family = primaryFont(styleOf(element, "font-family"), true);
      if (visibleText(snapshot, element) === false || element.ownText.trim() === "" || family === "" || allowed.includes(family) || seen.has(family))
        return [];
      seen.add(family);
      return [{ element, message: `Font ${family} is outside configured tokens`, snippet: shortSnippet(element) }];
    });
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/design-system-font-size.ts
var designSystemFontSize = {
  meta: {
    id: "design-system-font-size",
    name: "Font size outside DESIGN.md",
    category: "quality",
    severity: "advisory",
    engine: "page",
    description: "A rendered font size is outside the configured type ramp.",
    fixHint: "Use a configured size token or add the intentional step to designTokens.fontSizes."
  },
  check: ({ snapshot, config }) => {
    const allowed = config.designTokens?.fontSizes;
    if (allowed === void 0 || allowed.length === 0) return [];
    const seen = /* @__PURE__ */ new Set();
    return snapshot.elements.flatMap((element) => {
      const size = fontSizePx(element);
      if (visibleText(snapshot, element) === false || element.ownText.trim() === "" || size <= 0 || allowed.some((n) => Math.abs(n - size) <= 0.5) || seen.has(size))
        return [];
      seen.add(size);
      return [{ element, message: `${size}px is outside configured type ramp`, snippet: shortSnippet(element) }];
    });
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/extreme-negative-tracking.ts
var extremeNegativeTracking = {
  meta: {
    id: "extreme-negative-tracking",
    name: "Crushed letter spacing",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "Negative tracking beyond the reading or display threshold damages letter shapes.",
    fixHint: "Keep tracking at or above -0.07em for reading text and -0.09em for display type."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((element) => {
    const size = fontSizePx(element);
    const tracking = (px(styleOf(element, "letter-spacing")) ?? 0) / size;
    if (visibleText(snapshot, element) === false || element.ownText.length <= 10 || element.text.length <= 20 || size <= 0 || tracking >= (size >= 40 ? -0.09 : -0.07) || cjk(element.text))
      return [];
    return [
      { element, message: `Letter spacing ${tracking.toFixed(2)}em at ${size}px`, snippet: shortSnippet(element) }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/support/type-hierarchy.ts
function dominant(role, values) {
  const counts = /* @__PURE__ */ new Map();
  for (const n of values) counts.set(n, (counts.get(n) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const first = ranked[0];
  const second = ranked[1];
  if (first === void 0) return null;
  if (second && first[1] === second[1]) {
    return role === "h1" ? Math.max(...ranked.filter((n) => n[1] === first[1]).map((n) => n[0])) : null;
  }
  if (second && role !== "h1" && role !== "body" && second[1] >= first[1] * 0.75 && second[0] >= first[0] * 1.25)
    return null;
  return first[0];
}
var largestStep = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.reduce((n, v, i) => Math.max(n, v / (sorted[i - 1] ?? v)), 1);
};
function flatHierarchy(samples) {
  const groups = /* @__PURE__ */ new Map();
  for (const s of samples) {
    const values = groups.get(s.role) ?? [];
    values.push(Math.round(s.size * 10) / 10);
    groups.set(s.role, values);
  }
  const roles = [];
  const dropped = [];
  let settled2 = 0;
  for (const [role, values] of groups) {
    const size = dominant(role, values);
    if (size === null) {
      if (role !== "body") dropped.push(...values);
    } else {
      roles.push([role, size]);
      if (role !== "body") settled2 += values.length;
    }
  }
  if (roles.length < 3) return [];
  const h1 = roles.find((r) => r[0] === "h1")?.[1];
  const body = roles.find((r) => r[0] === "body")?.[1];
  if (h1 !== void 0 && body !== void 0 && h1 < body) return [];
  const sizes = roles.map((r) => r[1]);
  if (largestStep(sizes) >= 1.25 || dropped.length > settled2 && dropped.some((n) => largestStep([...sizes, n]) >= 1.25))
    return [];
  return roles;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/flat-type-hierarchy.ts
var flatTypeHierarchy = {
  meta: {
    id: "flat-type-hierarchy",
    name: "Flat type hierarchy",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "Heading and body roles have no adjacent size step of at least 1.25.",
    fixHint: "Add a stronger size step between at least two heading or body roles."
  },
  check: ({ snapshot }) => {
    const sampled = (tag) => /^h[1-6]$/.test(tag) || readingTags.includes(tag);
    const ownChars = (e) => e.ownText.replace(/\s/g, "").length + childrenOf(snapshot, e).filter((n) => sampled(n.tag) === false && visibleText(snapshot, n)).reduce((count, n) => count + ownChars(n), 0);
    const samples = snapshot.elements.filter(
      (e) => sampled(e.tag) && e.text.trim() !== "" && visibleText(snapshot, e) && fontSizePx(e) >= 8 && fontSizePx(e) < 200 && (isHeading(e) || [1, 2].includes(ownChars(e)) === false)
    ).map((e) => ({
      role: isHeading(e) ? e.tag : "body",
      size: fontSizePx(e),
      weight: Number.parseFloat(e.style["font-weight"] ?? "400")
    }));
    const roles = flatHierarchy(samples);
    if (roles.length === 0) return [];
    return [
      {
        element: null,
        message: `Flat role sizes: ${roles.map(([r, size]) => `${r} ${size}px`).join(", ")}`,
        snippet: "All adjacent type steps are below 1.25"
      }
    ];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/italic-serif-display.ts
var serifNames = [
  "fraunces",
  "recoleta",
  "newsreader",
  "playfair display",
  "playfair",
  "cormorant",
  "cormorant garamond",
  "garamond",
  "eb garamond",
  "tiempos",
  "tiempos headline",
  "tiempos text",
  "lora",
  "vollkorn",
  "spectral",
  "source serif pro",
  "source serif 4",
  "source serif",
  "ibm plex serif",
  "merriweather",
  "libre caslon",
  "libre baskerville",
  "baskerville",
  "georgia",
  "times new roman",
  "times",
  "dm serif display",
  "dm serif text",
  "instrument serif",
  "gt sectra",
  "ogg",
  "canela",
  "freight display",
  "freight text"
];
var italicSerifDisplay = {
  meta: {
    id: "italic-serif-display",
    name: "Italic serif display headline",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "An italic serif at hero scale repeats a common landing-page treatment.",
    fixHint: "Use roman type or a non-serif display face unless the brief calls for editorial typography."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((element) => {
    if (["h1", "h2"].includes(element.tag) === false || visibleText(snapshot, element) === false) return [];
    const italic = [element, ...descendants(snapshot, element)].some((n) => {
      const families = styleOf(n, "font-family").toLowerCase().split(",").map((f) => f.trim().replace(/^['"]|['"]$/g, ""));
      const primary = primaryFont(styleOf(n, "font-family"), true);
      return visibleText(snapshot, n) && n.ownText.trim() !== "" && styleOf(n, "font-style") === "italic" && fontSizePx(n) >= 48 && primary !== "" && (serifNames.includes(primary) || families.includes("serif"));
    });
    return italic ? [{ element, message: "Italic serif heading at 48px or larger", snippet: shortSnippet(element) }] : [];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/support/text-lines.ts
function phrasingNodes(s, e) {
  const nodes = [];
  const walk = (n) => {
    if (visibleText(s, n) === false) return;
    nodes.push(n);
    for (const c of childrenOf(s, n)) {
      if (["inline", "contents"].includes(styleOf(c, "display")) || ["br", "wbr"].includes(c.tag)) walk(c);
    }
  };
  walk(e);
  return nodes;
}
function mergedLines(nodes) {
  const lines = [];
  for (const r of nodes.flatMap((n) => n.lineRects).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const match = lines.find((l) => Math.abs(l.y - r.y) <= Math.max(2, Math.min(l.height, r.height) * 0.5));
    if (match) {
      const i = lines.indexOf(match);
      const x = Math.min(match.x, r.x);
      const y = Math.min(match.y, r.y);
      lines[i] = {
        x,
        y,
        width: Math.max(match.x + match.width, r.x + r.width) - x,
        height: Math.max(match.y + match.height, r.y + r.height) - y
      };
    } else lines.push(r);
  }
  return lines;
}
function renderedCharacters(nodes) {
  return nodes.reduce(
    (n, e) => n + [...e.ownText.normalize("NFC")].filter((c) => /[\p{M}\u200b-\u200f\u202a-\u202e\u2060-\u206f]/u.test(c) === false).length,
    0
  );
}
function shownLines(s, e, lineHeight2) {
  const lines = mergedLines(phrasingNodes(s, e));
  const top = lines[0]?.y;
  if (top === void 0 || lineHeight2 <= 0) return 0;
  const bottom2 = Math.max(...lines.map((r) => r.y + r.height));
  return Math.max(1, Math.round((bottom2 - top - (px(styleOf(e, "font-size")) ?? 16)) / lineHeight2) + 1);
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/justified-text.ts
var justifiedText = {
  meta: {
    id: "justified-text",
    name: "Justified text",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Narrow justified columns without automatic hyphenation stretch word spaces into gaps.",
    fixHint: "Align text left, widen the column, or enable hyphens: auto."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((element) => {
    if (visibleText(snapshot, element) === false || element.ownText.length <= 10 || styleOf(element, "text-align") !== "justify" || styleOf(element, "hyphens") === "auto")
      return [];
    let block = element;
    if (styleOf(element, "display") === "inline") {
      const ancestor = [...ancestors(snapshot, element)].find(
        (n) => ["inline", "contents"].includes(styleOf(n, "display")) === false
      );
      if (ancestor === void 0 || ancestor.ownText.length > 10) return [];
      block = ancestor;
    }
    const size = fontSizePx(element);
    if (size <= 0 || block.rect.width <= 0 || block.rect.width / (size * 0.5) > 45) return [];
    const lines = mergedLines(phrasingNodes(snapshot, block));
    const first = lines[0];
    if (first && Math.max(...lines.map((l) => l.y + l.height)) - first.y < (px(styleOf(block, "line-height")) ?? size * 1.2) + size * 0.75)
      return [];
    const chars = letters([...element.ownText].slice(0, 400).join(""));
    const exempt = chars.filter(
      (c) => /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\u0e00-\u0e7f\u1100-\u11ff\u2e80-\u9fff\ua960-\ud7ff\uf900-\ufaff\ufb50-\ufdff\ufe70-\ufeff\uff66-\uff9f\u{20000}-\u{3134f}]/u.test(
        c
      )
    ).length;
    if (exempt * 2 > chars.length) return [];
    return [
      { element, message: "Narrow justified text without automatic hyphenation", snippet: shortSnippet(element) }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/line-length.ts
var lineLength = {
  meta: {
    id: "line-length",
    name: "Line length too long",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Multiple rendered lines longer than 80 characters make return sweeps difficult.",
    fixHint: "Constrain reading copy to a max-width around 65ch to 75ch."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((element) => {
    if (visibleText(snapshot, element) === false || finePrintExempt(snapshot, element)) return [];
    const generic = ["div", "section", "article", "aside", "main"].includes(element.tag) && element.ownText.length > 10 && fontSizePx(element) < 24 && ["block", "flow-root"].includes(styleOf(element, "display")) && styleOf(element, "white-space").startsWith("pre") === false && control(snapshot, element) === false && childrenOf(snapshot, element).every(
      (n) => ["inline", "contents"].includes(styleOf(n, "display")) || ["br", "wbr"].includes(n.tag)
    );
    if (readingTags.includes(element.tag) === false && generic === false) return [];
    const nodes = phrasingNodes(snapshot, element);
    const count = renderedCharacters(nodes);
    if (count <= 80) return [];
    const lines = mergedLines(nodes);
    const total = lines.reduce((n, l) => n + l.width, 0);
    if (total <= 0 || lines.filter((l) => count * l.width / total > 85).length < 2) return [];
    return [
      {
        element,
        message: `Rendered lines exceed 80 characters (${Math.round(count * Math.max(...lines.map((l) => l.width)) / total)} at widest)`,
        snippet: shortSnippet(element)
      }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/oversized-h1.ts
var oversizedH1 = {
  meta: {
    id: "oversized-h1",
    name: "Oversized hero headline",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A sentence-length display headline consumes too much of the first screen.",
    fixHint: "Shorten the headline or reduce its font size so supporting content fits above the fold."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((element) => {
    if (element.tag !== "h1" || visibleText(snapshot, element) === false || fontSizePx(element) < 72 || element.rect.y >= snapshot.viewport.height)
      return [];
    const text = [element, ...descendants(snapshot, element)].filter((e) => visibleText(snapshot, e)).map((e) => e.ownText).join(" ").trim().replace(/\s+/g, " ");
    const height = element.rect.height / snapshot.viewport.height;
    const area = element.rect.width * element.rect.height / (snapshot.viewport.width * snapshot.viewport.height);
    if (text.length < 40 || height < 0.28 && area < 0.25) return [];
    return [
      {
        element,
        message: `Long display headline occupies ${Math.round(height * 100)}% of viewport height`,
        snippet: shortSnippet(element)
      }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/overused-font.ts
var overusedFont = {
  meta: {
    id: "overused-font",
    name: "Overused font",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "The page's dominant face comes from a frequently repeated set of interface fonts.",
    fixHint: "Choose a face suited to the project, or list the intentional choice in allowFonts."
  },
  check: ({ snapshot, config }) => {
    const usage = /* @__PURE__ */ new Map();
    let total = 0;
    let chars = 0;
    let letterCount = 0;
    let cjkCount = 0;
    for (const e of snapshot.elements) {
      if ([
        "p",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "li",
        "td",
        "th",
        "dd",
        "blockquote",
        "figcaption",
        "a",
        "button",
        "label",
        "span"
      ].includes(e.tag) === false || e.ownText.trim() === "" || lineage(snapshot, e).some((n) => /impeccable-(overlay|label|banner|tooltip)/.test(n.attributes["class"] ?? "")))
        continue;
      const font2 = canonicalFont(primaryFont(styleOf(e, "font-family")));
      if (font2 === "") continue;
      const hasBox = lineage(snapshot, e).every(
        (n) => n.attributes["hidden"] === void 0 && styleOf(n, "display") !== "none" && ["hidden", "collapse"].includes(styleOf(n, "visibility")) === false && styleOf(n, "content-visibility") !== "hidden"
      );
      const weight = hasBox ? [...e.ownText].length : 0;
      const alphabet = hasBox ? letters(e.ownText) : [];
      const cjkLetters = alphabet.filter(cjkChar).length;
      const value2 = usage.get(font2) ?? { count: 0, chars: 0, latin: 0 };
      usage.set(font2, {
        count: value2.count + 1,
        chars: value2.chars + weight,
        latin: value2.latin + alphabet.length - cjkLetters
      });
      total++;
      chars += weight;
      letterCount += alphabet.length;
      cjkCount += cjkLetters;
    }
    const ranked = [...usage].sort((a, b) => b[1].count - a[1].count);
    const top = ranked[0];
    if (total < 20 || top === void 0 || ranked[1]?.[1].count === top[1].count) return [];
    const [font, value] = top;
    if (overusedFonts.includes(font) === false || config.allowFonts?.some((f) => canonicalFont(f) === font) || brandDomain(font, snapshot.url) || chars > 0 && value.chars / chars < 0.05 || cjkCount * 2 > letterCount && value.latin / letterCount < 0.05)
      return [];
    return [
      {
        element: null,
        message: `Primary font: ${font} (${Math.round(value.count / total * 100)}% of text)`,
        snippet: font
      }
    ];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/support/flex-runs.ts
var WIDE = /[\u1100-\u115f\u2e80-\u303f\u3040-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|[\u{20000}-\u{3ffff}]/u;
var advanceBoundEm = (c) => WIDE.test(c) ? 1.05 : c !== c.toLowerCase() && c === c.toUpperCase() ? 0.8 : 0.7;
function itemsEachFitOneLine(element, fontSize) {
  if (!["flex", "inline-flex"].includes(styleOf(element, "display"))) return false;
  if (!styleOf(element, "flex-wrap").startsWith("wrap")) return false;
  if (element.textRuns.length < 2) return false;
  const content = element.scroll.clientWidth - Math.max(0, px(styleOf(element, "padding-left")) ?? 0) - Math.max(0, px(styleOf(element, "padding-right")) ?? 0);
  if (!(Number.isFinite(content) && content > 0 && fontSize > 0)) return false;
  return element.textRuns.every((run) => [...run].reduce((w, c) => w + advanceBoundEm(c), 0) * fontSize < content);
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/tight-leading.ts
var tightLeading = {
  meta: {
    id: "tight-leading",
    name: "Tight line height",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Multiline reading copy with line height below 1.3 crowds adjacent lines.",
    fixHint: "Use line height around 1.5 to 1.7 for body copy."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((element) => {
    const size = fontSizePx(element);
    const height = pitch(snapshot, element);
    const ratio = Math.round(height / size * 100) / 100;
    if (visibleText(snapshot, element) === false || element.ownText.length <= 10 || element.text.length <= 50 || size <= 0 || size >= 24 || height <= 0 || ratio >= 1.3 || headingText(snapshot, element))
      return [];
    const lines = mergedLines(phrasingNodes(snapshot, element));
    const top = lines[0]?.y;
    if (top === void 0) return [];
    const bottom2 = Math.max(...lines.map((l) => l.y + l.height));
    if (bottom2 - top < height * 1.5) return [];
    let count = shownLines(snapshot, element, height);
    let clamped = false;
    for (const n of lineage(snapshot, element).slice(0, 4)) {
      const display = styleOf(n, "display");
      const clamp = Number.parseFloat(styleOf(n, "-webkit-line-clamp"));
      if (["-webkit-box", "-webkit-inline-box"].includes(display) || ["flow-root", "inline-block"].includes(display) && clamp > 0)
        clamped = true;
      if (["hidden", "clip"].includes(styleOf(n, "overflow-y"))) {
        count = Math.min(count, Math.max(1, Math.round((n.rect.y + n.rect.height - top) / height)));
        break;
      }
    }
    const weight = Number.parseFloat(styleOf(element, "font-weight"));
    if (weight >= 600 && (clamped || count <= 2)) return [];
    if (size >= 20 && ratio >= 1.15 && count <= 3) return [];
    if (ratio >= 1 && (styleOf(element, "text-transform") === "uppercase" && count <= 3 || element.text.length < 80 && caps(element.text)))
      return [];
    const ws = styleOf(element, "white-space");
    if (mono(element) && (ws.startsWith("pre") && ws !== "pre-line" || ws === "break-spaces") && (lineage(snapshot, element).some((n) => ["pre", "code", "samp"].includes(n.tag)) || /[\u2500-\u257f]/.test(element.ownText)))
      return [];
    if (itemsEachFitOneLine(element, size)) return [];
    return [
      { element, message: `Line height ${(height / size).toFixed(2)}x below 1.3`, snippet: shortSnippet(element) }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/support/svg-size.ts
var uniformScale = (value) => {
  if (value === "" || value === "none") return 1;
  if (/skew|matrix3d|rotate[XY]|perspective/i.test(value)) return null;
  const matrix = /^matrix\(([^)]+)\)$/.exec(value);
  if (matrix?.[1]) {
    const [a, b, c, d] = matrix[1].split(/[\s,]+/).map(Number);
    if (a === void 0 || b === void 0 || c === void 0 || d === void 0) return null;
    const x = Math.hypot(a, b);
    const y = Math.hypot(c, d);
    return Math.abs(x - y) < 1e-3 && Math.abs(a * c + b * d) < 1e-3 ? x : null;
  }
  let scale = 1;
  for (const match of value.matchAll(/scale\(([^)]+)\)/g)) {
    const [x, y] = (match[1] ?? "").split(/[\s,]+/).map(Number);
    if (x === void 0 || y !== void 0 && Math.abs(x - y) > 1e-3) return null;
    scale *= Math.abs(x);
  }
  return scale;
};
function drawnFontSize(s, e) {
  const size = fontSizePx(e);
  if (["text", "tspan", "textpath"].includes(e.tag) === false) return size;
  const chain2 = [e, ...ancestors(s, e)];
  const svg = chain2.find((n) => n.tag === "svg");
  if (svg === void 0) return size;
  const box = (svg.attributes["viewBox"] ?? svg.attributes["viewbox"] ?? "").trim().split(/[\s,]+/).map(Number);
  const vw = box[2];
  const vh = box[3];
  if (box.length !== 4 || vw === void 0 || vh === void 0 || vw <= 0 || vh <= 0) return size;
  let inner = 1;
  for (const n of chain2) {
    if (n === svg) break;
    const computed = styleOf(n, "transform");
    const scale2 = uniformScale(computed === "" || computed === "none" ? n.attributes["transform"] ?? "" : computed);
    if (scale2 === null) return size;
    inner *= scale2;
  }
  const content = (axis, sides2) => {
    const drawn = svg.rect[axis];
    const inset = sides2.reduce((n, p) => n + (px(styleOf(svg, p)) ?? 0), 0);
    if (inset <= 0) return drawn;
    const css = px(styleOf(svg, axis)) ?? 0;
    if (Math.abs(css + inset - drawn) <= 1) return css;
    if (Math.abs(css - drawn) <= 1) return css - inset;
    return null;
  };
  const w = content("width", ["padding-left", "padding-right", "border-left-width", "border-right-width"]);
  const h = content("height", ["padding-top", "padding-bottom", "border-top-width", "border-bottom-width"]);
  if (w === null || h === null || w <= 0 || h <= 0) return size;
  const aspect = svg.attributes["preserveAspectRatio"] ?? svg.attributes["preserveaspectratio"] ?? "";
  const scale = aspect.includes("none") ? h / vh : aspect.includes("slice") ? Math.max(w / vw, h / vh) : Math.min(w / vw, h / vh);
  return size * scale * inner;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/support/drawn-enlargement.ts
function rotation(value) {
  if (value === "" || value === "none") return 0;
  const parts2 = value.toLowerCase().trim().split(/\s+/);
  const angle = parts2.length === 1 ? parts2[0] : parts2.length === 2 && parts2[0] === "z" ? parts2[1] : parts2.length === 4 && Number(parts2[0]) === 0 && Number(parts2[1]) === 0 && Number(parts2[2]) > 0 ? parts2[3] : void 0;
  const match = /^([-+]?[\d.]+)(deg|grad|rad|turn)$/.exec(angle ?? "");
  if (!match) return null;
  const factor = match[2] === "deg" ? Math.PI / 180 : match[2] === "grad" ? Math.PI / 200 : match[2] === "turn" ? Math.PI * 2 : 1;
  const turn = Number(match[1]) * factor;
  return Number.isFinite(turn) ? turn : null;
}
function drawnEnlargement(s, e) {
  const chain2 = [e, ...ancestors(s, e)];
  if (chain2.length > 64 || chain2.some((n) => n.style["scale"] === void 0 || n.style["rotate"] === void 0))
    return null;
  let a = 1, b = 0, c = 0, d = 1;
  const multiply = (x, y, z2, w) => {
    const nextA = x * a + z2 * b, nextB = y * a + w * b;
    const nextC = x * c + z2 * d, nextD = y * c + w * d;
    a = nextA;
    b = nextB;
    c = nextC;
    d = nextD;
  };
  for (const n of chain2) {
    const transform = styleOf(n, "transform");
    if (transform !== "" && transform !== "none") {
      const matrix = /^matrix\(([^)]+)\)$/.exec(transform);
      if (!matrix) return null;
      const values = (matrix[1] ?? "").split(",").map(Number);
      const [x, y, z2, w] = values;
      if (values.length !== 6 || x === void 0 || y === void 0 || z2 === void 0 || w === void 0 || !values.every(Number.isFinite))
        return null;
      multiply(x, y, z2, w);
    }
    const scale2 = styleOf(n, "scale");
    if (scale2 !== "" && scale2 !== "none") {
      const values = scale2.trim().split(/\s+/).map((v) => v.endsWith("%") ? Number(v.slice(0, -1)) / 100 : Number(v));
      const x = values[0], y = values[1] ?? x;
      if (values.length > 3 || x === void 0 || y === void 0 || !values.every(Number.isFinite)) return null;
      multiply(x, 0, 0, y);
    }
    const angle = rotation(styleOf(n, "rotate"));
    if (angle === null) return null;
    multiply(Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle));
  }
  const scale = Math.min(Math.hypot(a, b), Math.hypot(c, d));
  return Number.isFinite(scale) && scale > 1.05 ? scale : 1;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/support/appearance.ts
var sides = ["top", "right", "bottom", "left"];
var corners = ["top-left", "top-right", "bottom-right", "bottom-left"];
var borderSafe = /* @__PURE__ */ new Set([
  "blockquote",
  "nav",
  "a",
  "input",
  "textarea",
  "select",
  "pre",
  "code",
  "span",
  "th",
  "td",
  "tr",
  "li",
  "button",
  "hr",
  "html",
  "head",
  "body",
  "script",
  "style",
  "link",
  "meta",
  "title",
  "br",
  "img",
  "svg",
  "path",
  "circle",
  "rect",
  "line",
  "polyline",
  "polygon",
  "g",
  "defs",
  "use"
]);
var length2 = (value) => px(value) ?? (value.trim() === "0" ? 0 : Number.NaN);
var chroma = (value, floor = 30) => {
  const c = parseColor(value);
  return c !== null && c.a >= 0.1 && Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) >= floor;
};
function borderAccent(value) {
  const fn = /^(oklch|oklab|lch|lab|hsl|hsla|hwb)\(([^)]*)\)$/i.exec(value);
  if (!fn) return chroma(value);
  const parts2 = (fn[2] ?? "").split("/")[0]?.replace(/,/g, " ").trim().split(/\s+/) ?? [];
  const n = (i, full) => Number.parseFloat(parts2[i] ?? "0") * ((parts2[i] ?? "").endsWith("%") ? full / 100 : 1);
  const name = fn[1]?.toLowerCase();
  if (name === "oklch") return n(1, 0.4) >= 0.02;
  if (name === "lch") return n(1, 150) >= 3;
  if (name === "oklab") return Math.hypot(n(1, 0.4), n(2, 0.4)) >= 0.02;
  if (name === "lab") return Math.hypot(n(1, 125), n(2, 125)) >= 3;
  if (name === "hwb") return 1 - Math.min(100, n(1, 100) + n(2, 100)) / 100 >= 0.1;
  return n(1, 100) >= 10;
}
var radius = (el, corner) => {
  const parts2 = styleOf(el, "border-" + corner + "-radius").split(/\s+/);
  const values = parts2.map(
    (v) => v.endsWith("%") ? Number.parseFloat(v) * Math.min(el.rect.width, el.rect.height) / 100 : length2(v)
  );
  return Math.min(...values);
};
var radii = (el) => corners.map((c) => radius(el, c));
var roundedAway = (el, side) => {
  const far = [
    [2, 3],
    [0, 3],
    [0, 1],
    [1, 2]
  ][side] ?? [];
  const values = radii(el);
  return far.every((i) => (values[i] ?? 0) >= 4);
};
var visible = (s, e) => isRendered(s, e) && [e, ...ancestors(s, e)].every(
  (a) => styleOf(a, "display") !== "none" && styleOf(a, "visibility") !== "hidden" && a.attributes["hidden"] === void 0
);
var context = (s, e, predicate) => [e, ...ancestors(s, e)].some(predicate);
var selected = (e) => e.attributes["aria-selected"] === "true" || e.attributes["aria-current"] !== void 0 && e.attributes["aria-current"] !== "false" || /^(selected|active|checked|current)$/i.test(e.attributes["data-state"] ?? e.attributes["data-status"] ?? "") || /(?:^|[\s_-])(?:selected|current|checked|active)(?:$|[\s_-])/.test(e.attributes["class"] ?? "");
var showsOver = (paint, surface) => {
  const over = blend(paint, surface);
  return Math.max(Math.abs(over.r - surface.r), Math.abs(over.g - surface.g), Math.abs(over.b - surface.b)) >= 8;
};
function splitTop(value, separator = /,/) {
  let depth = 0, start = 0;
  const parts2 = [];
  for (let i = 0; i < value.length; i++) {
    const c = value[i] ?? "";
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (depth === 0 && separator.test(c)) {
      parts2.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts2.push(value.slice(start).trim());
  return parts2.filter(Boolean);
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/support/keyframes.ts
function keyframeSteps(s, name) {
  const frames = [];
  let found = false;
  for (const css of s.cssText) {
    const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of text.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{/g)) {
      if (m[1] !== name) continue;
      found = true;
      let end = (m.index ?? 0) + m[0].length, depth = 1;
      const start = end;
      while (end < text.length && depth > 0) {
        if (text[end] === "{") depth++;
        if (text[end] === "}") depth--;
        end++;
      }
      for (const step of text.slice(start, end - 1).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const entries = (step[2] ?? "").split(";").flatMap((d) => {
          const i = d.indexOf(":");
          return i < 0 ? [] : [[d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim()]];
        });
        frames.push({ key: (step[1] ?? "").trim(), declarations: Object.fromEntries(entries) });
      }
    }
  }
  return found ? frames : null;
}
function keyframes(s, name) {
  return keyframeSteps(s, name)?.map((step) => step.declarations) ?? null;
}
function infiniteNames(style) {
  const iterations = splitTop(style["animation-iteration-count"] ?? "");
  return splitTop(style["animation-name"] ?? "").filter(
    (n, i) => n !== "none" && iterations[i % iterations.length] === "infinite"
  );
}
function onlyUnitPulse(frames) {
  return frames.length > 0 && frames.every(
    (f) => Object.entries(f).every(([p, v]) => {
      if (p === "opacity") return true;
      if (p === "animation-timing-function") return !/linear\(|var\(/.test(v) && !overshoot(v);
      if (p !== "scale" && p !== "transform") return false;
      if (v === "none") return true;
      const rest = p === "scale" ? v : v.replace(/scale(?:[XYZ]|3d)?\(([^)]*)\)/gi, "$1");
      return /^[\s,0-9.+-]+$/.test(rest) && rest.split(/[\s,]+/).filter(Boolean).every((n) => Number(n) >= 0 && Number(n) <= 1);
    })
  );
}
var overshoot = (v) => [...v.matchAll(/cubic-bezier\(\s*([\d.+-]+)\s*,\s*([\d.+-]+)\s*,\s*([\d.+-]+)\s*,\s*([\d.+-]+)\s*\)/g)].some(
  (m) => [Number(m[2]), Number(m[4])].some((y) => y < -0.1 || y > 1.1)
);
var scalar = (v) => /^[-+]?(?:\d*\.)?\d+(?:px)?$/.test(v) ? Number.parseFloat(v) : null;
var differs = (a, b) => {
  if (a === void 0 || b === void 0) return false;
  const x = scalar(a), y = scalar(b);
  return x !== null && y !== null ? Math.abs(x - y) >= 4 : a.replace(/\s/g, "") !== b.replace(/\s/g, "");
};
function translation(f) {
  const t = f["transform"];
  if (t === void 0 && f["translate"] === void 0) return null;
  if (t?.includes("matrix")) return [];
  const axes = ["0", "0", "0"];
  for (const m of (t ?? "").matchAll(/translate([XYZ]|3d)?\(([^)]*)\)/gi)) {
    const suffix = m[1]?.toLowerCase(), args = (m[2] ?? "").split(/,\s*/).map((x) => x.trim());
    if (suffix === "x" || suffix === "y" || suffix === "z")
      axes[suffix === "x" ? 0 : suffix === "y" ? 1 : 2] = args[0] ?? "0";
    else
      args.forEach((v, i) => {
        axes[i] = v;
      });
  }
  if (f["translate"])
    f["translate"].split(/\s+/).forEach((v, i) => {
      axes[i] = v;
    });
  return axes;
}
function dotPulse(frames) {
  const declarations2 = frames.flatMap((f) => Object.entries(f));
  const scales = declarations2.filter(([p]) => p === "transform").flatMap(([, v]) => [...v.matchAll(/scale([XY]|3d)?\(/gi)].map((m) => m[1] ?? "both"));
  const oneAxis = scales.length > 0 && new Set(scales).size === 1 && ["X", "Y", "x", "y"].includes(scales[0] ?? "") && !declarations2.some(([p]) => p === "scale");
  const signal = declarations2.some(
    ([p, v]) => p === "opacity" || p === "box-shadow" || p === "scale" || p === "transform" && /scale/i.test(v) && !oneAxis
  );
  if (!signal) return false;
  const translations = frames.map(translation).filter((t) => t !== null);
  for (const a of translations)
    for (const b of translations)
      for (let i = 0; i < 3; i++) {
        const x = a[i] ?? "0", y = b[i] ?? "0";
        if (!x.includes("%") && !y.includes("%") && differs(x, y)) return false;
      }
  const sizes = frames.filter((f) => f["height"] !== void 0);
  if (sizes.some((f) => f["height"] !== sizes[0]?.["height"]) && sizes.every((f) => f["width"] === sizes[0]?.["width"]))
    return false;
  const pairs = [
    ["left", "right"],
    ["top", "bottom"],
    ["inset-inline-start", "inset-inline-end"],
    ["inset-block-start", "inset-block-end"],
    ["margin-left", "margin-right"],
    ["margin-top", "margin-bottom"],
    ["margin-inline-start", "margin-inline-end"],
    ["margin-block-start", "margin-block-end"]
  ];
  for (const a of frames)
    for (const b of frames) {
      if (differs(a["width"], b["width"]) || differs(a["height"], b["height"])) continue;
      for (const [x = "", y = ""] of pairs) if (differs(a[x], b[x]) !== differs(a[y], b[y])) return false;
    }
  return true;
}
var toggles = (frames) => frames.some((f) => Number(f["opacity"] ?? 1) <= 0.15 || f["visibility"] === "hidden") && frames.every((f) => Object.keys(f).every((p) => ["opacity", "visibility", "animation-timing-function"].includes(p)));

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/support/fading-text.ts
var seconds = (value) => {
  const match = /^([-+]?(?:\d*\.)?\d+)(ms|s)$/.exec(value);
  return match ? Number(match[1]) / (match[2] === "ms" ? 1e3 : 1) : Number.NaN;
};
function fadesOutForGood(s, e) {
  if (!e.motion.includes("opacity")) return false;
  const names = styleOf(e, "animation-name").split(",").map((n) => n.trim());
  const entries = [];
  for (const [index, name] of names.entries()) {
    if (name === "" || name === "none") continue;
    const steps = keyframeSteps(s, name);
    if (steps === null) return false;
    if (steps.some((step) => step.declarations["opacity"] !== void 0)) entries.push({ index, steps });
  }
  const entry = entries[0];
  if (entries.length !== 1 || !entry) return false;
  const value = (property) => {
    const list2 = styleOf(e, "animation-" + property).split(",").map((v) => v.trim().toLowerCase());
    return list2[entry.index % list2.length] ?? "";
  };
  if (value("play-state") !== "running" || !["forwards", "both"].includes(value("fill-mode")) || !["", "auto"].includes(value("timeline")) || value("composition") !== "replace")
    return false;
  const count = Number(value("iteration-count")), duration = seconds(value("duration")), delay = seconds(value("delay"));
  if (!Number.isInteger(count) || count < 1 || !(duration > 0) || !(Math.max(0, delay) + duration * count <= 60))
    return false;
  const direction = value("direction");
  if (!["normal", "reverse", "alternate", "alternate-reverse"].includes(direction)) return false;
  const last = direction === "normal" || direction === "alternate" && count % 2 === 1 || direction === "alternate-reverse" && count % 2 === 0;
  let opacity3;
  for (const step of entry.steps) {
    const endpoint = step.key.split(",").some((key) => {
      const trimmed = key.trim().toLowerCase();
      const offset = trimmed === "from" ? 0 : trimmed === "to" ? 1 : trimmed.endsWith("%") ? Number(trimmed.slice(0, -1)) / 100 : Number.NaN;
      return Math.abs(offset - (last ? 1 : 0)) < 1e-9;
    });
    const raw = step.declarations["opacity"];
    if (!endpoint || raw === void 0) continue;
    const number = raw.endsWith("%") ? Number(raw.slice(0, -1)) / 100 : Number(raw);
    if (Number.isFinite(number)) opacity3 = number;
  }
  return opacity3 !== void 0 && opacity3 <= 0.02;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/support/painted-text.ts
var squash2 = (text) => text.replace(/\s/g, "");
var hidden2 = (e) => e.attributes["inert"] !== void 0 || e.attributes["aria-hidden"] === "true";
var classes = (e) => (e.attributes["class"] ?? "").split(/\s+/).filter(Boolean);
var shown = (s, e) => [e, ...ancestors(s, e)].every((n) => styleOf(n, "display") !== "none") && styleOf(e, "visibility") !== "hidden" && e.rect.width > 0 && e.rect.height > 0;
var dialog2 = (e) => e.attributes["aria-modal"] === "true" || ["dialog", "alertdialog"].includes(e.attributes["role"] ?? "") || e.tag === "dialog" && e.attributes["open"] !== void 0;
var source = (e) => ["script", "style", "noscript", "template"].includes(e.tag);
var structuralTags = [
  "html",
  "body",
  "main",
  "header",
  "footer",
  "nav",
  "aside",
  "section",
  "article",
  "form",
  "dialog",
  "li",
  "tr",
  "td",
  "th",
  "tbody",
  "thead",
  "table",
  "details",
  "summary"
];
var textHosts = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "a",
  "button",
  "label",
  "summary",
  "legend",
  "caption",
  "figcaption",
  "blockquote",
  "q"
];
var parkedParts = new Set(
  "clone clones cloned copy duplicate dup carousel embla flicking glide keen slick slide slider slides splide swiper marquee ticker menu submenu dropdown popup popover modal drawer dialog tooltip toast offcanvas overlay nav navbar navigation panel tab tabpanel accordion collapse collapsible intro splash loader preloader loading banner cookie cookies consent sidebar sidenav toc".split(" ")
);
function declaredMockup(s, e) {
  return [e, ...ancestors(s, e)].some((root) => {
    if (!hidden2(root) || root.rect.width < 120 || root.rect.height < 80 || structuralTags.includes(root.tag) || ["fixed", "sticky"].includes(styleOf(root, "position")) || root.attributes["aria-modal"] !== void 0 || root.attributes["data-aria-hidden"] !== void 0 || (root.attributes["role"] ?? "").split(/\s+/).some((r) => r !== "" && !["presentation", "none", "img", "figure", "group"].includes(r)) || [...ancestors(s, root)].some((n) => textHosts.includes(n.tag)))
      return false;
    const parts2 = `${classes(root).join(" ")} ${root.attributes["id"] ?? ""}`.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase().split(/[\s_-]+/);
    if (parts2.some((p) => parkedParts.has(p))) return false;
    const nodes = [root, ...descendants(s, root)];
    if (nodes.length > 3e3 || nodes.some((n) => n.tag === "h1")) return false;
    const runs = nodes.filter(
      (n) => !source(n) && n.ownText.trim() !== "" && styleOf(n, "visibility") !== "hidden" && [n, ...ancestors(s, n)].every((a) => styleOf(a, "display") !== "none")
    );
    if (runs.length < 3) return false;
    const fields = nodes.filter(
      (n) => ["input", "select", "textarea"].includes(n.tag) && (n.tag !== "input" || n.attributes["type"] !== "hidden")
    );
    const links = runs.filter(
      (n) => [n, ...ancestors(s, n)].some((a) => a.tag === "a" && (a.attributes["href"] ?? "").trim() !== "")
    );
    if (fields.length >= 2 || fields.length >= 1 && nodes.some((n) => n.tag === "label") || links.length * 2 >= runs.length)
      return false;
    const text = squash2(root.text);
    if ([...ancestors(s, root)].some((n) => text !== "" && squash2(n.attributes["aria-label"] ?? "").includes(text)))
      return false;
    const parent = parentOf(s, root);
    if (parent && childrenOf(s, parent).some((n) => {
      if (n.index === root.index) return false;
      const theirs = classes(n), own = classes(root);
      const peer = n.tag === root.tag && own.every((c) => theirs.includes(c)) && own.length === 0 === (theirs.length === 0);
      const alternative = !source(n) && !hidden2(n) && shown(s, n) && (n.rect.width <= 1 || n.rect.height <= 1 || /sr-only|visually-?hidden/.test(classes(n).join(" "))) && n.text.trim() !== "" && !/\b(?:demo|demonstration|illustrat\w*|interface|screen ?shots?|mock-?ups?|graphic|animation|animated|preview|image|video|visual|diagram|depict\w*|shows|showing|displayed)\b/i.test(
        n.text
      );
      return peer && shown(s, n) && !hidden2(n) || text !== "" && squash2(n.text) === text || alternative;
    }))
      return false;
    if (s.elements.some(
      (n) => dialog2(n) && !hidden2(n) && shown(s, n) && ![n, ...ancestors(s, n)].some((a) => a.index === root.index) && ![root, ...ancestors(s, root)].some((a) => a.index === n.index)
    ))
      return false;
    const pageChars = s.elements.filter(
      (n) => !source(n) && styleOf(n, "visibility") !== "hidden" && [n, ...ancestors(s, n)].every((a) => styleOf(a, "display") !== "none")
    ).reduce((count, n) => count + squash2(n.ownText).length, 0);
    const ownChars = runs.reduce((count, n) => count + squash2(n.ownText).length, 0);
    return pageChars > 0 && ownChars * 2 < pageChars;
  });
}
function textPainted2(s, e) {
  if ([e, ...ancestors(s, e)].some((n) => fadesOutForGood(s, n))) return false;
  if (declaredMockup(s, e)) return false;
  for (const a of ancestors(s, e)) {
    if (a.tag === "details" && a.attributes["open"] === void 0) {
      const summary = childrenOf(s, a).find((n) => n.tag === "summary");
      if (!summary || ![e, ...ancestors(s, e)].some((n) => n.index === summary.index)) return false;
    }
  }
  if (fontSizePx(e) <= 1) {
    const size = (n) => {
      const scale = drawnEnlargement(s, n);
      return scale === null ? null : fontSizePx(n) * scale;
    };
    const own = size(e);
    if (own !== null && own <= 1 && ![...descendants(s, e)].some((n) => {
      const drawn = size(n);
      return n.ownText !== "" && (drawn === null || drawn > 1);
    }))
      return false;
  }
  return true;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/tiny-text.ts
var tinyText = {
  meta: {
    id: "tiny-text",
    name: "Tiny body text",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Running copy smaller than 12px is difficult to read.",
    fixHint: "Increase body copy to at least 14px, preferably 16px."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((element) => {
    if (visibleText(snapshot, element) === false || !textPainted2(snapshot, element) || element.ownText.length <= 10 || element.text.length <= 20 || drawnFontSize(snapshot, element) >= 12 || ["sub", "sup", "code", "kbd", "samp", "var", "caption", "figcaption"].includes(element.tag) || uiContext(snapshot, element) || buttonBox(snapshot, element) && smallprint(snapshot, element) === false || finePrintExempt(snapshot, element) || styleOf(element, "text-transform") === "uppercase" || element.text.length < 80 && caps(element.text) || mono(element) && styleOf(element, "white-space").startsWith("pre"))
      return [];
    return [
      {
        element,
        message: `${drawnFontSize(snapshot, element).toFixed(2)}px body text`,
        snippet: shortSnippet(element)
      }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/undersized-ui-text.ts
var undersizedUiText = {
  meta: {
    id: "undersized-ui-text",
    name: "Undersized functional text",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Functional labels below 11px are difficult to read and use.",
    fixHint: "Use at least 11px for functional text and at least 10px for noninteractive small print."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((element) => {
    const size = fontSizePx(element);
    const interactive = control(snapshot, element);
    const floor = interactive === false && smallprint(snapshot, element) ? 10 : 11;
    const chain2 = lineage(snapshot, element);
    const furniture = chain2.some(
      (n) => ["nav", "td", "th", "caption", "figcaption", "dt", "dd", "footer"].includes(n.tag) || ["navigation", "gridcell", "cell"].includes(n.attributes["role"] ?? "") || n.tag !== "html" && furnitureClass(className(n))
    );
    const codeRun = mono(element) && styleOf(element, "white-space").startsWith("pre") && /[{}[\]<>=;"`\\_]/.test(element.ownText);
    if (visibleText(snapshot, element) === false || !textPainted2(snapshot, element) || size <= 0 || Math.round((floor - size) * 1e3) < 100 || element.ownText.trim().length < 2 || ["sub", "sup", "option"].includes(element.tag) || chain2.some((n) => ["sub", "sup"].includes(n.tag)) || codeContext(snapshot, element) || codeRun || interactive === false && furniture === false && (buttonBox(snapshot, element) === false || smallprint(snapshot, element)) && element.ownText.length > 20)
      return [];
    return [{ element, message: `${size}px functional text below ${floor}px floor`, snippet: shortSnippet(element) }];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/wide-tracking.ts
var wideTracking = {
  meta: {
    id: "wide-tracking",
    name: "Wide letter spacing on body text",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Widely tracked reading text splits words into individual characters.",
    fixHint: "Keep body tracking at or below 0.05em; reserve wider spacing for capital labels."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((element) => {
    const size = fontSizePx(element);
    if (visibleText(snapshot, element) === false || element.ownText.length <= 10 || element.text.length <= 20 || size <= 0 || (px(styleOf(element, "letter-spacing")) ?? 0) / size <= 0.05)
      return [];
    const transform = styleOf(element, "text-transform");
    const count = shownLines(snapshot, element, px(styleOf(element, "line-height")) ?? size * 1.2);
    const capsLabel = transform === "uppercase" || transform !== "lowercase" && caps(element.text) && (element.text.length < 80 || letters(element.text).length <= 40 && count <= 1);
    const trackedControl = lineage(snapshot, element).some(
      (n) => n.tag === "button" || n.tag === "a" && n.attributes["href"] !== void 0 || ["button", "link", "tab"].includes(n.attributes["role"] ?? "")
    );
    if (capsLabel || trackedControl && letters(element.text).length <= 40 && count <= 1 || cjk(element.ownText))
      return [];
    return [{ element, message: "Letter spacing exceeds 0.05em on reading text", snippet: shortSnippet(element) }];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/typography/index.ts
var TYPOGRAPHY_RULES = [
  overusedFont,
  flatTypeHierarchy,
  italicSerifDisplay,
  oversizedH1,
  extremeNegativeTracking,
  tinyText,
  undersizedUiText,
  allCapsBody,
  wideTracking,
  tightLeading,
  justifiedText,
  lineLength,
  designSystemFont,
  designSystemFontSize
];

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/support/geometry.ts
var right = (r) => r.x + r.width;
var bottom = (r) => r.y + r.height;
var length3 = (el, prop) => px(styleOf(el, prop)) ?? 0;
var chain = (s, el) => [el, ...ancestors(s, el)];
var scrollsX = (el) => /^(auto|scroll)$/.test(styleOf(el, "overflow-x"));
var clipsX = (el) => /^(hidden|clip|auto|scroll)$/.test(styleOf(el, "overflow-x"));
var clipsY = (el) => /^(hidden|clip|auto|scroll)$/.test(styleOf(el, "overflow-y"));
function clipRect(el) {
  const margin = Math.max(
    0,
    styleOf(el, "overflow-clip-margin").split(/\s+/).map(Number.parseFloat).find(Number.isFinite) ?? 0
  );
  const layoutWidth = el.scroll.clientWidth + length3(el, "border-left-width") + length3(el, "border-right-width");
  const layoutHeight = el.scroll.clientHeight + length3(el, "border-top-width") + length3(el, "border-bottom-width");
  const scaleX = layoutWidth > 0 && Math.abs(el.rect.width - layoutWidth) > 1 ? el.rect.width / layoutWidth : 1;
  const scaleY = layoutHeight > 0 && Math.abs(el.rect.height - layoutHeight) > 1 ? el.rect.height / layoutHeight : 1;
  const x = styleOf(el, "overflow-x") === "clip" ? margin * scaleX : 0;
  const y = styleOf(el, "overflow-y") === "clip" ? margin * scaleY : 0;
  return { x: el.rect.x - x, y: el.rect.y - y, width: el.rect.width + 2 * x, height: el.rect.height + 2 * y };
}
var outOfFlow = (el) => /^(absolute|fixed)$/.test(styleOf(el, "position"));
var hasRole = (el, roles) => (el.attributes["role"] ?? "").toLowerCase().split(/\s+/).some((r) => roles.includes(r));
var ident = (el) => `${el.attributes["class"] ?? ""} ${el.attributes["id"] ?? ""}`.toLowerCase();
var alpha = (el, prop) => parseColor(styleOf(el, prop))?.a ?? 0;
var borders = (el) => ["top", "right", "bottom", "left"].map(
  (side) => length3(el, `border-${side}-width`) >= 0.5 && !/^(none|hidden)$/.test(styleOf(el, `border-${side}-style`)) && alpha(el, `border-${side}-color`) >= 0.05
);
var screenReaderOnly = (el) => styleOf(el, "clip-path") === "inset(50%)" || el.rect.width <= 1 && el.rect.height <= 1 && (clipsX(el) || clipsY(el));
function painted(s, el) {
  if (!isRendered(s, el) || screenReaderOnly(el)) return false;
  for (const a of chain(s, el)) {
    if (styleOf(a, "display") === "none" || Number.parseFloat(styleOf(a, "opacity")) <= 0.01) return false;
    if (a.tag === "details" && a.attributes["open"] === void 0) {
      const summary = childrenOf(s, a).find((c) => c.tag === "summary");
      if (!summary || !chain(s, el).includes(summary)) return false;
    }
    const clip = clipRect(a);
    if (a !== el && (clipsX(a) && (right(el.rect) <= clip.x || el.rect.x >= right(clip)) || clipsY(a) && (bottom(el.rect) <= clip.y || el.rect.y >= bottom(clip))))
      return false;
  }
  return true;
}
function textLines(s, el) {
  const nodes = [el, ...descendants(s, el)].filter((n) => n === el || styleOf(n, "display") === "inline");
  const rects = nodes.flatMap((n) => n.lineRects).filter((r) => r.width > 0 && r.height > 0).sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const r of rects) {
    const i = lines.findIndex(
      (l2) => Math.min(bottom(l2), bottom(r)) - Math.max(l2.y, r.y) > Math.min(l2.height, r.height) / 2
    );
    const l = lines[i];
    if (l)
      lines[i] = {
        x: Math.min(l.x, r.x),
        y: Math.min(l.y, r.y),
        width: Math.max(right(l), right(r)) - Math.min(l.x, r.x),
        height: Math.max(bottom(l), bottom(r)) - Math.min(l.y, r.y)
      };
    else lines.push(r);
  }
  return lines;
}
function bounds(rects) {
  if (rects.length === 0) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, width: Math.max(...rects.map(right)) - x, height: Math.max(...rects.map(bottom)) - y };
}
var lineHeight = (el) => px(styleOf(el, "line-height")) ?? fontSizePx(el) * 1.2;
var intersects = (a, b) => Math.min(right(a), right(b)) > Math.max(a.x, b.x) && Math.min(bottom(a), bottom(b)) > Math.max(a.y, b.y);

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/support/clipping.ts
function trackCuts(s, el, text) {
  const path = [...ancestors(s, el)];
  return path.some((clip, index) => {
    if (clip.tag === "body" || !clipsX(clip) || text.x >= clip.rect.x - 1 && right(text) <= right(clip.rect) + 1)
      return false;
    if (scrollsX(clip) && clip.scroll.scrollWidth > clip.scroll.clientWidth) return true;
    return path.slice(0, index).some((track) => {
      if (["", "none"].includes(styleOf(track, "transform")) || track.scroll.scrollWidth <= clip.scroll.clientWidth + 1)
        return false;
      const kids = childrenOf(s, track).filter((n) => n.rect.width > 0 && n.rect.height > 0);
      return kids.some(
        (a, i) => kids.slice(i + 1).some(
          (b) => Math.min(bottom(a.rect), bottom(b.rect)) - Math.max(a.rect.y, b.rect.y) >= Math.min(a.rect.height, b.rect.height) * 0.5 && (a.rect.x >= right(b.rect) - 1 || b.rect.x >= right(a.rect) - 1)
        )
      );
    });
  });
}
var viewportTrack = (el) => /(?:^|[\s_-])(?:carousel|comparison|compare|fisheye|flickity|marquee|owl|preview|reel|rolling|scroller|slick|slider|slideshow|splide|split|swiper|tempwrap|ticker|viewport)(?:$|[\s_-])/.test(
  `${el.attributes["class"] ?? ""} ${el.attributes["id"] ?? ""}`.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()
) || /\b(?:carousel|slider)\b/i.test(el.attributes["aria-roledescription"] ?? "") || /(?:^|[\s_-])demo[\s_-]+(?:area|stage|viewport)(?:$|[\s_-])/.test(ident(el));
var shell = (s, el) => el.tag === "body" || el.rect.x <= 1 && el.rect.y <= 1 && el.rect.width >= s.viewport.width * 0.98 && el.rect.height >= s.document.scrollHeight * 0.98;
function clippedAxes(el) {
  if (["contents", "none"].includes(styleOf(el, "display")) || el.rect.width <= 0 || el.rect.height <= 0 || scrollsX(el) || /^(auto|scroll)$/.test(styleOf(el, "overflow-y")))
    return null;
  const x = /^(hidden|clip)$/.test(styleOf(el, "overflow-x"));
  const y = /^(hidden|clip)$/.test(styleOf(el, "overflow-y"));
  return x || y ? [x, y] : null;
}
function traps(s, clip, el) {
  if (el.modal) return false;
  const axes = clippedAxes(clip);
  if (!axes) return false;
  const parents = [...ancestors(s, el)];
  const between = parents.slice(0, parents.indexOf(clip) + 1);
  if (styleOf(el, "position") === "fixed" && !between.some(
    (n) => !["", "none"].includes(styleOf(n, "transform")) || /paint|layout|strict|content/.test(styleOf(n, "contain")) || !["", "none"].includes(styleOf(n, "filter"))
  ))
    return false;
  if (styleOf(el, "position") === "absolute") {
    const cb = parents.find(
      (n) => styleOf(n, "position") !== "static" || !["", "none"].includes(styleOf(n, "transform"))
    );
    if (cb && !between.includes(cb)) return false;
  }
  return axes[0] && (el.rect.x < clip.rect.x - 2 || right(el.rect) > right(clip.rect) + 2) || axes[1] && (el.rect.y < clip.rect.y - 2 || bottom(el.rect) > bottom(clip.rect) + 2);
}
var popover = (el) => hasRole(el, ["menu", "menubar", "listbox", "tooltip", "dialog"]) || el.tag === "dialog" && el.attributes["open"] !== void 0 || el.attributes["popover"] !== void 0;
function clippedChild(s, clip) {
  if (!clippedAxes(clip) || shell(s, clip) || viewportTrack(clip) || childrenOf(s, clip).some(viewportTrack) || !painted(s, clip))
    return void 0;
  return [...descendants(s, clip)].find((el) => {
    if (chain(s, el).some((n) => n.attributes["aria-hidden"] === "true") || hasRole(el, ["none", "presentation"]) || /^(img|svg|canvas|video)$/.test(el.tag))
      return false;
    if (!outOfFlow(el) || viewportTrack(el) || !(popover(el) || [...descendants(s, el)].some(popover))) return false;
    if (!traps(s, clip, el)) return false;
    const parents = [...ancestors(s, el)];
    const between = parents.slice(0, parents.indexOf(clip));
    if (between.some((n) => traps(s, n, el) || scrollsX(n) || /^(auto|scroll)$/.test(styleOf(n, "overflow-y"))))
      return false;
    return chain(s, el).every(
      (n) => styleOf(n, "display") !== "none" && styleOf(n, "visibility") !== "hidden" && !(Number.parseFloat(styleOf(n, "opacity")) <= 0.01)
    );
  });
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/support/motion.ts
var list = (el, prop) => styleOf(el, prop).split(",").map((v) => v.trim());
var at = (values, index) => values[index % values.length] ?? "";
function tracedToEnd(s, el, prop) {
  const counts = list(el, "animation-iteration-count");
  const states = list(el, "animation-play-state");
  const timelines = list(el, "animation-timeline");
  let setting = false;
  for (const [i, name] of list(el, "animation-name").entries()) {
    if (name === "" || name === "none") continue;
    const frames = keyframes(s, name);
    if (!frames) return false;
    if (!frames.some((f) => f[prop] !== void 0)) continue;
    setting = true;
    const count = Number.parseFloat(at(counts, i));
    if (!Number.isFinite(count) || count <= 0 || at(states, i) === "paused" || !["", "auto"].includes(at(timelines, i)))
      return false;
  }
  const durations = list(el, "transition-duration");
  return setting || list(el, "transition-property").some((p, i) => p === prop && Number.parseFloat(at(durations, i)) > 0);
}
function openingWidth(s, el) {
  for (const node of chain(s, el).slice(0, 64)) {
    if (node.tag === "body" || node.tag === "html") return false;
    if (node.motion.some((p) => /^(?:(?:min|max)-)?(?:width|inline-size)$/.test(p) && tracedToEnd(s, node, p)))
      return true;
  }
  return false;
}
function onlyScales(value) {
  let rest = value.trim().replace(/\s*!important\s*$/, "");
  if (rest.toLowerCase() === "none") return true;
  let found = false;
  while (rest !== "") {
    const match = /^scale(?:[XYZ]|3d)?\(([^)]*)\)\s*/i.exec(rest);
    if (!match || (match[1] ?? "").split(/[\s,]+/).filter(Boolean).some((n) => !Number.isFinite(Number(n))))
      return false;
    found = true;
    rest = rest.slice(match[0].length);
  }
  return found;
}
function endlessTranslation(s, el) {
  if (!el.motion.some((p) => p === "transform" || p === "translate" || p === "-webkit-transform")) return false;
  const counts = list(el, "animation-iteration-count");
  const states = list(el, "animation-play-state");
  return list(el, "animation-name").some((name, i) => {
    if (name === "" || name === "none" || at(counts, i) !== "infinite" || at(states, i) === "paused") return false;
    const frames = keyframes(s, name);
    return frames === null || frames.some(
      (f) => Object.entries(f).some(
        ([prop, value]) => prop.replace(/^-webkit-/, "") === "translate" || prop.replace(/^-webkit-/, "") === "transform" && !onlyScales(value)
      )
    );
  });
}
function ridesRunningTrack(s, el) {
  const parents = chain(s, el).slice(1);
  for (const [index, clip] of parents.entries()) {
    if (clip.tag === "body" || clip.tag === "html") break;
    if (!/^(hidden|clip)$/.test(styleOf(clip, "overflow-x")) || clip.scroll.clientWidth <= 0) continue;
    if (parents.slice(0, index).some((track) => {
      if (track.scroll.scrollWidth <= clip.scroll.clientWidth + 1 || !["transform", "translate"].some((p) => !["", "none"].includes(styleOf(track, p))) || !endlessTranslation(s, track))
        return false;
      const kids = childrenOf(s, track).filter((n) => n.rect.width >= 1 && n.rect.height >= 1);
      return kids.some((a, i) => {
        const b = kids[i + 1];
        return b !== void 0 && (b.rect.x >= right(a.rect) - 1 || right(b.rect) <= a.rect.x + 1) && Math.min(bottom(a.rect), bottom(b.rect)) - Math.max(a.rect.y, b.rect.y) > 0;
      });
    }))
      return true;
  }
  return false;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/body-text-viewport-edge.ts
var bodyTextViewportEdge = {
  meta: {
    id: "body-text-viewport-edge",
    name: "Body text touching viewport edge",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Reading text touches the viewport edge without a usable gutter.",
    fixHint: "Keep at least 12px of horizontal space on phones and 16px on wider screens; constrain overflowing columns."
  },
  check: ({ snapshot }) => {
    const width = snapshot.viewport.width;
    const floor = width <= 480 ? 12 : 16;
    const hits = [];
    let overflow = false;
    for (const el of snapshot.elements) {
      if (isIgnored(snapshot, el, "body-text-viewport-edge")) continue;
      const prose = ["p", "li"].includes(el.tag);
      const generic = ["div", "section", "article", "aside", "main"].includes(el.tag) && el.ownText !== "" && fontSizePx(el) < 28 && ["block", "flow-root"].includes(styleOf(el, "display")) && childrenOf(snapshot, el).every((c) => styleOf(c, "display") === "inline");
      if (!(prose || generic) || el.text.length <= 40 || !painted(snapshot, el) || outOfFlow(el) || el.rect.width <= width * 0.5 || alpha(el, "background-color") > 0)
        continue;
      if (ridesRunningTrack(snapshot, el)) continue;
      const path = chain(snapshot, el);
      if (generic && path.some(
        (n) => /^(a|button|label|summary|select|textarea)$/.test(n.tag) || /^(button|link|tab|menuitem|option)$/.test(n.attributes["role"] ?? "") || n.attributes["contenteditable"] !== void 0
      ))
        continue;
      if (path.some(
        (n) => n.tag === "nav" || n.tag === "header" && n.rect.height <= snapshot.viewport.height || scrollsX(n) || /^(pre|pre-wrap)$/.test(styleOf(n, "white-space"))
      ))
        continue;
      const lines = textLines(snapshot, el);
      const text = bounds(lines);
      if (!text && generic) continue;
      if (text && trackCuts(snapshot, el, text)) continue;
      let left = text?.x ?? el.rect.x;
      let end = text ? right(text) : right(el.rect);
      if (clipsX(el) && !["", "clip"].includes(styleOf(el, "text-overflow"))) {
        left = Math.max(left, el.rect.x);
        end = Math.min(end, right(el.rect));
      }
      const contentLeft = el.rect.x + length3(el, "padding-left") + length3(el, "border-left-width");
      const contentEnd = right(el.rect) - length3(el, "padding-right") - length3(el, "border-right-width");
      if (text && lines.length >= 2 && text.width >= (contentEnd - contentLeft) * 0.9 && !(styleOf(el, "text-align") !== "justify" && left >= 16 && end <= width - 16)) {
        left = contentLeft;
        end = contentEnd;
      } else if (styleOf(el, "display") === "list-item") {
        left = Math.min(left, contentLeft);
      }
      if (end <= 0 || left >= width) continue;
      if (path.slice(1).some((n) => styleOf(n, "position") === "fixed" && n.rect.height < snapshot.viewport.height / 2) && Math.min(left, width - end) >= 4)
        continue;
      if (Math.round(-left) > 0 || Math.round(end - width) > 0) overflow = true;
      if (Math.round(left) >= 0 && left < floor || Math.round(width - end) >= 0 && width - end < floor)
        hits.push({
          element: el,
          message: `Body copy keeps less than ${floor}px from the viewport edge.`,
          snippet: shortSnippet(el)
        });
    }
    if (overflow) {
      const widest = snapshot.elements.filter((el) => painted(snapshot, el) && !chain(snapshot, el).some(scrollsX)).sort((a, b) => right(b.rect) - right(a.rect))[0];
      hits.push({
        element: null,
        message: `Body text runs outside the viewport${widest ? `; widest element ${widest.selector} ends at ${right(widest.rect)}px` : ""}.`,
        snippet: widest ? shortSnippet(widest) : "Page overflow"
      });
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/clipped-overflow-container.ts
var clippedOverflowContainer = {
  meta: {
    id: "clipped-overflow-container",
    name: "Positioned child clipped by overflow container",
    category: "quality",
    severity: "advisory",
    engine: "page",
    description: "A container cuts off a positioned menu, tooltip, or dialog that needs to escape it.",
    fixHint: "Render the popup outside the clipping box or remove the clip from its containing block."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    const child = clippedChild(snapshot, el);
    return child ? [
      {
        element: el,
        message: `${el.selector} clips positioned popup ${child.selector}.`,
        snippet: shortSnippet(el)
      }
    ] : [];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/support/hidden-interface.ts
var classWords = (el) => (el.attributes["class"] ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
function closedClass(el) {
  return (el.attributes["class"] ?? "").split(/\s+/).some((token) => {
    const words = classWords({ ...el, attributes: { class: token } });
    const pair = (a, b) => words.some((word, i) => word === a && words[i + 1] === b);
    return words.some(
      (word) => ["offcanvas", "drawer", "megamenu", "submenu", "dropdown", "flyout", "modal", "tabpanel", "tabpane"].includes(
        word
      )
    ) || pair("off", "canvas") || pair("mega", "menu") || pair("sub", "menu") || words.some((word) => ["content", "panel", "pane", "body"].includes(word)) && words.some((word) => ["tab", "tabs", "accordion"].includes(word));
  });
}
function unstartedSlider(s, el) {
  const slider = chain(s, el).slice(0, 7).find(
    (n) => (n.attributes["class"] ?? "").split(/\s+/).some((token) => {
      const words = classWords({ ...n, attributes: { class: token } });
      return words.some(
        (word) => ["slider", "carousel", "swiper", "slick", "splide", "glide", "flickity", "slideshow", "revslider"].includes(
          word
        )
      ) && !words.some((word) => ["slide", "item", "cell", "card", "pane", "caption"].includes(word));
    })
  );
  if (!slider) return false;
  return ![slider, ...descendants(s, slider)].some((n) => {
    if (/^(hidden|collapse)$/.test(styleOf(n, "visibility"))) return false;
    const path = chain(s, n);
    const upto = path.slice(0, path.indexOf(slider) + 1);
    const shows = (aria) => upto.every(
      (a) => styleOf(a, "display") !== "none" && Number.parseFloat(styleOf(a, "opacity")) > 0.02 && !(aria && a.attributes["aria-hidden"] === "true")
    );
    if (n.ownText.trim() !== "" && shows(true)) return true;
    return n !== slider && n.rect.width >= Math.max(1, slider.rect.width * 0.5) && n.rect.height >= 1 && (/^(img|picture|video|canvas|svg)$/.test(n.tag) || styleOf(n, "background-image").includes("url(")) && shows(false);
  });
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/content-hidden-at-rest.ts
function closed(s, el) {
  const controls = s.elements.filter(
    (n) => (n.attributes["aria-controls"] ?? "").split(/\s+/).includes(el.attributes["id"] ?? "\0")
  );
  const labels = (el.attributes["aria-labelledby"] ?? "").split(/\s+/);
  const selected2 = (hasRole(el, ["tabpanel"]) || classWords(el).some((word) => ["tab", "tabs", "tabpanel", "tabpane"].includes(word))) && (controls.some((n) => n.attributes["aria-selected"] === "true" || n.attributes["aria-expanded"] === "true") || s.elements.some(
    (n) => labels.includes(n.attributes["id"] ?? "\0") && n.attributes["aria-selected"] === "true"
  ));
  if (!selected2 && controls.some((n) => n.attributes["aria-selected"] === "false" || n.attributes["aria-expanded"] === "false"))
    return true;
  if (!selected2 && (hasRole(el, ["dialog", "alertdialog", "tabpanel"]) || closedClass(el))) return true;
  if (styleOf(el, "position") === "fixed" && (right(el.rect) <= 0 || el.rect.x >= s.viewport.width)) return true;
  const path = chain(s, el);
  if (path.some(
    (n) => n.attributes["inert"] !== void 0 || n.tag === "nav" || hasRole(n, ["navigation", "menu", "menubar"])
  ))
    return true;
  if (styleOf(el, "position") === "fixed" && /^(hidden|collapse)$/.test(styleOf(el, "visibility")) && el.rect.x <= 1 && el.rect.y <= 1 && right(el.rect) >= s.viewport.width - 1 && bottom(el.rect) >= s.viewport.height - 1) {
    const nodes = [el, ...descendants(s, el)];
    const chars = nodes.reduce((sum, n) => sum + n.ownText.length, 0);
    const pageChars = s.elements.reduce((sum, n) => sum + n.ownText.length, 0);
    if (chars * 2 < pageChars && !nodes.some((n) => n.tag === "main" || n.tag === "h1" || hasRole(n, ["main"])))
      return true;
  }
  if (path.some(
    (n) => /^(absolute|fixed)$/.test(styleOf(n, "position")) && !["", "none", "matrix(1, 0, 0, 1, 0, 0)"].includes(styleOf(n, "transform")) && /\b(?:transform|all)\b/.test(styleOf(n, "transition-property")) && (right(n.rect) <= 0 || n.rect.x >= s.viewport.width)
  ))
    return true;
  const p = el.parent === null ? void 0 : s.elements[el.parent];
  const siblings = p ? childrenOf(s, p) : [];
  const previous2 = siblings[siblings.indexOf(el) - 1];
  if (previous2 && (previous2.attributes["aria-expanded"] === "false" || childrenOf(s, previous2).length === 1 && childrenOf(s, previous2)[0]?.attributes["aria-expanded"] === "false"))
    return true;
  return path.slice(1).some((n) => {
    const triggers = s.elements.filter(
      (t) => (t.attributes["aria-controls"] ?? "").split(/\s+/).includes(n.attributes["id"] ?? "\0")
    );
    return triggers.some((t) => t.attributes["aria-expanded"] === "false" || t.attributes["aria-selected"] === "false") && !triggers.some((t) => t.attributes["aria-expanded"] === "true" || t.attributes["aria-selected"] === "true");
  });
}
var contentHiddenAtRest = {
  meta: {
    id: "content-hidden-at-rest",
    name: "Content invisible at rest",
    category: "quality",
    severity: "error",
    engine: "page",
    description: "A large share of page text remains transparent or hidden instead of appearing as content.",
    fixHint: "Show content by default and enhance its entrance without making visibility depend on a reveal script."
  },
  check: ({ snapshot }) => {
    let total = 0;
    let hidden4 = 0;
    for (const el of snapshot.elements) {
      if (el.ownText === "") continue;
      const path = chain(snapshot, el);
      if (path.some(
        (n) => /^(script|style|noscript|template|title|head|meta|link|option|optgroup|select|datalist|dialog)$/.test(
          n.tag
        ) || n.attributes["hidden"] !== void 0 || n.attributes["aria-hidden"] === "true" || styleOf(n, "display") === "none"
      ))
        continue;
      const invisible = [...path].reverse().find(
        (n) => Number.parseFloat(styleOf(n, "opacity")) <= 0.02 || /^(hidden|collapse)$/.test(styleOf(n, "visibility"))
      );
      if (invisible && (closed(snapshot, invisible) || unstartedSlider(snapshot, invisible))) continue;
      total += el.ownText.length;
      if (invisible) hidden4 += el.ownText.length;
    }
    if (total < 200 || hidden4 < 150 || hidden4 / total <= 0.3) return [];
    return [
      {
        element: null,
        message: `${hidden4} of ${total} characters (${Math.round(hidden4 / total * 100)}%) remain hidden.`,
        snippet: `${hidden4}/${total} hidden characters`
      }
    ];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/support/cards.ts
var shadowLayers = (el) => parseShadow(styleOf(el, "box-shadow")).filter((s) => s.color.a >= 0.05);
var hasBorderOrShadow = (el) => borders(el).some(Boolean) || shadowLayers(el).some((s) => s.x !== 0 || s.y !== 0 || s.blur > 0 || s.spread !== 0);
function fillDiffers(s, el) {
  if (!["none", ""].includes(styleOf(el, "background-image"))) return true;
  const fill = parseColor(styleOf(el, "background-color"));
  if (!fill || fill.a === 0) return false;
  const p = parentOf(s, el);
  const under = p ? effectiveBackground(s, p) : WHITE;
  const shown4 = blend(fill, under);
  return Math.max(Math.abs(shown4.r - under.r), Math.abs(shown4.g - under.g), Math.abs(shown4.b - under.b)) > 3;
}
function cardLike(s, el) {
  if (/^(a|button|label|input|select|textarea|img|video|canvas|picture|svg|path|span|code|pre)$/.test(el.tag))
    return false;
  const layers = shadowLayers(el);
  const shadow = layers.some((l) => l.x !== 0 || l.y !== 0 || l.blur > 0 || l.spread !== 0);
  const rounded = ["top-left", "top-right", "bottom-right", "bottom-left"].some(
    (c) => Number.parseFloat(styleOf(el, `border-${c}-radius`)) > 0
  );
  if (!shadow && !rounded) return false;
  const p = parentOf(s, el);
  const under = p ? effectiveBackground(s, p) : WHITE;
  const ink = parseColor(styleOf(el, "color"));
  const canJudge = ink !== null && contrastRatio(blend(ink, under), under) >= 3;
  const sides2 = borders(el).map((visible2, i) => {
    const side = ["top", "right", "bottom", "left"][i] ?? "top";
    const color = parseColor(styleOf(el, `border-${side}-color`));
    if (!visible2 || !canJudge || !color) return visible2;
    const edge = blend(color, effectiveBackground(s, el));
    return Math.max(Math.abs(edge.r - under.r), Math.abs(edge.g - under.g), Math.abs(edge.b - under.b)) >= 8;
  });
  for (const l of layers.filter((l2) => !l2.inset)) {
    const spread2 = l.spread + l.blur / 2;
    for (const [i, reach] of [spread2 - l.y, spread2 + l.x, spread2 + l.y, spread2 - l.x].entries())
      if (reach >= 1) sides2[i] = true;
  }
  return sides2.filter(Boolean).length >= 3 || fillDiffers(s, el);
}
function labelBox(s, el) {
  const radius2 = Number.parseFloat(styleOf(el, "border-top-left-radius"));
  if (radius2 >= el.rect.height / 2 - 0.5) return true;
  const kids = childrenOf(s, el);
  const chrome = ["padding-top", "padding-bottom", "border-top-width", "border-bottom-width"].reduce(
    (n, p) => n + length3(el, p),
    0
  );
  return kids.length === 0 && el.lineRects.length === 1 && el.rect.height <= lineHeight(el) * 3 || el.rect.height - chrome <= lineHeight(el) * 1.5;
}
function embeddedFrame(s, el, outer) {
  const nodes = [...descendants(s, el)].filter((n) => painted(s, n));
  const controls = nodes.filter(
    (n) => n.tag === "button" || hasRole(n, ["button"]) || n.tag === "input" || n.tag === "select"
  );
  const realControls = controls.filter(
    (n) => !/copy|more|play|pause|mute|volume|seek|fullscreen|speed/i.test(n.attributes["aria-label"] ?? n.text)
  );
  if (realControls.length > 0) return false;
  if ([...descendants(s, el)].some((n) => n.tag === "audio") && controls.length > 0 && nodes.some((n) => hasRole(n, ["slider"])))
    return true;
  const area = el.rect.width * el.rect.height;
  if (nodes.some(
    (n) => /^(svg|canvas|img|video|iframe|picture)$/.test(n.tag) && n.rect.width * n.rect.height >= area * 0.4
  ) && el.text.length <= 300)
    return true;
  if (nodes.some((n) => /^(video|audio)$/.test(n.tag) && n.rect.width >= 80) && controls.length > 0) return true;
  if (!/monospace/i.test(styleOf(outer, "font-family"))) {
    const all = [el, ...nodes];
    const total = all.reduce((n, c) => n + c.ownText.replace(/\s/g, "").length, 0);
    const mono2 = all.filter((n) => /monospace/i.test(styleOf(n, "font-family"))).reduce((n, c) => n + c.ownText.replace(/\s/g, "").length, 0);
    if (total > 0 && mono2 / total >= 0.9 && all.some(
      (n) => /^(pre|code|samp|kbd|output)$/.test(n.tag) || n.ownText.length >= el.text.length * 0.6 || /const |await |=>|[{};]/.test(n.text)
    ))
      return true;
  }
  return false;
}
function fieldBox(s, el) {
  const kids = childrenOf(s, el).filter((c) => painted(s, c));
  const field = (c) => /^(input|textarea|select)$/.test(c.tag) || c.attributes["contenteditable"] === "true";
  return kids.some(field) && kids.every((c) => field(c) || c.text.length <= 20 && [c, ...descendants(s, c)].some((n) => n.tag === "button"));
}
function sharesEdges(s, el, outer) {
  const a = el.rect;
  const b = outer.rect;
  const edges = [
    Math.abs(a.y - b.y - length3(outer, "border-top-width")) <= 1.5,
    Math.abs(right(a) - right(b) + length3(outer, "border-right-width")) <= 1.5,
    Math.abs(bottom(a) - bottom(b) + length3(outer, "border-bottom-width")) <= 1.5,
    Math.abs(a.x - b.x - length3(outer, "border-left-width")) <= 1.5
  ];
  if (edges.filter(Boolean).length >= 3) return true;
  if (!((edges[0] || edges[2]) && (edges[1] || edges[3]))) return false;
  return [...ancestors(s, el)].some(
    (c) => (clipsX(c) || clipsY(c)) && (Math.abs(a.width - c.rect.width) <= 1.5 && c.rect.height > a.height + 1.5 || Math.abs(a.height - c.rect.height) <= 1.5 && c.rect.width > a.width + 1.5)
  );
}
function controlStrip(s, el) {
  const p = parentOf(s, el);
  if (p && scrollsX(p)) return true;
  const kids = childrenOf(s, el);
  const first = kids[0];
  return first !== void 0 && kids.length >= 3 && kids.every(
    (c) => (c.tag === "a" || c.tag === "button" || hasRole(c, ["link", "button", "tab"])) && c.rect.height <= 64 && Math.min(bottom(c.rect), bottom(first.rect)) - Math.max(c.rect.y, first.rect.y) > Math.min(c.rect.height, first.rect.height) * 0.5
  );
}
function dialogCard(s, el) {
  for (const a of chain(s, el)) {
    if (a.tag === "dialog" || hasRole(a, ["dialog", "alertdialog"])) return true;
    if (a !== el && cardLike(s, a)) return false;
  }
  return false;
}
var pageFrame = (s, el) => el.rect.x <= 1 && el.rect.width >= s.document.clientWidth - 1 && el.rect.height >= s.document.scrollHeight * 0.75 && !borders(el).some(Boolean) && !fillDiffers(s, el) && shadowLayers(el).every((l) => l.color.a <= 0.05);

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/support/padding.ts
var same = (a, b) => {
  const x = parseColor(a);
  const y = parseColor(b);
  return x !== null && y !== null && Math.max(Math.abs(x.r - y.r), Math.abs(x.g - y.g), Math.abs(x.b - y.b), Math.abs(x.a - y.a) * 255) < 8;
};
function paddingFill(s, el) {
  if (alpha(el, "background-color") === 0 || !fillDiffers(s, el)) return false;
  const fill = styleOf(el, "background-color");
  for (const p of ancestors(s, el)) {
    const image = styleOf(p, "background-image");
    const lead = /^linear-gradient\(to (right|left|bottom|top), rgba\(0, 0, 0, 0\) ([\d.]+)(px|%), (rgba?\([^)]*\)) ([\d.]+)(px|%)\)$/.exec(
      image
    );
    if (lead && same(fill, lead[4] ?? "") && lead[2] === lead[5] && lead[3] === lead[6]) {
      const vertical = lead[1] === "top" || lead[1] === "bottom";
      const span = vertical ? p.rect.height : p.rect.width;
      const stop = Number(lead[2]) * (lead[3] === "%" ? span / 100 : 1);
      if (lead[1] === "right" && el.rect.x >= p.rect.x + stop - 0.5 || lead[1] === "left" && right(el.rect) <= right(p.rect) - stop + 0.5 || lead[1] === "bottom" && el.rect.y >= p.rect.y + stop - 0.5 || lead[1] === "top" && bottom(el.rect) <= bottom(p.rect) - stop + 0.5)
        return false;
    }
    if (alpha(p, "background-color") > 0) break;
  }
  return true;
}
function paddingBackdrop(s, el) {
  for (const node of chain(s, el).slice(0, 12)) {
    const p = parentOf(s, node);
    if (!p) break;
    for (const sibling of childrenOf(s, p).slice(0, childrenOf(s, p).indexOf(node)).reverse()) {
      const r = sibling.rect;
      if (styleOf(sibling, "display") === "none" || r.x > el.rect.x + 1 || r.y > el.rect.y + 1 || right(r) < right(el.rect) - 1 || bottom(r) < bottom(el.rect) - 1)
        continue;
      if (alpha(sibling, "background-color") > 0)
        return same(styleOf(el, "background-color"), styleOf(sibling, "background-color"));
      if ([sibling, ...descendants(s, sibling)].some(
        (n) => /^(img|video)$/.test(n.tag) && painted(s, n) && n.rect.x <= el.rect.x + 1 && n.rect.y <= el.rect.y + 1 && right(n.rect) >= right(el.rect) - 1 && bottom(n.rect) >= bottom(el.rect) - 1
      ))
        return true;
    }
    if (alpha(p, "background-color") > 0) break;
  }
  return false;
}
function continuedFill(s, el, side) {
  const r = el.rect;
  const reaches2 = (b) => Math.abs([bottom(b) - r.y, b.x - right(r), b.y - bottom(r), right(b) - r.x][side] ?? Infinity) <= 1.5;
  const along = (b) => side % 2 === 0 ? Math.min(right(r), right(b)) - Math.max(r.x, b.x) >= r.width * 0.9 : Math.min(bottom(r), bottom(b)) - Math.max(r.y, b.y) >= r.height * 0.9;
  const search = (node, depth) => {
    if (!reaches2(node.rect) || !painted(s, node)) return false;
    if (along(node.rect) && same(styleOf(el, "background-color"), styleOf(node, "background-color"))) return true;
    return depth < 6 && childrenOf(s, node).some((n) => search(n, depth + 1));
  };
  for (const node of chain(s, el).slice(0, 5)) {
    const p = parentOf(s, node);
    if (p && childrenOf(s, p).some((n) => n !== node && search(n, 0))) return true;
  }
  return false;
}
function glyphBand(el, r, scale = 1) {
  const size = fontSizePx(el) * scale;
  const pitch2 = lineHeight(el) * scale;
  const count = Math.max(1, Math.round((r.height - size) / pitch2) + 1);
  const inset = Math.max(0, (r.height - (count - 1) * pitch2 - size) / 2);
  return { ...r, y: r.y + inset, height: r.height - inset * 2 };
}
var paddingScale = (el) => {
  const layout = el.scroll.clientWidth + length3(el, "border-left-width") + length3(el, "border-right-width");
  const scale = el.rect.width / layout;
  return scale > 0.05 && scale < 0.95 ? scale : 1;
};
function uncut(s, node, wrapper, r, side) {
  for (const p of chain(s, node)) {
    if (styleOf(p, "display") !== "inline") {
      if (side === 1 && clipsX(p) && right(r) > right(p.rect) - length3(p, "border-right-width") + 0.5 || side === 3 && clipsX(p) && r.x < p.rect.x + length3(p, "border-left-width") - 0.5 || side === 0 && clipsY(p) && r.y < p.rect.y + length3(p, "border-top-width") - 0.5 || side === 2 && clipsY(p) && bottom(r) > bottom(p.rect) - length3(p, "border-bottom-width") + 0.5)
        return false;
    }
    if (p === wrapper) break;
  }
  return true;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/cramped-padding.ts
var crampedPadding = {
  meta: {
    id: "cramped-padding",
    name: "Cramped padding",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Rendered text sits too close to a visible container boundary.",
    fixHint: "Inset text from the painted boundary; use at least 8px beside body text and scale the space with its font size."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (!painted(snapshot, el) || styleOf(el, "display") === "inline" || el.rect.width <= 0 || el.rect.height <= 0)
      return [];
    const drawn = borders(el);
    const fill = paddingFill(snapshot, el) && !paddingBackdrop(snapshot, el);
    const outline = length3(el, "outline-width") > 0 && !["", "none"].includes(styleOf(el, "outline-style")) && alpha(el, "outline-color") > 0;
    const fullBleed = el.rect.width >= snapshot.document.clientWidth * 0.94;
    if (!fill && !drawn.some(Boolean) && !outline) return [];
    const sides2 = ["top", "right", "bottom", "left"];
    const inset = (r) => [
      r.y - el.rect.y - length3(el, "border-top-width"),
      right(el.rect) - right(r) - length3(el, "border-right-width"),
      bottom(el.rect) - bottom(r) - length3(el, "border-bottom-width"),
      r.x - el.rect.x - length3(el, "border-left-width")
    ];
    if (el.ownText.length > 20 && el.rect.width > 100 && el.rect.height > 30 && !(el.tag === "code" && !snapshot.elements.some((a) => a.tag === "pre" && [...descendants(snapshot, a)].includes(el)))) {
      if (!fill && drawn.filter(Boolean).length < 2) return [];
      const text = bounds(el.lineRects.filter((r) => intersects(r, el.rect)));
      if (!text) return [];
      const band = glyphBand(el, text);
      const clipped = {
        x: Math.max(band.x, el.rect.x),
        y: Math.max(band.y, el.rect.y),
        width: Math.min(right(band), right(el.rect)) - Math.max(band.x, el.rect.x),
        height: Math.min(bottom(band), bottom(el.rect)) - Math.max(band.y, el.rect.y)
      };
      const insets = inset(clipped);
      const size = fontSizePx(el);
      const bad = sides2.some((side, i) => {
        const vertical = i === 0 || i === 2;
        const threshold = vertical ? Math.max(4, size * 0.3) : Math.max(8, size * 0.5);
        return (drawn[i] || fill && (vertical || !fullBleed)) && length3(el, `padding-${side}`) < threshold && (insets[i] ?? Infinity) < threshold;
      });
      return bad ? [{ element: el, message: "The measured inset is too small for the text size.", snippet: shortSnippet(el) }] : [];
    }
    if (el.ownText !== "" || outOfFlow(el) || /^(html|body|main|header|footer|nav|article|aside|button|a|label|summary|code|pre|input|textarea|select|form|figure|table|tbody|thead|tr|td|th)$/.test(
      el.tag
    ))
      return [];
    let kids = childrenOf(snapshot, el);
    let unwrapped = false;
    for (let depth = 0; depth < 3; depth++) {
      const only = kids.length === 1 ? kids[0] : void 0;
      if (!only || only.ownText !== "" || borders(only).some(Boolean) || fillDiffers(snapshot, only) || ["top", "right", "bottom", "left"].some((side) => length3(only, `padding-${side}`) > 0) || childrenOf(snapshot, only).length === 0)
        break;
      kids = childrenOf(snapshot, only);
      unwrapped = true;
    }
    const texts = [...descendants(snapshot, el)].filter(
      (n) => /^(a|button|code|dd|dt|figcaption|h[1-6]|li|p|pre|span|td|th)$/.test(n.tag) && n.ownText.length > 4 && painted(snapshot, n) && !chain(snapshot, n).slice(0, chain(snapshot, n).indexOf(el)).some((c) => outOfFlow(c) || styleOf(c, "display") !== "inline" && paddingFill(snapshot, c))
    );
    const flush = sides2.some((side, i) => {
      if (!(drawn[i] || outline || fill && (!(i === 1 || i === 3) || !fullBleed))) return false;
      if (!drawn[i] && !outline && continuedFill(snapshot, el, i)) return false;
      if (length3(el, `padding-${side}`) > 2) return false;
      if (i === 2 && [...descendants(snapshot, el)].some(
        (n) => clipsY(n) && n.scroll.scrollHeight > n.scroll.clientHeight + 1 && Math.abs(bottom(n.rect) - bottom(el.rect)) <= 2
      ))
        return false;
      const textFlush = texts.some((n) => {
        let r = bounds(n.lineRects);
        if (!r) return false;
        const scale = paddingScale(el);
        const small = el.rect.height / scale < 27.5;
        if ((small || !fill && !outline && drawn.filter(Boolean).length === 1) && (i === 0 || i === 2))
          r = glyphBand(n, r, scale);
        const x = Math.max(r.x, n.rect.x);
        const y = Math.max(r.y, n.rect.y);
        r = { x, y, width: Math.min(right(r), right(n.rect)) - x, height: Math.min(bottom(r), bottom(n.rect)) - y };
        if (r.width <= 0 || r.height <= 0) return false;
        if (!uncut(snapshot, n, el, r, i)) return false;
        const gap = inset(r)[i] ?? Infinity;
        const threshold = (small ? Math.min(4, fontSizePx(n) * 0.25) : 4) * scale;
        return gap >= -scale && gap < threshold;
      });
      if (!textFlush) return false;
      const insulated = (c) => {
        if (outOfFlow(c)) return true;
        const gap = inset(c.rect)[i] ?? Infinity;
        const offset = styleOf(c, "position") === "relative" && ["top", "right", "bottom", "left"].some((p) => length3(c, p) !== 0) || !["", "none"].includes(styleOf(c, "transform"));
        if (offset) return gap >= 4;
        return gap < -1 || gap >= 4 || styleOf(c, "position") === "static" && (length3(c, `padding-${side}`) >= 4 || length3(c, `margin-${side}`) >= 4);
      };
      return unwrapped || !kids.some(insulated);
    });
    return flush ? [
      {
        element: el,
        message: "Child text lands flush against a painted container edge.",
        snippet: shortSnippet(el)
      }
    ] : [];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/edge-flush-cards.ts
var edgeFlushCards = {
  meta: {
    id: "edge-flush-cards",
    name: "Cards flush against the scroller edge",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "A card row keeps a gutter on one side but touches or slightly crosses the opposite clipping edge.",
    fixHint: "Size each panel to its scroll container and keep an equal inset at both edges."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((scroller) => {
    if (scroller.tag === "body" || !scrollsX(scroller) || !painted(snapshot, scroller) || scroller.scroll.scrollWidth <= scroller.scroll.clientWidth + 8 || scroller.rect.width < 120 || scroller.rect.height < 60 || scroller.rect.y > snapshot.viewport.height * 2)
      return [];
    const cards = [...descendants(snapshot, scroller)].filter((el) => {
      if (!isRendered(snapshot, el) || el.rect.width < 80 || el.rect.height < 40 || /^(table|thead|tbody|tfoot|tr|td|th|col|colgroup)$/.test(el.tag) || /^(row|cell|gridcell|rowgroup|columnheader|rowheader)$/.test(el.attributes["role"] ?? ""))
        return false;
      if (alpha(el, "background-color") <= 0.5 && borders(el).filter(Boolean).length < 2) return false;
      for (const a of ancestors(snapshot, el)) {
        if (a === scroller) return true;
        if (scrollsX(a)) return false;
      }
      return false;
    });
    if (cards.length < 2 || Math.min(...cards.map((c) => right(c.rect))) > Math.max(...cards.map((c) => c.rect.x)) + 1)
      return [];
    const left = scroller.rect.x + length3(scroller, "border-left-width");
    const end = left + scroller.scroll.clientWidth;
    const gutter = (side) => {
      const inset = side === "left" ? scroller.rect.x : snapshot.viewport.width - right(scroller.rect);
      if (inset < 12 || inset > 48) return false;
      return !chain(snapshot, scroller).slice(0, 7).some((n) => {
        if (n.tag === "body") return false;
        const near = side === "left" ? Math.abs(n.rect.x - scroller.rect.x) <= 2 : Math.abs(right(n.rect) - right(scroller.rect)) <= 2;
        return near && (alpha(n, "background-color") > 0 || !["", "none"].includes(styleOf(n, "background-image")) || !["", "none"].includes(styleOf(n, "box-shadow")) || borders(n)[side === "left" ? 3 : 1]);
      });
    };
    const flush = cards.filter((c) => {
      const start = c.rect.x - left;
      const gap = end - right(c.rect);
      return start >= 6 && gap < 8 && gap > -24 && !(gap >= 0 && gutter("right")) || gap >= 6 && start < 8 && start > -24 && !(start >= 0 && gutter("left"));
    });
    return flush.length === 0 ? [] : [
      {
        element: scroller,
        message: `${flush.length} cards touch a scroll edge while keeping an opposite gutter.`,
        snippet: shortSnippet(scroller)
      }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/first-viewport-column-overflow.ts
var firstViewportColumnOverflow = {
  meta: {
    id: "first-viewport-column-overflow",
    name: "One column stretches the first viewport",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "An opening row has one column extending far below the fold while its sibling fits on one screen.",
    fixHint: "Balance the opening columns, cap the longer one, or let its remaining content flow below the row."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    const { width, height } = snapshot.viewport;
    if (!/^(inline-)?(flex|grid)$/.test(styleOf(el, "display")) || !painted(snapshot, el) || el.rect.width < width * 0.5 || el.rect.y >= height * 0.9 || bottom(el.rect) <= height)
      return [];
    const rail = (n) => {
      if (n.tag === "nav" || hasRole(n, ["navigation", "tablist"]) || styleOf(n, "position") === "sticky") return true;
      const nodes = [n, ...descendants(snapshot, n)].filter((c) => c.ownText !== "" && painted(snapshot, c));
      return nodes.length >= 3 && nodes.filter((c) => chain(snapshot, c).some((a) => a.tag === "a" || hasRole(a, ["tab", "menuitem"]))).length / nodes.length >= 0.8;
    };
    const cols = childrenOf(snapshot, el).flatMap((child) => {
      const share = child.rect.width / el.rect.width;
      if (!painted(snapshot, child) || outOfFlow(child) || rail(child) || share < 0.25 || share > 0.9 || child.rect.height < 40)
        return [];
      let end = child.rect.y;
      for (const d of descendants(snapshot, child)) {
        if (!painted(snapshot, d) || [d, ...ancestors(snapshot, d)].some((n) => n !== el && outOfFlow(n))) continue;
        let visible2 = bottom(d.rect);
        for (const a of ancestors(snapshot, d)) {
          if (a === el) break;
          if (clipsY(a)) visible2 = Math.min(visible2, bottom(a.rect));
        }
        end = Math.max(end, visible2);
      }
      return end - child.rect.y < 1 ? [] : [{ rect: child.rect, height: end - child.rect.y }];
    }).sort((a, b) => b.height - a.height);
    const tall = cols[0];
    if (!tall || tall.height <= height * 1.4) return [];
    const short = cols.slice(1).filter(
      (c) => !(tall.rect.x < right(c.rect) - 1 && c.rect.x < right(tall.rect) - 1) && Math.abs(tall.rect.y - c.rect.y) <= height * 0.25
    ).sort((a, b) => a.height - b.height)[0];
    if (!short || short.height > height) return [];
    return [
      {
        element: el,
        message: `Opening columns use ${Math.round(tall.height / height * 100)}% and ${Math.round(short.height / height * 100)}% of the viewport height.`,
        snippet: shortSnippet(el)
      }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/support/rhythm.ts
var paintsEdge = (el, side) => alpha(el, "background-color") > 0.05 || length3(el, `border-${side}-width`) > 0 || !["", "none"].includes(styleOf(el, "box-shadow")) || !styleOf(el, "background-clip").includes("text") && !styleOf(el, "-webkit-background-clip").includes("text") && !["", "none"].includes(styleOf(el, "background-image")) && (styleOf(el, "background-size") === "cover" || styleOf(el, "background-image").includes("gradient(") && ["auto", "auto auto", "100% 100%"].includes(styleOf(el, "background-size")));
var separates = (s, el) => borders(el).some(Boolean) || fillDiffers(s, el) || !["", "none"].includes(styleOf(el, "box-shadow"));
var spacer = (s, el) => el.text === "" && !separates(s, el) && !(alpha(el, "background-color") > 0.05 && chain(s, el).slice(1).some((n) => !["", "none"].includes(styleOf(n, "background-image")) && paintsEdge(n, "top"))) && ![el, ...descendants(s, el)].some(
  (n) => /^(img|video|canvas|iframe|svg|input|button)$/.test(n.tag) || n !== el && separates(s, n)
);
var flow = (s, el) => painted(s, el) && !outOfFlow(el) && styleOf(el, "position") !== "sticky" && Number.parseFloat(styleOf(el, "opacity")) > 0.05 && !["inline", "none"].includes(styleOf(el, "display"));
function flowBoxes(s, el, heading) {
  if (styleOf(el, "display") === "contents") return childrenOf(s, el).flatMap((c) => flowBoxes(s, c, heading));
  if (!flow(s, el) || spacer(s, el)) return [];
  if (Math.min(right(el.rect), right(heading.rect)) - Math.max(el.rect.x, heading.rect.x) < 8) return [];
  return [el];
}
function repeats(s, row, heading) {
  const p = parentOf(s, row);
  if (!p) return false;
  const kids = childrenOf(s, p);
  const i = kids.indexOf(row);
  const laysOut = (n) => styleOf(n, "display") !== "none" && !outOfFlow(n) && n.rect.width >= 1 && n.rect.height >= 1 && !spacer(s, n);
  const neighbours = [kids.slice(0, i).reverse().find(laysOut), kids.slice(i + 1).find(laysOut)];
  const path = (n, stop) => {
    const steps = [];
    let current = n;
    while (current !== stop) {
      const parent = parentOf(s, current);
      if (!parent) return [];
      steps.unshift(`${current.tag}:${childrenOf(s, parent).indexOf(current)}`);
      current = parent;
    }
    return steps;
  };
  const shape = (root) => {
    const tags = [];
    let budget = 24;
    const walk = (node, depth) => {
      tags.push(node.tag);
      if (depth === 0) return;
      for (const child of childrenOf(s, node).filter(
        (n) => styleOf(n, "display") !== "none" && !outOfFlow(n) && n.rect.width >= 1 && n.rect.height >= 1
      )) {
        if (budget-- <= 0) return;
        walk(child, depth - 1);
      }
    };
    walk(root, 3);
    return tags;
  };
  const ownPath = path(heading, row).join("/");
  const ownShape = shape(row);
  return neighbours.some((n) => {
    if (!n || n.tag !== row.tag || ![...descendants(s, n)].some((h) => h.tag === heading.tag && path(h, n).join("/") === ownPath))
      return false;
    const other = shape(n);
    const total = ownShape.length + other.length;
    let shared = 0;
    for (const tag of ownShape) {
      const at2 = other.indexOf(tag);
      if (at2 >= 0) {
        shared++;
        other.splice(at2, 1);
      }
    }
    return shared * 2 / total >= 0.7;
  });
}
function neighbour(s, heading, before, start = heading) {
  let cursor = start;
  for (let depth = 0; depth < 20; depth++) {
    const parent = parentOf(s, cursor);
    if (!parent) return null;
    const siblings = childrenOf(s, parent);
    if (!before && cursor !== heading && repeats(s, cursor, heading)) return null;
    const i = siblings.indexOf(cursor);
    const choices = (before ? siblings.slice(0, i) : siblings.slice(i + 1)).flatMap((n) => flowBoxes(s, n, heading)).filter((n) => before ? bottom(n.rect) <= start.rect.y + 2 : n.rect.y >= bottom(heading.rect) - 2).sort((a, b) => before ? bottom(b.rect) - bottom(a.rect) : a.rect.y - b.rect.y);
    const found = choices[0];
    if (found) return found;
    if (parent.tag === "body" || separates(s, parent) || !before && (parent.tag === "main" || parent.attributes["role"] === "main"))
      return null;
    cursor = parent;
  }
  return null;
}
function headingCluster(s, heading, below) {
  let top = heading;
  for (let count = 0; count < 3; count++) {
    const previous2 = neighbour(s, heading, true, top);
    if (!previous2 || isHeading(previous2) || previous2.text.length === 0 || previous2.text.length > 80 || previous2.rect.height > 60)
      break;
    const gap = top.rect.y - bottom(previous2.rect);
    const words = [previous2, ...descendants(s, previous2)].filter((n) => n.ownText !== "");
    const word = words[0] ?? previous2;
    const p = parentOf(s, previous2);
    const opens = p !== null && childrenOf(s, p).filter((n) => styleOf(n, "display") !== "none" && n.rect.width >= 1 && n.rect.height >= 1)[0] === previous2;
    const lines = words.flatMap((n) => textLines(s, n));
    const label = fontSizePx(word) <= fontSizePx(heading) && (fontSizePx(word) <= 14 || styleOf(word, "text-transform") === "uppercase" || length3(word, "letter-spacing") >= fontSizePx(word) * 0.05 || opens && (styleOf(word, "font-style") === "italic" || Number.parseFloat(styleOf(word, "font-weight")) < 400 || styleOf(word, "color") !== styleOf(heading, "color")));
    const subtitle = opens && gap <= 2 && fontSizePx(word) <= fontSizePx(heading) && lines.length <= 1;
    if (gap < 0 || gap >= 28 && !(opens && gap < below && gap <= 64) || !(label || subtitle) || lines.length > 1)
      break;
    top = previous2;
  }
  return top;
}
function rhythmExempt(s, el) {
  if (!flow(s, el) || el.text.length < 3 || !["h2", "h3", "h4"].includes(el.tag) || paintsEdge(el, "top")) return true;
  return chain(s, el).some(
    (a) => ["blockquote", "q", "nav", "footer"].includes(a.tag) || a !== el && cardLike(s, a) && a.rect.height < 200
  );
}
function closesInProse(s, el, heading, textSize) {
  const blocks = [el, ...descendants(s, el)].filter(
    (n) => ["p", "li", "dd", "div"].includes(n.tag) && n.ownText !== "" && flow(s, n)
  );
  const last = blocks.sort((a, b) => bottom(b.rect) - bottom(a.rect))[0];
  return last !== void 0 && last.text.length >= 80 && textLines(s, last).length >= 2 && last.rect.width >= heading.rect.width * 0.5 && fontSizePx(last) < fontSizePx(heading) && fontSizePx(last) <= textSize * 1.25;
}
function separatesBelow(s, el) {
  if (el.tag === "hr" || el.rect.height <= 4) return true;
  let node = el;
  let framed = false;
  for (let depth = 0; depth < 8 && node; depth++) {
    const current = node;
    framed ||= ["top", "left", "right"].some((side) => length3(current, `border-${side}-width`) > 0);
    if (!framed && length3(node, "border-bottom-width") > 0 && node.rect.width >= el.rect.width * 0.9 || /^(img|picture|video|canvas|svg|iframe)$/.test(node.tag) && node.rect.width >= el.rect.width * 0.5 || isHeading(node))
      return true;
    node = [...childrenOf(s, node)].reverse().find(
      (n) => styleOf(n, "display") !== "none" && n.rect.width >= 1 && n.rect.height >= 1 && bottom(n.rect) >= bottom(el.rect) - 2
    );
  }
  return false;
}
function contentBottom(s, el) {
  let node = el;
  for (let depth = 0; depth < 8; depth++) {
    if (paintsEdge(node, "bottom") || /^(img|picture|video|canvas|svg|iframe)$/.test(node.tag))
      return Math.min(bottom(node.rect), bottom(el.rect));
    const lowest = childrenOf(s, node).filter((n) => flow(s, n) && !spacer(s, n)).sort((a, b) => bottom(b.rect) - bottom(a.rect))[0];
    if (!lowest) return Math.min(bottom(el.rect), bottom(node.rect) - Math.max(0, length3(node, "padding-bottom")));
    node = lowest;
  }
  return Math.min(bottom(el.rect), bottom(node.rect));
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/heading-rhythm.ts
var headingRhythm = {
  meta: {
    id: "heading-rhythm",
    name: "Heading crowded against the previous block",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Several headings sit closer to preceding content than to the content they introduce.",
    fixHint: "Give section headings more space above than below so each title binds to its own content."
  },
  check: ({ snapshot }) => {
    const hits = snapshot.elements.flatMap((el) => {
      if (rhythmExempt(snapshot, el)) return [];
      const next = neighbour(snapshot, el, false);
      if (!next) return [];
      const below = Math.max(0, next.rect.y - bottom(el.rect));
      if (below < 6 || below > 160) return [];
      const top = headingCluster(snapshot, el, below);
      const previous2 = neighbour(snapshot, el, true, top);
      if (!previous2 || separatesBelow(snapshot, previous2)) return [];
      const above = Math.max(
        0,
        top.rect.y - contentBottom(snapshot, previous2) + (paintsEdge(top, "top") ? 0 : length3(top, "padding-top"))
      );
      const crowded = above < below * 0.75 && below - above >= 12;
      const body = snapshot.elements.find((n) => n.tag === "body");
      const even = above <= below + 2 && closesInProse(snapshot, previous2, el, Math.max(body ? fontSizePx(body) : 16, fontSizePx(next)));
      return crowded || even ? [
        {
          element: el,
          message: `Heading has ${Math.round(above)}px above and ${Math.round(below)}px below.`,
          snippet: shortSnippet(el)
        }
      ] : [];
    });
    return hits.length >= 2 ? hits : [];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/hover-layout-shift.ts
var TOLERANCE_PX = 0.5;
var BORDER_SHORTHAND_WIDTH = /(?:^|\s)(thin|medium|thick|\d*\.?\d+(?:px|rem|em)|0)(?=\s|$)/i;
var TAILWIND_BORDER_WIDTHS = {
  border: 1,
  "border-0": 0,
  "border-2": 2,
  "border-4": 4,
  "border-8": 8
};
var TAILWIND_FONT_WEIGHTS = {
  "font-thin": 100,
  "font-extralight": 200,
  "font-light": 300,
  "font-normal": 400,
  "font-medium": 500,
  "font-semibold": 600,
  "font-bold": 700,
  "font-extrabold": 800,
  "font-black": 900
};
var TAILWIND_FONT_SIZES = {
  "text-xs": 12,
  "text-sm": 14,
  "text-base": 16,
  "text-lg": 18,
  "text-xl": 20,
  "text-2xl": 24,
  "text-3xl": 30,
  "text-4xl": 36
};
var TAILWIND_TRACKING = {
  "tracking-tighter": -0.05,
  "tracking-tight": -0.025,
  "tracking-normal": 0,
  "tracking-wide": 0.025,
  "tracking-wider": 0.05,
  "tracking-widest": 0.1
};
function isInteractiveControl(el) {
  if (el.tag === "button" || el.tag === "select" || el.tag === "textarea" || el.tag === "summary") return true;
  if (el.tag === "a" && el.attributes["href"] !== void 0) return true;
  if (el.tag === "input" && (el.attributes["type"] ?? "").toLowerCase() !== "hidden") return true;
  if ((el.attributes["role"] ?? "").toLowerCase() === "button") return true;
  const tabindex = el.attributes["tabindex"];
  if (tabindex !== void 0 && !tabindex.trim().startsWith("-")) return true;
  return false;
}
function parseLengthPx(raw, fontSizePx4) {
  const trimmed = raw.trim().replace(/\s*!important\s*$/i, "").toLowerCase();
  if (trimmed === "0" || trimmed === "none" || trimmed === "normal") return 0;
  if (trimmed === "thin") return 1;
  if (trimmed === "medium") return 3;
  if (trimmed === "thick") return 5;
  const m = /^(-?\d*\.?\d+)(px|rem|em)$/.exec(trimmed);
  if (!m) return null;
  const value = Number(m[1]);
  if (Number.isNaN(value)) return null;
  if (m[2] === "px") return value;
  if (m[2] === "rem") return value * 16;
  return value * fontSizePx4;
}
function parseQuadPx(raw, fontSizePx4) {
  const parts2 = raw.trim().replace(/\s*!important\s*$/i, "").split(/\s+/).filter(Boolean);
  if (parts2.length < 1 || parts2.length > 4) return null;
  const nums = [];
  for (const part of parts2) {
    const parsed = parseLengthPx(part, fontSizePx4);
    if (parsed === null) return null;
    nums.push(parsed);
  }
  const [a, b, c, d] = nums;
  if (a === void 0) return null;
  if (b === void 0) return [a, a, a, a];
  if (c === void 0) return [a, b, a, b];
  if (d === void 0) return [a, b, c, b];
  return [a, b, c, d];
}
function parseBorderWidthPx(prop, raw, fontSizePx4) {
  const cleaned = raw.trim().replace(/\s*!important\s*$/i, "").toLowerCase();
  if (cleaned === "none" || cleaned === "0") return 0;
  if (prop.endsWith("-width")) return parseLengthPx(cleaned, fontSizePx4);
  if (/\b(?:none|hidden)\b/.test(cleaned)) return 0;
  const m = BORDER_SHORTHAND_WIDTH.exec(cleaned);
  if (m?.[1]) return parseLengthPx(m[1], fontSizePx4);
  if (/\b(?:solid|dashed|dotted|double|groove|ridge|inset|outset)\b/.test(cleaned)) return 3;
  return null;
}
function parseWeight(raw) {
  const cleaned = raw.trim().replace(/\s*!important\s*$/i, "").toLowerCase();
  if (cleaned === "normal") return 400;
  if (cleaned === "bold") return 700;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function computedPx(el, prop) {
  const raw = styleOf(el, prop).trim().toLowerCase();
  if (raw === "" || raw === "normal" || raw === "none" || raw === "auto") return 0;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : 0;
}
function inspectDeclarations(el, decls) {
  const fontSize = computedPx(el, "font-size") || 16;
  const restBorders = {
    top: computedPx(el, "border-top-width"),
    right: computedPx(el, "border-right-width"),
    bottom: computedPx(el, "border-bottom-width"),
    left: computedPx(el, "border-left-width")
  };
  for (const [prop, raw] of Object.entries(decls)) {
    const borderSideMatch = /^border-(top|right|bottom|left)(?:-width)?$/.exec(prop);
    if (prop === "border" || prop === "border-width") {
      const next = prop === "border-width" ? parseQuadPx(raw, fontSize) : null;
      if (next) {
        const rest = [restBorders.top, restBorders.right, restBorders.bottom, restBorders.left];
        for (let i = 0; i < 4; i++) {
          const nextVal = next[i] ?? 0;
          const restVal = rest[i] ?? 0;
          if (Math.abs(nextVal - restVal) > TOLERANCE_PX) {
            return `border width changes from ${restVal}px to ${nextVal}px`;
          }
        }
      } else {
        const w = parseBorderWidthPx(prop, raw, fontSize);
        if (w !== null) {
          const rest = [restBorders.top, restBorders.right, restBorders.bottom, restBorders.left];
          const changed = rest.find((r) => Math.abs(w - r) > TOLERANCE_PX);
          if (changed !== void 0) return `border width changes from ${changed}px to ${w}px`;
        }
      }
    } else if (borderSideMatch?.[1]) {
      const side = borderSideMatch[1];
      const w = parseBorderWidthPx(prop, raw, fontSize);
      if (w !== null && Math.abs(w - restBorders[side]) > TOLERANCE_PX) {
        return `border-${side}-width changes from ${restBorders[side]}px to ${w}px`;
      }
    } else if (prop === "padding") {
      const next = parseQuadPx(raw, fontSize);
      if (next) {
        const rest = [
          computedPx(el, "padding-top"),
          computedPx(el, "padding-right"),
          computedPx(el, "padding-bottom"),
          computedPx(el, "padding-left")
        ];
        const idx = rest.findIndex((r, i) => Math.abs((next[i] ?? 0) - r) > TOLERANCE_PX);
        if (idx >= 0) return `padding changes from ${rest[idx]}px to ${next[idx]}px`;
      }
    } else if (/^padding-(top|right|bottom|left)$/.test(prop)) {
      const next = parseLengthPx(raw, fontSize);
      const rest = computedPx(el, prop);
      if (next !== null && Math.abs(next - rest) > TOLERANCE_PX) {
        return `${prop} changes from ${rest}px to ${next}px`;
      }
    } else if (prop === "padding-inline" || prop === "padding-block") {
      const next = parseQuadPx(raw, fontSize);
      if (next) {
        const [first, second] = prop === "padding-inline" ? [computedPx(el, "padding-left"), computedPx(el, "padding-right")] : [computedPx(el, "padding-top"), computedPx(el, "padding-bottom")];
        if (Math.abs(next[0] - first) > TOLERANCE_PX || Math.abs(next[1] - second) > TOLERANCE_PX) {
          return `${prop} changes on interaction`;
        }
      }
    } else if (prop === "margin") {
      const next = parseQuadPx(raw, fontSize);
      if (next) {
        const rest = [
          computedPx(el, "margin-top"),
          computedPx(el, "margin-right"),
          computedPx(el, "margin-bottom"),
          computedPx(el, "margin-left")
        ];
        const idx = rest.findIndex((r, i) => Math.abs((next[i] ?? 0) - r) > TOLERANCE_PX);
        if (idx >= 0) return `margin changes from ${rest[idx]}px to ${next[idx]}px`;
      }
    } else if (/^margin-(top|right|bottom|left)$/.test(prop)) {
      const next = parseLengthPx(raw, fontSize);
      const rest = computedPx(el, prop);
      if (next !== null && Math.abs(next - rest) > TOLERANCE_PX) {
        return `${prop} changes from ${rest}px to ${next}px`;
      }
    } else if (prop === "font-weight") {
      const next = parseWeight(raw);
      const rest = parseWeight(styleOf(el, "font-weight")) ?? 400;
      if (next !== null && Math.abs(next - rest) >= 50) {
        return `font-weight changes from ${rest} to ${next}`;
      }
    } else if (prop === "font-size") {
      const next = parseLengthPx(raw, fontSize);
      if (next !== null && Math.abs(next - fontSize) > TOLERANCE_PX) {
        return `font-size changes from ${fontSize}px to ${next}px`;
      }
    } else if (prop === "letter-spacing") {
      const next = parseLengthPx(raw, fontSize);
      const rest = computedPx(el, "letter-spacing");
      if (next !== null && Math.abs(next - rest) > TOLERANCE_PX) {
        return `letter-spacing changes from ${rest}px to ${next}px`;
      }
    }
  }
  return null;
}
function inspectTailwindClasses(el) {
  const classes2 = (el.attributes["class"] ?? "").split(/\s+/).filter(Boolean);
  const fontSize = computedPx(el, "font-size") || 16;
  for (const token of classes2) {
    const m = /^(hover|focus|focus-visible):(.+)$/.exec(token);
    const util = m?.[2];
    if (!m || !util) continue;
    const state = m[1] === "hover" ? "Hovering" : "Focusing";
    const twBorderWidth = TAILWIND_BORDER_WIDTHS[util];
    if (twBorderWidth !== void 0) {
      const rest = computedPx(el, "border-top-width");
      if (Math.abs(twBorderWidth - rest) > TOLERANCE_PX) {
        return { state, cause: `${token} changes border width from ${rest}px to ${twBorderWidth}px` };
      }
    }
    const sideBorder = /^border-[trblxyse](?:-(\d+))?$/.exec(util);
    if (sideBorder) {
      const next = sideBorder[1] ? Number(sideBorder[1]) : 1;
      const rest = computedPx(el, "border-top-width");
      if (Math.abs(next - rest) > TOLERANCE_PX) {
        return { state, cause: `${token} changes border width` };
      }
    }
    const pad = /^(p|px|py|pt|pr|pb|pl)-(\d+(?:\.\d+)?)$/.exec(util);
    if (pad) {
      const next = Number(pad[2]) * 4;
      const rest = pad[1] === "px" || pad[1] === "pl" ? computedPx(el, "padding-left") : pad[1] === "pr" ? computedPx(el, "padding-right") : pad[1] === "pb" ? computedPx(el, "padding-bottom") : computedPx(el, "padding-top");
      if (Math.abs(next - rest) > TOLERANCE_PX) {
        return { state, cause: `${token} changes padding from ${rest}px to ${next}px` };
      }
    }
    const margin = /^(-?)(m|mx|my|mt|mr|mb|ml)-(\d+(?:\.\d+)?)$/.exec(util);
    if (margin) {
      const next = (margin[1] === "-" ? -1 : 1) * Number(margin[3]) * 4;
      const rest = margin[2] === "mx" || margin[2] === "ml" ? computedPx(el, "margin-left") : margin[2] === "mr" ? computedPx(el, "margin-right") : margin[2] === "mb" ? computedPx(el, "margin-bottom") : computedPx(el, "margin-top");
      if (Math.abs(next - rest) > TOLERANCE_PX) {
        return { state, cause: `${token} changes margin from ${rest}px to ${next}px` };
      }
    }
    const twWeight = TAILWIND_FONT_WEIGHTS[util];
    if (twWeight !== void 0) {
      const rest = parseWeight(styleOf(el, "font-weight")) ?? 400;
      if (Math.abs(twWeight - rest) >= 50) {
        return { state, cause: `${token} changes font-weight from ${rest} to ${twWeight}` };
      }
    }
    const twSize = TAILWIND_FONT_SIZES[util];
    if (twSize !== void 0 && Math.abs(twSize - fontSize) > TOLERANCE_PX) {
      return { state, cause: `${token} changes font-size from ${fontSize}px to ${twSize}px` };
    }
    const twTracking = TAILWIND_TRACKING[util];
    if (twTracking !== void 0) {
      const next = twTracking * fontSize;
      const rest = computedPx(el, "letter-spacing");
      if (Math.abs(next - rest) > TOLERANCE_PX) {
        return { state, cause: `${token} changes letter-spacing` };
      }
    }
  }
  return null;
}
function stateRules(snapshot) {
  const out = [];
  for (const [selector, decls] of cssCandidates(snapshot)) {
    if (/::?(?:before|after)\b/.test(selector)) continue;
    const stateMatch = /:(hover|focus-visible|focus)\b/.exec(selector);
    if (!stateMatch) continue;
    const baseSelector = selector.replace(/:(?:hover|focus-visible|focus|active)\b/g, "").trim();
    if (!baseSelector) continue;
    const state = stateMatch[1] === "hover" ? "Hovering" : "Focusing";
    out.push({ state, baseSelector, decls });
  }
  return out;
}
var hoverLayoutShift = {
  meta: {
    id: "hover-layout-shift",
    name: "Layout shifts on hover or focus",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Hovering or focusing a control changes layout geometry (border width, padding, margin, font weight, font size, or letter spacing) instead of paint or transform.",
    fixHint: "Keep every interactive state the same size as rest; reserve border width with transparent at rest or change color, shadow, outline, or transform instead."
  },
  check: ({ snapshot }) => {
    const rules = stateRules(snapshot);
    const hits = [];
    for (const el of snapshot.elements) {
      if (!isInteractiveControl(el) || !painted(snapshot, el)) continue;
      let found = null;
      for (const rule of rules) {
        if (!matchesSelector(snapshot, el, rule.baseSelector)) continue;
        const cause = inspectDeclarations(el, rule.decls);
        if (cause) {
          found = { state: rule.state, cause };
          break;
        }
      }
      if (!found) found = inspectTailwindClasses(el);
      if (!found) continue;
      const label = el.text || el.attributes["aria-label"] || el.selector;
      hits.push({
        element: el,
        message: `${found.state} "${label.slice(0, 40)}" shifts layout: ${found.cause}.`,
        snippet: shortSnippet(el)
      });
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/monotonous-spacing.ts
var monotonousSpacing = {
  meta: {
    id: "monotonous-spacing",
    name: "Monotonous spacing",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "One spacing value dominates the page instead of separating related groups from sections.",
    fixHint: "Keep related items close and give separate sections a larger gap."
  },
  check: ({ snapshot }) => {
    const values = [];
    const css = [...snapshot.cssText, ...snapshot.elements.map((el) => el.attributes["style"] ?? "")].join("\n");
    for (const m of css.matchAll(/(?:padding|margin)(?:-(?:top|right|bottom|left))?\s*:\s*(\d+)px/gi)) {
      const v = Number(m[1]);
      if (v > 0 && v < 200) values.push(v);
    }
    for (const m of css.matchAll(/(?:gap|row-gap|column-gap)\s*:\s*(\d+)px/gi)) values.push(Number(m[1]));
    for (const el of snapshot.elements) {
      for (const m of (el.attributes["class"] ?? "").matchAll(
        /\b(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap)-(\d+)\b/g
      ))
        values.push(Number(m[1]) * 4);
    }
    for (const m of css.matchAll(/(?:padding|margin)(?:-(?:top|right|bottom|left))?\s*:\s*(\d*\.?\d+)rem/gi)) {
      const v = Math.round(Number(m[1]) * 16);
      if (v > 0 && v < 200) values.push(v);
    }
    const rounded = values.map((v) => Math.round(v / 4) * 4);
    if (rounded.length < 10) return [];
    const counts = /* @__PURE__ */ new Map();
    for (const v of rounded) counts.set(v, (counts.get(v) ?? 0) + 1);
    const dominant2 = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (!dominant2 || dominant2[0] === 0 || dominant2[1] / rounded.length <= 0.6 || [...counts.keys()].filter((v) => v > 0).length > 3)
      return [];
    return [
      {
        element: null,
        message: `${dominant2[0]}px accounts for ${dominant2[1]} of ${rounded.length} spacing declarations.`,
        snippet: `${Math.round(dominant2[1] / rounded.length * 100)}% repeated spacing`
      }
    ];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/support/declared-mockups.ts
var hidden3 = (el) => el.attributes["inert"] !== void 0 || el.attributes["aria-hidden"] === "true";
var shown2 = (s, el) => el.rect.width > 0 && el.rect.height > 0 && styleOf(el, "visibility") !== "hidden" && chain(s, el).every((n) => styleOf(n, "display") !== "none");
var squash3 = (text) => text.replace(/\s/g, "");
var parts = (el) => `${el.attributes["class"] ?? ""} ${el.attributes["id"] ?? ""}`.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[\s_-]+/);
function declaredMockups(s) {
  const pageChars = s.elements.filter((n) => shown2(s, n)).reduce((sum, n) => sum + squash3(n.ownText).length, 0);
  const modals = s.elements.filter(
    (n) => !hidden3(n) && shown2(s, n) && (n.attributes["aria-modal"] === "true" || hasRole(n, ["dialog", "alertdialog"]) || n.tag === "dialog" && n.attributes["open"] !== void 0)
  );
  return new Set(
    s.elements.filter((root) => {
      if (!hidden3(root) || root.rect.width < 120 || root.rect.height < 80 || /^(html|body|main|header|footer|nav|aside|section|article|form|dialog|li|tr|td|th|tbody|thead|table|details|summary)$/.test(
        root.tag
      ))
        return false;
      if ((root.attributes["role"] ?? "").split(/\s+/).some((r) => r !== "" && !["presentation", "none", "img", "figure", "group"].includes(r)))
        return false;
      if (root.attributes["aria-modal"] !== void 0 || root.attributes["data-aria-hidden"] !== void 0 || /^(fixed|sticky)$/.test(styleOf(root, "position")))
        return false;
      if (parts(root).some(
        (p2) => /^(clone|clones|cloned|copy|duplicate|dup|carousel|embla|flicking|glide|keen|slick|slide|slider|slides|splide|swiper|marquee|ticker|menu|submenu|dropdown|popup|popover|modal|drawer|dialog|tooltip|toast|offcanvas|overlay|nav|navbar|navigation|panel|tab|tabpanel|accordion|collapse|collapsible|intro|splash|loader|preloader|loading|banner|cookie|cookies|consent|sidebar|sidenav|toc)$/.test(
          p2
        )
      ))
        return false;
      const path = chain(s, root).slice(1);
      if (path.some((n) => /^(h[1-6]|p|a|button|label|summary|legend|caption|figcaption|blockquote|q)$/.test(n.tag)))
        return false;
      const nodes = [root, ...descendants(s, root)];
      if (nodes.length > 3e3 || nodes.some((n) => n.tag === "h1")) return false;
      const runs = nodes.filter((n) => shown2(s, n) && squash3(n.ownText) !== "");
      if (runs.length < 3 || runs.reduce((sum, n) => sum + squash3(n.ownText).length, 0) * 2 >= pageChars) return false;
      const fields = nodes.filter(
        (n) => /^(input|select|textarea)$/.test(n.tag) && !(n.tag === "input" && n.attributes["type"] === "hidden")
      );
      const links = runs.filter(
        (n) => chain(s, n).some((a) => a.tag === "a" && (a.attributes["href"] ?? "").trim() !== "")
      );
      if (fields.length >= 2 || fields.length > 0 && nodes.some((n) => n.tag === "label") || links.length * 2 >= runs.length)
        return false;
      if (modals.some((n) => !nodes.includes(n) && !path.includes(n))) return false;
      const text = squash3(root.text);
      if (text !== "" && path.some((n) => squash3(n.attributes["aria-label"] ?? "").includes(text))) return false;
      const p = parentOf(s, root);
      return !p || !childrenOf(s, p).some((peer) => {
        if (peer === root) return false;
        const classes2 = (root.attributes["class"] ?? "").split(/\s+/).filter(Boolean);
        const peerClasses = (peer.attributes["class"] ?? "").split(/\s+/).filter(Boolean);
        const sameShape = peer.tag === root.tag && classes2.length === 0 === (peerClasses.length === 0) && classes2.every((c) => peerClasses.includes(c));
        if (shown2(s, peer) && !hidden3(peer) && sameShape || text !== "" && squash3(peer.text) === text) return true;
        const alternative = peer.rect.width <= 1 || peer.rect.height <= 1 || /sr-only|visually-?hidden|screen-?reader|a11y-hidden|hidden-visually/.test(ident(peer));
        return shown2(s, peer) && alternative && peer.text.trim() !== "" && !/\b(demo|demonstration|illustrat\w*|interface|screen ?shots?|mock-?ups?|graphic|animation|animated|preview|image|video|visual|diagram|depict\w*|shows|showing|displayed)\b/i.test(
          peer.text
        );
      });
    })
  );
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/nested-cards.ts
var nestedCards = {
  meta: {
    id: "nested-cards",
    name: "Nested cards",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A bordered or raised card sits inside another card and adds an unnecessary surface.",
    fixHint: "Flatten the inner group with spacing, typography, or a divider instead of another card frame."
  },
  check: ({ snapshot }) => {
    const mockups = declaredMockups(snapshot);
    const candidates = snapshot.elements.filter((el) => {
      if ([el, ...ancestors(snapshot, el)].some((a) => mockups.has(a)) || !painted(snapshot, el) || !cardLike(snapshot, el) || !hasBorderOrShadow(el) || outOfFlow(el) || hasRole(el, ["menu", "listbox", "tablist", "radiogroup", "toolbar"]) || /(?:^|[\s_-])(?:popover|dropdown|tooltip)(?:$|[\s_-])/.test(ident(el)) || el.text.length < 10 || el.rect.width < 50 || el.rect.height < 30 || /^(inline|contents)$/.test(styleOf(el, "display")) || labelBox(snapshot, el) || fieldBox(snapshot, el) || controlStrip(snapshot, el))
        return false;
      const outer = [...ancestors(snapshot, el)].find((a) => cardLike(snapshot, a) && !pageFrame(snapshot, a));
      return outer !== void 0 && !sharesEdges(snapshot, el, outer) && !dialogCard(snapshot, outer) && !embeddedFrame(snapshot, el, outer);
    });
    const panels = /* @__PURE__ */ new Set();
    return candidates.filter((el) => ![...descendants(snapshot, el)].some((d) => candidates.includes(d))).filter((el) => {
      if (isIgnored(snapshot, el, "nested-cards")) return false;
      const outer = [...ancestors(snapshot, el)].find((a) => cardLike(snapshot, a) && !pageFrame(snapshot, a));
      const picture = [...ancestors(snapshot, el)].some((a) => a.tag !== "svg" && hasRole(a, ["img"]));
      const key = `${outer?.index}:${picture}`;
      if (panels.has(key)) return false;
      panels.add(key);
      return true;
    }).map((el) => ({
      element: el,
      message: "A separately framed card is nested inside another card.",
      snippet: shortSnippet(el)
    }));
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/support/line-breaks.ts
function authoredBreak(s, el) {
  if (/^(pre|pre-wrap|pre-line|break-spaces)$/.test(styleOf(el, "white-space"))) return true;
  return [...descendants(s, el)].some(
    (n) => n.tag === "br" || !["inline", "contents", "none"].includes(styleOf(n, "display"))
  );
}
function measuredLines(s, el) {
  if (!painted(s, el) || authoredBreak(s, el)) return [];
  const lines = textLines(s, el);
  const widest = [...lines].sort((a, b) => b.width - a.width)[0];
  if (!widest || lines.some((r) => right(r) <= widest.x || r.x >= right(widest))) return [];
  for (const c of chain(s, el).slice(0, 5)) {
    if (/^(hidden|clip)$/.test(styleOf(c, "overflow-y")) && lines.some((r) => r.y + r.height / 2 > bottom(c.rect) - length3(c, "border-bottom-width")))
      return [];
  }
  return lines;
}
var wrapIs = (el, value) => (styleOf(el, "text-wrap-style") || styleOf(el, "text-wrap")).split(/\s+/).includes(value);
var wordsOf = (el) => el.text.replace(/[\u00ad\u200b]/g, "").trim().split(/\s+/).filter(Boolean);
function oneFace(s, el) {
  return [...descendants(s, el)].every(
    (n) => !["img", "svg", "canvas", "video", "input"].includes(n.tag) && (styleOf(n, "font-family") === styleOf(el, "font-family") && fontSizePx(n) === fontSizePx(el) || n.ownText === "")
  );
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/straggler.ts
var straggler = {
  meta: {
    id: "straggler",
    name: "Straggler",
    category: "quality",
    severity: "advisory",
    engine: "page",
    description: "A paragraph leaves one short word on its last line.",
    fixHint: "Use text-wrap: pretty or edit the ending so the last line has company."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (!["p", "li", "dd", "blockquote", "figcaption"].includes(el.tag) || wrapIs(el, "pretty") || !oneFace(snapshot, el))
      return [];
    const lines = measuredLines(snapshot, el);
    const tail = lines.at(-1);
    const words = wordsOf(el);
    const last = words.at(-1);
    const before = words.at(-2);
    if (lines.length < 2 || !tail || !last || !before || words.length < 3 || /[\u3000-\u9fff\uac00-\ud7af]/.test(el.text) || lines.length <= 6 && wrapIs(el, "balance"))
      return [];
    const widest = Math.max(...lines.map((l) => l.width));
    const sum = lines.reduce((n, l) => n + l.width, 0);
    const perPx = el.text.replace(/[\u00ad\u200b]/g, "").length / sum;
    if (tail.width > widest * 0.3 || widest * perPx < 30 || el.text.endsWith(`${before}\xA0${last}`)) return [];
    const tailChars = tail.width * perPx;
    if (tailChars > last.length + 1.5 || tailChars >= last.length + before.length + 1) return [];
    return [
      {
        element: el,
        message: `"${last}" appears alone on the last of ${lines.length} lines.`,
        snippet: shortSnippet(el)
      }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/text-occlusion.ts
var layered = (s, el) => chain(s, el).some((n) => /^(absolute|fixed|sticky)$/.test(styleOf(n, "position")));
var pinned = (s, el) => chain(s, el).some((n) => /^(fixed|sticky)$/.test(styleOf(n, "position")));
var opaque = (el) => alpha(el, "background-color") > 0.6 || borders(el).filter(Boolean).length >= 2;
var z = (s, el) => chain(s, el).reduce((sum, n) => sum + (Number.parseInt(styleOf(n, "z-index"), 10) || 0), 0);
function visibleLines(s, el) {
  return el.lineRects.flatMap((line) => {
    let x = Math.max(0, line.x);
    let y = Math.max(0, line.y);
    let end = Math.min(s.viewport.width, right(line));
    let low = Math.min(s.viewport.height, bottom(line));
    for (const c of chain(s, el)) {
      if (clipsX(c)) {
        x = Math.max(x, c.rect.x);
        end = Math.min(end, right(c.rect));
      }
      if (clipsY(c)) {
        y = Math.max(y, c.rect.y);
        low = Math.min(low, bottom(c.rect));
      }
    }
    return end - x >= 6 && low - y >= 6 ? [{ x, y, width: end - x, height: low - y }] : [];
  });
}
var textOcclusion = {
  meta: {
    id: "text-occlusion",
    name: "Text occluded by an overlapping element",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "An overlapping surface or text run covers readable words.",
    fixHint: "Separate the layers, remove leaking inline padding, or position the text outside the overlapping surface."
  },
  check: ({ snapshot }) => {
    const hits = [];
    const nodes = snapshot.elements.filter((n) => painted(snapshot, n));
    for (const el of nodes) {
      if ([...el.ownText].length < 2 || el.rect.width < 6 || el.rect.height < 6 || el.lineRects.every((r) => r.height <= 1) || alpha(el, "color") <= 0.02 || chain(snapshot, el).reduce((opacity3, n) => opacity3 * (Number.parseFloat(styleOf(n, "opacity")) || 0), 1) <= 0.02 || /blur\((?:[4-9]|\d{2,})px\)/.test(styleOf(el, "filter")))
        continue;
      const lines = visibleLines(snapshot, el);
      const total = lines.reduce((n, r) => n + r.width * r.height, 0);
      if (total === 0) continue;
      const full = bounds(el.lineRects);
      const visible2 = bounds(lines);
      if (full && visible2 && (visible2.width / full.width < 0.25 || el.lineRects.length === 1 && visible2.height / full.height < 0.5))
        continue;
      const related = /* @__PURE__ */ new Set([...chain(snapshot, el), ...descendants(snapshot, el)]);
      const cover = nodes.find((other) => {
        if (related.has(other) || pinned(snapshot, other) || /^(img|video|canvas|picture)$/.test(other.tag) || styleOf(other, "pointer-events") === "none")
          return false;
        const text = other.ownText.length >= 2 && other.lineRects.some((r) => r.height > 1);
        if (!opaque(other) && !text) return false;
        if (text && !layered(snapshot, el) && !layered(snapshot, other)) return false;
        if (z(snapshot, other) < z(snapshot, el) || z(snapshot, other) === z(snapshot, el) && other.index < el.index && !text)
          return false;
        if (other.ownText === el.ownText && styleOf(other, "font-family") === styleOf(el, "font-family") && Math.abs(other.rect.x - el.rect.x) < 1 && Math.abs(other.rect.y - el.rect.y) < 1 && !opaque(other))
          return false;
        const regions = opaque(other) ? [other.rect] : other.lineRects;
        let covered2 = 0;
        for (const line of lines) {
          for (const r of regions) {
            if (!intersects(line, r)) continue;
            covered2 += (Math.min(right(line), right(r)) - Math.max(line.x, r.x)) * (Math.min(bottom(line), bottom(r)) - Math.max(line.y, r.y));
          }
        }
        return covered2 / total >= (opaque(other) ? 0.3 : 0.45);
      });
      if (cover) hits.push({ element: el, message: `Text overlaps ${cover.selector}.`, snippet: shortSnippet(el) });
    }
    for (const el of nodes) {
      if (styleOf(el, "display") !== "inline" || !opaque(el)) continue;
      const padding = Math.max(length3(el, "padding-top"), length3(el, "padding-bottom"));
      if (padding < 12) continue;
      const expanded = { ...el.rect, y: el.rect.y - padding, height: el.rect.height + padding * 2 };
      const siblings = nodes.filter((n) => n.parent === el.parent && n !== el);
      if (siblings.some((n) => n.lineRects.some((r) => intersects(expanded, r)))) {
        hits.push({
          element: el,
          message: "Inline vertical padding paints over nearby content.",
          snippet: shortSnippet(el)
        });
      }
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/text-overflow.ts
var truncates = (el) => !["inline", "contents"].includes(styleOf(el, "display")) && clipsX(el) && (!["", "clip"].includes(styleOf(el, "text-overflow")) || Number.parseInt(styleOf(el, "-webkit-line-clamp"), 10) > 0);
function harm(s, el, box, text) {
  const code = chain(s, el).some((n) => ["pre", "code"].includes(n.tag));
  const tolerance = fontSizePx(el) * 0.25;
  let cut = false;
  for (const c of chain(s, el)) {
    if (styleOf(c, "display") === "inline" || !clipsX(c)) continue;
    const clip = clipRect(c);
    if (text.x < clip.x - 1 || right(text) > right(clip) + 1) {
      if (!code) return true;
      if (text.x < clip.x - 1 && clip.x > tolerance || right(text) > right(clip) + 1 && right(clip) < s.viewport.width - tolerance)
        cut = true;
    }
  }
  if (cut) return false;
  if (text.x <= tolerance || right(text) >= s.viewport.width - tolerance) return true;
  const related = /* @__PURE__ */ new Set([...chain(s, el), ...descendants(s, el)]);
  return s.elements.some((other) => {
    if (related.has(other) || !painted(s, other) || other.rect.width <= 2 || other.rect.height <= 2) return false;
    if (other.ownText === "" && !/^(img|video|canvas|svg|picture)$/.test(other.tag) && alpha(other, "background-color") < 0.25 && !borders(other).some(Boolean) && ["", "none"].includes(styleOf(other, "background-image")))
      return false;
    const r = other.rect;
    if (r.x <= box.x && right(r) >= right(box) && r.y <= box.y && bottom(r) >= bottom(box)) return false;
    return intersects(text, r) && (right(r) > right(box) && r.x < right(text) || r.x < box.x && right(r) > text.x);
  });
}
var textOverflow = {
  meta: {
    id: "text-overflow",
    name: "Content overflowing its container",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "Text spills out of its box into a clip, another element, or the viewport edge.",
    fixHint: "Allow wrapping, constrain the content width, or provide a deliberate horizontal scroll region."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (el.ownText === "" || /^(input|textarea|select|option|svg|path|script|style)$/.test(el.tag) || !painted(snapshot, el))
      return [];
    const path = chain(snapshot, el);
    if (path.some((n) => n.tag === "svg")) return [];
    if (openingWidth(snapshot, el)) return [];
    const code = path.some((n) => ["pre", "code", "samp", "kbd"].includes(n.tag));
    if (path.some((n) => scrollsX(n) && !(code && n !== el && shell(snapshot, n))) || path.some(truncates)) return [];
    const text = bounds(textLines(snapshot, el));
    if (!text) return [];
    if (path.some((c) => clipsY(c) && (text.y >= bottom(clipRect(c)) || bottom(text) <= clipRect(c).y))) return [];
    if (path.some(
      (c) => styleOf(c, "display") !== "inline" && clipsX(c) && (right(text) <= clipRect(c).x || text.x >= right(clipRect(c)))
    ))
      return [];
    const box = styleOf(el, "display") === "inline" ? path.slice(1).find((c) => c.scroll.clientWidth > 0 && styleOf(c, "display") !== "inline") ?? el : el;
    const start = box.rect.x + length3(box, "border-left-width");
    const end = start + (box.scroll.clientWidth > 0 ? box.scroll.clientWidth : box.rect.width);
    const generated = [el.before, el.after].some(
      (p) => p !== null && /["'][^"']+["']/.test(p.style["content"] ?? "") && p.style["display"] !== "none"
    );
    const reach = generated && el.scroll.scrollWidth > el.scroll.clientWidth ? { ...text, width: Math.max(text.width, el.scroll.scrollWidth) } : text;
    const delta = Math.max(right(reach) - end, start - reach.x);
    const drawn = alpha(box, "background-color") > 0 || borders(box).some(Boolean);
    const pastContent = Math.max(
      right(text) - end + length3(box, "padding-right"),
      start + length3(box, "padding-left") - text.x
    );
    const paintedSpill = !code && drawn && !clipsX(box) && delta < 16 && delta >= Math.max(fontSizePx(el) * 0.25, 2) && pastContent >= 15;
    if (!(delta >= 16 && harm(snapshot, el, box.rect, reach) || paintedSpill)) return [];
    return [
      { element: el, message: `Text extends ${Math.round(delta)}px past its container.`, snippet: shortSnippet(el) }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/unbalanced-heading.ts
var unbalancedHeading = {
  meta: {
    id: "unbalanced-heading",
    name: "Unbalanced heading",
    category: "quality",
    severity: "advisory",
    engine: "page",
    description: "The last line of a heading is much shorter than the line above.",
    fixHint: "Use text-wrap: balance or rewrite the heading to keep its lines near even."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (!isHeading(el) || wrapIs(el, "balance") || wordsOf(el).length < 3) return [];
    const lines = measuredLines(snapshot, el);
    const tail = lines.at(-1);
    const above = lines.at(-2);
    if (lines.length < 2 || lines.length > 3 || !tail || !above || tail.width >= above.width * 0.35) return [];
    const widest = Math.max(...lines.map((l) => l.width));
    const total = lines.reduce((n, l) => n + l.width, 0);
    if (oneFace(snapshot, el) && widest * el.text.length / total < 20) return [];
    return [
      {
        element: el,
        message: `The last line is ${Math.round(tail.width / above.width * 100)}% as wide as the line above.`,
        snippet: shortSnippet(el)
      }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/viewport-reflow.ts
function reaches(s, el) {
  let end = Math.max(right(el.rect), ...el.lineRects.map(right));
  if (clipsX(el)) end = right(el.rect);
  for (const ancestor of chain(s, el).slice(1)) {
    if (clipsX(ancestor) && ancestor.tag !== "body") end = Math.min(end, right(ancestor.rect));
  }
  return end;
}
var viewportReflow = {
  meta: {
    id: "viewport-reflow",
    name: "Viewport reflow",
    category: "quality",
    severity: "error",
    engine: "page",
    description: "The document is wider than the viewport and requires sideways scrolling.",
    fixHint: "Constrain the widest content, allow long tokens to wrap, and keep intentional horizontal scrolling inside its own region."
  },
  check: ({ snapshot }) => {
    if (snapshot.document.scrollWidth <= snapshot.document.clientWidth) return [];
    const widest = snapshot.elements.filter(
      (el) => painted(snapshot, el) && reaches(snapshot, el) > snapshot.document.clientWidth && !chain(snapshot, el).slice(1).some((n) => n.tag !== "body" && scrollsX(n))
    ).sort((a, b) => reaches(snapshot, b) - reaches(snapshot, a))[0];
    return [
      {
        element: null,
        message: `Document width ${snapshot.document.scrollWidth}px exceeds ${snapshot.document.clientWidth}px${widest ? `; furthest element ${widest.selector} ends at ${reaches(snapshot, widest)}px` : ""}.`,
        snippet: widest ? shortSnippet(widest) : `${snapshot.document.scrollWidth}px / ${snapshot.document.clientWidth}px`
      }
    ];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/layout/index.ts
var LAYOUT_RULES = [
  nestedCards,
  monotonousSpacing,
  edgeFlushCards,
  textOcclusion,
  firstViewportColumnOverflow,
  crampedPadding,
  bodyTextViewportEdge,
  textOverflow,
  clippedOverflowContainer,
  headingRhythm,
  hoverLayoutShift,
  straggler,
  unbalancedHeading,
  contentHiddenAtRest,
  viewportReflow
];

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/hard-offset-shadow.ts
var MIN_OFFSET_PX = 4;
var hardOffsetShadow = {
  meta: {
    id: "hard-offset-shadow",
    name: "Hard offset shadow",
    category: "quality",
    severity: "advisory",
    engine: "page",
    description: "A visible shadow displaced by 4px or more with no blur: a neobrutalist costume unless the brief chose that direction.",
    fixHint: 'Use an elevation shadow with a y-offset and a soft blur, or waive it with data-detect-ignore="hard-offset-shadow" when neobrutalism is the brief.'
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (!isRendered(snapshot, el)) return [];
    const hard = parseShadow(styleOf(el, "box-shadow")).find(
      (l) => !l.inset && l.color.a > 0 && l.blur === 0 && Math.max(Math.abs(l.x), Math.abs(l.y)) >= MIN_OFFSET_PX && l.spread > -Math.max(Math.abs(l.x), Math.abs(l.y))
    );
    if (!hard) return [];
    return [{ element: el, message: `box-shadow ${hard.x}px ${hard.y}px with no blur`, snippet: shortSnippet(el) }];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/support/borders.ts
function borderHits(s, e, rule) {
  if (!visible(s, e) || borderSafe.has(e.tag) || e.rect.width < 20 || e.rect.height < 20 || context(
    s,
    e,
    (a) => ["status", "alert", "alertdialog", "log"].includes(a.attributes["role"] ?? "") || ["polite", "assertive"].includes(a.attributes["aria-live"] ?? "")
  ))
    return [];
  const rs = radii(e), min = Math.min(e.rect.width, e.rect.height);
  if (Math.max(e.rect.width, e.rect.height) <= min * 1.1 && rs.every((r) => r >= min / 2 - 0.5)) return [];
  const widths = sides.map((side) => length2(styleOf(e, "border-" + side + "-width")));
  return sides.flatMap((side, i) => {
    const w = widths[i] ?? 0, other = Math.max(...widths.filter((_, j) => i !== j));
    if (w < 2 || !(other <= 1 || w >= other * 2) || !borderAccent(styleOf(e, "border-" + side + "-color"))) return [];
    const lateral = i === 1 || i === 3;
    const id = lateral ? "side-tab" : (rs[0] ?? 0) > 0 ? "border-accent-on-rounded" : "side-tab";
    if (id !== rule || lateral && !roundedAway(e, i) || !lateral && (rs[0] ?? 0) === 0 && (w < 3 || w > 12 || !roundedAway(e, i) || context(s, e, selected)))
      return [];
    return [{ element: e, message: "Accent border on the " + side + " edge (" + w + "px)", snippet: shortSnippet(e) }];
  });
}
function stripeHit(s, e) {
  if (!visible(s, e) || e.rect.width <= 40 || e.rect.height < 16) return [];
  const hosts = [e, ...ancestors(s, e)];
  if (hosts.some((a) => ["nav", "blockquote", "pre"].includes(a.tag))) return [];
  const rowNode = (a) => ["tr", "td", "th"].includes(a.tag) || ["row", "cell", "gridcell", "rowheader"].includes(a.attributes["role"] ?? "") || /(?:^|[\s_-])(?:row|cell)(?:$|[\s_-])/.test(a.attributes["class"] ?? "");
  const row = rowNode(e) && !(!["tr", "td", "th"].includes(e.tag) && !e.attributes["role"] && radii(e).some((r) => r > 0));
  const rowHosts = row ? hosts.filter(rowNode) : [e];
  if (rowHosts.some(selected) || !row && (borderSafe.has(e.tag) || context(s, e, selected))) return [];
  const status = rowHosts.some(
    (a) => a.attributes["data-state"] !== void 0 || a.attributes["data-status"] !== void 0 || a.attributes["aria-invalid"] === "true" || /(?:is-|has-|--)[a-z]/.test(a.attributes["class"] ?? "")
  );
  const bg = parseColor(styleOf(e, "background-color"));
  const bare = (bg === null || bg.a < 0.1) && ["none", ""].includes(styleOf(e, "background-image"));
  const shadows = parseShadow(styleOf(e, "box-shadow"));
  const inset = shadows.length === 1 ? shadows[0] : void 0;
  if (inset?.inset && inset.blur === 0 && inset.spread === 0 && chroma("rgb(" + inset.color.r + " " + inset.color.g + " " + inset.color.b + " / " + inset.color.a + ")")) {
    const axis = inset.x !== 0 && inset.y === 0 ? inset.x > 0 ? 3 : 1 : inset.y !== 0 && inset.x === 0 ? inset.y > 0 ? 0 : 2 : -1;
    const w = Math.max(Math.abs(inset.x), Math.abs(inset.y));
    if (axis >= 0 && (row ? (axis === 1 || axis === 3) && w >= 2 && w <= 6 && (status || bare) : w >= 3 && w <= 12 && roundedAway(e, axis)))
      return [{ element: e, message: "Inset accent stripe (" + w + "px)", snippet: shortSnippet(e) }];
  }
  if (row && (status || bare)) {
    const drawn = sides.map(
      (side) => length2(styleOf(e, "border-" + side + "-width")) > 0 && !["none", "hidden", ""].includes(styleOf(e, "border-" + side + "-style"))
    );
    for (const i of [3, 1]) {
      const side = sides[i] ?? "left", w = length2(styleOf(e, "border-" + side + "-width"));
      if (drawn[0] && drawn[2]) continue;
      if (drawn[i] && w >= 2 && w <= 6 && chroma(styleOf(e, "border-" + side + "-color")) && (status || drawn.filter(Boolean).length === 1))
        return [{ element: e, message: "Row accent border (" + w + "px)", snippet: shortSnippet(e) }];
    }
  }
  if (!row && !borderSafe.has(e.tag)) {
    const stripes = [e.before, e.after].flatMap(
      (p) => p ? [{ style: p.style, width: length2(p.style["width"] ?? ""), height: length2(p.style["height"] ?? "") }] : []
    );
    for (const p of stripes) {
      if (!["absolute", "fixed"].includes(p.style["position"] ?? "") || !chroma(p.style["background-color"] ?? "") || p.style["display"] === "none" || Number(p.style["opacity"] ?? 1) <= 0.01)
        continue;
      const hugs = (side) => Math.abs(length2(p.style[side] ?? "")) <= 2;
      const axis = p.width >= 2 && p.width <= 12 && p.height >= Math.max(e.rect.height - 44, e.rect.height / 2) ? hugs("left") ? 3 : hugs("right") ? 1 : -1 : p.height >= 3 && p.height <= 12 && p.width >= Math.max(e.rect.width - 44, e.rect.width / 2) ? hugs("top") ? 0 : hugs("bottom") ? 2 : -1 : -1;
      if (axis >= 0 && roundedAway(e, axis))
        return [{ element: e, message: "Positioned accent stripe", snippet: shortSnippet(e) }];
    }
  }
  return [];
}
function childStripeHit(s, e) {
  if (!["div", "span"].includes(e.tag) || e.children.length > 0 || e.text.trim() !== "" || !visible(s, e)) return [];
  const p = parentOf(s, e);
  if (!p || ["body", "html", "h1", "h2", "h3", "h4", "h5", "h6"].includes(p.tag) || p.rect.width < 40 || p.rect.height < 20)
    return [];
  if (context(
    s,
    e,
    (a) => ["nav", "blockquote", "pre", "table", "button", "a", "select", "progress", "meter"].includes(a.tag) || ["progressbar", "slider", "scrollbar", "separator", "tablist", "status", "alert"].includes(
      a.attributes["role"] ?? ""
    ) || selected(a)
  ))
    return [];
  const { width: w, height: h, x } = e.rect, host = p.rect;
  const side = Math.abs(x - host.x) <= 3 ? 3 : Math.abs(host.x + host.width - x - w) <= 3 ? 1 : -1;
  if (side < 0 || w < 2 || w > 12 || h < Math.max(host.height - 44, host.height * 0.5) || !roundedAway(p, side) || !chroma(styleOf(e, "background-color")))
    return [];
  return [{ element: e, message: w + "px accent stripe child", snippet: shortSnippet(e) }];
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/color/support/page-ignore.ts
function pageIgnored(snapshot, el, rule) {
  return isIgnored(snapshot, el, rule) || [el, ...ancestors(snapshot, el)].some(
    (node) => IGNORE_ATTRIBUTES.some((name) => (node.attributes[name] ?? "").split(/[\s,]+/).includes("*"))
  );
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/side-tab.ts
var sideTab = {
  meta: {
    id: "side-tab",
    name: "Side-tab accent border",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A colored edge turns a card into a decorative side tab.",
    fixHint: "Remove the stripe and use spacing or a restrained surface change."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap(
    (e) => pageIgnored(snapshot, e, "side-tab") ? [] : [...borderHits(snapshot, e, "side-tab"), ...stripeHit(snapshot, e), ...childStripeHit(snapshot, e)]
  )
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/border-accent-on-rounded.ts
var borderAccentOnRounded = {
  meta: {
    id: "border-accent-on-rounded",
    name: "Border accent on rounded element",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A heavy accent band competes with rounded corners.",
    fixHint: "Remove the accent border or square the container."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((e) => borderHits(snapshot, e, "border-accent-on-rounded"))
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/gpt-thin-border-wide-shadow.ts
var gptThinBorderWideShadow = {
  meta: {
    id: "gpt-thin-border-wide-shadow",
    name: "Hairline border with wide shadow",
    category: "slop",
    severity: "advisory",
    engine: "page",
    description: "Comparable cards repeat a hairline edge and broad halo.",
    fixHint: "Choose one edge treatment across the row: border or elevation."
  },
  check: ({ snapshot }) => {
    const pair = (e) => {
      if (!visible(snapshot, e)) return false;
      const p = parentOf(snapshot, e), surface = p ? effectiveBackground(snapshot, p) : WHITE;
      const halo = parseShadow(styleOf(e, "box-shadow")).some(
        (l) => !l.inset && l.color.a >= 0.12 && l.blur + Math.min(0, l.spread) >= 32 && showsOver(l.color, surface)
      );
      if (!halo) return false;
      const fill = effectiveBackground(snapshot, e);
      return sides.filter((side) => {
        const w = length2(styleOf(e, "border-" + side + "-width")), c = parseColor(styleOf(e, "border-" + side + "-color"));
        return w > 0 && w <= 1.5 && c !== null && c.a >= 0.28 && showsOver(c, fill);
      }).length >= 2;
    };
    const matches = (a, b) => ["width", "height"].every((k) => {
      const x = k === "width" ? a.rect.width : a.rect.height, y = k === "width" ? b.rect.width : b.rect.height;
      return Math.max(x, y) > 0 && Math.abs(x - y) / Math.max(x, y) <= 0.25;
    });
    return snapshot.elements.flatMap((e) => {
      if (!pair(e)) return [];
      let cell = e;
      for (let depth = 0; depth <= 2; depth++) {
        const p = parentOf(snapshot, cell);
        if (!p) break;
        const siblings = childrenOf(snapshot, p), at2 = siblings.findIndex((s) => s.index === cell.index);
        let count = 1;
        for (const sibling of siblings.slice(Math.max(0, at2 - 24), at2 + 25)) {
          if (sibling.index === cell.index || depth > 0 && sibling.tag !== cell.tag) continue;
          let level = [sibling], budget = 32;
          for (let i = 0; i < depth; i++) {
            level = level.flatMap((n) => childrenOf(snapshot, n)).slice(0, budget);
            budget -= level.length;
          }
          count += level.filter((n) => matches(e, n) && pair(n)).length;
        }
        if (count >= 3)
          return [
            { element: e, message: "Hairline border and broad shadow repeated across a row", snippet: shortSnippet(e) }
          ];
        cell = p;
      }
      return [];
    });
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/support/gradient-pattern.ts
var position2 = (value) => {
  const token = value.replace(/\s/g, "").replace(/^(?:calc\()+/, "").replace(/\)+$/, "");
  const match = /^([-+]?[\d.]+)(%|deg|grad|turn|px)?$/.exec(token);
  if (!match) return null;
  const n = Number(match[1]);
  if (n === 0) return 0;
  return match[2] === "%" ? n / 100 : match[2] === "deg" ? n / 360 : match[2] === "grad" ? n / 400 : match[2] === "turn" ? n : null;
};
function repeats2(value) {
  for (const layer of splitTop(value)) {
    const m = /^repeating-(linear|radial)-gradient\(([\s\S]*)\)$/i.exec(layer);
    if (!m) continue;
    const stops = splitTop(m[2] ?? ""), first = splitTop(stops[0] ?? "", /\s/), token = first[0] ?? "";
    if (token.includes("var(")) return true;
    const start = parseColor(token) !== null || /^(?:transparent|currentcolor|[a-z]+)$/i.test(token) && !/^(?:circle|ellipse|to|at|in|closest|farthest)/i.test(token) ? 0 : 1;
    if (stops.length < start + 2) return true;
    if (m[1]?.toLowerCase() === "radial" && start === 1) {
      const prelude = (stops[0] ?? "").split(/\bat\b|\bin\b/)[0] ?? "";
      if (/closest-|farthest-side|[0-9]/.test(prelude)) return true;
    }
    const a = splitTop(stops[start] ?? "", /\s/), b = splitTop(stops.at(-1) ?? "", /\s/);
    if (b.length === 1 && b[0]?.includes("var(")) return true;
    const zero2 = a[1] === void 0 || position2(a[1]) === 0, full = b.length === 1 || position2(b.at(-1) ?? "") === 1;
    if (!(zero2 && full)) return true;
  }
  return false;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/repeating-stripes-gradient.ts
var repeatingStripesGradient = {
  meta: {
    id: "repeating-stripes-gradient",
    name: "Repeating-gradient stripes",
    category: "slop",
    severity: "advisory",
    engine: "page",
    description: "Repeating gradient bands decorate a surface without adding structure.",
    fixHint: "Use a deliberate texture or keep the surface plain."
  },
  check: ({ snapshot }) => {
    const e = snapshot.elements.find(
      (e2) => visible(snapshot, e2) && [e2.style, e2.before?.style, e2.after?.style].some(
        (s) => ["background-image", "mask-image", "-webkit-mask-image"].some((p) => repeats2(s?.[p] ?? ""))
      )
    );
    return e ? [{ element: e, message: "Repeating gradient surface stripes", snippet: shortSnippet(e) }] : [];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/codex-grid-background.ts
var codexGridBackground = {
  meta: {
    id: "codex-grid-background",
    name: "Decorative grid-line background",
    category: "slop",
    severity: "advisory",
    engine: "page",
    description: "Tiled hairline gradients draw a decorative grid behind content.",
    fixHint: "Reserve grids for measurement or canvas surfaces; use a plain content background."
  },
  check: ({ snapshot }) => {
    const e = snapshot.elements.find(
      (e2) => visible(snapshot, e2) && [e2.style, e2.before?.style, e2.after?.style].some((s) => {
        const image = s?.["background-image"] ?? "", size = s?.["background-size"] ?? "";
        return splitTop(image).filter(
          (layer) => layer.includes("linear-gradient(") && /(?:\b[0-9]{1,3}px\s*,\s*(?:transparent|rgba?\([^)]*[, /]\s*0\s*\)))|(?:transparent\s+calc\(100%\s*-\s*[0-9]{1,3}px\))/i.test(
            layer
          )
        ).length >= 2 && /\b[0-9]{1,3}px\b/.test(size);
      })
    );
    return e ? [{ element: e, message: "Tiled two-axis gradient grid", snippet: shortSnippet(e) }] : [];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/support/curve-samples.ts
var lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function cubic(p0, p1, p2, p3) {
  return Array.from({ length: 15 }, (_, i) => {
    const t = (i + 1) / 16, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [
      a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
      a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]
    ];
  });
}
function arc(from, rxInput, ryInput, rotation2, large, sweep, to) {
  let rx = Math.abs(rxInput), ry = Math.abs(ryInput);
  if (from[0] === to[0] && from[1] === to[1] || rx === 0 || ry === 0) return [];
  const phi = rotation2 * Math.PI / 180, sin = Math.sin(phi), cos = Math.cos(phi), dx = (from[0] - to[0]) / 2, dy = (from[1] - to[1]) / 2;
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy, lambda = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const coef = (den === 0 ? 0 : Math.sqrt(Math.max(0, num / den))) * (large === sweep ? -1 : 1);
  const cx1 = coef * rx * y1 / ry, cy1 = -coef * ry * x1 / rx, cx = cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2, cy = sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2;
  const theta = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx);
  let delta = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - theta;
  if (sweep && delta < 0) delta += Math.PI * 2;
  else if (!sweep && delta > 0) delta -= Math.PI * 2;
  return Array.from({ length: 15 }, (_, i) => {
    const t = theta + delta * (i + 1) / 16, ex = rx * Math.cos(t), ey = ry * Math.sin(t);
    return [cos * ex - sin * ey + cx, sin * ex + cos * ey + cy];
  });
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/support/clip-geometry.ts
function geometricPolygon(body) {
  const points = splitTop(body).filter((p) => !/^nonzero$|^evenodd$/.test(p)).map((p) => splitTop(p, /\s/));
  const key = (v) => /^[-+]?0(?:\.0+)?(?:%|px)?$/.test(v) ? "0" : v.replace(/\s/g, "");
  if (points.every((p, i) => {
    const next = points[(i + 1) % points.length];
    return p.length === 2 && next !== void 0 && (key(p[0] ?? "") === key(next[0] ?? "") || key(p[1] ?? "") === key(next[1] ?? ""));
  }))
    return true;
  const numeric = points.map(
    (p) => p.map((v) => /^[-+]?[\d.]+(?:px|%)?$/.test(v) ? Number.parseFloat(v) : Number.NaN)
  );
  if (numeric.some((p) => p.length !== 2 || p.some((n) => !Number.isFinite(n)))) return false;
  const xs = numeric.map((p) => p[0] ?? 0), ys = numeric.map((p) => p[1] ?? 0);
  const distinct = (vs) => [...new Set(vs)].sort((a, b) => a - b);
  const teeth = (along, across) => {
    const d = distinct(along), step = (d[1] ?? 0) - (d[0] ?? 0);
    if (d.length < 3 || step <= 0 || d.slice(1).some((v, i) => Math.abs(v - (d[i] ?? 0) - step) > 0.5)) return false;
    let last = null, swings = 0;
    for (let i = 0; i < along.length; i++) {
      const j = (i + 1) % along.length;
      if (Math.abs(Math.abs((along[j] ?? 0) - (along[i] ?? 0)) - step) > 0.5) {
        last = null;
        continue;
      }
      const swing = (across[j] ?? 0) - (across[i] ?? 0);
      if (Math.abs(swing) < 0.01) continue;
      if (last !== null && (Math.sign(last) === Math.sign(swing) || Math.abs(Math.abs(last) - Math.abs(swing)) > 0.5))
        return false;
      last = swing;
      swings++;
    }
    return swings >= 3;
  };
  return distinct(xs).length >= 2 && distinct(xs).length <= 4 && teeth(ys, xs) || distinct(ys).length >= 2 && distinct(ys).length <= 4 && teeth(xs, ys);
}
function roundedPath(body) {
  const tokens2 = body.replace(/^["']|["']$/g, "").match(/[A-Za-z]|[-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?/g) ?? [];
  const segments = [], points = [];
  let at2 = [0, 0], start = [0, 0], cmd = "", i = 0;
  let lastCubic = null, lastQuad = null;
  while (i < tokens2.length) {
    const token = tokens2[i] ?? "";
    if (/^[a-z]$/i.test(token)) {
      cmd = token;
      i++;
      if (cmd.toLowerCase() === "z") {
        if (at2[0] !== start[0] || at2[1] !== start[1]) segments.push({ a: at2, b: start, line: true });
        at2 = start;
        cmd = "";
      }
      continue;
    }
    const upper = cmd.toUpperCase(), arity = upper === "H" || upper === "V" ? 1 : upper === "C" ? 6 : upper === "A" ? 7 : upper === "S" || upper === "Q" ? 4 : ["M", "L", "T"].includes(upper) ? 2 : 0;
    if (arity === 0 || i + arity > tokens2.length) return false;
    const args = tokens2.slice(i, i + arity).map(Number);
    if (args.some((n) => !Number.isFinite(n))) return false;
    i += arity;
    const rel = cmd !== upper, base = rel ? at2 : [0, 0];
    const end = upper === "H" ? [base[0] + (args[0] ?? 0), at2[1]] : upper === "V" ? [at2[0], base[1] + (args[0] ?? 0)] : [base[0] + (args[arity - 2] ?? 0), base[1] + (args[arity - 1] ?? 0)];
    const point = (k) => [base[0] + (args[k] ?? 0), base[1] + (args[k + 1] ?? 0)];
    const reflect = (p) => p ? [2 * at2[0] - p[0], 2 * at2[1] - p[1]] : at2;
    let nextCubic = null, nextQuad = null;
    if (upper === "C" || upper === "S") {
      const c1 = upper === "C" ? point(0) : reflect(lastCubic), c2 = point(upper === "C" ? 2 : 0);
      points.push(...cubic(at2, c1, c2, end));
      nextCubic = c2;
    } else if (upper === "Q" || upper === "T") {
      const c = upper === "Q" ? point(0) : reflect(lastQuad);
      points.push(...cubic(at2, lerp(at2, c, 2 / 3), lerp(end, c, 2 / 3), end));
      nextQuad = c;
    } else if (upper === "A")
      points.push(...arc(at2, args[0] ?? 0, args[1] ?? 0, args[2] ?? 0, (args[3] ?? 0) !== 0, (args[4] ?? 0) !== 0, end));
    lastCubic = nextCubic;
    lastQuad = nextQuad;
    if (upper === "M") {
      start = end;
      cmd = rel ? "l" : "L";
    } else segments.push({ a: at2, b: end, line: ["L", "H", "V"].includes(upper) });
    points.push(end);
    at2 = end;
  }
  const lines = segments.filter((s) => s.line);
  if (lines.length < 4) return false;
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const tol = Math.max(1, maxX - minX, maxY - minY) * 0.01, near = (a, b) => Math.abs(a - b) <= tol;
  const edges = (p) => [near(p[1], minY) ? 0 : -1, near(p[0], maxX) ? 1 : -1, near(p[1], maxY) ? 2 : -1, near(p[0], minX) ? 3 : -1].filter(
    (i2) => i2 >= 0
  );
  const reached = /* @__PURE__ */ new Set();
  for (const l of lines) {
    const edge = edges(l.a).find((i2) => edges(l.b).includes(i2));
    if (edge === void 0) return false;
    reached.add(edge);
  }
  if (reached.size !== 4) return false;
  const first = segments.findIndex((s) => s.line);
  const run = [];
  for (let k = 1; k <= segments.length; k++) {
    const segment = segments[(first + k) % segments.length];
    if (!segment) continue;
    const a = run[0], b = run[1];
    if (segment.line) {
      if (a && b && !edges(a).some((x) => edges(b).some((y) => x % 2 !== y % 2))) return false;
      run.length = 0;
    } else {
      run[0] = a ?? segment.a;
      run[1] = segment.b;
    }
  }
  return true;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/organic-clip-path.ts
var organicClipPath = {
  meta: {
    id: "organic-clip-path",
    name: "Organic contour drawn as clip-path",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "A complex CSS contour substitutes for produced organic material.",
    fixHint: "Use an image-derived alpha matte; keep CSS clipping for simple geometry."
  },
  check: ({ snapshot }) => {
    const seen = /* @__PURE__ */ new Set();
    const declarations2 = [...cssCandidates(snapshot)].filter(([, style]) => style["clip-path"] !== void 0);
    return snapshot.elements.flatMap((e) => {
      if (!visible(snapshot, e)) return [];
      const clip = styleOf(e, "clip-path"), kind = /^(polygon|path)\(([\s\S]*)\)$/.exec(clip), body = kind?.[2];
      if (!kind || body === void 0) return [];
      const points = splitTop(body);
      const offGrid = [...body.matchAll(/[-+]?(?:\d*\.)?\d+/g)].filter(
        (m) => Math.abs(Number(m[0]) - Math.round(Number(m[0]) / 25) * 25) > 0.5
      ).length;
      const organic = kind[1] === "path" ? (body.match(/[CSQTA]/gi)?.length ?? 0) >= 3 && !roundedPath(body) : points.length >= 10 && offGrid >= points.length && !geometricPolygon(body);
      const inline = /(?:^|;)\s*clip-path\s*:/i.test(e.attributes["style"] ?? "");
      const selector = declarations2.find(([selector2]) => matchesSelector(snapshot, e, selector2))?.[0];
      const key = inline ? clip : (selector ?? e.selector) + clip;
      if (!organic || seen.has(key)) return [];
      seen.add(key);
      return [{ element: e, message: "Organic contour approximated with CSS " + kind[1], snippet: shortSnippet(e) }];
    });
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/support/raster-state.ts
var tokens = (e) => [
  ...new Set((e.attributes["class"] ?? "").toLowerCase().split(/\s+/).filter(Boolean))
];
var opacity2 = (s, e) => [e, ...ancestors(s, e)].reduce((value, n) => {
  const own = Number.parseFloat(styleOf(n, "opacity"));
  return value * (Number.isFinite(own) ? own : 1);
}, 1);
var transitionsOpacity = (e) => {
  const times = styleOf(e, "transition-duration").split(",");
  return styleOf(e, "transition-property").split(",").some((p, i) => ["opacity", "all"].includes(p.trim()) && Number.parseFloat(times[i % times.length] ?? "0") > 0);
};
function pendingRaster(s, e) {
  if (e.motion.includes("opacity")) return true;
  const chain2 = [e, ...ancestors(s, e)];
  if (chain2.slice(1).some((n) => Number.parseFloat(styleOf(n, "opacity")) <= 0.02) || chain2.some((n) => styleOf(n, "display") === "none" || styleOf(n, "visibility") === "hidden"))
    return true;
  const attrs = e.attributes;
  if (attrs["data-loaded"]?.trim().toLowerCase() === "false" || attrs["data-ll-status"] !== void 0 && attrs["data-ll-status"].trim().toLowerCase() !== "loaded")
    return true;
  if ([
    "data-src",
    "data-srcset",
    "data-lazy",
    "data-lazy-src",
    "data-lazy-srcset",
    "data-original",
    "data-original-src"
  ].some((name) => attrs[name] !== void 0) && (attrs["src"] ?? "").trim() === "")
    return true;
  const parent = parentOf(s, e);
  const classes2 = [e, ...parent ? [parent] : []].flatMap(tokens);
  if (classes2.some((t) => t.includes("lazy")) && !classes2.some((t) => t.includes("loaded")) && (opacity2(s, e) <= 0.02 || /(?:^|;)\s*opacity\s*:/i.test(attrs["style"] ?? "")))
    return true;
  if (parent && opacity2(s, e) <= 0.02) {
    const videoOver = (n, depth) => {
      const w = Math.min(e.rect.x + e.rect.width, n.rect.x + n.rect.width) - Math.max(e.rect.x, n.rect.x);
      const h = Math.min(e.rect.y + e.rect.height, n.rect.y + n.rect.height) - Math.max(e.rect.y, n.rect.y);
      if (n.tag === "video" && opacity2(s, n) > 0.02 && [n, ...ancestors(s, n)].every(
        (a) => styleOf(a, "display") !== "none" && styleOf(a, "visibility") !== "hidden"
      ) && w > 0 && h > 0 && w * h >= e.rect.width * e.rect.height * 0.5)
        return true;
      return depth > 0 && childrenOf(s, n).some((child) => videoOver(child, depth - 1));
    };
    if (parent.tag === "video" || childrenOf(s, parent).some((n) => n.index !== e.index && videoOver(n, 3))) return true;
  }
  if (e.tag !== "img" || opacity2(s, e) > 0.02) return false;
  const own = tokens(e);
  const peers = s.elements.filter((other) => {
    if (other.index === e.index || other.tag !== "img" || Number.parseFloat(styleOf(other, "opacity")) < 0.5 || opacity2(s, other) <= 0.02 || !transitionsOpacity(other))
      return false;
    const theirs = tokens(other);
    const shared = own.filter((t) => theirs.includes(t)).length;
    return shared > 0 && own.length - shared <= 1 && theirs.filter((t) => !own.includes(t)).length === 1;
  });
  return peers.length >= 2;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/buried-raster.ts
var buriedRaster = {
  meta: {
    id: "buried-raster",
    name: "Raster buried under a wash or opacity",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "A raster image is almost invisible under a wash or low opacity.",
    fixHint: "Let the photo or material show through, or remove the unused raster."
  },
  check: ({ snapshot }) => {
    const raster = (e) => ["img", "picture", "video", "canvas"].includes(e.tag) || /url\(/i.test(styleOf(e, "background-image"));
    return snapshot.elements.flatMap((e) => {
      const bg = styleOf(e, "background-image"), src = e.attributes["src"] ?? "";
      if (e.rect.width <= 0 || e.rect.height <= 0 || styleOf(e, "display") === "none" || !raster(e) || pendingRaster(snapshot, e))
        return [];
      const urls = [...bg.matchAll(/url\(["']?([^)]*?)["']?\)/gi)].map((m) => m[1] ?? "");
      const svg = (s) => /^data:image\/svg\+xml/i.test(s) || /\.svg(?:[?#]|$)/i.test(s);
      if (e.tag === "img" ? svg(src) : urls.length > 0 && urls.every(svg)) return [];
      const opacity3 = Number(styleOf(e, "opacity"));
      const faint = Number.isFinite(opacity3) && opacity3 >= 0 && opacity3 < 0.15;
      const layers = splitTop(bg), imageAt = layers.findIndex((l) => /url\(/i.test(l));
      const washed = imageAt >= 0 && layers.slice(0, imageAt).some((l) => {
        const stops = colorsIn(l);
        return /gradient\(/i.test(l) && stops.length > 0 && stops.every((c) => c.a >= 0.9);
      });
      if (!faint && !washed) return [];
      if (faint) {
        if (e.rect.width <= 48 && e.rect.height <= 48 || [...styleOf(e, "filter").matchAll(/blur\(([\d.]+)px\)/g)].some((m) => Number(m[1]) >= 4))
          return [];
        const area = e.rect.width * e.rect.height, p = parentOf(snapshot, e);
        const cover = (n) => {
          if (n.index === e.index || !raster(n) || Number(styleOf(n, "opacity")) < 0.15 || styleOf(n, "display") === "none")
            return false;
          const w = Math.max(
            0,
            Math.min(e.rect.x + e.rect.width, n.rect.x + n.rect.width) - Math.max(e.rect.x, n.rect.x)
          );
          const h = Math.max(
            0,
            Math.min(e.rect.y + e.rect.height, n.rect.y + n.rect.height) - Math.max(e.rect.y, n.rect.y)
          );
          return w * h >= area * 0.5;
        };
        if (p && childrenOf(snapshot, p).some(cover) || [...ancestors(snapshot, e)].slice(0, 2).filter((a) => a.tag !== "body").some(cover))
          return [];
      }
      const blend2 = [styleOf(e, "background-blend-mode"), styleOf(e, "mix-blend-mode")].flatMap((v) => v.split(","));
      if (blend2.some((v) => v.trim() !== "" && v.trim() !== "normal")) return [];
      return [
        {
          element: e,
          message: faint ? "Raster at opacity " + opacity3 : "Raster covered by a near-opaque gradient",
          snippet: shortSnippet(e)
        }
      ];
    });
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/shape-assembled-illustration.ts
var shapeAssembledIllustration = {
  meta: {
    id: "shape-assembled-illustration",
    name: "Shape-assembled illustration",
    category: "slop",
    severity: "advisory",
    engine: "page",
    description: "A hero-sized SVG scene is assembled mainly from primitive shapes.",
    fixHint: "Use produced artwork, a photograph, or a deliberately drawn illustration."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((e) => {
    if (e.tag !== "svg" || !visible(snapshot, e) || e.rect.width < 200 || e.rect.height < 200) return [];
    const all = [...descendants(snapshot, e)];
    if (all.filter((n) => n.tag === "text").length > 2 || all.some((n) => n.tag === "pattern")) return [];
    const primitive = (tag) => ["rect", "circle", "ellipse", "polygon"].includes(tag);
    const drawn = (tag) => primitive(tag) || ["path", "line", "polyline"].includes(tag);
    const painted2 = all.filter((n) => ![...ancestors(snapshot, n)].some((a) => a.tag === "defs"));
    const used = painted2.filter((n) => n.tag === "use").flatMap((n) => {
      const id = (n.attributes["href"] ?? n.attributes["xlink:href"] ?? "").replace(/^#/, "");
      const target = all.find((a) => a.attributes["id"] === id && drawn(a.tag));
      return target ? [target] : [];
    });
    const shapes = [...painted2, ...used], primitives = shapes.filter((n) => primitive(n.tag));
    if (primitives.length < 8 || primitives.length < shapes.filter((n) => drawn(n.tag)).length * 0.5) return [];
    const fills = new Set(
      [e, ...all].map((n) => n.attributes["fill"]?.toLowerCase()).filter((v) => v !== void 0 && !["none", "transparent", "currentcolor", "inherit", ""].includes(v))
    );
    if (fills.size < 3) return [];
    const rects = primitives.filter((n) => n.tag === "rect").map((n) => ({ w: Number(n.attributes["width"]), h: Number(n.attributes["height"]) })).filter((r) => Number.isFinite(r.w) && Number.isFinite(r.h));
    if (primitives.length <= 400 && primitives.filter((n) => ["circle", "ellipse", "polygon"].includes(n.tag)).length < primitives.length * 0.25) {
      const series = rects.some((a) => {
        const sameWidth = rects.filter((b) => Math.abs(a.w - b.w) <= 1), sameHeight = rects.filter((b) => Math.abs(a.h - b.h) <= 1);
        return sameWidth.length >= primitives.length / 2 && sameWidth.some((b) => Math.abs(b.h - a.h) > 1) || sameHeight.length >= primitives.length / 2 && sameHeight.some((b) => Math.abs(b.w - a.w) > 1);
      });
      if (series) return [];
    }
    return [
      {
        element: e,
        message: "Large SVG scene assembled from " + primitives.length + " primitives",
        snippet: shortSnippet(e)
      }
    ];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/support/labels.ts
function previous(s, e) {
  const p = parentOf(s, e);
  if (!p) return null;
  const siblings = childrenOf(s, p), at2 = siblings.findIndex((n) => n.index === e.index);
  return siblings[at2 - 1] ?? null;
}
function labelBefore(s, h) {
  let at2 = h;
  for (let levels = 0; levels <= 4; levels++) {
    const label = previous(s, at2);
    if (label) return { label, levels };
    const p = parentOf(s, at2);
    if (!p || ["body", "html"].includes(p.tag)) return null;
    at2 = p;
  }
  return null;
}
function labelType(s, e) {
  let at2 = e;
  for (let i = 0; i < 3; i++) {
    if (at2.ownText.trim() !== "") return at2;
    const children = childrenOf(s, at2).filter((c) => c.text.trim() !== "");
    const only = children[0];
    if (children.length !== 1 || !only) return at2;
    at2 = only;
  }
  return at2;
}
var application = (s, e) => context(s, e, (a) => a.tag === "dialog" || ["tabpanel", "dialog", "application"].includes(a.attributes["role"] ?? ""));
var caps2 = (e) => styleOf(e, "text-transform") === "uppercase" || /[A-Z]/.test(e.text) && !/[a-z]/.test(e.text);
function heroLabel(s, h) {
  if (h.tag !== "h1" || fontSizePx(h) < 48 || application(s, h) || !visible(s, h)) return null;
  const e = previous(s, h);
  if (!e || isHeading(e) || e.text.trim().length < 2 || e.text.trim().length > 60 || !visible(s, e)) return null;
  const ty = labelType(s, e), size = fontSizePx(ty), spacing = length2(styleOf(ty, "letter-spacing"));
  if (size <= 0 || size > 14) return null;
  const dated = (e.tag === "time" || [...descendants(s, e)].some((c) => c.tag === "time") || /\b(?:19|20)\d{2}\b/.test(e.text)) && spacing < 1.6;
  const tracked = caps2(ty) && !dated && (spacing >= 1.6 || spacing >= size * 0.08);
  const bold = Number(styleOf(ty, "font-weight")) >= 700 && chroma(styleOf(ty, "color"), 40);
  const dash = [e.before, e.after].some(
    (p) => p && length2(p.style["width"] ?? "") >= 8 && length2(p.style["width"] ?? "") <= 80 && length2(p.style["height"] ?? "") >= 1 && length2(p.style["height"] ?? "") <= 6 && chroma(p.style["background-color"] ?? "")
  );
  return tracked || bold || dash ? e : null;
}
var headingLevel2 = (e) => isHeading(e) ? Number(e.tag.slice(1)) : e.attributes["role"] === "heading" ? Number(e.attributes["aria-level"] ?? 2) : 0;
function cardContext(s, h, label) {
  for (const a of ancestors(s, h)) {
    if (a.tag === "body") break;
    if (![...descendants(s, a)].some((n) => n.index === label.index)) continue;
    if (["article", "li", "a", "button"].includes(a.tag) && a.rect.height <= s.viewport.height * 2) return true;
    if (headingLevel2(h) < 3 || a.rect.height >= s.viewport.height) continue;
    const bg = parseColor(styleOf(a, "background-color")), framed = radii(a).some((r) => r > 0) && bg !== null && bg.a >= 0.9;
    if (!framed) continue;
    const own = parseColor(styleOf(label, "background-color"));
    const badge = styleOf(label, "position") === "absolute" && (label.rect.y <= a.rect.y + 2 || own !== null && own.a >= 0.9 && Math.max(Math.abs(own.r - bg.r), Math.abs(own.g - bg.g), Math.abs(own.b - bg.b)) > 3);
    return fontSizePx(h) < 24 || badge;
  }
  return false;
}
var nearAbove = (label, h) => label.rect.y + label.rect.height <= h.rect.y + 4 && h.rect.y - label.rect.y - label.rect.height <= Math.max(64, fontSizePx(h) * 2) && label.rect.x < h.rect.x + h.rect.width && label.rect.x + label.rect.width > h.rect.x;

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/icon-tile-stack.ts
var iconTileStack = {
  meta: {
    id: "icon-tile-stack",
    name: "Icon tile stacked above heading",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A small framed icon tile sits above a heading.",
    fixHint: "Put the icon beside the title or remove its separate tile."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((h) => {
    const title = ["div", "span"].includes(h.tag) && ["block", "flow-root"].includes(styleOf(h, "display")) && h.children.length === 0 && h.ownText.length >= 2 && h.ownText.length <= 80 && Number(styleOf(h, "font-weight")) >= 600 && fontSizePx(h) >= 16;
    if (!isHeading(h) && !title || !visible(snapshot, h)) return [];
    const found = labelBefore(snapshot, h);
    if (!found) return [];
    let box = found.label;
    for (let i = 0; i < 3; i++) {
      const children = childrenOf(snapshot, box), only = children[0];
      if (styleOf(box, "display") === "contents") {
        box = children.at(-1) ?? box;
        continue;
      }
      const bg = parseColor(styleOf(box, "background-color"));
      const bare = (bg === null || bg.a === 0) && ["none", ""].includes(styleOf(box, "background-image")) && parseShadow(styleOf(box, "box-shadow")).length === 0 && length2(styleOf(box, "border-top-width")) === 0;
      if (children.length !== 1 || !only || !bare || Math.abs(box.rect.width - only.rect.width) > 2 || Math.abs(box.rect.height - only.rect.height) > 2)
        break;
      box = only;
    }
    const candidates = [box];
    const tile = candidates.find((t) => {
      const { width: w, height: hgt } = t.rect, bg = parseColor(styleOf(t, "background-color"));
      if (w < 32 || w > 128 || hgt < 32 || hgt > 128 || w / hgt < 0.7 || w / hgt > 1.4 || Math.max(...radii(t)) >= w / 2 || !visible(snapshot, t) || !nearAbove(t, h))
        return false;
      const framed = bg !== null && bg.a >= 0.05 || !["none", ""].includes(styleOf(t, "background-image")) || length2(styleOf(t, "border-top-width")) > 0 || parseShadow(styleOf(t, "box-shadow")).some((l) => l.color.a > 0 && !l.inset);
      if (!framed) return false;
      const emoji = (text) => /^[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u.test(text) && text.trim() !== "";
      return emoji(t.ownText) || [...descendants(snapshot, t)].some(
        (c) => visible(snapshot, c) && (["svg", "i", "img"].includes(c.tag) || !["none", ""].includes(styleOf(c, "mask-image")) || !["none", ""].includes(styleOf(c, "-webkit-mask-image")) || emoji(c.text)) && c.rect.width < w * 0.95
      );
    });
    return tile ? [{ element: h, message: "Framed icon tile stacked above heading", snippet: shortSnippet(h) }] : [];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/hero-eyebrow-chip.ts
var heroEyebrowChip = {
  meta: {
    id: "hero-eyebrow-chip",
    name: "Hero eyebrow / pill chip",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A tiny tracked or accented label decorates a display hero heading.",
    fixHint: "Remove the eyebrow or integrate its words into the heading."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((h) => {
    const label = heroLabel(snapshot, h);
    return label ? [{ element: h, message: "Small decorative eyebrow above the hero heading", snippet: shortSnippet(h) }] : [];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/kicker-above-heading.ts
var kickerAboveHeading = {
  meta: {
    id: "kicker-above-heading",
    name: "Kicker / eyebrow label above heading",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A separate tracked uppercase label repeats the heading hierarchy.",
    fixHint: "Delete the kicker or work meaningful words into the heading or body."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((h) => {
    const level = headingLevel2(h), size = fontSizePx(h);
    if (level < 1 || level > 4 || size < 20 || h.text.length < 3 || /^\s*["']?\//.test(h.text) || application(snapshot, h) || !visible(snapshot, h))
      return [];
    const found = labelBefore(snapshot, h);
    if (!found) return [];
    const label = found.label, ty = labelType(snapshot, label), text = label.text.trim(), fs = fontSizePx(ty);
    const variant = styleOf(ty, "font-variant") + styleOf(ty, "font-variant-caps");
    const smallCaps = /small-caps/.test(variant);
    if (!visible(snapshot, label) || !["p", "span", "div", "small"].includes(label.tag) || text.length < 2 || text.length > 34 || !(caps2(ty) || smallCaps) || fs <= 0 || fs > Math.max(14, Math.min(16, size * 0.45)) || !(length2(styleOf(ty, "letter-spacing")) >= fs * 0.06))
      return [];
    if (!nearAbove(ty, h) || /[·•|]|\b(?:19|20)\d{2}\b|\s[\/›»>]\s|^(?:step\s*\d|\d{1,2}$|§|\d+(?:\.\d+)+\b|(?:section|article|clause|appendix|exhibit|schedule|chapter|part|rule|title)\s+(?:[0-9ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b)/i.test(
      text
    ) || cardContext(snapshot, h, label))
      return [];
    if (h.tag === "h1" && size >= 48 && (length2(styleOf(ty, "letter-spacing")) >= 1.6 || found.levels === 0 && fs <= 14 && heroLabel(snapshot, h)))
      return [];
    if (context(
      snapshot,
      h,
      (a) => ["nav", "form", "figure", "footer", "header", "pre", "code"].includes(a.tag) || a.attributes["data-impeccable-allow-kickers"] !== void 0 || a.attributes["aria-hidden"] === "true"
    ))
      return [];
    return [{ element: label, message: "Tracked kicker above " + h.tag, snippet: shortSnippet(label) }];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/design-system-radius.ts
var designSystemRadius = {
  meta: {
    id: "design-system-radius",
    name: "Radius outside DESIGN.md",
    category: "quality",
    severity: "advisory",
    engine: "page",
    description: "A corner radius is outside the project radius scale.",
    fixHint: "Use a documented radius token or deliberately update the scale."
  },
  check: ({ snapshot, config }) => {
    const tokens2 = config.designTokens?.radii;
    if (!tokens2?.length) return [];
    return snapshot.elements.flatMap((e) => {
      if (!visible(snapshot, e)) return [];
      const values = [
        ...new Set(
          corners.flatMap((c) => splitTop(styleOf(e, "border-" + c + "-radius"), /\s/)).filter((v) => !v.includes("%")).map(length2).filter(
            (v) => Number.isFinite(v) && v > 0.5 && !tokens2.some((t) => Math.abs(t - v) <= 0.5 || t >= 99 && v >= 99)
          )
        )
      ];
      return values.map((v) => ({
        element: e,
        message: v + "px radius is outside the project scale",
        snippet: shortSnippet(e)
      }));
    });
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/marquee.ts
function marqueeKeyframes(snapshot, name) {
  const frames = keyframes(snapshot, name);
  if (frames === null) return /marquee|ticker|crawl|scroll/i.test(name);
  const percentages = frames.flatMap(
    (frame) => [...(frame["transform"] ?? "").matchAll(/\btranslate(?:x|3d)?\(\s*(?:calc\(\s*)?(-?[\d.]+)%/gi)].map(
      (match) => Number(match[1])
    )
  );
  if (percentages.length === 0 || percentages.length === 1 && frames.some((frame) => frame["opacity"] !== void 0 || /\bscale\(/i.test(frame["transform"] ?? "")))
    return false;
  const travel = percentages.length === 1 ? Math.abs(percentages[0] ?? 0) : Math.max(...percentages) - Math.min(...percentages);
  return travel >= 20;
}
var marquee = {
  meta: {
    id: "marquee",
    name: "Auto-scrolling marquee",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "Content crawls automatically through a repeating horizontal loop.",
    fixHint: "Keep the content still and let readers scroll it themselves."
  },
  check: ({ snapshot }) => {
    const seen = /* @__PURE__ */ new Set();
    const strips = /* @__PURE__ */ new Set();
    return snapshot.elements.flatMap((e) => {
      if (!visible(snapshot, e) || pageIgnored(snapshot, e, "marquee") || [...ancestors(snapshot, e)].some((a) => seen.has(a.index)))
        return [];
      const carries = e.text.trim() !== "" || [...descendants(snapshot, e)].some(
        (c) => ["img", "picture", "video", "canvas", "iframe", "object", "embed", "marquee"].includes(c.tag) || c.tag === "svg" && c.attributes["aria-hidden"] !== "true"
      );
      const loop = (style) => infiniteNames(style).some((name) => marqueeKeyframes(snapshot, name));
      const pseudo = [e.before, e.after].some(
        (p) => p && loop(p.style) && !["", '""', "none", "normal"].includes(p.style["content"] ?? "")
      );
      if (e.tag !== "marquee" && !(carries && loop(e.style)) && !pseudo) return [];
      const strip = [...ancestors(snapshot, e)].find(
        (a) => ["hidden", "clip", "scroll", "auto"].includes(styleOf(a, "overflow-x"))
      );
      if (strip && strips.has(strip.index)) return [];
      if (strip) strips.add(strip.index);
      seen.add(e.index);
      return [{ element: e, message: "Continuously scrolling content track", snippet: shortSnippet(e) }];
    });
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/pulsing-dot.ts
function pulses(s, style) {
  const shorthand = splitTop(style["animation"] ?? "").filter((v) => /\binfinite\b/.test(v));
  const names = [
    ...infiniteNames(style),
    ...shorthand.flatMap(
      (v) => v.split(/\s+/).filter((n) => keyframes(s, n) !== null || /pulse|ping|ripple|beacon/i.test(n))
    )
  ];
  return names.some((n) => {
    const frames = keyframes(s, n);
    return frames === null ? /pulse|ping|ripple|beacon/i.test(n) : dotPulse(frames);
  });
}
var shown3 = (s, e) => [e, ...ancestors(s, e)].every(
  (n) => styleOf(n, "display") !== "none" && styleOf(n, "visibility") !== "hidden" && Number.parseFloat(styleOf(n, "opacity")) !== 0 && n.attributes["hidden"] === void 0
);
var dotSize = (w, h) => w >= 2 && h >= 2 && w <= 16 && h <= 16 && Math.max(w, h) <= 1.5 * Math.min(w, h);
var pulsingDot = {
  meta: {
    id: "pulsing-dot",
    name: "Pulsing status dot",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "A tiny circular indicator pulses continuously.",
    fixHint: "Keep the indicator static unless it represents live changing data."
  },
  check: ({ snapshot }) => {
    const hits = [];
    const covered2 = /* @__PURE__ */ new Set();
    const candidates = cssCandidates(snapshot);
    const vars = new Map([...candidates.values()].flatMap((d) => Object.entries(d).filter(([p]) => p.startsWith("--"))));
    const length4 = (value) => {
      const resolved = value.replace(/var\((--[\w-]+)\)/g, (_, name) => vars.get(name) ?? "");
      const m = /^([\d.]+)(px|rem|em)?$/.exec(resolved);
      return m ? Number(m[1]) * (m[2] === "rem" || m[2] === "em" ? 16 : 1) : Number.NaN;
    };
    for (const [selector, style] of candidates) {
      const w = length4(style["width"] ?? style["inline-size"] ?? ""), h = length4(style["height"] ?? style["block-size"] ?? "");
      const radius2 = style["border-radius"] ?? "";
      if (!dotSize(w, h) || !pulses(snapshot, style) || !radius2.split(/[\s/]+/).every((r) => r.endsWith("%") ? Number.parseFloat(r) >= 40 : length4(r) >= Math.min(w, h) * 0.4))
        continue;
      const matches = snapshot.elements.filter((e) => matchesSelector(snapshot, e, selector) && shown3(snapshot, e));
      const first = matches[0];
      if (!first) continue;
      matches.forEach((e) => covered2.add(e.index));
      hits.push({
        element: first,
        message: "Infinitely pulsing " + w + "x" + h + "px status dot",
        snippet: shortSnippet(first)
      });
    }
    const tailwind = /* @__PURE__ */ new Set();
    for (const e of snapshot.elements) {
      const classes2 = e.attributes["class"] ?? "";
      if (/(?:^|\s)animate-(?:ping|pulse)(?:$|\s)/.test(classes2) && /(?:^|\s)rounded-full(?:$|\s)/.test(classes2) && /(?:^|\s)[wh]-(?:0\.5|1|1\.5|2|2\.5|3|3\.5|4)(?:$|\s)/.test(classes2)) {
        const side = (name) => {
          const value = new RegExp("(?:^|\\s)" + name + "-([\\d.]+)(?:$|\\s)").exec(classes2)?.[1];
          return value === void 0 ? void 0 : Number(value) * 4;
        };
        const w2 = side("w"), h2 = side("h");
        if ((w2 === void 0 || h2 === void 0 || dotSize(w2, h2)) && !tailwind.has(classes2)) {
          tailwind.add(classes2);
          covered2.add(e.index);
          hits.push({ element: e, message: "Infinitely pulsing utility status dot", snippet: shortSnippet(e) });
        }
      }
      if (covered2.has(e.index) || !shown3(snapshot, e) || !pulses(snapshot, e.style)) continue;
      const w = e.rect.width, h = e.rect.height;
      if (dotSize(w, h) && radii(e).every((r) => r >= Math.min(w, h) * 0.4))
        hits.push({
          element: e,
          message: "Infinitely pulsing " + w + "x" + h + "px status dot",
          snippet: shortSnippet(e)
        });
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/blinking-cursor.ts
var blinkingCursor = {
  meta: {
    id: "blinking-cursor",
    name: "Decorative blinking cursor",
    category: "slop",
    severity: "advisory",
    engine: "page",
    description: "A fake caret blinks in non-editable landing content.",
    fixHint: "Remove the decorative cursor and let actual editable fields draw their caret."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((e) => {
    if (e.rect.width <= 0 || e.rect.height <= 0 || styleOf(e, "display") === "none" || e.attributes["hidden"] !== void 0 || [...ancestors(snapshot, e)].some((a) => !visible(snapshot, a)) || ["input", "textarea", "select", "img", "svg", "script", "style"].includes(e.tag) || e.rect.y > 1200 || context(
      snapshot,
      e,
      (a) => a.attributes["role"] === "textbox" || ["", "true", "plaintext-only"].includes(a.attributes["contenteditable"] ?? "false")
    ))
      return [];
    const animated = infiniteNames(e.style).some(
      (n) => /blink|caret|cursor/i.test(n) || toggles(keyframes(snapshot, n) ?? [])
    );
    if (!animated) return [];
    const text = e.text.trim(), { width: w, height: h } = e.rect;
    const glyph = /^[_|\u2580-\u259f\u25a0\u25ae\u2759\u275a\uff5c]$/.test(text);
    const bg = parseColor(styleOf(e, "background-color"));
    const filled = bg !== null && bg.a > 0.2 || ["left", "right", "bottom"].some((side) => Number.parseFloat(styleOf(e, "border-" + side + "-width")) >= 1);
    const block = text === "" && e.children.length === 0 && filled && (w >= 1 && w <= 24 && h >= 6 && h <= 48 && h >= w || h >= 1 && h <= 6 && w >= 4 && w <= 24) && Math.max(...radii(e)) < 0.4 * Math.min(w, h);
    return glyph || block ? [{ element: e, message: "Blinking decorative cursor in the landing region", snippet: shortSnippet(e) }] : [];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/source-text.ts
var sourceExtensions = [
  "css",
  "scss",
  "sass",
  "less",
  "js",
  "jsx",
  "ts",
  "tsx",
  "mjs",
  "cjs",
  "vue",
  "svelte",
  "astro"
];
var componentExtensions = ["vue", "svelte", "astro"];
var sheetExtensions = ["css", "scss", "sass", "less"];
var blank = (text) => text.replace(/[^\n\r]/g, " ");
function stripComments(text, script) {
  let out = "";
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    const next = text[i + 1];
    if (quote) {
      out += ch;
      if (ch === "\\") out += text[++i] ?? "";
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'" || script && ch === "`") {
      quote = ch;
      out += ch;
    } else if (ch === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? text.length : end + 2;
      out += blank(text.slice(i, stop));
      i = stop - 1;
    } else if (ch === "/" && next === "/" && text[i - 1] !== ":") {
      const end = text.indexOf("\n", i);
      const stop = end < 0 ? text.length : end;
      out += blank(text.slice(i, stop));
      i = stop - 1;
    } else if (text.startsWith("<!--", i)) {
      const end = text.indexOf("-->", i + 4);
      const stop = end < 0 ? text.length : end + 3;
      out += blank(text.slice(i, stop));
      i = stop - 1;
    } else out += ch;
  }
  return out;
}
function sourcePasses(context2) {
  const ext = extensionOf(context2.file.path);
  const css = sheetExtensions.includes(ext);
  const text = stripComments(context2.file.text, !css);
  const passes = [{ text, offset: 0, css, sass: ext === "sass" }];
  if (componentExtensions.includes(ext)) {
    for (const m of text.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi)) {
      const body = m[2] ?? "";
      passes.push({
        text: stripComments(body, false),
        offset: (m.index ?? 0) + m[0].indexOf(">") + 1,
        css: true,
        sass: /\blang\s*=\s*["']sass["']/.test(m[1] ?? "")
      });
    }
  }
  if (["js", "jsx", "ts", "tsx"].includes(ext)) {
    for (const m of text.matchAll(
      /(?:\bstyled(?:\s*\([^`]*?\)|\.[\w.]+)(?:\([^`]*?\))?|\bcss|\bcreateGlobalStyle|<style\s+jsx[^>]*>\s*\{)\s*`([\s\S]*?)`/g
    )) {
      const body = m[1] ?? "";
      passes.push({
        text: stripComments(body, false),
        offset: (m.index ?? 0) + m[0].indexOf("`") + 1,
        css: true,
        sass: false
      });
    }
  }
  let source2 = text;
  for (const pass of passes.slice(1))
    source2 = source2.slice(0, pass.offset) + pass.text + source2.slice(pass.offset + pass.text.length);
  return [{ text: source2, offset: 0, css, sass: ext === "sass" }, ...passes.slice(1)];
}
function sourceHit(text, offset, message, snippet = lineAt(text, offset)) {
  return { ...positionAt(text, offset), message, snippet };
}
function lineCheck(patterns, test) {
  return (context2) => {
    const hits = [];
    for (const pass of sourcePasses(context2)) {
      const lines = pass.text.split("\n");
      let start = 0;
      for (const [i, line] of lines.entries()) {
        const scope = pass.css ? lines.slice(Math.max(0, i - 3), i + 4).join(" ") : line;
        for (const pattern of patterns) {
          for (const match of line.matchAll(pattern)) {
            const offset = start + (match.index ?? 0);
            const message = test({ match, line, scope, offset, pass, source: pass.text, context: context2 });
            if (message === null) continue;
            const hit = sourceHit(context2.file.text, pass.offset + offset, message, message);
            if (!hits.some((h) => h.snippet === hit.snippet && Math.abs(h.line - hit.line) <= 2)) hits.push(hit);
          }
        }
        start += line.length + 1;
      }
    }
    return hits;
  };
}
function pageSource(context2) {
  if (!componentExtensions.includes(extensionOf(context2.file.path))) return null;
  return /<!doctype\s|<html[\s>]|<head[\s>]/i.test(context2.file.text.replace(/<!--[\s\S]*?-->/g, "")) ? context2.file.text : null;
}
var bodyText = (text) => text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/bounce-easing.ts
var bounceEasing = {
  meta: {
    id: "bounce-easing",
    name: "Bounce or elastic easing",
    category: "slop",
    severity: "advisory",
    engine: "source",
    description: "A named bounce animation or overshooting timing curve adds elastic motion.",
    fixHint: "Use a smooth deceleration, or allow an intentional timing function."
  },
  extensions: sourceExtensions,
  check: lineCheck(
    [
      /\banimate-bounce\b/g,
      /animation(?:-name)?\s*:\s*([^;{}]*(?:bounce|elastic|wobble|jiggle|spring)[^;{}]*)/gi,
      /cubic-bezier\(\s*([0-9.-]+)\s*,\s*([0-9.-]+)\s*,\s*([0-9.-]+)\s*,\s*([0-9.-]+)\s*\)/g
    ],
    ({ match, context: context2 }) => {
      const canonical = (s) => s.replace(/\s/g, "").toLowerCase();
      const names = match[4] === void 0 ? match[1]?.split(/[,\s]+/).filter((s) => /bounce|elastic|wobble|jiggle|spring/i.test(s)) ?? [] : [];
      const name = names.find(
        (candidate) => !context2.config.allowEasings?.some((easing) => canonical(easing) === canonical(candidate))
      );
      if (context2.config.allowEasings?.some(
        (easing) => [match[0], match[1] ?? ""].some((value) => canonical(easing) === canonical(value))
      ) || names.length > 0 && name === void 0)
        return null;
      if (match[4] !== void 0) {
        const y1 = Number(match[2]);
        const y2 = Number(match[4]);
        return y1 < -0.1 || y1 > 1.1 || y2 < -0.1 || y2 > 1.1 ? `cubic-bezier(${match.slice(1).join(", ")})` : null;
      }
      if (match[1]) return `animation: ${name ?? match[1].trim()}`;
      return "animate-bounce (Tailwind)";
    }
  )
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/bounce-easing.ts
function easingKey(value) {
  const curve = /cubic-bezier\(([^)]+)\)/i.exec(value);
  if (curve) return `cubic-bezier(${(curve[1] ?? "").split(",").map(Number).join(",")})`;
  return value.replace(/\s/g, "").toLowerCase();
}
var bounceEasing2 = {
  meta: {
    id: "bounce-easing",
    name: "Bounce or elastic easing",
    category: "slop",
    severity: "advisory",
    engine: "page",
    description: "Animation names or timing curves imply overshooting motion.",
    fixHint: "Use a smooth deceleration or document an intentional easing in allowEasings."
  },
  check: ({ snapshot, config }) => {
    const covered2 = /* @__PURE__ */ new Set();
    const hits = [];
    const allowed = (value) => (config.allowEasings ?? []).some((easing) => easingKey(easing) === easingKey(value));
    const painted2 = (el) => visible(snapshot, el) && textPainted(snapshot, el) && el.rect.x + el.rect.width > 0 && el.rect.x < snapshot.document.scrollWidth && el.rect.y + el.rect.height > 0 && el.rect.y < snapshot.document.scrollHeight;
    for (const e of snapshot.elements) {
      if (!painted2(e) || borderSafe.has(e.tag) || e.tag === "label" || pageIgnored(snapshot, e, "bounce-easing"))
        continue;
      const names = splitTop(styleOf(e, "animation-name")).filter((n) => /bounce|elastic|wobble|jiggle|spring/i.test(n));
      const named2 = names.filter((n) => {
        const f = keyframes(snapshot, n);
        return !allowed(n) && (f === null || !onlyUnitPulse(f));
      });
      const curves = [styleOf(e, "animation-timing-function"), styleOf(e, "transition-timing-function")].flatMap((v) => splitTop(v)).filter((v) => !allowed(v) && overshoot(v));
      const tailwind = /(?:^|\s)animate-bounce(?:$|\s)/.test(e.attributes["class"] ?? "") && !allowed("animate-bounce");
      if (named2.length === 0 && !tailwind && curves.length === 0) continue;
      hits.push({
        element: e,
        message: "Overshooting motion: " + (curves[0] ?? (named2.join(",") || "animate-bounce")),
        snippet: shortSnippet(e)
      });
      for (const name of named2) covered2.add(easingKey(`animation: ${name}`));
      for (const curve of curves) covered2.add(easingKey(curve));
      if (tailwind) {
        covered2.add(easingKey("animate-bounce"));
        covered2.add(easingKey("animation: bounce"));
      }
    }
    const original = snapshot.cssText.join("\n");
    const css = original.replace(
      /(^|[;{}])\s*(--[\w-]+)\s*:\s*([^;{}]+)/g,
      (whole, _prefix, name) => new RegExp(`var\\(\\s*${name}\\s*[,)]`).test(original) ? whole : whole.replace(/[^{}\n;]/g, " ")
    );
    const blocks = cssBlocks(css);
    const lines = css.split("\n");
    const forms = bounceEasing.check({ file: { path: "captured.css", text: css }, config });
    for (const form of forms) {
      const name = form.message.startsWith("animation: ") ? form.message.slice("animation: ".length) : null;
      if (allowed(name ?? form.message)) continue;
      if (name) {
        const frames = keyframes(snapshot, name);
        if (frames !== null && onlyUnitPulse(frames)) continue;
      }
      const key = easingKey(form.message);
      if (covered2.has(key)) continue;
      const offset = lines.slice(0, form.line - 1).reduce((sum, line) => sum + line.length + 1, 0) + form.column - 1;
      const block = blocks.find(
        (candidate) => offset >= candidate.offset && offset < candidate.offset + candidate.body.length
      );
      if (block && !block.selector.split(",").every((part) => /^(?:from|to|[\d.]+%)$/i.test(part.trim()))) {
        const matches = snapshot.elements.filter(
          (el) => block.selector.split(",").some((selector) => matchesSelector(snapshot, el, selector.trim()))
        );
        const applies = (el) => name ? splitTop(styleOf(el, "animation-name")).some((value) => easingKey(`animation: ${value}`) === key) : [styleOf(el, "animation-timing-function"), styleOf(el, "transition-timing-function")].flatMap((value) => splitTop(value)).some((value) => easingKey(value) === key);
        if (!matches.some((el) => painted2(el) && !pageIgnored(snapshot, el, "bounce-easing") && applies(el))) continue;
      }
      hits.push({ element: null, message: form.message, snippet: form.snippet });
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/decoration/index.ts
var DECORATION_RULES = [
  hardOffsetShadow,
  sideTab,
  borderAccentOnRounded,
  gptThinBorderWideShadow,
  repeatingStripesGradient,
  codexGridBackground,
  organicClipPath,
  buriedRaster,
  shapeAssembledIllustration,
  iconTileStack,
  heroEyebrowChip,
  kickerAboveHeading,
  designSystemRadius,
  marquee,
  pulsingDot,
  blinkingCursor,
  bounceEasing2
];

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/support/page-text.ts
var lineage2 = (snapshot, el) => [
  el,
  ...ancestors(snapshot, el)
];
var displayed = (snapshot, el) => lineage2(snapshot, el).every((a) => styleOf(a, "display") !== "none" && styleOf(a, "content-visibility") !== "hidden");
var visibleText2 = (snapshot, el) => {
  if (!isRendered(snapshot, el) || !displayed(snapshot, el)) return false;
  return lineage2(snapshot, el).every(
    (a) => styleOf(a, "visibility") !== "hidden" && !(a.tag === "dialog" && a.attributes["open"] === void 0)
  );
};
var pageText = (snapshot) => snapshot.elements.filter((el) => visibleText2(snapshot, el) && !["script", "style", "template", "noscript"].includes(el.tag)).map((el) => el.ownText).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
var paintedText = (snapshot, el) => {
  if (!visibleText2(snapshot, el)) return false;
  let left = el.rect.x;
  let top = el.rect.y;
  let right2 = left + el.rect.width;
  let bottom2 = top + el.rect.height;
  for (const a of ancestors(snapshot, el)) {
    if (["hidden", "clip", "auto", "scroll"].includes(styleOf(a, "overflow-x"))) {
      left = Math.max(left, a.rect.x);
      right2 = Math.min(right2, a.rect.x + a.rect.width);
    }
    if (["hidden", "clip", "auto", "scroll"].includes(styleOf(a, "overflow-y"))) {
      top = Math.max(top, a.rect.y);
      bottom2 = Math.min(bottom2, a.rect.y + a.rect.height);
    }
  }
  return right2 > left && bottom2 > top;
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/aphoristic-cadence.ts
var aphoristicCadence = {
  meta: {
    id: "aphoristic-cadence",
    name: "Aphoristic-cadence copy",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "Three or more short rebuttals give unrelated sections the same cadence.",
    fixHint: "Replace repeated rebuttals with specific information and vary sentence structure."
  },
  check: ({ snapshot }) => {
    const text = pageText(snapshot);
    const matches = [
      ...text.matchAll(/\bNot an? [a-z][^.!?]{1,40}[.!]\s+[A-Z][^.!?]{1,60}[.!]/g),
      ...text.matchAll(/\b[A-Z][^.!?]{4,80}[.!]\s+(No|Just)\s+[a-z][^.!?]{2,60}[.!]/g)
    ];
    return matches.length < 3 ? [] : [
      {
        element: null,
        message: `${matches.length} aphoristic constructions`,
        snippet: (matches[0]?.[0] ?? "").trim().slice(0, 80)
      }
    ];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/broken-image.ts
var brokenImage = {
  meta: {
    id: "broken-image",
    name: "Broken or placeholder image",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "An image has no usable source attribute.",
    fixHint: "Provide a real src or srcset, or remove the unused image element."
  },
  check: ({ snapshot }) => snapshot.elements.flatMap((el) => {
    if (el.tag !== "img") return [];
    const hasSource = Object.entries(el.attributes).some(
      ([name, value]) => /(?:^|[:-])(?:src|srcset)$/i.test(name.split(".")[0] ?? "") && value.trim() !== "" && value.trim() !== "#"
    );
    return hasSource ? [] : [{ element: el, message: "Image source is missing, empty or a placeholder", snippet: shortSnippet(el) }];
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/core/characters.ts
var EM_DASH = String.fromCharCode(8212);

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/em-dash-overuse.ts
var emDashOveruse = {
  meta: {
    id: "em-dash-overuse",
    name: "Em-dash overuse",
    category: "slop",
    severity: "advisory",
    engine: "page",
    description: "At least eight prose dashes appear at a density of one per 500 characters or more.",
    fixHint: "Use sentence breaks or commas where the copy repeatedly interrupts itself."
  },
  check: ({ snapshot }) => {
    const runs = snapshot.elements.filter(
      (el) => visibleText2(snapshot, el) && !lineage2(snapshot, el).some((a) => ["select", "option", "datalist"].includes(a.tag))
    ).map((el) => el.ownText).filter((text2) => text2 !== "" && !/^[\u2014–\s-]+$/.test(text2));
    const text = runs.join(" ").replace(/\s+/g, " ");
    let count = 0;
    for (const match of text.matchAll(/\u2014+|-+/g)) {
      const run = match[0];
      if (run.startsWith(EM_DASH)) count += run.length === 2 ? 1 : run.length;
      else {
        const next = text[match.index + run.length] ?? "";
        const previous2 = text[match.index - 1] ?? "";
        if (run.length === 2 && next !== "" && !/\s/.test(next)) count++;
        else if (run.length === 3 && /[\p{L}\p{N}]/u.test(previous2) && /[\p{L}\p{N}]/u.test(next)) count++;
      }
    }
    const groups = /* @__PURE__ */ new Map();
    for (const li of snapshot.elements.filter((el) => el.tag === "li").slice(0, 2e3)) {
      if (!visibleText2(snapshot, li) || [...descendants(snapshot, li)].some((d) => d.tag === "li")) continue;
      const parts2 = li.text.replace(/^[^\p{L}\p{N}]+/u, "").split(EM_DASH);
      const term = (parts2[0] ?? "").trim();
      const rest = (parts2[1] ?? "").trim();
      if (term === "" || [...term].length > 60 || term.split(/\s+/).length > 6 || /[.!?。！？]/.test(term) || rest === "")
        continue;
      const first = [...rest][0] ?? "";
      const label = [...descendants(snapshot, li)].some(
        (d) => [...ancestors(snapshot, d)].findIndex((a) => a.index === li.index) < 3 && d.text === term
      );
      if (!(first.toUpperCase() === first && new RegExp("\\p{L}", "u").test(first)) && !label) continue;
      const key = parentOf(snapshot, parentOf(snapshot, li) ?? li)?.index ?? null;
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    count = Math.max(0, count - [...groups.values()].filter((n) => n >= 3).reduce((sum, n) => sum + n, 0));
    return count < 8 || text.length > count * 500 ? [] : [
      {
        element: null,
        message: `${count} em-dashes in body text`,
        snippet: `${count} em-dashes in body text`
      }
    ];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/marketing-buzzword.ts
var PHRASES = [
  "streamline your",
  "empower your",
  "supercharge your",
  "unleash your",
  "unleash the power",
  "leverage the power",
  "built for the modern",
  "trusted by leading",
  "trusted by the world",
  "best-in-class",
  "industry-leading",
  "world-class",
  "enterprise-grade",
  "next-generation",
  "cutting-edge",
  "transform your business",
  "revolutionize",
  "game-changer",
  "game changing",
  "mission-critical",
  "best of breed",
  "future-proof",
  "future proof",
  "seamless experience",
  "seamlessly integrate",
  "drive engagement",
  "drive growth",
  "drive results",
  "harness the power"
];
var marketingBuzzword = {
  meta: {
    id: "marketing-buzzword",
    name: "Marketing buzzword",
    category: "slop",
    severity: "warning",
    engine: "page",
    description: "Generic promotion replaces a concrete description of the product.",
    fixHint: "Name the action, benefit or measured result instead of a stock marketing phrase."
  },
  check: ({ snapshot }) => {
    const text = pageText(snapshot);
    const lower = text.toLowerCase();
    let count = 0;
    let sample = "";
    for (const phrase of PHRASES) {
      let from = 0;
      for (let at2 = lower.indexOf(phrase, from); at2 >= 0; at2 = lower.indexOf(phrase, from)) {
        count++;
        if (sample === "") sample = text.slice(Math.max(0, at2 - 12), at2 + phrase.length + 12).trim();
        from = at2 + phrase.length;
      }
    }
    return count === 0 ? [] : [{ element: null, message: `${count} buzzword phrases`, snippet: sample }];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/support/numbered-label.ts
var parsedIndex = (text) => {
  if (text.length > 40) return null;
  const hash = /^#([0-9]{1,2})(?: [^ ].*)?$/.exec(text);
  if (hash && /^#\d+ (rated|ranked|rank|best|top|in|pick|choice|overall|seller|bestseller|selling|voted|place|trending)\b/i.test(
    text
  ))
    return null;
  const match = hash ?? /^([0-9]{2})$/.exec(text) ?? /^([0-9]{1,2})\s*[^0-9A-Za-z_\s]\s*\S/.exec(text);
  return match?.[1] !== void 0 && Number(match[1]) <= 40 ? Number(match[1]) : null;
};
var labelBefore2 = (snapshot, heading) => {
  let current = heading;
  for (let level = 0; level <= 4; level++) {
    const parent = parentOf(snapshot, current);
    if (!parent) return null;
    const siblings = childrenOf(snapshot, parent);
    const label = siblings[siblings.findIndex((s) => s.index === current.index) - 1];
    if (label) {
      const l = label.rect;
      const h = heading.rect;
      if (level > 1 && (l.width <= 0 || l.height <= 0 || h.width <= 0 || h.height <= 0 || l.y >= h.y + h.height || Math.max(h.y - l.y - l.height, h.x - l.x - l.width, 0) > 96))
        return null;
      return label;
    }
    if (["body", "html"].includes(parent.tag)) return null;
    current = parent;
  }
  return null;
};
var labelType2 = (snapshot, label) => {
  let el = label;
  for (let level = 0; level < 3; level++) {
    if (el.ownText !== "") return el;
    const children = childrenOf(snapshot, el).filter((c) => c.text.trim() !== "");
    const only = children[0];
    if (children.length !== 1 || !only) return el;
    el = only;
  }
  return el;
};
var drawsBox = (snapshot, el) => {
  const parent = parentOf(snapshot, el);
  const under = parent ? effectiveBackground(snapshot, parent) : { r: 255, g: 255, b: 255 };
  const fill = effectiveBackground(snapshot, el);
  const image = styleOf(el, "background-image");
  const border = ["top", "right", "bottom", "left"].filter(
    (side) => (px(styleOf(el, `border-${side}-width`)) ?? 0) >= 0.5 && !["none", "hidden", ""].includes(styleOf(el, `border-${side}-style`)) && (parseColor(styleOf(el, `border-${side}-color`))?.a ?? 0) > 0
  ).length >= 3;
  return Math.max(Math.abs(fill.r - under.r), Math.abs(fill.g - under.g), Math.abs(fill.b - under.b)) > 3 || image !== "" && image !== "none" || border || parseShadow(styleOf(el, "box-shadow")).some(
    (layer) => layer.color.a >= 0.03 && (layer.x !== 0 || layer.y !== 0 || layer.blur > 0 || layer.spread !== 0)
  );
};
var labelContext = (snapshot, el, partner = el) => {
  const path = lineage2(snapshot, el);
  if (!displayed(snapshot, el) || path.some(
    (a) => ["nav", "form", "table", "thead", "tbody", "tfoot", "figure", "figcaption", "ol", "ul", "li"].includes(a.tag) || a.attributes["role"] === "navigation" || a.attributes["aria-hidden"] === "true" || a.attributes["data-impeccable-allow-kickers"] !== void 0 || /breadcrumb/i.test(`${a.attributes["class"] ?? ""} ${a.attributes["aria-label"] ?? ""}`)
  ))
    return false;
  const context2 = path.find(
    (a) => ["article", "button", "a", "li"].includes(a.tag) || ["listitem", "option"].includes(a.attributes["role"] ?? "")
  );
  if (!context2 || context2.rect.height > snapshot.viewport.height * 2 || !lineage2(snapshot, partner).includes(context2))
    return true;
  if (context2.tag !== "article") return false;
  const above = lineage2(snapshot, context2).slice(1);
  if (above.some(
    (a) => ["a", "button", "li"].includes(a.tag) || ["listitem", "option"].includes(a.attributes["role"] ?? "")
  ))
    return false;
  if (path.slice(1, path.findIndex((a) => a.index === context2.index) + 1).some((a) => lineage2(snapshot, partner).includes(a) && drawsBox(snapshot, a)))
    return false;
  let below = context2;
  for (const up of above.slice(0, 3)) {
    if (up.tag === "body") break;
    const otherArticle = [...descendants(snapshot, up)].some((a) => a.tag === "article" && a.index !== context2.index);
    if (!otherArticle && drawsBox(snapshot, up)) return false;
    if (up.children.length !== 1 || up.children[0] !== below.index) break;
    below = up;
  }
  return true;
};
var styledLabel = (label, heading) => {
  const size = fontSizePx(label);
  const headingSize = fontSizePx(heading);
  if (size <= 0 || size > Math.max(13, Math.min(16, headingSize * 0.45)) || headingSize > 0 && headingSize < size * 1.3)
    return false;
  const color = parseColor(styleOf(label, "color"));
  return /mono/i.test(styleOf(label, "font-family")) || Number(styleOf(label, "font-weight")) >= 600 || (px(styleOf(label, "letter-spacing")) ?? 0) >= 0.5 || styleOf(label, "text-transform") === "uppercase" || color !== null && Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b) >= 40;
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/numbered-section-labels.ts
var numberedSectionLabels = {
  meta: {
    id: "numbered-section-labels",
    name: "Tiny numbered section labels",
    category: "slop",
    severity: "advisory",
    engine: "page",
    description: "Multiple headings carry tiny styled numeric indices that add scaffolding rather than information.",
    fixHint: "Remove decorative section numbers or make necessary numbering part of the heading."
  },
  check: ({ snapshot }) => {
    const seen = /* @__PURE__ */ new Set();
    const candidates = snapshot.elements.flatMap((heading) => {
      if (!["h2", "h3", "h4"].includes(heading.tag) || heading.text.length < 3) return [];
      const label = labelBefore2(snapshot, heading);
      if (!label || seen.has(label.index) || !labelContext(snapshot, heading, label) || !labelContext(snapshot, label, heading) || !["span", "p", "div", "small", "em", "strong", "b"].includes(label.tag))
        return [];
      const text = (label.ownText || label.text).replace(/\s+/g, " ").trim();
      const index = parsedIndex(text);
      if (index === null || !styledLabel(labelType2(snapshot, label), heading)) return [];
      if ([...descendants(snapshot, label)].some(
        (el) => ["img", "picture", "video", "canvas"].includes(el.tag) || el.tag === "svg" && snapshot.elements[el.parent ?? -1]?.ownText.match(/^\d{2}$/)
      ))
        return [];
      seen.add(label.index);
      return [{ label, heading, text, index }];
    });
    const hashWords = candidates.filter((c) => c.text.startsWith("#")).map((c) => /^#\d+\s+(\S+)/.exec(c.text)?.[1]?.toLowerCase());
    const matchingHashes = hashWords.length >= 2 && hashWords[0] !== void 0 && hashWords.every((w) => w === hashWords[0]);
    const filtered = matchingHashes ? candidates.filter((c) => !c.text.startsWith("#")) : candidates;
    if (filtered.length < 2 || new Set(filtered.map((c) => c.index)).size < 2) return [];
    return filtered.map(({ label, heading, text }) => ({
      element: label,
      message: `${filtered.length} tiny numeric labels beside section headings`,
      snippet: `${text.slice(0, 24)} / ${heading.text.slice(0, 60)}`
    }));
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/repeated-container-text.ts
var skip = (snapshot, el) => lineage2(snapshot, el).some(
  (a) => ["table", "select", "datalist", "nav", "menu"].includes(a.tag) || ["navigation", "menu", "menubar", "listbox", "grid", "tablist", "radiogroup"].includes(
    a.attributes["role"] ?? ""
  ) || a.attributes["aria-hidden"] === "true"
);
var repeatedContainerText = {
  meta: {
    id: "repeated-container-text",
    name: "Same text repeated inside one container",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "One card repeats a short string in at least three different structural slots.",
    fixHint: "State the status once; remove redundant labels from the other slots."
  },
  check: ({ snapshot }) => {
    const containers = snapshot.elements.filter((el) => {
      if (!["div", "section", "article", "aside", "main", "figure", "form", "fieldset", "details", "li"].includes(
        el.tag
      ) || skip(snapshot, el))
        return false;
      const shadow = styleOf(el, "box-shadow");
      const border = ["top", "right", "bottom", "left"].filter((side) => (px(styleOf(el, `border-${side}-width`)) ?? 0) >= 1).length >= 3;
      const radius2 = (px(styleOf(el, "border-top-left-radius")) ?? 0) > 0;
      const background = (parseColor(styleOf(el, "background-color"))?.a ?? 0) > 0.1;
      return (shadow !== "" && shadow !== "none" || border) && (radius2 || background);
    });
    const containerIds = new Set(containers.map((el) => el.index));
    const hits = [];
    for (const container of containers) {
      if (!paintedText(snapshot, container)) continue;
      const nodes = [...descendants(snapshot, container)];
      if (nodes.length > 250) continue;
      const groups = /* @__PURE__ */ new Map();
      for (const el of nodes) {
        const path = [...ancestors(snapshot, el)];
        const owned = path.slice(
          0,
          path.findIndex((a) => a.index === container.index)
        );
        if (owned.some((a) => containerIds.has(a.index)) || skip(snapshot, el) || !paintedText(snapshot, el)) continue;
        if (/icon|material-symbols|(?:^|\s)fa[srlbd]?(?:\s|-|$)/i.test(el.attributes["class"] ?? "")) continue;
        const text = el.ownText.trim();
        if (text.length < 4 || text.length > 48 || !/[a-zA-Z]/.test(text)) continue;
        const signature = [el, ...owned].map((a) => {
          const classes2 = (a.attributes["class"] ?? "").split(/\s+/).filter(
            (c) => c !== "" && !c.split(/[-_]/).some((part) => part.length >= 4 && /^[a-f\d]+$/i.test(part) && /\d/.test(part))
          ).sort().join(".");
          return `${a.tag}${classes2 === "" ? "" : `.${classes2}`}`;
        }).join(">");
        const signatures = groups.get(text) ?? [];
        signatures.push(signature);
        groups.set(text, signatures);
      }
      for (const [text, signatures] of groups)
        if (signatures.length >= 3 && new Set(signatures).size >= 3)
          hits.push({
            element: container,
            message: `Same text rendered ${signatures.length} times in distinct slots`,
            snippet: text.slice(0, 40)
          });
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/script-error.ts
var scriptError = {
  meta: {
    id: "script-error",
    name: "Uncaught script error on load",
    category: "quality",
    severity: "error",
    engine: "page",
    description: "An uncaught exception or rejected promise occurred while the page loaded.",
    fixHint: "Fix the failing script or handle its rejected promise, then verify the page loads without uncaught errors."
  },
  check: ({ snapshot }) => {
    if (!snapshot.scriptErrorsCaptured) {
      return [
        {
          element: null,
          message: "Script errors were not captured: this renderer could not install its error probe before the page's scripts",
          snippet: snapshot.url,
          severity: "advisory",
          severityFixed: true
        }
      ];
    }
    const counts = /* @__PURE__ */ new Map();
    const hits = [];
    for (const error of new Set(snapshot.scriptErrors)) {
      const hydration = /Minified React error #(418|419|422|423|425)(?!\d)/.test(error);
      const media = error.includes("AbortError") && error.includes("The play() request was interrupted");
      const adTech = /browsingTopics|joinAdInterestGroup|runAdAuction|adsbygoogle|_prebidjs/.test(error);
      const kind = adTech ? "ad-tech" : hydration || media ? "recoverable" : "uncaught";
      const count = counts.get(kind) ?? 0;
      if (error.trim() === "" || count >= 3) continue;
      counts.set(kind, count + 1);
      hits.push({
        element: null,
        message: kind === "uncaught" ? "Uncaught page script error" : `Page script error (${kind})`,
        snippet: error,
        severity: kind === "uncaught" ? "error" : "advisory"
      });
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/skipped-heading.ts
var skippedHeading = {
  meta: {
    id: "skipped-heading",
    name: "Skipped heading level",
    category: "quality",
    severity: "warning",
    engine: "page",
    description: "A heading jumps over a level in the visible content outline.",
    fixHint: "Use the next heading level and style it independently of its semantic rank."
  },
  check: ({ snapshot }) => {
    const hits = [];
    let previous2 = 0;
    let previousText = "";
    let previousFooter;
    let previousOpensFooter = false;
    const squash4 = (text) => text.replace(/\s/g, "");
    const sourceTags = ["script", "style", "noscript", "template"];
    const textChars = snapshot.elements.filter((el) => displayed(snapshot, el) && el.style["visibility"] !== "hidden" && !sourceTags.includes(el.tag)).reduce((total, el) => total + [...squash4(el.ownText)].length, 0);
    const hidden4 = (el) => el.attributes["inert"] !== void 0 || el.attributes["aria-hidden"]?.trim().toLowerCase() === "true";
    const modals = snapshot.elements.filter(
      (el) => (el.attributes["aria-modal"] === "true" || ["dialog", "alertdialog"].includes(el.attributes["role"] ?? "") || el.tag === "dialog" && el.attributes["open"] !== void 0) && !hidden4(el) && displayed(snapshot, el) && el.rect.width > 0 && el.rect.height > 0 && el.style["visibility"] !== "hidden"
    );
    const mockups = new Set(
      snapshot.elements.filter((root) => {
        if (!hidden4(root) || root.rect.width < 120 || root.rect.height < 80) return false;
        if ([
          "html",
          "body",
          "main",
          "header",
          "footer",
          "nav",
          "aside",
          "section",
          "article",
          "form",
          "dialog",
          "li",
          "tr",
          "td",
          "th",
          "tbody",
          "thead",
          "table",
          "details",
          "summary"
        ].includes(root.tag))
          return false;
        if ((root.attributes["role"] ?? "").trim().split(/\s+/).some((r) => r !== "" && !["presentation", "none", "img", "figure", "group"].includes(r)))
          return false;
        if (root.attributes["aria-modal"] !== void 0 || root.attributes["data-aria-hidden"] !== void 0 || ["fixed", "sticky"].includes(root.style["position"] ?? ""))
          return false;
        const names = `${root.attributes["class"] ?? ""} ${root.attributes["id"] ?? ""}`;
        if (/(?:^|[\s_-])(clones?|cloned|copy|duplicate|dup|carousel|embla|flicking|glide|keen|slick|slides?|slider|splide|swiper|marquee|ticker|menu|submenu|dropdown|popup|popover|modal|drawer|dialog|tooltip|toast|offcanvas|overlay|nav|navbar|navigation|panel|tab|tabpanel|accordion|collapse|collapsible|intro|splash|loader|preloader|loading|banner|cookies?|consent|sidebar|sidenav|toc)(?:$|[\s_-])/i.test(
          names
        ))
          return false;
        const ancestors2 = lineage2(snapshot, root).slice(1);
        if (ancestors2.some(
          (a) => [
            "h1",
            "h2",
            "h3",
            "h4",
            "h5",
            "h6",
            "p",
            "a",
            "button",
            "label",
            "summary",
            "legend",
            "caption",
            "figcaption",
            "blockquote",
            "q"
          ].includes(a.tag)
        ))
          return false;
        const nodes = [root, ...descendants(snapshot, root)];
        if (nodes.length > 3e3 || nodes.some((el) => el.tag === "h1")) return false;
        const runs = nodes.filter(
          (el) => displayed(snapshot, el) && el.style["visibility"] !== "hidden" && !sourceTags.includes(el.tag) && squash4(el.ownText) !== ""
        );
        const chars = runs.reduce((total, el) => total + [...squash4(el.ownText)].length, 0);
        if (runs.length < 3 || textChars === 0 || chars * 2 >= textChars) return false;
        const fields = nodes.filter(
          (el) => ["input", "select", "textarea"].includes(el.tag) && !(el.tag === "input" && el.attributes["type"]?.toLowerCase() === "hidden")
        );
        const linkedRuns = runs.filter(
          (el) => lineage2(snapshot, el).some((a) => a.tag === "a" && (a.attributes["href"] ?? "").trim() !== "")
        );
        if (fields.length >= 2 || fields.length > 0 && nodes.some((el) => el.tag === "label") || linkedRuns.length * 2 >= runs.length)
          return false;
        if (modals.some((modal) => !nodes.includes(modal) && !lineage2(snapshot, root).includes(modal))) return false;
        const text = squash4(root.text);
        if (text !== "" && ancestors2.some((a) => squash4(a.attributes["aria-label"] ?? "").includes(text)))
          return false;
        const parent = parentOf(snapshot, root);
        const peers = parent ? childrenOf(snapshot, parent).filter((el) => el.index !== root.index) : [];
        const classes2 = (root.attributes["class"] ?? "").split(/\s+/).filter(Boolean);
        return !peers.some((peer) => {
          const peerClasses = (peer.attributes["class"] ?? "").split(/\s+/).filter(Boolean);
          const sameShape = peer.tag === root.tag && classes2.length === 0 === (peerClasses.length === 0) && classes2.every((c) => peerClasses.includes(c));
          const shown4 = displayed(snapshot, peer) && peer.style["visibility"] !== "hidden" && !hidden4(peer);
          if (shown4 && (sameShape && peer.rect.width > 0 && peer.rect.height > 0 || text !== "" && squash4(peer.text) === text))
            return true;
          const alternative = peer.rect.width <= 1 || peer.rect.height <= 1 || /sr-only|visually-?hidden|screen-?reader|a11y-hidden|hidden-visually/i.test(
            peer.attributes["class"] ?? ""
          );
          return shown4 && alternative && peer.text.trim() !== "" && !/\b(demo|demonstration|illustrat\w*|interface|screen ?shots?|mock-?ups?|graphic|animation|animated|preview|image|video|visual|diagram|depict\w*|shows|showing|displayed)\b/i.test(
            peer.text
          );
        });
      }).map((el) => el.index)
    );
    for (const el of snapshot.elements) {
      const level = headingLevel(el);
      if (level === null || !displayed(snapshot, el) || el.rect.width <= 0 || el.rect.height <= 0) continue;
      const path = lineage2(snapshot, el);
      if (path.some((a) => mockups.has(a.index))) continue;
      if (path.some(
        (a) => a.style["visibility"] === "hidden" || a.tag === "dialog" && a.attributes["open"] === void 0
      ))
        continue;
      const footer = path.find(
        (a) => a.tag === "footer" || a.attributes["role"] === "contentinfo" || a.attributes["id"] === "footer"
      )?.index;
      const opensFooter = footer !== void 0 && footer !== previousFooter;
      const intoFooter = footer !== void 0 && (opensFooter || previousOpensFooter);
      const skips = previous2 > 0 && level > previous2 + 1;
      if (skips && !intoFooter)
        hits.push({
          element: el,
          message: `h${previous2} followed by h${level}; missing h${previous2 + 1}`,
          snippet: `${previousText.slice(0, 60)} / ${el.text.slice(0, 60)}`
        });
      previousOpensFooter = opensFooter && previous2 > 0 && !skips;
      previousFooter = footer;
      previous2 = level;
      previousText = el.text;
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/theater-slop-phrase.ts
var HEADS = [
  "accessibility",
  "accountability",
  "agile",
  "alignment",
  "compliance",
  "diversity",
  "engagement",
  "governance",
  "growth",
  "hiring",
  "hygiene",
  "innovation",
  "inclusion",
  "kindness",
  "leadership",
  "metrics",
  "privacy",
  "process",
  "productivity",
  "quality",
  "safety",
  "security",
  "strategy",
  "sustainability",
  "transparency",
  "trust",
  "wellness"
];
var theaterSlopPhrase = {
  meta: {
    id: "theater-slop-phrase",
    name: "Theater framing copy",
    category: "slop",
    severity: "advisory",
    engine: "page",
    description: "Calling a practice theater dismisses it without explaining the defect.",
    fixHint: "Describe the missing behavior or evidence instead of dismissing it as theater."
  },
  check: ({ snapshot }) => {
    const match = [...pageText(snapshot).matchAll(/\b(\w+)\s+theater\b/gi)].find(
      (m) => HEADS.some((head) => head === m[1]?.toLowerCase())
    );
    return match ? [{ element: null, message: "Dismissive theater framing", snippet: match[0] }] : [];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/copy/index.ts
var COPY_RULES = [
  emDashOveruse,
  marketingBuzzword,
  aphoristicCadence,
  theaterSlopPhrase,
  numberedSectionLabels,
  repeatedContainerText,
  skippedHeading,
  brokenImage,
  scriptError
];

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/ai-color-palette.ts
var aiColorPalette2 = {
  meta: {
    id: "ai-color-palette",
    name: "AI color palette",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "Purple heading ink or a purple-to-cool gradient repeats a generic palette.",
    fixHint: "Choose colors from the product's visual identity."
  },
  extensions: sourceExtensions,
  check: lineCheck(
    [/\btext-(?:purple|violet|indigo)-(\d+)\b/g, /\bfrom-(?:purple|violet|indigo)-(\d+)\b/g],
    ({ match, scope }) => {
      if (match[0].startsWith("text-")) return /\btext-[2-9]xl\b|<h[1-3]/i.test(scope) ? `${match[0]} on heading` : null;
      return /\bto-(?:purple|violet|indigo|blue|cyan|pink|fuchsia)-\d+\b/.test(scope) ? `${match[0]} gradient` : null;
    }
  )
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/aphoristic-cadence.ts
var aphoristicCadence2 = {
  meta: {
    id: "aphoristic-cadence",
    name: "Aphoristic-cadence copy",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "Several clipped rebuttals give page copy a repetitive slogan rhythm.",
    fixHint: "Replace repeated slogans with specific, naturally paced sentences."
  },
  extensions: componentExtensions,
  check: (context2) => {
    const source2 = pageSource(context2);
    if (source2 === null) return [];
    const text = bodyText(source2);
    const count = [...text.matchAll(/\bNot an? [a-z][^.!?]{1,40}[.!]\s+[A-Z][^.!?]{1,60}[.!]/g)].length + [...text.matchAll(/\b[A-Z][^.!?]{4,80}[.!]\s+(No|Just)\s+[a-z][^.!?]{2,60}[.!]/g)].length;
    return count >= 3 ? [sourceHit(source2, 0, `${count} clipped slogan constructions`)] : [];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/js-punctuation.ts
function* jsPunctuation(text) {
  let quote = "";
  let template = false;
  let paren = 0;
  let brace = 0;
  const interpolations = [];
  for (let at2 = 0; at2 < text.length; at2++) {
    const ch = text[at2] ?? "";
    if (quote) {
      if (ch === "\\") at2++;
      else if (ch === quote) quote = "";
      continue;
    }
    if (template && interpolations.length === 0) {
      if (ch === "\\") at2++;
      else if (ch === "$" && text[at2 + 1] === "{") {
        interpolations.push(++brace);
        at2++;
      } else if (ch === "`") template = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "`") {
      template = true;
      continue;
    }
    if (ch === "(") {
      paren++;
      continue;
    }
    if (ch === ")") {
      paren--;
      continue;
    }
    if (ch === "{") {
      brace++;
      continue;
    }
    if (ch === "}") {
      brace--;
      if (interpolations.length > 0 && brace < (interpolations.at(-1) ?? 0)) interpolations.pop();
      continue;
    }
    yield { ch, at: at2, paren, brace };
  }
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/markup-scope.ts
function tagAt(text, index) {
  for (const m of text.matchAll(/<[a-z][\w:.-]*(?:[^"'`{}>]|"[^"]*"|'[^']*'|`[^`]*`|\{(?:[^{}]|\{[^{}]*\})*\})*>/gi)) {
    if ((m.index ?? 0) <= index && index <= (m.index ?? 0) + m[0].length) return m[0];
  }
  return text;
}
function exclusiveScopes(text) {
  let question = -1;
  let paren = 0;
  let brace = 0;
  let colon = -1;
  let nested = 0;
  let end = text.length;
  for (const token of jsPunctuation(text)) {
    const sameDepth = token.paren === paren && token.brace === brace;
    const isQuestion = token.ch === "?" && !/[?.]/.test(text[token.at - 1] ?? "") && !/[?.]/.test(text[token.at + 1] ?? "");
    if (colon >= 0) {
      if (token.ch === "," && sameDepth) {
        end = token.at;
        break;
      }
    } else if (question < 0 && isQuestion) {
      question = token.at;
      paren = token.paren;
      brace = token.brace;
    } else if (question >= 0 && isQuestion && sameDepth) nested++;
    else if (question >= 0 && token.ch === ":" && sameDepth) {
      if (nested > 0) nested--;
      else colon = token.at;
    }
  }
  if (question < 0 || colon < 0) return [text];
  return [text.slice(question + 1, colon), text.slice(colon + 1, end)].flatMap(
    (part) => exclusiveScopes(part).map((arm) => text.slice(0, question) + arm + text.slice(end))
  );
}
function solidBackground(scope, gray = false) {
  for (const m of scope.matchAll(
    /\bbg-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(\d+)\b/g
  )) {
    const at2 = m.index ?? 0;
    const prefix = scope.slice(0, at2).split(/\s/).at(-1) ?? "";
    const state = /(?:^|:)(?:!?hover|focus(?:-visible|-within)?|active|visited|disabled|checked|open|enabled|invalid|placeholder|group-[^:]*|peer-[^:]*|aria-[^:]*|data-[^:]*):$/.test(
      prefix
    );
    if (scope[at2 + m[0].length] !== "/" && !state && (!gray || Number(m[1]) >= 200)) return m[0];
  }
  return null;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/border-accent-on-rounded.ts
var borderAccentOnRounded2 = {
  meta: {
    id: "border-accent-on-rounded",
    name: "Border accent on rounded element",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "A thick top or bottom border meets a rounded element.",
    fixHint: "Remove the accent border or use square corners."
  },
  extensions: sourceExtensions,
  check: lineCheck(
    [/\bborder-[tb]-(\d+)\b/g, /border-(?:top|bottom)\s*:\s*(\d+)px\s+solid/gi],
    ({ match, line, scope, offset, pass }) => {
      if (match[0].startsWith("border-t-") || match[0].startsWith("border-b-")) {
        const tag = tagAt(line, match.index ?? 0);
        return Number(match[1]) >= 1 && /\brounded(?!-none\b)(?:-\w+)?\b/.test(tag) && !/\banimate-spin\b/.test(tag) ? match[0] : null;
      }
      if (Number(match[1]) < 3) return null;
      const scopes = cssScopes(pass.text, pass.sass);
      const own = scopes.filter((s) => s.start <= offset && offset <= s.end).sort((a, b) => b.start - a.start)[0];
      const radius2 = own ? scopes.some(
        (s) => selectorMatches(selectorHost(s), selectorHost(own)) && /(?:^|[;{\s])border[-\w]*radius\s*:/.test(s.body)
      ) : /border-radius/i.test(scope);
      return radius2 ? match[0] : null;
    }
  )
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/image-tags.ts
function closingBrace(text, start) {
  let depth = 0;
  let quote = "";
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = "";
    } else if (ch === "'" || ch === '"' || ch === "`") quote = ch;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return i;
  }
  return text.length;
}
function imageTags(text, script) {
  const images = [];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{" && depth > 0) {
      const end = closingBrace(text, i);
      images.push(
        ...imageTags(text.slice(i + 1, end), true).map((hit) => ({ tag: hit.tag, offset: i + 1 + hit.offset }))
      );
      i = end;
      continue;
    }
    if (script && depth === 0 && (ch === '"' || ch === "'" || ch === "`")) {
      const quote2 = ch;
      while (++i < text.length) {
        if (text[i] === "\\") i++;
        else if (text[i] === quote2) break;
      }
      continue;
    }
    if (script && depth === 0 && ch === "/" && /(?:^|[=(:,!&|?;{}]|\breturn)\s*$/.test(text.slice(0, i))) {
      let bracket = false;
      while (++i < text.length) {
        if (text[i] === "\\") i++;
        else if (text[i] === "[") bracket = true;
        else if (text[i] === "]") bracket = false;
        else if (text[i] === "/" && !bracket) break;
      }
      continue;
    }
    if (ch !== "<" || !/^<\/?[A-Za-z_$\u0080-\uffff>]/.test(text.slice(i, i + 3))) continue;
    const start = i;
    let quote = "";
    for (; i < text.length && i - start < 8192; i++) {
      const c = text[i];
      if (quote) {
        if (c === "\\") i++;
        else if (c === quote) quote = "";
      } else if (c === '"' || c === "'") quote = c;
      else if (c === "{") {
        const end = closingBrace(text, i);
        images.push(
          ...imageTags(text.slice(i + 1, end), script).map((hit) => ({ tag: hit.tag, offset: i + 1 + hit.offset }))
        );
        i = end;
      } else if (c === ">") break;
    }
    const tag = text.slice(start, i + 1);
    if (/^<img\b/i.test(tag) && tag.endsWith(">")) images.push({ tag, offset: start });
    if (/^<\/(?:[A-Za-z_$]|>)/.test(tag)) depth = Math.max(0, depth - 1);
    else if (!/\/>$/.test(tag) && !/^<(?:img|input|br|hr|meta|link)\b/i.test(tag)) depth++;
    if (/^<(?:script|style)\b/i.test(tag)) {
      const end = new RegExp(`</${/^<(\w+)/.exec(tag)?.[1] ?? ""}\\s*>`, "gi");
      end.lastIndex = i + 1;
      const close = end.exec(text);
      if (close) {
        i = close.index + close[0].length - 1;
        depth = Math.max(0, depth - 1);
      }
    }
  }
  return images;
}
function missingImageSource(tag, ext) {
  let i = 4;
  while (i < tag.length) {
    while (/[\s/]/.test(tag[i] ?? "")) i++;
    if (i >= tag.length || tag[i] === ">") break;
    if (tag[i] === "{") {
      const end = closingBrace(tag, i);
      const expression = tag.slice(i + 1, end).trim();
      if (/^\.\.\./.test(expression) || ["svelte", "astro"].includes(ext) && /^(?:src|srcset)$/.test(expression))
        return false;
      i = end + 1;
      continue;
    }
    const start = i;
    while (i < tag.length && !/[\s=/>]/.test(tag[i] ?? "")) i++;
    const name = tag.slice(start, i);
    const base = name.split(".")[0] ?? "";
    const source2 = /(?:^|[:-])(?:src|srcset)$/i.test(base);
    if (ext === "vue" && (source2 && name.includes(":") || name === "v-bind")) return false;
    while (/\s/.test(tag[i] ?? "")) i++;
    if (tag[i] !== "=") {
      if (source2 && name.includes(":")) return false;
      if (i === start) i++;
      continue;
    }
    i++;
    while (/\s/.test(tag[i] ?? "")) i++;
    if (tag[i] === "{") {
      i = closingBrace(tag, i) + 1;
      if (source2) return false;
      continue;
    }
    const quote = tag[i] === "'" || tag[i] === '"' ? tag[i++] : null;
    const valueStart = i;
    while (i < tag.length && (quote ? tag[i] !== quote : !/[\s>]/.test(tag[i] ?? ""))) i++;
    const value = tag.slice(valueStart, i).trim();
    if (quote) i++;
    if (source2 && value && value !== "#") return false;
  }
  return true;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/broken-image.ts
var brokenImage2 = {
  meta: {
    id: "broken-image",
    name: "Broken or placeholder image",
    category: "quality",
    severity: "warning",
    engine: "source",
    description: "An image tag has no statically usable source or source set.",
    fixHint: "Supply a real image source or remove the unused image element."
  },
  extensions: sourceExtensions,
  check: ({ file }) => {
    const ext = extensionOf(file.path);
    if (sheetExtensions.includes(ext)) return [];
    const script = ["js", "jsx", "ts", "tsx", "mjs", "cjs"].includes(ext);
    const text = stripComments(file.text, script);
    return imageTags(text, script).filter((hit) => missingImageSource(hit.tag, ext)).map((hit) => sourceHit(file.text, hit.offset, "Image has no source", hit.tag.slice(0, 100)));
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/codex-grid-background.ts
var codexGridBackground2 = {
  meta: {
    id: "codex-grid-background",
    name: "Decorative grid-line background",
    category: "slop",
    severity: "advisory",
    engine: "source",
    description: "Two tiled hairline gradients draw a decorative background grid.",
    fixHint: "Remove the grid unless it communicates structure or data."
  },
  extensions: sourceExtensions,
  check: (context2) => {
    const text = sourcePasses(context2)[0]?.text ?? "";
    const blocks = [
      ...cssScopes(text).map((s) => ({ body: s.body, offset: text.indexOf("{", s.start) })),
      ...[...text.matchAll(/\bstyle\s*=\s*["']([^"']*)["']/gi)].map((m) => ({
        body: m[1] ?? "",
        offset: m.index ?? 0
      }))
    ];
    for (const block of blocks) {
      const backgrounds = [...block.body.matchAll(/\bbackground(?:-image)?\s*:\s*([^;{}"']*)/gi)].map((m) => m[1] ?? "").join(";");
      const lines = [
        ...backgrounds.matchAll(
          /\b\d{1,3}px\s*,\s*transparent\s+\d{1,3}px|transparent\s+calc\(100%\s*-\s*\d{1,3}px\)/gi
        )
      ].length;
      if (lines >= 2 && (/background-size\s*:[^;{}"']*\b\d{1,3}px\b/i.test(block.body) || /\/\s*\d{1,3}px\b/.test(backgrounds)))
        return [sourceHit(context2.file.text, block.offset, "Two-axis gradient background grid")];
    }
    return [];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/source-shadow.ts
function sourceShadows(value, status = false) {
  const filled = value.replace(
    /var\([^)]*\)|(?:rgba?|hsla?|hwb|color|oklab|oklch)\([^()]*\)|#[0-9a-f]{3,8}\b|\b[a-z]+\b(?!\s*\()/gi,
    (token) => {
      if (token.toLowerCase() === "inset" || token.toLowerCase() === "px") return token;
      if (token.startsWith("var(")) {
        const colored2 = /(?:^|-)(?:accent|kinpaku|patina|gold|red|orange|amber|yellow|lime|green|emerald|teal|cyan|blue|indigo|violet|purple|magenta|pink|rose|coral|aqua|mint|burgundy|crimson|scarlet)(?:-|[);])/i.test(
          token
        ) || status && /danger|error|warning|success|broken/.test(token);
        return colored2 ? "#d0342c" : "#000";
      }
      const c = authoredColor(token);
      return c ? `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})` : token;
    }
  );
  return parseShadow(filled);
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/dark-glow.ts
var darkGlow2 = {
  meta: {
    id: "dark-glow",
    name: "Glowing shadow accents",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "A colored blurred shadow creates a visible glow.",
    fixHint: "Use neutral elevation shadows instead of chromatic halos."
  },
  extensions: componentExtensions,
  check: (context2) => {
    const text = pageSource(context2);
    if (text === null) return [];
    const dark = darkBackground(text);
    for (const m of resolveValues(text).matchAll(/(?<![-\w])(?:box|text)-shadow\s*:\s*([^;{}]+)/gi)) {
      for (const s of sourceShadows(m[1] ?? "")) {
        if (Math.max(s.color.r, s.color.g, s.color.b) - Math.min(s.color.r, s.color.g, s.color.b) < 30 || s.blur <= 4 || s.blur * s.color.a < 3 || s.blur / 2 + s.spread <= 0)
          continue;
        if (dark || s.x === 0 && s.y === 0) return [sourceHit(text, m.index ?? 0, "Colored shadow glow")];
      }
    }
    return [];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/em-dash-overuse.ts
var emDashOveruse2 = {
  meta: {
    id: "em-dash-overuse",
    name: "Em-dash overuse",
    category: "slop",
    severity: "advisory",
    engine: "source",
    description: "Body copy repeatedly uses em dashes in a short space.",
    fixHint: "Break repeated asides into sentences or use simpler punctuation."
  },
  extensions: componentExtensions,
  check: (context2) => {
    const source2 = pageSource(context2);
    if (source2 === null) return [];
    const text = bodyText(source2).replace(/&mdash;|&#0*8212;|&#x0*2014;/gi, EM_DASH);
    const count = [...text.matchAll(/\u2014|(?<!-)--(?!-)/g)].length;
    return count >= 8 && text.length <= count * 500 ? [sourceHit(source2, 0, `${count} em dashes in body copy`)] : [];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/gradient-text.ts
var gradientText2 = {
  meta: {
    id: "gradient-text",
    name: "Gradient text",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "Clipped text uses a decorative gradient fill.",
    fixHint: "Use a solid text color with a clear hierarchy."
  },
  extensions: sourceExtensions,
  check: lineCheck([/(?:-webkit-)?background-clip\s*:\s*text/gi, /\bbg-clip-text\b/g], ({ match, scope }) => {
    if (match[0] === "bg-clip-text") return /\bbg-gradient-to-/i.test(scope) ? "bg-clip-text + bg-gradient" : null;
    return /gradient/i.test(scope) ? "background-clip: text + gradient" : null;
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/gray-on-color.ts
var grayOnColor2 = {
  meta: {
    id: "gray-on-color",
    name: "Gray text on colored background",
    category: "quality",
    severity: "warning",
    engine: "source",
    description: "Gray utility text shares an element and conditional branch with a solid colored fill.",
    fixHint: "Use ink derived from the surface hue, or a neutral surface."
  },
  extensions: sourceExtensions,
  check: lineCheck([/\btext-(?:gray|slate|zinc|neutral|stone)-(\d+)\b/g], ({ match, line }) => {
    if (Number(match[1]) >= 700) return null;
    const bg = exclusiveScopes(tagAt(line, match.index ?? 0)).filter((scope) => scope.includes(match[0])).map((scope) => solidBackground(scope, true)).find((value) => value !== null);
    return bg ? `${match[0]} on ${bg}` : null;
  })
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/hover-layout-shift.ts
var LAYOUT_PROPS = /* @__PURE__ */ new Set([
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "padding-inline",
  "padding-block",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "margin-inline",
  "margin-block",
  "font-weight",
  "font-size",
  "letter-spacing"
]);
var BORDER_WIDTH_RE = /^border(?:-(?:top|right|bottom|left))?(?:-width)?$/;
function extractBorderWidth(prop, value) {
  const cleaned = value.trim().toLowerCase();
  if (cleaned === "none" || cleaned === "0") return "0px";
  if (prop.endsWith("-width")) return cleaned;
  const m = /(?:^|\s)(thin|medium|thick|\d*\.?\d+(?:px|rem|em)|0)(?=\s|$)/i.exec(cleaned);
  return m?.[1]?.toLowerCase() ?? null;
}
function baseHasSameBorderWidth(scopes, host, prop, width) {
  for (const s of scopes) {
    const sHost = selectorHost(s);
    if (/:(?:hover|focus-visible|focus)\b/.test(sHost)) continue;
    if (!selectorMatches(sHost, host)) continue;
    const baseDecls = declarations(s.body);
    const candidates = prop === "border" || prop === "border-width" ? ["border", "border-width"] : [prop, "border", "border-width"];
    for (const key of candidates) {
      const val = baseDecls.get(key);
      if (val && extractBorderWidth(key, val) === width) return true;
    }
  }
  return false;
}
var tailwindCheck = lineCheck(
  [
    /(?<![\w:-])(?:hover|focus|focus-visible):(border(?:-[trblxyse])?(?:-(?:0|2|4|8))?|(?:p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml)-\d+(?:\.\d+)?|font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)|text-(?:xs|sm|base|lg|xl|2xl|3xl|4xl)|tracking-(?:tighter|tight|normal|wide|wider|widest))(?![\w-])/g
  ],
  ({ match, line }) => {
    const token = match[0];
    const util = match[1] ?? "";
    const tag = tagAt(line, match.index ?? 0);
    if (/^border(?:-[trblxyse])?(?:-(?:0|2|4|8))?$/.test(util)) {
      if (new RegExp(`(?<![:\\w-])${util.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(tag)) {
        return null;
      }
    }
    return `${token} changes layout geometry on hover/focus`;
  }
);
var hoverLayoutShift2 = {
  meta: {
    id: "hover-layout-shift",
    name: "Layout shifts on hover or focus",
    category: "quality",
    severity: "warning",
    engine: "source",
    description: "Hovering or focusing a control changes layout geometry (border width, padding, margin, font weight, font size, or letter spacing) instead of paint or transform.",
    fixHint: "Keep every interactive state the same size as rest; reserve border width with transparent at rest or change color, shadow, outline, or transform instead."
  },
  extensions: sourceExtensions,
  check: (context2) => {
    const hits = [...tailwindCheck(context2)];
    for (const pass of sourcePasses(context2)) {
      if (!pass.css) continue;
      const scopes = cssScopes(pass.text, pass.sass);
      for (const scope of scopes) {
        const host = selectorHost(scope);
        if (/::?(?:before|after)\b/.test(host)) continue;
        if (!/:(?:hover|focus-visible|focus)\b/.test(host)) continue;
        const decls = declarations(scope.body);
        for (const [rawProp, value] of decls) {
          const prop = rawProp.toLowerCase();
          if (LAYOUT_PROPS.has(prop)) {
            hits.push(
              sourceHit(
                context2.file.text,
                pass.offset + scope.start,
                `${host} mutates ${prop} on hover/focus`,
                `${prop}: ${value}`
              )
            );
            break;
          }
          if (BORDER_WIDTH_RE.test(prop)) {
            const width = extractBorderWidth(prop, value);
            if (width && !baseHasSameBorderWidth(scopes, host, prop, width)) {
              hits.push(
                sourceHit(
                  context2.file.text,
                  pass.offset + scope.start,
                  `${host} changes ${prop} (${width}) without matching width at rest`,
                  `${prop}: ${value}`
                )
              );
              break;
            }
          }
        }
      }
    }
    return hits;
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/marketing-buzzword.ts
var phrases = [
  "streamline your",
  "empower your",
  "supercharge your",
  "unleash your",
  "unleash the power",
  "leverage the power",
  "built for the modern",
  "trusted by leading",
  "trusted by the world",
  "best-in-class",
  "industry-leading",
  "world-class",
  "enterprise-grade",
  "next-generation",
  "cutting-edge",
  "transform your business",
  "revolutionize",
  "game-changer",
  "game changing",
  "mission-critical",
  "best of breed",
  "future-proof",
  "future proof",
  "seamless experience",
  "seamlessly integrate",
  "drive engagement",
  "drive growth",
  "drive results",
  "harness the power"
];
var marketingBuzzword2 = {
  meta: {
    id: "marketing-buzzword",
    name: "Marketing buzzword",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "Page copy contains generic promotional phrases instead of concrete information.",
    fixHint: "Describe what the product does and who it helps."
  },
  extensions: componentExtensions,
  check: (context2) => {
    const source2 = pageSource(context2);
    if (source2 === null) return [];
    const text = bodyText(source2).toLowerCase();
    let count = 0;
    for (const phrase of phrases) count += text.split(phrase).length - 1;
    return count > 0 ? [sourceHit(source2, 0, `${count} generic promotional phrases`)] : [];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/marquee.ts
var marquee2 = {
  meta: {
    id: "marquee",
    name: "Auto-scrolling marquee",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "Content moves in a perpetual horizontal loop.",
    fixHint: "Keep content still or let the reader control scrolling."
  },
  extensions: componentExtensions,
  check: (context2) => {
    const text = pageSource(context2);
    return text === null ? [] : marqueeSelectors(text).map((selector) => sourceHit(text, 0, `Horizontal content loop: ${selector}`, selector));
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/monotonous-spacing.ts
var monotonousSpacing2 = {
  meta: {
    id: "monotonous-spacing",
    name: "Monotonous spacing",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "One spacing value dominates a full page with little variation.",
    fixHint: "Vary spacing to distinguish groups from sections."
  },
  extensions: componentExtensions,
  check: (context2) => {
    const text = pageSource(context2);
    if (text === null) return [];
    const vals = [];
    for (const m of text.matchAll(/(?:padding|margin)(?:-(?:top|right|bottom|left))?\s*:\s*(\d+)px/gi)) {
      const v = Number(m[1]);
      if (v > 0 && v < 200) vals.push(v);
    }
    for (const m of text.matchAll(/(?:padding|margin)(?:-(?:top|right|bottom|left))?\s*:\s*([\d.]+)rem/gi)) {
      const v = Math.round(Number(m[1]) * 16);
      if (v > 0 && v < 200) vals.push(v);
    }
    for (const m of text.matchAll(/gap\s*:\s*(\d+)px/gi)) vals.push(Number(m[1]));
    for (const m of text.matchAll(/\b(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap)-(\d+)\b/g))
      vals.push(Number(m[1]) * 4);
    if (vals.length < 10) return [];
    const counts = /* @__PURE__ */ new Map();
    for (const value of vals) {
      const v = Math.round(value / 4) * 4;
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const [dominant2, count] = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] ?? [0, 0];
    if (dominant2 === 0 || count / vals.length <= 0.6 || [...counts.keys()].filter((v) => v > 0).length > 3) return [];
    return [sourceHit(text, 0, `${dominant2}px appears ${count}/${vals.length} times`)];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/overused-font.ts
var fonts = [
  "Inter",
  "Roboto",
  "Open Sans",
  "Lato",
  "Montserrat",
  "Arial",
  "Helvetica",
  "Fraunces",
  "Geist Sans",
  "Geist Mono",
  "Geist",
  "Mona Sans",
  "Plus Jakarta Sans",
  "Space Grotesk",
  "Recoleta",
  "Instrument Sans",
  "Instrument Serif"
];
var overusedFont2 = {
  meta: {
    id: "overused-font",
    name: "Overused font",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "A familiar default typeface appears in a font declaration or import.",
    fixHint: "Choose a typeface suited to the product, or allow the intentional family."
  },
  extensions: sourceExtensions,
  check: lineCheck(
    [
      new RegExp(`font-family\\s*:\\s*['"]?(${fonts.join("|")})\\b`, "gi"),
      /fonts\.googleapis\.com\/css2?\?[^"'\s)<>]*/gi
    ],
    ({ match, context: context2 }) => {
      const query = new URLSearchParams(match[0].slice(match[0].indexOf("?") + 1));
      const family = match[1] ?? query.getAll("family").flatMap((value) => value.split("|")).map((f) => f.split(":")[0] ?? "").find(
        (f) => fonts.some((font) => font.toLowerCase() === f.toLowerCase()) && !context2.config.allowFonts?.some((allowed) => allowed.toLowerCase() === f.toLowerCase())
      );
      if (!family || context2.config.allowFonts?.some((f) => f.toLowerCase() === family.toLowerCase())) return null;
      return match[1] ? match[0] : `Google Fonts: ${family.toLowerCase()}`;
    }
  )
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/radial-halo.ts
var radialHalo2 = {
  meta: {
    id: "radial-halo",
    name: "Radial-gradient background halo",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "A saturated radial gradient fades into a dark background.",
    fixHint: "Use a quieter solid background or purposeful imagery."
  },
  extensions: componentExtensions,
  check: (context2) => {
    const text = pageSource(context2);
    if (text === null) return [];
    const offset = haloOffsets(text)[0];
    return offset === void 0 ? [] : [sourceHit(text, offset, "Radial color halo on a dark page")];
  }
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/corners.ts
var zero = () => [0, 0, 0, 0];
var unknown = () => [null, null, null, null];
var radiusIndices = {
  tl: [0],
  tr: [1],
  br: [2],
  bl: [3],
  ss: [0],
  se: [1],
  ee: [2],
  es: [3],
  t: [0, 1],
  r: [1, 2],
  b: [2, 3],
  l: [0, 3],
  s: [0, 3],
  e: [1, 2]
};
function radiusPx(value) {
  const v = value.trim().replace(/^['"`]|['"`]$/g, "");
  if (v === "0" || v === "none") return 0;
  const m = /^(-?\d*\.?\d+)(px|rem|em|%)?$/.exec(v);
  if (!m) return null;
  return Number(m[1]) * (m[2] === "rem" || m[2] === "em" ? 16 : m[2] === "%" ? 10 : 1);
}
function applyRadii(base, body) {
  let corners2 = [...base];
  if (/@include|@apply|\$\{|#\{|@\{|\.\.\.|(?:^|\n)\s*\+[\w-]+/.test(body)) corners2 = unknown();
  for (const [prop, value] of declarations(body)) {
    const key = prop.replace(/-/g, "").toLowerCase();
    if (key === "borderradius") {
      const vals = value.replace(/^['"`]|['"`]$/g, "").split("/")[0]?.trim().split(/\s+/).map(radiusPx) ?? [];
      const [a = null, b = a, c = a, d = b] = vals;
      corners2 = [a, b, c, d];
    } else {
      const at2 = [
        "bordertopleftradius",
        "bordertoprightradius",
        "borderbottomrightradius",
        "borderbottomleftradius"
      ].indexOf(key);
      const logical = [
        "borderstartstartradius",
        "borderstartendradius",
        "borderendendradius",
        "borderendstartradius"
      ].indexOf(key);
      if (at2 >= 0 || logical >= 0) corners2[at2 >= 0 ? at2 : logical] = radiusPx(value);
    }
  }
  return corners2;
}
function utilityCorners(text) {
  const entries = [
    ...text.matchAll(
      /(?:^|[\s"'`{}])((?:[\w-]+:)*)(rounded(?:-(tl|tr|br|bl|ss|se|ee|es|t|r|b|l|s|e))?(?:-([a-z0-9-]+|\[[^\]]*\]|\([^)]*\)))?)(?=$|[\s"'`{}])/g
    )
  ];
  let corners2 = zero();
  const scale = {
    none: 0,
    xs: 2,
    sm: 4,
    "": 4,
    md: 6,
    lg: 8,
    xl: 12,
    "2xl": 16,
    "3xl": 24,
    "4xl": 32,
    full: 9999
  };
  entries.sort((a, b) => (a[3]?.length ?? 0) - (b[3]?.length ?? 0));
  for (const entry of entries) {
    const size = entry[4] ?? "";
    const value = scale[size] ?? (size.startsWith("[") ? radiusPx(size.slice(1, -1)) : null);
    const indices = radiusIndices[entry[3] ?? ""] ?? [0, 1, 2, 3];
    for (const i of indices) {
      const before = corners2[i];
      corners2[i] = entry[1] ? before === null || value === null ? null : Math.max(before ?? 0, value) : value;
    }
  }
  return corners2;
}
function roundedAway2(corners2, side) {
  const away = side === "left" || side === "start" || side === "l" || side === "s" ? [1, 2] : side === "right" || side === "end" || side === "r" || side === "e" ? [0, 3] : side === "top" ? [3, 2] : [0, 1];
  return away.some((i) => corners2[i] === null) || away.every((i) => (corners2[i] ?? 0) >= 4);
}
function scopeCorners(scope, scopes, host = selectorHost(scope)) {
  let corners2 = zero();
  let declared = false;
  for (const item of scopes) {
    if (selectorMatches(selectorHost(item), host)) {
      const body = item.body;
      if (/\bborder[-\w]*radius\s*:|\bborder\w*Radius\s*:|@include|@apply|\$\{|(?:^|\n)\s*\+[\w-]+/.test(body))
        declared = true;
      corners2 = applyRadii(corners2, body);
    }
  }
  if (declared) return corners2;
  const sheet = zero();
  for (const item of scopes) {
    const own = applyRadii(zero(), item.body);
    for (let i = 0; i < 4; i++)
      sheet[i] = sheet[i] === null || own[i] === null ? null : Math.max(sheet[i] ?? 0, own[i] ?? 0);
  }
  return sheet;
}
function tagCorners(tag, styleText, imports) {
  let corners2 = utilityCorners(tag);
  if (/\{\s*\.\.\.|(?:className|class|tw)\s*=\s*\{[^}]*[?:]|(?:className|class|tw)\s*=\s*\{\s*[\w$]+\s*\}|(?:v-bind:class|:class|class:)/.test(
    tag
  ))
    corners2 = unknown();
  const classText = /(?:className|class|tw)\s*=\s*["']([^"']*)/.exec(tag)?.[1] ?? "";
  if (!/\brounded(?:[-\s"']|$)/.test(tag)) {
    const scopes = cssScopes(styleText);
    const tagName = /^<([\w-]+)/.exec(tag)?.[1] ?? "";
    const matching = scopes.filter((s) => {
      const host = cleanSelector(selectorHost(s));
      if (/::?(?:before|after)/.test(s.selector)) return false;
      const tail = host.split(/[ >+~]+/).at(-1) ?? "";
      const classes2 = [...tail.matchAll(/\.([\w-]+)/g)].map((m) => m[1] ?? "");
      return classes2.length > 0 ? classes2.every((c) => classText.split(/\s/).includes(c)) : tail === tagName;
    });
    const styled = new RegExp(`\\b(?:const|let)\\s+${tagName}\\s*=\\s*styled[^\\x60]*\\x60([^\\x60]*)\\x60`).exec(
      styleText
    )?.[1];
    if (styled) corners2 = applyRadii(corners2, styled);
    else if (matching.length) for (const s of matching) corners2 = applyRadii(corners2, s.body);
    else if (imports || /border-radius\s*:\s*(?:var|\$|@)|@apply|@include/.test(styleText)) corners2 = unknown();
  }
  for (const m of tag.matchAll(
    /\b(borderRadius|border(?:Top|Bottom)(?:Left|Right)Radius|rounded)\s*=\s*(?:["']([^"']*)["']|\{([^}]*)\})/g
  )) {
    const value = m[2] ?? m[3] ?? "";
    corners2 = m[1] === "rounded" ? value === "none" || value === "0" ? zero() : unknown() : applyRadii(corners2, `${m[1]}:${value}`);
  }
  const style = /\bstyle\s*=\s*["']([^"']*)["']/.exec(tag)?.[1];
  const object = /\b(?:style|sx)\s*=\s*\{\{([\s\S]*)\}\}/.exec(tag)?.[1];
  if (style ?? object) corners2 = applyRadii(corners2, style ?? object ?? "");
  else if (/\bstyle\s*=\s*\{/.test(tag)) corners2 = unknown();
  return corners2;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/support/accent-scans.ts
var safeSelector = (selector) => /:(?:hover|focus|active|visited)|aria-(?:selected|current)|(?:^|[.\s_-])(?:selected|current|active|checked)(?:$|[.\s_:-])|(?:^|[\s>+~])(?:blockquote|nav|pre|code|a|input|span)(?:$|[\s.#:[>])/i.test(
  selector
);
function pseudoEdge(scope) {
  const d = declarations(scope.body);
  if (!/^(?:absolute|fixed)$/.test(d.get("position") ?? "")) return null;
  const inset = d.get("inset")?.split(/\s+/);
  const [t = "", r = t, b = t, l = r] = inset ?? [];
  const top = d.get("top") ?? t;
  const right2 = d.get("right") ?? d.get("inset-inline-end") ?? r;
  const bottom2 = d.get("bottom") ?? b;
  const left = d.get("left") ?? d.get("inset-inline-start") ?? l;
  const zero2 = (value) => /^0(?:px|rem|em|%)?$/.test(value);
  const width = Number.parseFloat(d.get("width") ?? d.get("inline-size") ?? "");
  const height = Number.parseFloat(d.get("height") ?? d.get("block-size") ?? "");
  const fullHeight = zero2(top) && zero2(bottom2) || d.get("height") === "100%" || [top, bottom2].every((v) => /^\d+(?:px)?$/.test(v) && Number.parseFloat(v) <= 20);
  if (width >= 3 && width <= 12 && fullHeight) return zero2(left) ? "left" : zero2(right2) ? "right" : null;
  const fullWidth = zero2(left) && zero2(right2) || d.get("width") === "100%";
  if (height >= 3 && height <= 12 && fullWidth && !safeSelector(scope.selector) && !/(?:^|[ .>])(?:button|summary|tr|td|th|table|li)(?:$|[.#:\s])/.test(scope.selector))
    return zero2(top) ? "top" : zero2(bottom2) ? "bottom" : null;
  return null;
}
function resolveTokens(value, text) {
  const tokens2 = new Map([...text.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));
  let result = value;
  for (let depth = 0; depth < 8; depth++) {
    const next = result.replace(
      /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g,
      (whole, key, fallback) => tokens2.get(key) ?? fallback ?? whole
    );
    if (next === result) break;
    result = next;
  }
  return result;
}
function accentScans(context2) {
  const hits = [];
  const seen = /* @__PURE__ */ new Set();
  for (const pass of sourcePasses(context2).filter((p) => p.css)) {
    const scopes = cssScopes(pass.text, pass.sass);
    for (const scope of scopes) {
      const selector = selectorHost(scope);
      const d = declarations(scope.body);
      const pseudo = /::?(?:before|after)\b/.test(selector);
      if (pseudo) {
        const side = pseudoEdge(scope);
        const bg = resolveTokens(d.get("background-color") ?? d.get("background") ?? "", context2.file.text);
        if (!side || !bg || !chromatic(bg) || /(?:^|[ >])(?:blockquote|pre|code)\b/.test(selector)) continue;
        const host = cleanSelector(selector);
        const hostScope = scopes.find((s) => cleanSelector(selectorHost(s)) === host && !/::?(?:before|after)/.test(s.selector)) ?? scope;
        if ((side === "left" || side === "right") && !roundedAway2(scopeCorners(hostScope, scopes, host), side)) continue;
        const key = `${pass.offset}:${selector.includes("&") ? scope.start : selector}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push(
          sourceHit(
            context2.file.text,
            pass.offset + scope.start,
            `${scope.selector} pseudo-element stripe (${side})`,
            scope.selector
          )
        );
        continue;
      }
      if (safeSelector(selector) || Number.parseFloat(d.get("width") ?? "999") <= 40) continue;
      const shadow = resolveTokens(d.get("box-shadow") ?? "", context2.file.text);
      const status = /(?:^|[ .>])(?:tr|td|th)\b|(?:error|danger|warning|success|broken|new)\b/.test(selector);
      for (const layer of sourceShadows(shadow, status)) {
        const ax = Math.abs(layer.x);
        const ay = Math.abs(layer.y);
        if (!layer.inset || layer.blur !== 0 || layer.spread !== 0 || layer.color.a < 0.1 || Math.max(layer.color.r, layer.color.g, layer.color.b) - Math.min(layer.color.r, layer.color.g, layer.color.b) < 30)
          continue;
        if (!(ax >= 3 && ax <= 12 && ay === 0 || ay >= 3 && ay <= 12 && ax === 0)) continue;
        const side = ay === 0 ? layer.x > 0 ? "left" : "right" : layer.y > 0 ? "top" : "bottom";
        if (!(status && ay === 0) && !roundedAway2(scopeCorners(scope, scopes), side)) continue;
        hits.push(
          sourceHit(
            context2.file.text,
            pass.offset + scope.start,
            `${scope.selector} inset stripe (${side})`,
            scope.selector
          )
        );
        break;
      }
    }
  }
  return hits;
}

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/side-tab.ts
var borderCheck = lineCheck(
  [
    /\bborder-([lrse])-(\d+)\b/g,
    /border-(left|right)\s*:\s*(\d+)px\s+solid[^;]*/gi,
    /border-(left|right|inline-start|inline-end)-width\s*:\s*(\d+)px/gi,
    /border-(inline-start|inline-end)\s*:\s*(\d+)px\s+solid/gi,
    /border(Left|Right)\s*[:=]\s*["'`](\d+)px\s+solid/g,
    /(?<![\w-])w-(?:0\.5|1(?:\.5)?|2(?:\.5)?|3|\[(?:[2-9]|1[0-2])px\])(?![\w./-])/g
  ],
  ({ match, line, scope, offset, pass, context: context2 }) => {
    const tag = tagAt(line, match.index ?? 0);
    if (match[0].startsWith("w-")) {
      const bg = solidBackground(tag);
      const empty = !tag.startsWith("<") || /\/>$/.test(tag) || line.slice(line.indexOf(tag) + tag.length).trimStart().startsWith("</");
      if (!bg || !empty || !/(?<![\w-])(?:shrink-0|rounded-[lres](?:-\w+)?|left-0|right-0|inset-0|inset-y-0)(?![\w./-])/.test(tag) || /(?<![\w-])h-(?:px\b|[0-9]|\[)|\brounded-full\b|aria-(?:current|selected)/i.test(tag))
        return null;
      return `${match[0]} + ${bg} stripe child`;
    }
    const side = (match[1] ?? "left").toLowerCase().replace("inline-", "");
    const width = Number(match[2]);
    const utility = /^border-[lrse]-/.test(match[0]);
    if (utility ? width < (/\brounded(?!-none)\b/.test(scope) ? 2 : 4) : width < (/^border-(?:left|right)\s*:/i.test(match[0]) && /border-radius/i.test(scope) ? 2 : 3))
      return null;
    if (!utility && /<(?:blockquote|nav[\s>]|pre[\s>]|code[\s>]|a\s|input[\s>]|span[\s>])/i.test(scope)) return null;
    if (/^border-(?:left|right)\s*:/i.test(match[0])) {
      const color = /\bsolid\s+([\s\S]*)/i.exec(match[0])?.[1]?.trim() ?? "";
      if (color && !chromatic(color)) return null;
    }
    const styles = sourcePasses(context2).filter((p) => p.css).map((p) => p.text).join("\n");
    const imported = /(?:import|require\s*\()[^;\n]*\.(?:css|scss|sass|less)["']|<style[^>]*\bsrc\s*=|@import|@use\s+['"](?!sass:)/.test(
      context2.file.text
    );
    if (utility || tag.startsWith("<") && /border(?:Left|Right)\s*=|(?:style|sx)\s*=/.test(tag)) {
      const corners2 = tag === line && !line.trimStart().startsWith("<") ? [null, null, null, null] : tagCorners(tag, styles || context2.file.text, imported);
      if (!roundedAway2(corners2, side)) return null;
    } else {
      const embedded = sourcePasses(context2).find(
        (p) => p.css && p.offset <= pass.offset + offset && pass.offset + offset < p.offset + p.text.length
      );
      const ownPass = embedded ?? pass;
      const localOffset = pass.offset + offset - ownPass.offset;
      const scopes = cssScopes(ownPass.text, ownPass.sass);
      const block = scopes.filter((s) => s.start <= localOffset && localOffset <= s.end).sort((a, b) => b.start - a.start)[0];
      if (block) {
        const host = selectorHost(block);
        const corners2 = scopeCorners(block, scopes);
        const status = /(?:^|[ .>])(?:tr|td|th)\b|(?:error|danger|warning|success|broken|new)\b/.test(host);
        if (!roundedAway2(corners2, side) && (!status || safeSelector(host))) return null;
      } else if (!roundedAway2(applyRadii([0, 0, 0, 0], scope), side)) return null;
    }
    return match[0].replace(/\s*;?\s*$/, "");
  }
);
var sideTab2 = {
  meta: {
    id: "side-tab",
    name: "Side-tab accent border",
    category: "slop",
    severity: "warning",
    engine: "source",
    description: "A colored stripe decorates a rounded card or status row.",
    fixHint: "Remove the stripe or use a quieter surface and text hierarchy."
  },
  extensions: sourceExtensions,
  check: (context2) => [...borderCheck(context2), ...accentScans(context2)]
};

// packages/shared-skills/skills/frontend/scripts/detect/rules/source/index.ts
var SOURCE_RULES = [
  sideTab2,
  borderAccentOnRounded2,
  overusedFont2,
  gradientText2,
  grayOnColor2,
  hoverLayoutShift2,
  aiColorPalette2,
  bounceEasing,
  brokenImage2,
  codexGridBackground2,
  monotonousSpacing2,
  emDashOveruse2,
  marketingBuzzword2,
  aphoristicCadence2,
  darkGlow2,
  radialHalo2,
  marquee2
];

// packages/shared-skills/skills/frontend/scripts/detect/rules/index.ts
var ALL_RULES = [
  ...COLOR_RULES,
  ...TYPOGRAPHY_RULES,
  ...LAYOUT_RULES,
  ...DECORATION_RULES,
  ...COPY_RULES,
  ...SOURCE_RULES
];

// packages/shared-skills/skills/frontend/scripts/detect/lint.ts
function effectiveSeverity(meta, config) {
  const setting = config?.rules?.[meta.id];
  if (setting === "off") return null;
  return setting ?? meta.severity;
}
var isPageRule = (r) => r.meta.engine === "page";
var isSourceRule = (r) => r.meta.engine === "source";
function lintSnapshot(snapshot, options = {}) {
  const config = options.config ?? {};
  const findings = [];
  for (const rule of (options.rules ?? ALL_RULES).filter(isPageRule)) {
    const severity = effectiveSeverity(rule.meta, config);
    if (severity === null) continue;
    const overridden = config.rules?.[rule.meta.id] !== void 0;
    for (const hit of rule.check({ snapshot, config })) {
      if (hit.element && isIgnored(snapshot, hit.element, rule.meta.id)) continue;
      findings.push({
        ruleId: rule.meta.id,
        name: rule.meta.name,
        category: rule.meta.category,
        severity: hit.severityFixed && hit.severity ? hit.severity : overridden ? severity : hit.severity ?? severity,
        message: hit.message,
        fixHint: rule.meta.fixHint,
        snippet: hit.snippet,
        location: hit.element ? {
          kind: "element",
          selector: hit.element.selector,
          rect: hit.element.rect,
          viewport: snapshot.viewport,
          ...options.file ? { file: options.file } : {}
        } : { kind: "page", viewport: snapshot.viewport, ...options.file ? { file: options.file } : {} }
      });
    }
  }
  return findings;
}
function lintSources(files, options = {}) {
  const config = options.config ?? {};
  const findings = [];
  const rules = (options.rules ?? ALL_RULES).filter(isSourceRule);
  for (const file of files) {
    const ext = extensionOf(file.path);
    for (const rule of rules) {
      if (!rule.extensions.includes(ext)) continue;
      const severity = effectiveSeverity(rule.meta, config);
      if (severity === null) continue;
      for (const hit of rule.check({ file, config })) {
        findings.push({
          ruleId: rule.meta.id,
          name: rule.meta.name,
          category: rule.meta.category,
          severity,
          message: hit.message,
          fixHint: rule.meta.fixHint,
          snippet: hit.snippet,
          location: { kind: "source", file: file.path, line: hit.line, column: hit.column }
        });
      }
    }
  }
  return findings;
}
var SEVERITY_ORDER = { error: 0, warning: 1, advisory: 2 };
function sortFindings(findings) {
  const key = (f) => {
    const l = f.location;
    switch (l.kind) {
      case "source":
        return `${l.file}:${String(l.line).padStart(8, "0")}:${String(l.column).padStart(6, "0")}`;
      case "element":
        return `${l.file ?? ""}@${l.viewport.width}:${String(Math.round(l.rect.y)).padStart(8, "0")}:${l.selector}`;
      case "page":
        return `${l.file ?? ""}@${l.viewport.width}`;
    }
  };
  return [...findings].sort(
    (a, b) => key(a).localeCompare(key(b)) || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.ruleId.localeCompare(b.ruleId)
  );
}
var hasFailures = (findings) => findings.some((f) => f.severity !== "advisory");

// packages/shared-skills/skills/frontend/scripts/detect/render/webview.ts
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname as dirname2, join as join4 } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// packages/shared-skills/skills/frontend/scripts/detect/snapshot/collect.ts
function collectPageSnapshot(props, maxElements) {
  const collapse = (s) => s.replace(/\s+/g, " ").trim();
  const toRect = (r) => ({
    x: Math.round(r.x * 100) / 100,
    y: Math.round(r.y * 100) / 100,
    width: Math.round(r.width * 100) / 100,
    height: Math.round(r.height * 100) / 100
  });
  const readStyle = (style) => {
    const out = {};
    for (const p of props) out[p] = style.getPropertyValue(p);
    return out;
  };
  const pseudo = (el, which) => {
    const style = getComputedStyle(el, which);
    const content = style.getPropertyValue("content");
    if (content === "none" || content === "normal" || content === "") return null;
    return { style: readStyle(style), rect: null };
  };
  const cssEscape = (s) => typeof CSS !== "undefined" && CSS.escape ? CSS.escape(s) : s;
  const selectorOf = (el) => {
    const parts2 = [];
    let node = el;
    while (node && node.nodeType === 1 && parts2.length < 6) {
      if (node.id) {
        parts2.unshift(`#${cssEscape(node.id)}`);
        break;
      }
      const tag = node.tagName.toLowerCase();
      const parentEl = node.parentElement;
      if (!parentEl) {
        parts2.unshift(tag);
        break;
      }
      const current = node;
      const same2 = Array.from(parentEl.children).filter((c) => c.tagName === current.tagName);
      parts2.unshift(same2.length > 1 ? `${tag}:nth-of-type(${same2.indexOf(current) + 1})` : tag);
      node = parentEl;
    }
    return parts2.join(" > ");
  };
  const lineRectsOf = (el) => {
    const rects = [];
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType !== 3 || !child.textContent || child.textContent.trim() === "") continue;
      const range = document.createRange();
      range.selectNodeContents(child);
      for (const r of Array.from(range.getClientRects())) {
        if (r.width === 0 && r.height === 0) continue;
        const last = rects[rects.length - 1];
        if (last && Math.abs(last.y - r.y) < 2) {
          const right2 = Math.max(last.x + last.width, r.x + r.width);
          const x = Math.min(last.x, r.x);
          rects[rects.length - 1] = { x, y: last.y, width: right2 - x, height: Math.max(last.height, r.height) };
        } else rects.push(toRect(r));
      }
    }
    return rects;
  };
  const kebab = (p) => p === "cssOffset" ? "offset" : p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const motionOf = (el) => {
    const moving = /* @__PURE__ */ new Set();
    for (const anim of el.getAnimations()) {
      if (anim.playState !== "running") continue;
      if (typeof CSSTransition !== "undefined" && anim instanceof CSSTransition) moving.add(anim.transitionProperty);
      const effect = anim.effect;
      if (!(effect instanceof KeyframeEffect)) continue;
      for (const frame of effect.getKeyframes()) {
        for (const key of Object.keys(frame))
          if (!["offset", "computedOffset", "easing", "composite"].includes(key)) moving.add(kebab(key));
      }
    }
    return [...moving].sort();
  };
  const all = Array.from(document.querySelectorAll("body, body *")).filter((el) => !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "META", "LINK"].includes(el.tagName)).slice(0, maxElements);
  const indexOf = /* @__PURE__ */ new Map();
  all.forEach((el, i) => indexOf.set(el, i));
  const elements = all.map((el, index) => {
    const attributes = {};
    for (const a of Array.from(el.attributes)) attributes[a.name] = a.value.slice(0, 500);
    const parentIndex = el.parentElement ? indexOf.get(el.parentElement) : void 0;
    const ownText = collapse(
      Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "").join(" ")
    );
    return {
      index,
      parent: parentIndex === void 0 ? null : parentIndex,
      children: Array.from(el.children).map((c) => indexOf.get(c)).filter((i) => i !== void 0),
      tag: el.tagName.toLowerCase(),
      selector: selectorOf(el),
      attributes,
      rect: toRect(el.getBoundingClientRect()),
      ownText,
      textRuns: Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => collapse(n.textContent ?? "")).filter((t) => t !== ""),
      text: collapse(el.textContent ?? "").slice(0, 2e3),
      lineRects: ownText === "" ? [] : lineRectsOf(el),
      style: readStyle(getComputedStyle(el)),
      before: pseudo(el, "::before"),
      after: pseudo(el, "::after"),
      scroll: {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight
      },
      motion: motionOf(el),
      placeholder: el.matches(":placeholder-shown") ? { style: readStyle(getComputedStyle(el, "::placeholder")), rect: null } : null,
      modal: (() => {
        try {
          return el.matches(":modal");
        } catch (error) {
          if (error instanceof DOMException) return false;
          throw error;
        }
      })()
    };
  });
  const cssText = [];
  for (const sheet of Array.from(document.styleSheets)) {
    const rules = (() => {
      try {
        return Array.from(sheet.cssRules);
      } catch (error) {
        if (error instanceof DOMException) return [];
        throw error;
      }
    })();
    cssText.push(rules.map((r) => r.cssText).join("\n"));
  }
  const root = document.documentElement;
  const errors = Reflect.get(globalThis, "__detectScriptErrors");
  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    url: location.href,
    title: document.title,
    lang: root.lang,
    document: { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, scrollHeight: root.scrollHeight },
    elements,
    cssText,
    scriptErrors: Array.isArray(errors) ? errors.filter((e) => typeof e === "string") : [],
    scriptErrorsCaptured: Array.isArray(errors)
  };
}
var SCRIPT_ERROR_PROBE = `(() => {
	const sink = (globalThis.__detectScriptErrors = []);
	addEventListener("error", (e) => sink.push(String(e.message || e.error || "error")));
	addEventListener("unhandledrejection", (e) => sink.push(String(e.reason && e.reason.message || e.reason)));
})();`;

// packages/shared-skills/skills/frontend/scripts/detect/snapshot/style-props.ts
var STYLE_PROPS = [
  "display",
  "position",
  "visibility",
  "opacity",
  "z-index",
  "overflow-x",
  "overflow-y",
  "transform",
  "contain",
  "top",
  "left",
  "right",
  "bottom",
  "width",
  "height",
  "max-width",
  "min-width",
  "max-height",
  "color",
  "background-color",
  "background-image",
  "background-clip",
  "-webkit-background-clip",
  "-webkit-text-fill-color",
  "background-size",
  "background-repeat",
  "background-position",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "word-spacing",
  "text-transform",
  "text-align",
  "text-align-last",
  "text-decoration-line",
  "text-decoration-thickness",
  "text-underline-offset",
  "text-overflow",
  "text-wrap",
  "white-space",
  "word-break",
  "overflow-wrap",
  "hyphens",
  "font-variant-numeric",
  "font-feature-settings",
  "-webkit-line-clamp",
  "overflow-clip-margin",
  "font-variant",
  "font-variant-caps",
  "background-blend-mode",
  "mix-blend-mode",
  "scale",
  "rotate",
  "translate",
  "will-change",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
  "border-image-source",
  "outline-style",
  "outline-width",
  "outline-color",
  "outline-offset",
  "box-shadow",
  "text-shadow",
  "filter",
  "backdrop-filter",
  "-webkit-backdrop-filter",
  "clip-path",
  "mask-image",
  "-webkit-mask-image",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "row-gap",
  "column-gap",
  "grid-template-columns",
  "flex-direction",
  "flex-wrap",
  "justify-content",
  "align-items",
  "column-count",
  "animation-name",
  "animation-duration",
  "animation-iteration-count",
  "animation-timing-function",
  "animation-direction",
  "animation-delay",
  "animation-fill-mode",
  "animation-play-state",
  "animation-composition",
  "transition-property",
  "transition-duration",
  "transition-timing-function",
  "object-fit",
  "caret-color",
  "content",
  "list-style-type",
  "cursor",
  "pointer-events"
];

// scripts/shims/webview.mjs
import { join as join3 } from "node:path";
var LOADED = 'document.readyState === "complete" || new Promise((done) => addEventListener("load", () => done(true)))';
var View = class {
  constructor(page) {
    this.page = page;
  }
  async navigate(url) {
    const page = await this.page;
    await page.goto(url, { waitUntil: "commit" });
    await page.evaluate(LOADED);
  }
  async cdp(method, params) {
    const page = await this.page;
    return page.cdp.send(method, params, await page.resolveSessionId());
  }
  async evaluate(expression) {
    return (await this.page).evaluate(expression);
  }
  async close() {
    const page = await this.page.catch(() => void 0);
    await page?.evaluate("1").catch(() => void 0);
    await page?.close();
  }
};
function createBrowser(folder) {
  let running;
  const launch = async () => {
    const { loadOmowright } = await import(new URL("../../browser/scripts/omowright.mjs", import.meta.url).href);
    const { omowright } = await loadOmowright();
    const browserPath = omowright.findBrowserBinary();
    if (!browserPath) {
      throw new Error("no browser is installed. Install Google Chrome, Chromium, Edge or Brave and run it again.");
    }
    const browserArgs = ["--headless", "--no-first-run"];
    if (process.platform !== "darwin") browserArgs.push(`--user-data-dir=${join3(folder, "profile")}`);
    return { omowright, browser: await omowright.connectPipe({ browserPath, browserArgs, storageRoot: folder }) };
  };
  const open = async ({ width, height }) => {
    const { omowright, browser } = await (running ??= launch());
    const page = await browser.newTab("about:blank");
    await omowright.emulate(page, { width, height, deviceScaleFactor: 1, mobile: false, hasTouch: false });
    return page;
  };
  return {
    view: (viewport) => new View(open(viewport)),
    async close() {
      const launched = await running?.catch(() => void 0);
      await launched?.browser.close();
    }
  };
}

// packages/shared-skills/skills/frontend/scripts/detect/render/probe-placement.ts
var PROLOG_TAGS = ["!doctype", "html", "head"];
function skipBlankAndComments(html, from) {
  let i = from;
  for (; ; ) {
    while (i < html.length && /\s/.test(html.charAt(i))) i++;
    const [open, close] = html.startsWith("<!--", i) ? ["<!--", "-->"] : html.startsWith("<?", i) ? ["<?", "?>"] : ["", ""];
    if (open === "") return i;
    const end = html.indexOf(close, i + open.length);
    if (end === -1) return html.length;
    i = end + close.length;
  }
}
function tagEnd(html, from) {
  let quote = "";
  for (let i = from; i < html.length; i++) {
    const c = html.charAt(i);
    if (quote !== "") {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i + 1;
  }
  return -1;
}
function openingAt(html, at2, name) {
  if (html.charAt(at2) !== "<" || html.slice(at2 + 1, at2 + 1 + name.length).toLowerCase() !== name) return false;
  const next = html.charAt(at2 + 1 + name.length);
  return next === ">" || next === "/" || /\s/.test(next);
}
function insertAfterProlog(html, snippet) {
  let at2 = 0;
  let next = 0;
  for (const name of PROLOG_TAGS) {
    const start = skipBlankAndComments(html, next);
    if (!openingAt(html, start, name)) continue;
    const end = tagEnd(html, start + 1 + name.length);
    if (end === -1) break;
    at2 = end;
    next = end;
  }
  return `${html.slice(0, at2)}${snippet}${html.slice(at2)}`;
}

// packages/shared-skills/skills/frontend/scripts/detect/render/renderer.ts
var RenderError = class extends Error {
  target;
  constructor(target, cause) {
    super(`render failed for ${target}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = "RenderError";
    this.target = target;
  }
};
var STRESS_TOKEN = "Unbrokencontentstresstoken".repeat(12);
var CONTENT_STRESS_SCRIPT = `(() => {
	const token = ${JSON.stringify(STRESS_TOKEN)};
	for (const el of document.querySelectorAll("body *")) {
		const last = el.lastChild;
		if (!last || last.nodeType !== 3 || last.textContent.trim() === "") continue;
		if (["SCRIPT", "STYLE", "TEXTAREA", "OPTION", "TITLE"].includes(el.tagName)) continue;
		last.textContent = last.textContent + " " + token;
	}
})();`;

// packages/shared-skills/skills/frontend/scripts/detect/render/webview.ts
var MAX_ELEMENTS = 2e4;
var SETTLE_FRAMES = "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))";
function withProbe(html, baseHref) {
  return insertAfterProlog(html, `${baseHref ? `<base href="${baseHref}">` : ""}<script>${SCRIPT_ERROR_PROBE}</script>`);
}
function isSnapshot(value) {
  return typeof value === "object" && value !== null && Array.isArray(Reflect.get(value, "elements"));
}
function createWebViewRenderer(options = {}) {
  const scratch = mkdtempSync(join4(tmpdir(), "frontend-detect-"));
  const browser = createBrowser(scratch);
  let counter = 0;
  const chrome = true;
  const writePage = (html, baseHref) => {
    const file = join4(scratch, `page-${counter++}.html`);
    writeFileSync(file, withProbe(html, baseHref));
    return pathToFileURL(file).href;
  };
  const open = async (view, target) => {
    if (target.kind === "html") return view.navigate(writePage(target.html));
    if (chrome) {
      await view.navigate("about:blank");
      await view.cdp("Page.addScriptToEvaluateOnNewDocument", { source: SCRIPT_ERROR_PROBE });
      return view.navigate(target.url);
    }
    if (target.url.startsWith("file:")) {
      const path = fileURLToPath(target.url);
      return view.navigate(writePage(readFileSync(path, "utf8"), pathToFileURL(`${dirname2(path)}/`).href));
    }
    return view.navigate(target.url);
  };
  return {
    async render(request) {
      const label = request.target.kind === "url" ? request.target.url : "inline html";
      const view = browser.view({
        width: request.viewport.width,
        height: request.viewport.height,
        ...options.backend ? { backend: options.backend } : {}
      });
      try {
        await open(view, request.target);
        await view.evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
        await view.evaluate(SETTLE_FRAMES);
        if (request.contentStress) await view.evaluate(CONTENT_STRESS_SCRIPT);
        const snapshot = await view.evaluate(
          `(${collectPageSnapshot.toString()})(${JSON.stringify(STYLE_PROPS)}, ${MAX_ELEMENTS})`
        );
        if (!isSnapshot(snapshot)) throw new Error("the page did not return a snapshot");
        return snapshot;
      } catch (error) {
        throw new RenderError(label, error);
      } finally {
        await view.close();
      }
    },
    async close() {
      await browser.close();
      rmSync(scratch, { recursive: true, force: true });
    }
  };
}

// packages/shared-skills/skills/frontend/scripts/detect/detect.ts
var DEFAULT_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 }
];
var REFLOW_VIEWPORTS = [320, 375, 768, 1024, 1440].map((width) => ({
  width,
  height: 800
}));
var PAGE_EXTENSIONS = /* @__PURE__ */ new Set(["html", "htm"]);
async function detectPage(target, options = {}) {
  const renderer = options.renderer ?? createWebViewRenderer();
  try {
    const findings = [];
    const passes = [
      ...(options.viewports ?? DEFAULT_VIEWPORTS).map((viewport) => ({ viewport, contentStress: false })),
      ...options.reflow ? REFLOW_VIEWPORTS.map((viewport) => ({ viewport, contentStress: viewport.width === 320 })) : []
    ];
    for (const pass of passes) {
      const snapshot = await renderer.render({ target, ...pass });
      findings.push(...lintSnapshot(snapshot, options));
    }
    return sortFindings(dedupe(findings));
  } finally {
    if (!options.renderer) await renderer.close();
  }
}
async function detectFiles(paths, options = {}) {
  const pages = paths.filter((p) => PAGE_EXTENSIONS.has(extensionOf(p)));
  const sources = paths.filter((p) => !PAGE_EXTENSIONS.has(extensionOf(p)));
  const findings = [
    ...lintSources(
      sources.map((path) => ({ path, text: readFileSync2(path, "utf8") })),
      options
    )
  ];
  const renderer = options.renderer ?? createWebViewRenderer();
  try {
    for (const page of pages) {
      const url = pathToFileURL2(resolve(page)).href;
      findings.push(...await detectPage({ kind: "url", url }, { ...options, renderer, file: page }));
    }
  } finally {
    if (!options.renderer) await renderer.close();
  }
  return sortFindings(findings);
}
function dedupe(findings) {
  const seen = /* @__PURE__ */ new Set();
  return findings.filter((f) => {
    const where2 = f.location.kind === "element" ? f.location.selector : f.location.kind === "source" ? `${f.location.line}:${f.location.column}` : "page";
    const key = `${f.ruleId}|${where2}|${f.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// packages/shared-skills/skills/frontend/scripts/detect/report.ts
function summarize(findings) {
  const counts = { error: 0, warning: 0, advisory: 0 };
  for (const f of findings) counts[f.severity]++;
  return counts;
}
function where(f) {
  const l = f.location;
  switch (l.kind) {
    case "source":
      return `${l.file}:${l.line}:${l.column}`;
    case "element":
      return `${l.file ?? "page"} @${l.viewport.width}px ${l.selector}`;
    case "page":
      return `${l.file ?? "page"} @${l.viewport.width}px`;
  }
}
function formatFindingsText(findings) {
  const lines = findings.map(
    (f) => `${where(f)}  ${f.severity}  ${f.ruleId}  ${f.message}
    > ${f.snippet}
    fix: ${f.fixHint}`
  );
  const c = summarize(findings);
  lines.push(
    `frontend-detect: ${findings.length} finding(s): ${c.error} error, ${c.warning} warning, ${c.advisory} advisory`
  );
  return `${lines.join("\n")}
`;
}

// packages/shared-skills/skills/frontend/scripts/detect/cli.ts
function readConfig(path) {
  let raw;
  try {
    raw = JSON.parse(readFileSync3(path, "utf8"));
  } catch (error) {
    if (error instanceof Error) return error.message;
    throw error;
  }
  return parseConfig(raw);
}
function parseArgs(argv) {
  let json = false;
  let reflow = false;
  let config = {};
  const targets = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    if (a === "--json") json = true;
    else if (a === "--reflow") reflow = true;
    else if (a === "--config") {
      const path = argv[++i];
      if (!path) return "--config needs a file";
      const parsed = readConfig(path);
      if (typeof parsed === "string") return `${path}: ${parsed}`;
      config = parsed;
    } else targets.push(a);
  }
  return targets.length === 0 ? "no targets" : { json, reflow, config, targets };
}
async function main(argv) {
  const args = parseArgs(argv);
  if (typeof args === "string") {
    process.stderr.write(
      `frontend-detect: ${args}
usage: node "${import.meta.filename}" [--json] [--reflow] [--config <file.json>] <file-or-dir-or-url>...
`
    );
    return 2;
  }
  const urls = args.targets.filter((t) => /^https?:\/\//.test(t));
  const { paths, missing } = collectFiles(args.targets.filter((t) => !urls.includes(t)));
  if (missing.length > 0) {
    process.stderr.write(`frontend-detect: cannot read ${missing.join(", ")}
`);
    return 2;
  }
  const options = { config: args.config, reflow: args.reflow };
  const findings = [...await detectFiles(paths, options)];
  for (const url of urls) findings.push(...await detectPage({ kind: "url", url }, { ...options, file: url }));
  const sorted = sortFindings(findings);
  process.stdout.write(args.json ? `${JSON.stringify(sorted, null, 2)}
` : formatFindingsText(sorted));
  return hasFailures(sorted) ? 1 : 0;
}
var { main: isCommand } = import.meta;
try {
  if (isCommand !== false) process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof RenderError)) throw error;
  process.stderr.write(`frontend-detect: ${error.message}
`);
  process.exitCode = 2;
}
export {
  ALL_RULES,
  DEFAULT_VIEWPORTS,
  REFLOW_VIEWPORTS,
  RenderError,
  STYLE_PROPS,
  blend,
  collectPageSnapshot,
  colorsIn,
  contrastRatio,
  createWebViewRenderer,
  detectFiles,
  detectPage,
  effectiveSeverity,
  formatFindingsText,
  hasFailures,
  lintSnapshot,
  lintSources,
  luminance,
  parseColor,
  parseConfig,
  sortFindings,
  summarize
};
