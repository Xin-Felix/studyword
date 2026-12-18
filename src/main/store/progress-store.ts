import { dayKey } from '../../shared/day'
import { emptyDayStats, type DayStats, type LocalRating, type Progress } from '../../shared/progress'
import { isLocalWordId } from '../../shared/words'
import type { FsrsScheduler } from '../learning/fsrs'
import { applyFsrsRating } from '../learning/fsrs'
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

// dayKey 挪到 shared/day.ts 了（渲染进程画月历要用同一份实现对日期字符串）；这里重新导出，
// writeback.ts/sync-service.ts 和已有测试都还从这里导入，不用跟着改
export { dayKey }

export class ProgressStore {
  private data: ProgressFile

  /** fsrs 只有本地词库的词会用到；不传时本地词库的评分会直接报错（调用方必须先准备好调度器） */
  constructor(
    private readonly file: JsonFile<ProgressFile>,
    private readonly fsrs?: FsrsScheduler
  ) {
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

  /**
   * 扇贝模式的词走 Leitner，本地词库的词走 FSRS。'easy' 只有本地词库的评分按钮会给出来，
   * 正常不会落到扇贝模式这条分支；万一真的落进来（上层没拦住），当“认识”处理，不报错也不乱算。
   */
  recordRating(id: string, rating: LocalRating, now: number): Progress {
    const p = isLocalWordId(id) ? this.recordFsrsRating(id, rating, now) : applyRating(this.data.items[id], rating === 'easy' ? 'known' : rating, now)
    this.data.items[id] = p
    this.stat(now)[rating] += 1
    this.file.save(this.data)
    return p
  }

  private recordFsrsRating(id: string, rating: LocalRating, now: number): Progress {
    if (!this.fsrs) throw new Error('本地词库的调度器还没准备好')
    return applyFsrsRating(this.fsrs, this.data.items[id], rating, now)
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

  /**
   * 某个月每一天的统计（month 从 1 开始，1 是一月），设置页的月历用。只返回真的存过记录的
   * 日期；应用那天没开过，或者超出 90 天的保留范围，对应的 key 就不会出现在结果里（渲染端
   * 自己按空/0 处理，不是报错）。
   */
  statsForMonth(year: number, month: number): Record<string, DayStats> {
    const prefix = `${year}-${String(month).padStart(2, '0')}-`
    const result: Record<string, DayStats> = {}
    for (const [k, v] of Object.entries(this.data.stats)) if (k.startsWith(prefix)) result[k] = v
    return result
  }

  /** 各盒子里的词数，只统计扇贝模式、评过分的词：本地词库模式不再用 Leitner 盒子调度，这个字段对它没意义 */
  boxCounts(): number[] {
    const counts = new Array<number>(MAX_BOX + 1).fill(0)
    for (const [id, p] of Object.entries(this.data.items)) if (p.rated > 0 && !isLocalWordId(id)) counts[p.box] += 1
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
