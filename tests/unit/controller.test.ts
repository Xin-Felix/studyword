import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { FloatController } from '../../src/main/learning/controller'
import { JsonFile } from '../../src/main/store/json-file'
import { emptyProgressFile, ProgressStore } from '../../src/main/store/progress-store'
import { emptyWordsFile, WordsStore } from '../../src/main/store/words-store'
import type { LocalRating } from '../../src/shared/progress'
import { DEFAULT_SETTINGS, type Settings } from '../../src/shared/settings'
import type { FloatState } from '../../src/shared/state'
import type { Word } from '../../src/shared/words'

const T0 = 1_800_000_000_000
const word = (id: string, extra: Partial<Word> = {}): Word => ({
  id, word: id, ipaUs: '', ipaUk: '', audioUs: '', audioUk: '', senses: [], familiarity: 3, unit: '', ...extra
})

function setup(opts: { words?: Word[]; settings?: Partial<Settings>; onRated?: (id: string, rating: LocalRating) => void; poolKind?: () => 'book' | 'today' | null; isReady?: (w: Word) => boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-ctl-'))
  const words = new WordsStore(new JsonFile(join(dir, 'w.json'), emptyWordsFile))
  words.setBook({ id: 'book', name: '测试书', dictionaryId: 'd', total: 3 })
  words.upsert(opts.words ?? ['a', 'b', 'c'].map((id) => word(id)))
  const progress = new ProgressStore(new JsonFile(join(dir, 'p.json'), emptyProgressFile))
  const settings = { value: { ...DEFAULT_SETTINGS, intervalSec: 10, pool: 'book' as const, ...opts.settings }, get() { return this.value } }
  const states: FloatState[] = []
  const onPlay = vi.fn()
  let now = T0
  const ctl = new FloatController({
    settings, words, progress, onPlay, emit: (s) => states.push(s), now: () => now, random: () => 0.5, onRated: opts.onRated,
    poolKind: opts.poolKind, isReady: opts.isReady
  })
  const last = (): FloatState => states[states.length - 1]
  const advance = (sec: number): void => { now += sec * 1000; ctl.tick() }
  return { ctl, progress, settings, states, last, advance, onPlay, words }
}

describe('FloatController', () => {
  it('start 选一个词显示并记一次展示', () => {
    const { ctl, last, progress } = setup()
    ctl.start()
    expect(last()).toMatchObject({ view: 'word', expanded: false, paused: [], seq: 1 })
    expect(progress.get(last().word!.id)?.shown).toBe(1)
  })

  it('到了间隔才换词，换的词不重复', () => {
    const { ctl, last, advance } = setup()
    ctl.start()
    const first = last().word!.id
    advance(9)
    expect(last().seq).toBe(1)
    advance(1)
    expect(last().seq).toBe(2)
    expect(last().word!.id).not.toBe(first)
  })

  it('悬停时暂停，离开后重新完整计时', () => {
    const { ctl, last, advance } = setup()
    ctl.start()
    ctl.setHover(true)
    expect(last()).toMatchObject({ expanded: true, paused: ['hover'] })
    advance(60)
    expect(last().seq).toBe(1)
    ctl.setHover(false)
    advance(9)
    expect(last().seq).toBe(1)
    advance(1)
    expect(last().seq).toBe(2)
  })

  it('固定展开(pin)同样暂停轮播，再按一次恢复', () => {
    const { ctl, last, advance } = setup()
    ctl.start()
    ctl.togglePin()
    advance(100)
    expect(last()).toMatchObject({ expanded: true, pinned: true, seq: 1 })
    ctl.togglePin()
    expect(last()).toMatchObject({ expanded: false, pinned: false })

    // 悬停展开不等于固定：状态里要能区分，界面才能显示“已固定”
    ctl.setHover(true)
    expect(last()).toMatchObject({ expanded: true, pinned: false })
  })

  it('评分：写进度、立刻换词、收起；刚评完悬停事件被忽略，直到鼠标离开', () => {
    const { ctl, last, progress } = setup()
    ctl.start()
    ctl.setHover(true)
    const id = last().word!.id
    ctl.rate('unknown')
    expect(progress.get(id)).toMatchObject({ box: 0, flagged: true, rated: 1, last: 'unknown' })
    expect(last()).toMatchObject({ lastRating: 'unknown', expanded: false, seq: 2 })
    expect(last().word!.id).not.toBe(id)
    ctl.setHover(true)
    expect(last().expanded).toBe(false)
    ctl.setHover(false)
    ctl.setHover(true)
    expect(last().expanded).toBe(true)
  })

  it('固定着评分：评分照常记、换到下一个词，但仍然固定、保持展开，不收成小条', () => {
    const { ctl, last, progress, advance } = setup()
    ctl.start()
    ctl.setHover(true)
    ctl.togglePin()
    const id = last().word!.id
    ctl.rate('known')
    expect(progress.get(id)).toMatchObject({ rated: 1, last: 'known' })
    expect(last()).toMatchObject({ lastRating: 'known', expanded: true, pinned: true, seq: 2 })
    expect(last().word!.id).not.toBe(id)
    // 固定着就不自动换词；再评一次还是固定
    advance(100)
    expect(last().seq).toBe(2)
    ctl.rate('vague')
    expect(last()).toMatchObject({ expanded: true, pinned: true, seq: 3 })
  })
  it('固定着评分之后取消固定：鼠标还在卡片上就继续展开，不会被“刚评完”的屏蔽收起来', () => {
    const { ctl, last } = setup()
    ctl.start()
    ctl.setHover(true)
    ctl.togglePin()
    ctl.rate('unknown')
    ctl.togglePin()
    expect(last()).toMatchObject({ expanded: true, pinned: false })
    ctl.setHover(false)
    expect(last().expanded).toBe(false)
  })
  it('有新版本：状态里带版本号，没有就是 null；没变化时不重复推送；评分、换词不影响它', () => {
    const { ctl, last, states } = setup()
    ctl.start()
    expect(last().update).toBeNull()
    ctl.setUpdate('0.2.4')
    expect(last().update).toBe('0.2.4')
    const n = states.length
    ctl.setUpdate('0.2.4')
    expect(states).toHaveLength(n)
    ctl.rate('known')
    expect(last().update).toBe('0.2.4')
    ctl.next()
    expect(last().update).toBe('0.2.4')
    ctl.setUpdate(null)
    expect(last().update).toBeNull()
  })
  it('评分记到本地之后通知 onRated（给词和评分），没有当前词或被遮罩时不通知', () => {
    const seen: string[] = []
    const { ctl, last, progress } = setup({ onRated: (id, r) => seen.push(`${id}:${r}:${progress.get(id)?.rated}`) })
    ctl.start()
    const id = last().word!.id
    ctl.rate('vague')
    expect(seen).toEqual([`${id}:vague:1`])
    ctl.setOverlay({ view: 'login', message: '请登录' })
    ctl.rate('known')
    expect(seen).toHaveLength(1)
  })

  it('外观设置跟着状态下发，改了设置后刷新就带上新值', () => {
    const { ctl, last, settings } = setup()
    ctl.start()
    expect(last().look).toEqual({ floatScale: 1, floatOpacity: 0.95, floatBg: null, floatFg: null })
    settings.value = { ...settings.value, floatScale: 1.4, floatOpacity: 0.5, floatBg: '#1e3a8a', floatFg: '#ffffff' }
    ctl.refresh()
    expect(last().look).toEqual({ floatScale: 1.4, floatOpacity: 0.5, floatBg: '#1e3a8a', floatFg: '#ffffff' })
  })

  it('自动换词会清掉上一次评分的提示', () => {
    const { ctl, last, advance } = setup()
    ctl.start()
    ctl.rate('known')
    expect(last().lastRating).toBe('known')
    advance(10)
    expect(last().lastRating).toBeNull()
  })

  it('用户暂停、空闲、视频/演示都会暂停；对应开关关掉后不生效', () => {
    const a = setup()
    a.ctl.start()
    a.ctl.setUserPaused(true)
    a.ctl.setIdle(true)
    a.ctl.setMedia(true)
    expect(a.last().paused).toEqual(['user', 'idle', 'media'])
    a.advance(100)
    expect(a.last().seq).toBe(1)

    const b = setup({ settings: { pauseOnIdle: false, hideOnMedia: false } })
    b.ctl.start()
    b.ctl.setIdle(true)
    b.ctl.setMedia(true)
    expect(b.last().paused).toEqual([])
    b.advance(10)
    expect(b.last().seq).toBe(2)
  })

  it('覆盖层（未登录/同步中）不轮播、不评分，撤掉后自动选词', () => {
    const { ctl, last, advance, progress } = setup()
    ctl.setOverlay({ view: 'login', message: '请先登录' })
    ctl.start()
    expect(last()).toMatchObject({ view: 'login', message: '请先登录', word: null })
    ctl.rate('known')
    advance(100)
    expect(last().seq).toBe(0)
    expect(progress.boxCounts().every((n) => n === 0)).toBe(true)
    ctl.setOverlay(null)
    expect(last()).toMatchObject({ view: 'word', seq: 1 })
  })

  it('遮罩期间手动“下一个”不选词、不计展示；撤掉遮罩后 start 不会重复选词', () => {
    const { ctl, last, progress } = setup()
    ctl.setOverlay({ view: 'login', message: '请登录' })
    ctl.next()
    expect(last().seq).toBe(0)
    ctl.setOverlay(null)
    ctl.start()
    expect(last().seq).toBe(1)
    const shown = ['a', 'b', 'c'].reduce((n, id) => n + (progress.get(id)?.shown ?? 0), 0)
    expect(shown).toBe(1)
  })

  it('提示信息随状态下发，没变化时不重复推送', () => {
    const { ctl, last, states } = setup()
    ctl.start()
    expect(last().notice).toBeNull()
    ctl.setNotice('登录已过期')
    expect(last().notice).toBe('登录已过期')
    const n = states.length
    ctl.setNotice('登录已过期')
    expect(states.length).toBe(n)
    ctl.setNotice(null)
    expect(last().notice).toBeNull()
  })

  it('词池为空时显示空状态', () => {
    const { ctl, last } = setup({ words: [] })
    ctl.start()
    expect(last()).toMatchObject({ view: 'empty', word: null })
    expect(last().message).toContain('同步')
  })

  it('开了自动发音时，换词会通知播放单词', () => {
    const { ctl, onPlay, advance } = setup({ settings: { autoPlay: true } })
    ctl.start()
    advance(10)
    expect(onPlay).toHaveBeenCalledTimes(2)
    expect(onPlay).toHaveBeenCalledWith('word')
  })

  it('切换例句在多条之间循环；只有一条时不动', () => {
    const ex = (n: string) => ({ kind: 'normal' as const, en: n, cn: n })
    const { ctl, last } = setup({ words: [word('a', { examples: [ex('1'), ex('2')] })] })
    ctl.start()
    ctl.cycleExample()
    expect(last().exampleIndex).toBe(1)
    ctl.cycleExample()
    expect(last().exampleIndex).toBe(0)
    const one = setup({ words: [word('a', { examples: [ex('1')] })] })
    one.ctl.start()
    one.ctl.cycleExample()
    expect(one.last().exampleIndex).toBe(0)
  })

  it('改了间隔设置，下一次计时按新值', () => {
    const { ctl, last, advance, settings } = setup()
    ctl.start()
    settings.value = { ...settings.value, intervalSec: 5 }
    advance(10)
    expect(last().seq).toBe(2)
    advance(5)
    expect(last().seq).toBe(3)
  })

  it('间隔调小后，正在显示的词也按新间隔到点，不用等旧间隔走完', () => {
    const { ctl, last, advance, settings } = setup({ settings: { intervalSec: 60 } })
    ctl.start()
    advance(10)
    expect(last().seq).toBe(1)
    settings.value = { ...settings.value, intervalSec: 5 }
    advance(0)
    expect(last().seq).toBe(2)
  })

  it('间隔调大后，正在显示的词多留一会儿', () => {
    const { ctl, last, advance, settings } = setup({ settings: { intervalSec: 10 } })
    ctl.start()
    advance(8)
    settings.value = { ...settings.value, intervalSec: 30 }
    advance(10)
    expect(last().seq).toBe(1)
    advance(12)
    expect(last().seq).toBe(2)
  })

  it('refresh(true) 换词；refresh() 只刷新显示', () => {
    const { ctl, last } = setup()
    ctl.start()
    ctl.refresh()
    expect(last().seq).toBe(1)
    ctl.refresh(true)
    expect(last().seq).toBe(2)
  })
})
describe('FloatController：本地词库模式（只选查到了的词，池子永远是整本书）', () => {
  const ready = (ids: string[]) => (w: Word) => ids.includes(w.id)
  it('只从 isReady 的词里选；没查到的词不会出现', () => {
    const { ctl, last } = setup({ isReady: ready(['b']) })
    ctl.start()
    expect(last().view).toBe('word')
    expect(last().word!.id).toBe('b')
    ctl.next()
    expect(last().word!.id).toBe('b')
  })
  it('一个都没查到：显示“词池是空的”，之后有词查到了再 refresh(true) 就出词', () => {
    const readyIds: string[] = []
    const { ctl, last } = setup({ isReady: (w) => readyIds.includes(w.id) })
    ctl.start()
    expect(last().view).toBe('empty')
    readyIds.push('c')
    ctl.refresh(true)
    expect(last()).toMatchObject({ view: 'word' })
    expect(last().word!.id).toBe('c')
  })
  it('poolKind 指定 book 时，不看设置里的“今日列表”，也不被没有同步的今日列表挡住', () => {
    const { ctl, last, progress } = setup({ settings: { pool: 'today' }, poolKind: () => 'book' })
    // 今日列表里是一些不在这本书里的 id（比如扇贝那边的词）：按 today 来会把池子过滤空
    progress.setToday('2026-12-16', ['sb-1', 'sb-2'], 0, 2)
    ctl.start()
    expect(last().view).toBe('word')
    expect(['a', 'b', 'c']).toContain(last().word!.id)
  })
  it('不给 poolKind 和 isReady：和以前一样（扇贝模式的行为不变）', () => {
    const { ctl, last, progress } = setup({ settings: { pool: 'today' } })
    progress.setToday('2026-12-16', ['b'], 0, 1)
    ctl.start()
    expect(last().word!.id).toBe('b')
  })
  it('评分、固定、换词这些照常；评分不会因为 isReady 而选到没查到的词', () => {
    const { ctl, last } = setup({ isReady: ready(['a', 'c']) })
    ctl.start()
    for (let i = 0; i < 6; i++) {
      ctl.rate('known')
      expect(['a', 'c']).toContain(last().word!.id)
    }
  })
})
