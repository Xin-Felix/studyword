import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JsonFile } from '../../src/main/store/json-file'
import { emptyWordsFile, WordsStore } from '../../src/main/store/words-store'
import type { Word } from '../../src/shared/words'

const w = (id: string): Word => ({ id, word: id, ipaUs: '', ipaUk: '', audioUs: '', audioUk: '', senses: [], familiarity: 3, unit: '' })
const A = { id: 'a', name: 'A 书', dictionaryId: 'd', total: 2 }
const B = { id: 'b', name: 'B 书', dictionaryId: 'd', total: 1 }
const dir = (): string => mkdtempSync(join(tmpdir(), 'sw-books-'))

describe('WordsStore 按书分区', () => {
  it('各本书的词分开存，切换当前书互不影响', () => {
    const s = new WordsStore(new JsonFile(join(dir(), 'w.json'), emptyWordsFile))
    s.setBook(A)
    s.upsert([w('a1'), w('a2')])
    s.markSynced(100)
    s.setBook(B)
    expect(s.count()).toBe(0)
    expect(s.syncedAt).toBe(0)
    s.upsert([w('b1')])
    expect(s.all().map((x) => x.id)).toEqual(['b1'])
    s.setBook(A)
    expect(s.all().map((x) => x.id).sort()).toEqual(['a1', 'a2'])
    expect(s.syncedAt).toBe(100)
    expect(s.get('b1')).toBeUndefined()
  })

  it('没有当前书时所有读写都是空操作，不报错', () => {
    const s = new WordsStore(new JsonFile(join(dir(), 'w.json'), emptyWordsFile))
    s.upsert([w('x')])
    s.setExtras('x', [], undefined, 1)
    s.markSynced(1)
    expect([s.count(), s.all().length, s.book, s.syncedAt, s.needExtras(5)]).toEqual([0, 0, null, 0, []])
  })

  it('重新设置同一本书不会清掉已有的词', () => {
    const s = new WordsStore(new JsonFile(join(dir(), 'w.json'), emptyWordsFile))
    s.setBook(A)
    s.upsert([w('a1')])
    s.setBook({ ...A, total: 99 })
    expect(s.count()).toBe(1)
    expect(s.book?.total).toBe(99)
  })

  it('旧版（只有一本书）的文件自动升级，数据不丢', () => {
    const path = join(dir(), 'w.json')
    writeFileSync(path, JSON.stringify({ version: 1, book: A, syncedAt: 777, words: { a1: w('a1') } }))
    const s = new WordsStore(new JsonFile(path, emptyWordsFile))
    expect(s.book?.id).toBe('a')
    expect(s.syncedAt).toBe(777)
    expect(s.get('a1')).toBeDefined()
    s.flush()
    const again = new WordsStore(new JsonFile(path, emptyWordsFile))
    expect(again.count()).toBe(1)
  })

  it('损坏或未知版本的文件当作空库，不崩', () => {
    const path = join(dir(), 'w.json')
    writeFileSync(path, JSON.stringify({ version: 99, whatever: true }))
    expect(new WordsStore(new JsonFile(path, emptyWordsFile)).count()).toBe(0)
  })
})
