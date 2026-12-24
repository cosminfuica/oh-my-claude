import type { EngineInterface, PromptSubmitInput, ToolCallInput } from 'claude-code'
import type { ReplyLanguage } from '../types'
import { isHuman, type ToolAnswer } from './shared'

/** Scripts whose words the person's language is read from. One that several languages share goes by its own name. */
const SCRIPTS = [
  { name: 'Korean', letter: /\p{Script=Hangul}/gu, isSpaced: true },
  { name: 'Japanese', letter: /[\p{Script=Hiragana}\p{Script=Katakana}]/gu, isSpaced: false },
  { name: 'Chinese', letter: /\p{Script=Han}/gu, isSpaced: false },
  { name: 'Thai', letter: /\p{Script=Thai}/gu, isSpaced: false },
  { name: 'Greek', letter: /\p{Script=Greek}/gu, isSpaced: true },
  { name: 'Hebrew', letter: /\p{Script=Hebrew}/gu, isSpaced: true },
  { name: 'Cyrillic script', letter: /\p{Script=Cyrillic}/gu, isSpaced: true },
  { name: 'Arabic script', letter: /\p{Script=Arabic}/gu, isSpaced: true },
  { name: 'Devanagari script', letter: /\p{Script=Devanagari}/gu, isSpaced: true },
]

const LANGUAGES: Record<string, string> = {
  영어: 'English',
  한국어: 'Korean',
  한글: 'Korean',
  일본어: 'Japanese',
  중국어: 'Chinese',
  프랑스어: 'French',
  불어: 'French',
  독일어: 'German',
  스페인어: 'Spanish',
  러시아어: 'Russian',
  포르투갈어: 'Portuguese',
  이탈리아어: 'Italian',
  베트남어: 'Vietnamese',
  태국어: 'Thai',
}
const KOREAN_NAMES = Object.keys(LANGUAGES).join('|')
const ENGLISH_NAMES = [...new Set(Object.values(LANGUAGES))].join('|')

const LEAD =
  '^(?:(?:앞으로|이제|이제부터|지금부터|다음부터|그리고|그럼|그냥|혹시|제발|꼭|아니|아니다|아니요|아뇨|음|자|ok|okay|please|and|also|so|now|no|wait|actually|from now on)\\s*,?\\s*)*'
const KOREAN_ENDING =
  '(?:해|해줘|해 줘|해주세요|해 주세요|해줄래|해요|하세요|해라|하자|해주라|해주시겠어요|부탁해|부탁해요|부탁드려요|부탁합니다)'

/** A whole sentence that asks for a language, which is the first group. */
const REQUESTS = [
  new RegExp(
    `${LEAD}(?:답변|대답|응답|답장)\\s*(?:은|는|도|을)?\\s*(?:앞으로|이제|전부|모두|다)?\\s*(${KOREAN_NAMES})\\s*(?:으로|로)\\s*(?:만|좀)?\\s*${KOREAN_ENDING}$`,
  ),
  new RegExp(
    `${LEAD}(${KOREAN_NAMES})\\s*(?:으로|로)\\s*(?:만|좀)?\\s*(?:답변|대답|응답|답장|답|말|얘기|이야기|소통)\\s*(?:을|좀)?\\s*${KOREAN_ENDING}$`,
  ),
  new RegExp(
    `${LEAD}(?:(?:can|could|would|will) you\\s+)?(?:please\\s+)?(?:reply|respond|answer|talk|speak|communicate|chat)(?:\\s+(?:to me|me|back))?\\s+(?:only\\s+)?in\\s+(${ENGLISH_NAMES})(?:\\s*,?\\s*(?:from now on|please|only|going forward|for now|from here on))*$`,
    'i',
  ),
  new RegExp(
    `${LEAD}(?:please\\s+)?use\\s+(${ENGLISH_NAMES})\\s+(?:only\\s+)?(?:from now on|for (?:your |all )?(?:replies|responses|answers))(?:\\s*,?\\s*please)?$`,
    'i',
  ),
]

/** Signs that a line tells what somebody else said. Such a line asks for nothing. */
const REPORTED = [
  /[:：]\s*$/m,
  /^\s*[^\s:：][^:：\n]{0,30}[:：]\s*\S/m,
  /^\s*>/m,
  /["'“”‘’「」『』«»`]/,
  /-{2,}\s*(?:forwarded|original)\b|\b(?:forwarded message|original message)\b|^\s*(?:from|sent|to|subject|date)\s*[:：]|전달된\s*메시지|원본\s*메시지|원문/im,
  /\b(?:said|says|wrote|writes|asked|asks|told|tells|replied|commented|quoted|mentioned|mentions|according to)\b|라고|이라고|말했|말하길|말씀하셨|말씀하시길|요청하셨|그러시|썼|적었|했대|하래|하랬|달래|하더라|하네|그러더라|그랬|에\s*따르면/i,
  /[—–]|(?:^|\s)-{1,2}\s*\p{L}/u,
]

const LOG_LINE =
  /^\s*(?:at\s|\[|\d{4}-\d{2}-\d{2}|[\w$.]*(?:Error|Exception)\b|(?:error|warning|fatal|panic|traceback|오류|에러|경고)\s*[:[(]|[\w./\\-]+:\d+)/i
const QUOTED =
  /"[^"\n]{0,400}"|“[^”\n]{0,400}”|‘[^’\n]{0,400}’|「[^」\n]{0,400}」|『[^』\n]{0,400}』|«[^»\n]{0,400}»/g

/** Leaves out `<name>...</name>` blocks, in time that grows with the text and not with its square. */
function withoutTags(text: string): string {
  const ends = new Map<string, number[]>()
  for (const { 1: name = '', index } of [...text.matchAll(/<\/([A-Za-z][\w-]*)>/g)].reverse()) {
    const known = ends.get(name) ?? []
    known.push(index)
    ends.set(name, known)
  }
  let out = ''
  let from = 0
  for (const { 0: tag, 1: name = '', index } of text.matchAll(/<([A-Za-z][\w-]*)[^<>\n]*>/g)) {
    if (index < from) continue
    const after = ends.get(name) ?? []
    while (after.length > 0 && Number(after.at(-1)) < index + tag.length) after.pop()
    const end = after.at(-1)
    if (end === undefined) continue
    out += `${text.slice(from, index)} `
    from = end + name.length + 3
  }
  return out + text.slice(from)
}

function ownLines(text: string): string[] {
  const parts = withoutTags(text).split('```')
  if (parts.length % 2 === 0) parts.push(parts.splice(-2).join(''))
  return parts
    .filter((_, i) => i % 2 === 0)
    .join(' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\bhttps?:\/\/\S+/g, ' ')
    .split('\n')
    .map((line) => line.replace(QUOTED, ' '))
    .filter((line) => line.trim() !== '' && !/^\s*>/.test(line) && !LOG_LINE.test(line))
}

/**
 * The language a message is written in: the name of one with a script of its own, null for Latin letters, undefined
 * without words. The first line of two or more words decides, because what people paste follows what they ask.
 */
export function writtenLanguage(text: string): string | null | undefined {
  const lines = ownLines(text)
  const first = lines.find((line) => line.split(/\s+/).filter((word) => /\p{L}/u.test(word)).length >= 2)
  const weights = new Map<string, number>()
  let total = 0
  for (const word of (first ?? lines.join(' ')).split(/\s+/)) {
    const script = SCRIPTS.find(({ letter }) => word.search(letter) >= 0)
    if (script === undefined) {
      if (/\p{Script=Latin}/u.test(word)) total++
      continue
    }
    // Scripts without spaces have about two characters to a word.
    const weight = script.isSpaced ? 1 : (word.match(script.letter) ?? []).length / 2
    weights.set(script.name, (weights.get(script.name) ?? 0) + weight)
    total += weight
  }
  const [kana, han] = [weights.get('Japanese'), weights.get('Chinese')]
  if (kana !== undefined && han !== undefined) {
    weights.set('Japanese', kana + han)
    weights.delete('Chinese')
  }
  if (total === 0) return undefined
  const [name, weight] = [...weights].reduce((best, one) => (one[1] > best[1] ? one : best), ['', 0])
  return weight > 0 && weight >= total * 0.3 ? name : null
}

/**
 * The language a message asks replies in, if asking for it is all it does: one line of at most 120 characters. A wrong
 * reading would stay for the whole session, and a missed one only costs the note.
 */
export function requestedLanguage(text: string): string | undefined {
  const lines = withoutTags(text)
    .split('```')
    .filter((_, i) => i % 2 === 0)
    .join('\n')
    .trim()
    .split('\n')
    .filter((line) => line.trim() !== '')
  const [line = ''] = lines
  if (lines.length !== 1 || line.trim().length > 120 || REPORTED.some((sign) => sign.test(line))) return undefined
  const names = line
    .split(/[.!?。！？~]+/)
    .flatMap((sentence) => REQUESTS.map((request) => request.exec(sentence.trim())?.[1] ?? ''))
    .filter((name) => name !== '')
  const name = names.at(-1)
  return name && (LANGUAGES[name] ?? ENGLISH_NAMES.split('|').find((one) => one.toLowerCase() === name.toLowerCase()))
}

const STATE = { plugin: 'oh-my-claude', key: 'reply_language' } as const
const NOTE_CHARS = 4000

let unnotedChars = 0
let isNoted = false

export async function replyLanguagePrompt($: EngineInterface, e: PromptSubmitInput): Promise<void> {
  if (!isHuman(e.origin)) return
  unnotedChars = 0
  const text = e.command === undefined ? e.text : e.command.args
  const { requested: before, written: last }: ReplyLanguage = (await $.state.get(STATE)).value ?? {}
  const written = writtenLanguage(text)
  const requested = requestedLanguage(text) ?? before
  if (requested !== before || (written !== undefined && written !== last))
    await $.state.set(STATE, { requested, written: written === undefined ? last : written }, { lasts: 'transcript' })
}

/** The note, unless the person writes with Latin letters or set the language in Claude Code itself. */
async function languageNote($: EngineInterface): Promise<string[]> {
  const { requested, written }: ReplyLanguage = (await $.state.get(STATE)).value ?? {}
  const language = requested ?? written
  if (!language || (await $.settings.read({ key: 'language' }))) return []
  const reason = requested ? 'the user asked for it' : "the language of the user's messages"
  return [
    `Reply language: ${language} (${reason}). The text since the user's last message is tool output, files, notices or a summary; keep writing to the user in ${language}.`,
  ]
}

/** The results of the last reply's calls are all in: one note for them is enough. */
export function replyLanguageRequest(): void {
  if (isNoted) unnotedChars = 0
  isNoted = false
}

/** Names the language again after 4000 characters of tool output, which are mostly English. */
export async function replyLanguageAfterTool(
  $: EngineInterface,
  e: ToolCallInput,
  answer: ToolAnswer,
  notes: readonly string[],
): Promise<string[]> {
  if (e.agentId !== undefined || isNoted) return []
  // The person's own words are in the answer.
  if (e.tool === 'AskUserQuestion') {
    unnotedChars = 0
    return []
  }
  unnotedChars += [answer.text ?? '', ...notes].join('').length
  if (unnotedChars < NOTE_CHARS) return []
  const note = await languageNote($)
  isNoted = note.length > 0
  return note
}

export async function replyLanguageCompacted($: EngineInterface): Promise<string[]> {
  unnotedChars = 0
  return languageNote($)
}
