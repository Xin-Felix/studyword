import type { Rating } from '../../shared/progress'
import type { JsonFile } from './json-file'

/** 一次还没上报给扇贝的浮窗评分 */
export interface OutboxEvent {
  /** 递增编号，上报成功后按它删除，期间新来的评分不会被误删 */
  seq: number
  id: string
  rating: Rating
  at: number
  /** 评分时浮窗用的词书；词书变了就不能再套到别的书上 */
  book: string
}

export interface OutboxFile {
  version: 1
  seq: number
  events: OutboxEvent[]
  /** 最近一次成功改到扇贝里的情况，设置页显示用 */
  reported: { date: string; words: number; at: number } | null
}

export const emptyOutboxFile = (): OutboxFile => ({ version: 1, seq: 0, events: [], reported: null })

/** 一直连不上扇贝时不让文件无限变大，最旧的先丢 */
const MAX_EVENTS = 500
const RATINGS: readonly string[] = ['known', 'vague', 'unknown']

const isEvent = (e: unknown): e is OutboxEvent => {
  const v = e as OutboxEvent | null
  return (
    typeof v === 'object' &&
    v !== null &&
    Number.isFinite(v.seq) &&
    typeof v.id === 'string' &&
    RATINGS.includes(v.rating) &&
    Number.isFinite(v.at) &&
    typeof v.book === 'string'
  )
}

/** 待上报的评分队列。落盘，重启或断网后还在；文件被改坏时按空队列处理 */
export class OutboxStore {
  private data: OutboxFile

  constructor(private readonly file: JsonFile<OutboxFile>) {
    const raw = file.load() as Partial<OutboxFile> | null
    const events = Array.isArray(raw?.events) ? raw.events.filter(isEvent) : []
    const rep = raw?.reported
    this.data = {
      version: 1,
      seq: Math.max(Number.isFinite(raw?.seq) ? (raw?.seq as number) : 0, ...events.map((e) => e.seq)),
      events,
      reported: rep && typeof rep.date === 'string' && Number.isFinite(rep.words) && Number.isFinite(rep.at) ? rep : null
    }
  }

  size(): number {
    return this.data.events.length
  }

  add(id: string, rating: Rating, at: number, book: string): void {
    this.data.events.push({ seq: ++this.data.seq, id, rating, at, book })
    if (this.data.events.length > MAX_EVENTS) this.data.events.splice(0, this.data.events.length - MAX_EVENTS)
    this.file.save(this.data)
  }

  /** 还有效的评分（按发生顺序）；超过 maxAgeMs 的顺手丢掉：隔了这么久再套到扇贝今天的状态上已经没有意义 */
  pending(now: number, maxAgeMs: number): OutboxEvent[] {
    const fresh = this.data.events.filter((e) => now - e.at <= maxAgeMs)
    if (fresh.length !== this.data.events.length) {
      this.data.events = fresh
      this.file.save(this.data)
    }
    return fresh.slice()
  }

  remove(seqs: Iterable<number>): void {
    const gone = new Set(seqs)
    this.data.events = this.data.events.filter((e) => !gone.has(e.seq))
    this.file.save(this.data)
  }

  clear(): void {
    if (this.data.events.length === 0) return
    this.data.events = []
    this.file.save(this.data)
  }

  /** 记一次成功上报；同一天累加词数 */
  markReported(date: string, words: number, at: number): void {
    const prev = this.data.reported
    this.data.reported = { date, words: (prev?.date === date ? prev.words : 0) + words, at }
    this.file.save(this.data)
  }

  reported(): OutboxFile['reported'] {
    return this.data.reported ? { ...this.data.reported } : null
  }

  flush(): void {
    this.file.save(this.data)
    this.file.flush()
  }
}
