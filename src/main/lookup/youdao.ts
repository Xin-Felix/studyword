import type { Example, Sense, Synonym, WordForm } from '../../shared/words'
import type { LookupData } from '../store/local-words-store'
/**
 * 有道词典网页端用的查词接口（非官方，没有公开文档和授权，格式随时可能变）。
 * 这里只做两件事：把返回的 JSON 读成应用自己的结构，和拼出请求地址。
 * 返回的内容全部当作不可信输入：缺字段、类型不对都当作“没有这一项”，不抛错；
 * 文本去掉标签并限长；发音地址只认有道自己的发音接口。
 */
export const YOUDAO_ORIGIN = 'https://dict.youdao.com'
export const lookupUrl = (word: string, origin = YOUDAO_ORIGIN): string =>
  `${origin}/jsonapi?q=${encodeURIComponent(word)}&le=en&client=web`
/** 词的发音：type 1 英音，2 美音 */
export const voiceUrl = (audioParam: string, origin = YOUDAO_ORIGIN): string => `${origin}/dictvoice?audio=${audioParam}`
export type YoudaoResult =
  | { kind: 'ok'; data: LookupData; tags: string[] }
  | { kind: 'missing' }
  /** 有内容但读不出来：返回的格式可能变了 */
  | { kind: 'unreadable' }
const MAX_SENSE = 400
const MAX_EXAMPLE_EN = 160
const MAX_EXAMPLE_CN = 120
const MAX_EXAMPLES = 5
const MAX_EXAMPLE_WORDS = 22
const MAX_SYNO_GROUPS = 4
const MAX_SYNO_WORDS = 6
const MAX_FORMS = 6
const MAX_ETYM = 220
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
/** 去标签、解几个常见的转义、压空白。第三方的文本一律先过这一步 */
export function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return ''
  const text = raw
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return Number.isFinite(code) && code > 31 && code < 0x10000 ? String.fromCharCode(code) : ''
      }
      return ENTITIES[e.toLowerCase()] ?? m
    })
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text
}
const POS = /^((?:[a-z]{1,8}\.)(?:\s*[&/]\s*[a-z]{1,8}\.)*)\s*(.*)$/i
/** “adj. 有弹性的；…” 拆成词性和释义；没有词性前缀就整行当释义 */
export function parseSense(line: string): Sense | null {
  const text = cleanText(line, MAX_SENSE)
  if (!text) return null
  const m = POS.exec(text)
  if (m && m[2]) return { pos: m[1].toLowerCase(), cn: m[2], en: '' }
  return { pos: '', cn: text, en: '' }
}
const asObj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const asStr = (v: unknown): string => (typeof v === 'string' ? v : '')
/** 发音参数里不能出现会改变请求的字符：只认字母数字和少数符号（& = 用来分隔 type、le 这类参数） */
const SAFE_AUDIO_PARAM = /^[A-Za-z0-9%+._~&=:,'!*()-]{1,600}$/
const audioParam = (v: unknown): string => {
  const s = asStr(v)
  return SAFE_AUDIO_PARAM.test(s) ? s : ''
}
function readSenses(word: Record<string, unknown>): Sense[] {
  const out: Sense[] = []
  for (const t of asArr(word.trs)) {
    for (const tr of asArr(asObj(t)?.tr)) {
      for (const line of asArr(asObj(asObj(tr)?.l)?.i)) {
        const sense = parseSense(asStr(line))
        if (sense) out.push(sense)
      }
    }
  }
  return out.slice(0, 8)
}
/** 在英文句子里给目标词（和它的常见变形）加 <vocab> 标记，浮窗据此高亮 */
export function highlight(sentence: string, word: string): string {
  const stem = word.trim().toLowerCase()
  if (!stem || /[^a-z' -]/.test(stem)) return sentence
  // 短语只认原样；单词认词根后面带 0 到 4 个字母（resilient / resilience 的词根不同，不去猜）
  const escaped = stem.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
  const re = stem.includes(' ') ? new RegExp(`\\b(${escaped})\\b`, 'i') : new RegExp(`\\b(${escaped}[a-z]{0,4})\\b`, 'i')
  return sentence.replace(re, '<vocab>$1</vocab>')
}
function readExamples(root: Record<string, unknown>, word: string, origin: string): Example[] {
  const pairs = asArr(asObj(root.blng_sents_part)?.['sentence-pair'])
  const out: Example[] = []
  for (const p of pairs) {
    const o = asObj(p)
    if (!o) continue
    const en = cleanText(o.sentence, MAX_EXAMPLE_EN)
    const cn = cleanText(o['sentence-translation'], MAX_EXAMPLE_CN)
    if (!en || !cn || en.endsWith('…')) continue
    if (en.split(' ').length > MAX_EXAMPLE_WORDS) continue
    const param = audioParam(o['sentence-speech'])
    const ex: Example = { kind: 'normal', en: highlight(en, word), cn }
    // 句子朗读只有一种口音，美英都用它
    if (param) ex.audioUs = ex.audioUk = voiceUrl(param, origin)
    out.push(ex)
    if (out.length >= MAX_EXAMPLES) break
  }
  return out
}
/** 近义词，按词性分组（有道的 syno 字段）；比词典本身的释义少见，很多词没有 */
function readSynonyms(root: Record<string, unknown>): Synonym[] {
  const out: Synonym[] = []
  for (const s of asArr(asObj(root.syno)?.synos)) {
    const syno = asObj(asObj(s)?.syno)
    if (!syno) continue
    const words = asArr(syno.ws).map((w) => cleanText(asObj(w)?.w, 30)).filter(Boolean).slice(0, MAX_SYNO_WORDS)
    if (words.length === 0) continue
    out.push({ pos: cleanText(syno.pos, 10), words, cn: cleanText(syno.tran, 60) })
    if (out.length >= MAX_SYNO_GROUPS) break
  }
  return out
}
/** 词形变化／派生词（有道的 rel_word 字段），如 abandon 的 abandoned（adj.）、abandonment（n.） */
function readForms(root: Record<string, unknown>): WordForm[] {
  const out: WordForm[] = []
  for (const r of asArr(asObj(root.rel_word)?.rels)) {
    const rel = asObj(asObj(r)?.rel)
    if (!rel) continue
    const pos = cleanText(rel.pos, 10)
    for (const w of asArr(rel.words)) {
      const o = asObj(w)
      const word = cleanText(o?.word, 40)
      if (!word) continue
      out.push({ pos, word, cn: cleanText(o?.tran, 60) })
      if (out.length >= MAX_FORMS) return out
    }
  }
  return out
}
/** 词源（有道的 etym 字段）：一段来历说明，很多生僻词、短语没有 */
function readEtymology(root: Record<string, unknown>): string {
  const zh = asArr(asObj(asObj(root.etym)?.etyms)?.zh)
  return cleanText(asObj(zh[0])?.value, MAX_ETYM)
}
/**
 * 补充例句：柯林斯词典（有道的 collins 字段）里按词性列出的例句，结构比 blng_sents_part 深很多层。
 * 只在 readExamples 给的不够 MAX_EXAMPLES 条时才用来补，不是主要来源；这里没有朗读地址。
 */
function readCollinsExamples(root: Record<string, unknown>, word: string): Example[] {
  const out: Example[] = []
  for (const ce of asArr(asObj(root.collins)?.collins_entries)) {
    for (const entry of asArr(asObj(asObj(ce)?.entries)?.entry)) {
      for (const tran of asArr(asObj(entry)?.tran_entry)) {
        for (const sent of asArr(asObj(asObj(tran)?.exam_sents)?.sent)) {
          const o = asObj(sent)
          const en = cleanText(o?.eng_sent, MAX_EXAMPLE_EN)
          const cn = cleanText(o?.chn_sent, MAX_EXAMPLE_CN)
          if (!en || !cn || en.endsWith('…')) continue
          if (en.split(' ').length > MAX_EXAMPLE_WORDS) continue
          out.push({ kind: 'normal', en: highlight(en, word), cn })
        }
      }
    }
  }
  return out
}
export function parseYoudao(json: unknown, word: string, origin = YOUDAO_ORIGIN): YoudaoResult {
  const root = asObj(json)
  if (!root) return { kind: 'unreadable' }
  const ec = asObj(root.ec)
  const first = asObj(asArr(ec?.word)[0])
  // 没有 ec 就是词典里没有这个词（接口照样返回 200）。顶层的 input 在，才说明这确实是查词接口的回复
  if (!first) return typeof root.input === 'string' || asObj(root.meta) ? { kind: 'missing' } : { kind: 'unreadable' }
  const senses = readSenses(first)
  if (senses.length === 0) return { kind: 'missing' }
  const us = asStr(first.usphone)
  const uk = asStr(first.ukphone)
  const usParam = audioParam(first.usspeech)
  const ukParam = audioParam(first.ukspeech)
  const tags = asArr(ec?.exam_type).map((t) => cleanText(t, 20)).filter(Boolean).slice(0, 8)
  // 例句优先用 blng_sents_part；不够 MAX_EXAMPLES 条时，从柯林斯词典的例句里补（去重，没有朗读地址）
  const examples = readExamples(root, word, origin)
  if (examples.length < MAX_EXAMPLES) {
    const seen = new Set(examples.map((e) => e.en))
    for (const ex of readCollinsExamples(root, word)) {
      if (examples.length >= MAX_EXAMPLES) break
      if (seen.has(ex.en)) continue
      seen.add(ex.en)
      examples.push(ex)
    }
  }
  const synonyms = readSynonyms(root)
  const forms = readForms(root)
  const etymology = readEtymology(root)
  return {
    kind: 'ok',
    tags,
    data: {
      ipaUs: cleanText(us || uk, 60),
      ipaUk: cleanText(uk || us, 60),
      audioUs: usParam ? voiceUrl(usParam, origin) : '',
      audioUk: ukParam ? voiceUrl(ukParam, origin) : '',
      senses,
      examples,
      ...(synonyms.length > 0 ? { synonyms } : {}),
      ...(forms.length > 0 ? { forms } : {}),
      ...(etymology ? { etymology } : {})
    }
  }
}
