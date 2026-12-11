import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, AuthExpiredError, NotReadyError } from '../../src/main/shanbay/errors'
import { RETRY_MS } from '../../src/main/sync/writeback'
import { makeState, NOW, setup } from './helpers/writeback'

afterEach(() => vi.useRealTimers())

describe('WritebackService：失败时怎么处理', () => {
  it('断网：评分留着，30 秒后重试，再失败退避到 2 分钟；成功后错误提示消失、退避归零', async () => {
    vi.useFakeTimers()
    const s = setup()
    const gets = (): number => s.calls.filter((c) => c === 'GET book').length
    s.api.getError = new TypeError('fetch failed')
    s.svc.record('plinth', 'known')
    await s.svc.flush()
    expect(s.outbox.size()).toBe(1)
    expect(s.statuses.at(-1)?.error).toContain('稍后自动重试')

    await vi.advanceTimersByTimeAsync(RETRY_MS[0] - 1)
    expect(gets()).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(gets()).toBe(2)

    await vi.advanceTimersByTimeAsync(RETRY_MS[1] - 1)
    expect(gets()).toBe(2)
    s.api.getError = null
    await vi.advanceTimersByTimeAsync(1)
    expect(s.puts).toHaveLength(1)
    expect(s.outbox.size()).toBe(0)
    expect(s.statuses.at(-1)?.error).toBeUndefined()

    // 退避归零：下一次失败又从 30 秒开始
    s.api.getError = new TypeError('fetch failed')
    s.svc.record('quux', 'known')
    await s.svc.flush()
    const before = gets()
    await vi.advanceTimersByTimeAsync(RETRY_MS[0])
    expect(gets()).toBeGreaterThan(before)
    s.svc.dispose()
  })

  it('服务端 5xx、429、412（数据没准备好）都当成暂时的：评分留着等重试', async () => {
    for (const err of [new ApiError(503, 'busy'), new ApiError(429, 'slow down'), new NotReadyError('not ready')]) {
      vi.useFakeTimers()
      const s = setup()
      s.api.putError = err
      s.svc.record('plinth', 'known')
      await s.svc.flush()
      expect(s.outbox.size()).toBe(1)
      expect(s.statuses.at(-1)?.error).toContain('稍后自动重试')
      s.svc.dispose()
      vi.useRealTimers()
    }
  })

  it('扇贝明确拒绝（403 等）：这一批评分作废，半小时内不再尝试，之后恢复', async () => {
    const s = setup()
    s.api.putError = new ApiError(403, 'CSRF Failed')
    s.svc.record('plinth', 'known')
    await s.svc.flush()
    expect(s.outbox.size()).toBe(0)
    expect(s.statuses.at(-1)?.error).toMatch(/HTTP 403.*CSRF Failed/)

    s.api.putError = null
    s.svc.record('quux', 'known')
    await s.svc.flush()
    expect(s.puts).toHaveLength(0)
    expect(s.calls).toEqual(['GET book', 'PUT book'])

    s.advance(30 * 60_000 + 1)
    await s.svc.flush()
    expect(s.puts).toHaveLength(1)
    expect(s.statuses.at(-1)?.error).toBeUndefined()
    expect(s.statuses.at(-1)).toMatchObject({ todayWords: 1, lastAt: NOW + 30 * 60_000 + 1 })
  })

  it('登录过期：通知外面，评分留着，不再自己重试', async () => {
    vi.useFakeTimers()
    const s = setup()
    s.api.getError = new AuthExpiredError()
    s.svc.record('plinth', 'known')
    await s.svc.flush()
    expect(s.onAuthExpired).toHaveBeenCalledTimes(1)
    expect(s.outbox.size()).toBe(1)
    expect(s.statuses.at(-1)?.error).toContain('登录已过期')
    await vi.advanceTimersByTimeAsync(RETRY_MS[RETRY_MS.length - 1] * 2)
    expect(s.calls).toEqual(['GET book'])
  })

  it('扇贝返回的结构不认识：不写，评分作废，并提示原因', async () => {
    const s = setup()
    s.api.state = { ...makeState(), c_not_finished_items: 'oops' }
    s.svc.record('plinth', 'known')
    await s.svc.flush()
    expect(s.calls).toEqual(['GET book'])
    expect(s.outbox.size()).toBe(0)
    expect(s.statuses.at(-1)?.error).toMatch(/不一致.*c_not_finished_items/)
  })

  it('读到的未学完列表里同一个词出现两次：不写', async () => {
    const s = setup()
    const dup = makeState()
    dup.c_not_finished_items.push({ ...dup.c_not_finished_items[0] })
    s.api.state = dup
    s.svc.record('plinth', 'known')
    await s.svc.flush()
    expect(s.calls).toEqual(['GET book'])
    expect(s.statuses.at(-1)?.error).toContain('不一致')
  })

  it('读完之后退出登录或换了账号（reset）：这一轮不写，也不报错', async () => {
    const s = setup()
    s.svc.record('plinth', 'known')
    let release!: () => void
    s.api.gate = new Promise<void>((r) => (release = r))
    const running = s.svc.flush()
    await vi.waitFor(() => expect(s.calls).toEqual(['GET book']))
    s.svc.reset()
    release()
    await running
    expect(s.calls).toEqual(['GET book'])
    expect(s.outbox.size()).toBe(0)
    expect(s.statuses.at(-1)?.error).toBeUndefined()
  })

  it('读失败的那一轮发生在 reset 之前：不把错误提示带给新账号', async () => {
    const s = setup()
    s.svc.record('plinth', 'known')
    let release!: () => void
    s.api.gate = new Promise<void>((r) => (release = r))
    s.api.getError = new TypeError('fetch failed')
    const running = s.svc.flush()
    await vi.waitFor(() => expect(s.calls).toEqual(['GET book']))
    s.svc.reset()
    release()
    await running
    expect(s.statuses.at(-1)?.error).toBeUndefined()
  })

  it('关掉开关后 flush：清空队列，什么请求都不发', async () => {
    const s = setup()
    s.svc.record('plinth', 'known')
    s.flags.enabled = false
    await s.svc.flush()
    expect(s.calls).toEqual([])
    expect(s.outbox.size()).toBe(0)
  })
})
