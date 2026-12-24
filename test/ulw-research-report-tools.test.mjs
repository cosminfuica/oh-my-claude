import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(
  new URL('../plugins/oh-my-claude/skills/ulw-research/scripts/report-tools.mjs', import.meta.url),
)
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const BRIEF = `# Brief

## Deliverable
lane: no-format
formats: html (answered_by: request)

## Fidelity
as of: latest at run start, 2026-01-01 (answered_by: default)
meaning check: on (answered_by: default)
source floor: standard (answered_by: default)
derived numbers: allowed (answered_by: default)
languages: report en; sources en; quotes original (answered_by: default)
identifier classes: none (answered_by: default)
fallback: block-quote (answered_by: default)
`

const PAGE = `<!doctype html><html><head><title>Harbor Bridge</title></head><body>
<h1>Harbor Bridge progress note</h1>
<p>Span length: 320 m</p>
<p>After the delay, we estimate completion no earlier than 2027.</p>
</body></html>`

const CLAIMS = `## verified-claims
- C1: The bridge opens in 2027 at the earliest.

| claim_id | statement | risk tier | status | fact_ids |
| --- | --- | --- | --- | --- |
| C1 | The bridge opens in 2027 at the earliest. | high | supported | Q1 |
`

const REPORT = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Harbor Bridge</title></head><body>
<h1>Harbor Bridge</h1>
<h2>The span is set, the opening is not</h2>
<p>The span length is {{F1:span_len}} [S1].</p>
<p>In millimetres the span is {{F2:span_mm}} [S1].</p>
<p>The operator wrote {{Q1:completion}} [S1].</p>
<figure><img src="assets/bridge.png" alt="The bridge deck, seen from the south bank"><figcaption>The deck from the south bank [S1].</figcaption></figure>
<h2>How this report was made</h2><p>One public page was read and checked [S1].</p>
<h2>Sources</h2><ol><li id="s1">[S1] Harbor Bridge progress note, retrieved 2026-01-01.</li></ol>
</body></html>`

function session(t) {
  const project = mkdtempSync(join(tmpdir(), 'ulw-research-'))
  t.after(() => rmSync(project, { recursive: true, force: true }))
  const dir = join(project, '.oh-my-claude/ulw-research/20260101-120000')
  mkdirSync(join(dir, 'assets'), { recursive: true })
  const at = (name) => join(dir, name)
  const put = (name, content) => {
    writeFileSync(at(name), content)
    return at(name)
  }
  const tool = (...args) => {
    const run = spawnSync('node', [SCRIPT, ...args], {
      cwd: project,
      encoding: 'utf8',
      env: { ...process.env, SESSION_DIR: dir },
    })
    return { code: run.status, out: run.stdout, err: run.stderr }
  }
  const passes = (...args) => {
    const run = tool(...args)
    assert.equal(run.code, 0, `${args.join(' ')}\n${run.out}${run.err}`)
    return run.out
  }
  return { project, at, put, tool, passes }
}

const codes = (out) => JSON.parse(out).defects.map((defect) => defect.code)

test('a small journal goes from snapshot to the closing briefing, inside .oh-my-claude only', (t) => {
  const { project, at, put, tool, passes } = session(t)
  put('brief.md', BRIEF)
  put('claim-graph.md', CLAIMS)
  put('assets/bridge.png', PIXEL)
  put('sources-ledger.md', '[S1] https://bridge.example/note, read 2026-01-01\n')

  passes('outcome', 'init', '--promised', 'html', '--lane', 'no-format')
  passes('source', 'snapshot', '--id', 'S1', '--html', put('S1.html', PAGE))
  assert.match(passes('fact', 'add', '--source', 'S1', '--find', 'Span length', '--label', 'span_len'), /320 m/)
  passes('fact', 'quote', '--source', 'S1', '--match', 'no earlier than 2027', '--label', 'completion')
  passes('fact', 'derive', '--op', 'convert', 'F1', '--to', 'mm', '--label', 'span_mm', '--now', '2026-01-01T12:00:00Z')
  passes('claims', 'index', at('claim-graph.md'), '--out', at('claims.json'))

  put('report.src.html', REPORT)
  passes('fact', 'fill', at('report.src.html'), '--out', at('report.html'))
  assert.match(readFileSync(at('report.html'), 'utf8'), />320 m<[\s\S]*>320,000 mm \(320 m\)<[\s\S]*no earlier than 2027/)
  put('design-spec.md', '# Design spec\n\n## Citations\n- Lineage: inline\n')
  passes('check', at('report.html'), '--design-spec', at('design-spec.md'))
  passes('fact', 'verify', at('report.html'))

  // The meaning check: every sentence has a pair, and a reader's verdict closes each one.
  passes('fact', 'pairs', at('report.html'))
  const { pairs } = JSON.parse(readFileSync(at('pairs.json'), 'utf8'))
  assert.ok(pairs.length > 0)
  const verdicts = pairs.map(({ pair_id }) => ({ pair_id, verdict: 'ok' }))
  const readers = ['cheap', 'strong'].flatMap((model_tier) => [
    '--verdicts',
    put(`meaning-${model_tier}.json`, JSON.stringify({ model_tier, verdicts })),
  ])
  passes('fact', 'meaning-check', '--pairs', at('pairs.json'), ...readers, '--edition', 'html')

  // Delivery is refused until the promised row is bound to its verify record.
  assert.equal(tool('outcome', 'verify').code, 1)
  for (const gate of ['static', 'fidelity', 'visual']) passes('outcome', 'gate', gate, 'pass')
  passes('outcome', 'set', 'html', 'delivered', '--path', at('report.html'), '--verified-by', at('fidelity-defects.json'))
  passes('outcome', 'verify')
  passes('outcome', 'finish', '--now', '2026-01-01T12:30:00Z')
  assert.match(
    passes('outcome', 'briefing', '--now', '2026-01-01T12:30:00Z'),
    /^Closing briefing\n- Sources: 1 from 1 distinct domain\(s\)[\s\S]*\| html \| delivered \|[\s\S]*- Residual defects: 0\.\n/,
  )

  assert.deepEqual(readdirSync(project), ['.oh-my-claude'])
})

test('a number nobody sourced, or an unanswered brief, stops the report', (t) => {
  const { at, put, tool, passes } = session(t)
  put('brief.md', BRIEF)
  passes('source', 'snapshot', '--id', 'S1', '--html', put('S1.html', PAGE))
  assert.equal(tool('fact', 'add', '--source', 'S1', '--find', 'Deck width', '--label', 'width').code, 1)
  passes('fact', 'add', '--source', 'S1', '--find', 'Span length', '--label', 'span_len')

  put('r.src.html', '<html><body><h2>Findings</h2><p>The span is {{F1:span_len}}, the tower 95 m [S1].</p></body></html>')
  passes('fact', 'fill', at('r.src.html'), '--out', at('r.html'))
  const typed = tool('fact', 'verify', at('r.html'))
  assert.equal(typed.code, 1)
  assert.ok(codes(typed.out).includes('untraceable_number'))

  put('brief.md', BRIEF.replace('derived numbers: allowed (answered_by: default)', 'derived numbers: pending (answered_by: pending)'))
  const pending = tool('fact', 'fill', at('r.src.html'), '--out', at('r2.html'))
  assert.equal(pending.code, 1)
  assert.deepEqual(codes(pending.out), ['fidelity_interview_incomplete'])
  assert.equal(tool('nonsense').code, 2)
})

test('the inline edition carries its images and still verifies', (t) => {
  const { at, put, tool, passes } = session(t)
  put('brief.md', BRIEF)
  passes('source', 'snapshot', '--id', 'S1', '--html', put('S1.html', PAGE))
  passes('fact', 'add', '--source', 'S1', '--find', 'Span length', '--label', 'span_len')
  const images = `<img src="assets/a%20b.png?v=2" alt="a"><img src="${put('c.png', PIXEL)}" alt="c">`
  put('r.src.html', `<html><body><h2>Findings</h2><p>The span is {{F1:span_len}} [S1].</p>${images}</body></html>`)
  const fill = () => tool('fact', 'fill', at('r.src.html'), '--inline', '--out', at('r.inline.html'))

  assert.match(fill().err, /cannot read .*a b\.png: ENOENT/)
  put('assets/a b.png', PIXEL)
  assert.equal(fill().code, 0)
  const embedded = `src="data:image/png;base64,${PIXEL.toString('base64')}"`
  assert.equal(readFileSync(at('r.inline.html'), 'utf8').split(embedded).length, 3)
  passes('fact', 'verify', at('r.inline.html'))
})
