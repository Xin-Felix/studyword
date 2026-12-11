import { emptyDayStats, type DayStats, type Progress, type Rating } from '../../shared/progress'
import { applyRating, MAX_BOX, newProgress } from '../learning/leitner'
import type { JsonFile } from './json-file'

export interface ProgressFile {
  version: 1
  items: Record<string, Progress>
  /** expected：同步时服务端报告的今日总数，已存数量比它少说明上次没拉完 */
  today: { date: string; ids: string[]; at: number; expected?: number } | null
  stats: Record<string, DayStats>
}

export const emptyProgressFile = (): ProgressFile => ({ version: 1, items: {}, today: null, stats: {} })

const KEEP_DAYS = 90

/** 本地日期 YYYY-MM-DD */
export function dayKey(ms: number): string {
  const d = new Date(ms)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export class ProgressStore {
  private data: ProgressFile

  constructor(private readonly file: JsonFile<ProgressFile>) {
    this.data = file.load()
  }

  get(id: string): Progress | undefined {
    return this.data.items[id]
  }

  markShown(id: string, now: number): void {
    const p = (this.data.items[id] ??= newProgress())
    p.shown += 1
    p.lastShown = now
    this.stat(now).shown += 1
    this.file.save(this.data)
  }

  recordRating(id: string, rating: Rating, now: number): Progress {
    const p = applyRating(this.data.items[id], rating, now)
    this.data.items[id] = p
    this.stat(now)[rating] += 1
    this.file.save(this.data)
    return p
  }

  todayIds(): string[] {
    return this.data.today?.ids ?? []
  }
  todayDate(): string | null {
    return this.data.today?.date ?? null
  }
  /** 今天的列表是否完整拿到了：日期是今天，且数量不少于当时服务端报告的总数 */
  todayComplete(now: number): boolean {
    const t = this.data.today
    return !!t && t.date === dayKey(now) && t.ids.length >= (t.expected ?? 0)
  }
  /** 上次拉取今日列表的时间，没拉过是 0 */
  todayAt(): number {
    return this.data.today?.at ?? 0
  }
  setToday(date: string, ids: string[], now: number, expected?: number): void {
    this.data.today = { date, ids, at: now, expected }
    this.file.save(this.data)
  }

  statsFor(now: number): DayStats {
    return { ...(this.data.stats[dayKey(now)] ?? emptyDayStats()) }
  }

  /** 各盒子里的词数，只统计评过分的词 */
  boxCounts(): number[] {
    const counts = new Array<number>(MAX_BOX + 1).fill(0)
    for (const p of Object.values(this.data.items)) if (p.rated > 0) counts[p.box] += 1
    return counts
  }

  private stat(now: number): DayStats {
    const key = dayKey(now)
    const stats = (this.data.stats[key] ??= emptyDayStats())
    const keys = Object.keys(this.data.stats)
    if (keys.length > KEEP_DAYS) {
      for (const k of keys.sort().slice(0, keys.length - KEEP_DAYS)) delete this.data.stats[k]
    }
    return stats
  }

  flush(): void {
    this.file.save(this.data)
    this.file.flush()
  }
}
