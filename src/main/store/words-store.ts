import type { BookInfo, Example, Freq, Word } from '../../shared/words'
import type { JsonFile } from './json-file'

/** 一本书的本地数据：书信息、学过的词的同步时间、每个词 */
export interface BookData {
  book: BookInfo
  syncedAt: number
  words: Record<string, Word>
}

export interface WordsFile {
  version: 2
  /** 当前使用的书 id */
  current: string | null
  books: Record<string, BookData>
}

export const emptyWordsFile = (): WordsFile => ({ version: 2, current: null, books: {} })

/** 旧版（v1，只有一本书）的文件升级成按书分区的结构 */
function migrate(raw: unknown): WordsFile {
  const f = raw as { version?: number; book?: BookInfo | null; syncedAt?: number; words?: Record<string, Word> }
  if (f?.version === 2) return raw as WordsFile
  if (f?.version === 1 && f.book) {
    return { version: 2, current: f.book.id, books: { [f.book.id]: { book: f.book, syncedAt: f.syncedAt ?? 0, words: f.words ?? {} } } }
  }
  return emptyWordsFile()
}

/**
 * 本地词库：按书分区保存，所有读写都针对“当前书”。
 * 换书只是切换当前书，不会清掉别的书已经同步好的数据。
 */
export class WordsStore {
  private data: WordsFile
  private cache: Word[] | null = null

  constructor(private readonly file: JsonFile<WordsFile>) {
    this.data = migrate(file.load())
  }

  private get cur(): BookData | null {
    return this.data.current ? (this.data.books[this.data.current] ?? null) : null
  }

  get book(): BookInfo | null {
    return this.cur?.book ?? null
  }
  get syncedAt(): number {
    return this.cur?.syncedAt ?? 0
  }
  count(): number {
    return this.cur ? Object.keys(this.cur.words).length : 0
  }
  get(id: string): Word | undefined {
    return this.cur?.words[id]
  }
  all(): Word[] {
    return (this.cache ??= this.cur ? Object.values(this.cur.words) : [])
  }

  /** 切换当前书；这本书之前没有数据就建一个空的 */
  setBook(book: BookInfo): void {
    const old = this.data.books[book.id]
    this.data.books[book.id] = { book, syncedAt: old?.syncedAt ?? 0, words: old?.words ?? {} }
    if (this.data.current !== book.id) this.cache = null
    this.data.current = book.id
    this.file.save(this.data)
  }

  markSynced(now: number): void {
    if (!this.cur) return
    this.cur.syncedAt = now
    this.file.save(this.data)
  }

  /** 合并写入：新数据里没有的字段（例句、词频、今日列表里缺的熟悉度）保留旧值 */
  upsert(words: Word[]): void {
    const cur = this.cur
    if (!cur) return
    for (const w of words) {
      const old = cur.words[w.id]
      if (!old) {
        cur.words[w.id] = w
      } else {
        cur.words[w.id] = {
          ...old,
          ...w,
          familiarity: w.familiarity || old.familiarity,
          unit: w.unit || old.unit,
          examples: old.examples,
          freq: old.freq,
          extrasAt: old.extrasAt
        }
      }
    }
    this.cache = null
    this.file.save(this.data)
  }

  setExtras(id: string, examples: Example[], freq: Freq | undefined, now: number): void {
    const w = this.cur?.words[id]
    if (!w) return
    w.examples = examples
    w.freq = freq
    w.extrasAt = now
    this.file.save(this.data)
  }

  /** 还没补全例句的词，优先给定的 id，最多 limit 个；skip 里的是本轮已失败的，先跳过 */
  needExtras(limit: number, prefer: Iterable<string> = [], skip: ReadonlySet<string> = new Set()): string[] {
    const out: string[] = []
    const seen = new Set<string>(skip)
    const take = (w: Word | undefined): void => {
      if (w && !w.extrasAt && !seen.has(w.id) && out.length < limit) {
        seen.add(w.id)
        out.push(w.id)
      }
    }
    for (const id of prefer) take(this.cur?.words[id])
    for (const w of this.all()) take(w)
    return out
  }

  extrasPending(): number {
    return this.all().filter((w) => !w.extrasAt).length
  }

  flush(): void {
    this.file.save(this.data)
    this.file.flush()
  }
  /** 给子类（本地词库）用：内部数据 */
  protected snapshot(): WordsFile {
    return this.data
  }
  /** 给子类用：改了数据之后失效缓存并保存。resetCache 为 true 表示词的集合有变化 */
  protected touch(resetCache = false): void {
    if (resetCache) this.cache = null
    this.file.save(this.data)
  }
}
