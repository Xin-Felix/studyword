import type { LookupStatus } from '../../shared/state'
import { Throttle, defaultSleep } from '../shanbay/throttle'
import type { LocalWordsStore } from '../store/local-words-store'
import { lookupUrl, parseYoudao, YOUDAO_ORIGIN } from './youdao'
/** 请求之间至少隔多久。只是个人一个人在用，比网页自己的速度慢得多，也不会批量去爬 */
export const MIN_GAP_MS = 600
/** 存的“查到了、还没看过的词”少于这个数才开始补，补到 BUFFER_HIGH 为止：平均每分钟只有几个请求 */
export const BUFFER_LOW = 30
export const BUFFER_HIGH = 50
/** 出错后第一次等多久再试，之后每次翻倍，最多等这么久 */
export const BACKOFF_BASE_MS = 30_000
export const BACKOFF_MAX_MS = 10 * 60_000
/** 连续这么多个词都读不懂，就认为接口的格式变了，停下来 */
export const MAX_FORMAT_ERRORS = 5
const TIMEOUT_MS = 10_000
const MAX_BODY_CHARS = 2_000_000
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>
export interface LookupDeps {
  words: LocalWordsStore
  /** 这个词在浮窗上出现过几次，0 表示还没看过 */
  shown: (id: string) => number
  fetch: FetchLike
  /** 现在该不该查：本地词库模式开着，并且设置里的在线查词没关 */
  enabled: () => boolean
  userAgent: string
  /** 只给开发和测试用：换成本机的假服务 */
  origin?: string
  /** 状态变了、或者有词查到了 */
  onChange: () => void
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  log?: (msg: string, e?: unknown) => void
  minGapMs?: number
  low?: number
  high?: number
}
type Outcome =
  | { kind: 'parsed'; result: ReturnType<typeof parseYoudao> }
  /** 网络、限流、服务端错误：过一会儿再试同一个词 */
  | { kind: 'retry'; message: string }
  /** 这个词的返回读不懂 */
  | { kind: 'unreadable' }
const isTimeout = (e: unknown): boolean => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
/**
 * 给本地词库里的词在线查释义。
 * - 一次只发一个请求，相邻两个请求至少隔 MIN_GAP_MS；
 * - 不是一下子把整本词书都查了：只保证有 BUFFER_LOW 到 BUFFER_HIGH 个“查到了、还没看过的词”备着，随着轮播再补；
 * - 查到的存在本机，永远不重查；在线词典里没有的也记下来，不再反复去问；
 * - 出错就退避（30 秒起，翻倍，最多 10 分钟）；连续几个词都读不懂，就停下并告诉用户。
 */
export class LookupService {
  private readonly throttle: Throttle
  private readonly sleep: (ms: number) => Promise<void>
  private readonly now: () => number
  private running = false
  private filling = false
  private disposed = false
  private stopped: string | null = null
  private errors = 0
  private formatErrors = 0
  private retryAt = 0
  private lastError: string | undefined
  private readonly skip = new Set<string>()
  private abort: AbortController | null = null
  private waker: (() => void) | null = null
  constructor(private readonly d: LookupDeps) {
    this.sleep = d.sleep ?? defaultSleep
    this.now = d.now ?? Date.now
    this.throttle = new Throttle(d.minGapMs ?? MIN_GAP_MS, this.now, this.sleep)
  }
  status(): LookupStatus {
    const c = this.d.words.counts()
    const base = { ...c }
    if (!this.d.enabled()) return { state: 'off', ...base }
    if (this.stopped) return { state: 'stopped', ...base, error: this.stopped }
    if (this.retryAt > this.now()) return { state: 'waiting', ...base, error: this.lastError, retryAt: this.retryAt }
    return { state: this.running ? 'working' : 'idle', ...base }
  }
  /** 有变化时调一下（词书换了、导入了新词、轮播换词了、设置改了）：缓冲不够就开始补 */
  kick(): void {
    if (this.disposed || this.running || !this.d.enabled() || this.stopped) return
    if (!this.wantMore()) return
    void this.run()
  }
  /** 用户点“重试”：清掉退避和停下的状态 */
  retry(): void {
    this.errors = 0
    this.formatErrors = 0
    this.retryAt = 0
    this.stopped = null
    this.lastError = undefined
    this.skip.clear()
    this.waker?.()
    this.kick()
    this.d.onChange()
  }
  dispose(): void {
    this.disposed = true
    this.abort?.abort()
    this.waker?.()
  }
  /** 备着的词够不够：低于下限才开始补，补到上限停，中间不动（避免一个一个地补） */
  private wantMore(): boolean {
    const unseen = this.d.words.readyWhere((w) => this.d.shown(w.id) === 0)
    if (this.filling) {
      if (unseen >= (this.d.high ?? BUFFER_HIGH)) {
        this.filling = false
        return false
      }
      return true
    }
    if (unseen < (this.d.low ?? BUFFER_LOW)) {
      this.filling = true
      return true
    }
    return false
  }
  private async run(): Promise<void> {
    this.running = true
    this.d.onChange()
    try {
      for (;;) {
        if (this.disposed || !this.d.enabled() || this.stopped) return
        if (!this.wantMore()) return
        const [id] = this.d.words.pendingIds(1, this.skip)
        if (!id) {
          this.filling = false
          return
        }
        const word = this.d.words.get(id)?.word
        if (!word) {
          this.skip.add(id)
          continue
        }
        const outcome = await this.throttle.run(() => this.fetchOne(word))
        if (this.disposed) return
        if (outcome.kind === 'retry') {
          this.errors++
          this.lastError = outcome.message
          const delay = Math.min(BACKOFF_BASE_MS * 2 ** (this.errors - 1), BACKOFF_MAX_MS)
          this.retryAt = this.now() + delay
          this.d.log?.(`查词失败，${Math.round(delay / 1000)} 秒后再试：${outcome.message}`)
          this.d.onChange()
          await this.wait(delay)
          this.retryAt = 0
          continue
        }
        this.errors = 0
        this.lastError = undefined
        const r = outcome.kind === 'parsed' ? outcome.result : null
        if (!r || r.kind === 'unreadable') {
          this.noteUnreadable(id)
        } else {
          this.formatErrors = 0
          if (r.kind === 'ok') this.d.words.applyLookup(id, r.data, this.now())
          else this.d.words.markMissing(id, this.now())
        }
        this.d.onChange()
      }
    } finally {
      this.running = false
      this.d.onChange()
    }
  }
  /** 这个词的返回读不懂：本轮不再碰它；连续太多个都读不懂就停下来 */
  private noteUnreadable(id: string): void {
    this.skip.add(id)
    if (++this.formatErrors >= MAX_FORMAT_ERRORS) {
      this.stopped = '有道词典返回的内容读不懂，可能接口的格式变了，已暂停在线查词，应用需要更新'
      this.d.log?.(this.stopped)
    }
  }
  /** 等一会儿；dispose 或用户点重试时提前醒 */
  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.waker = () => {
        this.waker = null
        resolve()
      }
      void this.sleep(ms).then(() => this.waker?.())
    })
  }
  private async fetchOne(word: string): Promise<Outcome> {
    const ctrl = new AbortController()
    this.abort = ctrl
    const origin = this.d.origin ?? YOUDAO_ORIGIN
    let res: Response
    try {
      res = await this.d.fetch(lookupUrl(word, origin), {
        headers: { Accept: 'application/json', 'User-Agent': this.d.userAgent },
        // 不带 cookie
        credentials: 'omit',
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(TIMEOUT_MS)])
      })
    } catch (e) {
      return { kind: 'retry', message: isTimeout(e) ? '连接有道词典超时' : '连不上有道词典，可能是网络不通' }
    }
    if (res.status === 403 || res.status === 429) return { kind: 'retry', message: '有道词典暂时限制了访问，过一会儿再试' }
    if (res.status >= 500) return { kind: 'retry', message: `有道词典暂时不可用（HTTP ${res.status}）` }
    if (!res.ok) return { kind: 'unreadable' }
    let text: string
    try {
      text = await res.text()
    } catch (e) {
      return { kind: 'retry', message: isTimeout(e) ? '读取有道词典的回复超时' : '读取有道词典的回复时断开了' }
    }
    if (text.length > MAX_BODY_CHARS) return { kind: 'unreadable' }
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      return { kind: 'unreadable' }
    }
    return { kind: 'parsed', result: parseYoudao(json, word, origin) }
  }
}
