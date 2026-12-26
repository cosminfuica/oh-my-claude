import type { On } from 'claude-code'
import { describe, type Engine, expect, test } from 'claude-code/testing'
import { resolveConfig } from '../hooks/config'
import { withoutDisabledSkills } from '../hooks/guards'
import { project } from './project'

const NODE = '/opt/node/bin/node'
const PROCESSES = `
  1 0 1 0 0 launchd          /sbin/launchd
  200 1 200 200 501 systemd          /usr/lib/systemd/systemd --user
  300 1 300 300 501 T3 Code (Beta)   /Applications/T3 Code (Beta).app/Contents/MacOS/T3 Code (Beta)
  350 300 300 300 501 T3 Code (Beta) H /Applications/T3 Code (Beta).app/Contents/MacOS/T3 Code (Beta) Helper --type=x
  400 350 400 400 501 zsh              -zsh
  500 400 500 400 501 claude           claude --resume
  900 500 900 900 501 node             node server.js
  910 1 910 910 501 node             node server.js`
const OWN_SETTINGS = '/home/me/.claude/oh-my-claude/settings.jsonc'
const HOOK_FILE = '/home/me/.claude/session-env/s1/sessionstart-hook-0.sh'
const HOOK_LINE = '[ ! -r "${OH_MY_CLAUDE_KILL_GUARD-}/env.sh" ] || . "$OH_MY_CLAUDE_KILL_GUARD/env.sh"\n'

/**
 * An agent with pid 500 and a `pgrep` that finds `matches`, in a session whose SessionStart hook ran. Nothing here is a
 * real process.
 */
function machine(on: On, system: string, matches: number[] = [], node = NODE) {
  const world = project(on, { [HOOK_FILE]: HOOK_LINE })
  on('session.id', () => ({ value: 's1' }))
  const env: Record<string, string | undefined> = {}
  on('env.set', (_, e) => {
    env[e.name] = e.value
    return { value: {} }
  })
  world.run = ([program]) => {
    if (program === 'pgrep') return matches.length > 0 ? matches.join('\n') : { exitCode: 1 }
    if (program === 'node') return node === '' ? { deny: 'ENOENT' } : `${node}\n`
    return `500 ${system}${PROCESSES}\n`
  }
  return { world, env, searches: () => world.calls.filter(([program]) => program === 'pgrep') }
}

const denied = async ($: Engine, command: string): Promise<string | undefined> =>
  (await $.tool.call({ tool: 'Bash', command, description: 'x' })).deny

describe('kill guard', () => {
  test('refuses a kill of everything, of the agent and of what it runs under', async ($, on) => {
    machine(on, 'Darwin')
    const verdicts: Record<string, string> = {
      'kill -9 -1': 'refused (R3 ALL_PROCESSES): a target of `-1` signals every process you may signal. Name the pid. To allow',
      'kill -9 1': 'refused (R2 PROTECTED_TARGET): it would signal 1 (pid 1). Signal only what you mean:',
      'cd /x; sudo kill 500 || true': 'it would signal 500 (the agent itself)',
      "bash -c 'kill -TERM 400'": "it would signal 400 (the agent's parent)",
      'x=$(kill 300)': 'it would signal 300 T3 Code (Beta) (an ancestor of the agent)',
      'kill 350': 'it would signal 350 T3 Code (Beta) H (an ancestor of the agent)',
      'kill -- -500': 'refused (R4 GROUP): process group 500 holds 500 claude (the agent itself)',
      'pkill -f ".*"': 'the pattern ".*" can match the empty string, so it matches every process.',
      'pkill n': 'Match the exact name instead: `pkill -x n`.',
      "pkill -f 'a||b'": 'the pattern "a||b" has an empty alternative, which matches every process',
      'pgrep -f . | xargs kill': 'the pattern "." has a match with 0 literal characters',
      pkill: 'refused (R3 ALL_PROCESSES): `pkill` with no name and no selector signals every process it can.',
      'pkill --frobnicate vite': 'refused (R5 UNKNOWN): `pkill` option --frobnicate is not one the guard can resolve.',
      'sudo --user root kill -9 1': 'it would signal 1 (pid 1)',
      'cat <<EOF\n$(env kill 1)\nEOF': 'it would signal 1 (pid 1)',
      "env -S 'kill -9 -1'": 'refused (R3 ALL_PROCESSES)',
      '/usr/bin/pkill -f "$P"': '`/usr/bin/pkill` gets a dynamic pattern that is only known when it runs, and nothing judges it then',
      'sudo kill -- -$G': '(a wrapper resets PATH). Write the value out literally.',
      'kill -9 $PPID': 'it would signal 500 (the agent itself)',
      'kill -- "-${PPID}"': 'process group 500 holds 500 claude (the agent itself)',
      'sh -c "kill -9 $PPID"': 'it would signal 500 (the agent itself)',
      'builtin kill -9 $PPID': 'it would signal 500 (the agent itself)',
      // The judge cannot read these lines as a whole.
      'case x in a) sudo pkill -f .;; esac': 'the pattern "." has a match with 0 literal characters',
      'stop() { /usr/bin/pkill -f "$1"; }; stop x': '(the command is named by path). Write the value out literally.',
      'f() { sudo kill -9 1; }; f': 'it would signal 1 (pid 1)',
      '$CMD; kill -9 500': 'it would signal 500 (the agent itself)',
    }
    for (const [command, verdict] of Object.entries(verdicts)) {
      const deny = await denied($, command)
      expect(deny, command).toContain(verdict)
      expect(deny).toContain('[oh-my-claude:kill-guard] ')
      expect(deny).toContain('add "kill-guard" to "disabled_components" in ~/.claude/oh-my-claude/settings.jsonc.')
    }
  })

  test('lets narrow kills and mere mentions pass', async ($, on) => {
    machine(on, 'Darwin', [900])
    for (const command of [
      'kill 900',
      'kill -0 500',
      'kill -1 910',
      'kill -l',
      'kill %1',
      'echo "kill -1"',
      'echo hi # kill -1',
      "cat <<'EOF'\nkill -1\nEOF",
      "git commit -m \"$(cat <<'EOF'\nIt's (not) a kill -1\nkill -1\nEOF\n)\"",
      'pkill -x node',
      "pkill -f 'vite|webpack'",
      'npm run kill',
      'command -v pkill >/dev/null 2>&1 && echo yes',
      'if command -v killall >/dev/null; then echo a; fi',
      'kill 900; pgrep -fl .',
    ])
      expect(await denied($, command), command).toBe(undefined)
  })

  test('looks at a pgrep that feeds a kill, because its numbers tell nobody what they are', async ($, on) => {
    machine(on, 'Darwin', [900])
    const verdicts: Record<string, string> = {
      'kill -9 $(pgrep -f .)': 'the pattern "." has a match with 0 literal characters',
      'kill -9 `pgrep -f .`': 'R1 BROAD_PATTERN',
      'for p in $(pgrep -f .); do kill -9 $p; done': 'R1 BROAD_PATTERN',
      'while read p; do kill $p; done < <(pgrep -f .)': 'R1 BROAD_PATTERN',
      "sh -c 'kill -9 $(pgrep -f .)'": 'R1 BROAD_PATTERN',
      'kill $(pgrep -x "$(basename $SHELL)")': 'a dynamic pattern is only known when the command runs, and nothing judges it',
      'pgrep -f "$NAME" | xargs kill -9': 'Write the value out literally.',
      'pids=$(pgrep -u "$USER"); kill $pids': 'Write the value out literally.',
      'kill $(pgrep -x zsh)': 'refused (R2 PROTECTED_TARGET): it finds the shells of other sessions too.',
    }
    for (const [command, verdict] of Object.entries(verdicts)) expect(await denied($, command), command).toContain(verdict)
    for (const command of ['kill $(pgrep -f vite)', 'kill $(pgrep -P $PID)', 'kill "$PID"; pgrep -f "$NAME" || echo gone'])
      expect(await denied($, command), command).toBe(undefined)
  })

  // The shell judges these once it knows the value: test/kill-guard.test.mjs.
  const DYNAMIC_NAMES = [
    'killall "$(basename $SHELL)"',
    'pkill -f "$NAME"',
    'pkill -u "$USER"',
    'xargs pkill $FLAG',
    'kill "$PID"; killall "$(basename $SHELL)"',
    'kill $(cat pid) ; pkill -u "$USER"',
    `kill "$PID"; trap 'pkill -f "$NAME"' EXIT`,
    'case $x in a) killall "$(basename $SHELL)";; esac',
    'f() { pkill -f "$1"; }; f x',
    'function f { pkill -f "$1"; }; f x',
    'pkill -v -P $$',
  ]
  const DYNAMIC_PIDS = [
    'kill -9 $(lsof -ti:3000)',
    'kill "$PID"',
    'kill -0 $PPID',
    'kill $(pgrep -f vite)',
    'kill -- -$!',
    'kill -TERM -$PID',
    'kill -9 -- "-$PGID"',
    'set -m; npm start & pid=$!; sleep 5; kill -- -$pid',
    'pkill -P $$',
    'case $x in a) kill -- -$!; pkill -P $$;; esac',
  ]
  const OPEN = ', and nothing judges it then. Write the value out literally.'

  test('leaves what only the running shell knows to the shell', async ($, on) => {
    const { env } = machine(on, 'Darwin')
    for (const command of [...DYNAMIC_NAMES, ...DYNAMIC_PIDS])
      expect(await denied($, command), command).toBe(undefined)
    expect(env.OH_MY_CLAUDE_KILL_GUARD).toMatch(/\/scripts\/kill-guard$/)
    expect(env.OH_MY_CLAUDE_KILL_GUARD_NODE).toBe(NODE)
    expect(env.OH_MY_CLAUDE_KILL_GUARD_PROTECTED).toBe('1,500,400,350,300')
  })

  const checkWithoutShellGuard = async ($: Engine) => {
    for (const command of DYNAMIC_NAMES) expect(await denied($, command), command).toContain(OPEN)
    for (const command of DYNAMIC_PIDS) expect(await denied($, command), command).toBe(undefined)
    expect(await denied($, 'case x in a) pkill -f . ;; esac')).toContain('the pattern "." has a match with 0 literal')
  }

  test('where the real programs may be found first, a name has to be written out', async ($, on) => {
    machine(on, 'Darwin')
    for (const command of [
      "zsh -lc 'killall $NAME'",
      'zsh -l -c "killall $NAME"',
      "/bin/sh --login -c 'pkill -u $USER'",
      `bash -lic 'killall "$(basename $SHELL)"'`,
      "zsh -o pipefail -lc 'killall $NAME'",
      "zsh -o login -c 'killall $NAME'",
      'export PATH=/usr/bin:$PATH; killall "$NAME"',
      'PATH=/usr/bin killall "$NAME"',
      'source /etc/profile; killall "$NAME"',
      '. ~/.zprofile && killall "$NAME"',
      'command -p killall "$NAME"',
    ])
      expect(await denied($, command), command).toMatch(/nothing judges it then|with no name and no selector/)
    for (const command of [
      "zsh -lc 'kill $PID; pkill -P $$'",
      `zsh -c 'ls -l; killall "$NAME"'`,
      'MANPATH=/x killall "$NAME"',
      'export PATH=/usr/bin:$PATH; kill "$PID"',
    ])
      expect(await denied($, command), command).toBe(undefined)
  })

  test('without Node names have to be written out, but no child of its own', async ($, on) => {
    const { env } = machine(on, 'Darwin', [], '')
    await checkWithoutShellGuard($)
    expect(env.OH_MY_CLAUDE_KILL_GUARD).toMatch(/\/scripts\/kill-guard$/)
    expect(env.OH_MY_CLAUDE_KILL_GUARD_NODE).toBe(undefined)
  })

  test('the same holds when the plugin came into a running session, until its hook has run', async ($, on) => {
    const { world } = machine(on, 'Darwin')
    world.disk.set(HOOK_FILE, 'export THEIRS=kept\n')
    await checkWithoutShellGuard($)
    world.disk.set(HOOK_FILE, HOOK_LINE)
    expect(await denied($, DYNAMIC_NAMES[0]!)).toBe(undefined)
  })

  test('on Windows a deferred kill runs, as it does in omo', async ($, on) => {
    on('env.get', { name: 'OS' }, () => ({ value: 'Windows_NT' }))
    machine(on, 'Darwin').world.run = () => ({ deny: 'ENOENT' })
    for (const command of ['kill -- -$PID', 'pkill -f "$NAME"']) expect(await denied($, command), command).toBe(undefined)
    expect(await denied($, 'kill -9 -1')).toContain('R3 ALL_PROCESSES')
  })

  test('a program that was too slow is asked again at the next command', async ($, on) => {
    const { world, env } = machine(on, 'Darwin')
    const { run } = world
    world.run = () => ({ deny: 'still running after 5000ms' })
    expect(await denied($, 'kill -9 $PPID')).toContain('R2 PROTECTED_TARGET')
    world.run = (argv, stdin) => (argv[0] === 'node' ? { deny: 'still running after 5000ms' } : run(argv, stdin))
    expect(await denied($, DYNAMIC_NAMES[0]!)).toContain(OPEN)
    expect(env.OH_MY_CLAUDE_KILL_GUARD_NODE).toBe(undefined)
    world.run = run
    expect(await denied($, DYNAMIC_NAMES[0]!)).toBe(undefined)
    expect(env.OH_MY_CLAUDE_KILL_GUARD_NODE).toBe(NODE)
  })

  test('starts a program only for a rule that needs one', async ($, on) => {
    const { world } = machine(on, 'Darwin')
    await denied($, 'ls')
    const started = async (command: string) => {
      world.calls.length = 0
      await denied($, command)
      return world.calls.length
    }
    for (const command of ['node "/p/skills/ulw/x.mjs"', 'cat skills/a/SKILL.md', 'kill -9 -1', 'kill "$PID"'])
      expect(await started(command), command).toBe(0)
    expect(await started('kill 900; kill 910')).toBe(1)
  })

  test('the setting switches both parts off, but not from a project', async ($, on) => {
    const { env, world } = machine(on, 'Darwin')
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    const off = { disabled_components: ['kill-guard'] }
    const NOTICE = 'kill guard off: agent commands may signal any process'
    await world.settings($, off)
    expect(await denied($, 'kill 500')).toContain('R2 PROTECTED_TARGET')
    expect(world.logs.join()).toContain('/w/.oh-my-claude/settings.jsonc: only your own settings can switch off "kill-guard"')
    expect(world.logs).not.toContain(NOTICE)
    world.disk.set(OWN_SETTINGS, JSON.stringify(off))
    await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: false })
    expect(world.logs).toContain(NOTICE)
    await world.settings($, off)
    expect(await denied($, 'kill 500')).toBe(undefined)
    expect(env.OH_MY_CLAUDE_KILL_GUARD).toBe(undefined)
    world.disk.delete(OWN_SETTINGS)
    await world.settings($, off)
    expect(await denied($, 'kill 500')).toContain('R2 PROTECTED_TARGET')
    expect(env.OH_MY_CLAUDE_KILL_GUARD).toBeDefined()
  })

  test('still refuses what is broad when the processes cannot be listed', async ($, on) => {
    machine(on, 'Darwin').world.run = () => ({ deny: 'timed out' })
    expect(await denied($, 'kill -9 -1')).toContain('R3 ALL_PROCESSES')
    expect(await denied($, 'pkill -f ".*"')).toContain('R1 BROAD_PATTERN')
    expect(await denied($, 'pkill -f vite')).toContain('the process table cannot be read, so what it selects')
    expect(await denied($, 'kill 900')).toBe(undefined)
  })

  test('a kill by name is judged by what it finds, and pkill on macOS spares the agent', async ($, on) => {
    const { searches } = machine(on, 'Darwin', [500, 910])
    expect(await denied($, 'killall -9 claude')).toContain('it would signal 500 claude (the agent itself).')
    expect(searches()).toEqual([['pgrep', '-a', '-x', 'claude']])
    expect(await denied($, 'pkill claude')).toBe(undefined)
    // It spares the agent there too, but nothing else of the person's.
    for (const command of ['pkill -u 501', 'pkill -v node'])
      expect(await denied($, command), command).toContain('it names no process to end, and its options select 2 of them.')
  })

  test('pkill on Linux does not spare the agent', async ($, on) => {
    const { searches } = machine(on, 'Linux', [200, 500])
    expect(await denied($, 'pkill -KILL -u me -f claude')).toContain(
      "it would signal 200 systemd (the user's service manager), 500 claude (the agent itself).",
    )
    expect(searches()).toEqual([['pgrep', '-u', 'me', '-f', 'claude']])
  })
})

describe('disabled skills', () => {
  test('are refused by either name, but not a skill of the person', async ($, on) => {
    const world = project(on)
    on('command.list', () => ({ value: [{ name: 'review', description: '', source: 'user' }] }))
    await world.settings($, { disabled_skills: ['git', 'review'] })
    const load = async (skill: string) => (await $.tool.call({ tool: 'Skill', skill })).deny
    const sentence = 'The skill oh-my-claude:git is switched off in the "disabled_skills" setting.'
    expect(await load('oh-my-claude:git')).toBe(sentence)
    expect(await load('git')).toBe(sentence)
    expect(await load('review')).toBe(undefined)
    expect(await load('oh-my-claude:refactor')).toBe(undefined)
    const type = async (name: string) =>
      (await $.prompt.submit({ text: `/${name}`, wait: false, origin: { kind: 'composer' }, command: { name, args: '' } })).drop
    expect(await type('oh-my-claude:git')).toBe(sentence)
    expect(await type('git')).toBe(undefined)
    expect(await type('oh-my-claude:refactor')).toBe(undefined)
  })

  test('leave the list that the model reads', () => {
    const { config } = resolveConfig([{ path: 'user', text: '{"disabled_skills":["git"]}' }])
    const listing = 'Skills:\n\n- git: mine\n- oh-my-claude:git: a\n  more\n- oh-my-claude:github: b'
    expect(withoutDisabledSkills(listing, config)).toBe('Skills:\n\n- git: mine\n- oh-my-claude:github: b')
  })

  test('so does the mode whose keyword is switched off', () => {
    const text = '{"keyword_detector":{"disabled_keywords":["ultrawork","hyperplan"]}}'
    const { config } = resolveConfig([{ path: 'user', text }])
    expect(withoutDisabledSkills('- oh-my-claude:ultrawork: a\n- oh-my-claude:hyperplan: b', config)).toBe(
      '- oh-my-claude:hyperplan: b',
    )
  })
})
