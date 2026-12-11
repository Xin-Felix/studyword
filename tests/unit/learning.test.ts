import { describe, expect, it } from 'vitest'
import { applyRating, BOX_INTERVALS, MAX_BOX } from '../../src/main/learning/leitner'
import { pickNext } from '../../src/main/learning/picker'
import { buildPool } from '../../src/main/learning/pool'
import type { Progress } from '../../src/shared/progress'
import type { Word } from '../../src/shared/words'

const NOW = 1_800_000_000_000
const w = (id: string, familiarity = 3): Word => ({
  id, word: id, ipaUs: '', ipaUk: '', audioUs: '', audioUk: '', senses: [], familiarity, unit: ''
})
const prog = (m: Record<string, Partial<Progress>>) => (id: string): Progress | undefined =>
  m[id] ? { box: 0, due: 0, shown: 0, lastShown: 0, rated: 0, flagged: false, ...m[id] } : undefined

describe('applyRating（Leitner）', () => {
  it('认识：升一盒并拉长间隔，第 3 盒起毕业', () => {
    let p = applyRating(undefined, 'known', NOW)
    expect(p).toMatchObject({ box: 1, due: NOW + BOX_INTERVALS[1], rated: 1, flagged: false })
    p = applyRating(p, 'unknown', NOW)
    p = applyRating(p, 'known', NOW)
    p = applyRating(p, 'known', NOW)
    expect(p.flagged).toBe(true)
    p = applyRating(p, 'known', NOW)
    expect(p).toMatchObject({ box: 3, flagged: false })
  })

  it('认识到顶后停在最高盒', () => {
    let p = undefined as Progress | undefined
    for (let i = 0; i < 10; i++) p = applyRating(p, 'known', NOW)
    expect(p!.box).toBe(MAX_BOX)
    expect(p!.due).toBe(NOW + BOX_INTERVALS[MAX_BOX])
  })

  it('不认识：回第 0 盒、3 分钟后再来、标为难词', () => {
    const high = applyRating(applyRating(undefined, 'known', NOW), 'known', NOW)
    const p = applyRating(high, 'unknown', NOW)
    expect(p).toMatchObject({ box: 0, due: NOW + 3 * 60_000, flagged: true, last: 'unknown' })
  })

  it('模糊：盒子不动，按当前间隔再来，标为难词', () => {
    const p = applyRating(applyRating(undefined, 'known', NOW), 'vague', NOW)
    expect(p).toMatchObject({ box: 1, due: NOW + BOX_INTERVALS[1], flagged: true })
  })

  it('不修改传入的对象', () => {
    const before = applyRating(undefined, 'known', NOW)
    const copy = { ...before }
    applyRating(before, 'unknown', NOW)
    expect(before).toEqual(copy)
  })
})

describe('pickNext', () => {
  const words = [w('a', 5), w('b', 1), w('c', 3)]
  const mid = () => 0.5

  it('已评分且到期的词优先，最早到期的先出', () => {
    const p = prog({ a: { rated: 1, due: NOW - 10 }, b: { rated: 1, due: NOW - 500 } })
    expect(pickNext({ words, progress: p, now: NOW, random: mid })!.id).toBe('b')
  })

  it('还在“休息”的词不出，除非没有别的', () => {
    const resting = { rated: 1, due: NOW + 60_000, lastShown: NOW - 1000 }
    const p = prog({ a: resting, b: resting })
    expect(pickNext({ words, progress: p, now: NOW, random: mid })!.id).toBe('c')
    const all = prog({ a: resting, b: { ...resting, due: NOW + 5000 }, c: resting })
    expect(pickNext({ words, progress: all, now: NOW, random: mid })!.id).toBe('b')
  })

  it('没出现过的词先于出现过的，熟悉度低的先于熟悉度高的', () => {
    const p = prog({ c: { shown: 3, lastShown: NOW - 60_000 } })
    expect(pickNext({ words, progress: p, now: NOW, random: mid })!.id).toBe('b')
  })

  it('越久没出现越优先', () => {
    const ws = [w('x', 3), w('y', 3)]
    const p = prog({ x: { shown: 1, lastShown: NOW - 3_600_000 }, y: { shown: 1, lastShown: NOW - 60_000 } })
    expect(pickNext({ words: ws, progress: p, now: NOW, random: mid })!.id).toBe('x')
  })

  it('不连着出同一个词，只有一个词时除外', () => {
    expect(pickNext({ words, progress: prog({}), now: NOW, random: mid, excludeId: 'b' })!.id).not.toBe('b')
    expect(pickNext({ words: [w('only')], progress: prog({}), now: NOW, random: mid, excludeId: 'only' })!.id).toBe('only')
  })

  it('词池为空返回 null', () => {
    expect(pickNext({ words: [], progress: prog({}), now: NOW, random: mid })).toBeNull()
  })
})

describe('buildPool', () => {
  const all = [w('a'), w('b'), w('c'), w('d')]
  const p = prog({ d: { flagged: true, rated: 1 }, c: { rated: 1 } })

  it('today：今日列表加难词', () => {
    const ids = buildPool({ kind: 'today', all, todayIds: ['a'], progress: p }).map((x) => x.id)
    expect(ids).toEqual(['a', 'd'])
  })
  it('今日列表为空时退回整本', () => {
    expect(buildPool({ kind: 'today', all, todayIds: [], progress: p })).toHaveLength(4)
  })
  it('book：整本', () => {
    expect(buildPool({ kind: 'book', all, todayIds: ['a'], progress: p })).toHaveLength(4)
  })
})
