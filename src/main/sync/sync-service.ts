import type { SyncStatus } from '../../shared/state'
import type { BookInfo } from '../../shared/words'
import type { ShanbayApi } from '../shanbay/api'
import { MAX_BATCH } from '../shanbay/api'
import { AuthExpiredError } from '../shanbay/errors'
import { mapExamples, mapFreq, mapItem } from '../shanbay/mapper'
import type { RawExampleGroup } from '../shanbay/raw'
import { dayKey, type ProgressStore } from '../store/progress-store'
import type { WordsStore } from '../store/words-store'

export type SyncApi = Pick<ShanbayApi, 'currentBook' | 'learningItems' | 'todayItems' | 'examples' | 'extExamples' | 'freqs'>

export interface SyncDeps {
  api: SyncApi
  words: WordsStore
  progress: ProgressStore
  onStatus: (s: SyncStatus) => void
  onAuthExpired: () => void
  now?: () => number
  log?: (msg: string, e?: unknown) => void
}

const BOOK_REFRESH_MS = 7 * 24 * 3600 * 1000

const byVocab = <E>(groups: RawExampleGroup<E>[]): Map<string, E[]> =>
  new Map(groups.map((g) => [g.vocab_id, g.examples]))

export class SyncService {
  private status: SyncStatus = {
    phase: 'idle', done: 0, total: 0, lastBookSync: 0, lastTodaySync: 0, extrasDone: 0, extrasTotal: 0
  }
  private chain: Promise<void> = Promise.resolve()
  private readonly queued = new Map<string, Promise<void>>()
  /** 每次 abort 加一；任务入队时记下当时的代次，代次变了就停 */
  private epoch = 0

  constructor(private readonly d: SyncDeps) {
    this.status.lastBookSync = d.words.syncedAt
    this.status.lastTodaySync = d.progress.todayAt()
  }

  private get now(): number {
    return (this.d.now ?? Date.now)()
  }
  getStatus(): SyncStatus {
    return { ...this.status }
  }

  syncBook = (): Promise<void> => this.enqueue('book', (stop) => this.runBook(stop))
  syncToday = (): Promise<void> => this.enqueue('today', (stop) => this.runToday(stop))
  fillExtras = (): Promise<void> => this.enqueue('extras', (stop) => this.runExtras(stop))

  /**
   * 启动时先请求一次当前词书：确认登录态还有效，也能发现你在扇贝里换了书。
   * 然后按需同步：没词库、换了书或超过 7 天就刷新整本，今天还没拉过就拉今日列表，最后后台补例句。
   * 登录失效或没连上网时到此为止，本地词库照常可用。
   */
  async startup(): Promise<void> {
    const epoch = this.epoch
    const { words, progress } = this.d
    const check = await this.check()
    // 登录失效或网络不通：后面的请求注定失败，不必再发，本地词库照常使用
    if (check === 'auth' || check === 'offline' || this.epoch !== epoch) return
    const stale = words.count() === 0 || this.now - words.syncedAt > BOOK_REFRESH_MS
    if (check === 'changed' || stale) await this.syncBook()
    if (this.epoch !== epoch) return
    if (!progress.todayComplete(this.now)) await this.syncToday()
    if (this.epoch !== epoch) return
    await this.fillExtras()
  }

  /** 校验账号：ok 没变化；changed 换了词书；auth 登录失效；offline 没连上（不影响本地使用） */
  private check(): Promise<'ok' | 'changed' | 'auth' | 'offline'> {
    let result: 'ok' | 'changed' | 'auth' | 'offline' = 'ok'
    return this.enqueue('check', async () => {
      try {
        const book = await this.d.api.currentBook()
        const known = this.d.words.book
        if (known && known.id !== book.id) result = 'changed'
        else this.d.words.setBook(book)
      } catch (e) {
        if (e instanceof AuthExpiredError) {
          result = 'auth'
          throw e
        }
        this.d.log?.('启动时校验词书失败，先用本地词库', e)
        result = 'offline'
      }
    }).then(() => result)
  }

  /** 跨天后刷新今日列表（由外部定时调用） */
  refreshIfStale(): Promise<void> {
    if (this.d.progress.todayComplete(this.now) || !this.d.words.book) return Promise.resolve()
    return this.syncToday()
  }

  /** 退出登录时中止已在排队和运行的任务；之后新提交的任务不受影响 */
  abort(): void {
    this.epoch++
  }

  private enqueue(kind: string, job: (stop: () => boolean) => Promise<void>): Promise<void> {
    const existing = this.queued.get(kind)
    if (existing) return existing
    const epoch = this.epoch
    const stop = (): boolean => this.epoch !== epoch
    const run = this.chain.then(async () => {
      try {
        if (stop()) return
        await job(stop)
        this.status = { ...this.status, error: undefined }
      } catch (e) {
        this.fail(e)
      } finally {
        this.queued.delete(kind)
        this.set({ phase: 'idle' })
      }
    })
    this.chain = run
    this.queued.set(kind, run)
    return run
  }

  private fail(e: unknown): void {
    this.d.log?.('同步失败', e)
    if (e instanceof AuthExpiredError) {
      this.status = { ...this.status, error: '登录已过期，请重新登录' }
      this.d.onAuthExpired()
    } else {
      this.status = { ...this.status, error: (e as Error).message }
    }
  }

  private set(patch: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...patch }
    this.d.onStatus(this.getStatus())
  }

  private async runBook(stop: () => boolean): Promise<void> {
    this.set({ phase: 'book', done: 0, total: 0 })
    const book = await this.d.api.currentBook()
    // 先确认这本书取得到数据再切换：取不到（比如扇贝返回 404/一直 412）就保持现状，
    // 不会出现“当前书已经换了，词库却是半成品”的状态。各本书的词分开保存，换书不清空。
    let page = 1
    let pages = 1
    const first = await this.d.api.learningItems(book.id, 1)
    this.d.words.setBook(book)
    while (page <= pages && !stop()) {
      const r = page === 1 ? first : await this.d.api.learningItems(book.id, page)
      this.d.words.upsert(r.objects.map(mapItem))
      pages = Math.max(1, Math.ceil(r.total / (r.ipp || 50)))
      this.set({ done: Math.min(page * (r.ipp || 50), r.total), total: r.total })
      if (r.objects.length === 0) break
      page++
    }
    if (stop()) return
    this.d.words.markSynced(this.now)
    this.set({ lastBookSync: this.now })
  }

  private async bookInfo(): Promise<BookInfo> {
    const known = this.d.words.book
    if (known) return known
    const book = await this.d.api.currentBook()
    this.d.words.setBook(book)
    return book
  }

  private async runToday(stop: () => boolean): Promise<void> {
    this.set({ phase: 'today', done: 0, total: 0 })
    const book = await this.bookInfo()
    const ids = new Set<string>()
    let expected = 0
    for (const type of ['REVIEW', 'NEW'] as const) {
      let page = 1
      let pages = 1
      while (page <= pages && !stop()) {
        const r = await this.d.api.todayItems(book.id, type, page)
        const words = r.objects.map(mapItem)
        this.d.words.upsert(words)
        for (const w of words) ids.add(w.id)
        pages = Math.max(1, Math.ceil(r.total / (r.ipp || 50)))
        if (page === 1) expected += r.total
        this.set({ done: ids.size })
        if (r.objects.length === 0) break
        page++
      }
    }
    if (stop()) return
    this.d.progress.setToday(dayKey(this.now), [...ids], this.now, expected)
    this.set({ lastTodaySync: this.now })
  }

  private async runExtras(stop: () => boolean): Promise<void> {
    const { words, progress, api } = this.d
    const book = words.book
    if (!book) return
    const failed = new Set<string>()
    const total = words.extrasPending()
    this.set({ phase: 'extras', extrasDone: 0, extrasTotal: total })
    let done = 0
    while (!stop()) {
      const ids = words.needExtras(MAX_BATCH, progress.todayIds(), failed)
      if (ids.length === 0) break
      try {
        const normal = byVocab(await api.examples(ids, book.dictionaryId))
        const exam = byVocab(await api.extExamples(ids, book.dictionaryId))
        const freq = new Map((await api.freqs(ids, book.id)).map((f) => [f.id, f]))
        for (const id of ids) {
          words.setExtras(id, mapExamples(exam.get(id), normal.get(id)), mapFreq(freq.get(id)), this.now)
        }
        done += ids.length
        this.set({ extrasDone: done })
      } catch (e) {
        if (e instanceof AuthExpiredError) throw e
        // 这一批失败（比如服务端偶发 5xx），本轮跳过，下次启动再补
        this.d.log?.('补全例句失败，跳过这一批', e)
        for (const id of ids) failed.add(id)
      }
    }
  }
}
