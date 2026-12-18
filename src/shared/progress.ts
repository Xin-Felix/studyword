export type Rating = 'known' | 'vague' | 'unknown'
/**
 * 本地词库比扇贝模式多一档“简单”（对应 FSRS 的 Easy），只有本地词库的评分按钮会给出这个值。
 * 扇贝模式的写回、状态机等只认 Rating 这三档，不会收到 'easy'。
 */
export type LocalRating = Rating | 'easy'

/**
 * FSRS 的记忆状态（本地词库模式用）：难度和长期/短期稳定度，以及复习次数这些计数器。
 * 字段名和取值直接对应 ts-fsrs 的卡片结构，方便原样转存/取回，不用额外翻译一遍。
 */
export interface FsrsState {
  difficulty: number
  stability: number
  stabilityFast: number
  /** ts-fsrs 的卡片状态：0 新、1 学习中、2 复习、3 重新学习 */
  state: number
  /** 比 state 更粗的分类，ts-fsrs 的“学习步骤”中间件要用，照原样存、照原样还给它就行，不用关心具体取值 */
  scheduleStatus: string
  reps: number
  lapses: number
  scheduledDays: number
  learningStep: number
  /** 上次复习的时间戳；还没复习过是 null */
  lastReview: number | null
  /** ts-fsrs 给这张卡片生成的 id，同样照原样存、照原样还给它，内容本身不重要 */
  cardId: string
}

/** 单个词在本地的学习进度（只存本机，不回写扇贝） */
export interface Progress {
  /** Leitner 盒子 0..5，扇贝模式用这个调度；本地词库模式不再更新这个字段，调度看 fsrs */
  box: number
  /** 下次到期时间（毫秒时间戳），0 表示还没评过。两套算法共用同一个字段，选词逻辑不用关心是哪套算出来的 */
  due: number
  shown: number
  lastShown: number
  rated: number
  /** 标过“模糊/不认识”（本地词库模式下是“模糊”或 FSRS 判定为“重新学习”）且还没毕业 */
  flagged: boolean
  last?: LocalRating
  /** 本地词库模式的 FSRS 状态；扇贝模式的词没有这个字段 */
  fsrs?: FsrsState
}

export interface DayStats {
  shown: number
  known: number
  vague: number
  unknown: number
  /** 本地词库模式才会有的一档，扇贝模式永远是 0 */
  easy: number
}

export const emptyDayStats = (): DayStats => ({ shown: 0, known: 0, vague: 0, unknown: 0, easy: 0 })
