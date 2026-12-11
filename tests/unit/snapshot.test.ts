import { describe, expect, it } from 'vitest'
import type { RawLearningSync, RawSyncItem } from '../../src/main/shanbay/raw'
import { buildSnapshot, checkLearningSync, nextState, Schedule } from '../../src/main/shanbay/snapshot'

const S = Schedule
const item = (id: string, over: Partial<RawSyncItem> = {}): RawSyncItem => ({
  item_id: id, schedule: S.INIT, failed_count: 0, unknown_count: 7, updated_at: `2026-11-0${id.length}T01:02:03.456789+00:00`, ...over
})
const state = (a: RawSyncItem[], c: RawSyncItem[]): RawLearningSync => ({
  a_not_finished_items: a, c_not_finished_items: c, date: '2026-12-10', learning_time: 355
})

describe('nextState：浮窗评分折算成扇贝网页端的状态变化', () => {
  const st = (schedule: number, failed_count = 0) => ({ schedule, failed_count })

  it('认识：没动过或已在 TEST 的词直接学完，答错过的词先进 TEST', () => {
    expect(nextState(st(S.INIT), 'known')).toEqual(st(S.KNOWN))
    expect(nextState(st(S.TEST, 1), 'known')).toEqual(st(S.KNOWN, 1))
    expect(nextState(st(S.UNKNOWN, 1), 'known')).toEqual(st(S.TEST, 1))
    expect(nextState(st(S.KNOWN), 'known')).toBeNull()
  })

  it('不认识：回到 UNKNOWN，第一次记一次答错', () => {
    expect(nextState(st(S.INIT), 'unknown')).toEqual(st(S.UNKNOWN, 1))
    expect(nextState(st(S.INIT, 2), 'unknown')).toEqual(st(S.UNKNOWN, 3))
  })

  it('同一个词一天里再点不认识，不会把答错次数越滚越大', () => {
    expect(nextState(st(S.UNKNOWN, 1), 'unknown')).toBeNull()
    expect(nextState(st(S.TEST, 1), 'unknown')).toEqual(st(S.UNKNOWN, 1))
  })

  it('模糊按网页端的“提示”处理，和不认识一样', () => {
    for (const s of [S.INIT, S.UNKNOWN, S.TEST, S.KNOWN]) expect(nextState(st(s, 1), 'vague')).toEqual(nextState(st(s, 1), 'unknown'))
  })

  it('已学完的词不会再被改回去', () => {
    expect(nextState(st(S.KNOWN), 'unknown')).toBeNull()
    expect(nextState(st(S.KNOWN), 'vague')).toBeNull()
  })
})

describe('buildSnapshot', () => {
  const a = [item('zorble'), item('plinth')]
  const c = [item('quux', { updated_at: undefined }), item('flange', { schedule: S.UNKNOWN, failed_count: 1 }), item('gimbal')]

  it('整份快照：没动过的词原样带上，被评分的词挪到 known，日期和学习时长照抄', () => {
    const r = buildSnapshot(state(a, c), [{ id: 'gimbal', rating: 'known' }, { id: 'zorble', rating: 'unknown' }])
    expect(r.skipped).toBe(0)
    expect(r.body).toEqual({
      a_items: [
        { item_id: 'zorble', schedule: S.UNKNOWN, failed_count: 1, updated_at: a[0].updated_at },
        { item_id: 'plinth', schedule: S.INIT, failed_count: 0, updated_at: a[1].updated_at }
      ],
      a_items_known: [],
      c_items: [
        { item_id: 'quux', schedule: S.INIT, failed_count: 0 },
        { item_id: 'flange', schedule: S.UNKNOWN, failed_count: 1, updated_at: c[1].updated_at }
      ],
      c_items_known: [{ item_id: 'gimbal', schedule: S.KNOWN, failed_count: 0, updated_at: c[2].updated_at }],
      date: '2026-12-10',
      learning_time: 355
    })
    expect(r.changes.map((x) => [x.id, x.list, x.from.schedule, x.to.schedule])).toEqual([
      ['gimbal', 'c', S.INIT, S.KNOWN],
      ['zorble', 'a', S.INIT, S.UNKNOWN]
    ])
  })

  it('新词学完进 a_items_known，复习词学完进 c_items_known', () => {
    const r = buildSnapshot(state(a, c), [{ id: 'plinth', rating: 'known' }])
    expect(r.body?.a_items_known.map((x) => x.item_id)).toEqual(['plinth'])
    expect(r.body?.c_items_known).toEqual([])
    expect(r.body?.a_items.map((x) => x.item_id)).toEqual(['zorble'])
  })

  it('上报的词里没有 unknown_count，只有网页端也会发的四个字段', () => {
    const r = buildSnapshot(state(a, c), [{ id: 'quux', rating: 'known' }])
    const all = [...r.body!.a_items, ...r.body!.a_items_known, ...r.body!.c_items, ...r.body!.c_items_known]
    for (const it of all) expect(Object.keys(it).every((k) => ['item_id', 'schedule', 'failed_count', 'updated_at'].includes(k))).toBe(true)
  })

  it('同一个词的多次评分按顺序折算：不认识 → 认识 → 认识 才学完，答错只记一次', () => {
    const ev = (rating: 'known' | 'unknown' | 'vague') => ({ id: 'quux', rating })
    const one = buildSnapshot(state(a, c), [ev('unknown'), ev('vague'), ev('unknown')])
    expect(one.body?.c_items.find((x) => x.item_id === 'quux')).toMatchObject({ schedule: S.UNKNOWN, failed_count: 1 })
    const two = buildSnapshot(state(a, c), [ev('unknown'), ev('known')])
    expect(two.body?.c_items.find((x) => x.item_id === 'quux')).toMatchObject({ schedule: S.TEST, failed_count: 1 })
    const three = buildSnapshot(state(a, c), [ev('unknown'), ev('known'), ev('known')])
    expect(three.body?.c_items_known).toEqual([{ item_id: 'quux', schedule: S.KNOWN, failed_count: 1 }])
    expect(three.changes).toEqual([{ id: 'quux', list: 'c', from: { schedule: S.INIT, failed_count: 0 }, to: { schedule: S.KNOWN, failed_count: 1 } }])
  })

  it('扇贝今天没有或已学完的词：评分没有对应的上报，全都如此时不生成快照', () => {
    const r = buildSnapshot(state(a, c), [{ id: 'not-in-today', rating: 'known' }, { id: 'done-on-phone', rating: 'unknown' }])
    expect(r).toEqual({ body: null, changes: [], skipped: 2 })
  })

  it('评分没带来任何变化（比如已经是 UNKNOWN 又点不认识）时不生成快照', () => {
    expect(buildSnapshot(state(a, c), [{ id: 'flange', rating: 'unknown' }]).body).toBeNull()
  })

  it('没动过的词如果带着“已学完”或 -1 的答错次数，和网页端一样当成没动过再上报', () => {
    const dirty = [item('dirty1', { schedule: S.KNOWN }), item('dirty2', { failed_count: -1 })]
    const r = buildSnapshot(state([], [...dirty, item('quux')]), [{ id: 'quux', rating: 'known' }])
    expect(r.body?.c_items.map((x) => [x.item_id, x.schedule, x.failed_count])).toEqual([['dirty1', S.INIT, 0], ['dirty2', S.INIT, 0]])
  })

  it('同一个词在两个列表里，或在同一个列表里出现两次：拒绝生成', () => {
    expect(() => buildSnapshot(state([item('x')], [item('x')]), [{ id: 'x', rating: 'known' }])).toThrow(/不止一次/)
    expect(() => buildSnapshot(state([], [item('x'), item('x')]), [{ id: 'x', rating: 'known' }])).toThrow(/不止一次/)
  })

  it('不改动传入的状态对象', () => {
    const s = state(a, c)
    const before = JSON.stringify(s)
    buildSnapshot(s, [{ id: 'zorble', rating: 'known' }, { id: 'flange', rating: 'known' }])
    expect(JSON.stringify(s)).toBe(before)
  })
})

describe('checkLearningSync', () => {
  const ok = state([item('zorble')], [item('quux')])
  it('接受预期的结构，并保留原样', () => {
    expect(checkLearningSync(ok)).toEqual(ok)
  })
  it('结构不对时抛错，不拿猜的格式去写', () => {
    expect(() => checkLearningSync(null)).toThrow()
    expect(() => checkLearningSync({ ...ok, c_not_finished_items: undefined })).toThrow(/c_not_finished_items/)
    expect(() => checkLearningSync({ ...ok, date: '12/10' })).toThrow(/date/)
    expect(() => checkLearningSync({ ...ok, learning_time: '355' })).toThrow(/learning_time/)
    expect(() => checkLearningSync({ ...ok, a_not_finished_items: [{ item_id: 'x', schedule: 'INIT', failed_count: 0 }] })).toThrow(/格式/)
    expect(() => checkLearningSync({ ...ok, a_not_finished_items: [{ item_id: '', schedule: 0, failed_count: 0 }] })).toThrow(/格式/)
  })
})
