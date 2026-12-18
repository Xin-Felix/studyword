import { DefaultScheduler, Rating as FsrsGrade } from 'ts-fsrs'
import type { FsrsState, LocalRating, Progress } from '../../shared/progress'
import { newProgress } from './leitner'

/**
 * ts-fsrs 的真实类型是从一堆可配置的泛型（调度策略、时间表示等）推出来的，几乎没法在业务代码里
 * 直接手写一个字面量去满足它。这里按实测跑出来的真实字段（见这个文件的单测）自己定义一套
 * 简化接口，只在创建调度器这一行转一道，往后全项目都用这套干净的类型。
 */
export interface FsrsCard {
  difficulty: number
  stability: number
  stabilityFast: number
  /** ts-fsrs 的卡片状态：0 新、1 学习中、2 复习、3 重新学习 */
  state: number
  /** 比 state 更粗的分类（新/学习中，不管是第一次学还是复发重学/复习），学习步骤中间件要用，必须带着 */
  scheduleStatus: string
  reps: number
  lapses: number
  scheduledDays: number
  learningStep: number
  dueAt: Date
  lastReviewAt: Date | null
  cardId: string
}
export interface FsrsScheduler {
  newCard(opts: { now: Date }): FsrsCard
  review(opts: { card: FsrsCard; grade: FsrsGrade; now: Date }): { card: FsrsCard }
}

/** 调度器只需要建一次，之后反复用；创建是异步的（内部要装载模型参数） */
export async function createFsrsScheduler(): Promise<FsrsScheduler> {
  const scheduler = await DefaultScheduler()
  return scheduler as unknown as FsrsScheduler
}

/** 本地词库比扇贝模式多的“简单”对应 FSRS 的 Easy；不认识/模糊/认识对应再来一次/困难/良好 */
const GRADE: Record<LocalRating, FsrsGrade> = {
  unknown: FsrsGrade.Again,
  vague: FsrsGrade.Hard,
  known: FsrsGrade.Good,
  easy: FsrsGrade.Easy
}

/** 重新学习中的词，和 Leitner 的“模糊/不认识”一样，算作还没毕业的难词 */
const RELEARNING_STATE = 3

/** 把存着的 FsrsState（纯数字，能直接存 JSON）还原成 ts-fsrs 认识的卡片；dueAt 这次复习用不上内容本身，给个占位值 */
function toCard(prev: FsrsState): FsrsCard {
  return {
    difficulty: prev.difficulty,
    stability: prev.stability,
    stabilityFast: prev.stabilityFast,
    state: prev.state,
    scheduleStatus: prev.scheduleStatus,
    reps: prev.reps,
    lapses: prev.lapses,
    scheduledDays: prev.scheduledDays,
    learningStep: prev.learningStep,
    lastReviewAt: prev.lastReview === null ? null : new Date(prev.lastReview),
    dueAt: prev.lastReview === null ? new Date() : new Date(prev.lastReview),
    cardId: prev.cardId
  }
}

/** 把 ts-fsrs 返回的卡片（Date 字段）转成能直接存 JSON 的纯数字结构 */
function fromCard(card: FsrsCard): FsrsState {
  return {
    difficulty: card.difficulty,
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    state: card.state,
    scheduleStatus: card.scheduleStatus,
    reps: card.reps,
    lapses: card.lapses,
    scheduledDays: card.scheduledDays,
    learningStep: card.learningStep,
    lastReview: card.lastReviewAt ? card.lastReviewAt.getTime() : null,
    cardId: card.cardId
  }
}

/**
 * 本地词库模式的评分：用 FSRS 算下次复习时间，写进同一个 due 字段（和 Leitner 共用，
 * 选词逻辑 picker.ts/pool.ts 不用关心是哪套算法算出来的）。box 不再更新。
 */
export function applyFsrsRating(scheduler: FsrsScheduler, prev: Progress | undefined, rating: LocalRating, now: number): Progress {
  const p: Progress = { ...(prev ?? newProgress()) }
  const nowDate = new Date(now)
  const card = prev?.fsrs ? toCard(prev.fsrs) : scheduler.newCard({ now: nowDate })
  const { card: next } = scheduler.review({ card, grade: GRADE[rating], now: nowDate })
  p.fsrs = fromCard(next)
  p.due = next.dueAt.getTime()
  p.rated += 1
  p.last = rating
  p.flagged = rating === 'vague' || next.state === RELEARNING_STATE
  return p
}
