import type { BuiltinCatalogEntry } from '../../shared/state'
import { parseWordList, MAX_INPUT_CHARS } from '../../shared/wordlist'
import type { LocalBookSummary, LocalWordsStore } from '../store/local-words-store'
import { builtinBookId, BUILTIN_WORDLISTS, findBuiltinWordlist } from './builtin-wordlists'
/** 词书 id 的写法：local- 开头，只含小写字母、数字和连字符 */
export const BOOK_ID = /^local-[a-z0-9-]{1,60}$/
export const MAX_BOOK_NAME = 40
export interface ImportRequest {
  /** 追加到已有的词书；不给就新建一本 */
  bookId?: string
  /** 新建时的名字；追加时忽略 */
  name?: string
  text: string
}
export interface ImportResult {
  bookId: string
  name: string
  /** 这次新加进词书的词 */
  added: number
  /** 没通过检查被丢掉的 */
  rejected: number
  /** 重复的（输入里重复的，或者词书里已经有的） */
  duplicates: number
}
export class LibraryError extends Error {}
const cleanName = (raw: unknown): string => (typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_BOOK_NAME) : '')
/** 本地词库的增删查：只管词书，不管查词和显示。设置页发来的所有参数在这里检查 */
export class LocalLibrary {
  constructor(private readonly words: LocalWordsStore) {}
  list(): LocalBookSummary[] {
    return this.words.summaries()
  }
  /** 新建一本“我的”词书，或者把词追加到已有的“我的”词书里（内置词书不能追加） */
  import(req: unknown): ImportResult {
    const r = req as Partial<ImportRequest> | null
    if (typeof r !== 'object' || r === null || typeof r.text !== 'string') throw new LibraryError('没有收到要导入的内容')
    if (r.text.length > MAX_INPUT_CHARS) throw new LibraryError('内容太长了，一次最多导入 40 万个字符')
    const parsed = parseWordList(r.text)
    if (parsed.words.length === 0) {
      throw new LibraryError(parsed.rejected > 0 ? '没有找到能用的英文单词（只收字母、撇号、连字符，一个词最长 40 个字符）' : '没有找到英文单词')
    }
    let id: string
    let name: string
    if (r.bookId !== undefined) {
      if (typeof r.bookId !== 'string' || !BOOK_ID.test(r.bookId)) throw new LibraryError('词书不存在')
      const book = this.list().find((b) => b.id === r.bookId)
      if (!book) throw new LibraryError('词书不存在')
      if (book.origin !== 'mine') throw new LibraryError('内置词书不能追加单词')
      id = book.id
      name = book.name
    } else {
      name = cleanName(r.name) || this.nextDefaultName()
      id = this.nextBookId()
    }
    const before = this.words.summaries().find((b) => b.id === id)?.total ?? 0
    this.words.addWords({ id, name, origin: 'mine' }, parsed.words)
    const after = this.words.summaries().find((b) => b.id === id)?.total ?? 0
    const added = after - before
    return { bookId: id, name, added, rejected: parsed.rejected, duplicates: parsed.duplicates + (parsed.words.length - added) }
  }
  /** 删除词书。返回是否真的删了 */
  remove(bookId: unknown): boolean {
    if (typeof bookId !== 'string' || !BOOK_ID.test(bookId)) return false
    return this.words.removeBook(bookId)
  }
  /** “词书市场”列表：名字、简介、分类、词数（不含单词本身，那些要导入了才会进本机存储） */
  catalog(): BuiltinCatalogEntry[] {
    return BUILTIN_WORDLISTS.map((w) => ({ id: w.id, name: w.name, desc: w.desc, category: w.category, count: w.words.length }))
  }
  /**
   * 从词书市场导入一本内置词表。书的 id 是固定的（builtinBookId），所以重复点“导入”
   * 还是同一本书：已经导入的词不受影响（也不会被在线查词清空重新查一遍）。
   */
  importBuiltin(id: unknown): ImportResult {
    if (typeof id !== 'string') throw new LibraryError('词书不存在')
    const list = findBuiltinWordlist(id)
    if (!list) throw new LibraryError('词书不存在')
    const bookId = builtinBookId(list.id)
    const before = this.words.summaries().find((b) => b.id === bookId)?.total ?? 0
    this.words.addWords({ id: bookId, name: list.name, origin: 'builtin' }, list.words)
    const added = this.words.summaries().find((b) => b.id === bookId)!.total - before
    return { bookId, name: list.name, added, rejected: 0, duplicates: list.words.length - added }
  }
  private nextBookId(): string {
    for (let n = 1; ; n++) {
      const id = `local-mine-${n}`
      if (!this.words.hasBook(id)) return id
    }
  }
  private nextDefaultName(): string {
    const used = new Set(this.list().map((b) => b.name))
    for (let n = 1; ; n++) {
      const name = n === 1 ? '我的词库' : `我的词库 ${n}`
      if (!used.has(name)) return name
    }
  }
}
