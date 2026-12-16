import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JsonFile } from '../../src/main/store/json-file'
import { LocalWordsStore, type LookupData } from '../../src/main/store/local-words-store'
import { emptyWordsFile, WordsStore } from '../../src/main/store/words-store'
const DATA: LookupData = {
  ipaUs: 'aɪ', ipaUk: 'aɪ', audioUs: 'u', audioUk: 'k',
  senses: [{ pos: 'n.', cn: '自编释义', en: '' }],
  examples: [{ kind: 'normal', en: 'An invented <vocab>sentence</vocab>.', cn: '自编例句。' }]
}
function make() {
  const dir = mkdtempSync(join(tmpdir(), 'sw-lws-'))
  const path = join(dir, 'local-words.json')
  const file = new JsonFile(path, emptyWordsFile, 5000)
  return { store: new LocalWordsStore(file), file, path, reopen: () => new LocalWordsStore(new JsonFile(path, emptyWordsFile, 5000)) }
}
const MINE = { id: 'local-mine-1', name: '我的词库', origin: 'mine' as const }
describe('LocalWordsStore：本地词书', () => {
  it('新建词书：词是待查状态，没有释义；词 id 以 local: 开头；选为当前书后 all() 看得到', () => {
    const { store } = make()
    expect(store.addWords(MINE, ['apple', 'banana'])).toBe(2)
    store.setCurrent(MINE.id)
    const all = store.all()
    expect(all.map((w) => w.id)).toEqual(['local:apple', 'local:banana'])
    expect(all.every((w) => w.lookup === 'pending' && w.senses.length === 0)).toBe(true)
    expect(store.book).toMatchObject({ id: MINE.id, name: '我的词库', total: 2 })
  })
  it('追加词：已有的词（包括查到的内容）原样保留，只加新的；返回新加的个数', () => {
    const { store } = make()
    store.addWords(MINE, ['apple'])
    store.setCurrent(MINE.id)
    store.applyLookup('local:apple', DATA, 1000)
    expect(store.addWords(MINE, ['apple', 'cherry'])).toBe(1)
    const apple = store.get('local:apple')!
    expect(apple).toMatchObject({ lookup: 'ok', lookupAt: 1000, senses: DATA.senses })
    expect(store.all().map((w) => w.word)).toEqual(['apple', 'cherry'])
  })
  it('在已经选为当前书的词书里追加，all() 的缓存要跟着更新', () => {
    const { store } = make()
    store.addWords(MINE, ['a'])
    store.setCurrent(MINE.id)
    expect(store.all()).toHaveLength(1)
    store.addWords(MINE, ['b', 'c'])
    expect(store.all().map((w) => w.word)).toEqual(['a', 'b', 'c'])
  })
  it('写入查词结果：ok 带内容、missing 只做标记；待查的个数跟着变', () => {
    const { store } = make()
    store.addWords(MINE, ['a', 'b', 'c'])
    store.setCurrent(MINE.id)
    expect(store.pendingCount()).toBe(3)
    expect(store.applyLookup('local:a', DATA, 5)).toBe(true)
    expect(store.markMissing('local:b', 6)).toBe(true)
    expect(store.applyLookup('local:nope', DATA, 7)).toBe(false)
    expect(store.markMissing('local:nope', 7)).toBe(false)
    expect(store.pendingCount()).toBe(1)
    expect(store.readyCount()).toBe(1)
    expect(store.get('local:b')).toMatchObject({ lookup: 'missing', lookupAt: 6, senses: [] })
    expect(store.summaries()[0]).toMatchObject({ total: 3, ready: 1, missing: 1, pending: 1, origin: 'mine' })
  })
  it('pendingIds：按词书里的顺序取，limit 和 skip 都有效，只取待查的', () => {
    const { store } = make()
    store.addWords(MINE, ['a', 'b', 'c', 'd'])
    store.setCurrent(MINE.id)
    store.applyLookup('local:a', DATA, 1)
    expect(store.pendingIds(2)).toEqual(['local:b', 'local:c'])
    expect(store.pendingIds(5, new Set(['local:c']))).toEqual(['local:b', 'local:d'])
    expect(store.pendingIds(0)).toEqual([])
  })
  it('retryMissing：查不到的放回待查，别的不动', () => {
    const { store } = make()
    store.addWords(MINE, ['a', 'b'])
    store.setCurrent(MINE.id)
    store.markMissing('local:a', 1)
    store.applyLookup('local:b', DATA, 1)
    expect(store.retryMissing()).toBe(1)
    expect(store.get('local:a')?.lookup).toBe('pending')
    expect(store.get('local:b')?.lookup).toBe('ok')
    expect(store.retryMissing()).toBe(0)
  })
  it('两本词书有同一个词（比如都有 abandon）：写查词结果只认当前书，不会把结果写去另一本已经查过的书', () => {
    const { store } = make()
    const CET4 = { id: 'local-list-cet4', name: '四级', origin: 'builtin' as const }
    const GRE = { id: 'local-list-gre', name: 'GRE', origin: 'builtin' as const }
    store.addWords(CET4, ['abandon'])
    store.setCurrent(CET4.id)
    store.applyLookup('local:abandon', DATA, 100) // 四级先查到，已经是 ok
    store.addWords(GRE, ['abandon'])
    store.setCurrent(GRE.id)
    // 这里曾经的 bug：applyLookup/markMissing 会跨书找同名的词，总是先找到四级那份（已经是 ok 的），
    // GRE 自己这份永远停在 pending，查词服务会把它当成“还没查”反复重查同一个词，卡死不动。
    expect(store.get('local:abandon')?.lookup).toBe('pending')
    expect(store.applyLookup('local:abandon', { ...DATA, senses: [{ pos: 'v.', cn: 'GRE 版本的释义', en: '' }] }, 200)).toBe(true)
    expect(store.get('local:abandon')).toMatchObject({ lookup: 'ok', lookupAt: 200, senses: [{ pos: 'v.', cn: 'GRE 版本的释义', en: '' }] })
    store.setCurrent(CET4.id)
    expect(store.get('local:abandon')).toMatchObject({ lookup: 'ok', lookupAt: 100, senses: DATA.senses }) // 四级那份没被动过
  })
  it('同样的道理：markMissing 也只认当前书', () => {
    const { store } = make()
    const CET4 = { id: 'local-list-cet4', name: '四级', origin: 'builtin' as const }
    const GRE = { id: 'local-list-gre', name: 'GRE', origin: 'builtin' as const }
    store.addWords(CET4, ['zzznope'])
    store.setCurrent(CET4.id)
    store.markMissing('local:zzznope', 1)
    store.addWords(GRE, ['zzznope'])
    store.setCurrent(GRE.id)
    expect(store.get('local:zzznope')?.lookup).toBe('pending')
    expect(store.markMissing('local:zzznope', 2)).toBe(true)
    expect(store.get('local:zzznope')).toMatchObject({ lookup: 'missing', lookupAt: 2 })
    store.setCurrent(CET4.id)
    expect(store.get('local:zzznope')).toMatchObject({ lookup: 'missing', lookupAt: 1 })
  })
  it('多本词书：概览按创建顺序；删掉当前的那本，当前书清空；删不存在的返回 false', () => {
    const { store } = make()
    store.addWords(MINE, ['a'])
    store.addWords({ id: 'local-list-cet4', name: '四级', origin: 'builtin' }, ['x', 'y'])
    store.setCurrent('local-list-cet4')
    expect(store.summaries().map((s) => [s.id, s.origin, s.total])).toEqual([[MINE.id, 'mine', 1], ['local-list-cet4', 'builtin', 2]])
    expect(store.removeBook('local-list-cet4')).toBe(true)
    expect(store.currentId()).toBeNull()
    expect(store.all()).toEqual([])
    expect(store.removeBook('local-list-cet4')).toBe(false)
    expect(store.hasBook(MINE.id)).toBe(true)
  })
  it('选不存在的词书等于不选', () => {
    const { store } = make()
    store.addWords(MINE, ['a'])
    store.setCurrent(MINE.id)
    store.setCurrent('local-nope')
    expect(store.currentId()).toBeNull()
  })
  it('落盘再读回来：词书、查到的内容、当前书都在；文件格式和扇贝词库一样（version 2）', () => {
    const { store, path, reopen } = make()
    store.addWords(MINE, ['a', 'b'])
    store.setCurrent(MINE.id)
    store.applyLookup('local:a', DATA, 9)
    store.flush()
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    expect(raw.version).toBe(2)
    expect(raw.current).toBe(MINE.id)
    const again = reopen()
    expect(again.get('local:a')).toMatchObject({ lookup: 'ok', senses: DATA.senses })
    expect(again.get('local:b')?.lookup).toBe('pending')
    expect(again.book?.name).toBe('我的词库')
  })
  it('它是独立的实例：不会碰扇贝那一路的 WordsStore 和它的文件', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sw-lws-iso-'))
    const shanbay = new WordsStore(new JsonFile(join(dir, 'words.json'), emptyWordsFile, 5000))
    shanbay.setBook({ id: 'sb', name: '扇贝书', dictionaryId: 'd', total: 1 })
    shanbay.upsert([{ id: 'sb-1', word: 'x', ipaUs: '', ipaUk: '', audioUs: '', audioUk: '', senses: [], familiarity: 3, unit: '' }])
    const local = new LocalWordsStore(new JsonFile(join(dir, 'local-words.json'), emptyWordsFile, 5000))
    local.addWords(MINE, ['a'])
    local.setCurrent(MINE.id)
    expect(shanbay.all().map((w) => w.id)).toEqual(['sb-1'])
    expect(local.all().map((w) => w.id)).toEqual(['local:a'])
    expect(shanbay.book?.id).toBe('sb')
  })
})
describe('LocalWordsStore：原型链上的名字不是词书', () => {
  it('hasBook / removeBook / setCurrent 对 __proto__、constructor、toString 都当不存在', () => {
    const { store } = make()
    store.addWords(MINE, ['a'])
    store.setCurrent(MINE.id)
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(store.hasBook(id), id).toBe(false)
      expect(store.removeBook(id), id).toBe(false)
      store.setCurrent(id)
      expect(store.currentId(), id).toBeNull()
      store.setCurrent(MINE.id)
    }
    expect(store.hasBook(MINE.id)).toBe(true)
  })
})
