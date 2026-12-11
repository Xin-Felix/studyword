export type Rating = 'known' | 'vague' | 'unknown'

/** 单个词在本地的学习进度（只存本机，不回写扇贝） */
export interface Progress {
  /** Leitner 盒子 0..5 */
  box: number
  /** 下次到期时间（毫秒时间戳），0 表示还没评过 */
  due: number
  shown: number
  lastShown: number
  rated: number
  /** 标过“模糊/不认识”且还没毕业 */
  flagged: boolean
  last?: Rating
}

export interface DayStats {
  shown: number
  known: number
  vague: number
  unknown: number
}

export const emptyDayStats = (): DayStats => ({ shown: 0, known: 0, vague: 0, unknown: 0 })
