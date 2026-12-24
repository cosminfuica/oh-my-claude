import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const skill = await readFile(new URL('../plugins/oh-my-claude/skills/ultrawork/SKILL.md', import.meta.url), 'utf8')

test('the directive is one block, which is how a pasted copy is recognised and masked', () => {
  const body = skill.replace(/^---\n[\s\S]*?\n---\n+/, '')
  assert.ok(body.startsWith('<ultrawork-mode>\n') && body.trimEnd().endsWith('\n</ultrawork-mode>'))
  assert.equal(body.split('ultrawork-mode>').length, 3)
})

test('the directive names no tool of another engine', () => {
  const foreign = /senpi|opencode|codex|tool\.\w+\(|bash_output|task_output|task_send|team_create|omo-native-|load_skills|\bbun\b|\beval\b/i
  assert.equal(foreign.exec(skill)?.[0], undefined)
})

test('the notepad command is the one the mod watches for', () => {
  assert.match(skill, /\bmktemp\b[^\n]*\bulw-/)
})
