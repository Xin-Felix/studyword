import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { builtinBookId, BUILTIN_WORDLISTS } from '../../src/main/local/builtin-wordlists'
import { LocalLibrary } from '../../src/main/local/library'
import { LocalOps } from '../../src/main/local/local-ops'
import { JsonFile } from '../../src/main/store/json-file'
import { LocalWordsStore } from '../../src/main/store/local-words-store'
import { emptyWordsFile } from '../../src/main/store/words-store'
import { DEFAULT_SETTINGS, type Settings } from '../../src/shared/settings'
function make(initial: Partial<Settings> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-ops-'))
  const words = new LocalWordsStore(new JsonFile(join(dir, 'lw.json'), emptyWordsFile, 5000))
  let value: Settings = { ...DEFAULT_SETTINGS, ...initial }
  const settings = {
    get: () => value,
    update: vi.fn((p: Partial<Settings>) => (value = { ...value, ...p }))
  }
  const lookup = { kick: vi.fn(), retry: vi.fn() }
  const onChange = vi.fn()
  const ops = new LocalOps({ library: new LocalLibrary(words), words, lookup, settings, onChange })
  return { ops, words, settings, lookup, onChange, current: () => value }
}
describe('LocalOps.import', () => {
  it('在用本地词库、还没选词书：新建的词书直接选上，并开始备词、通知界面', () => {
    const t = make({ source: 'local', localBookId: null })
    const r = t.ops.import({ text: 'alpha\nbravo' })
    expect(r.bookId).toBe('local-mine-1')
    expect(t.current().localBookId).toBe('local-mine-1')
    expect(t.words.currentId()).toBe('local-mine-1')
    expect(t.lookup.kick).toHaveBeenCalledTimes(1)
    expect(t.onChange).toHaveBeenCalledTimes(1)
  })
  it('在用扇贝：导入只是存下词书，不替他切换模式，也不选词书；也不开始联网查', () => {
    const t = make({ source: 'shanbay' })
    t.ops.import({ text: 'alpha' })
    expect(t.settings.update).not.toHaveBeenCalled()
    expect(t.current()).toMatchObject({ source: 'shanbay', localBookId: null })
    expect(t.ops.view().books).toHaveLength(1)
    expect(t.onChange).toHaveBeenCalled()
  })
  it('已经选了一本词书，又导入新的：不改他选的那本', () => {
    const t = make({ source: 'local' })
    t.ops.import({ text: 'alpha' })
    t.ops.import({ text: 'bravo' })
    expect(t.current().localBookId).toBe('local-mine-1')
    expect(t.ops.view().books.map((b) => b.id)).toEqual(['local-mine-1', 'local-mine-2'])
  })
  it('设置里选的词书其实已经不存在了（比如被别处删了）：当作没选，用新建的', () => {
    const t = make({ source: 'local', localBookId: 'local-mine-9' })
    t.ops.import({ text: 'alpha' })
    expect(t.current().localBookId).toBe('local-mine-1')
  })
  it('追加到当前词书：不换书，查词服务被叫醒去查新词', () => {
    const t = make({ source: 'local' })
    t.ops.import({ text: 'alpha' })
    t.lookup.kick.mockClear()
    const r = t.ops.import({ bookId: 'local-mine-1', text: 'alpha\nbravo' })
    expect(r).toMatchObject({ added: 1, duplicates: 1 })
    expect(t.lookup.kick).toHaveBeenCalledTimes(1)
  })
  it('导入失败：抛出原因，不改设置、不通知、不叫醒查词', () => {
    const t = make({ source: 'local' })
    expect(() => t.ops.import({ text: '12345' })).toThrow(/没有找到/)
    expect(t.settings.update).not.toHaveBeenCalled()
    expect(t.onChange).not.toHaveBeenCalled()
    expect(t.lookup.kick).not.toHaveBeenCalled()
  })
})
describe('LocalOps.catalog / importBuiltin：词书市场', () => {
  const firstId = BUILTIN_WORDLISTS[0].id
  it('catalog 直接透传目录，不需要先选本地模式也能看', () => {
    const t = make({ source: 'shanbay' })
    expect(t.ops.catalog()).toEqual(t.ops.catalog())
    expect(t.ops.catalog().map((c) => c.id)).toEqual(BUILTIN_WORDLISTS.map((w) => w.id))
  })
  it('本地模式、还没选词书：市场导入的书直接选上，开始备词、通知界面（和手动粘贴一样的联动）', () => {
    const t = make({ source: 'local', localBookId: null })
    const r = t.ops.importBuiltin(firstId)
    expect(r.bookId).toBe(builtinBookId(firstId))
    expect(t.current().localBookId).toBe(r.bookId)
    expect(t.words.currentId()).toBe(r.bookId)
    expect(t.lookup.kick).toHaveBeenCalledTimes(1)
    expect(t.onChange).toHaveBeenCalledTimes(1)
  })
  it('扇贝模式：市场导入只是存书，不切模式、不选书（kick 照样会调，真正拦住联网的是下面那条真实 LookupService 的测试）', () => {
    const t = make({ source: 'shanbay' })
    t.ops.importBuiltin(firstId)
    expect(t.settings.update).not.toHaveBeenCalled()
    expect(t.current()).toMatchObject({ source: 'shanbay', localBookId: null })
  })
  it('已经选了别的词书：市场导入不会把当前书换掉', () => {
    const t = make({ source: 'local' })
    t.ops.import({ text: 'alpha' })
    t.ops.importBuiltin(firstId)
    expect(t.current().localBookId).toBe('local-mine-1')
  })
  it('重复导入同一本市场词书：还是同一本书，查词只叫醒一次事件不会重复爆发', () => {
    const t = make({ source: 'local' })
    t.ops.importBuiltin(firstId)
    t.lookup.kick.mockClear()
    const r2 = t.ops.importBuiltin(firstId)
    expect(r2.bookId).toBe(builtinBookId(firstId))
    expect(r2.added).toBe(0)
    expect(t.ops.view().books).toHaveLength(1)
    expect(t.lookup.kick).toHaveBeenCalledTimes(1)
  })
  it('id 不存在：抛出原因，不改设置、不通知、不叫醒查词', () => {
    const t = make({ source: 'local' })
    expect(() => t.ops.importBuiltin('nope')).toThrow('词书不存在')
    expect(t.settings.update).not.toHaveBeenCalled()
    expect(t.onChange).not.toHaveBeenCalled()
    expect(t.lookup.kick).not.toHaveBeenCalled()
  })
})
describe('LocalOps.remove', () => {
  it('删掉正在用的词书：设置里的选择清掉，当前书清空，通知界面', () => {
    const t = make({ source: 'local' })
    t.ops.import({ text: 'alpha' })
    t.onChange.mockClear()
    expect(t.ops.remove('local-mine-1')).toBe(true)
    expect(t.current().localBookId).toBeNull()
    expect(t.words.currentId()).toBeNull()
    expect(t.onChange).toHaveBeenCalledTimes(1)
  })
  it('删掉没在用的词书：正在用的不受影响', () => {
    const t = make({ source: 'local' })
    t.ops.import({ text: 'alpha' })
    t.ops.import({ text: 'bravo' })
    expect(t.ops.remove('local-mine-2')).toBe(true)
    expect(t.current().localBookId).toBe('local-mine-1')
    expect(t.words.currentId()).toBe('local-mine-1')
  })
  it('删不存在的：返回 false，什么也不通知', () => {
    const t = make({ source: 'local' })
    expect(t.ops.remove('local-mine-3')).toBe(false)
    expect(t.ops.remove('__proto__')).toBe(false)
    expect(t.onChange).not.toHaveBeenCalled()
  })
})
describe('LocalOps：重试', () => {
  it('retryLookup 交给查词服务', () => {
    const t = make()
    t.ops.retryLookup()
    expect(t.lookup.retry).toHaveBeenCalledTimes(1)
  })
  it('retryMissing：把查不到的放回待查，通知界面并叫醒查词；没有查不到的就什么也不做', () => {
    const t = make({ source: 'local' })
    t.ops.import({ text: 'alpha\nbravo' })
    t.words.markMissing('local:alpha', 1)
    t.onChange.mockClear()
    t.lookup.kick.mockClear()
    expect(t.ops.retryMissing()).toBe(1)
    expect(t.words.get('local:alpha')?.lookup).toBe('pending')
    expect(t.onChange).toHaveBeenCalledTimes(1)
    expect(t.lookup.kick).toHaveBeenCalledTimes(1)
    t.onChange.mockClear()
    expect(t.ops.retryMissing()).toBe(0)
    expect(t.onChange).not.toHaveBeenCalled()
  })
})
describe('LocalOps + 真实的 LookupService：什么情况下才会联网', () => {
  async function real(initial: Partial<Settings>) {
    const dir = mkdtempSync(join(tmpdir(), 'sw-ops-real-'))
    const words = new LocalWordsStore(new JsonFile(join(dir, 'lw.json'), emptyWordsFile, 5000))
    let value: Settings = { ...DEFAULT_SETTINGS, ...initial }
    const settings = { get: () => value, update: (p: Partial<Settings>) => (value = { ...value, ...p }) }
    const urls: string[] = []
    const { LookupService } = await import('../../src/main/lookup/lookup-service')
    const lookup = new LookupService({
      words,
      shown: () => 0,
      fetch: async (url) => {
        urls.push(url)
        return Response.json({ input: 'x', meta: { input: 'x' } })
      },
      enabled: () => settings.get().source === 'local' && settings.get().onlineLookup,
      userAgent: 'test',
      onChange: () => undefined,
      sleep: async () => undefined,
      log: () => undefined
    })
    const ops = new LocalOps({ library: new LocalLibrary(words), words, lookup, settings, onChange: () => undefined })
    const settle = async (): Promise<void> => {
      for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r))
    }
    return { ops, urls, settle }
  }
  it('扇贝模式下导入单词：一个请求都不会发（不会因为导入了词表就悄悄访问有道）', async () => {
    const t = await real({ source: 'shanbay' })
    t.ops.import({ text: 'alpha\nbravo\ncharlie' })
    await t.settle()
    expect(t.urls).toEqual([])
  })
  it('扇贝模式下从词书市场导入一整本（几千个词）：同样一个请求都不会发', async () => {
    const t = await real({ source: 'shanbay' })
    t.ops.importBuiltin(BUILTIN_WORDLISTS[0].id)
    await t.settle()
    expect(t.urls).toEqual([])
  })
  it('先在本地模式选好词书、再切回扇贝模式：词书里明明有待查的词，导入和叫醒查词也一个请求都不发', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sw-ops-real2-'))
    const words = new LocalWordsStore(new JsonFile(join(dir, 'lw.json'), emptyWordsFile, 5000))
    let value: Settings = { ...DEFAULT_SETTINGS, source: 'local' }
    const settings = { get: () => value, update: (p: Partial<Settings>) => (value = { ...value, ...p }) }
    const urls: string[] = []
    const { LookupService } = await import('../../src/main/lookup/lookup-service')
    const lookup = new LookupService({
      words, shown: () => 0, userAgent: 'test', onChange: () => undefined, sleep: async () => undefined, log: () => undefined,
      fetch: async (url) => (urls.push(url), Response.json({ input: 'x', meta: { input: 'x' } })),
      enabled: () => settings.get().source === 'local' && settings.get().onlineLookup
    })
    const ops = new LocalOps({ library: new LocalLibrary(words), words, lookup, settings, onChange: () => undefined })
    // 在本地模式下建好词书并选上，但让它一个请求都还没发就切回扇贝
    value = { ...value, source: 'shanbay', localBookId: 'local-mine-1' }
    words.addWords({ id: 'local-mine-1', name: '我的词库', origin: 'mine' }, ['alpha', 'bravo'])
    words.setCurrent('local-mine-1')
    expect(words.pendingCount()).toBe(2)
    ops.import({ bookId: 'local-mine-1', text: 'charlie' })
    ops.retryMissing()
    ops.retryLookup()
    lookup.kick()
    for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r))
    expect(words.pendingCount()).toBe(3)
    expect(urls).toEqual([])
  })
  it('本地模式但关了在线查词：也不发请求', async () => {
    const t = await real({ source: 'local', onlineLookup: false })
    t.ops.import({ text: 'alpha\nbravo' })
    await t.settle()
    expect(t.urls).toEqual([])
  })
  it('本地模式并且开着在线查词：导入后开始查，查的是导入的词', async () => {
    const t = await real({ source: 'local', onlineLookup: true })
    t.ops.import({ text: 'alpha\nbravo' })
    await t.settle()
    expect(t.urls.map((u) => new URL(u).searchParams.get('q'))).toEqual(['alpha', 'bravo'])
    expect(t.urls.every((u) => u.startsWith('https://dict.youdao.com/jsonapi?'))).toBe(true)
  })
})
