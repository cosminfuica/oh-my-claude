import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { CATEGORIES, READ_ONLY, RUNGS } from '../plugins/oh-my-claude/hooks/agents.ts'

/** Memory runs start these two themselves. They have no other model to fall back to, and no caller to route them. */
const BACKGROUND = ['dream', 'reflection']
const folder = new URL('../plugins/oh-my-claude/agents/', import.meta.url)
const agents = await Promise.all(
  Object.keys(RUNGS).map(async (name) => {
    const [, head] = (await readFile(new URL(`${name}.md`, folder), 'utf8')).split('---\n')
    const field = (key) => new RegExp(`^${key}: (.*)$`, 'm').exec(head)?.[1]
    return { name, field }
  }),
)

test('every agent has a file, a table entry and the same first model in both', async () => {
  const names = [...Object.keys(RUNGS), ...BACKGROUND]
  assert.deepEqual((await readdir(folder)).sort(), names.map((name) => `${name}.md`).sort())
  for (const { name, field } of agents) {
    assert.equal(field('name'), name)
    assert.equal(field('model'), RUNGS[name][0][0])
    assert.ok(JSON.parse(field('description')))
  }
})

test('a lane has every tool but Agent, and a fixed job has its own list', () => {
  for (const { name, field } of agents) {
    assert.equal(field('disallowedTools'), CATEGORIES.has(name) ? 'Agent' : undefined, name)
    assert.equal(field('omitClaudeMd'), CATEGORIES.has(name) ? undefined : 'true', name)
    assert.equal(field('tools') === undefined, CATEGORIES.has(name), name)
    if (READ_ONLY.has(`oh-my-claude:${name}`)) assert.doesNotMatch(field('tools'), /Write|Edit|Agent|rewrite|rename$/)
  }
})
