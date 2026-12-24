import type { EngineInterface, UiTipInput, UiTipResult } from 'claude-code'

type Tip = { id: string; text: string }

let tips: Tip[] | undefined

/**
 * Mixes the plugin's own tips into the ones Claude Code shows under its spinner: every other tip is one of ours,
 * in the order of the file, which the give-me-tips skill reads too.
 */
export async function chooseTip($: EngineInterface, e: UiTipInput): Promise<UiTipResult | undefined> {
  const shown = Number((await $.store.get('tips_shown')) ?? 0)
  await $.store.set('tips_shown', shown + 1)
  if (shown % 2 === 1 && e.candidates.length > 0) return undefined
  tips ??= JSON.parse(await $.fs.read(`${$.plugin.root}/skills/give-me-tips/tips.json`)) as Tip[]
  return tips[Math.floor(shown / 2) % tips.length]
}
