import type { Effort } from './config'

export type Rung = readonly [model: string, effort?: Effort]

const OPUS: readonly Rung[] = [['opus'], ['claude-opus-5-5']]
const SONNET: readonly Rung[] = [['sonnet'], ['claude-sonnet-5', 'low']]

/** Upstream's Claude choices for each agent, best first. The first is the one in the agent's file. */
export const RUNGS: Record<string, readonly Rung[]> = {
  architect: [['fable'], ['claude-fable-5-1']],
  'visual-engineering': [['fable'], ['claude-fable-5-1'], ...OPUS],
  deep: OPUS,
  quick: [['haiku']],
  'unspecified-low': SONNET,
  'unspecified-high': OPUS,
  explore: [['haiku']],
  'plan-consultant': [['fable'], ['claude-fable-5-1'], ...OPUS],
  'plan-reviewer': OPUS,
  'code-reviewer': OPUS,
  'qa-executor': SONNET,
  'gate-reviewer': OPUS,
}
/** The categories a reviewer runs on in omo. A model that the person sets for one of them moves the reviewer too. */
export const LANES: Record<string, readonly string[]> = {
  'code-reviewer': ['unspecified-high'],
  'gate-reviewer': ['deep', 'unspecified-high'],
  'qa-executor': ['deep', 'unspecified-low'],
}
/** The agents that are lanes of work. The others have one fixed job. */
export const CATEGORIES = new Set([
  'architect',
  'visual-engineering',
  'deep',
  'quick',
  'unspecified-low',
  'unspecified-high',
])
/** The agents only this plugin starts. */
export const MEMORY_AGENTS = ['oh-my-claude:reflection', 'oh-my-claude:dream'] as const
/** The agents whose Bash may only read. */
export const READ_ONLY = new Set(['oh-my-claude:explore', 'oh-my-claude:plan-consultant', 'oh-my-claude:plan-reviewer'])

/** shortcut: what the aliases mean today, only used to match `exclude_models`. Update when an alias moves on. */
export const ALIASES: Record<string, string> = {
  fable: 'claude-fable-5-2',
  opus: 'claude-opus-5-6',
  sonnet: 'claude-sonnet-5-6',
  haiku: 'claude-haiku-5-5',
}
