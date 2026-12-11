import { describe, expect, it } from 'vitest'
import { briefMeaning, familiarityDots, freqText, pickAudio } from '../../src/renderer/src/lib/format'
import { splitHighlight } from '../../src/renderer/src/lib/highlight'

describe('splitHighlight', () => {
  it('把 <vocab> 标记的词拆成高亮片段', () => {
    expect(splitHighlight('There is now <vocab>hope</vocab> of a cure.')).toEqual([
      { text: 'There is now ', hit: false },
      { text: 'hope', hit: true },
      { text: ' of a cure.', hit: false }
    ])
  })

  it('带属性的标签、多处高亮、首尾就是高亮词', () => {
    const r = splitHighlight('<vocab root="">Saving</vocab> money and <vocab>saving</vocab>')
    expect(r.map((s) => [s.text, s.hit])).toEqual([['Saving', true], [' money and ', false], ['saving', true]])
  })

  it('其它标签会被去掉，转义字符还原；不会产生可执行的 HTML', () => {
    const r = splitHighlight('a <b>bold</b> &amp; <script>alert(1)</script><vocab>x</vocab> &lt;3')
    expect(r.map((s) => s.text).join('')).toBe('a bold & alert(1)x <3')
    expect(r.some((s) => s.text.includes('<script'))).toBe(false)
  })

  it('没有高亮标记时整句一个片段；空串返回空数组', () => {
    expect(splitHighlight('plain')).toEqual([{ text: 'plain', hit: false }])
    expect(splitHighlight('')).toEqual([])
  })
})

describe('format', () => {
  it('熟悉度圆点', () => {
    expect(familiarityDots(3)).toBe('●●●○○')
    expect(familiarityDots(0)).toBe('')
    expect(familiarityDots(9)).toBe('')
  })
  it('一行释义最多取 3 条，缺中文时用英文', () => {
    const s = [1, 2, 3, 4].map((n) => ({ pos: 'n.', cn: `义${n}`, en: '' }))
    expect(briefMeaning(s)).toBe('n. 义1  n. 义2  n. 义3')
    expect(briefMeaning([{ pos: '', cn: '', en: 'to run' }])).toBe('to run')
  })
  it('词频文案', () => {
    expect(freqText({ count: 18, years: '86-26' })).toBe('考研真题 86-26 年出现 18 次')
    expect(freqText(undefined)).toBe('')
  })
  it('按口音取音频，缺了用另一个', () => {
    expect(pickAudio('us', 'u', 'k')).toBe('u')
    expect(pickAudio('uk', 'u', 'k')).toBe('k')
    expect(pickAudio('uk', 'u', '')).toBe('u')
    expect(pickAudio('us', undefined, undefined)).toBe('')
  })
})
