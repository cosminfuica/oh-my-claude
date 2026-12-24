import { WHOLE_NAMES } from './kill-guard-processes.mjs'

const guard = 'src/core/kill-guard/'

export default {
  upstream: 'senpi',
  entry: 'packages/coding-agent/src/core/kill-guard/command.ts',
  // Decides about text only and reads no process or file, so the mod can load it.
  exports: `
    export { judgeArgv, judgeCommand } from './command.ts'
    export { parsePsRows } from './process-view.ts'
    export { protectedSet } from './protected.ts'
    export { refuse } from './verdict.ts'
  `,
  outfile: 'scripts/kill-guard/judge.mjs',
  inject: [],
  patches: [
    [`${guard}process-view.ts`, 'import { readDarwinRows } from "./darwin-process-table.ts";', ''],
    [`${guard}process-view.ts`, 'function parsePsRows', 'export function parsePsRows'],
    WHOLE_NAMES,
    [`${guard}verdict.ts`, '[senpi:kill-guard]', '[oh-my-claude:kill-guard]'],
    [
      `${guard}verdict.ts`,
      `'To allow broad kills, set "terminal.killGuard": "off" in your user settings.'`,
      `'To allow broad kills, add "kill-guard" to "disabled_components" in ~/.claude/oh-my-claude/settings.jsonc.'`,
    ],
    [`${guard}verdict.ts`, 'stop a senpi job or monitor with kill_bash', 'stop a background task or monitor with TaskStop'],
    // Upstream refuses `command -v pkill`, which only looks a name up.
    [
      'permission-system/bash-command-segments.ts',
      'if (wrapperOptions !== undefined) {\n\t\tout.push(wrapperEntry);',
      'if (wrapperOptions !== undefined) {\n\t\tout.push(wrapperEntry);\n\t\tif (name === "command" && /^-p*[vV]/.test(rest[0]?.text ?? "")) return;',
    ],
    // Without Node nobody judges a name later, so the mod has to hear of it: a deferred name comes before a deferred
    // number, and the value of an option that takes a number is one.
    [
      `${guard}verdict.ts`,
      'if (verdict.action === "defer") deferred ??= verdict;',
      'if (verdict.action === "defer" && (deferred === undefined || /pattern|option/.test(verdict.reason))) deferred = verdict;',
    ],
    [
      `${guard}selection.ts`,
      'noteDynamic("a dynamic option value");',
      `const isNumber = tool === "pkill" && /^-[PgsF]$/.test(spec.short ?? name);
			if (isNumber && situation.runtimeCovers && !words.some(({ text }) => /^(-v|--inverse)$/.test(text)))
				selection.dynamic ??= { action: "defer", reason: "the pid is only known when the command runs" };
			else noteDynamic("a dynamic option value");`,
    ],
    // Two rules of this port. On macOS `pkill` spares the agent, so upstream lets `pkill -u <me>` end all the rest. And
    // upstream protects a shell only above the agent, so from an app `killall zsh` ended the shells of every session.
    [
      `${guard}selecting.ts`,
      '\t// BSD `pkill` (not `killall`) leaves out its own ancestors',
      `	const isNamed = selection.patterns.length > 0 && !selection.args.includes("-v");
	if (bsd && selection.tool === "pkill" && !selection.ancestors && !isNamed && selected.has(context.agentPid))
		return refuse("R3", \`it names no process to end, and its options select \${selected.size} of them\`, "Name the process.");
	if (context.vantage.kind === "process" && isNamed && !selection.args.includes("-f")) {
		const sender = context.vantage.pid;
		const chain = vantageChain(context, view.rows);
		const shell = view.rows.find(
			({ pid, ppid }) => ppid === context.agentPid && pid !== sender && chain.has(pid) && selected.has(pid),
		);
		const why = "the shell that runs this command";
		if (shell !== undefined)
			return refuse("R2", \`it matches \${describe(shell.pid, view.rows, why)}, so it would end the shells of other sessions too\`);
	}
	// BSD \`pkill\` (not \`killall\`) leaves out its own ancestors`,
    ],
  ],
}
