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
describe('parseYoudao：近义词、词形变化、词源——有道给了才有，不是每个词都有', () => {
  it('近义词：按词性分组，每组的词和共同释义；组数和每组的词数超过上限都截断', () => {
    const e = entry({
      syno: {
        synos: [
          { syno: { pos: 'n.', ws: [{ w: 'a1' }, { w: 'a2' }, { w: 'a3' }, { w: 'a4' }, { w: 'a5' }, { w: 'a6' }, { w: 'a7' }], tran: '自编近义一' } },
          { syno: { pos: 'vt.', ws: [{ w: 'b1' }], tran: '自编近义二' } },
          { syno: { pos: 'adj.', ws: [{ w: 'c1' }], tran: '自编近义三' } },
          { syno: { pos: 'adv.', ws: [{ w: 'd1' }], tran: '自编近义四' } },
          { syno: { pos: 'extra', ws: [{ w: 'e1' }], tran: '第五组，应该被截掉' } }
        ]
      }
    })
    const r = parseYoudao(e, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.synonyms).toHaveLength(4)
    expect(r.data.synonyms?.[0]).toEqual({ pos: 'n.', words: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'], cn: '自编近义一' })
    expect(r.data.synonyms?.map((s) => s.pos)).toEqual(['n.', 'vt.', 'adj.', 'adv.'])
  })
  it('没有 syno 字段，或者这组一个词都读不出来：不会出现空的分组', () => {
    const r1 = parseYoudao(entry(), 'sample')
    if (r1.kind !== 'ok') throw new Error('应该查到')
    expect(r1.data.synonyms).toBeUndefined()
    const r2 = parseYoudao(entry({ syno: { synos: [{ syno: { pos: 'n.', ws: [], tran: '一个词都没有' } }] } }), 'sample')
    if (r2.kind !== 'ok') throw new Error('应该查到')
    expect(r2.data.synonyms).toBeUndefined()
  })
  it('词形变化：按词性分组摊平成一条一条；总数超过上限截断', () => {
    const e = entry({
      rel_word: {
        rels: [
          { rel: { pos: 'adj.', words: [{ word: 'sampled', tran: '自编词形一' }] } },
          { rel: { pos: 'n.', words: [{ word: 'sampler', tran: '自编词形二' }, { word: 'sampling', tran: '自编词形三' }] } }
        ]
      }
    })
    const r = parseYoudao(e, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.forms).toEqual([
      { pos: 'adj.', word: 'sampled', cn: '自编词形一' },
      { pos: 'n.', word: 'sampler', cn: '自编词形二' },
      { pos: 'n.', word: 'sampling', cn: '自编词形三' }
    ])
    const many = entry({ rel_word: { rels: [{ rel: { pos: 'n.', words: Array.from({ length: 10 }, (_, i) => ({ word: `f${i}`, tran: '' })) } }] } })
    const r2 = parseYoudao(many, 'sample')
    if (r2.kind !== 'ok') throw new Error('应该查到')
    expect(r2.data.forms).toHaveLength(6)
  })
  it('词源：读一段话；超过上限截断并带省略号；没有就不出现', () => {
    const e = entry({ etym: { etyms: { zh: [{ value: '自编的词源说明。' }] } } })
    const r = parseYoudao(e, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.etymology).toBe('自编的词源说明。')
    const long = parseYoudao(entry({ etym: { etyms: { zh: [{ value: 'x'.repeat(300) }] } } }), 'sample')
    if (long.kind !== 'ok') throw new Error('应该查到')
    expect(long.data.etymology).toHaveLength(221)
    expect(long.data.etymology?.endsWith('…')).toBe(true)
    const none = parseYoudao(entry(), 'sample')
    if (none.kind !== 'ok') throw new Error('应该查到')
    expect(none.data.etymology).toBeUndefined()
  })
  it('syno/rel_word/etym 字段类型乱了：不抛错，读不出来就是没有这几项', () => {
    const e = entry({ syno: 'oops', rel_word: { rels: 'oops' }, etym: { etyms: 'oops' } })
    const r = parseYoudao(e, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.synonyms).toBeUndefined()
    expect(r.data.forms).toBeUndefined()
    expect(r.data.etymology).toBeUndefined()
  })
})
describe('parseYoudao：例句不够 5 句时，从柯林斯词典里补', () => {
  const collinsOf = (sents: Array<{ eng_sent: string; chn_sent: string }>) => ({
    collins_entries: [{ entries: { entry: [{ tran_entry: [{ exam_sents: { sent: sents } }] }] } }]
  })
  it('主来源已经够 5 句：不会再去读柯林斯', () => {
    const pairs = Array.from({ length: 5 }, (_, i) => ({ sentence: `Short sample number ${i}.`, 'sentence-translation': `第 ${i} 句` }))
    const e = entry({
      blng_sents_part: { 'sentence-pair': pairs },
      collins: collinsOf([{ eng_sent: 'A collins sample sentence.', chn_sent: '柯林斯例句，不该出现' }])
    })
    const r = parseYoudao(e, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.examples).toHaveLength(5)
    expect(r.data.examples.some((x) => x.cn.includes('柯林斯'))).toBe(false)
  })
  it('主来源不够：从柯林斯补到 5 句为止；补的没有朗读地址；和主来源重复的会去重；一样过滤太长、没译文的', () => {
    const e = entry({
      blng_sents_part: { 'sentence-pair': [{ sentence: 'This is a sample sentence for testing.', 'sentence-translation': '这是一个自编的测试句子。' }] },
      collins: collinsOf([
        { eng_sent: 'This is a sample sentence for testing.', chn_sent: '和主来源重复，应该被去重' },
        { eng_sent: 'A collins sample sentence here.', chn_sent: '柯林斯例句一' },
        { eng_sent: Array.from({ length: 30 }, () => 'word').join(' '), chn_sent: '太长了' },
        { eng_sent: 'No translation sample.', chn_sent: '' }
      ])
    })
    const r = parseYoudao(e, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.examples.map((x) => x.cn)).toEqual(['这是一个自编的测试句子。', '柯林斯例句一'])
    expect(r.data.examples[1].audioUs).toBeUndefined()
    expect(r.data.examples[1].en).toContain('<vocab>sample</vocab>')
  })
  it('collins 结构缺字段、类型乱了：不抛错，读不出来就是没有补充例句', () => {
    const e = entry({ blng_sents_part: { 'sentence-pair': [] }, collins: 'oops' })
    const r = parseYoudao(e, 'sample')
    if (r.kind !== 'ok') throw new Error('应该查到')
    expect(r.data.examples).toEqual([])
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
