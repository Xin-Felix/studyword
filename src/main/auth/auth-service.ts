import type { AuthStatus } from '../../shared/state'
import type { BookInfo } from '../../shared/words'
import { ApiError, AuthExpiredError } from '../shanbay/errors'
import { isExpired, parseTokenInput, tokenExpiry } from './token'
import type { TokenStore } from './token-store'

export interface AuthDeps {
  tokens: Pick<TokenStore, 'get' | 'set' | 'clear'>
  /** 用当前保存的 token 请求一次，成功说明 token 有效 */
  currentBook: () => Promise<BookInfo>
  getBook: () => BookInfo | null
  onChange: (s: AuthStatus) => void
  now?: () => number
}

export interface LoginOutcome extends AuthStatus {
  error?: string
}

export class AuthService {
  private status: AuthStatus

  constructor(private readonly d: AuthDeps) {
    this.status = this.fromStore()
  }

  private now(): number {
    return (this.d.now ?? Date.now)()
  }

  getStatus(): AuthStatus {
    return { ...this.status, book: this.d.getBook() ?? undefined }
  }

  /** 不联网：有 token 且没过期就先当作可用，真正的失效由接口 401 来发现 */
  private fromStore(): AuthStatus {
    const token = this.d.tokens.get()
    if (!token) return { state: 'none' }
    const expiresAt = tokenExpiry(token) ?? undefined
    return { state: isExpired(token, this.now()) ? 'expired' : 'ok', expiresAt }
  }

  private set(status: AuthStatus): AuthStatus {
    this.status = status
    this.d.onChange(this.getStatus())
    return this.getStatus()
  }

  /** 登录：解析粘贴内容或窗口取到的 token，先存下再请求验证，不通过就恢复原状 */
  async login(input: string): Promise<LoginOutcome> {
    const token = parseTokenInput(input)
    if (!token) return { ...this.getStatus(), error: '没有找到有效的 auth_token，请检查粘贴的内容' }
    if (isExpired(token, this.now())) return { ...this.getStatus(), error: '这个 token 已经过期了' }
    const previous = this.d.tokens.get()
    try {
      await this.d.tokens.set(token)
    } catch (e) {
      return { ...this.getStatus(), error: `无法保存登录凭据：${(e as Error).message}` }
    }
    try {
      await this.d.currentBook()
    } catch (e) {
      if (previous) await this.d.tokens.set(previous).catch(() => undefined)
      else await this.d.tokens.clear().catch(() => undefined)
      return { ...this.getStatus(), error: this.explain(e) }
    }
    return this.set({ state: 'ok', expiresAt: tokenExpiry(token) ?? undefined })
  }

  private explain(e: unknown): string {
    if (e instanceof AuthExpiredError) return '扇贝不认这个 token，可能已失效，请重新登录'
    if (e instanceof ApiError) return `扇贝返回错误：${e.message}`
    return `无法连接扇贝：${(e as Error).message}`
  }

  markExpired(): void {
    if (this.status.state === 'ok') this.set({ ...this.status, state: 'expired' })
  }

  async logout(): Promise<AuthStatus> {
    await this.d.tokens.clear()
    return this.set({ state: 'none' })
  }
}
