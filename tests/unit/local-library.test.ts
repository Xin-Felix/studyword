import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LibraryError, LocalLibrary } from '../../src/main/local/library'
import { JsonFile } from '../../src/main/store/json-file'
import { LocalWordsStore } from '../../src/main/store/local-words-store'
import { emptyWordsFile } from '../../src/main/store/words-store'
import { MAX_INPUT_CHARS } from '../../src/shared/wordlist'
function make() {
  const dir = mkdtempSync(join(tmpdir(), 'sw-lib-'))
  const words = new LocalWordsStore(new JsonFile(join(dir, 'lw.json'), emptyWordsFile, 5000))
  return { lib: new LocalLibrary(words), words }
}
const fails = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    expect(e).toBeInstanceOf(LibraryError)
    return (e as Error).message
  }
  throw new Error('应该抛错')
}
describe('LocalLibrary.import：新建词书', () => {
  it('第一次导入：新建“我的词库”，id 是 local-mine-1，词都是待查', () => {
    const { lib, words } = make()
    const r = lib.import({ text: 'apple\nbanana\napple\n12\ncherry' })
    expect(r).toEqual({ bookId: 'local-mine-1', name: '我的词库', added: 3, rejected: 1, duplicates: 1 })
    words.setCurrent(r.bookId)
    expect(words.all().map((w) => [w.word, w.lookup])).toEqual([['apple', 'pending'], ['banana', 'pending'], ['cherry', 'pending']])
    expect(lib.list()).toEqual([{ id: 'local-mine-1', name: '我的词库', total: 3, ready: 0, missing: 0, pending: 3, origin: 'mine' }])
  })
  it('再导入一次（不指定词书）：新建另一本，id 和默认名字都往后排，不会覆盖', () => {
    const { lib } = make()
    lib.import({ text: 'alpha' })
    const r = lib.import({ text: 'bravo' })
    expect(r).toMatchObject({ bookId: 'local-mine-2', name: '我的词库 2' })
    expect(lib.list().map((b) => b.id)).toEqual(['local-mine-1', 'local-mine-2'])
  })
  it('删掉一本之后新建，不会撞上还在的 id', () => {
    const { lib } = make()
    lib.import({ text: 'alpha' })
    lib.import({ text: 'bravo' })
    lib.remove('local-mine-1')
    expect(lib.import({ text: 'charlie' }).bookId).toBe('local-mine-1')
    expect(lib.import({ text: 'delta' }).bookId).toBe('local-mine-3')
  })
  it('自己起名：去掉控制字符和多余空白，最多 40 个字符；起了空名字就用默认名', () => {
    const { lib } = make()
    expect(lib.import({ text: 'alpha', name: '  考研\n 高频\u202e词 ' }).name).toBe('考研 高频 词')
    expect(lib.import({ text: 'bravo', name: 'x'.repeat(100) }).name).toHaveLength(40)
    expect(lib.import({ text: 'charlie', name: '   ' }).name).toMatch(/^我的词库/)
    expect(lib.import({ text: 'delta', name: 42 as unknown as string }).name).toMatch(/^我的词库/)
  })
})
describe('LocalLibrary.import：追加到已有词书', () => {
  it('追加：已有的词不动，只加新的；重复数 = 输入里重复的 + 词书里已有的', () => {
    const { lib, words } = make()
    lib.import({ text: 'apple\nbanana' })
    words.setCurrent('local-mine-1')
    words.applyLookup('local:apple', { ipaUs: '', ipaUk: '', audioUs: '', audioUk: '', senses: [{ pos: '', cn: '已查', en: '' }], examples: [] }, 1)
    const r = lib.import({ bookId: 'local-mine-1', text: 'apple\ncherry\ncherry\ndate' })
    expect(r).toEqual({ bookId: 'local-mine-1', name: '我的词库', added: 2, rejected: 0, duplicates: 2 })
    expect(words.get('local:apple')).toMatchObject({ lookup: 'ok' })
    expect(words.all().map((w) => w.word)).toEqual(['apple', 'banana', 'cherry', 'date'])
  })
  it('不存在的、写法不对的词书 id 一律是“词书不存在”', () => {
    const { lib } = make()
    for (const id of ['local-mine-9', 'x', '../local-mine-1', '', 'local-', 5, null, {}]) {
      expect(fails(() => lib.import({ bookId: id, text: 'apple' })), JSON.stringify(id)).toBe('词书不存在')
    }
  })
  it('内置词书不能追加', () => {
    const { lib, words } = make()
    words.addWords({ id: 'local-list-cet4', name: '四级', origin: 'builtin' }, ['x', 'y'])
    expect(fails(() => lib.import({ bookId: 'local-list-cet4', text: 'apple' }))).toBe('内置词书不能追加单词')
    expect(words.summaries()[0].total).toBe(2)
  })
})
describe('词书 id 当对象的键用：原型链上的名字不能被当成存在的词书', () => {
  it('__proto__、constructor、toString、hasOwnProperty 作词书 id：导入、删除都当它不存在，也不会弄坏存储', () => {
    const { lib, words } = make()
    lib.import({ text: 'alpha' })
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
      expect(fails(() => lib.import({ bookId: id, text: 'bravo' })), id).toBe('词书不存在')
      expect(lib.remove(id), id).toBe(false)
    }
    expect(words.hasBook('local-mine-1')).toBe(true)
    expect(lib.list().map((b) => b.id)).toEqual(['local-mine-1'])
    // 原型没有被污染
    expect(({} as Record<string, unknown>).local).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
  })
})
describe('LocalLibrary.import：坏输入', () => {
  it('不是对象、没有 text、text 不是字符串：没有收到内容', () => {
    const { lib } = make()
    for (const bad of [null, undefined, 'x', 5, [], {}, { text: 5 }, { text: null }]) {
      expect(fails(() => lib.import(bad)), JSON.stringify(bad)).toBe('没有收到要导入的内容')
    }
  })
  it('一个能用的词都没有：说明是没找到、还是全被检查丢掉了', () => {
    const { lib } = make()
    expect(fails(() => lib.import({ text: '' }))).toBe('没有找到英文单词')
    expect(fails(() => lib.import({ text: '苹果\n香蕉' }))).toBe('没有找到英文单词')
    expect(fails(() => lib.import({ text: '12345\n<script>' }))).toMatch(/没有找到能用的英文单词/)
    expect(lib.list()).toEqual([])
  })
  it('太长的内容直接拒绝，不去解析', () => {
    const { lib } = make()
    expect(fails(() => lib.import({ text: 'a'.repeat(MAX_INPUT_CHARS + 1) }))).toMatch(/太长/)
    expect(lib.list()).toEqual([])
  })
})
describe('LocalLibrary.remove', () => {
  it('删掉存在的词书返回 true，不存在的、写法不对的返回 false，不抛错', () => {
    const { lib } = make()
    lib.import({ text: 'alpha' })
    expect(lib.remove('local-mine-1')).toBe(true)
    expect(lib.remove('local-mine-1')).toBe(false)
    for (const bad of ['', 'x', '../x', 5, null, undefined, {}]) expect(lib.remove(bad), JSON.stringify(bad)).toBe(false)
  })
})
