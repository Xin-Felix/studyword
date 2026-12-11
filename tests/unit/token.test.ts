import { describe, expect, it } from 'vitest'
import { isExpired, parseTokenInput, tokenExpiry } from '../../src/main/auth/token'

const b64 = (o: object): string => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (exp: number): string => `${b64({ alg: 'HS256' })}.${b64({ id: 1, exp })}.c2lnbmF0dXJl`
const TOKEN = jwt(1_900_000_000)

describe('parseTokenInput', () => {
  it('接受裸 token、auth_token=xxx、整串 Cookie、带引号的', () => {
    expect(parseTokenInput(TOKEN)).toBe(TOKEN)
    expect(parseTokenInput(`  auth_token=${TOKEN}  `)).toBe(TOKEN)
    expect(parseTokenInput(`csrftoken=abc; auth_token=${TOKEN}; other=1`)).toBe(TOKEN)
    expect(parseTokenInput(`"${TOKEN}"`)).toBe(TOKEN)
  })
  it('不像 token 的内容返回 null', () => {
    expect(parseTokenInput('')).toBeNull()
    expect(parseTokenInput('hello world')).toBeNull()
    expect(parseTokenInput('csrftoken=abc; foo=bar')).toBeNull()
  })
})

describe('tokenExpiry', () => {
  it('读出 exp（毫秒）并判断是否过期', () => {
    expect(tokenExpiry(TOKEN)).toBe(1_900_000_000_000)
    expect(isExpired(TOKEN, 1_900_000_000_001)).toBe(true)
    expect(isExpired(TOKEN, 1_800_000_000_000)).toBe(false)
  })
  it('读不出 exp 时不当作过期', () => {
    expect(tokenExpiry('a.b.c')).toBeNull()
    expect(isExpired('not-a-jwt', Date.now())).toBe(false)
  })
})
