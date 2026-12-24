import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const skills = new URL('../plugins/oh-my-claude/skills/', import.meta.url)
const tips = JSON.parse(readFileSync(new URL('give-me-tips/tips.json', skills), 'utf8'))

test('Claude Code accepts every tip', () => {
  assert.equal(new Set(tips.map(({ id }) => id)).size, tips.length)
  for (const { id, text } of tips) {
    assert.match(id, /^[A-Za-z0-9._-]{1,64}$/)
    assert.ok(text.length > 0 && text.length <= 500 && !text.includes('\n'), id)
  }
})

test('a tip about a workflow names one this plugin has', () => {
  const names = new Set(readdirSync(skills))
  const named = tips.flatMap(({ text }) => text.match(/\/(?:ulw-[a-z]+|init-deep|hyperplan|mass-ulw)\b/g) ?? [])
  assert.ok(named.length > 0)
  for (const name of named) assert.ok(names.has(name.slice(1)), name)
})
