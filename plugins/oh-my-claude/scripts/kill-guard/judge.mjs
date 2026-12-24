// Built by scripts/build-tools.mjs from senpi d04ebecc, packages/coding-agent/src/core/kill-guard/command.ts. Do not edit.

// packages/coding-agent/src/core/extensions/builtin/permission-system/bash-command-segments.ts
var SegmentSink = class {
  segments = [];
  pipelines = 0;
  newPipeline() {
    this.pipelines += 1;
    return this.pipelines;
  }
};
var Unparsed = class extends Error {
};
var MAX_DEPTH = 12;
var MAX_COMMAND_LENGTH = 64 * 1024;
var MAX_STEPS = 4e6;
var CANDIDATE_WORDS = 3;
var steps = 0;
var step = (count = 1) => {
  steps += count;
  if (steps > MAX_STEPS) fail();
};
var fail = () => {
  throw new Unparsed();
};
var isDigits = (text) => /^[0-9]+$/.test(text);
var NAME_CHAR = /[A-Za-z0-9_]/;
var ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*(\[[^\]]*\])?\+?=/;
var isAssignment = (word) => {
  const match = ASSIGNMENT.exec(word.text);
  return match !== null && match[0].length <= word.plainPrefix;
};
function matchParen(source, start) {
  let depth = 1;
  let index = start;
  while (index < source.length) {
    step();
    const char = source[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "'") {
      const end = source.indexOf("'", index + 1);
      if (end < 0) fail();
      index = end + 1;
      continue;
    }
    if (char === '"') {
      index = skipDoubleQuoted(source, index + 1);
      continue;
    }
    if (char === "`") {
      index = skipBackticks(source, index + 1);
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
    index += 1;
  }
  return fail();
}
function skipDoubleQuoted(source, start) {
  let index = start;
  while (index < source.length) {
    step();
    const char = source[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === '"') return index + 1;
    if (char === "`") {
      index = skipBackticks(source, index + 1);
      continue;
    }
    if (char === "$" && source[index + 1] === "(") {
      index = matchParen(source, index + 2);
      continue;
    }
    index += 1;
  }
  return fail();
}
function skipBackticks(source, start) {
  let index = start;
  while (index < source.length) {
    step();
    const char = source[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "`") return index + 1;
    index += 1;
  }
  return fail();
}
function matchBrace(source, start) {
  let depth = 1;
  let index = start;
  while (index < source.length) {
    step();
    const char = source[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "'") {
      const end = source.indexOf("'", index + 1);
      if (end < 0) fail();
      index = end + 1;
      continue;
    }
    if (char === '"') {
      index = skipDoubleQuoted(source, index + 1);
      continue;
    }
    if (char === "`") {
      index = skipBackticks(source, index + 1);
      continue;
    }
    if (char === "$" && source[index + 1] === "(") {
      index = matchParen(source, index + 2);
      continue;
    }
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
    index += 1;
  }
  return fail();
}
function isArithmetic(source, open) {
  const outerEnd = matchParen(source, open + 1);
  const innerEnd = matchParen(source, open + 2);
  return innerEnd === outerEnd - 1;
}
function unescapeBackticks(body) {
  return body.replace(/\\([$`\\])/g, "$1");
}
var Lexer = class _Lexer {
  index = 0;
  word;
  words = [];
  redirectNext;
  pendingHeredocs = [];
  inDoubleBracket = false;
  source;
  depth;
  sink;
  pipeline;
  constructor(source, depth, sink) {
    if (depth > MAX_DEPTH) fail();
    this.source = source;
    this.depth = depth;
    this.sink = sink;
    this.pipeline = sink.newPipeline();
  }
  run() {
    const source = this.source;
    while (this.index < source.length) {
      step();
      const char = source[this.index];
      if (this.word === void 0 && char === "#") {
        while (this.index < source.length && source[this.index] !== "\n") this.index += 1;
        continue;
      }
      if (char === " " || char === "	") {
        this.endWord();
        this.index += 1;
        continue;
      }
      if (char === "\n") {
        this.endSegment();
        this.index += 1;
        this.readHeredocBodies();
        continue;
      }
      if (char === "\\") {
        if (source[this.index + 1] === "\n") {
          this.index += 2;
          continue;
        }
        if (this.index + 1 >= source.length) fail();
        this.append(source[this.index + 1], { quoted: true });
        this.index += 2;
        continue;
      }
      if (char === "'") {
        const end = source.indexOf("'", this.index + 1);
        if (end < 0) fail();
        this.append(source.slice(this.index + 1, end), { quoted: true });
        this.index = end + 1;
        continue;
      }
      if (char === '"') {
        this.readDoubleQuoted();
        continue;
      }
      if (char === "`") {
        const end = skipBackticks(source, this.index + 1);
        this.nested(unescapeBackticks(source.slice(this.index + 1, end - 1)));
        this.append("", { dynamic: true });
        this.index = end;
        continue;
      }
      if (char === "$") {
        this.readDollar();
        continue;
      }
      if (this.inDoubleBracket && !(this.word !== void 0 && !this.word.quoted && this.word.text === "]]")) {
        this.append(char, {});
        this.index += 1;
        continue;
      }
      if ((char === "<" || char === ">") && source[this.index + 1] === "(" && this.word === void 0) {
        const end = matchParen(source, this.index + 2);
        this.nested(source.slice(this.index + 2, end - 1));
        this.append("", { dynamic: true });
        this.index = end;
        continue;
      }
      if (char === "<" || char === ">") {
        this.readRedirection();
        continue;
      }
      if (char === "&") {
        if (source[this.index + 1] === ">") {
          this.endWord();
          this.index += source[this.index + 2] === ">" ? 3 : 2;
          this.redirectNext = {};
          continue;
        }
        this.endSegment();
        this.index += source[this.index + 1] === "&" ? 2 : 1;
        continue;
      }
      if (char === "|") {
        const orList = source[this.index + 1] === "|";
        this.endSegment(!orList);
        this.index += orList || source[this.index + 1] === "&" ? 2 : 1;
        continue;
      }
      if (char === ";") {
        if (source[this.index + 1] === ";" || source[this.index + 1] === "&") fail();
        this.endSegment();
        this.index += 1;
        continue;
      }
      if (char === "(") {
        this.readOpenParen();
        continue;
      }
      if (char === ")") fail();
      this.append(char, {});
      if (this.word !== void 0 && char === "{") this.word.brace = true;
      if (this.word !== void 0 && (char === "*" || char === "?" || char === "[")) this.word.glob = true;
      this.index += 1;
    }
    this.endSegment();
    this.pendingHeredocs = [];
  }
  append(text, flags) {
    if (this.word === void 0) {
      this.word = {
        text: "",
        dynamic: false,
        quoted: false,
        plainPrefix: 0,
        plainEnded: false,
        brace: false,
        glob: false
      };
    }
    const word = this.word;
    if (flags.dynamic && word.dynamicAt === void 0) word.dynamicAt = word.text.length;
    word.text += text;
    if (flags.dynamic) word.dynamic = true;
    if (flags.quoted) word.quoted = true;
    if (flags.dynamic || flags.quoted) word.plainEnded = true;
    if (!word.plainEnded) word.plainPrefix = word.text.length;
  }
  nested(source) {
    new _Lexer(source, this.depth + this.textDepth + 1, this.sink).run();
  }
  endWord() {
    const word = this.word;
    this.word = void 0;
    if (word === void 0) return;
    if (word.brace && /\{[^}]*(,|\.\.)[^}]*\}/.test(word.text)) {
      word.dynamic = true;
      word.dynamicAt ??= 0;
    }
    if (word.glob && word.text !== "[" && word.text !== "[[") {
      word.dynamic = true;
      word.dynamicAt ??= 0;
    }
    if (this.redirectNext !== void 0) {
      const heredoc = this.redirectNext.heredoc;
      this.redirectNext = void 0;
      if (heredoc !== void 0) {
        if (word.dynamic) fail();
        this.pendingHeredocs.push({ delimiter: word.text, expands: !word.quoted, stripTabs: heredoc.stripTabs });
      }
      return;
    }
    if (!word.quoted && word.text === "[[" && this.words.every((leader) => !leader.quoted && RESERVED_LEADERS.has(leader.text))) {
      this.inDoubleBracket = true;
    }
    if (!word.quoted && word.text === "]]" && this.inDoubleBracket) this.inDoubleBracket = false;
    this.words.push(word);
  }
  endSegment(pipesOn = false) {
    this.endWord();
    if (this.redirectNext !== void 0) fail();
    if (this.inDoubleBracket) fail();
    if (this.words.length > 0) this.sink.segments.push({ words: this.words, pipeline: this.pipeline });
    this.words = [];
    if (!pipesOn) this.pipeline = this.sink.newPipeline();
  }
  readDoubleQuoted() {
    const source = this.source;
    this.append("", { quoted: true });
    this.index += 1;
    while (this.index < source.length) {
      const char = source[this.index];
      if (char === '"') {
        this.index += 1;
        return;
      }
      if (char === "\\") {
        const next = source[this.index + 1];
        if (next === void 0) fail();
        if (next === "\n") {
          this.index += 2;
          continue;
        }
        this.append('$`"\\'.includes(next) ? next : `\\${next}`, {});
        this.index += 2;
        continue;
      }
      if (char === "`") {
        const end = skipBackticks(source, this.index + 1);
        this.nested(unescapeBackticks(source.slice(this.index + 1, end - 1)));
        this.append("", { dynamic: true });
        this.index = end;
        continue;
      }
      if (char === "$") {
        this.readDollar();
        continue;
      }
      this.append(char, {});
      this.index += 1;
    }
    fail();
  }
  /** `$…` in or out of double quotes: substitutions are searched, every expansion is dynamic. */
  readDollar() {
    const source = this.source;
    const next = source[this.index + 1];
    if (next === "(" && source[this.index + 2] === "(" && isArithmetic(source, this.index + 1)) {
      const end = matchParen(source, this.index + 2);
      this.nestedText(source.slice(this.index + 3, end - 2));
      this.append("", { dynamic: true });
      this.index = end;
      return;
    }
    if (next === "(") {
      const end = matchParen(source, this.index + 2);
      this.nested(source.slice(this.index + 2, end - 1));
      this.append("", { dynamic: true });
      this.index = end;
      return;
    }
    if (next === "{") {
      const end = matchBrace(source, this.index + 2);
      this.nestedText(source.slice(this.index + 2, end - 1));
      this.append("", { dynamic: true });
      this.index = end;
      return;
    }
    if (next === "'") {
      let index = this.index + 2;
      while (index < source.length && source[index] !== "'") index += source[index] === "\\" ? 2 : 1;
      if (index >= source.length) fail();
      this.append("", { dynamic: true, quoted: true });
      this.index = index + 1;
      return;
    }
    if (next !== void 0 && (NAME_CHAR.test(next) || "@*#?$!-".includes(next))) {
      let index = this.index + 1;
      if (NAME_CHAR.test(next) && !/[0-9]/.test(next)) {
        while (index < source.length && NAME_CHAR.test(source[index])) index += 1;
      } else {
        index += 1;
      }
      this.append("", { dynamic: true });
      this.index = index;
      return;
    }
    this.append("$", {});
    this.index += 1;
  }
  /** Searches text that is not a command list (a `${…}` body, a here-document) for substitutions. */
  textDepth = 0;
  nestedText(text) {
    this.textDepth += 1;
    if (this.depth + this.textDepth > MAX_DEPTH) fail();
    try {
      this.scanText(text);
    } finally {
      this.textDepth -= 1;
    }
  }
  scanText(text) {
    let index = 0;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === "`") {
        const end = skipBackticks(text, index + 1);
        this.nested(unescapeBackticks(text.slice(index + 1, end - 1)));
        index = end;
        continue;
      }
      if (char === "$" && text[index + 1] === "(") {
        const end = matchParen(text, index + 2);
        if (text[index + 2] === "(" && isArithmetic(text, index + 1))
          this.nestedText(text.slice(index + 3, end - 2));
        else this.nested(text.slice(index + 2, end - 1));
        index = end;
        continue;
      }
      if (char === "$" && text[index + 1] === "{") {
        const end = matchBrace(text, index + 2);
        this.nestedText(text.slice(index + 2, end - 1));
        index = end;
        continue;
      }
      index += 1;
    }
  }
  readRedirection() {
    const source = this.source;
    const word = this.word;
    if (word !== void 0 && !word.quoted && !word.dynamic && isDigits(word.text)) {
      this.word = void 0;
    } else {
      this.endWord();
    }
    const char = source[this.index];
    const next = source[this.index + 1];
    if (char === "<" && next === "<" && source[this.index + 2] === "<") {
      this.index += 3;
      this.redirectNext = {};
      return;
    }
    if (char === "<" && next === "<") {
      const stripTabs = source[this.index + 2] === "-";
      this.index += stripTabs ? 3 : 2;
      this.redirectNext = { heredoc: { stripTabs } };
      return;
    }
    this.index += 1;
    if (char === ">" && (next === ">" || next === "|" || next === "&")) this.index += 1;
    else if (char === "<" && (next === ">" || next === "&")) this.index += 1;
    this.redirectNext = {};
  }
  readOpenParen() {
    const source = this.source;
    const word = this.word;
    if (word !== void 0) {
      if (word.quoted || !/^[A-Za-z_][A-Za-z0-9_]*\+?=$/.test(word.text)) fail();
      const end2 = matchParen(source, this.index + 1);
      this.nestedText(source.slice(this.index + 1, end2 - 1));
      this.append("", { dynamic: true });
      this.index = end2;
      return;
    }
    if (source[this.index + 1] === "(" && isArithmetic(source, this.index)) {
      const end2 = matchParen(source, this.index + 1);
      this.nestedText(source.slice(this.index + 2, end2 - 2));
      this.index = end2;
      return;
    }
    const end = matchParen(source, this.index + 1);
    this.endSegment();
    this.nested(source.slice(this.index + 1, end - 1));
    this.index = end;
  }
  readHeredocBodies() {
    const source = this.source;
    for (const heredoc of this.pendingHeredocs) {
      const body = [];
      for (; ; ) {
        if (this.index >= source.length) break;
        const lineEnd = source.indexOf("\n", this.index);
        const end = lineEnd < 0 ? source.length : lineEnd;
        const raw = source.slice(this.index, end);
        this.index = lineEnd < 0 ? source.length : lineEnd + 1;
        const line = heredoc.stripTabs ? raw.replace(/^\t+/, "") : raw;
        if (line === heredoc.delimiter) break;
        body.push(line);
      }
      if (heredoc.expands) this.nestedText(body.join("\n"));
    }
    this.pendingHeredocs = [];
  }
};
var RESERVED_LEADERS = /* @__PURE__ */ new Set(["!", "{", "}", "if", "then", "else", "elif", "fi", "do", "done", "while", "until"]);
var UNSUPPORTED_LEADERS = /* @__PURE__ */ new Set(["case", "esac", "function", "coproc"]);
var LOOP_HEADERS = /* @__PURE__ */ new Set(["for", "select"]);
var SHELLS = /* @__PURE__ */ new Set(["bash", "sh", "zsh", "dash", "ksh", "mksh", "ash", "yash", "posh", "fish", "csh", "tcsh"]);
var opts = (flags, values = "") => ({
  ...Object.fromEntries(
    flags.split(" ").filter(Boolean).map((name) => [name, true])
  ),
  ...Object.fromEntries(
    values.split(" ").filter(Boolean).map((name) => [name, "value"])
  )
});
function skipOptions(words, start, table2) {
  let index = start;
  while (index < words.length) {
    const word = words[index];
    if (word.dynamic) fail();
    const text = word.text;
    if (text === "--") return index + 1;
    if (!text.startsWith("-") || text === "-") return index;
    if (text.startsWith("--")) {
      const separator = text.indexOf("=");
      const name = separator < 0 ? text : text.slice(0, separator);
      const kind = table2[name];
      if (kind === void 0) fail();
      index += kind === "value" && separator < 0 ? 2 : 1;
      continue;
    }
    if (table2[text] === "value") {
      index += 2;
      continue;
    }
    if (table2[text] === true) {
      index += 1;
      continue;
    }
    const letters = text.slice(1).split("");
    let consumed = 1;
    for (const [position, letter] of letters.entries()) {
      const kind = table2[`-${letter}`];
      if (kind === void 0) {
        if (/^-[0-9]+$/.test(text) && table2["-N"] === true) break;
        fail();
      }
      if (kind === "value") {
        if (position === letters.length - 1) consumed = 2;
        break;
      }
    }
    index += consumed;
  }
  return index;
}
var WRAPPER_OPTIONS = {
  command: opts("-p -v -V"),
  builtin: opts(""),
  exec: opts("-c -l", "-a"),
  nohup: opts(""),
  time: opts("-p -l -v -a --portability --verbose --append", "-o -f --output --format"),
  nice: opts("-N", "-n --adjustment"),
  stdbuf: opts("", "-i -o -e --input --output --error"),
  caffeinate: opts("-d -i -m -s -u", "-t -w"),
  sudo: opts(
    "-A -b -E -H -K -k -n -P -S -V -v --askpass --background --preserve-env --set-home --non-interactive --stdin",
    "-u -g -h -p -C -D -r -t -U -T --user --group --host --prompt --close-from --chdir --role --type --other-user --command-timeout"
  ),
  doas: opts("-n -s", "-u -C"),
  setsid: opts("-c -f -w --ctty --fork --wait"),
  ionice: opts("-t --ignore", "-c -n --class --classdata")
};
var ENV_OPTIONS = opts("-i -0 -v --ignore-environment --null --debug", "-u -C --unset --chdir");
var TIMEOUT_OPTIONS = opts("-v --preserve-status --foreground --verbose", "-s -k --signal --kill-after");
var XARGS_OPTIONS = opts(
  "-0 -r -t -p -x -o --null --no-run-if-empty --verbose --interactive --exit --open-tty",
  "-I -L -n -P -s -d -E -a --max-lines --max-args --max-procs --max-chars --delimiter --eof --arg-file --replace --process-slot-var"
);
var SHELL_OPTIONS = opts(
  "-e -u -x -v -f -n -l -i -s -p -a -b -h -k -m -B -C -E -H -P -T --login --norc --noprofile --posix --restricted --noediting -c",
  "-o -O --rcfile --init-file"
);
var pathBasename = (text) => {
  const parts = text.split("/");
  return parts[parts.length - 1] ?? text;
};
var expandSimpleCommand = (input, out, place) => {
  let words = input;
  let start = 0;
  while (start < words.length) {
    const word = words[start];
    if (!word.quoted && RESERVED_LEADERS.has(word.text)) {
      start += 1;
      continue;
    }
    if (!word.quoted && UNSUPPORTED_LEADERS.has(word.text)) fail();
    if (isAssignment(word)) {
      start += 1;
      continue;
    }
    break;
  }
  words = words.slice(start);
  const first = words[0];
  if (first === void 0) return;
  if (!first.quoted && LOOP_HEADERS.has(first.text)) {
    if (words.length === 1 || words.length === 2 || words[2]?.text === "in") return;
    fail();
  }
  if (first.dynamic || first.text === "") fail();
  const name = pathBasename(first.text);
  if (name === "") fail();
  const rest = words.slice(1);
  const line = [name, ...rest.map((word) => word.text)];
  const own = { line, name, nameSpelling: first.text, words: rest, ...place };
  const wrapperEntry = { line: [name], name, nameSpelling: first.text, words: [], ...place };
  const inside = {
    wrappers: [...place.wrappers, { name, words: rest.map(publicWord) }],
    pipeline: place.pipeline
  };
  const expandScript = (script) => {
    for (const segment of lexSegments(script))
      expandSimpleCommand(segment.words, out, { ...inside, pipeline: segment.pipeline });
  };
  if (SHELLS.has(name)) {
    out.push(wrapperEntry);
    const commandIndex = shellCommandIndex(rest);
    if (commandIndex === void 0) {
      out.push(own);
      return;
    }
    const script = rest[commandIndex];
    if (script === void 0 || script.dynamic) fail();
    expandScript(script.text);
    return;
  }
  if (name === "eval") {
    out.push(wrapperEntry);
    if (rest.some((word) => word.dynamic)) fail();
    const args = rest[0]?.text === "--" ? rest.slice(1) : rest;
    expandScript(args.map((word) => word.text).join(" "));
    return;
  }
  if (name === "su") {
    out.push(wrapperEntry);
    const script = suCommand(rest);
    if (script === void 0) return;
    expandScript(script);
    return;
  }
  if (name === "trap") {
    out.push(wrapperEntry);
    const scriptIndex = rest.findIndex((word) => !word.text.startsWith("-"));
    const script = scriptIndex < 0 ? void 0 : rest[scriptIndex];
    if (script === void 0) return;
    if (script.dynamic) fail();
    expandScript(script.text);
    return;
  }
  if (name === "env") {
    out.push(wrapperEntry);
    if (rest.some((word) => !word.dynamic && (word.text === "-S" || word.text.startsWith("--split-string")))) fail();
    let index = skipOptions(rest, 0, ENV_OPTIONS);
    while (index < rest.length && !rest[index].dynamic && /^[^=]+=/.test(rest[index].text)) index += 1;
    expandSimpleCommand(rest.slice(index), out, inside);
    return;
  }
  if (name === "timeout") {
    out.push(wrapperEntry);
    const index = skipOptions(rest, 0, TIMEOUT_OPTIONS);
    expandSimpleCommand(rest.slice(index + 1), out, inside);
    return;
  }
  if (name === "xargs") {
    out.push(wrapperEntry);
    expandSimpleCommand(rest.slice(skipOptions(rest, 0, XARGS_OPTIONS)), out, inside);
    return;
  }
  if (name === "find") {
    out.push(own);
    if (rest.some((word) => word.dynamic)) fail();
    for (let index = 0; index < rest.length; index += 1) {
      if (!["-exec", "-execdir", "-ok", "-okdir"].includes(rest[index].text)) continue;
      let end = index + 1;
      while (end < rest.length && rest[end].text !== ";" && rest[end].text !== "+") end += 1;
      if (end >= rest.length) fail();
      expandSimpleCommand(rest.slice(index + 1, end), out, inside);
      index = end;
    }
    return;
  }
  const wrapperOptions = WRAPPER_OPTIONS[name];
  if (wrapperOptions !== void 0) {
    out.push(wrapperEntry);
    if (name === "command" && /^-p*[vV]/.test(rest[0]?.text ?? "")) return;
    expandSimpleCommand(rest.slice(skipOptions(rest, 0, wrapperOptions)), out, inside);
    return;
  }
  out.push(own);
};
function suCommand(rest) {
  for (let index = 0; index < rest.length; index += 1) {
    const word = rest[index];
    const text = word.text;
    const long = /^--(session-)?command(=|$)/.exec(text);
    if (long) {
      const value2 = long[2] === "=" ? text.slice(long[0].length) : rest[index + 1]?.text;
      const source = long[2] === "=" ? word : rest[index + 1];
      if (value2 === void 0 || source === void 0 || source.dynamic) fail();
      return value2;
    }
    if (/^-[A-Za-z]*c/.test(text) && !text.startsWith("--")) {
      const attached = text.slice(text.indexOf("c") + 1);
      const source = attached === "" ? rest[index + 1] : word;
      if (source === void 0 || source.dynamic) fail();
      return attached === "" ? source.text : attached;
    }
  }
  return void 0;
}
function shellCommandIndex(rest) {
  let index = 0;
  let hasCommandFlag = false;
  while (index < rest.length) {
    const word = rest[index];
    if (word.dynamic) fail();
    const text = word.text;
    if (text === "--" || text === "-") {
      index += 1;
      break;
    }
    if (!text.startsWith("-") && !text.startsWith("+")) break;
    if (text.startsWith("--")) {
      const kind = SHELL_OPTIONS[text.split("=")[0]];
      if (kind === void 0) fail();
      index += kind === "value" && !text.includes("=") ? 2 : 1;
      continue;
    }
    const letters = text.slice(1);
    if (letters.includes("c")) hasCommandFlag = true;
    for (const letter of letters) if (SHELL_OPTIONS[`-${letter}`] === void 0) fail();
    index += letters.includes("o") || letters.includes("O") ? 2 : 1;
  }
  return hasCommandFlag ? index : void 0;
}
function lexSegments(command) {
  const sink = new SegmentSink();
  new Lexer(command, 0, sink).run();
  return sink.segments;
}
function publicWord(word) {
  return {
    text: word.text,
    dynamic: word.dynamic,
    quoted: word.quoted,
    literalPrefix: word.dynamicAt === void 0 ? word.text : word.text.slice(0, word.dynamicAt)
  };
}
function analyze(command) {
  steps = 0;
  if (command.length > MAX_COMMAND_LENGTH) return void 0;
  try {
    const out = [];
    for (const segment of lexSegments(command))
      expandSimpleCommand(segment.words, out, { wrappers: [], pipeline: segment.pipeline });
    return out;
  } catch {
    return void 0;
  }
}
function analyzeBashCommandWords(command) {
  const entries = analyze(command);
  if (entries === void 0) return { kind: "unparsed" };
  return {
    kind: "parsed",
    segments: entries.map((entry) => ({
      name: entry.name,
      nameSpelling: entry.nameSpelling,
      nameIsPath: entry.nameSpelling.includes("/"),
      words: entry.words.map(publicWord),
      wrappers: entry.wrappers,
      pipeline: entry.pipeline
    }))
  };
}
function bestEffortCommandLines(command) {
  const words = command.split(/[\s;&|()<>`$'"{}\\]+/).filter((word) => /^[A-Za-z0-9._+/-]+$/.test(word)).map(pathBasename).filter((word) => word !== "");
  return words.map((_word, index) => words.slice(index, index + CANDIDATE_WORDS));
}

// packages/coding-agent/src/core/kill-guard/options.ts
var flag = (action, extra = {}) => ({
  takesValue: false,
  action,
  ...extra
});
var value = (action, extra = {}) => ({
  takesValue: true,
  action,
  ...extra
});
function table(entries, aliases = {}) {
  const map = new Map(Object.entries(entries));
  for (const [alias, target] of Object.entries(aliases)) {
    const spec = map.get(target);
    if (spec === void 0) throw new Error(`kill guard option alias ${alias} names no option ${target}`);
    map.set(alias, { ...spec, short: spec.short ?? target });
  }
  return map;
}
var PROCPS = table(
  {
    "-f": flag("forward"),
    "-x": flag("forward", { exact: true }),
    "-i": flag("forward", { ignoreCase: true }),
    "-n": flag("forward"),
    "-o": flag("forward"),
    "-v": flag("forward"),
    "-A": flag("forward", { ignoreAncestors: true }),
    "-H": flag("forward"),
    "-L": flag("forward"),
    "-u": value("forward", { selector: true }),
    "-U": value("forward", { selector: true }),
    "-g": value("forward", { selector: true, callerRelative: "pgid" }),
    "-G": value("forward", { selector: true }),
    "-P": value("forward", { selector: true }),
    "-s": value("forward", { selector: true, callerRelative: "sid" }),
    "-t": value("forward", { selector: true }),
    "-r": value("forward", { selector: true }),
    "-F": value("forward", { selector: true }),
    "-O": value("forward", { selector: true }),
    "--ns": value("forward", { selector: true }),
    "--nslist": value("forward"),
    "--cgroup": value("forward", { selector: true }),
    "--env": value("forward", { selector: true }),
    "-e": flag("drop"),
    "-q": value("drop"),
    "--signal": value("drop", { signal: true }),
    "-c": flag("skip"),
    "-l": flag("skip"),
    "-a": flag("skip"),
    "-w": flag("skip"),
    "-d": value("skip"),
    "-h": flag("allow"),
    "-V": flag("allow")
  },
  {
    "--full": "-f",
    "--exact": "-x",
    "--ignore-case": "-i",
    "--newest": "-n",
    "--oldest": "-o",
    "--inverse": "-v",
    "--ignore-ancestors": "-A",
    "--require-handler": "-H",
    "--logpidfile": "-L",
    "--euid": "-u",
    "--uid": "-U",
    "--pgroup": "-g",
    "--group": "-G",
    "--parent": "-P",
    "--session": "-s",
    "--terminal": "-t",
    "--runstates": "-r",
    "--pidfile": "-F",
    "--older": "-O",
    "--echo": "-e",
    "--queue": "-q",
    "--count": "-c",
    "--list-name": "-l",
    "--list-full": "-a",
    "--lightweight": "-w",
    "--delimiter": "-d",
    "--help": "-h",
    "--version": "-V"
  }
);
var BSD_PGREP = table({
  "-f": flag("forward"),
  "-x": flag("forward", { exact: true }),
  "-i": flag("forward", { ignoreCase: true }),
  "-L": flag("forward"),
  "-n": flag("forward"),
  "-o": flag("forward"),
  "-v": flag("forward"),
  "-q": flag("forward"),
  "-a": flag("forward", { ancestors: true }),
  "-u": value("forward", { selector: true }),
  "-U": value("forward", { selector: true }),
  "-g": value("forward", { selector: true, callerRelative: "pgid" }),
  "-G": value("forward", { selector: true }),
  "-P": value("forward", { selector: true }),
  "-s": value("forward", { selector: true, callerRelative: "sid" }),
  "-t": value("forward", { selector: true }),
  "-F": value("forward", { selector: true }),
  "-I": flag("drop"),
  "-l": flag("skip"),
  "-d": value("skip")
});
var PSMISC_KILLALL = table(
  {
    "-e": flag("forward", { exact: true }),
    "-I": flag("forward", { ignoreCase: true }),
    "-g": flag("forward", { groups: true }),
    "-r": flag("forward", { regex: true }),
    "-u": value("forward", { selector: true }),
    "-i": flag("drop"),
    "-q": flag("drop"),
    "-v": flag("drop"),
    "-w": flag("drop"),
    "-s": value("drop", { signal: true }),
    "-l": flag("allow"),
    "-V": flag("allow"),
    "-y": value("unknown"),
    "-o": value("unknown"),
    "-n": value("unknown"),
    "-Z": value("unknown")
  },
  {
    "--exact": "-e",
    "--ignore-case": "-I",
    "--process-group": "-g",
    "--regexp": "-r",
    "--user": "-u",
    "--interactive": "-i",
    "--quiet": "-q",
    "--verbose": "-v",
    "--wait": "-w",
    "--signal": "-s",
    "--list": "-l",
    "--version": "-V",
    "--younger-than": "-y",
    "--older-than": "-o",
    "--ns": "-n",
    "--context": "-Z"
  }
);
var BSD_KILLALL = table({
  "-e": flag("drop"),
  "-m": flag("forward", { regex: true }),
  "-u": value("forward", { selector: true }),
  "-t": value("forward", { selector: true }),
  "-c": value("forward", { selector: true }),
  "-v": flag("drop"),
  "-q": flag("drop"),
  "-z": flag("drop"),
  "-I": flag("drop"),
  "-s": flag("allow"),
  "-d": flag("allow"),
  "-l": flag("allow"),
  "-help": flag("allow")
});
function optionTable(tool, platform) {
  const linux = platform === "linux";
  if (tool === "killall") return linux ? PSMISC_KILLALL : BSD_KILLALL;
  return linux ? PROCPS : BSD_PGREP;
}
var SIGNAL_NAMES = /* @__PURE__ */ new Set([
  "HUP",
  "INT",
  "QUIT",
  "ILL",
  "TRAP",
  "ABRT",
  "IOT",
  "BUS",
  "EMT",
  "FPE",
  "KILL",
  "USR1",
  "SEGV",
  "USR2",
  "PIPE",
  "ALRM",
  "TERM",
  "STKFLT",
  "CHLD",
  "CLD",
  "CONT",
  "STOP",
  "TSTP",
  "TTIN",
  "TTOU",
  "URG",
  "XCPU",
  "XFSZ",
  "VTALRM",
  "PROF",
  "WINCH",
  "IO",
  "POLL",
  "PWR",
  "SYS",
  "INFO",
  "LOST",
  "UNUSED",
  "RTMIN",
  "RTMAX"
]);
function signalNumberOrName(text) {
  if (/^\d+$/.test(text)) return { zero: Number(text) === 0 };
  const name = text.toUpperCase().replace(/^SIG/, "");
  if (SIGNAL_NAMES.has(name) || /^RTM(IN|AX)[+-]\d+$/.test(name)) return { zero: false };
  if (name === "ZERO" || name === "NULL") return { zero: true };
  return void 0;
}

// packages/coding-agent/src/core/kill-guard/protected.ts
function rowOf(rows, pid) {
  return rows.find((row) => row.pid === pid);
}
function ancestors(rows, pid) {
  const chain = [];
  const seen = /* @__PURE__ */ new Set([pid]);
  let current = rowOf(rows, pid);
  while (current !== void 0 && current.ppid > 0 && !seen.has(current.ppid)) {
    chain.push(current.ppid);
    seen.add(current.ppid);
    current = rowOf(rows, current.ppid);
  }
  return chain;
}
function minimalProtected(context) {
  const set = /* @__PURE__ */ new Map([
    [1, "pid 1"],
    [context.agentPid, "the agent itself"]
  ]);
  if (context.agentPpid !== void 0 && context.agentPpid > 1) set.set(context.agentPpid, "the agent's parent");
  return set;
}
function protectedSet(context, rows) {
  const set = new Map(minimalProtected(context));
  for (const pid of ancestors(rows, context.agentPid)) if (!set.has(pid)) set.set(pid, "an ancestor of the agent");
  const agent = rowOf(rows, context.agentPid);
  if (agent !== void 0 && agent.sid > 0 && !set.has(agent.sid)) set.set(agent.sid, "the agent's session leader");
  if (context.platform === "linux" && agent !== void 0) {
    for (const row of rows) {
      const userManager = row.uid === agent.uid && row.comm === "systemd" && /(^|\s)--user(\s|$)/.test(row.args);
      if (userManager && !set.has(row.pid)) set.set(row.pid, "the user's service manager");
    }
  }
  return set;
}
function describe(pid, rows, reason) {
  const comm = rows === void 0 ? void 0 : rowOf(rows, pid)?.comm;
  return `${pid}${comm === void 0 ? "" : ` ${comm}`} (${reason})`;
}
function vantageChain(context, rows) {
  const chain = /* @__PURE__ */ new Set([context.agentPid, ...ancestors(rows, context.agentPid)]);
  if (context.vantage.kind === "process") {
    chain.add(context.vantage.pid);
    for (const pid of ancestors(rows, context.vantage.pid)) chain.add(pid);
  }
  return chain;
}
function ownGroup(context, rows) {
  if (context.vantage.kind === "fresh-session") return void 0;
  const pid = context.vantage.kind === "agent" ? context.agentPid : context.vantage.pid;
  return rowOf(rows, pid)?.pgid;
}

// packages/coding-agent/src/core/kill-guard/verdict.ts
var KILL_GUARD_TAG = "[oh-my-claude:kill-guard]";
var RULE_NAMES = {
  R1: "BROAD_PATTERN",
  R2: "PROTECTED_TARGET",
  R3: "ALL_PROCESSES",
  R4: "GROUP",
  R5: "UNKNOWN"
};
var OFF_SWITCH = 'To allow broad kills, add "kill-guard" to "disabled_components" in ~/.claude/oh-my-claude/settings.jsonc.';
var NARROW = "Signal only what you mean: list it with `pgrep -a -f '^<full command prefix>'` and run `kill <pid>`, use `pkill -x <exact name>`, or stop a background task or monitor with TaskStop.";
var ALLOW = { action: "allow" };
function refuse(rule, evidence, alternative = NARROW) {
  const line = `${KILL_GUARD_TAG} refused (${rule} ${RULE_NAMES[rule]}): ${evidence}. ${alternative} ${OFF_SWITCH}`;
  return { action: "refuse", rule, message: line.replace(/\s*\n\s*/g, " ") };
}
var defer = (reason) => ({ action: "defer", reason });
function combine(verdicts) {
  let deferred;
  for (const verdict of verdicts) {
    if (verdict.action === "refuse") return verdict;
    if (verdict.action === "defer" && (deferred === void 0 || /pattern|option/.test(verdict.reason))) deferred = verdict;
  }
  return deferred ?? ALLOW;
}

// packages/coding-agent/src/core/kill-guard/situation.ts
var SHELL_NAMES = /* @__PURE__ */ new Set(["bash", "sh", "zsh", "dash", "ksh", "mksh", "ash", "yash", "posh", "fish", "csh", "tcsh"]);
var BUILTIN_KEEPING = /* @__PURE__ */ new Set(["command", "builtin", "time", "eval", "trap"]);
var wordsText = (words) => words.map((word) => word.text);
function resetsPath(wrapper) {
  const texts = wordsText(wrapper.words);
  switch (wrapper.name) {
    case "sudo":
    case "doas":
    case "chroot":
    case "systemd-run":
      return true;
    case "env":
      return texts.some(
        (text) => text === "-i" || text === "--ignore-environment" || text === "-" || text.startsWith("PATH=")
      );
    case "su":
      return texts.some((text) => text === "-" || text === "-l" || text === "--login");
    case "nix-shell":
      return texts.includes("--pure");
    default:
      return false;
  }
}
function situationOf(segment, context) {
  const resetPath = segment.wrappers.some(resetsPath);
  let shell = context.shell;
  let afterShell = segment.wrappers;
  for (let index = segment.wrappers.length - 1; index >= 0; index -= 1) {
    const wrapper = segment.wrappers[index];
    if (wrapper !== void 0 && SHELL_NAMES.has(wrapper.name)) {
      shell = wrapper.name;
      afterShell = segment.wrappers.slice(index + 1);
      break;
    }
  }
  const shellRuns = shell !== "bun" && shell !== "argv";
  const builtin = segment.name === "kill" && !segment.nameIsPath && shellRuns && afterShell.every((wrapper) => BUILTIN_KEEPING.has(wrapper.name));
  const runtimeCovers = !resetPath && !segment.nameIsPath && (!builtin || shell === "bash");
  return { segment, resetPath, builtin, runtimeCovers };
}
function dynamicVerdict(situation, what) {
  if (situation.runtimeCovers) return defer(`${what} is only known when the command runs`);
  const why = situation.resetPath ? "a wrapper resets PATH" : situation.segment.nameIsPath ? "the command is named by path" : "a shell builtin outside bash";
  return refuse(
    "R5",
    `\`${situation.segment.nameSpelling}\` gets ${what} that is only known when it runs, and nothing judges it then (${why})`,
    "Write the value out literally."
  );
}

// packages/coding-agent/src/core/kill-guard/kill.ts
var ALL_PROCESSES = "a target of `-1` signals every process you may signal";
var refuseAll = () => refuse("R3", ALL_PROCESSES, "Name the pid.");
function parseTarget(text) {
  if (/^\d+$/.test(text)) {
    const pid = Number(text);
    return pid === 0 ? { kind: "group", pgid: 0 } : { kind: "pid", pid };
  }
  if (/^-\d+$/.test(text)) {
    const pgid = Number(text.slice(1));
    return pgid === 1 ? { kind: "all" } : { kind: "group", pgid };
  }
  return void 0;
}
function readSignal(situation) {
  const [first, second] = situation.segment.words;
  if (first === void 0) return { next: 0, zero: false };
  if (first.dynamic) {
    if (!first.literalPrefix.startsWith("-")) return { next: 0, zero: false };
    if (situation.resetPath) return dynamicVerdict(situation, "a dynamic word starting with `-`");
    return { next: 1, zero: false };
  }
  const text = first.text;
  if (!text.startsWith("-") || text === "--" || text === "-") return { next: 0, zero: false };
  if (text === "-s" || text === "-n" || text === "--signal") {
    const zero = second !== void 0 && !second.dynamic && signalNumberOrName(second.text)?.zero === true;
    return { next: 2, zero };
  }
  const name = text.startsWith("--signal=") ? text.slice("--signal=".length) : text.slice(1);
  return { next: 1, zero: signalNumberOrName(name)?.zero === true };
}
function judgeKill(situation, context) {
  const words = situation.segment.words;
  const first = words[0];
  if (first === void 0) return ALLOW;
  if (!first.dynamic && /^(-l|-L|--list|--table|-h|--help|-V|--version)$/.test(first.text)) return ALLOW;
  if (words.length === 1 && !first.dynamic && first.text === "-1") return refuseAll();
  const signal = readSignal(situation);
  if ("action" in signal) return signal;
  if (signal.zero) return ALLOW;
  const verdicts = [];
  if (first.dynamic && signal.next === 1 && situation.runtimeCovers) {
    verdicts.push(defer("the signal is only known when the command runs"));
  }
  const targets = [];
  let optionsDone = false;
  for (const word of words.slice(signal.next)) {
    if (!optionsDone && !word.dynamic && word.text === "--") {
      optionsDone = true;
      continue;
    }
    if (word.dynamic) {
      verdicts.push(dynamicTarget(situation, word.literalPrefix.startsWith("-")));
      continue;
    }
    if (word.text.startsWith("%")) continue;
    const target = parseTarget(word.text);
    if (target !== void 0) targets.push(target);
  }
  if (targets.some((target) => target.kind === "all")) return refuseAll();
  if (context.platform === "win32") return combine(verdicts);
  return combine([judgeTargets(targets, context), ...verdicts]);
}
function dynamicTarget(situation, group) {
  if (group) {
    return situation.runtimeCovers ? defer("a group target is only known when the command runs") : dynamicVerdict(situation, "a dynamic group target");
  }
  if (situation.runtimeCovers || situation.resetPath || situation.builtin) {
    return defer("the pid is only known when the command runs");
  }
  return dynamicVerdict(situation, "a dynamic pid");
}
function judgeTargets(targets, context) {
  if (targets.length === 0) return ALLOW;
  const quick = minimalProtected(context);
  for (const target of targets) {
    const reason = target.kind === "pid" ? quick.get(target.pid) : void 0;
    if (target.kind === "pid" && reason !== void 0) {
      return refuse("R2", `it would signal ${describe(target.pid, void 0, reason)}`);
    }
  }
  const groups = targets.flatMap((target) => target.kind === "group" ? [target.pgid] : []);
  if (groups.includes(0) && context.vantage.kind === "agent") {
    return refuse(
      "R4",
      `a target of 0 signals the agent's own process group, which holds the agent (${context.agentPid})`
    );
  }
  const view = context.view();
  if (view === void 0) {
    const needsTable = groups.some((pgid) => pgid !== 0 || context.vantage.kind === "process");
    return needsTable ? refuse("R5", "the process table cannot be read, so the process group cannot be checked") : ALLOW;
  }
  const protectedPids = protectedSet(context, view.rows);
  for (const target of targets) {
    const reason = target.kind === "pid" ? protectedPids.get(target.pid) : void 0;
    if (target.kind === "pid" && reason !== void 0) {
      return refuse("R2", `it would signal ${describe(target.pid, view.rows, reason)}`);
    }
  }
  for (const pgid of groups) {
    const resolved = pgid === 0 ? ownGroup(context, view.rows) : pgid;
    if (resolved === void 0) {
      if (pgid === 0 && context.vantage.kind === "fresh-session") continue;
      return refuse("R5", "the caller's process group cannot be read");
    }
    const verdict = judgeGroup(resolved, view.rows, protectedPids);
    if (verdict.action === "refuse") return verdict;
  }
  return ALLOW;
}
function judgeGroup(pgid, rows, protectedPids) {
  const members = rows.filter((row) => row.pgid === pgid && protectedPids.has(row.pid));
  if (members.length === 0) return ALLOW;
  const named = members.map((row) => describe(row.pid, rows, protectedPids.get(row.pid) ?? "protected"));
  return refuse("R4", `process group ${pgid} holds ${named.join(", ")}`);
}

// packages/coding-agent/src/core/kill-guard/ere.ts
var Unreadable = class extends Error {
};
var ANY_CHAR_ESCAPES = /* @__PURE__ */ new Set(["w", "W", "s", "S", "d", "D"]);
var ZERO_WIDTH_ESCAPES = /* @__PURE__ */ new Set(["b", "B", "<", ">", "`", "'"]);
var MAX_PATTERN_LENGTH = 4096;
var MAX_DEPTH2 = 64;
var Reader = class {
  index = 0;
  emptyBranch = false;
  source;
  constructor(source) {
    this.source = source;
  }
  read() {
    const shape = this.alternation(0);
    if (this.index < this.source.length) throw new Unreadable(`unbalanced ")" at offset ${this.index}`);
    return shape;
  }
  alternation(depth) {
    if (depth > MAX_DEPTH2) throw new Unreadable("nested too deeply");
    const branches = [this.branch(depth)];
    while (this.source[this.index] === "|") {
      this.index += 1;
      branches.push(this.branch(depth));
    }
    return {
      nullable: branches.some((branch) => branch.nullable),
      minLiterals: Math.min(...branches.map((branch) => branch.minLiterals))
    };
  }
  branch(depth) {
    let nullable = true;
    let minLiterals = 0;
    let pieces = 0;
    while (this.index < this.source.length) {
      const char = this.source[this.index];
      if (char === "|" || char === ")") break;
      const piece = this.piece(depth);
      pieces += 1;
      nullable &&= piece.nullable;
      minLiterals += piece.minLiterals;
    }
    if (pieces === 0) this.emptyBranch = true;
    return { nullable, minLiterals };
  }
  piece(depth) {
    let shape = this.atom(depth);
    for (; ; ) {
      const char = this.source[this.index];
      if (char === "*" || char === "?") {
        this.index += 1;
        shape = { nullable: true, minLiterals: 0 };
        continue;
      }
      if (char === "+") {
        this.index += 1;
        continue;
      }
      if (char === "{") {
        const minimum = this.interval();
        shape = minimum === 0 ? { nullable: true, minLiterals: 0 } : { ...shape, minLiterals: shape.minLiterals * minimum };
        continue;
      }
      return shape;
    }
  }
  /** Reads `{m}`, `{m,}` or `{m,n}` and returns `m`; anything else after `{` is a bad interval. */
  interval() {
    const match = /^\{(\d+)(,(\d*))?\}/.exec(this.source.slice(this.index));
    if (match === null) throw new Unreadable(`bad interval at offset ${this.index}`);
    const minimum = Number(match[1]);
    const maximum = match[3] === void 0 ? minimum : match[3] === "" ? Number.POSITIVE_INFINITY : Number(match[3]);
    if (minimum > maximum) throw new Unreadable(`bad interval at offset ${this.index}`);
    this.index += match[0].length;
    return minimum;
  }
  atom(depth) {
    const char = this.source[this.index];
    if (char === "*" || char === "+" || char === "?" || char === "{") {
      throw new Unreadable(`"${char}" at offset ${this.index} repeats nothing`);
    }
    if (char === "(") {
      this.index += 1;
      const inner = this.alternation(depth + 1);
      if (this.source[this.index] !== ")") throw new Unreadable('unbalanced "("');
      this.index += 1;
      return inner;
    }
    if (char === "[") {
      this.bracket();
      return { nullable: false, minLiterals: 0 };
    }
    if (char === "^" || char === "$") {
      this.index += 1;
      return { nullable: true, minLiterals: 0 };
    }
    if (char === ".") {
      this.index += 1;
      return { nullable: false, minLiterals: 0 };
    }
    if (char === "\\") {
      const escaped = this.source[this.index + 1];
      if (escaped === void 0) throw new Unreadable("trailing backslash");
      this.index += 2;
      if (ANY_CHAR_ESCAPES.has(escaped)) return { nullable: false, minLiterals: 0 };
      if (ZERO_WIDTH_ESCAPES.has(escaped)) return { nullable: true, minLiterals: 0 };
      return { nullable: false, minLiterals: 1 };
    }
    this.index += 1;
    return { nullable: false, minLiterals: 1 };
  }
  /** Skips a bracket expression starting at `[`; a `]` right after `[` or `[^` is a member, not the end. */
  bracket() {
    let index = this.index + 1;
    if (this.source[index] === "^") index += 1;
    if (this.source[index] === "]") index += 1;
    while (index < this.source.length) {
      const char = this.source[index];
      if (char === "]") {
        this.index = index + 1;
        return;
      }
      if (char === "[" && ":=.".includes(this.source[index + 1] ?? "")) {
        const delimiter = this.source[index + 1];
        const close = this.source.indexOf(`${delimiter}]`, index + 2);
        if (close < 0) throw new Unreadable(`unterminated "[${delimiter}"`);
        index = close + 2;
        continue;
      }
      index += 1;
    }
    throw new Unreadable('unbalanced "["');
  }
};
function readPattern(pattern) {
  if (pattern.length > MAX_PATTERN_LENGTH) return { kind: "unparsable", why: "it is too long to read" };
  const reader = new Reader(pattern);
  try {
    const shape = reader.read();
    return {
      kind: "parsed",
      emptyBranch: reader.emptyBranch,
      nullable: shape.nullable,
      minLiterals: shape.minLiterals
    };
  } catch (error) {
    if (error instanceof Unreadable) return { kind: "unparsable", why: error.message };
    throw error;
  }
}

// packages/coding-agent/src/core/kill-guard/pattern.ts
function judgePattern(pattern, mode) {
  const reading = readPattern(pattern);
  if (reading.kind === "unparsable")
    return { broad: true, why: `cannot be read as a regular expression (${reading.why})` };
  if (reading.emptyBranch) return { broad: true, why: "has an empty alternative, which matches every process" };
  if (reading.nullable) return { broad: true, why: "can match the empty string, so it matches every process" };
  const needed = mode === "exact" ? 1 : 2;
  if (reading.minLiterals >= needed) return { broad: false };
  const plural = reading.minLiterals === 1 ? "" : "s";
  return {
    broad: true,
    why: `has a match with ${reading.minLiterals} literal character${plural}, so it matches nearly every process`
  };
}

// packages/coding-agent/src/core/kill-guard/selection.ts
var literal = (text) => ({ text, dynamic: false, quoted: false, literalPrefix: text });
function expandClusters(words, table2) {
  return words.flatMap((word, index) => {
    const text = word.text;
    if (word.dynamic || !/^-[A-Za-z]{2,}$/.test(text) || table2.has(text)) return [word];
    if (index === 0 && signalNumberOrName(text.slice(1)) !== void 0) return [word];
    const letters = text.slice(1).split("");
    const flags = letters.every((letter, position) => {
      const spec = table2.get(`-${letter}`);
      return spec !== void 0 && (!spec.takesValue || position === letters.length - 1);
    });
    return flags ? letters.map((letter) => literal(`-${letter}`)) : [word];
  });
}
function splitOption(text, table2) {
  if (text.startsWith("--")) {
    const equals = text.indexOf("=");
    return equals < 0 ? [text, void 0] : [text.slice(0, equals), text.slice(equals + 1)];
  }
  if (table2.has(text)) return [text, void 0];
  const head = text.slice(0, 2);
  if (table2.get(head)?.takesValue) return [head, text.slice(2)];
  return [text, void 0];
}
function forward(selection, spec, short, value2) {
  if (spec.ignoreAncestors) return;
  if (selection.tool === "killall") {
    if (short === "-c" && value2 !== void 0) selection.patterns.push(value2);
    else if (spec.selector && value2 !== void 0) selection.args.push(short, value2);
    return;
  }
  if (spec.callerRelative !== void 0 && value2 !== void 0 && value2.split(",").includes("0")) {
    selection.callerRelative.push({ option: short, kind: spec.callerRelative });
    return;
  }
  selection.args.push(short, ...value2 === void 0 ? [] : [value2]);
}
function applyOption(selection, spec, short, value2) {
  if (spec.signal) {
    if (value2 !== void 0 && signalNumberOrName(value2)?.zero === true) selection.signalZero = true;
    return;
  }
  if (spec.exact) selection.exact = true;
  if (spec.regex) {
    selection.regex = true;
    selection.exact = false;
  }
  if (spec.groups) selection.groups = true;
  if (spec.ancestors) selection.ancestors = true;
  if (spec.ignoreAncestors) selection.ignoreAncestors = true;
  if (spec.ignoreCase) selection.ignoreCase = true;
  if (spec.selector) selection.selectors += 1;
  switch (spec.action) {
    case "allow":
      selection.sendsNothing = true;
      return;
    case "unknown":
      selection.unknownOption ??= short;
      return;
    case "drop":
    case "skip":
      return;
    case "forward":
      forward(selection, spec, short, value2);
      return;
  }
}
function readSelection(situation, tool, platform) {
  const table2 = optionTable(tool, platform);
  const selection = {
    tool,
    patterns: [],
    args: [],
    exact: tool === "killall",
    regex: false,
    groups: false,
    ancestors: false,
    ignoreAncestors: false,
    ignoreCase: false,
    selectors: 0,
    signalZero: false,
    sendsNothing: false,
    callerRelative: []
  };
  const words = expandClusters(situation.segment.words, table2);
  const noteDynamic = (what) => {
    selection.dynamic ??= dynamicVerdict(situation, what);
  };
  let optionsDone = false;
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (word === void 0) continue;
    if (optionsDone || !word.literalPrefix.startsWith("-") || word.text === "-") {
      if (word.dynamic) noteDynamic("a dynamic pattern");
      else selection.patterns.push(word.text);
      continue;
    }
    if (word.dynamic) {
      noteDynamic("a dynamic option");
      continue;
    }
    if (word.text === "--") {
      optionsDone = true;
      continue;
    }
    const signal = signalNumberOrName(word.text.slice(1));
    if (signal !== void 0 && (index === 0 || tool === "killall")) {
      if (signal.zero) selection.signalZero = true;
      continue;
    }
    const [name, attached] = splitOption(word.text, table2);
    const spec = table2.get(name);
    if (spec === void 0) {
      selection.unknownOption ??= word.text;
      continue;
    }
    let value2;
    if (spec.takesValue) {
      value2 = attached === void 0 ? words[index + 1] : literal(attached);
      if (attached === void 0) index += 1;
    }
    if (value2?.dynamic) {
      const isNumber = tool === "pkill" && /^-[PgsF]$/.test(spec.short ?? name);
      if (isNumber && situation.runtimeCovers && !words.some(({ text }) => /^(-v|--inverse)$/.test(text)))
        selection.dynamic ??= { action: "defer", reason: "the pid is only known when the command runs" };
      else noteDynamic("a dynamic option value");
      continue;
    }
    applyOption(selection, spec, spec.short ?? name, value2?.text);
  }
  return selection;
}

// packages/coding-agent/src/core/kill-guard/selecting.ts
var escapeRegex = (text) => text.replace(/[.^$|()[\]{}*+?\\]/g, "\\$&");
function broadPatternHint(tool, mode, pattern, literalName) {
  if (mode === "substring" && pattern.length === 1 && tool === "pkill") {
    return `Match the exact name instead: \`pkill -x ${pattern}\`.`;
  }
  if (literalName) return NARROW;
  return "Anchor the pattern to the full command (`pkill -f '^<full command prefix>'`) or match the exact name with `-x`.";
}
function judgeSelecting(situation, tool, context, pipedIntoKill2) {
  if (tool === "pgrep" && !pipedIntoKill2) return ALLOW;
  const selection = readSelection(situation, tool, context.platform);
  if (selection.sendsNothing || selection.signalZero || context.platform === "win32") return ALLOW;
  const mode = selection.exact ? "exact" : "substring";
  for (const pattern of selection.patterns) {
    const verdict = judgePattern(pattern, mode);
    if (verdict.broad) {
      const hint = broadPatternHint(tool, mode, pattern, tool === "killall" && !selection.regex);
      return refuse("R1", `the pattern ${JSON.stringify(pattern)} ${verdict.why}`, hint);
    }
  }
  if (tool === "pgrep") return ALLOW;
  const spelling = situation.segment.nameSpelling;
  if (selection.unknownOption !== void 0) {
    return refuse(
      "R5",
      `\`${spelling}\` option ${selection.unknownOption} is not one the guard can resolve`,
      "Leave the option out or name the pid."
    );
  }
  if (selection.dynamic !== void 0) return selection.dynamic;
  if (selection.patterns.length === 0 && selection.selectors === 0) {
    return refuse(
      "R3",
      `\`${spelling}\` with no name and no selector signals every process it can`,
      "Name the process."
    );
  }
  return judgeSelectionTargets(selection, context);
}
function dryRuns(selection, args) {
  if (selection.tool !== "killall") return [[...args, ...selection.patterns]];
  const base = selection.ignoreCase ? [...args, "-i"] : [...args];
  if (selection.patterns.length === 0) return [base];
  return selection.patterns.map((name) => selection.regex ? [...base, name] : [...base, "-x", escapeRegex(name)]);
}
function callerArgs(selection, context, rows) {
  const args = [...selection.args];
  for (const relative of selection.callerRelative) {
    const pid = context.vantage.kind === "agent" ? context.agentPid : context.vantage.kind === "process" ? context.vantage.pid : 0;
    const row = rowOf(rows, pid);
    const id = row === void 0 ? 0 : relative.kind === "pgid" ? row.pgid : row.sid;
    if (id <= 0)
      return refuse("R5", `the caller's ${relative.kind === "pgid" ? "process group" : "session"} cannot be read`);
    args.push(relative.option, String(id));
  }
  return args;
}
function judgeSelectionTargets(selection, context) {
  if (selection.callerRelative.length > 0 && context.vantage.kind === "fresh-session") return ALLOW;
  const view = context.view();
  if (view === void 0)
    return refuse("R5", "the process table cannot be read, so what it selects cannot be checked");
  const args = callerArgs(selection, context, view.rows);
  if (!Array.isArray(args)) return args;
  const bsd = context.platform !== "linux";
  if (bsd && !selection.ancestors) args.unshift("-a");
  const selected = /* @__PURE__ */ new Set();
  for (const run of dryRuns(selection, args)) {
    const result = view.select(run);
    if (!result.ok) return refuse("R5", `its selection cannot be resolved (${result.reason})`);
    for (const pid of result.pids) selected.add(pid);
  }
  const isNamed = selection.patterns.length > 0 && !selection.args.includes("-v");
  if (bsd && selection.tool === "pkill" && !selection.ancestors && !isNamed && selected.has(context.agentPid))
    return refuse("R3", `it names no process to end, and its options select ${selected.size} of them`, "Name the process.");
  if (context.vantage.kind === "process" && isNamed && !selection.args.includes("-f")) {
    const sender = context.vantage.pid;
    const chain = vantageChain(context, view.rows);
    const shell = view.rows.find(
      ({ pid, ppid }) => ppid === context.agentPid && pid !== sender && chain.has(pid) && selected.has(pid)
    );
    const why = "the shell that runs this command";
    if (shell !== void 0)
      return refuse("R2", `it matches ${describe(shell.pid, view.rows, why)}, so it would end the shells of other sessions too`);
  }
  if (selection.ignoreAncestors || bsd && selection.tool === "pkill" && !selection.ancestors) {
    for (const pid of vantageChain(context, view.rows)) selected.delete(pid);
  }
  const protectedPids = protectedSet(context, view.rows);
  if (selection.groups) {
    for (const pgid of new Set([...selected].map((pid) => rowOf(view.rows, pid)?.pgid ?? pid))) {
      const verdict = judgeGroup(pgid, view.rows, protectedPids);
      if (verdict.action === "refuse") return verdict;
    }
    return ALLOW;
  }
  const hits = [...selected].filter((pid) => protectedPids.has(pid)).sort((a, b) => a - b);
  if (hits.length === 0) return ALLOW;
  const named = hits.map((pid) => describe(pid, view.rows, protectedPids.get(pid) ?? "protected"));
  return refuse("R2", `it would signal ${named.join(", ")}`);
}

// packages/coding-agent/src/core/kill-guard/command.ts
var KILL_FAMILY = /* @__PURE__ */ new Set(["kill", "pkill", "killall"]);
var basename = (text) => text.split("/").pop() ?? text;
var quote = (text) => `'${text.replaceAll("'", "'\\''")}'`;
function pipedIntoKill(segment, segments) {
  const position = segments.indexOf(segment);
  return segments.some(
    (other, index) => index > position && other.pipeline === segment.pipeline && KILL_FAMILY.has(other.name)
  );
}
function innerScript(segment) {
  if (segment.name === "busybox")
    return segment.words.some((word) => word.dynamic) ? void 0 : segment.words.map((word) => quote(word.text)).join(" ");
  const index = segment.words.findIndex((word) => word.text === "--run" || word.text === "--command");
  const script = index < 0 ? void 0 : segment.words[index + 1];
  return script === void 0 || script.dynamic ? void 0 : script.text;
}
function unwrapOpaque(segment) {
  const wrapper = { name: segment.name, words: segment.words };
  if (segment.name === "nix-shell" || segment.name === "busybox") {
    const script = innerScript(segment);
    if (script === void 0) return [];
    const inner = analyzeBashCommandWords(script);
    if (inner.kind !== "parsed") return [];
    return inner.segments.map((child) => ({ ...child, wrappers: [...segment.wrappers, wrapper, ...child.wrappers] }));
  }
  if (segment.name !== "chroot" && segment.name !== "systemd-run") return [];
  const index = segment.words.findIndex((word) => !word.dynamic && KILL_FAMILY.has(basename(word.text)));
  const command = index < 0 ? void 0 : segment.words[index];
  if (command === void 0) return [];
  return [
    {
      name: basename(command.text),
      nameSpelling: command.text,
      nameIsPath: command.text.includes("/"),
      words: segment.words.slice(index + 1),
      wrappers: [...segment.wrappers, wrapper],
      pipeline: segment.pipeline
    }
  ];
}
function judgeSegment(segment, segments, context) {
  const situation = situationOf(segment, context);
  switch (segment.name) {
    case "kill":
      return judgeKill(situation, context);
    case "pkill":
    case "killall":
      return judgeSelecting(situation, segment.name, context, false);
    case "pgrep":
      return judgeSelecting(situation, "pgrep", context, pipedIntoKill(segment, segments));
    default:
      return combine(unwrapOpaque(segment).map((inner) => judgeSegment(inner, segments, context)));
  }
}
function judgeUnparsed(command) {
  const lines = [command, command.replaceAll("=", " "), command.replace(/(^|[\s'"])-S/g, "$1")].flatMap(
    (text) => bestEffortCommandLines(text)
  );
  for (const [name, second, third] of lines) {
    if (name !== "kill") continue;
    const signalThenAll = (second === "--" || /^-[A-Za-z0-9]+$/.test(second ?? "")) && third === "-1";
    if (second === "-1" || signalThenAll) return refuseAll();
  }
  if (lines.some(([name]) => KILL_FAMILY.has(name ?? ""))) return defer("the command cannot be parsed before it runs");
  return ALLOW;
}
function judgeCommand(command, context) {
  if (!command.includes("kill")) return ALLOW;
  const analysis = analyzeBashCommandWords(command);
  if (analysis.kind === "unparsed") return judgeUnparsed(command);
  return combine(analysis.segments.map((segment) => judgeSegment(segment, analysis.segments, context)));
}
function judgeArgv(argv, context) {
  if (!argv.some((word) => word.includes("kill"))) return ALLOW;
  return judgeCommand(argv.map(quote).join(" "), { ...context, shell: "argv" });
}

// packages/coding-agent/src/core/kill-guard/process-view.ts
var PS_ROW = /^\s*(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(.*)$/;
function parsePsRows(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    const match = PS_ROW.exec(line);
    if (match === null) continue;
    const rest = match[6] ?? "";
    const first = /^(.{15}\S?) /.exec(rest)?.[1]?.trim() ?? rest.split(/\s/)[0] ?? "";
    rows.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      pgid: Number(match[3]),
      sid: Number(match[4]),
      uid: Number(match[5]),
      comm: first.split("/").pop() ?? first,
      args: rest.trim()
    });
  }
  return rows;
}
export {
  judgeArgv,
  judgeCommand,
  parsePsRows,
  protectedSet,
  refuse
};
