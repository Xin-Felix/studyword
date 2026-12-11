import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AuthExpiredError, ApiError } from '../../src/main/shanbay/errors'
import type { RawItem } from '../../src/main/shanbay/raw'
import { SyncService, type SyncApi } from '../../src/main/sync/sync-service'
import { JsonFile } from '../../src/main/store/json-file'
import { emptyProgressFile, ProgressStore } from '../../src/main/store/progress-store'
import { emptyWordsFile, WordsStore } from '../../src/main/store/words-store'

const NOW = new Date(2026, 11, 10, 9, 0, 0).getTime()
const item = (id: string, familiarity?: number): RawItem => ({
  familiarity,
  unit: '',
  vocab_with_senses: { id, word: `w-${id}`, senses: [{ pos: 'n.', definition_cn: '释义' }] }
})
const ids = (prefix: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${prefix}${i}`)

function fakeApi(over: Partial<SyncApi> = {}): SyncApi & { calls: string[] } {
  const calls: string[] = []
  const book = ids('b', 120)
  const page = (all: string[], p: number, fam?: number) => ({
    ipp: 50, page: p, total: all.length, objects: all.slice((p - 1) * 50, p * 50).map((id) => item(id, fam))
  })
  return {
    calls,
    currentBook: async () => ({ id: 'book', name: '测试词书', dictionaryId: 'dict', total: 120 }),
    learningItems: async (_b, p) => (calls.push(`book:${p}`), page(book, p, 4)),
    todayItems: async (_b, t, p) => (calls.push(`today:${t}:${p}`), page(t === 'REVIEW' ? ['b5', 'b60', 'new1'] : ['new2'], p)),
    // 故意把返回顺序倒过来：必须按 vocab_id 对应，不能按下标
    examples: async (idList) => idList.slice().reverse().map((id) => ({ vocab_id: id, examples: [{ content_en: `en ${id}`, content_cn: `cn ${id}` }] })),
    extExamples: async (idList) => idList.map((id) => ({ vocab_id: id, examples: [] })),
    freqs: async (idList) => idList.map((id) => ({ id, freqs: id === 'b7' ? [{ freq: 9, type: 0, years: '86-26' }] : [] })),
    ...over
  }
}

function setup(api: SyncApi) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-sync-'))
  const words = new WordsStore(new JsonFile(join(dir, 'w.json'), emptyWordsFile))
  const progress = new ProgressStore(new JsonFile(join(dir, 'p.json'), emptyProgressFile))
  const statuses: string[] = []
  const onAuthExpired = vi.fn()
  const sync = new SyncService({
    api, words, progress, now: () => NOW, onAuthExpired,
    onStatus: (s) => statuses.push(`${s.phase}:${s.done}/${s.total}`)
  })
  return { sync, words, progress, statuses, onAuthExpired }
}

describe('SyncService', () => {
  it('syncBook：按总数翻页拉完整本词表，并记录词书和同步时间', async () => {
    const api = fakeApi()
    const { sync, words } = setup(api)
    await sync.syncBook()
    expect(api.calls).toEqual(['book:1', 'book:2', 'book:3'])
    expect(words.count()).toBe(120)
    expect(words.book?.name).toBe('测试词书')
    expect(words.syncedAt).toBe(NOW)
    expect(words.get('b5')?.familiarity).toBe(4)
    expect(sync.getStatus()).toMatchObject({ phase: 'idle', done: 120, total: 120, lastBookSync: NOW })
  })

  it('syncToday：合并 REVIEW 和 NEW，不覆盖已有熟悉度，新词也入库', async () => {
    const { sync, words, progress } = setup(fakeApi())
    await sync.syncBook()
    await sync.syncToday()
    expect(progress.todayIds().sort()).toEqual(['b5', 'b60', 'new1', 'new2'])
    expect(progress.todayDate()).toBe('2026-12-10')
    expect(words.get('b5')?.familiarity).toBe(4)
    expect(words.get('new1')).toBeDefined()
  })

  it('fillExtras：分批补例句，今日词优先，按 vocab_id 对应，没真题时用普通例句', async () => {
    const { sync, words, progress } = setup(fakeApi())
    await sync.syncBook()
    await sync.syncToday()
    await sync.fillExtras()
    expect(words.extrasPending()).toBe(0)
    expect(words.get('b5')?.examples?.[0]).toMatchObject({ kind: 'normal', en: 'en b5', cn: 'cn b5' })
    expect(words.get('b7')?.freq).toEqual({ count: 9, years: '86-26', kind: '考研' })
    expect(words.get('b8')?.freq).toBeUndefined()
    expect(progress.todayIds()).toContain('new1')
    expect(words.get('new1')?.extrasAt).toBe(NOW)
  })

  it('某一批失败时跳过继续，其余批次照常补全；失败的词留到下次', async () => {
    const api = fakeApi({
      examples: async (idList) => {
        if (idList.includes('b0')) throw new ApiError(500, 'boom')
        return idList.map((id) => ({ vocab_id: id, examples: [] }))
      }
    })
    const { sync, words } = setup(api)
    await sync.syncBook()
    await sync.fillExtras()
    expect(words.extrasPending()).toBe(50)
    expect(words.get('b0')?.extrasAt).toBeUndefined()
    expect(words.get('b100')?.extrasAt).toBe(NOW)
  })

  it('登录过期时中止、记录错误并通知', async () => {
    const api = fakeApi({ learningItems: async () => { throw new AuthExpiredError() } })
    const { sync, onAuthExpired, words } = setup(api)
    await sync.syncBook()
    expect(onAuthExpired).toHaveBeenCalledTimes(1)
    expect(sync.getStatus().error).toContain('登录')
    expect(words.syncedAt).toBe(0)
  })

  it('同一类任务并发调用只执行一次', async () => {
    const api = fakeApi()
    const { sync } = setup(api)
    await Promise.all([sync.syncBook(), sync.syncBook()])
    expect(api.calls.filter((c) => c.startsWith('book:'))).toHaveLength(3)
  })

  it('startup：首次同步全部；已是最新时只补例句', async () => {
    const api = fakeApi()
    const a = setup(api)
    await a.sync.startup()
    expect(a.words.count()).toBe(122)
    expect(a.progress.todayDate()).toBe('2026-12-10')
    expect(a.words.extrasPending()).toBe(0)
    api.calls.length = 0
    await a.sync.startup()
    expect(api.calls).toEqual([])
  })

  it('今日列表没拉完整（数量少于服务端总数）时，下次启动会重新拉取', async () => {
    const a = setup(fakeApi())
    await a.sync.syncBook()
    // 模拟上次中途失败留下的半成品：只存了 2 个，而服务端说有 1000 个
    a.progress.setToday('2026-12-10', ['b1', 'b2'], NOW, 1000)
    expect(a.progress.todayComplete(NOW)).toBe(false)
    const api = fakeApi()
    const again = new SyncService({
      api, words: a.words, progress: a.progress, now: () => NOW, onAuthExpired: () => {}, onStatus: () => {}
    })
    await again.startup()
    expect(api.calls.some((c) => c.startsWith('today:'))).toBe(true)
    expect(a.progress.todayComplete(NOW)).toBe(true)
    expect(a.progress.todayIds().length).toBe(4)
  })

  it('今日列表完整时，同一天内不再重复拉取', async () => {
    const a = setup(fakeApi())
    await a.sync.syncBook()
    await a.sync.syncToday()
    expect(a.progress.todayComplete(NOW)).toBe(true)
    const api = fakeApi()
    const again = new SyncService({
      api, words: a.words, progress: a.progress, now: () => NOW, onAuthExpired: () => {}, onStatus: () => {}
    })
    await again.startup()
    expect(api.calls.some((c) => c.startsWith('today:'))).toBe(false)
  })

  it('startup 时登录已失效：不再继续同步，本地词库原样保留', async () => {
    const a = setup(fakeApi())
    await a.sync.syncBook()
    const dead = fakeApi({ currentBook: async () => { throw new AuthExpiredError() } })
    const b = new SyncService({ api: dead, words: a.words, progress: a.progress, now: () => NOW + 10 * 86_400_000,
      onAuthExpired: a.onAuthExpired, onStatus: () => {} })
    await b.startup()
    expect(a.onAuthExpired).toHaveBeenCalledTimes(1)
    expect(dead.calls).toEqual([])
    expect(a.words.count()).toBe(120)
  })

  it('startup 时网络不通：安静地跳过，不报错，不动本地词库', async () => {
    const a = setup(fakeApi())
    await a.sync.syncBook()
    const offline = fakeApi({ currentBook: async () => { throw new TypeError('fetch failed') } })
    const b = new SyncService({ api: offline, words: a.words, progress: a.progress, now: () => NOW + 10 * 86_400_000,
      onAuthExpired: a.onAuthExpired, onStatus: () => {} })
    await b.startup()
    expect(b.getStatus().error).toBeUndefined()
    expect(a.onAuthExpired).not.toHaveBeenCalled()
    expect(offline.calls).toEqual([])
    expect(a.words.count()).toBe(120)
  })

  it('startup 发现在扇贝里换了词书：清掉旧书的词，重新同步', async () => {
    const a = setup(fakeApi())
    await a.sync.syncBook()
    expect(a.words.get('b5')).toBeDefined()
    const other = fakeApi({
      currentBook: async () => ({ id: 'other', name: '另一本', dictionaryId: 'dict2', total: 3 }),
      learningItems: async (_b, p) => ({ ipp: 50, page: p, total: 3, objects: ['n1', 'n2', 'n3'].map((id) => item(id, 2)) }),
      todayItems: async () => ({ ipp: 50, page: 1, total: 0, objects: [] }),
      examples: async () => [], extExamples: async () => [], freqs: async () => []
    })
    const b = new SyncService({ api: other, words: a.words, progress: a.progress, now: () => NOW,
      onAuthExpired: () => {}, onStatus: () => {} })
    await b.startup()
    expect(a.words.book?.id).toBe('other')
    expect(a.words.count()).toBe(3)
    expect(a.words.get('b5')).toBeUndefined()
  })

  it('重启后从本地恢复“上次同步时间”', async () => {
    const a = setup(fakeApi())
    await a.sync.syncBook()
    await a.sync.syncToday()
    const again = new SyncService({
      api: fakeApi(), words: a.words, progress: a.progress, now: () => NOW, onAuthExpired: () => {}, onStatus: () => {}
    })
    expect(again.getStatus()).toMatchObject({ lastBookSync: NOW, lastTodaySync: NOW })
    const fresh = setup(fakeApi())
    expect(fresh.sync.getStatus()).toMatchObject({ lastBookSync: 0, lastTodaySync: 0 })
  })

  it('abort 会中止已入队的任务，但之后重新提交的任务照常运行', async () => {
    const { sync, words } = setup(fakeApi())
    await sync.syncBook()
    const pending = sync.fillExtras()
    sync.abort()
    await pending
    expect(words.extrasPending()).toBe(120)
    await sync.fillExtras()
    expect(words.extrasPending()).toBe(0)
  })
})
