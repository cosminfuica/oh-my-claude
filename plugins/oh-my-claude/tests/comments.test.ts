import { describe, expect, test } from 'claude-code/testing'
import { commentMessage, findComments, newComments } from '../hooks/comments'

/** Each source with the comments that upstream's program 0.8.0 lists for it, as `line text`. */
const LISTED: Record<string, readonly [source: string, comments: string[]]> = {
  'plain.js': ['// a\nlet b // c\n/* d\n e */\n', ['1 // a', '2 // c', '3 /* d\n e */']],
  'strings.js': [`const s = "// x"; const t = '/* x */'; f("a\\"// x")\n// yes\n`, ['2 // yes']],
  'regex.js': [
    'const r = /\\/\\/x/; const q = /[/*]/g // a\nx = a / b // b\ni++ / j // c\n',
    ['1 // a', '2 // b', '3 // c'],
  ],
  'template.ts': ['`// x ${ a /* yes */ + `// x ${b}` } // x`\n', ['1 /* yes */']],
  'element.jsx': [
    '<p a="// x">http://x // x {/* yes */}{a ? <b>// x</b> : 1}</p>\n// two\n',
    ['1 /* yes */', '2 // two'],
  ],
  'generic.tsx': ['const f = <T,>(a: T) => a // a\nif (a < b) c = d > e // b\n', ['1 // a', '2 // b']],
  'module.mjs': ['// x\n', ['1 // x']],
  'doc.py': [
    '"""Module."""\n# one\ndef f():\n    """Doc.\n\n    more # x\n    """\n',
    ['2 # one', '1 """Module."""', '4 """Doc.', '7 """'],
  ],
  'marks.py': [`y = '# x'\nz = f"{a}# x"  # yes\n`, ['2 # yes']],
  'a.go': ["var r = `// x`\nvar c = '\"' // yes\n", ['2 // yes']],
  'a.rs': [`fn a<'a>(x: &'a str) { r#"// x "q" "# } // a\n/* b /* c */ d */\n`, ['1 // a', '2 /* b /* c */ d */']],
  'A.java': ['String t = """\n // x\n """;\n/** d */\n', ['4 /** d */']],
  'a.kt': ['val s = "http://x ${m["a // x"]} // x" // yes\n', ['1 // yes']],
  'a.scala': ["/* upstream misses these */\nval c = '\"' // yes\n", ['2 // yes']],
  'a.swift': ['let s = "\\(f("// x")) // x" // yes\n', ['1 // yes']],
  'a.c': ['#define A 1 // part of the value\n#include <a.h> // yes\n', ['2 // yes']],
  'a.cpp': [`auto s = R"x(// x )" )x"; // a\nint n = 1'000'000; // b\n`, ['1 // a', '2 // b']],
  'a.cs': ['var s = @"c:\\"; // yes\n', ['1 // yes']],
  'a.rb': ['r = /# x/\nw = %w[a # x]\nz = <<~EOS\n  # x\nEOS\nputs "#{h["k"]} # x" # yes\n', ['6 # yes']],
  'a.sh': ['echo "$(f "a # x")" foo#x \\# # a\ncat <<EOF\n# x\nEOF\nn=$# # b\n', ['1 # a', '5 # b']],
  'a.ex': ['@doc """\n# x\n"""\ny = ~s(a # x) # yes\n', ['4 # yes']],
  'a.lua': ['local t = [[ -- x ]] -- a\n--[==[ b ]==]\n', ['1 -- a', '2 --[==[ b ]==]']],
  'a.php': ['<p style="color:#fff">// x</p>\n<?php // a\n#[Attr]\n$s = "# x"; # b\n', ['2 // a', '4 # b']],
  'a.ml': [`let c = '"' (* a (* b *) c *)\nlet r = {|(* x *)|}\n`, ['1 (* a (* b *) c *)']],
  'a.sql': [`SELECT 'it''s -- x' -- yes\n/* upstream misses these */\n`, ['1 -- yes']],
  'a.html': ['<!-- yes -->\n<script>\n// x\n</script>\n', ['1 <!-- yes -->']],
  'a.css': ['a { background: url(http://x/*.png) } /* yes */\n', ['1 /* yes */']],
  'a.yaml': [`a: Don't # a\nrun: |\n  # x\n\n  y # x\n# b\nc: d#x\n`, ['1 # a', '6 # b']],
  'a.toml': [`a = "# x" # yes\nb = '''\n# x\n'''\n`, ['1 # yes']],
  'a.tf': ['a = "${b["# x"]} # x" # a\nc = <<EOF\n# x\nEOF\n// b\n', ['1 # a', '5 // b']],
  Dockerfile: ['# a\nRUN echo # x\n', ['1 # a']],
  'a.proto': ['string a = 1; // yes\n', ['1 // yes']],
  'a.svelte': ['<!-- yes -->\n<script>\n// x\n</script>\n', ['1 <!-- yes -->']],
  'a.cue': ['a: "// x" // yes\n', ['1 // yes']],
  'a.md': ['// x\n', []],
  'a.json': ['// x\n{}', []],
}

describe('finding comments', () => {
  for (const [path, [source, comments]] of Object.entries(LISTED))
    test(path, () => {
      expect(findComments(`/w/${path}`, source).map(({ line, text }) => `${line} ${text}`)).toEqual(comments)
    })

  test('a fragment that starts or ends in the middle of a text stays quiet about the rest', () => {
    expect(findComments('a.py', '  end of a docstring\n  """\n  x = 1\n')).toEqual([{ text: '"""', line: 2 }])
    expect(findComments('a.sh', 'cat <<EOF\n# x\n')).toEqual([])
    expect(findComments('a.ts', 'text // x`\nlet a\n').length).toBe(1)
    expect(findComments('a.tsx', '</p>\n<p>http://x // x</p>\n')).toEqual([])
  })

  test('a triple-quoted value is no docstring', () => {
    expect(findComments('a.py', 'q = """\nSELECT 1\n"""\nf(\n    """x""",\n)\n')).toEqual([])
  })
})

describe('which comments count', () => {
  test('an edit answers only for comments it adds', () => {
    expect(newComments('a.ts', '// Keep\n// plain remark\nlet a', '// keep\nlet a')).toEqual([
      { text: '// plain remark', line: 2 },
    ])
  })

  test('test phases, tool directives and shebangs pass', () => {
    const exempt =
      '// given\n// When & Then\n// eslint-disable-next-line\n// @ts-expect-error x\n// @allow\n/* prettier-ignore */'
    expect(newComments('a.ts', exempt)).toEqual([])
    expect(newComments('a.py', '#!/usr/bin/env python\nx = 1  # noqa: E501\n# type: ignore\n')).toEqual([])
    expect(newComments('a.ts', '// given a user\n// eslint-enable\n').length).toBe(2)
  })
})

describe('the message', () => {
  test('a plain comment gets the guide alone', () => {
    const message = commentMessage('/w/a.ts', [{ text: '// plain remark', line: 2 }])
    expect(message.startsWith('COMMENT/DOCSTRING DETECTED - IMMEDIATE ACTION REQUIRED\n\nYour recent changes')).toBe(
      true,
    )
    expect(
      message.endsWith(
        'Detected comments/docstrings:\n<comments file="/w/a.ts">\n\t<comment line-number="2">// plain remark</comment>\n</comments>',
      ),
    ).toBe(true)
  })

  test('a memo about the change gets the louder heading', () => {
    const memos = [
      '// Changed from A to B',
      '# Added x',
      '// Note: x',
      '/* this fixes x */',
      '// old -> new',
      '// Now we x',
    ]
    for (const text of memos)
      expect(commentMessage('a.ts', [{ text, line: 1 }])).toContain(
        `Detected agent memo comments:\n  - Line 1: ${text}\n\n---\n\n`,
      )
    for (const text of ['// changes the state', '// a.b -> c', '// notes', '// this is x'])
      expect(commentMessage('a.ts', [{ text, line: 1 }])).not.toContain('AGENT MEMO')
  })
})
