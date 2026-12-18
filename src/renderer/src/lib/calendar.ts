import { dayKey } from '../../../shared/day'

/** 月历格子：没有数据也会有这一格（比如这个月还没到的日子），inMonth 为 false 的是占位用的上/下月日期 */
export interface CalendarCell {
  /** YYYY-MM-DD，和统计数据的 key 对得上 */
  date: string
  day: number
  inMonth: boolean
}

/**
 * 某年某月（month 从 1 开始）按周一到周日对齐的月历，每行 7 天。月初/月末不满一周的格子
 * 用上个月/下个月的日期占位（inMonth 为 false），这样每周几都对在同一列，不会错位。
 */
export function buildCalendarWeeks(year: number, month: number): CalendarCell[][] {
  const first = new Date(year, month - 1, 1)
  const daysInMonth = new Date(year, month, 0).getDate()
  // Date.getDay()：0 是周日、1 是周一……这里换算成“周一=0 ... 周日=6”才能对齐到周一开头的格子
  const leading = (first.getDay() + 6) % 7
  const totalCells = Math.ceil((leading + daysInMonth) / 7) * 7
  const cells: CalendarCell[] = []
  for (let i = 0; i < totalCells; i++) {
    const dayNum = i - leading + 1
    const d = new Date(year, month - 1, dayNum)
    cells.push({ date: dayKey(d.getTime()), day: d.getDate(), inMonth: dayNum >= 1 && dayNum <= daysInMonth })
  }
  const weeks: CalendarCell[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/** 月份加减（delta 可以是负数），跨年自动进位/借位，返回 1-12 的 month */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const total = (year * 12 + (month - 1)) + delta
  return { year: Math.floor(total / 12), month: (((total % 12) + 12) % 12) + 1 }
}
