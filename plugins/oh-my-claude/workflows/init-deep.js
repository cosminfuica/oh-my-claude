export const meta = {
  name: 'run-init-deep',
  description: 'The map-reduce run of the init-deep skill. Only that skill starts it, with the chunks it measured',
  phases: [{ title: 'Map' }, { title: 'Reduce' }, { title: 'Root and verify' }],
}
// Not named like the skill: Claude Code would then run this in place of the skill.

const REPAIR_ROUNDS = 2
const MAX_AGENTS = 1000
const VERDICTS = {
  type: 'object',
  required: ['files'],
  properties: {
    files: {
      type: 'array',
      items: {
        type: 'object',
        required: ['path', 'verdict', 'reason'],
        properties: {
          path: { type: 'string', description: 'The AGENTS.md, relative to the repository root' },
          verdict: { type: 'string', enum: ['PASS', 'FAIL'] },
          reason: { type: 'string', description: 'Empty for PASS' },
        },
      },
    },
  },
}

const { chunks = [], subtrees = [], maxDepth = 3 } = args ?? {}
const repo = String(args?.repo).replace(/\/+$/, '')
const relative = (path) =>
  (`${path}/`.startsWith(`${repo}/`) ? path.slice(repo.length + 1) : path).replace(/^\.\/|\/+$/g, '') || '.'
const inside = (path, dir) => dir === '.' || path === dir || path.startsWith(`${dir}/`)

const errors = []
const must = (ok, text) => ok || errors.push(text)
const list = (value, fits) => Array.isArray(value) && value.length > 0 && value.every(fits)
const isText = (value) => typeof value === 'string' && value !== ''
const isName = (value) => isText(value) && /^[\w-]+$/.test(value)
must(/^(\/|[A-Za-z]:)/.test(repo), 'repo must be the absolute path of the repository')
must(
  list(chunks, (chunk) => isName(chunk?.id) && list(chunk.dirs, isText)),
  'chunks must be a list of { id, dirs }, the id made of letters, digits, - and _',
)
must(
  list(subtrees, (tree) => isName(tree?.slug) && list(tree.paths, isText) && list(tree.chunks, isText)),
  'subtrees must be a list of { slug, paths, chunks }, the slug made of letters, digits, - and _',
)
if (errors.length === 0) {
  const ids = chunks.map(({ id }) => id)
  const slugs = subtrees.map(({ slug }) => slug)
  const read = subtrees.flatMap((tree) => tree.chunks)
  const owned = subtrees.flatMap(({ slug, paths }) => paths.map((path) => ({ slug, path: relative(path) })))
  must(new Set(ids).size === ids.length && new Set(slugs).size === slugs.length, 'ids and slugs must be unique')
  for (const id of read) must(ids.includes(id), `no chunk has the id ${id}`)
  for (const id of ids) must(read.includes(id), `no subtree reads chunk ${id}`)
  for (const a of owned) must(!/^(\/|\.\.(\/|$))/.test(a.path), `${a.path} is not in the repository`)
  for (const a of owned)
    for (const b of owned) must(a.slug === b.slug || !inside(a.path, b.path), `${a.slug} and ${b.slug} own ${a.path}`)
  must(ids.length + (slugs.length + 2) * (REPAIR_ROUNDS + 1) <= MAX_AGENTS, 'too many nodes for one run')
}
if (errors.length > 0) return { error: errors.join('; ') }

/** Runs one node. A node that was stopped or that failed answers null. */
const node = (label, phase, category, prompt, schema) =>
  agent(prompt, { label, phase, agentType: `oh-my-claude:${category}`, ...(schema && { schema }) }).catch(() => null)

const scans = {}
const scan = ({ id, dirs }) =>
  (scans[id] ??= node(
    `scan ${id}`,
    'Map',
    'quick',
    `TASK: Extract knowledge-base facts for chunk ${id} (${dirs.join(', ')}) of ${repo}.
Steps, in order:
1. Inventory each directory in scope: file count, LOC, languages, entry files.
2. Public exports/symbols other code imports - LSP documentSymbol and ast-grep
   import/call shapes, never file-name guesses.
3. Conventions that DEVIATE from stack defaults (configs, naming, layout).
4. Anti-patterns: DO NOT / NEVER / ALWAYS / DEPRECATED comments, forbidden patterns.
5. Hotspots: files >500 lines, high-reference symbols, complexity concentrations.
6. Build/test/dev commands touching these dirs.
DELIVERABLE: EXACTLY ONE file \`.oh-my-claude/init-deep/reports/${id}.md\`, <=5k tokens, sections
\`# CHUNK ${id}\` / \`## INVENTORY\` / \`## EXPORTS\` / \`## CONVENTIONS\` / \`## ANTI-PATTERNS\`
/ \`## HOTSPOTS\` / \`## COMMANDS\`; an empty section says \`none\`.
SCOPE: read only ${dirs.join(', ')}; write only your report file. If an AGENTS.md exists in scope,
quote its still-true claims into the matching sections. Paths are relative to ${repo}.
VERIFY: the report file exists and every section header is present.
STOP WHEN: the report is written and verified.`,
  ))

const defectList = (defects) =>
  defects.length === 0
    ? ''
    : `\n\nREPAIR: your earlier result is on disk and failed the check. Fix these defects:
${defects.map(({ path, reason }) => `- ${path}: ${reason}`).join('\n')}`

/** Runs one writer after its scanners. Answers a FAIL entry when the writer did not finish. */
async function write(tree, defects) {
  const own = chunks.filter(({ id }) => tree.chunks.includes(id))
  const reports = await Promise.all(own.map(scan))
  const lost = own.filter((_, i) => reports[i] === null)
  if (lost.length > 0) log(`no report for ${lost.map(({ id }) => id).join(', ')}: ${tree.slug} reads that code itself`)
  const unread = lost.map(({ id, dirs }) => `${id} (${dirs.join(', ')})`).join(', ')
  const done = await node(
    `write ${tree.slug}`,
    'Reduce',
    'unspecified-high',
    `First invoke the Skill tool with \`oh-my-claude:init-deep\`. You are one of its writer nodes, not the main session.

TASK: Own subtree ${tree.paths.join(', ')} of ${repo}: produce its AGENTS.md files for the repo knowledge base.
Steps, in order:
1. Read your chunk reports: .oh-my-claude/init-deep/reports/{${tree.chunks.join(',')}}.md. Reports are claims,
   not truth - spot-check real code wherever they conflict or look thin.
2. Score each directory with the init-deep Scoring Matrix; pick locations with the
   Decision Rules (both are in the init-deep skill content loaded with this task).
3. Write each AGENTS.md per the templates and the File Writing Rule. 30-80 lines,
   never repeating parent content.
4. Write .oh-my-claude/init-deep/digests/${tree.slug}.md, <=2k tokens: every location
   written (score, one-line role) plus cross-subtree facts the root file must know.
SCOPE: write only inside ${tree.paths.join(', ')} plus your digest file, at most ${maxDepth} directories deep.
Root AGENTS.md is OUT of scope. Paths are relative to ${repo}.
VERIFY: every location chosen in step 2 exists on disk within line limits; digest exists.
STOP WHEN: files and digest are written and verified.${
      unread && `\n\nNO REPORT for ${unread}: read that code yourself.`
    }${defectList(defects)}`,
  )
  if (done !== null) return []
  return [{ path: relative(tree.paths[0]), verdict: 'FAIL', reason: `writer ${tree.slug} stopped` }]
}

async function finish(defects) {
  const root = await node(
    'root-writer',
    'Root and verify',
    'unspecified-high',
    `First invoke the Skill tool with \`oh-my-claude:init-deep\`. You are its root-writer node, not the main session.

TASK: Write the root AGENTS.md of ${repo} per the Root AGENTS.md template and the File Writing Rule, 50-150 lines.
SCOPE: read ONLY .oh-my-claude/init-deep/digests/* plus the existing root AGENTS.md, never the chunk reports.
Write only the root AGENTS.md. Paths are relative to ${repo}.
STOP WHEN: the root file is written and within its line limits.${defectList(defects)}`,
  )
  const answer = await node(
    'verify',
    'Root and verify',
    'quick',
    `TASK: Check the AGENTS.md files of ${repo}: the root file and every path that a file in
.oh-my-claude/init-deep/digests/ declares. Change nothing. Paths are relative to ${repo}.
Checks: every digest-declared path exists; root is 50-150 lines; subdirectory files 30-80
(count with \`wc -l\`); no child repeats a parent section block.
DELIVERABLE: one entry per file, PASS, or FAIL with the reason.`,
    VERDICTS,
  )
  const files = (answer?.files ?? []).map((file) => ({ ...file, path: relative(file.path) }))
  return [
    ...(root === null ? [{ path: 'AGENTS.md', verdict: 'FAIL', reason: 'root-writer stopped' }] : []),
    ...(files.length > 0 ? files : [{ path: 'AGENTS.md', verdict: 'FAIL', reason: 'verify gave no verdict' }]),
  ]
}

const owner = (path) =>
  path === 'AGENTS.md' ? undefined : subtrees.find((tree) => tree.paths.some((dir) => inside(path, relative(dir))))

let files = []
let failed = []
for (let round = 0; round === 0 || (round <= REPAIR_ROUNDS && failed.length > 0); round++) {
  if (round > 0) log(`repair ${round} of ${REPAIR_ROUNDS}: ${failed.map(({ path }) => path).join(', ')}`)
  const defects = (tree) => failed.filter(({ path }) => owner(path) === tree)
  const writers = subtrees.filter((tree) => round === 0 || defects(tree).length > 0)
  const stopped = await parallel(writers.map((tree) => () => write(tree, defects(tree))))
  files = [...stopped.flat(), ...(await finish(defects(undefined)))]
  failed = files.filter(({ verdict }) => verdict === 'FAIL')
}
return {
  verify: files.map(({ path, verdict, reason }) => (verdict === 'PASS' ? `PASS ${path}` : `FAIL ${path}: ${reason}`)),
}
