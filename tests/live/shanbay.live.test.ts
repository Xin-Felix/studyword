import { describe, expect, it } from 'vitest'
import { ShanbayApi, MAX_BATCH } from '../../src/main/shanbay/api'
import { AuthExpiredError } from '../../src/main/shanbay/errors'
import { ShanbayHttp } from '../../src/main/shanbay/http'
import { mapExamples, mapFreq, mapItem } from '../../src/main/shanbay/mapper'

// 连真实扇贝接口，只做读取。没有 SHANBAY_AUTH_TOKEN 时整组跳过。
const token = process.env.SHANBAY_AUTH_TOKEN || null
const make = (t: string | null) => new ShanbayApi(new ShanbayHttp({ getToken: () => t, minIntervalMs: 300 }))

describe.skipIf(!token)('扇贝真实接口（只读）', () => {
  const api = make(token)

  it('当前词书、整本词表第一页、今日复习第一页', async () => {
    const book = await api.currentBook()
    expect(book.id).toMatch(/^\w+$/)
    expect(book.total).toBeGreaterThan(0)

    const page = await api.learningItems(book.id, 1)
    expect(page.objects).toHaveLength(Math.min(50, page.total))
    const words = page.objects.map(mapItem)
    expect(words.every((w) => w.word && w.audioUs && w.senses.length > 0)).toBe(true)
    expect(words.every((w) => w.familiarity >= 1 && w.familiarity <= 5)).toBe(true)

    const today = await api.todayItems(book.id, 'REVIEW', 1)
    expect(today.objects.length).toBeLessThanOrEqual(50)
  })

  it('一次 50 个词批量取例句、真题例句、词频，并能映射出可展示的内容', async () => {
    const book = await api.currentBook()
    const page = await api.learningItems(book.id, 2)
    const ids = page.objects.slice(0, MAX_BATCH).map((o) => o.vocab_with_senses.id)
    const normal = new Map((await api.examples(ids, book.dictionaryId)).map((g) => [g.vocab_id, g.examples]))
    const exam = new Map((await api.extExamples(ids, book.dictionaryId)).map((g) => [g.vocab_id, g.examples]))
    const freq = new Map((await api.freqs(ids, book.id)).map((g) => [g.id, g]))
    expect(normal.size).toBe(ids.length)
    expect(exam.size).toBe(ids.length)

    const mapped = ids.map((id) => mapExamples(exam.get(id), normal.get(id)))
    expect(mapped.filter((e) => e.length > 0).length).toBeGreaterThan(ids.length * 0.9)
    expect(mapped.flat().every((e) => e.en.includes('<vocab') && e.cn.length > 0)).toBe(true)
    expect(ids.some((id) => mapFreq(freq.get(id)) !== undefined)).toBe(true)
  })

  it('没有 token 或 token 无效时抛 AuthExpiredError', async () => {
    await expect(make(null).currentBook()).rejects.toBeInstanceOf(AuthExpiredError)
    await expect(make('abc.def.ghi').currentBook()).rejects.toBeInstanceOf(AuthExpiredError)
  })
})
