/** Bounds for one pattern. Rule files can come from strangers, and a pattern may not slow every tool call down. */
const MAX_LENGTH = 500
const MAX_VARIANTS = 200

/** `a.{ts,tsx}` as `a.ts` and `a.tsx`, or nothing when that would be too many. */
function expandBraces(pattern: string): string[] {
  const done: string[] = []
  const open = [pattern]
  for (let one = open.pop(); one !== undefined; one = open.pop()) {
    const group = /\{([^{}]*,[^{}]*)\}/.exec(one)
    if (group?.[1] === undefined) done.push(one)
    else
      for (const choice of group[1].split(','))
        open.push(one.slice(0, group.index) + choice + one.slice(group.index + group[0].length))
    if (done.length + open.length > MAX_VARIANTS) return []
  }
  return done
}

function isInSet(set: string, char: string): boolean {
  const [, not, members = ''] = /^\[([!^]?)([\s\S]*)\]$/.exec(set) ?? []
  const ranges = [...members.matchAll(/([\s\S])(?:-([\s\S]))?/g)]
  return ranges.some(([, from = '', to = from]) => char >= from && char <= to) !== Boolean(not)
}

/** Walks the pattern once and marks every place in the path it can have reached, so nothing backtracks. */
function matchesOne(pattern: string, path: string): boolean {
  let reached = new Uint8Array(path.length + 1)
  reached[0] = 1
  for (const [token] of pattern.matchAll(/(?<![^/])(?:\*\*\/)+|\*+|\[[^\]]+\]|[\s\S]/g)) {
    const next = new Uint8Array(path.length + 1)
    let isOpen = false
    for (let at = 0; at <= path.length; at++) {
      const isHere = reached[at] === 1
      isOpen ||= isHere
      if (token.startsWith('*')) {
        if (token.endsWith('/') ? isHere || (isOpen && path[at - 1] === '/') : isOpen) next[at] = 1
      } else if (isHere) {
        const char = path[at]
        // `[id]` is a set, and also a folder's name in some web frameworks.
        if (path.startsWith(token, at)) next[at + token.length] = 1
        if (char === undefined || char === '/') continue
        if (token === '?' || (token.length > 1 && isInSet(token, char))) next[at + 1] = 1
      }
    }
    if (!next.includes(1)) return false
    reached = next
  }
  return reached[path.length] === 1
}

/**
 * Whether a relative path fits a glob, by omo's rules: `*` crosses folders too, and dot files count.
 * shortcut: `@(a|b)` and its kin are read as plain text, support them when a rule file needs one.
 */
export function matchesGlob(pattern: string, path: string): boolean {
  if (pattern.length > MAX_LENGTH) return false
  return expandBraces(pattern.replace(/^\.\//, '')).some((one) => matchesOne(one, path))
}
