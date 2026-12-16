import { describe, expect, it } from 'vitest'
import { cleanText, highlight, lookupUrl, parseSense, parseYoudao, voiceUrl, YOUDAO_ORIGIN } from '../../src/main/lookup/youdao'
// 夹具是照有道接口的结构自己编的，里面的词、释义、例句都不是有道的内容
const entry = (over: Record<string, unknown> = {}) => ({
  input: 'sample',
  ec: {
    exam_type: ['演示标签', '另一个标签'],
    word: [
      {
        usphone: 'ˈsæmpl',
        ukphone: 'ˈsɑːmpl',
        usspeech: 'sample&type=2',
        ukspeech: 'sample&type=1',
        trs: [{ tr: [{ l: { i: ['n. 自编的释义一；自编的释义二'] } }] }, { tr: [{ l: { i: ['v. 自编的动词释义'] } }] }]
      }
    ]
  },
  blng_sents_part: {
    'sentence-count': 3,
    'sentence-pair': [
      { sentence: 'This is a sample sentence for testing.', 'sentence-translation': '这是一个自编的测试句子。', 'sentence-speech': 'This+is+a+sample+sentence.&le=eng' },
      { sentence: 'Another sampled line.', 'sentence-translation': '另一句自编的话。', 'sentence-speech': 'Another+line.&le=eng' }
    ]
  },
  ...over
})
describe('lookupUrl / voiceUrl', () => {
  it('查词地址：词要编码，固定指向有道，带 le=en', () => {
    expect(lookupUrl('look up')).toBe(`${YOUDAO_ORIGIN}/jsonapi?q=look%20up&le=en&client=web`)
    expect(lookupUrl("don't")).toContain("q=don't")
    expect(lookupUrl('a&b=c#d')).toBe(`${YOUDAO_ORIGIN}/jsonapi?q=a%26b%3Dc%23d&le=en&client=web`)
  })
  it('发音地址：在固定的域名下拼参数；可以换成测试用的假服务地址', () => {
    expect(voiceUrl('sample&type=2')).toBe(`${YOUDAO_ORIGIN}/dictvoice?audio=sample&type=2`)
    expect(voiceUrl('x', 'http://127.0.0.1:9')).toBe('http://127.0.0.1:9/dictvoice?audio=x')
  })
})
describe('parseYoudao：读出释义、音标、发音、例句', () => {
  it('查到了：美英音标、美英发音地址、分词性的释义、例句，以及考试标签', () => {
    const r = parseYoudao(entry(), 'sample')
    expect(r.kind).toBe('ok')
    if (r.kind !== 'ok') return
    expect(r.data.ipaUs).toBe('ˈsæmpl')
    expect(r.data.ipaUk).toBe('ˈsɑːmpl')
    expect(r.data.audioUs).toBe(`${YOUDAO_ORIGIN}/dictvoice?audio=sample&type=2`)
    expect(r.data.audioUk).toBe(`${YOUDAO_ORIGIN}/dictvoice?audio=sample&type=1`)
    expect(r.data.senses).toEqual([
      { pos: 'n.', cn: '自编的释义一；自编的释义二', en: '' },
      { pos: 'v.', cn: '自编的动词释义', en: '' }
    ])
    expect(r.tags).toEqual(['演示标签', '另一个标签'])
    expect(r.data.examples).toHaveLength(2)
    expect(r.data.examples[0]).toMatchObject({ kind: 'normal', en: 'This is a <vocab>sample</vocab> sentence for testing.', cn: '这是一个自编的测试句子。' })
    expect(r.data.examples[0].audioUs).toBe(`${YOUDAO_ORIGIN}/dictvoice?audio=This+is+a+sample+sentence.&le=eng`)
  })
  it('只有一种音标时，两种口音都用它；没有发音参数时发音地址是空串', () => {
    const e = entry()
    const w = (e.ec.word as Record<string, unknown>[])[0]
    delete w.ukphone
    delete w.ukspeech
    delete w.usspeech
    const r = parseYoudao(e, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.ipaUk).toBe('ˈsæmpl')
    expect(r.data.audioUs).toBe('')
    expect(r.data.audioUk).toBe('')
  })
  it('没有 ec（词典里没有）：missing，哪怕有顶层的 input；没有任何查词接口该有的字段：unreadable', () => {
    expect(parseYoudao({ input: 'zzzz', lang: 'en', le: 'en', meta: { input: 'zzzz' } }, 'zzzz').kind).toBe('missing')
    expect(parseYoudao({ input: 'zzzz' }, 'zzzz').kind).toBe('missing')
    expect(parseYoudao({ hello: 1 }, 'x').kind).toBe('unreadable')
    for (const junk of [null, undefined, 'x', 7, [], true]) expect(parseYoudao(junk, 'x').kind).toBe('unreadable')
  })
  it('ec 在、但读不出一条释义：当作没有这个词，不返回空的“查到了”', () => {
    expect(parseYoudao({ input: 'x', ec: { word: [{ trs: [] }] } }, 'x').kind).toBe('missing')
    expect(parseYoudao({ input: 'x', ec: { word: [{ trs: [{ tr: [{ l: { i: [''] } }] }] }] } }, 'x').kind).toBe('missing')
    expect(parseYoudao({ input: 'x', ec: { word: [] } }, 'x').kind).toBe('missing')
  })
  it('字段类型乱了不抛错：能读多少读多少', () => {
    const e = entry({ blng_sents_part: 'oops', ec: { exam_type: 'x', word: [{ usphone: 5, trs: [{ tr: [{ l: { i: ['n. 能读出的'] } }, null, 3] }, 'x', null] }] } })
    const r = parseYoudao(e, 'sample')
    expect(r.kind).toBe('ok')
    if (r.kind !== 'ok') return
    expect(r.data.senses).toEqual([{ pos: 'n.', cn: '能读出的', en: '' }])
    expect(r.data.examples).toEqual([])
    expect(r.data.ipaUs).toBe('')
    expect(r.tags).toEqual([])
  })
  it('例句：太长、没译文、被截断的丢掉，最多 5 句，不改变顺序', () => {
    const pairs = [
      { sentence: Array.from({ length: 30 }, () => 'word').join(' '), 'sentence-translation': '太长了' },
      { sentence: 'No translation here.', 'sentence-translation': '' },
      ...Array.from({ length: 8 }, (_, i) => ({ sentence: `Short sample number ${i}.`, 'sentence-translation': `第 ${i} 句` }))
    ]
    const r = parseYoudao(entry({ blng_sents_part: { 'sentence-pair': pairs } }), 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.examples.map((x) => x.cn)).toEqual(['第 0 句', '第 1 句', '第 2 句', '第 3 句', '第 4 句'])
  })
  it('第三方的文本里夹的标签、脚本、转义都不会原样留下', () => {
    const e = entry({
      blng_sents_part: { 'sentence-pair': [{ sentence: 'A <script>alert(1)</script>sample &amp; <img src=x onerror=1> here.', 'sentence-translation': '<b>粗体</b>&lt;译&gt;' }] }
    })
    const r = parseYoudao(e, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.examples[0].en).not.toMatch(/<script|<img|onerror=1>/)
    expect(r.data.examples[0].en).toContain('& ')
    expect(r.data.examples[0].cn).toBe('粗体<译>')
  })
  it('发音地址的域名永远是固定的：参数里夹带的网址、换行、空格都进不去', () => {
    const bad = ['http://evil.example/x.mp3', 'a b', 'a\nb', 'a"b', 'a<b', '../x', 'a;b', '']
    for (const p of bad) {
      const e = entry()
      ;(e.ec.word as Record<string, unknown>[])[0].usspeech = p
      const r = parseYoudao(e, 'sample')
      if (r.kind !== 'ok') throw new Error('应该查到')
      expect(r.data.audioUs, JSON.stringify(p)).toBe('')
    }
    const ok = entry()
    ;(ok.ec.word as Record<string, unknown>[])[0].usspeech = 'x&type=2&foo=bar'
    const r = parseYoudao(ok, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(new URL(r.data.audioUs).origin).toBe(YOUDAO_ORIGIN)
    expect(new URL(r.data.audioUs).pathname).toBe('/dictvoice')
  })
})
describe('parseSense / cleanText / highlight', () => {
  it('词性前缀：单个、用 & 或 / 连起来的；没有前缀就整行是释义', () => {
    expect(parseSense('adj. 形容词释义')).toEqual({ pos: 'adj.', cn: '形容词释义', en: '' })
    expect(parseSense('vt. & vi. 及物不及物')).toEqual({ pos: 'vt. & vi.', cn: '及物不及物', en: '' })
    expect(parseSense('n./v. 名词或动词')).toEqual({ pos: 'n./v.', cn: '名词或动词', en: '' })
    expect(parseSense('没有词性的一行')).toEqual({ pos: '', cn: '没有词性的一行', en: '' })
    expect(parseSense('   ')).toBeNull()
    expect(parseSense('n.')).toEqual({ pos: '', cn: 'n.', en: '' })
  })
  it('cleanText：限长加省略号；控制字符和方向控制符换成空格；非字符串当空', () => {
    expect(cleanText('x'.repeat(10), 5)).toBe('xxxxx…')
    expect(cleanText('a\u0000b\u202ec\nd', 50)).toBe('a b c d')
    for (const v of [null, undefined, 5, {}, []]) expect(cleanText(v, 10)).toBe('')
    expect(cleanText('&#65;&#x42;&bogus;', 20)).toBe('AB&bogus;')
  })
  it('highlight：只标第一处，认词根后面带 0 到 4 个字母的变形；短语原样匹配；词不在句子里就不动', () => {
    expect(highlight('He works at a bank, a bank.', 'bank')).toBe('He works at a <vocab>bank</vocab>, a bank.')
    expect(highlight('She walked home.', 'walk')).toBe('She <vocab>walked</vocab> home.')
    expect(highlight('We look up the word.', 'look up')).toBe('We <vocab>look up</vocab> the word.')
    expect(highlight('Nothing here.', 'apple')).toBe('Nothing here.')
    expect(highlight('Banking is fine.', 'bank')).toBe('<vocab>Banking</vocab> is fine.')
    expect(highlight('A <b>x</b>', 'a&b')).toBe('A <b>x</b>')
  })
})
