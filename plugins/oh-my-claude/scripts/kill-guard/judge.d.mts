// The part of judge.mjs that the mod uses.
export type ProcessRow = { pid: number; ppid: number; pgid: number; sid: number; uid: number; comm: string; args: string }
export type SelectResult = { ok: true; pids: number[] } | { ok: false; reason: string }
export type KillGuardContext = {
  platform: string
  agentPid: number
  agentPpid?: number
  vantage: { kind: 'fresh-session' } | { kind: 'process'; pid: number }
  shell: 'bash' | 'argv'
  /** The processes and a `pgrep` that signals nothing, or undefined when they cannot be listed. */
  view: () => { rows: ProcessRow[]; select: (args: string[]) => SelectResult } | undefined
}
export type KillGuardVerdict =
  | { action: 'allow' }
  | { action: 'defer'; reason: string }
  | { action: 'refuse'; rule: string; message: string }

/** Judges every kill in a command line. `defer` means that only the running shell knows the target. */
export declare function judgeCommand(command: string, context: KillGuardContext): KillGuardVerdict
export declare function judgeArgv(argv: readonly string[], context: KillGuardContext): KillGuardVerdict
/** Reads `ps -A -o pid=,ppid=,pgid=,sess=,uid=,comm=,args=`. */
export declare function parsePsRows(text: string): ProcessRow[]
/** The processes that no kill may reach, each with the reason. */
export declare function protectedSet(context: KillGuardContext, rows: ProcessRow[]): Map<number, string>
export declare function refuse(rule: string, evidence: string, advice?: string): { message: string }
