import { describe, expect, it } from 'vitest'
import { chooseSourceOverlay, computeLocalOverlay, computeNotice, computeOverlay, detectExistingSource } from '../../src/main/overlay'
import type { LookupStatus, SyncStatus } from '../../src/shared/state'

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
const lk = (p: Partial<LookupStatus> = {}): LookupStatus => ({ state: 'idle', ready: 0, missing: 0, pending: 0, ...p })
describe('computeLocalOverlay：本地词库模式下的提示', () => {
  it('没选词书、或词书是空的：提示去导入单词，带“打开设置”（empty 视图）', () => {
    expect(computeLocalOverlay({ hasBook: false, lookup: lk(), online: true })).toMatchObject({ view: 'empty' })
    expect(computeLocalOverlay({ hasBook: true, lookup: lk(), online: true })).toMatchObject({ view: 'empty' })
    expect(computeLocalOverlay({ hasBook: false, lookup: lk(), online: true })!.message).toContain('导入')
  })
  it('有词查到了：不遮挡，哪怕还有很多没查、后台还在查、或者出错在退避', () => {
    for (const state of ['idle', 'working', 'waiting', 'stopped'] as const) {
      expect(computeLocalOverlay({ hasBook: true, lookup: lk({ state, ready: 1, pending: 99 }), online: true }), state).toBeNull()
    }
    expect(computeLocalOverlay({ hasBook: true, lookup: lk({ ready: 3 }), online: false })).toBeNull()
  })
  it('一个都没查到、正在查：显示进度（syncing 视图，没有按钮，不挡路）', () => {
    const o = computeLocalOverlay({ hasBook: true, lookup: lk({ state: 'working', pending: 10 }), online: true })!
    expect(o.view).toBe('syncing')
    expect(o.message).toContain('正在查询')
    expect(o.message).toContain('0/10')
    const mid = computeLocalOverlay({ hasBook: true, lookup: lk({ state: 'working', pending: 7, missing: 3 }), online: true })!
    expect(mid.message).toContain('3/10')
  })
  it('出错在等重试：说明原因和“稍后自动重试”', () => {
    const o = computeLocalOverlay({ hasBook: true, lookup: lk({ state: 'waiting', pending: 5, error: '连不上有道词典' }), online: true })!
    expect(o.view).toBe('syncing')
    expect(o.message).toContain('连不上有道词典')
    expect(o.message).toContain('自动重试')
  })
  it('接口格式变了停下了：empty 视图，显示原因，带“打开设置”', () => {
    const o = computeLocalOverlay({ hasBook: true, lookup: lk({ state: 'stopped', pending: 5, error: '格式变了' }), online: true })!
    expect(o).toEqual({ view: 'empty', message: '格式变了' })
  })
  it('在线查词关着、又没有已查到的词：提示去打开，不是一直转圈', () => {
    const o = computeLocalOverlay({ hasBook: true, lookup: lk({ state: 'off', pending: 5 }), online: false })!
    expect(o.view).toBe('empty')
    expect(o.message).toContain('在线查词已关闭')
  })
  it('全都查过了、一个也没查到：提示换一些词', () => {
    const o = computeLocalOverlay({ hasBook: true, lookup: lk({ missing: 4 }), online: true })!
    expect(o.view).toBe('empty')
    expect(o.message).toContain('都没有找到')
  })
})

describe('detectExistingSource：source 还是 null 时，看得出来已经在用哪种模式', () => {
  it('有扇贝登录凭据（哪怕过期了）：按扇贝账号，不管本地词库那边的迹象', () => {
    expect(detectExistingSource(true, false)).toBe('shanbay')
    expect(detectExistingSource(true, true)).toBe('shanbay')
  })
  it('没有登录凭据，但本地词库已经导了书：按本地词库', () => {
    expect(detectExistingSource(false, true)).toBe('local')
  })
  it('两边都没有迹象：真的是全新用户，返回 null 交给浮窗提示', () => {
    expect(detectExistingSource(false, false)).toBeNull()
  })
})

describe('chooseSourceOverlay：全新用户的提示', () => {
  it('view 是 choose，文案提到设置和两种来源', () => {
    const o = chooseSourceOverlay()
    expect(o.view).toBe('choose')
    expect(o.message).toContain('设置')
    expect(o.message).toContain('扇贝')
    expect(o.message).toContain('本地词库')
  })
})
