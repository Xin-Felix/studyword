import { describe, expect, it } from 'vitest'
import type { UpdateStatus } from '../../src/shared/state'
import { checkedAtText, describeUpdate, publishedText } from '../../src/renderer/src/lib/update-text'

const status = (over: Partial<UpdateStatus>): UpdateStatus => ({ state: 'idle', current: '0.2.1', checkedAt: 0, ...over })

describe('describeUpdate：关于页里“检查更新”的一行文字', () => {
  it('每种状态一句话和一个颜色档位', () => {
    expect(describeUpdate(status({}))).toEqual({ tone: 'idle', text: '还没有检查过' })
    expect(describeUpdate(status({ state: 'checking' }))).toEqual({ tone: 'idle', text: '正在检查…' })
    expect(describeUpdate(status({ state: 'latest', latest: '0.2.1' }))).toEqual({ tone: 'ok', text: '已是最新版本（v0.2.1）' })
    expect(describeUpdate(status({ state: 'available', latest: '0.2.2' }))).toEqual({ tone: 'warn', text: '发现新版本 v0.2.2（当前 v0.2.1）' })
    expect(describeUpdate(status({ state: 'error', error: '连不上 GitHub' }))).toEqual({ tone: 'bad', text: '检查失败：连不上 GitHub' })
  })

  it('失败却没给原因时也不显示 undefined', () => {
    expect(describeUpdate(status({ state: 'error' })).text).toBe('检查失败：原因不明')
  })
})

describe('时间文字', () => {
  it('没检查过、不知道发布时间：返回空串，页面就不显示这一行', () => {
    expect(checkedAtText(0)).toBe('')
    expect(publishedText(undefined)).toBe('')
    expect(publishedText(0)).toBe('')
  })

  it('有时间就带上前缀和具体日期', () => {
    const t = Date.parse('2026-12-12T08:09:10Z')
    expect(checkedAtText(t)).toMatch(/^上次检查：2026.*12/)
    expect(publishedText(t)).toMatch(/^发布于 2026.*12/)
  })
})
