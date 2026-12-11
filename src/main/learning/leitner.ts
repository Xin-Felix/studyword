import type { Progress, Rating } from '../../shared/progress'

const MIN = 60_000

/** 盒子 0..5 对应的复现间隔：3 分钟、10 分钟、1 小时、1 天、3 天、7 天 */
export const BOX_INTERVALS = [3 * MIN, 10 * MIN, 60 * MIN, 24 * 60 * MIN, 3 * 24 * 60 * MIN, 7 * 24 * 60 * MIN]
export const MAX_BOX = BOX_INTERVALS.length - 1
/** 升到这一盒就不再算“难词” */
export const GRADUATE_BOX = 3

export const newProgress = (): Progress => ({
  box: 0,
  due: 0,
  shown: 0,
  lastShown: 0,
  rated: 0,
  flagged: false
})

/**
 * 认识：升一盒，间隔拉长；
 * 模糊：盒子不变，按当前间隔再来一次；
 * 不认识：回到第 0 盒，几分钟后再来。
 */
export function applyRating(prev: Progress | undefined, rating: Rating, now: number): Progress {
  const p: Progress = { ...(prev ?? newProgress()) }
  if (rating === 'known') {
    p.box = Math.min(p.box + 1, MAX_BOX)
    if (p.box >= GRADUATE_BOX) p.flagged = false
  } else if (rating === 'unknown') {
    p.box = 0
    p.flagged = true
  } else {
    p.flagged = true
  }
  p.due = now + BOX_INTERVALS[p.box]
  p.rated += 1
  p.last = rating
  return p
}
