import { describe, expect, it } from 'vitest'
import { describeBook, describeImport, describeLookup, errorText, untilText } from '../../src/renderer/src/lib/local-text'
import type { LookupStatus } from '../../src/shared/state'
const lk = (p: Partial<LookupStatus> = {}): LookupStatus => ({ state: 'idle', ready: 0, missing: 0, pending: 0, ...p })
describe('describeLookup：在线查词的状态', () => {
  it('在线查词关了：直说只能显示已查到的词，不管别的状态', () => {
    expect(describeLookup(lk({ state: 'off', ready: 5 }), false)).toEqual({ tone: 'idle', text: '在线查词已关闭：只能显示已经查到的词' })
  })
  it('还没有单词', () => {
    expect(describeLookup(lk(), true)).toEqual({ tone: 'idle', text: '还没有单词' })
  })
  it('正在查、有待查的、全查完了（含没找到的）', () => {
    expect(describeLookup(lk({ state: 'working', ready: 3, pending: 7 }), true).text).toBe('正在查询… 已查到 3 个，还有 7 个')
    expect(describeLookup(lk({ ready: 50, pending: 100 }), true).text).toMatch(/已查到 50 个；还有 100 个没查/)
    expect(describeLookup(lk({ ready: 9 }), true).text).toBe('全部查过了：查到 9 个')
    expect(describeLookup(lk({ ready: 9, missing: 2 }), true).text).toBe('全部查过了：查到 9 个，2 个在词典里没找到')
  })
  it('出错在等：写原因和多久后重试；没有时间就写“稍后”', () => {
    const now = 1_000_000
    const w = describeLookup(lk({ state: 'waiting', pending: 5, error: '连不上有道词典', retryAt: now + 30_000 }), true, now)
    expect(w.tone).toBe('warn')
    expect(w.text).toBe('连不上有道词典，约 30 秒后自动重试')
    expect(describeLookup(lk({ state: 'waiting', pending: 5 }), true, now).text).toBe('有道词典暂时连不上，稍后自动重试')
  })
  it('停下了：红色，原因原样给出', () => {
    expect(describeLookup(lk({ state: 'stopped', pending: 5, error: '格式变了' }), true)).toEqual({ tone: 'bad', text: '格式变了' })
    expect(describeLookup(lk({ state: 'stopped', pending: 5 }), true).text).toBe('在线查词停下了')
  })
})
describe('untilText', () => {
  it('不到 5 秒或已过：马上；一分半以内写秒；再久写分钟', () => {
    expect(untilText(1000, 5000)).toBe('马上')
    expect(untilText(7000, 5000)).toBe('马上')
    expect(untilText(35_000, 5000)).toBe('约 30 秒后')
    expect(untilText(5000 + 89_000, 5000)).toBe('约 89 秒后')
    expect(untilText(5000 + 120_000, 5000)).toBe('约 2 分钟后')
    expect(untilText(5000 + 600_000, 5000)).toBe('约 10 分钟后')
  })
})
describe('describeImport / describeBook', () => {
  it('导入结果：加了几个，重复和认不出的括号里说明；一个都没加也要说', () => {
    expect(describeImport({ bookId: 'b', name: '我的词库', added: 12, rejected: 0, duplicates: 0 })).toBe('已把 12 个词加进「我的词库」')
    expect(describeImport({ bookId: 'b', name: '我的词库', added: 12, rejected: 2, duplicates: 3 })).toBe('已把 12 个词加进「我的词库」（重复 3 个，无法识别 2 个）')
    expect(describeImport({ bookId: 'b', name: 'x', added: 0, rejected: 0, duplicates: 4 })).toBe('没有新词加进「x」（重复 4 个）')
  })
  it('词书说明：只写有的部分', () => {
    const b = { id: 'x', name: 'n', origin: 'mine' as const, total: 100, ready: 0, missing: 0, pending: 100 }
    expect(describeBook(b)).toBe('100 词 · 100 待查')
    expect(describeBook({ ...b, ready: 60, pending: 30, missing: 10 })).toBe('100 词 · 60 已查到 · 30 待查 · 10 没找到')
    expect(describeBook({ ...b, ready: 100, pending: 0 })).toBe('100 词 · 100 已查到')
  })
})
describe('errorText：给用户看的错误原因', () => {
  it('去掉 Electron 加的前缀，只留我们写的原因', () => {
    expect(errorText(new Error("Error invoking remote method 'local:import': Error: 没有找到英文单词"))).toBe('没有找到英文单词')
    expect(errorText(new Error("Error invoking remote method 'local:import': 内容太长了"))).toBe('内容太长了')
  })
  it('没有前缀的原样给；不是 Error、空消息给一个兜底', () => {
    expect(errorText(new Error('词书不存在'))).toBe('词书不存在')
    expect(errorText('就是个字符串')).toBe('就是个字符串')
    expect(errorText(new Error(''))).toBe('操作失败')
    expect(errorText(new Error("Error invoking remote method 'x': Error: "))).toBe('操作失败')
  })
  it('消息里正文里再出现类似的话不会被误删', () => {
    expect(errorText(new Error("词书里有 Error invoking remote method 'x': 这样的字"))).toBe("词书里有 Error invoking remote method 'x': 这样的字")
  })
})
