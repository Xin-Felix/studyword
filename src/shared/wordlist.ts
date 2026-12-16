/**
 * 把用户粘贴或导入的一段文字整理成单词列表。
 * 这些词最后会拼进发给在线词典的请求，所以每个词都要过严格的检查：只留字母、撇号、连字符和空格，
 * 长度有限，别的一律丢掉（丢掉的条数会告诉用户）。
 */
export interface ParsedWords {
  /** 去重后的单词，保持第一次出现的顺序，统一成小写 */
  words: string[]
  /** 没通过检查被丢掉的条数（重复的不算） */
  rejected: number
  /** 重复的条数 */
  duplicates: number
}
/** 一个词（或短语）允许的写法：字母开头，中间可以有撇号、连字符、空格，最多 4 个单词 */
const WORD = /^[a-z][a-z'’-]*(?: [a-z][a-z'’-]*){0,3}$/
export const MAX_WORD_LENGTH = 40
/** 一次最多收多少词，再多就是误操作 */
export const MAX_WORDS_PER_BOOK = 20000
/** 输入文字的长度上限（字符数），防止粘贴了整本书 */
export const MAX_INPUT_CHARS = 400_000
/** 整理成小写、弯撇号换成直撇号、空白压成一个空格 */
export function normalizeWord(raw: string): string {
  return raw.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
}
export const isValidWord = (w: string): boolean => w.length <= MAX_WORD_LENGTH && WORD.test(w)
/**
 * 一行里取出要学的词：
 * - 单词本里常见的“编号. 词 释义”“词<Tab>释义”“词,释义”都只取英文词的部分；
 * - 一行里只有英文词，用逗号、分号、顿号、竖线隔开的，当作多个词；
 * - 一行是几个英文单词用空格连着的（比如 look up），当作一个短语。
 */
function wordsOfLine(line: string): string[] {
  const text = line.replace(/^\s*\d+\s*[.、)）]\s*/, '').trim()
  if (!text) return []
  // 有 Tab 的是“词<Tab>释义”：取第一列
  if (text.includes('\t')) return [text.split('\t')[0]]
  // 去掉中文以及它后面的内容之前，先看这一行是不是“英文 + 中文释义”的写法
  const cut = text.search(/[\u3400-\u9fff\uff00-\uffef]/)
  const head = (cut >= 0 ? text.slice(0, cut) : text).replace(/[\s,，;；、|/]+$/, '').trim()
  if (!head) return []
  // 英文词后面跟着词性（n. v. adj.）的写法：词 + 词性 + 释义
  const noPos = head.replace(/\s+(?:n|v|adj|adv|prep|conj|pron|int|num|art|vt|vi|aux|abbr)\.?(?:\s*[&/]\s*[a-z]+\.?)*\s*$/i, '')
  return noPos.split(/[,，;；、|]/).map((x) => x.trim()).filter(Boolean)
}
export function parseWordList(input: string): ParsedWords {
  const text = input.length > MAX_INPUT_CHARS ? input.slice(0, MAX_INPUT_CHARS) : input
  const seen = new Set<string>()
  const words: string[] = []
  let rejected = 0
  let duplicates = 0
  for (const line of text.split(/\r\n|\r|\n/)) {
    for (const raw of wordsOfLine(line)) {
      const w = normalizeWord(raw)
      if (!w) continue
      if (!isValidWord(w)) {
        rejected++
        continue
      }
      if (seen.has(w)) {
        duplicates++
        continue
      }
      if (words.length >= MAX_WORDS_PER_BOOK) {
        rejected++
        continue
      }
      seen.add(w)
      words.push(w)
    }
  }
  return { words, rejected, duplicates }
}
