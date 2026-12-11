import type { Progress } from '../../shared/progress'
import type { Word } from '../../shared/words'

export interface PickInput {
  words: Word[]
  progress: (id: string) => Progress | undefined
  now: number
  random: () => number
  /** 刚显示过的词，尽量不连着出现 */
  excludeId?: string | null
}

/** 没出现过的词，当成很久没见 */
const NEVER_SHOWN_AGE = 365 * 24 * 3600 * 1000

/**
 * 选下一个词，规则从高到低：
 * 1. 评过分且已到期的词，最早到期的先出（“不认识”几分钟后会回来）；
 * 2. 其余没在“休息”的词里，越久没出现、扇贝熟悉度越低，越优先；
 * 3. 全都在休息，就取最快到期的那个，保证屏幕不空。
 */
export function pickNext(input: PickInput): Word | null {
  const { words, progress, now, random, excludeId } = input
  if (words.length === 0) return null
  let cands = words.filter((w) => w.id !== excludeId)
  if (cands.length === 0) cands = words

  let overdue: Word | null = null
  let overdueAt = Infinity
  let soonest: Word | null = null
  let soonestAt = Infinity
  const ready: Word[] = []
  for (const w of cands) {
    const p = progress(w.id)
    const rated = (p?.rated ?? 0) > 0
    const due = p?.due ?? 0
    if (!rated || due <= now) ready.push(w)
    if (rated && due <= now && due < overdueAt) [overdue, overdueAt] = [w, due]
    if (rated && due > now && due < soonestAt) [soonest, soonestAt] = [w, due]
  }
  if (overdue) return overdue
  if (ready.length > 0) return pickWeighted(ready, progress, now, random)
  return soonest ?? cands[0]
}

function pickWeighted(
  ready: Word[],
  progress: (id: string) => Progress | undefined,
  now: number,
  random: () => number
): Word {
  let best = ready[0]
  let bestScore = -1
  for (const w of ready) {
    const last = progress(w.id)?.lastShown || now - NEVER_SHOWN_AGE
    const fam = w.familiarity >= 1 && w.familiarity <= 5 ? w.familiarity : 3
    const score = (now - last) * (6 - fam) * (0.8 + 0.4 * random())
    if (score > bestScore) [best, bestScore] = [w, score]
  }
  return best
}
