import type { ClassicEventOf, EngineInterface, TurnCompleteInput } from 'claude-code'
import type { Config } from './config'

/** Claude Code's own word for an API error, such as `rate_limit` or `overloaded`. */
type ErrorClass = ClassicEventOf['classic.StopFailure']['error']
type RunEnd = { kind: 'completed' } | { kind: 'aborted' } | { kind: 'error'; errorClass: ErrorClass }
export type Streak = {
  count: number
  classes: Partial<Record<ErrorClass, number>>
  aborted: number
  firstAt: number
  lastAt: number
  alertedAt?: number
}
type Alert = 'failing' | 'still failing' | 'recovered'

/**
 * Counts turns in a row that ended with an error. An aborted turn neither counts nor ends the streak.
 * With `realert_minutes` 0 a streak is reported once.
 */
export function observe(
  streak: Streak | undefined,
  end: RunEnd,
  now: number,
  { threshold, realert_minutes }: { threshold: number; realert_minutes: number },
): { streak?: Streak; alert?: Alert } {
  if (end.kind === 'aborted') return streak ? { streak: { ...streak, aborted: streak.aborted + 1 } } : {}
  if (end.kind === 'completed') return streak?.alertedAt === undefined ? {} : { alert: 'recovered' }
  const { count, classes, aborted, firstAt, alertedAt } = streak ?? { count: 0, classes: {}, aborted: 0, firstAt: now }
  const next: Streak = {
    count: count + 1,
    classes: { ...classes, [end.errorClass]: (classes[end.errorClass] ?? 0) + 1 },
    aborted,
    firstAt,
    lastAt: now,
    ...(alertedAt === undefined ? {} : { alertedAt }),
  }
  const isDue =
    alertedAt === undefined
      ? next.count >= threshold
      : realert_minutes > 0 && now - alertedAt >= realert_minutes * 60_000
  if (!isDue) return { streak: next }
  return { streak: { ...next, alertedAt: now }, alert: alertedAt === undefined ? 'failing' : 'still failing' }
}

export function alertLine(alert: Alert, streak: Streak, sessionId: string, now: number, model: string): string {
  const iso = (at: number) => new Date(at).toISOString()
  const classes = Object.entries(streak.classes).map(([name, count]) => `${name} ${count}`)
  const errors = `(${classes.join(', ')}); first ${iso(streak.firstAt)}, last ${iso(streak.lastAt)}`
  const session = `Alert: session (${sessionId}) on this device`
  if (alert === 'recovered')
    return `${session} recovered at ${iso(now)} after ${streak.count} runs in a row ended with an error ${errors}`
  if (alert === 'still failing')
    return `${session} is still failing: ${streak.count} runs in a row ended with an error ${errors}; model ${model}`
  return `${session} ended ${streak.count} runs in a row with an error ${errors}; model ${model}`
}

let current: { sessionId: string; streak?: Streak } | undefined

/** The line holds counts and times, never an error's text. */
async function count($: EngineInterface, end: RunEnd, config: Config): Promise<void> {
  const [sessionId, now] = await Promise.all([$.session.id(), $.clock.now()])
  const streak = current?.sessionId === sessionId ? current.streak : undefined
  const seen = observe(streak, end, now, config.operator_alerts.error_streak)
  current = { sessionId, ...(seen.streak === undefined ? {} : { streak: seen.streak }) }
  const reported = seen.streak ?? streak
  if (seen.alert === undefined || reported === undefined) return

  const text = alertLine(seen.alert, reported, sessionId, now, await $.session.model())
  // The line stays in the transcript, since a notification channel may only ring.
  $.ui.log(text)
  await $.ui.notify(text, { title: 'Oh My Claude', key: 'error-streak' })
}

export async function alertsTurnFailed(
  $: EngineInterface,
  e: ClassicEventOf['classic.StopFailure'],
  config: Config,
): Promise<void> {
  if (e.agent_id === undefined) await count($, { kind: 'error', errorClass: e.error }, config)
}

/** A turn that failed is counted by `alertsTurnFailed`, which knows the kind of the error. */
export async function alertsTurnEnd($: EngineInterface, e: TurnCompleteInput, config: Config): Promise<void> {
  if (e.agentId !== undefined || e.reason === 'error') return
  await count($, { kind: e.reason === 'aborted' ? 'aborted' : 'completed' }, config)
}
