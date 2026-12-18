import { MAX_BOX } from './leitner'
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

/**
 * 本地词库的词没有扇贝熟悉度（永远是 0），直接按原来的逻辑会退成固定值 3，
 * “熟悉度低的优先”这条在本地词库模式下就形同虚设了。这里借 Leitner 盒子换算一个
 * 同样 1~5 的值：盒子越低（越生疏）换算出来越接近 1，越容易被优先选中。
 */
function familiarityFromBox(box: number | undefined): number {
  if (box === undefined) return 3
  return 1 + (Math.min(Math.max(box, 0), MAX_BOX) / MAX_BOX) * 4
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
    const p = progress(w.id)
    const last = p?.lastShown || now - NEVER_SHOWN_AGE
    const fam = w.familiarity >= 1 && w.familiarity <= 5 ? w.familiarity : familiarityFromBox(p?.box)
    const score = (now - last) * (6 - fam) * (0.8 + 0.4 * random())
    if (score > bestScore) [best, bestScore] = [w, score]
  }
  return best
}
