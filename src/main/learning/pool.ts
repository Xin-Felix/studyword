import type { Progress } from '../../shared/progress'
import type { PoolKind } from '../../shared/settings'
import type { Word } from '../../shared/words'

export interface PoolInput {
  kind: PoolKind
  all: Word[]
  todayIds: string[]
  progress: (id: string) => Progress | undefined
}

/**
 * today：今日列表（今天要学的新词和到期要复习的老词）+ 标过“模糊/不认识”的难词；今日列表还没同步时退回本机全部词。
 * book：本机词库里的全部词（学过的词和今日新词）。
 */
export function buildPool({ kind, all, todayIds, progress }: PoolInput): Word[] {
  if (kind === 'book' || todayIds.length === 0) return all
  const today = new Set(todayIds)
  return all.filter((w) => today.has(w.id) || progress(w.id)?.flagged === true)
}
