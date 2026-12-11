import { describe, expect, it } from 'vitest'
import { computeNotice, computeOverlay } from '../../src/main/overlay'
import type { SyncStatus } from '../../src/shared/state'

const sync = (p: Partial<SyncStatus> = {}): SyncStatus => ({
  phase: 'idle', done: 0, total: 0, lastBookSync: 0, lastTodaySync: 0, extrasDone: 0, extrasTotal: 0, ...p
})

describe('computeOverlay', () => {
  it('没登录：提示登录；登录过期且没有本地词库：提示重新登录', () => {
    expect(computeOverlay({ state: 'none' }, sync(), 0)).toMatchObject({ view: 'login' })
    expect(computeOverlay({ state: 'expired' }, sync(), 0)).toMatchObject({ view: 'login' })
    expect(computeOverlay({ state: 'expired' }, sync(), 0)!.message).toContain('过期')
  })

  it('登录过期但本地有词库：不遮挡，继续学，只给一条提示', () => {
    expect(computeOverlay({ state: 'expired' }, sync(), 6543)).toBeNull()
    expect(computeNotice({ state: 'expired' }, 6543)).toContain('过期')
    expect(computeNotice({ state: 'expired' }, 0)).toBeNull()
    expect(computeNotice({ state: 'ok' }, 6543)).toBeNull()
  })

  it('已登录且有词：不遮挡，哪怕还在后台同步', () => {
    expect(computeOverlay({ state: 'ok' }, sync({ phase: 'book', done: 50, total: 6543 }), 50)).toBeNull()
    expect(computeOverlay({ state: 'ok' }, sync(), 10)).toBeNull()
  })

  it('已登录但词库为空：同步中显示进度', () => {
    expect(computeOverlay({ state: 'ok' }, sync({ phase: 'book', done: 100, total: 6543 }), 0)).toEqual({
      view: 'syncing', message: '正在同步词库 100/6543'
    })
    expect(computeOverlay({ state: 'ok' }, sync({ phase: 'book' }), 0)!.message).toBe('正在同步词库…')
  })

  it('已登录词库为空：失败显示原因，同步完仍为空提示词书为空，还没开始提示准备中', () => {
    expect(computeOverlay({ state: 'ok' }, sync({ error: '网络错误' }), 0)).toEqual({ view: 'empty', message: '同步失败：网络错误' })
    expect(computeOverlay({ state: 'ok' }, sync({ lastBookSync: 1 }), 0)).toMatchObject({ view: 'empty', message: expect.stringContaining('还没有可显示的词') })
    expect(computeOverlay({ state: 'ok' }, sync(), 0)).toMatchObject({ view: 'syncing', message: '正在准备词库…' })
  })
})
