import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { createClient, surface } from '../plugins/oh-my-claude/skills/github/scripts/github.mjs'

const program = join(import.meta.dirname, '../plugins/oh-my-claude/skills/github/scripts/github.mjs')
const sha = 'a'.repeat(40)
let home

const fakeFetch = `
import { appendFileSync } from 'node:fs'
globalThis.fetch = async (url, { method, headers = {}, body }) => {
  const sent = body instanceof Uint8Array ? Buffer.from(body).toString() : body && JSON.parse(body)
  const line = [method, url.replace('https://api.github.com/', ''), sent?.query ? sent.variables : sent]
  const call = { line, type: headers['content-type'], auth: headers.authorization }
  appendFileSync(process.env.CALLS, JSON.stringify(call) + '\\n')
  for (const [pattern, reply, status = 200] of JSON.parse(process.env.REPLIES))
    if (new RegExp(pattern).test(method + ' ' + line[1])) return new Response(JSON.stringify(reply), { status })
  return Response.json({})
}`

before(() => {
  home = mkdtempSync(join(tmpdir(), 'github-'))
  for (const [name, answer] of [
    ['gh', 'test-token'],
    ['git', 'git@github.com:acme/widgets.git'],
  ]) {
    writeFileSync(join(home, name), `#!/bin/sh\nprintf '%s\\n' "${name} $*" >> "$COMMANDS"\necho '${answer}'\n`)
    chmodSync(join(home, name), 0o755)
  }
})
after(() => rmSync(home, { recursive: true, force: true }))

/** Runs the program with only the fake `gh` and `git` on PATH. `replies` are [pattern, body, status]. */
const github = (args, { replies = [], stdin = '' } = {}) =>
  new Promise((resolve) => {
    const files = {
      CALLS: join(home, `calls-${crypto.randomUUID()}`),
      COMMANDS: join(home, `commands-${crypto.randomUUID()}`),
    }
    for (const path of Object.values(files)) writeFileSync(path, '')
    const child = spawn(
      process.execPath,
      ['--import', `data:text/javascript,${encodeURIComponent(fakeFetch)}`, program, ...args],
      {
        env: { PATH: home, HOME: home, REPLIES: JSON.stringify(replies), ...files },
      },
    )
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (text) => (stdout += text))
    child.stderr.on('data', (text) => (stderr += text))
    child.stdin.end(stdin)
    child.on('close', (code) => {
      const requests = readFileSync(files.CALLS, 'utf8').split('\n').filter(Boolean).map(JSON.parse)
      const commands = readFileSync(files.COMMANDS, 'utf8').split('\n').filter(Boolean)
      resolve({ code, stdout, stderr, requests, calls: requests.map(({ line }) => line), commands })
    })
  })

const repo = 'repos/acme/widgets'
/** A command of every group with the first request that upstream's own program sends for it. */
const firstRequest = {
  'pr comment --number 5 --body hi': ['POST', `${repo}/issues/5/comments`, { body: 'hi' }],
  'issue create --title T --labels bug': [
    'POST',
    `${repo}/issues`,
    { title: 'T', body: '', labels: ['bug'], assignees: [] },
  ],
  'run rerun --run-id 9 --failed': ['POST', `${repo}/actions/runs/9/rerun-failed-jobs`],
  'commit status --ref main': ['GET', `${repo}/commits/main/status?per_page=100`],
  'check annotations --check-run-id 3 --limit 5': ['GET', `${repo}/check-runs/3/annotations?per_page=6`],
  'workflow disable --workflow ci.yml': ['GET', `${repo}/actions/workflows/ci.yml`],
  'cache delete --id 4': ['DELETE', `${repo}/actions/caches/4`],
  [`branch create --name b --from ${sha}`]: ['POST', `${repo}/git/refs`, { ref: 'refs/heads/b', sha }],
  'tag delete --name v1 --confirm v1': ['DELETE', `${repo}/git/refs/tags/v1`],
  'comment delete --id 7': ['DELETE', `${repo}/issues/comments/7`],
  'repo edit --description d --no-enable-wiki': ['PATCH', repo, { description: 'd', has_wiki: false }],
  'ruleset edit --id 4 --enforcement disabled': ['PUT', `${repo}/rulesets/4`, { enforcement: 'disabled' }],
  'branch-protection view --branch main': ['GET', `${repo}/branches/main/protection`],
  'release notes --tag v2 --previous-tag v1': [
    'POST',
    `${repo}/releases/generate-notes`,
    { tag_name: 'v2', previous_tag_name: 'v1' },
  ],
  'label create --name x --color ededed': ['POST', `${repo}/labels`, { name: 'x', color: 'ededed' }],
  'secret delete --name S': ['DELETE', `${repo}/actions/secrets/S`],
  'variable set --name V --value 1': ['PATCH', `${repo}/actions/variables/V`, { name: 'V', value: '1' }],
  'gist view --id abc': ['GET', 'gists/abc'],
  'project view --owner acme --number 1': ['POST', 'graphql', { number: 1, login: 'acme' }],
  'discussion categories': ['POST', 'graphql', { owner: 'acme', name: 'widgets' }],
  'milestone create --title M': ['POST', `${repo}/milestones`, { title: 'M' }],
  'codespace stop --name c': ['POST', 'user/codespaces/c/stop'],
  'attestation list --digest sha256:ab': ['GET', `${repo}/attestations/sha256%3Aab?per_page=31`],
  'ssh-key delete --id 1': ['DELETE', 'user/keys/1'],
  'gpg-key delete --id 1': ['DELETE', 'user/gpg_keys/1'],
  'search issues --query q --type pr': ['GET', 'search/issues?q=q+is%3Apr&sort=updated&order=desc&per_page=30'],
  status: ['GET', 'user'],
  'org members --org acme --role admin': ['GET', 'orgs/acme/members?role=admin&per_page=100'],
  'auth status': ['GET', 'user'],
  'api rest --method PUT --path x/y --body {"a":1}': ['PUT', 'x/y', { a: 1 }],
  'notification done --thread 5': ['DELETE', 'notifications/threads/5'],
  'alert update --kind dependabot --number 2 --state dismissed --reason tolerable_risk': [
    'PATCH',
    `${repo}/dependabot/alerts/2`,
    { state: 'dismissed', dismissed_reason: 'tolerable_risk' },
  ],
  'deployment review --run-id 9 --environment-ids 1 --state approved --comment ok': [
    'POST',
    `${repo}/actions/runs/9/pending_deployments`,
    { environment_ids: [1], state: 'approved', comment: 'ok' },
  ],
  'webhook ping --repo acme/widgets --id 3': ['POST', `${repo}/hooks/3/pings`],
  'user view --login octo': ['GET', 'users/octo'],
}

test('every command group sends the request upstream sends', async () => {
  const groups = Object.keys(firstRequest).map((command) => command.split(' ')[0])
  const { stdout } = await github(['--help'])
  const listed = [...stdout.matchAll(/^ {2}([a-z-]+) /gm)].map(([, name]) => name).filter((name) => name !== 'mcp')
  assert.deepEqual(groups.sort(), listed.sort())
  await Promise.all(
    Object.entries(firstRequest).map(async ([command, [method, path, body = null]]) => {
      const { calls } = await github(command.split(' '))
      assert.deepEqual(calls[0], [method, path, body], command)
    }),
  )
})

test('the token comes from gh, the repository from git, and the token is never printed', async () => {
  const { requests, commands, stdout } = await github(['issue', 'list', '--limit', '1'], { replies: [['GET', []]] })
  assert.deepEqual(commands.sort(), ['gh auth token --hostname github.com', 'git remote get-url origin'])
  assert.equal(requests[0].auth, 'Bearer test-token')
  assert.equal(JSON.parse(stdout).repo, 'acme/widgets')
  const echoed = await github(['api', 'rest', '--path', 'user'], { replies: [['GET', { note: 'has test-token' }]] })
  assert.deepEqual(JSON.parse(echoed.stdout), { note: 'has [redacted]' })
})

test('failures keep their kind and their exit code', async () => {
  const guard = [
    ['GET .*/variables/', { message: 'Not Found' }, 404],
    ['GET .*/pulls/5$', { head: { sha } }],
    ['GET .*/status$', { state: 'success', statuses: [] }],
    ['GET repos/acme/widgets$', { default_branch: 'main', allow_squash_merge: true }],
    ['PUT .*/merge$', { message: 'Head branch was modified' }, 409],
  ]
  const cases = [
    ['pr view', [], 2, 'usage'],
    ['pr views', [], 2, 'usage'],
    ['workflow view --workflow ci.yml', [['GET', { message: 'Not Found' }, 404]], 1, 'not_found'],
    ['repo view', [['GET|POST', { message: 'Forbidden' }, 403]], 1, 'forbidden'],
    [`pr merge --number 5 --match-head-sha ${sha}`, guard, 1, 'conflict'],
  ]
  for (const [command, replies, code, kind] of cases) {
    const result = await github(command.split(' '), { replies })
    assert.deepEqual([result.code, result.stderr.split(': ')[1]], [code, kind], `${command}\n${result.stderr}`)
  }
})

test('the exit code of a wait follows its verdict', async () => {
  const rollup = (nodes) => ({
    data: {
      repository: {
        pullRequest: {
          headRefOid: sha,
          baseRefName: null,
          commits: {
            nodes: [{ commit: { statusCheckRollup: { state: 'PENDING', contexts: { pageInfo: {}, nodes } } } }],
          },
        },
      },
    },
  })
  const check = (conclusion) => ({
    __typename: 'CheckRun',
    name: 'test',
    status: conclusion ? 'COMPLETED' : 'IN_PROGRESS',
    conclusion,
  })
  const cases = [
    [[check('SUCCESS')], sha, 'pass', 0],
    [[check('FAILURE')], sha, 'fail', 1],
    [[check(null)], sha, 'timeout', 8],
    [[], sha, 'no_checks', 1],
    [[check('SUCCESS')], 'b'.repeat(40), 'head_moved', 1],
  ]
  for (const [nodes, head, verdict, code] of cases) {
    const command = `pr wait --number 5 --head-sha ${head} --grace-seconds 0 --timeout-minutes 0`
    const result = await github(command.split(' '), { replies: [['graphql', rollup(nodes)]] })
    assert.deepEqual([JSON.parse(result.stdout).verdict, result.code], [verdict, code])
  }
})

test('a secret is read from standard input, sealed, and refused as a flag', async () => {
  const key = Buffer.from('09'.padEnd(64, '0'), 'hex').toString('base64')
  const replies = [['GET .*/public-key$', { key, key_id: 'k1' }]]
  const set = await github(['secret', 'set', '--input', '-'], {
    replies,
    stdin: JSON.stringify({ name: 'S', value: 'hunter2' }),
  })
  assert.equal(set.code, 0, set.stderr)
  const [method, path, body] = set.calls.at(-1)
  assert.deepEqual([method, path, body.key_id], ['PUT', `${repo}/actions/secrets/S`, 'k1'])
  // A sealed box adds a 32 byte key and a 16 byte tag.
  assert.equal(Buffer.from(body.encrypted_value, 'base64').length, 'hunter2'.length + 48)
  assert.doesNotMatch(JSON.stringify(set), /hunter2/)

  const flag = await github(['secret', 'set', '--name', 'S', '--value', 'hunter2'])
  assert.deepEqual([flag.code, flag.calls], [2, []])
})

test('release files go up with their type and come down by pattern', async () => {
  const path = join(home, 'app.zip')
  writeFileSync(path, 'zipped')
  const release = {
    id: 1,
    tag_name: 'v1',
    upload_url: 'https://uploads.github.com/repos/acme/widgets/releases/1/assets{?name,label}',
    assets: [
      { id: 7, name: 'app.tar.gz', size: 1 },
      { id: 8, name: 'app.exe', size: 1 },
    ],
  }
  const replies = [
    ['GET .*/releases/tags/v1$', release],
    ['POST', { name: 'app.zip' }],
  ]
  const up = await github(['release', 'upload', '--tag', 'v1', '--files', JSON.stringify({ path })], { replies })
  assert.equal(up.code, 0, up.stderr)
  assert.deepEqual([up.requests.at(-1).type, up.calls.at(-1)[2]], ['application/zip', 'zipped'])

  const down = await github(['release', 'download', '--tag', 'v1', '--patterns', '*.{gz,zip}', '--dir', home], {
    replies,
  })
  assert.equal(down.code, 0, down.stderr)
  assert.deepEqual(down.calls.at(-1).slice(0, 2), ['GET', `${repo}/releases/assets/7`])
  assert.deepEqual(readFileSync(join(home, 'app.tar.gz'), 'utf8'), '{}')
})

test('mcp serves the same operations over standard input and output', async () => {
  const ask = (id, method, params) => `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
  const { stdout } = await github(['mcp', '--read-only', '--only', 'pr_*'], {
    stdin:
      ask(1, 'initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 't', version: '1' },
      }) + ask(2, 'tools/list'),
  })
  const names = JSON.parse(stdout.trim().split('\n')[1]).result.tools.map(({ name }) => name)
  assert.ok(names.includes('pr_view') && !names.includes('pr_merge') && !names.includes('issue_view'), names.join())
})

test('a script can import the typed client from the same file', async () => {
  const seen = []
  const client = createClient({
    token: async () => 'from-a-vault',
    fetch: async (url, { headers }) => {
      seen.push([url, headers.authorization])
      return Response.json({ id: 1 })
    },
  })
  assert.deepEqual(await client.api.rest({ path: 'user' }), { id: 1 })
  assert.deepEqual(seen, [['https://api.github.com/user', 'Bearer from-a-vault']])
  await assert.rejects(client.pr.view({ number: 'five' }), { kind: 'usage' })
})

test('every command the skill names exists and takes the flags it is shown with', () => {
  const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
  const at = (ops, word) => Object.entries(ops).find(([name]) => kebab(name) === word)?.[1]
  const problems = []
  let checked = 0
  for (const file of globSync(join(program, '../../**/*.md'))) {
    const text = readFileSync(file, 'utf8')
      .replaceAll('\\\n', ' ')
      .replace(/^\*\*No operation, by design:.*$/m, '')
    // In prose a command is a code span of its own, in an example it follows the program's name.
    for (const [, span, line] of text.matchAll(/`([^`\n]+)`|\bgithub(?:\.mjs")? ([a-z][^\n|]*)/g)) {
      const words = (span ?? line).split(/\s+/)
      let op = at(surface.ops, words.shift())
      while (op && !op.invoke && /^[a-z][a-z-]*$/.test(words[0] ?? '')) op = at(op, words.shift()) ?? null
      if (op === null) problems.push(`${file}: no command ${span ?? line}`)
      if (!op?.invoke) continue
      checked += 1
      const inputs = Object.keys(op.input.json.properties ?? {}).map(kebab)
      for (const [, flag] of words.join(' ').matchAll(/(?:^| )--([a-z-]+)/g))
        if (![...inputs, 'json', 'input', 'pick', 'help'].includes(flag.replace(/^no-|-file$/g, '')))
          problems.push(`${file}: no --${flag} in ${span ?? line}`)
    }
  }
  assert.deepEqual(problems, [])
  assert.ok(checked > 200, String(checked))
})
