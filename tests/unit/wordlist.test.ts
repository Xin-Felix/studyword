import { describe, expect, it } from 'vitest'
import { isValidWord, MAX_WORDS_PER_BOOK, normalizeWord, parseWordList } from '../../src/shared/wordlist'
const words = (s: string): string[] => parseWordList(s).words
describe('parseWordList：把粘贴的文字整理成单词列表', () => {
  it('一行一个词：转小写、去空白、去重，保持第一次出现的顺序', () => {
    const r = parseWordList('Apple\n  banana \nAPPLE\ncherry\n')
    expect(r.words).toEqual(['apple', 'banana', 'cherry'])
    expect(r.duplicates).toBe(1)
    expect(r.rejected).toBe(0)
  })
  it('逗号、分号、顿号、竖线隔开的一行多个词', () => {
    expect(words('apple, banana; cherry、date | elder')).toEqual(['apple', 'banana', 'cherry', 'date', 'elder'])
  })
  it('空格连着的几个单词当一个短语（look up），不拆开', () => {
    expect(words('look up\ngive in\nice-cream')).toEqual(['look up', 'give in', 'ice-cream'])
  })
  it('单词本常见的写法：编号、Tab、词性、中文释义，都只取英文词', () => {
    const text = ['1. abandon\t放弃', '2) ability n. 能力', 'absent adj. 缺席的', 'accept，接受', 'accident  意外'].join('\n')
    expect(words(text)).toEqual(['abandon', 'ability', 'absent', 'accept', 'accident'])
  })
  it('撇号和连字符保留，弯撇号换成直撇号', () => {
    expect(words("don't\nit’s\nwell-known")).toEqual(["don't", "it's", 'well-known'])
  })
  it('CRLF、CR、空行、全空白都能处理', () => {
    expect(words('a\r\nb\rc\n\n   \n\td')).toEqual(['a', 'b', 'c', 'd'])
    expect(parseWordList('').words).toEqual([])
    expect(parseWordList('  \n\n ').words).toEqual([])
  })
  it('不合格的词丢掉并计数：数字、符号、网址、超长、五个词以上的句子、纯中文', () => {
    const long = 'a'.repeat(41)
    const r = parseWordList(['12345', 'hello@world.com', 'http://x.y', '<script>', long, 'one two three four five', 'ok'].join('\n'))
    expect(r.words).toEqual(['ok'])
    expect(r.rejected).toBe(6)
    // 一行里只有中文：没有英文词，不算丢掉也不收
    expect(parseWordList('苹果\n香蕉').words).toEqual([])
  })
  it('拼进请求的词里不会混进能改变请求的字符', () => {
    const evil = ['a&b=c', 'a?b', 'a/b', 'a#b', 'a%20b', 'a\\b', 'a"b', "a;b'", 'x\u0000y', 'a\u202eb']
    for (const e of evil) for (const w of words(e)) expect(isValidWord(w), `${JSON.stringify(e)} -> ${w}`).toBe(true)
    for (const w of evil.flatMap((e) => words(e))) expect(/^[a-z' -]+$/.test(w.replace(/’/g, "'")), w).toBe(true)
  })
  it('一次最多收 MAX_WORDS_PER_BOOK 个，多的算丢掉', () => {
    // 四个字母的所有组合：互不相同、都合法，数量远超上限
    const L = 'abcdefghijklmnopqrstuvwxyz'
    const input: string[] = []
    outer: for (const a of L) for (const b of L) for (const c of L) for (const d of L) {
      input.push(a + b + c + d)
      if (input.length === MAX_WORDS_PER_BOOK + 5) break outer
    }
    expect(new Set(input).size).toBe(MAX_WORDS_PER_BOOK + 5)
    const r = parseWordList(input.join('\n'))
    expect(r.words).toHaveLength(MAX_WORDS_PER_BOOK)
    expect(r.rejected).toBe(5)
    expect(r.words[0]).toBe('aaaa')
  })
})
describe('normalizeWord / isValidWord', () => {
  it('整理：小写、直撇号、多个空格压成一个', () => {
    expect(normalizeWord('  Look   UP ')).toBe('look up')
    expect(normalizeWord('It’s')).toBe("it's")
  })
  it('合法：字母开头，可含撇号、连字符、空格，最多 40 个字符、4 个词', () => {
    for (const ok of ['a', 'resilient', "don't", 'ice-cream', 'look up', 'a b c d']) expect(isValidWord(ok), ok).toBe(true)
    for (const bad of ['', '-a', "'a", '1a', 'a1', 'a_b', 'a.b', 'a b c d e', 'a'.repeat(41), 'Ab', ' a']) expect(isValidWord(bad), JSON.stringify(bad)).toBe(false)
  })
})
