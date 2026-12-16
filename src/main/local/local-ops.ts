import type { Settings } from '../../shared/settings'
import type { ImportOutcome, LocalLibraryView } from '../../shared/state'
import type { LookupService } from '../lookup/lookup-service'
import type { LocalWordsStore } from '../store/local-words-store'
import type { LocalLibrary } from './library'
export interface LocalOpsDeps {
  library: LocalLibrary
  words: LocalWordsStore
  lookup: Pick<LookupService, 'kick' | 'retry'>
  settings: { get(): Settings; update(p: Partial<Settings>): Settings }
  /** 词书列表变了：推给设置页，刷新浮窗的提示 */
  onChange: () => void
}
/**
 * 设置页对本地词库的操作，以及每个操作带来的后续：选中新词书、清掉被删的词书、让查词服务开工。
 * 参数的检查在 LocalLibrary 里；这里只管“做完之后别的东西要怎么跟着变”。
 */
export class LocalOps {
  constructor(private readonly d: LocalOpsDeps) {}
  view(): LocalLibraryView {
    return { books: this.d.library.list() }
  }
  import(req: unknown): ImportOutcome {
    const r = this.d.library.import(req)
    const s = this.d.settings.get()
    // 已经在用本地词库、但还没选词书：新建的这本直接用上。没有在用本地词库的人，不替他切模式
    if (s.source === 'local' && (s.localBookId === null || !this.d.words.hasBook(s.localBookId))) {
      this.d.settings.update({ localBookId: r.bookId })
    }
    this.d.words.setCurrent(this.d.settings.get().localBookId)
    this.d.onChange()
    this.d.lookup.kick()
    return r
  }
  remove(bookId: unknown): boolean {
    const removed = this.d.library.remove(bookId)
    if (!removed) return false
    // 删的是正在用的那本：设置里清掉，不然会一直指着一本不存在的词书
    if (this.d.settings.get().localBookId === bookId) this.d.settings.update({ localBookId: null })
    this.d.words.setCurrent(this.d.settings.get().localBookId)
    this.d.onChange()
    return true
  }
  retryLookup(): void {
    this.d.lookup.retry()
  }
  retryMissing(): number {
    const n = this.d.words.retryMissing()
    if (n > 0) {
      this.d.onChange()
      this.d.lookup.kick()
    }
    return n
  }
}
