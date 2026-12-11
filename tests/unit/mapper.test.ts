import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mapExamples, mapFreq, mapItem } from '../../src/main/shanbay/mapper'
import type { RawExample, RawExtExample, RawFreqGroup, RawItem } from '../../src/main/shanbay/raw'

// 夹具里的词都是自编的（zorble、plinth……），结构和扇贝的响应一致，见 tests/fixtures/api
const load = <T>(name: string): T =>
  JSON.parse(readFileSync(join(__dirname, '../fixtures/api', `${name}.json`), 'utf8'))

const items = load<{ objects: RawItem[] }>('learning_items').objects
const ext = load<{ objects: { vocab_id: string; examples: RawExtExample[] }[] }>('ext_examples').objects
const normal = load<{ objects: { vocab_id: string; examples: RawExample[] }[] }>('vocab_examples').objects
const freqs = load<{ objects: RawFreqGroup[] }>('freqs').objects

describe('mapItem', () => {
  it('映射单词、音标、音频、释义和熟悉度', () => {
    const w = mapItem(items[0])
    expect(w).toMatchObject({ id: 't0001', word: 'zorble', familiarity: 5, unit: '' })
    expect(w.ipaUs).toBe("'zɔːrbl")
    expect(w.ipaUk).toBe("'zɔːbl")
    expect(w.audioUs).toMatch(/^https:\/\/media-audio1\.baydn\.com\/.+\.aac$/)
    expect(w.audioUk).not.toBe('')
    expect(w.senses[0]).toEqual({ pos: 'v.', cn: '虚构的动作一', en: '' })
    expect(w.senses).toHaveLength(2)
  })

  it('最近学的词熟悉度是 1，今日列表里没有熟悉度时记 0', () => {
    expect(mapItem(items[3]).familiarity).toBe(1)
    const noFam: RawItem = { vocab_with_senses: items[0].vocab_with_senses }
    expect(mapItem(noFam).familiarity).toBe(0)
  })

  it('缺音频或释义时不报错', () => {
    const w = mapItem({ vocab_with_senses: { id: 'x', word: 'x' } })
    expect(w).toMatchObject({ audioUs: '', ipaUs: '', senses: [] })
  })

  it('只有英文释义时也保留这个义项', () => {
    const w = mapItem({ vocab_with_senses: { id: 'x', word: 'x', senses: [{ pos: 'n.', definition_en: 'a thing' }, { pos: 'n.' }] } })
    expect(w.senses).toEqual([{ pos: 'n.', cn: '', en: 'a thing' }])
  })
})

describe('mapExamples', () => {
  const group = (id: string) => ({
    exam: ext.find((g) => g.vocab_id === id)!.examples,
    normal: normal.find((g) => g.vocab_id === id)!.examples
  })

  it('有真题例句时排在普通例句前面，并带出处和音频', () => {
    const { exam, normal: n } = group('t0002')
    const r = mapExamples(exam, n)
    expect(r.map((e) => e.kind)).toEqual(['exam', 'normal'])
    expect(r[0].source).toBe('2096年虚构考试二，新题型')
    expect(r[0].audioUs).toMatch(/^https:/)
    expect(r[0].audioUk).toMatch(/^https:/)
  })

  it('真题例句多时：过长的排到后面，短的在前，最多 3 条，普通例句插在第 2 条之后', () => {
    const { exam, normal: n } = group('t0001')
    expect(exam).toHaveLength(3)
    const r = mapExamples(exam, n)
    expect(r).toHaveLength(3)
    expect(r.map((e) => e.kind)).toEqual(['exam', 'exam', 'normal'])
    expect(r[0].en).toBe('Short <vocab>zorble</vocab> sentence one.')
    expect(r[1].en).toBe('Short <vocab>zorbled</vocab> sentence two.')
    expect(r.some((e) => e.en.startsWith('A deliberately long'))).toBe(false)
  })

  it('没有真题例句时退回普通例句', () => {
    const { exam, normal: n } = group('t0004')
    const r = mapExamples(exam, n)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ kind: 'normal' })
    expect(r[0].en).toContain('<vocab>')
  })

  it('同样长短时，相关度星级高的在前', () => {
    const mk = (en: string, star: number): RawExtExample => ({ content_en: en, content_cn: '译', star })
    const r = mapExamples([mk('Low <vocab>a</vocab>.', 3), mk('High <vocab>b</vocab>.', 5)], [])
    expect(r.map((e) => e.en)).toEqual(['High <vocab>b</vocab>.', 'Low <vocab>a</vocab>.'])
  })

  it('过长的真题例句排到后面', () => {
    const mk = (en: string, star: number): RawExtExample => ({ content_en: en, content_cn: '译', star })
    const long = mk('word '.repeat(60), 5)
    const short = mk('A short <vocab>one</vocab>.', 3)
    expect(mapExamples([long, short], []).map((e) => e.en)).toEqual([short.content_en, long.content_en])
  })

  it('缺英文或中文的例句被丢弃；全空时返回空数组', () => {
    expect(mapExamples([{ content_en: 'x', content_cn: '' }], [{ content_en: '', content_cn: 'y' }])).toEqual([])
    expect(mapExamples(undefined, undefined)).toEqual([])
  })
})

describe('mapFreq', () => {
  it('取第一条词频；没有词频返回 undefined', () => {
    expect(mapFreq(freqs.find((f) => f.id === 't0003'))).toEqual({ count: 24, years: '86-26', kind: '考研' })
    expect(mapFreq(freqs.find((f) => f.id === 't0001'))).toEqual({ count: 1, years: '86-26', kind: '考研' })
    expect(mapFreq(freqs.find((f) => f.id === 't0002'))).toBeUndefined()
    expect(mapFreq(undefined)).toBeUndefined()
  })

  it('按 type 字段区分真题类别：考研、四级、六级、高考', () => {
    const kind = (type: number) => mapFreq({ id: 'x', freqs: [{ freq: 3, type, years: '20-26' }] })?.kind
    expect([0, 1, 2, 3].map(kind)).toEqual(['考研', '四级', '六级', '高考'])
  })

  it('服务端给了不认识的类型、或没给类型：kind 是空字符串，不乱猜', () => {
    expect(mapFreq({ id: 'x', freqs: [{ freq: 3, type: 9, years: '20-26' }] })?.kind).toBe('')
    expect(mapFreq({ id: 'x', freqs: [{ freq: 3, years: '20-26' }] })?.kind).toBe('')
  })

  it('次数为 0 时当作没有', () => {
    expect(mapFreq({ id: 'x', freqs: [{ freq: 0, years: '86-26' }] })).toBeUndefined()
  })
})
