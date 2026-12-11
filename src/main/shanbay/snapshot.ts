import type { Rating } from '../../shared/progress'
import type { RawLearningSync, RawSyncItem, RawSyncPut, RawSyncPutItem } from './raw'

/** 扇贝返回的数据和预期的结构对不上，或生成的快照没通过自检：这时不上报，也不该重试 */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SnapshotError'
  }
}

/**
 * 一个词今天学到哪一步（扇贝网页端脚本里的 schedule）：
 * INIT 没动过；UNKNOWN 答错过，要再认识两次；TEST 答错后认识了一次，再认识一次就学完；KNOWN 今天学完。
 * 之后哪天复习由服务端算，这里只管今天的状态。
 */
export const Schedule = { INIT: 0, UNKNOWN: 1, TEST: 2, KNOWN: 3 } as const

export interface ItemState {
  schedule: number
  failed_count: number
}

export interface RatingEvent {
  id: string
  rating: Rating
}

export interface Change {
  id: string
  list: 'a' | 'c'
  from: ItemState
  to: ItemState
}

export interface SnapshotResult {
  /** 要上报的整份快照；没有任何词需要改时为 null */
  body: RawSyncPut | null
  changes: Change[]
  /** 评分里扇贝今天没有、或今天已经学完的词，这些评分没有对应的上报 */
  skipped: number
}

/**
 * 把一次浮窗评分折算成扇贝网页端的状态变化，返回 null 表示没有变化。
 *
 * 和网页端一致的部分：认识会让 INIT/TEST 直接学完，让 UNKNOWN 进入 TEST；不认识回到 UNKNOWN 并记一次答错。
 * 浮窗里的“模糊”扇贝没有对应的按钮，按网页端的“提示”处理，它在扇贝里等同于不认识。
 *
 * 和网页端不一样的部分：每个词每天最多记一次答错。浮窗上的评分是随手一瞥，同一个词一天里可能被点很多次，
 * 不能把答错次数滚大；已经学完的词不会再被改回未学完（服务端是否接受没有验证过，也没必要冒险）。
 */
export function nextState(cur: ItemState, rating: Rating): ItemState | null {
  if (rating === 'known') {
    if (cur.schedule === Schedule.INIT || cur.schedule === Schedule.TEST) return { ...cur, schedule: Schedule.KNOWN }
    if (cur.schedule === Schedule.UNKNOWN) return { ...cur, schedule: Schedule.TEST }
    return null
  }
  if (cur.schedule === Schedule.INIT) return { schedule: Schedule.UNKNOWN, failed_count: cur.failed_count + 1 }
  if (cur.schedule === Schedule.TEST) return { ...cur, schedule: Schedule.UNKNOWN }
  return null
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function checkItems(name: string, v: unknown): RawSyncItem[] {
  if (!Array.isArray(v)) throw new SnapshotError(`${name} 不是列表`)
  for (const it of v) {
    if (
      !isObj(it) ||
      typeof it.item_id !== 'string' ||
      !it.item_id ||
      typeof it.schedule !== 'number' ||
      !Number.isFinite(it.failed_count as number) ||
      (it.updated_at !== undefined && typeof it.updated_at !== 'string')
    ) {
      throw new SnapshotError(`${name} 里有格式不认识的词`)
    }
  }
  return v as RawSyncItem[]
}

/** 服务端返回的结构和预期不一样（多半是扇贝改了接口）时抛错，宁可不上报也不要拿猜的格式去写 */
export function checkLearningSync(raw: unknown): RawLearningSync {
  if (!isObj(raw)) throw new SnapshotError('learning/items/sync 返回的不是对象')
  const a = checkItems('a_not_finished_items', raw.a_not_finished_items)
  const c = checkItems('c_not_finished_items', raw.c_not_finished_items)
  if (typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) throw new SnapshotError('date 格式不对')
  if (typeof raw.learning_time !== 'number' || !Number.isFinite(raw.learning_time)) throw new SnapshotError('learning_time 格式不对')
  return { a_not_finished_items: a, c_not_finished_items: c, date: raw.date, learning_time: raw.learning_time }
}

/**
 * 根据扇贝现在的状态和一批评分，生成要上报的整份快照。
 *
 * 网页端上报的是“全部没学完的词 + 这次学完的词”，不是单个词的操作，所以这里同样把没动过的词原样带上
 * （含 updated_at），只改被评分的词；一个词都不能少，也不能多，对不上就抛错。
 */
export function buildSnapshot(state: RawLearningSync, events: readonly RatingEvent[]): SnapshotResult {
  const where = new Map<string, 'a' | 'c'>()
  for (const [list, items] of [['a', state.a_not_finished_items], ['c', state.c_not_finished_items]] as const) {
    for (const it of items) {
      if (where.has(it.item_id)) throw new SnapshotError(`词 ${it.item_id} 在未学完列表里出现了不止一次`)
      where.set(it.item_id, list)
    }
  }

  const now = new Map<string, ItemState>()
  const first = new Map<string, ItemState>()
  const cur = (it: RawSyncItem): ItemState => ({ schedule: it.schedule, failed_count: it.failed_count })
  const byId = new Map<string, RawSyncItem>()
  for (const it of [...state.a_not_finished_items, ...state.c_not_finished_items]) byId.set(it.item_id, it)

  let skipped = 0
  for (const ev of events) {
    const it = byId.get(ev.id)
    if (!it) {
      skipped++
      continue
    }
    const from = now.get(ev.id) ?? cur(it)
    const to = nextState(from, ev.rating)
    if (!to) continue
    if (!first.has(ev.id)) first.set(ev.id, cur(it))
    now.set(ev.id, to)
  }

  const changes: Change[] = [...now].map(([id, to]) => ({ id, list: where.get(id)!, from: first.get(id)!, to }))
  if (changes.length === 0) return { body: null, changes, skipped }

  const out: RawSyncPut = { a_items: [], a_items_known: [], c_items: [], c_items_known: [], date: state.date, learning_time: state.learning_time }
  for (const [list, items] of [['a', state.a_not_finished_items], ['c', state.c_not_finished_items]] as const) {
    const unfinished = list === 'a' ? out.a_items : out.c_items
    const known = list === 'a' ? out.a_items_known : out.c_items_known
    for (const it of items) {
      const changed = now.get(it.item_id)
      const s = changed ?? cur(it)
      const entry: RawSyncPutItem = { item_id: it.item_id, schedule: s.schedule, failed_count: s.failed_count }
      if (it.updated_at) entry.updated_at = it.updated_at
      if (changed?.schedule === Schedule.KNOWN) {
        known.push(entry)
        continue
      }
      // 和网页端上报前的清洗一致：没学完的词不该带着“已学完”或 -1 的答错次数，遇到就当没动过
      if (s.schedule === Schedule.KNOWN || s.failed_count === -1) {
        entry.schedule = Schedule.INIT
        entry.failed_count = 0
      }
      unfinished.push(entry)
    }
  }

  if (
    out.a_items.length + out.a_items_known.length !== state.a_not_finished_items.length ||
    out.c_items.length + out.c_items_known.length !== state.c_not_finished_items.length
  ) {
    throw new SnapshotError('生成的快照和扇贝返回的词数对不上，已放弃上报')
  }
  return { body: out, changes, skipped }
}
