import { describe, expect, it } from 'vitest'
import { buildCalendarWeeks, shiftMonth } from '../../src/renderer/src/lib/calendar'

describe('buildCalendarWeeks：月历按周一到周日对齐', () => {
  it('1 号是周二（2026-12，31 天）：前面补 1 天占位，5 周', () => {
    const weeks = buildCalendarWeeks(2026, 12)
    expect(weeks).toHaveLength(5)
    expect(weeks[0].map((c) => c.inMonth)).toEqual([false, true, true, true, true, true, true])
    expect(weeks[0][0].date).toBe('2026-11-30') // 占位格是真实的上个月日期，不是随便填的
    expect(weeks[0][1]).toEqual({ date: '2026-12-01', day: 1, inMonth: true })
    expect(weeks[4].at(-1)).toEqual({ date: '2027-01-03', day: 3, inMonth: false })
  })

  it('1 号是周日（2026-11，30 天）：前面补 6 天，凑满 6 周', () => {
    const weeks = buildCalendarWeeks(2026, 11)
    expect(weeks).toHaveLength(6)
    expect(weeks[0].map((c) => c.inMonth)).toEqual([false, false, false, false, false, false, true])
    expect(weeks[0][0].date).toBe('2026-10-26')
    expect(weeks[0].at(-1)).toEqual({ date: '2026-11-01', day: 1, inMonth: true })
  })

  it('刚好 5 周没有多余占位（2027-01，1 号周五，31 天，正好到周日收尾）', () => {
    const weeks = buildCalendarWeeks(2027, 1)
    expect(weeks).toHaveLength(5)
    expect(weeks[4].at(-1)).toEqual({ date: '2027-01-31', day: 31, inMonth: true })
  })

  it('闰年二月 29 天（2024-02，1 号周四）', () => {
    const weeks = buildCalendarWeeks(2024, 2)
    const inMonthDays = weeks.flat().filter((c) => c.inMonth)
    expect(inMonthDays).toHaveLength(29)
    expect(inMonthDays.at(-1)).toEqual({ date: '2024-02-29', day: 29, inMonth: true })
  })

  it('非闰年二月只有 28 天（2026-02）', () => {
    const weeks = buildCalendarWeeks(2026, 2)
    expect(weeks.flat().filter((c) => c.inMonth)).toHaveLength(28)
  })

  it('每周固定 7 天，所有格子按周一到周日连续排列，没有跳日期', () => {
    const cells = buildCalendarWeeks(2026, 12).flat()
    for (const w of buildCalendarWeeks(2026, 12)) expect(w).toHaveLength(7)
    for (let i = 1; i < cells.length; i++) {
      const prev = new Date(cells[i - 1].date)
      const cur = new Date(cells[i].date)
      expect(cur.getTime() - prev.getTime()).toBe(86_400_000)
    }
  })
})

describe('shiftMonth：翻页按月加减，自动跨年', () => {
  it('12 月下一页翻到明年 1 月，1 月上一页翻回去年 12 月', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 })
    expect(shiftMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 })
  })

  it('加减 12 个月回到同一个月、跨好几年', () => {
    expect(shiftMonth(2026, 6, 12)).toEqual({ year: 2027, month: 6 })
    expect(shiftMonth(2025, 3, -15)).toEqual({ year: 2023, month: 12 })
  })
})
