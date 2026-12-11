import type { Rating } from '../../shared/progress'
import type { WritebackStatus } from '../../shared/state'
import type { ShanbayApi } from '../shanbay/api'
import { ApiError, AuthExpiredError } from '../shanbay/errors'
import { buildSnapshot, checkLearningSync, SnapshotError } from '../shanbay/snapshot'
import type { OutboxEvent, OutboxStore } from '../store/outbox-store'
import { dayKey } from '../store/progress-store'

export type WritebackApi = Pick<ShanbayApi, 'learningSync' | 'putLearningSync'>

export interface WritebackDeps {
  api: WritebackApi
  outbox: OutboxStore
  /** 浮窗当前用的词书；还没有词书时为 null */
  bookId: () => string | null
  /** 这个词是不是今天排给用户的：不是的话扇贝没有对应的今日任务，评分不用记 */
  inToday: (id: string) => boolean
  enabled: () => boolean
  onStatus: (s: WritebackStatus) => void
  onAuthExpired: () => void
  now?: () => number
  log?: (msg: string, e?: unknown) => void
  debounceMs?: number
}

/** 评分后等几秒再上报，把连着点的几个词合成一次读写 */
export const DEBOUNCE_MS = 5_000
/** 评分隔了这么久还没报出去，就不再套到扇贝今天的状态上 */
export const MAX_AGE_MS = 6 * 3600 * 1000
/** 暂时失败（断网、5xx）后的重试间隔，用完最后一个后一直按它重试 */
export const RETRY_MS = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000]

/**
 * 把浮窗上的评分写回扇贝。
 *
 * 每一轮：读扇贝今天还没学完的词的最新状态 → 把攒下的评分按网页端的规则折算上去 → 整份快照 PUT 回去。
 * 读和写之间只隔一次限流间隔，缩小和手机/网页端同时在背词时互相覆盖的时间窗。
 * 评分先落盘，断网、重启都不丢；超过 6 小时的评分作废。
 */
export class WritebackService {
  private chain: Promise<void> = Promise.resolve()
  private timer: ReturnType<typeof setTimeout> | null = null
  private error: string | undefined
  private failures = 0
  private pauseUntil = 0
  /** reset() 每调一次加一：一轮读写开始后如果账号变了（退出登录、换号），这一轮就不再写 */
  private epoch = 0

  constructor(private readonly d: WritebackDeps) {}

  private get now(): number {
    return (this.d.now ?? Date.now)()
  }

  /** 浮窗评分后调用。没开同步、或这个词今天不在扇贝的列表里，就什么也不做 */
  record(id: string, rating: Rating): void {
    const book = this.d.bookId()
    if (!this.d.enabled() || !book || !this.d.inToday(id)) return
    this.d.outbox.add(id, rating, this.now, book)
    this.notify()
    // 从第一条评分起固定等一会儿，不因为后面的评分一直顺延
    if (!this.timer) this.schedule(this.d.debounceMs ?? DEBOUNCE_MS)
  }

  /** 马上处理攒下的评分。启动、定时、设置页的“立即同步”都走这里，同一时间只跑一轮，不会抛错 */
  flush(): Promise<void> {
    this.clearTimer()
    this.chain = this.chain.then(() => this.run()).catch((e) => this.d.log?.('同步评分到扇贝：意外错误', e))
    return this.chain
  }

  /** 退出登录或换账号：攒下的评分属于上一个账号，全部作废；同时解除失败后的暂停 */
  reset(): void {
    this.epoch++
    this.clearTimer()
    this.d.outbox.clear()
    this.error = undefined
    this.failures = 0
    this.pauseUntil = 0
    this.notify()
  }

  getStatus(): WritebackStatus {
    const rep = this.d.outbox.reported()
    return {
      pending: this.d.outbox.size(),
      todayWords: rep && rep.date === dayKey(this.now) ? rep.words : 0,
      lastAt: rep?.at ?? 0,
      error: this.error
    }
  }

  notify(): void {
    this.d.onStatus(this.getStatus())
  }

  dispose(): void {
    this.clearTimer()
  }

  private async run(): Promise<void> {
    const epoch = this.epoch
    let batch: OutboxEvent[] = []
    try {
      if (!this.d.enabled()) {
        this.d.outbox.clear()
        return
      }
      if (this.now < this.pauseUntil) {
        this.schedule(this.pauseUntil - this.now)
        return
      }
      const book = this.d.bookId()
      const all = this.d.outbox.pending(this.now, MAX_AGE_MS)
      // 评分时用的词书和现在不是同一本：套不到这本书上
      this.d.outbox.remove(all.filter((e) => e.book !== book).map((e) => e.seq))
      batch = all.filter((e) => e.book === book)
      if (!book || batch.length === 0) return
      await this.send(book, batch, epoch)
    } catch (e) {
      if (epoch === this.epoch) this.fail(e, batch)
    } finally {
      this.notify()
    }
  }

  private async send(book: string, batch: OutboxEvent[], epoch: number): Promise<void> {
    const state = checkLearningSync(await this.d.api.learningSync(book))
    const snap = buildSnapshot(state, batch)
    if (snap.body) {
      // 读完之后账号换了（reset 已清掉队列），或用户把开关关了：一个字节也不写
      if (epoch !== this.epoch) return
      if (!this.d.enabled()) {
        this.d.outbox.clear()
        return
      }
      await this.d.api.putLearningSync(book, snap.body)
      this.d.outbox.markReported(dayKey(this.now), snap.changes.length, this.now)
    }
    this.d.outbox.remove(batch.map((e) => e.seq))
    this.error = undefined
    this.failures = 0
  }

  private fail(e: unknown, batch: OutboxEvent[]): void {
    this.d.log?.('同步评分到扇贝失败', e)
    if (e instanceof AuthExpiredError) {
      // 评分留着，重新登录时 reset() 会清掉（不确定是不是同一个账号）
      this.error = '登录已过期，评分暂时只保存在本机'
      this.d.onAuthExpired()
    } else if (e instanceof SnapshotError) {
      this.giveUp(batch, `扇贝返回的数据和预期的不一致，已暂停同步（${e.message}）`)
    } else if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 412 && e.status !== 429) {
      this.giveUp(batch, `扇贝没有接受这次同步（HTTP ${e.status}：${e.message}）`)
    } else {
      // 断网、超时、5xx、429、412：评分留在队列里，隔一会儿重试
      this.error = '暂时没连上扇贝，稍后自动重试'
      this.schedule(RETRY_MS[Math.min(this.failures++, RETRY_MS.length - 1)])
    }
  }

  /** 同一批评分再发多少次结果都一样：丢掉它们，半小时内不再尝试，免得反复撞墙 */
  private giveUp(batch: OutboxEvent[], message: string): void {
    this.d.outbox.remove(batch.map((e) => e.seq))
    this.error = message
    this.pauseUntil = this.now + 30 * 60_000
  }

  private schedule(ms: number): void {
    this.clearTimer()
    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush()
    }, ms)
    this.timer.unref?.()
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}
