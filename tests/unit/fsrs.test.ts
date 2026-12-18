import { describe, expect, it } from 'vitest'
import { applyFsrsRating, createFsrsScheduler } from '../../src/main/learning/fsrs'
import type { Progress } from '../../src/shared/progress'

const NOW = Date.parse('2026-12-17T00:00:00Z')
const DAY = 86_400_000

describe('FSRS（本地词库模式的调度）', () => {
  it('第一次评分：新建一张卡片，due 是未来的时间戳，rated 记一次，fsrs 状态都填上了', async () => {
    const scheduler = await createFsrsScheduler()
    const p = applyFsrsRating(scheduler, undefined, 'known', NOW)
    expect(p.rated).toBe(1)
    expect(p.last).toBe('known')
    expect(p.due).toBeGreaterThan(NOW)
    expect(p.fsrs).toBeDefined()
    expect(p.fsrs!.stability).toBeGreaterThan(0)
    expect(p.fsrs!.difficulty).toBeGreaterThan(0)
    expect(p.fsrs!.reps).toBe(1)
    expect(p.fsrs!.lapses).toBe(0)
    expect(p.fsrs!.lastReview).toBe(NOW)
  })

  it('box 不再更新：本地词库模式不用它调度，新建和之后评分都保持原样', async () => {
    const scheduler = await createFsrsScheduler()
    const p1 = applyFsrsRating(scheduler, undefined, 'known', NOW)
    expect(p1.box).toBe(0)
    const p2 = applyFsrsRating(scheduler, { ...p1, box: 0 }, 'known', NOW + DAY)
    expect(p2.box).toBe(0)
  })

  it('“简单”比“认识”涨得更多：同样的历史，接下来再出现的间隔应该更长', async () => {
    // 稳定度这个数本身在某些具体输入下，“认识”和“简单”算出来可能一样（直接用真实的 ts-fsrs 跑过确认，
    // 不是这边算错了）；但最终排的间隔（due、scheduledDays）这个用户能感知到的结果，“简单”一定不会更短
    const scheduler = await createFsrsScheduler()
    let base: Progress | undefined
    base = applyFsrsRating(scheduler, base, 'known', NOW)
    base = applyFsrsRating(scheduler, base, 'known', NOW + 5 * DAY)
    const afterKnown = applyFsrsRating(scheduler, base, 'known', NOW + 25 * DAY)
    const afterEasy = applyFsrsRating(scheduler, base, 'easy', NOW + 25 * DAY)
    expect(afterEasy.due).toBeGreaterThan(afterKnown.due)
    expect(afterEasy.fsrs!.scheduledDays).toBeGreaterThan(afterKnown.fsrs!.scheduledDays)
  })

  it('“不认识”：记一次 lapse，回到很短的间隔，标成难词（flagged）', async () => {
    const scheduler = await createFsrsScheduler()
    let base: Progress | undefined
    base = applyFsrsRating(scheduler, base, 'known', NOW)
    base = applyFsrsRating(scheduler, base, 'known', NOW + 5 * DAY)
    const p = applyFsrsRating(scheduler, base, 'unknown', NOW + 25 * DAY)
    expect(p.fsrs!.lapses).toBe(base.fsrs!.lapses + 1)
    expect(p.due - (NOW + 25 * DAY)).toBeLessThan(DAY) // 一天以内就会再出现
    expect(p.flagged).toBe(true)
  })

  it('“模糊”：标成难词，但不算一次 lapse（不是“忘记”，只是“有点犹豫”）', async () => {
    const scheduler = await createFsrsScheduler()
    const p = applyFsrsRating(scheduler, undefined, 'vague', NOW)
    expect(p.flagged).toBe(true)
    expect(p.fsrs!.lapses).toBe(0)
  })

  it('“认识”且没有进入重新学习：不是难词', async () => {
    const scheduler = await createFsrsScheduler()
    const p = applyFsrsRating(scheduler, undefined, 'known', NOW)
    expect(p.flagged).toBe(false)
  })

  it('存盘再读回来（Date 转数字时间戳再转回去）接着评分，结果和不落盘连续评一样合理：第二次评分的稳定度比第一次高', async () => {
    const scheduler = await createFsrsScheduler()
    const first = applyFsrsRating(scheduler, undefined, 'known', NOW)
    // 模拟真实存盘：JSON 序列化一轮，确保 fsrs 字段都是普通数字/字符串，没有漏存的 Date 对象
    const reloaded = JSON.parse(JSON.stringify(first)) as Progress
    const second = applyFsrsRating(scheduler, reloaded, 'known', NOW + 5 * DAY)
    expect(second.fsrs!.stability).toBeGreaterThan(first.fsrs!.stability)
    expect(second.fsrs!.reps).toBe(2)
  })

  it('同一个调度器可以反复给不同的词算，互不影响', async () => {
    const scheduler = await createFsrsScheduler()
    const a = applyFsrsRating(scheduler, undefined, 'known', NOW)
    const b = applyFsrsRating(scheduler, undefined, 'unknown', NOW)
    expect(a.fsrs!.state).not.toBe(b.fsrs!.state)
    expect(a.last).toBe('known')
    expect(b.last).toBe('unknown')
  })
})
