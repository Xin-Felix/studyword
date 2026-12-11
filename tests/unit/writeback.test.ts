import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_AGE_MS } from '../../src/main/sync/writeback'
import { it0, makeState, NOW, setup } from './helpers/writeback'

afterEach(() => vi.useRealTimers())

describe('WritebackService：记录评分', () => {
  it('没开同步、没有词书、或词今天不在扇贝的列表里：什么都不记', () => {
    const off = setup({ enabled: false })
    off.svc.record('zorble', 'known')
    expect(off.outbox.size()).toBe(0)
    const noBook = setup({ book: null })
    noBook.svc.record('zorble', 'known')
    expect(noBook.outbox.size()).toBe(0)
    const other = setup()
    other.svc.record('not-today', 'known')
    expect(other.outbox.size()).toBe(0)
    expect(other.calls).toEqual([])
  })

  it('记下的评分带词书和时间，并通知设置页有 1 条待同步', () => {
    const s = setup()
    s.svc.record('zorble', 'unknown')
    expect(s.outbox.pending(NOW, MAX_AGE_MS)).toMatchObject([{ id: 'zorble', rating: 'unknown', at: NOW, book: 'book' }])
    expect(s.statuses.at(-1)).toMatchObject({ pending: 1, todayWords: 0 })
    s.svc.dispose()
  })
})

describe('WritebackService：上报', () => {
  it('flush：先读最新状态，再整份 PUT；队列清空，状态里记下今天改了几个词', async () => {
    const s = setup()
    s.svc.record('plinth', 'known')
    s.svc.record('zorble', 'vague')
    await s.svc.flush()
    expect(s.calls).toEqual(['GET book', 'PUT book'])
    expect(s.puts[0]).toMatchObject({ date: '2026-12-11', learning_time: 735 })
    expect(s.puts[0].c_items_known.map((x) => x.item_id)).toEqual(['plinth'])
    expect(s.puts[0].a_items).toEqual([expect.objectContaining({ item_id: 'zorble', schedule: 1, failed_count: 1 })])
    expect(s.puts[0].c_items.map((x) => x.item_id)).toEqual(['quux', 'flange', 'gimbal'])
    expect(s.outbox.size()).toBe(0)
    expect(s.statuses.at(-1)).toEqual({ pending: 0, todayWords: 2, lastAt: NOW, error: undefined })
  })

  it('评分后等 5 秒再上报；这段时间里连着点的几个词合成一次读写', async () => {
    vi.useFakeTimers()
    const s = setup()
    s.svc.record('plinth', 'known')
    await vi.advanceTimersByTimeAsync(3000)
    s.svc.record('quux', 'unknown')
    expect(s.calls).toEqual([])
    await vi.advanceTimersByTimeAsync(2000)
    await s.svc.flush()
    expect(s.calls).toEqual(['GET book', 'PUT book'])
    expect(s.puts[0].c_items_known.map((x) => x.item_id)).toEqual(['plinth'])
    expect(s.puts[0].c_items.find((x) => x.item_id === 'quux')).toMatchObject({ schedule: 1, failed_count: 1 })
  })

  it('词在扇贝里已经学完（比如手机上刚背完）：不写，评分直接作废', async () => {
    const s = setup()
    s.api.state = { ...makeState(), c_not_finished_items: [it0('quux')] }
    s.svc.record('plinth', 'known')
    await s.svc.flush()
    expect(s.calls).toEqual(['GET book'])
    expect(s.outbox.size()).toBe(0)
  })

  it('上报期间新来的评分留在队列里，等下一轮', async () => {
    const s = setup()
    let release!: () => void
    s.api.gate = new Promise<void>((r) => (release = r))
    s.svc.record('plinth', 'known')
    const running = s.svc.flush()
    await Promise.resolve()
    s.svc.record('quux', 'known')
    release()
    await running
    expect(s.puts).toHaveLength(1)
    expect(s.outbox.pending(NOW, MAX_AGE_MS).map((e) => e.id)).toEqual(['quux'])
  })

  it('两次 flush 同时发起也是一轮接一轮，不会交叠', async () => {
    const s = setup()
    s.svc.record('plinth', 'known')
    await Promise.all([s.svc.flush(), s.svc.flush()])
    expect(s.calls).toEqual(['GET book', 'PUT book'])
  })

  it('读完之后用户关了开关：不写，队列清空', async () => {
    const s = setup()
    s.svc.record('plinth', 'known')
    let release!: () => void
    s.api.gate = new Promise<void>((r) => (release = r))
    const running = s.svc.flush()
    await vi.waitFor(() => expect(s.calls).toEqual(['GET book']))
    s.flags.enabled = false
    release()
    await running
    expect(s.calls).toEqual(['GET book'])
    expect(s.outbox.size()).toBe(0)
  })

  it('别的词书里记的评分、以及超过 6 小时的评分，都不再上报', async () => {
    const s = setup()
    s.svc.record('plinth', 'known')
    s.advance(MAX_AGE_MS + 1000)
    s.svc.record('quux', 'known')
    s.flags.book = 'other'
    s.svc.record('flange', 'known')
    s.flags.book = 'book'
    await s.svc.flush()
    expect(s.puts[0].c_items_known.map((x) => x.item_id)).toEqual(['quux'])
    expect(s.outbox.size()).toBe(0)
  })

  it('reset（退出登录或换账号）清掉所有待同步的评分', () => {
    const s = setup()
    s.svc.record('plinth', 'known')
    s.svc.reset()
    expect(s.outbox.size()).toBe(0)
    expect(s.statuses.at(-1)).toMatchObject({ pending: 0 })
  })
})
