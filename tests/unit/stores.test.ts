import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizeSettings } from '../../src/shared/normalize'
import { DEFAULT_SETTINGS } from '../../src/shared/settings'
import { JsonFile } from '../../src/main/store/json-file'
import { SettingsStore } from '../../src/main/store/settings-store'
import { dayKey, emptyProgressFile, ProgressStore } from '../../src/main/store/progress-store'
import { emptyWordsFile, WordsStore } from '../../src/main/store/words-store'
import type { Word } from '../../src/shared/words'

const dir = (): string => mkdtempSync(join(tmpdir(), 'sw-store-'))
const word = (id: string, extra: Partial<Word> = {}): Word => ({
  id, word: id, ipaUs: '', ipaUk: '', audioUs: '', audioUk: '', senses: [], familiarity: 0, unit: '', ...extra
})

describe('normalizeSettings', () => {
  it('缺的补默认值，越界的夹回范围，类型不对的用默认值', () => {
    expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS)
    const s = normalizeSettings({ intervalSec: 1, sentenceRate: 9, idleSec: 'x', mode: 'bad', position: { x: 1.4, y: NaN } })
    expect(s).toMatchObject({ intervalSec: 5, sentenceRate: 1.5, idleSec: 120, mode: 'browse', position: null })
  })
  it('浮窗外观：默认值，大小和不透明度夹在范围内，颜色只认 #rrggbb', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ floatScale: 1, floatOpacity: 0.95, floatBg: null, floatFg: null })
    expect(normalizeSettings({ floatScale: 5, floatOpacity: 0 })).toMatchObject({ floatScale: 1.8, floatOpacity: 0.2 })
    expect(normalizeSettings({ floatScale: 0.1, floatOpacity: 7 })).toMatchObject({ floatScale: 0.7, floatOpacity: 1 })
    expect(normalizeSettings({ floatScale: 1.234, floatOpacity: 0.456 })).toMatchObject({ floatScale: 1.23, floatOpacity: 0.46 })
    expect(normalizeSettings({ floatScale: 'big', floatOpacity: null })).toMatchObject({ floatScale: 1, floatOpacity: 0.95 })
    expect(normalizeSettings({ floatBg: '#1E3A8A', floatFg: '#FFFFFF' })).toMatchObject({ floatBg: '#1e3a8a', floatFg: '#ffffff' })
    for (const bad of ['red', '#fff', '1e3a8a', '#1e3a8a00', 12, {}]) {
      expect(normalizeSettings({ floatBg: bad, floatFg: bad })).toMatchObject({ floatBg: null, floatFg: null })
    }
  })
  it('“同步到扇贝”默认关闭，只有明确的 true 才会打开', () => {
    expect(DEFAULT_SETTINGS.writeBack).toBe(false)
    expect(normalizeSettings({}).writeBack).toBe(false)
    expect(normalizeSettings({ writeBack: 'yes' }).writeBack).toBe(false)
    expect(normalizeSettings({ writeBack: 1 }).writeBack).toBe(false)
    expect(normalizeSettings({ writeBack: true }).writeBack).toBe(true)
  })
})

describe('SettingsStore', () => {
  it('更新时通知监听者；值没变时不通知', () => {
    const s = new SettingsStore(new JsonFile(join(dir(), 's.json'), () => ({})))
    const seen: number[] = []
    s.onChange((n) => seen.push(n.intervalSec))
    s.update({ intervalSec: 45 })
    s.update({ intervalSec: 45 })
    s.update({ intervalSec: 999 })
    expect(seen).toEqual([45, 600])
    expect(s.get().intervalSec).toBe(600)
  })
})

describe('WordsStore', () => {
  const BOOK = { id: 'book', name: '书', dictionaryId: 'd', total: 4 }
  const make = () => {
    const s = new WordsStore(new JsonFile(join(dir(), 'w.json'), emptyWordsFile))
    s.setBook(BOOK)
    return s
  }

  it('合并写入时保留已补全的例句、词频和熟悉度', () => {
    const s = make()
    s.upsert([word('a', { familiarity: 4, unit: 'U1' })])
    s.setExtras('a', [{ kind: 'normal', en: 'x', cn: 'y' }], { count: 3, years: '86-26' }, 123)
    s.upsert([word('a', { familiarity: 0, unit: '' })])
    expect(s.get('a')).toMatchObject({ familiarity: 4, unit: 'U1', extrasAt: 123, freq: { count: 3, years: '86-26' } })
    expect(s.get('a')!.examples).toHaveLength(1)
  })

  it('needExtras 优先给定 id，补全后不再出现', () => {
    const s = make()
    s.upsert(['a', 'b', 'c', 'd'].map((id) => word(id)))
    expect(s.needExtras(3, ['c', 'd'])).toEqual(['c', 'd', 'a'])
    s.setExtras('c', [], undefined, 1)
    expect(s.needExtras(10, ['c'])).toEqual(['a', 'b', 'd'])
    expect(s.extrasPending()).toBe(3)
  })

  it('新增词后 all() 能看到', () => {
    const s = make()
    expect(s.all()).toHaveLength(0)
    s.upsert([word('a')])
    expect(s.all()).toHaveLength(1)
  })

  it('flush 后能从磁盘读回', () => {
    const path = join(dir(), 'w.json')
    const s = new WordsStore(new JsonFile(path, emptyWordsFile))
    s.setBook({ id: 'k', name: '书', dictionaryId: 'd', total: 1 })
    s.upsert([word('a')])
    s.flush()
    const again = new WordsStore(new JsonFile(path, emptyWordsFile))
    expect(again.get('a')).toBeDefined()
    expect(again.book?.name).toBe('书')
  })
})

describe('ProgressStore', () => {
  const make = () => new ProgressStore(new JsonFile(join(dir(), 'p.json'), emptyProgressFile))
  const NOW = new Date(2026, 11, 10, 12, 0, 0).getTime()

  it('统计当天展示和评分次数，盒子分布只算评过分的词', () => {
    const s = make()
    s.markShown('a', NOW)
    s.markShown('b', NOW)
    s.recordRating('a', 'known', NOW)
    s.recordRating('b', 'unknown', NOW)
    s.recordRating('b', 'unknown', NOW)
    expect(s.statsFor(NOW)).toEqual({ shown: 2, known: 1, vague: 0, unknown: 2 })
    expect(s.boxCounts()).toEqual([1, 1, 0, 0, 0, 0])
    expect(s.get('a')).toMatchObject({ shown: 1, lastShown: NOW, box: 1 })
  })

  it('今日列表按日期保存', () => {
    const s = make()
    s.setToday('2026-12-10', ['a', 'b'], NOW)
    expect(s.todayIds()).toEqual(['a', 'b'])
    expect(s.todayDate()).toBe('2026-12-10')
    expect(dayKey(NOW)).toBe('2026-12-10')
  })

  it('只保留最近 90 天的统计', () => {
    const s = make()
    for (let i = 0; i < 95; i++) s.markShown('a', NOW + i * 86_400_000)
    const file = (s as unknown as { data: { stats: Record<string, unknown> } }).data
    expect(Object.keys(file.stats).length).toBeLessThanOrEqual(90)
  })
})
