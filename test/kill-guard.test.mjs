// The part of the kill guard that runs in the shell. No program is ever really signalled by name here: `pkill` and
// `killall` on PATH are fakes that write their arguments down, the folders of the real ones are not on PATH, and each
// script stops when the fakes are not what it would find. `kill` gets nothing but the number of a `sleep` of the test.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, test } from 'node:test'

const plugin = join(import.meta.dirname, '../plugins/oh-my-claude')
const guard = join(plugin, 'scripts/kill-guard')
const TAG = '[oh-my-claude:kill-guard]'

const root = mkdtempSync(join(tmpdir(), 'omc-kill-guard-'))
const log = join(root, 'log')
const [fakes, tools] = [join(root, 'fakes'), join(root, 'tools')]
mkdirSync(fakes)
mkdirSync(tools)
for (const name of ['kill', 'pkill', 'killall']) {
  writeFileSync(join(fakes, name), `#!/bin/sh\nprintf '%s' ${name} >> '${log}'; printf ' [%s]' "$@" >> '${log}'\n`)
  chmodSync(join(fakes, name), 0o755)
}
const lookUp = (name) => ['/bin', '/usr/bin'].map((folder) => join(folder, name)).find((path) => existsSync(path))
for (const name of ['sh', 'bash', 'sleep', 'ps', 'pgrep', 'xargs', 'echo'])
  if (lookUp(name)) symlinkSync(lookUp(name), join(tools, name))

const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`

const sleeps = []
/** A process of the test's own, which it ends itself when no shell did. */
function sleeper() {
  const child = spawn('sleep', ['60'], { stdio: 'ignore' })
  sleeps.push(child)
  return child
}
after(() => {
  for (const child of sleeps) child.kill()
  rmSync(root, { recursive: true, force: true })
})

/** Runs a script as Claude Code does, as an argument of `eval` with more to do after it, and with this test as the agent. */
function run(shell, script, env = {}) {
  rmSync(log, { force: true })
  const checked = `[ "$(command -v pkill) $(command -v killall)" = '${fakes}/pkill ${fakes}/killall' ] || exit 99
. '${guard}/env.sh'
eval ${quote(script)}; exit $?`
  const { status, stdout, stderr } = spawnSync(shell, [...(shell.endsWith('zsh') ? ['-f'] : []), '-c', checked], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 20_000,
    env: {
      HOME: root,
      PATH: `${fakes}:${tools}`,
      CLAUDE_PID: String(process.pid),
      OH_MY_CLAUDE_KILL_GUARD: guard,
      OH_MY_CLAUDE_KILL_GUARD_NODE: process.execPath,
      OH_MY_CLAUDE_KILL_GUARD_PROTECTED: `1,${process.pid}`,
      ...env,
    },
  })
  assert.notEqual(status, 99, 'the fakes are not first on PATH')
  return { status, stdout, stderr, ran: existsSync(log) ? readFileSync(log, 'utf8') : '' }
}

for (const shell of ['/bin/zsh', '/usr/bin/zsh', '/bin/bash'].filter((path) => existsSync(path)))
  describe(shell, () => {
    test('a name is judged once the shell knows it', () => {
      const broad = run(shell, `NAME='a||b'; pkill -f "$NAME"`)
      assert.equal(broad.status, 126)
      assert.match(broad.stderr, /refused \(R1 BROAD_PATTERN\): the pattern "a\|\|b" has an empty alternative/)
      assert.equal(broad.ran, '')
      const narrow = run(shell, `NAME=no-such-process-here; pkill -x "$NAME"; killall -9 "$NAME"`)
      assert.deepEqual([narrow.status, narrow.stderr], [0, ''])
      assert.equal(narrow.ran, 'pkill [-x] [no-such-process-here]killall [-9] [no-such-process-here]')
    })

    test('the name of its own shell stands for the shells of every session', () => {
      for (const command of ['killall "${0##*/}"', 'pkill -x "${0##*/}"']) {
        const { status, stderr, ran } = run(shell, command)
        assert.deepEqual([status, ran], [126, ''], command)
        assert.match(stderr, /it matches \d+ \w+ \(the shell that runs this command\), so it would end the shells of other/)
      }
    })

    test('a program or a script below it is judged too', () => {
      for (const command of [`echo 'a||b' | xargs pkill -f`, `sh -c 'pkill -f "$1"' sh '.*'`, `bash -c 'killall "$1"' bash ''`]) {
        const { status, stderr, ran } = run(shell, command)
        assert.ok(status > 0, command)
        assert.match(stderr, /refused \(R1 BROAD_PATTERN\)/)
        assert.equal(ran, '')
      }
    })

    test('it comes first on PATH, wherever an outer shell or a login file left it', () => {
      for (const [path, rest] of [
        [`${fakes}:${guard}:${tools}`, `${fakes}:${tools}`],
        [`${fakes}::${tools}:${guard}:${guard}`, `${fakes}::${tools}`],
      ]) {
        const { stdout, stderr, ran } = run(shell, 'echo "$PATH"; pkill -f ".*"; echo "$?"', { PATH: path })
        assert.equal(stdout, `${guard}:${rest}\n126\n`)
        assert.match(stderr, /refused \(R1 BROAD_PATTERN\)/)
        assert.equal(ran, '')
      }
      // Login files may put the real programs first, so this only looks the name up.
      const looked = run(shell, `bash -lc 'command -v pkill'`, { PATH: `${fakes}:${tools}` })
      assert.equal(looked.stdout.trim().split('\n').at(-1), `${guard}/pkill`)
    })

    test('a program finds the next one of its name, also with a second guard on PATH', () => {
      const other = join(root, 'other-version')
      cpSync(guard, other, { recursive: true })
      // `exec`, so that programs which call each other without end stop with this shell.
      const script = `PATH='${guard}:${other}:${tools}:${guard}:${other}:${fakes}'; exec pkill -x nothing`
      const { status, ran } = run(shell, script, { OH_MY_CLAUDE_KILL_GUARD_NODE: '' })
      assert.deepEqual([status, ran], [0, 'pkill [-x] [nothing]'])
    })

    test('an ordinary kill of its own child works, and asks nobody', () => {
      const script = `set -eu; sleep 60 & pid=$!; kill -TERM "$pid"; code=0; wait "$pid" || code=$?; echo "$code"`
      const { status, stdout, stderr } = run(shell, script, { OH_MY_CLAUDE_KILL_GUARD_NODE: '/no/such/node' })
      assert.deepEqual([status, stdout.trim(), stderr.includes(TAG)], [0, '143', false])
    })

    test('a protected process is refused, with and without Node', () => {
      const { pid } = sleeper()
      // The sleep plays the agent, so a guard that fails ends only the sleep.
      const env = { CLAUDE_PID: String(pid), OH_MY_CLAUDE_KILL_GUARD_PROTECTED: `1,${pid}` }
      const script = `kill ${pid}; echo "$?"; kill -0 ${pid} && echo alive`
      const judged = run(shell, script, env)
      assert.equal(judged.stdout, '126\nalive\n')
      assert.ok(judged.stderr.startsWith(`${TAG} refused (R2 PROTECTED_TARGET): it would signal ${pid} (the agent itself).`))
      const alone = run(shell, `kill ${pid}; echo "$?"`, { ...env, OH_MY_CLAUDE_KILL_GUARD_NODE: '' })
      assert.equal(alone.stdout, '126\n')
      assert.ok(alone.stderr.startsWith(`${TAG} refused (R2 PROTECTED_TARGET): it names a pid the host marked protected`))
    })

    test('without a working judge a kill by name runs, and says so', () => {
      for (const node of ['', '/no/such/node']) {
        const { status, stderr, ran } = run(shell, 'pkill -x nothing', { OH_MY_CLAUDE_KILL_GUARD_NODE: node })
        assert.deepEqual([status, ran], [0, 'pkill [-x] [nothing]'])
        assert.match(stderr, /so this runs unjudged: pkill\n$/)
      }
    })

    test("the person's own BASH_ENV still reaches bash scripts, once", () => {
      const own = join(root, 'bash-env')
      writeFileSync(own, 'loaded="${loaded-}x"\n')
      const { stdout } = run(shell, `. '${guard}/env.sh'; bash -c 'echo "$loaded $(type -t kill)"'`, { BASH_ENV: own })
      assert.equal(stdout, 'x function\n')
    })

    test('the line of the SessionStart hook loads it, twice as well as once, and does nothing when it is off', () => {
      const { command } = JSON.parse(readFileSync(join(plugin, 'hooks/hooks.json'), 'utf8')).hooks.SessionStart[0].hooks[0]
      const file = join(root, 'env-file')
      writeFileSync(file, 'export THEIRS=kept\n')
      const start = (env) => spawnSync('/bin/sh', ['-c', command], { env: { ...env, CLAUDE_ENV_FILE: file }, encoding: 'utf8' })
      assert.deepEqual([start({}).stderr, start({}).status, start({ OS: 'Windows_NT' }).status], ['', 0, 0])
      const lines = readFileSync(file, 'utf8')
      assert.equal(lines.trim().split('\n').length, 3)
      const show = `set -eu\n${lines}: && eval 'echo "$THEIRS $PATH"; type kill'`
      const shown = (env) => spawnSync(shell, ['-c', show], { env: { PATH: `${fakes}:${tools}`, ...env }, encoding: 'utf8' })
      const on = { OH_MY_CLAUDE_KILL_GUARD: guard }
      assert.match(shown(on).stdout, new RegExp(`^kept ${guard}:${fakes}:${tools}\nkill is a (shell )?function`))
      for (const off of [{}, { OH_MY_CLAUDE_KILL_GUARD: '/no/such/folder' }, { ...on, SANDBOX_RUNTIME: '1' }]) {
        const { stdout, stderr } = shown(off)
        assert.match(stdout, new RegExp(`^kept ${fakes}:${tools}\nkill is a shell builtin`))
        assert.equal(stderr, '')
      }
    })
  })

test('the judge program decides about every form of kill and signals nothing', () => {
  const judge = (argv, env = { CLAUDE_PID: String(process.pid) }) =>
    spawnSync(process.execPath, [join(guard, 'check.mjs'), ...argv], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } })
  const refused = {
    '-9 -1': 'R3 ALL_PROCESSES',
    1: 'R2 PROTECTED_TARGET',
    [process.pid]: 'R2 PROTECTED_TARGET',
    [`-TERM ${process.ppid}`]: 'R2 PROTECTED_TARGET',
  }
  for (const [args, rule] of Object.entries(refused)) {
    const { status, stderr } = judge(['99999', 'kill', ...args.split(' ')])
    assert.equal(status, 126, args)
    assert.ok(stderr.startsWith(`${TAG} refused (${rule})`), stderr)
  }
  for (const args of [['kill', '%1'], ['kill', '-l'], ['kill', '-0', '1'], ['killall', 'no-such-process-here']])
    assert.equal(judge(['99999', ...args]).status, 0, args.join(' '))
  assert.equal(judge(['99999', 'kill', '%1'], {}).status, 3)
  assert.equal(judge([]).stdout.trim(), process.execPath)
})

test('the name of a process is whole when it holds spaces', async () => {
  const { createProcessView } = await import(join(guard, 'processes.mjs'))
  const stdout = `
  937     1   937      0   501 T3 Code (Beta)   /Applications/T3 Code (Beta).app/Contents/MacOS/T3 Code (Beta)
  960   937   937      0   501 T3 Code (Beta) H /Applications/T3 Code (Beta).app/Contents/MacOS/Helper --type=x
   10     1    10     10   501 My App (Beta) x /tmp/My App (Beta) x 5
   11     1    11     11     0 kworker/u16:0-events [kworker/u16:0-events]`
  const { rows } = createProcessView('darwin', () => ({ status: 0, stdout }))
  assert.deepEqual(
    rows.map(({ comm }) => comm),
    ['T3 Code (Beta)', 'T3 Code (Beta) H', 'My App (Beta) x', 'u16:0-events'],
  )
})

// On Linux the judge reads /proc.
test('a list of the processes that comes too late lets no name through', { skip: process.platform === 'linux' }, () => {
  const slow = join(root, 'slow')
  mkdirSync(slow)
  writeFileSync(join(slow, 'ps'), '#!/bin/sh\nexec /bin/sleep 30\n')
  chmodSync(join(slow, 'ps'), 0o755)
  const judge = (...argv) =>
    spawnSync(process.execPath, [join(guard, 'check.mjs'), '99999', ...argv], {
      encoding: 'utf8',
      env: { PATH: slow, CLAUDE_PID: String(process.pid) },
    })
  const named = judge('killall', 'no-such-process-here')
  assert.equal(named.status, 126)
  assert.match(named.stderr, /refused \(R5 UNKNOWN\): the process table cannot be read, so what it selects/)
  // decide.sh knows the protected numbers and has the last word on them.
  assert.equal(judge('kill', '99998').status, 3)
})

test('what the shell says by itself is what the judge says', async () => {
  const { judgeArgv, refuse } = await import(join(guard, 'judge.mjs'))
  const context = { platform: 'linux', agentPid: 500, vantage: { kind: 'fresh-session' }, shell: 'argv', view: () => undefined }
  const evidence = "it names a pid the host marked protected, and the kill guard's judge could not check it"
  // The function only answers, so it may be asked about -1.
  const say = (target) =>
    spawnSync('/bin/sh', ['-c', `. '${guard}/decide.sh'; __omc_kill_guard 9 kill ${target}`], {
      encoding: 'utf8',
      env: { OH_MY_CLAUDE_KILL_GUARD_PROTECTED: '500' },
    }).stderr
  assert.equal(say('-9 -1'), `${judgeArgv(['kill', '-9', '-1'], context).message}\n`)
  assert.equal(say('500'), `${refuse('R2', evidence).message}\n`)
})
