import { describe, expect, it } from 'vitest'
import { AuthService } from '../../src/main/auth/auth-service'
import { ApiError, AuthExpiredError } from '../../src/main/shanbay/errors'
import type { AuthStatus } from '../../src/shared/state'

const NOW = 1_800_000_000_000
const b64 = (o: object): string => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (expMs: number, tag = 'x'): string => `${b64({ alg: 'HS256' })}.${b64({ exp: expMs / 1000, tag })}.c2lnbmF0dXJl`
const GOOD = jwt(NOW + 30 * 86_400_000, 'good')
const OLD = jwt(NOW + 10 * 86_400_000, 'old')
const EXPIRED = jwt(NOW - 1000)
const BOOK = { id: 'k', name: '词书', dictionaryId: 'd', total: 10 }

function setup(initial: string | null, check: (token: string | null) => Promise<void> = async () => {}) {
  let stored = initial
  const changes: AuthStatus[] = []
  const tokens = {
    get: () => stored,
    set: async (t: string) => void (stored = t),
    clear: async () => void (stored = null)
  }
  const auth = new AuthService({
    tokens,
    currentBook: async () => (await check(stored), BOOK),
    getBook: () => BOOK,
    onChange: (s) => changes.push(s),
    now: () => NOW
  })
  return { auth, changes, stored: () => stored }
}

describe('AuthService', () => {
  it('启动时按本地 token 判断状态，不联网', () => {
    expect(setup(null).auth.getStatus().state).toBe('none')
    expect(setup(GOOD).auth.getStatus()).toMatchObject({ state: 'ok', expiresAt: NOW + 30 * 86_400_000, book: BOOK })
    expect(setup(EXPIRED).auth.getStatus().state).toBe('expired')
  })

  it('登录成功：保存 token、状态变 ok、通知界面', async () => {
    const t = setup(null)
    const r = await t.auth.login(`auth_token=${GOOD}; csrftoken=abc`)
    expect(r).toMatchObject({ state: 'ok' })
    expect(r.error).toBeUndefined()
    expect(t.stored()).toBe(GOOD)
    expect(t.changes.at(-1)?.state).toBe('ok')
  })

  it('内容不像 token、或已经过期：不保存也不联网', async () => {
    let calls = 0
    const t = setup(null, async () => void calls++)
    expect((await t.auth.login('随便写点什么')).error).toMatch(/没有找到/)
    expect((await t.auth.login(EXPIRED)).error).toMatch(/过期/)
    expect(t.stored()).toBeNull()
    expect(calls).toBe(0)
  })

  it('验证失败时恢复原来的 token，并给出原因', async () => {
    const t = setup(OLD, async (tok) => {
      if (tok === GOOD) throw new AuthExpiredError()
    })
    const r = await t.auth.login(GOOD)
    expect(r.error).toMatch(/不认这个 token/)
    expect(t.stored()).toBe(OLD)
    expect(r.state).toBe('ok')
  })

  it('原来没有 token 时验证失败：清掉刚存的', async () => {
    const t = setup(null, async () => {
      throw new ApiError(500, 'boom')
    })
    const r = await t.auth.login(GOOD)
    expect(r.error).toContain('boom')
    expect(t.stored()).toBeNull()
    expect(r.state).toBe('none')
  })

  it('网络不通时提示无法连接，不保存', async () => {
    const t = setup(null, async () => {
      throw new TypeError('fetch failed')
    })
    expect((await t.auth.login(GOOD)).error).toMatch(/无法连接扇贝.*fetch failed/)
    expect(t.stored()).toBeNull()
  })

  it('接口报 401 后标记为过期；退出登录清掉 token', async () => {
    const t = setup(GOOD)
    t.auth.markExpired()
    expect(t.auth.getStatus().state).toBe('expired')
    await t.auth.logout()
    expect(t.auth.getStatus().state).toBe('none')
    expect(t.stored()).toBeNull()
  })

  it('没登录时 markExpired 不改变状态', () => {
    const t = setup(null)
    t.auth.markExpired()
    expect(t.auth.getStatus().state).toBe('none')
    expect(t.changes).toHaveLength(0)
  })
})
