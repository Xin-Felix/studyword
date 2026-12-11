import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ShanbayHttp } from '../../src/main/shanbay/http'
import { ApiError, AuthExpiredError, DecodeError } from '../../src/main/shanbay/errors'

const cipher = readFileSync(join(__dirname, '../fixtures/golden/ext_examples.cipher.txt'), 'utf8')
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function make(fetchImpl: typeof fetch, token: string | null = 'tok') {
  const sleeps: number[] = []
  const http = new ShanbayHttp({
    getToken: () => token,
    fetchImpl,
    sleep: async (ms) => void sleeps.push(ms),
    minIntervalMs: 0
  })
  return { http, sleeps }
}

describe('ShanbayHttp', () => {
  it('只带 auth_token，批量参数的逗号不转义', async () => {
    const f = vi.fn(async () => reply(200, { objects: [] }))
    await make(f as unknown as typeof fetch).http.getJson('/x', { ids: 'a,b', n: 2 })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://apiv3.shanbay.com/x?ids=a,b&n=2')
    expect((init.headers as Record<string, string>).Cookie).toBe('auth_token=tok')
  })

  it('密文响应自动解密', async () => {
    const f = async () => reply(200, { data: cipher })
    const r = await make(f as unknown as typeof fetch).http.getJson<{ objects: unknown[] }>('/x')
    expect(r.objects).toHaveLength(2)
  })

  it('401 抛 AuthExpiredError 且不重试', async () => {
    const f = vi.fn(async () => reply(401, { errors: {}, msg: '登录信息过期' }))
    const { http } = make(f as unknown as typeof fetch)
    await expect(http.getJson('/x')).rejects.toBeInstanceOf(AuthExpiredError)
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('没有 token 时不发请求', async () => {
    const f = vi.fn()
    const { http } = make(f as unknown as typeof fetch, null)
    await expect(http.getJson('/x')).rejects.toBeInstanceOf(AuthExpiredError)
    expect(f).not.toHaveBeenCalled()
  })

  it('400 直接报错并带上服务端提示，不重试', async () => {
    const f = vi.fn(async () => reply(400, { msg: 'Invalid ipp: range(1, 50)' }))
    const { http } = make(f as unknown as typeof fetch)
    await expect(http.getJson('/x')).rejects.toMatchObject({ status: 400, message: expect.stringContaining('ipp') })
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('5xx 退避重试后成功', async () => {
    let n = 0
    const f = async () => (++n < 3 ? reply(503, { msg: 'busy' }) : reply(200, { ok: true }))
    const { http, sleeps } = make(f as unknown as typeof fetch)
    await expect(http.getJson('/x')).resolves.toEqual({ ok: true })
    expect(sleeps).toEqual([1000, 3000])
  })

  it('一直 5xx 时重试用完后抛 ApiError', async () => {
    const f = vi.fn(async () => reply(500, {}))
    const { http } = make(f as unknown as typeof fetch)
    await expect(http.getJson('/x')).rejects.toBeInstanceOf(ApiError)
    expect(f).toHaveBeenCalledTimes(3)
  })

  it('写请求：PUT 带 JSON 正文和 auth_token，响应为空也算成功', async () => {
    const f = vi.fn(async () => new Response('', { status: 200 }))
    const { http } = make(f as unknown as typeof fetch)
    await expect(http.sendJson('PUT', '/y', { a: [1] })).resolves.toBeNull()
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://apiv3.shanbay.com/y')
    expect(init.method).toBe('PUT')
    expect(init.body).toBe('{"a":[1]}')
    expect(init.headers).toMatchObject({ Cookie: 'auth_token=tok', 'Content-Type': 'application/json' })
  })

  it('写请求出错不自动重试（服务端有没有生效不得而知，重发由调用方决定）', async () => {
    const f = vi.fn(async () => reply(503, { msg: 'busy' }))
    const { http, sleeps } = make(f as unknown as typeof fetch)
    await expect(http.sendJson('PUT', '/y', {})).rejects.toMatchObject({ status: 503 })
    expect(f).toHaveBeenCalledTimes(1)
    expect(sleeps).toEqual([])
  })

  it('写请求：没有 token 不发请求；401 抛 AuthExpiredError；403 带上服务端提示', async () => {
    const none = vi.fn()
    await expect(make(none as unknown as typeof fetch, null).http.sendJson('PUT', '/y', {})).rejects.toBeInstanceOf(AuthExpiredError)
    expect(none).not.toHaveBeenCalled()
    const expired = async () => reply(401, { msg: '登录信息过期' })
    await expect(make(expired as unknown as typeof fetch).http.sendJson('PUT', '/y', {})).rejects.toBeInstanceOf(AuthExpiredError)
    const csrf = async () => reply(403, { msg: 'CSRF Failed' })
    await expect(make(csrf as unknown as typeof fetch).http.sendJson('PUT', '/y', {})).rejects.toMatchObject({ status: 403, message: 'CSRF Failed' })
  })

  it('解不开的密文抛 DecodeError', async () => {
    const f = async () => reply(200, { data: 'ZZZZ not encrypted' })
    await expect(make(f as unknown as typeof fetch).http.getJson('/x')).rejects.toBeInstanceOf(DecodeError)
  })
})
