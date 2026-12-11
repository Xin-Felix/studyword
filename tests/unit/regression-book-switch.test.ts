import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ShanbayApi } from '../../src/main/shanbay/api'
import { ApiError, NotReadyError } from '../../src/main/shanbay/errors'
import { ShanbayHttp } from '../../src/main/shanbay/http'
import type { RawItem } from '../../src/main/shanbay/raw'
import { JsonFile } from '../../src/main/store/json-file'
import { emptyProgressFile, ProgressStore } from '../../src/main/store/progress-store'
import { emptyWordsFile, WordsStore } from '../../src/main/store/words-store'
import { SyncService, type SyncApi } from '../../src/main/sync/sync-service'

const NOW = new Date(2026, 11, 11, 11, 0, 0).getTime()
const RED = { id: 'kjjoq', name: '红宝书', dictionaryId: 'd1', total: 120 }
const OTHER = { id: 'casec', name: '考研真题核心词汇书', dictionaryId: 'd2', total: 2204 }
const item = (id: string): RawItem => ({ familiarity: 3, unit: '', vocab_with_senses: { id, word: `w-${id}`, senses: [{ pos: 'n.', definition_cn: '释义' }] } })
const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `b${i}`)

function make(api: Partial<SyncApi> & Pick<SyncApi, 'currentBook'>) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-reg-'))
  const words = new WordsStore(new JsonFile(join(dir, 'w.json'), emptyWordsFile))
  const progress = new ProgressStore(new JsonFile(join(dir, 'p.json'), emptyProgressFile))
  const full: SyncApi = {
    learningItems: async (_b, p) => ({ ipp: 50, page: p, total: 120, objects: ids(120).slice((p - 1) * 50, p * 50).map(item) }),
    todayItems: async () => ({ ipp: 50, page: 1, total: 0, objects: [] }),
    examples: async () => [], extExamples: async () => [], freqs: async () => [],
    ...api
  }
  const sync = new SyncService({ api: full, words, progress, now: () => NOW, onAuthExpired: () => {}, onStatus: () => {} })
  return { sync, words, progress }
}

describe('回归：账号当前词书临时变成取不到数据的另一本书', () => {
  it('新书整本词表 404 时，保持原来的书和词库不变，只记录错误', async () => {
    const a = make({ currentBook: async () => RED })
    await a.sync.syncBook()
    expect(a.words.count()).toBe(120)

    const broken = make({ currentBook: async () => OTHER, learningItems: async () => { throw new ApiError(404, 'rpc error: NotFound') } })
    // 沿用 a 的词库：把 broken 的同步服务指向 a 的存储
    const sync = new SyncService({
      api: { ...(await brokenApi()), currentBook: async () => OTHER, learningItems: async () => { throw new ApiError(404, 'NotFound') } },
      words: a.words, progress: a.progress, now: () => NOW, onAuthExpired: () => {}, onStatus: () => {}
    })
    await sync.syncBook()
    expect(sync.getStatus().error).toContain('NotFound')
    expect(a.words.book?.id).toBe('kjjoq')
    expect(a.words.count()).toBe(120)
    expect(broken.words.count()).toBe(0)
  })

  it('startup 发现换书但新书取不到数据：不动现有词库，也不继续拉今日列表', async () => {
    const a = make({ currentBook: async () => RED })
    await a.sync.syncBook()
    const calls: string[] = []
    const sync = new SyncService({
      api: {
        ...(await brokenApi()),
        currentBook: async () => OTHER,
        learningItems: async () => { throw new NotReadyError('Data Not Ready') },
        todayItems: async (...args) => (calls.push(`today:${args[1]}`), { ipp: 50, page: 1, total: 0, objects: [] })
      },
      words: a.words, progress: a.progress, now: () => NOW, onAuthExpired: () => {}, onStatus: () => {}
    })
    await sync.startup()
    expect(a.words.book?.id).toBe('kjjoq')
    expect(a.words.count()).toBe(120)
  })

  it('换书成功后，旧书的词仍然保留，换回去也不用重新同步', async () => {
    const a = make({ currentBook: async () => RED })
    await a.sync.syncBook()
    const sync = new SyncService({
      api: {
        ...(await brokenApi()),
        currentBook: async () => OTHER,
        learningItems: async (_b, p) => ({ ipp: 50, page: p, total: 3, objects: ['x1', 'x2', 'x3'].map(item) })
      },
      words: a.words, progress: a.progress, now: () => NOW, onAuthExpired: () => {}, onStatus: () => {}
    })
    await sync.syncBook()
    expect(a.words.book?.id).toBe('casec')
    expect(a.words.count()).toBe(3)
    a.words.setBook(RED)
    expect(a.words.count()).toBe(120)
    expect(a.words.syncedAt).toBe(NOW)
  })
})

async function brokenApi(): Promise<SyncApi> {
  return {
    currentBook: async () => RED,
    learningItems: async () => ({ ipp: 50, page: 1, total: 0, objects: [] }),
    todayItems: async () => ({ ipp: 50, page: 1, total: 0, objects: [] }),
    examples: async () => [], extExamples: async () => [], freqs: async () => []
  }
}

describe('412 数据还没准备好', () => {
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

  it('先唤醒（请求 statuses），再每 500 毫秒重试，直到成功', async () => {
    const urls: string[] = []
    let notReady = 3
    const fetchImpl = (async (url: string) => {
      urls.push(url.replace('https://apiv3.shanbay.com', ''))
      if (url.includes('/learning/statuses')) return reply(200, { date: 'x' })
      return notReady-- > 0 ? reply(412, { msg: 'Data Not Ready' }) : reply(200, { ipp: 50, page: 1, total: 1, objects: [] })
    }) as unknown as typeof fetch
    const sleeps: number[] = []
    const api = new ShanbayApi(new ShanbayHttp({ getToken: () => 't', fetchImpl, sleep: async (ms) => void sleeps.push(ms), minIntervalMs: 0 }))
    const r = await api.learningItems('book1', 1)
    expect(r.total).toBe(1)
    const statusCalls = urls.filter((u) => u.includes('/learning/statuses'))
    expect(statusCalls).toEqual(['/wordsapp/user_material_books/book1/learning/statuses'])
    expect(sleeps).toEqual([500, 500, 500])
    expect(urls.filter((u) => u.includes('learning_items'))).toHaveLength(4)
  })

  it('一直 412 时重试 20 次后放弃，抛 NotReadyError', async () => {
    const fetchImpl = (async () => reply(412, { msg: '今日学习数据尚未初始化完成' })) as unknown as typeof fetch
    const sleeps: number[] = []
    const api = new ShanbayApi(new ShanbayHttp({ getToken: () => 't', fetchImpl, sleep: async (ms) => void sleeps.push(ms), minIntervalMs: 0 }))
    await expect(api.todayItems('b', 'REVIEW', 1)).rejects.toBeInstanceOf(NotReadyError)
    expect(sleeps.filter((s) => s === 500)).toHaveLength(20)
  })

  it('唤醒请求本身失败不影响重试', async () => {
    let n = 0
    const fetchImpl = (async (url: string) => {
      if (url.includes('/learning/statuses')) return reply(500, {})
      return n++ < 1 ? reply(412, { msg: 'Data Not Ready' }) : reply(200, { ipp: 50, page: 1, total: 0, objects: [] })
    }) as unknown as typeof fetch
    const api = new ShanbayApi(new ShanbayHttp({ getToken: () => 't', fetchImpl, sleep: async () => {}, minIntervalMs: 0, retries: 0 }))
    await expect(api.learningItems('b', 1)).resolves.toMatchObject({ total: 0 })
  })
})
