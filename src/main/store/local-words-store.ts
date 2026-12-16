import { localWordId, type BookInfo, type Example, type Sense, type Synonym, type Word, type WordForm } from '../../shared/words'
import { WordsStore } from './words-store'
/** 一本本地词书的概览，设置页用 */
export interface LocalBookSummary {
  id: string
  name: string
  total: number
  /** 在线查到了的 */
  ready: number
  /** 在线词典里没有的 */
  missing: number
  /** 还没查的 */
  pending: number
  /** 来自哪里：自己导入的，还是内置词表 */
  origin: 'mine' | 'builtin'
}
/** 在线查词查到的内容，写进词里 */
export interface LookupData {
  ipaUs: string
  ipaUk: string
  audioUs: string
  audioUk: string
  senses: Sense[]
  examples: Example[]
  synonyms?: Synonym[]
  forms?: WordForm[]
  etymology?: string
}
/**
 * 本地词库：和扇贝的词库用同一种文件格式，但是单独一个文件、单独一个实例，
 * 两种模式的数据完全分开。词书 id 以 local- 开头，词 id 以 local: 开头。
 * 导入的词一开始只有名字（lookup = pending），在线查到之后才有释义，才会出现在浮窗里。
 */
export class LocalWordsStore extends WordsStore {
  /** 所有词书的概览，按创建顺序 */
  summaries(): LocalBookSummary[] {
    return Object.values(this.snapshot().books).map((b) => {
      let ready = 0
      let missing = 0
      let pending = 0
      for (const w of Object.values(b.words)) {
        if (w.lookup === 'ok') ready++
        else if (w.lookup === 'missing') missing++
        else pending++
      }
      return { id: b.book.id, name: b.book.name, total: ready + missing + pending, ready, missing, pending, origin: this.originOf(b.book) }
    })
  }
  private originOf(book: BookInfo): 'mine' | 'builtin' {
    return book.dictionaryId === 'builtin' ? 'builtin' : 'mine'
  }
  hasBook(id: string): boolean {
    return Object.hasOwn(this.snapshot().books, id)
  }
  currentId(): string | null {
    return this.snapshot().current
  }
  /** 新建词书，或者往已有的词书里追加词（已有的词原样保留，包括查到的内容）。返回新加了多少个 */
  addWords(book: { id: string; name: string; origin: 'mine' | 'builtin' }, names: readonly string[]): number {
    const data = this.snapshot()
    const info: BookInfo = { id: book.id, name: book.name, dictionaryId: book.origin, total: 0 }
    const existing = data.books[book.id]
    const target = (data.books[book.id] = existing ?? { book: info, syncedAt: 0, words: {} })
    let added = 0
    for (const name of names) {
      const id = localWordId(name)
      if (target.words[id]) continue
      target.words[id] = { id, word: name, ipaUs: '', ipaUk: '', audioUs: '', audioUk: '', senses: [], familiarity: 0, unit: '', lookup: 'pending' }
      added++
    }
    target.book.total = Object.keys(target.words).length
    this.touch(true)
    return added
  }
  /** 删掉一本词书。正在用的那本被删了，当前书清空 */
  removeBook(id: string): boolean {
    const data = this.snapshot()
    if (!Object.hasOwn(data.books, id)) return false
    delete data.books[id]
    if (data.current === id) data.current = null
    this.touch(true)
    return true
  }
  /** 选当前用的词书；id 为 null 或不存在就是不选 */
  setCurrent(id: string | null): void {
    const data = this.snapshot()
    const next = id && Object.hasOwn(data.books, id) ? id : null
    if (data.current === next) return
    data.current = next
    this.touch(true)
  }
  /** 当前书里还没查的词，按词书里的顺序，最多 limit 个 */
  pendingIds(limit: number, skip: ReadonlySet<string> = new Set()): string[] {
    const out: string[] = []
    for (const w of this.all()) {
      if (out.length >= limit) break
      if (w.lookup === 'pending' && !skip.has(w.id)) out.push(w.id)
    }
    return out
  }
  /** 当前书里查到了的词有多少 */
  readyCount(): number {
    let n = 0
    for (const w of this.all()) if (w.lookup === 'ok') n++
    return n
  }
  /** 当前书里查到了、但还没在浮窗上出现过的词有多少（由调用方判断“出现过”） */
  readyWhere(pred: (w: Word) => boolean): number {
    let n = 0
    for (const w of this.all()) if (w.lookup === 'ok' && pred(w)) n++
    return n
  }
  /** 当前书里：查到了、查不到、还没查的各有多少（一次遍历） */
  counts(): { ready: number; missing: number; pending: number } {
    const c = { ready: 0, missing: 0, pending: 0 }
    for (const w of this.all()) {
      if (w.lookup === 'ok') c.ready++
      else if (w.lookup === 'missing') c.missing++
      else c.pending++
    }
    return c
  }
  pendingCount(): number {
    let n = 0
    for (const w of this.all()) if (w.lookup === 'pending') n++
    return n
  }
  /** 写入查到的内容 */
  applyLookup(id: string, data: LookupData, now: number): boolean {
    const w = this.find(id)
    if (!w) return false
    Object.assign(w, data, { lookup: 'ok' as const, lookupAt: now, extrasAt: now })
    this.touch(true)
    return true
  }
  /** 在线词典里没有这个词：记下来，不再反复去查 */
  markMissing(id: string, now: number): boolean {
    const w = this.find(id)
    if (!w) return false
    w.lookup = 'missing'
    w.lookupAt = now
    this.touch(true)
    return true
  }
  /** 把查不到的词重新放回待查（用户点“重试”） */
  retryMissing(): number {
    let n = 0
    for (const w of this.all()) {
      if (w.lookup === 'missing') {
        w.lookup = 'pending'
        n++
      }
    }
    if (n > 0) this.touch(true)
    return n
  }
  /** 当前书里的词，只有词表里的（不管有没有查到） */
  allWords(): Word[] {
    return this.all()
  }
  private find(id: string): Word | undefined {
    for (const b of Object.values(this.snapshot().books)) if (b.words[id]) return b.words[id]
    return undefined
  }
}
