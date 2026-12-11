import { decryptPayload } from './crypto/bays4'
import { ApiError, AuthExpiredError, DecodeError, NotReadyError } from './errors'
import { Throttle, defaultSleep } from './throttle'

export type Params = Record<string, string | number>

export interface RequestOptions {
  /**
   * 遇到 412（数据还没准备好）时，重试前先请求的一个路径；网页端是请求一次 learning/statuses 来触发服务端准备数据。
   * 这个请求在当前请求占着的节流槽里直接发出：如果再排进同一个队列，会等着“正在等它的那个请求”，造成死锁。
   */
  wakePath?: string
}

export interface HttpOptions {
  getToken: () => string | null
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  minIntervalMs?: number
  retries?: number
  baseUrl?: string
}

const AUTH_HINT = /登录|未登录|过期/

/** 与网页端一致：412 每 500 毫秒重试一次，最多 20 次（约 10 秒） */
const NOT_READY_DELAY_MS = 500
const NOT_READY_MAX = 20

/** 逗号保持原样，扇贝的批量参数是 a,b,c 这种写法 */
const encode = (v: string | number): string => encodeURIComponent(v).replace(/%2C/g, ',')

export class ShanbayHttp {
  private readonly throttle: Throttle
  private readonly fetchImpl: typeof fetch
  private readonly sleep: (ms: number) => Promise<void>

  constructor(private readonly opts: HttpOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch
    this.sleep = opts.sleep ?? defaultSleep
    this.throttle = new Throttle(opts.minIntervalMs ?? 300, opts.now, this.sleep)
  }

  getJson<T>(path: string, params: Params = {}, options: RequestOptions = {}): Promise<T> {
    return this.throttle.run(() => this.withRetry(() => this.once<T>(path, params), options))
  }

  /**
   * 写请求。和读请求共用同一个限流队列，但出错不自动重试：
   * 超时、5xx 之后无从得知服务端有没有已经生效，该不该重发由调用方重新读一遍最新状态再决定。
   */
  sendJson<T>(method: 'PUT', path: string, body: unknown): Promise<T> {
    return this.throttle.run(() => this.write<T>(method, path, body))
  }

  private async withRetry<T>(fn: () => Promise<T>, options: RequestOptions = {}): Promise<T> {
    const retries = this.opts.retries ?? 2
    let notReady = 0
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn()
      } catch (e) {
        if (e instanceof NotReadyError) {
          if (notReady++ >= NOT_READY_MAX) throw e
          // 第一次 412 时唤醒服务端，之后只等；唤醒本身失败不影响重试
          if (notReady === 1 && options.wakePath) await this.once(options.wakePath, {}).catch(() => undefined)
          await this.sleep(NOT_READY_DELAY_MS)
          attempt-- // 412 单独计数，不占用普通重试次数
          continue
        }
        const fatal =
          e instanceof AuthExpiredError ||
          e instanceof DecodeError ||
          (e instanceof ApiError && e.status < 500 && e.status !== 429)
        if (fatal || attempt >= retries) throw e
        await this.sleep(1000 * 3 ** attempt)
      }
    }
  }

  private async once<T>(path: string, params: Params): Promise<T> {
    const token = this.opts.getToken()
    if (!token) throw new AuthExpiredError('还没有登录扇贝')
    const query = Object.entries(params)
      .map(([k, v]) => `${k}=${encode(v)}`)
      .join('&')
    const url = `${this.opts.baseUrl ?? 'https://apiv3.shanbay.com'}${path}${query ? `?${query}` : ''}`
    const res = await this.fetchImpl(url, {
      headers: { Cookie: `auth_token=${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000)
    })
    return this.parse<T>(res)
  }

  private async write<T>(method: string, path: string, body: unknown): Promise<T> {
    const token = this.opts.getToken()
    if (!token) throw new AuthExpiredError('还没有登录扇贝')
    const res = await this.fetchImpl(`${this.opts.baseUrl ?? 'https://apiv3.shanbay.com'}${path}`, {
      method,
      headers: { Cookie: `auth_token=${token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000)
    })
    return this.parse<T>(res)
  }

  private async parse<T>(res: Response): Promise<T> {
    const text = await res.text()
    let body: { data?: unknown; msg?: unknown } | null = null
    try {
      body = JSON.parse(text)
    } catch {
      body = null
    }
    const msg = typeof body?.msg === 'string' ? body.msg : ''
    if (res.status === 401 || (res.status === 403 && AUTH_HINT.test(msg))) {
      throw new AuthExpiredError(msg || undefined)
    }
    if (res.status === 412) throw new NotReadyError(msg || '数据还没准备好')
    if (!res.ok) throw new ApiError(res.status, msg || `HTTP ${res.status}`)
    if (body && typeof body.data === 'string') {
      try {
        return JSON.parse(decryptPayload(body.data)) as T
      } catch (e) {
        throw new DecodeError(`响应解密失败：${(e as Error).message}`)
      }
    }
    return body as T
  }
}
