import type { BookInfo } from '../../shared/words'
import type { RequestOptions, ShanbayHttp } from './http'
import type {
  RawBook,
  RawExample,
  RawExampleGroup,
  RawExtExample,
  RawFreqGroup,
  RawItem,
  RawLearningSync,
  RawPage,
  RawSyncPut
} from './raw'

/** 实测：分页和批量参数的服务端上限都是 50 */
export const MAX_PAGE_SIZE = 50
export const MAX_BATCH = 50

export type TodayType = 'REVIEW' | 'NEW'

export class ShanbayApi {
  constructor(private readonly http: ShanbayHttp) {}

  async currentBook(): Promise<BookInfo> {
    const raw = await this.http.getJson<RawBook>('/wordsapp/user_material_books/current')
    const b = raw.materialbook
    return { id: b.id, name: b.name, dictionaryId: b.dictionary_id, total: b.total_count }
  }

  /**
   * 服务端第一次被问到某本书/某天的学习数据时要先准备，期间返回 412；
   * 和网页端一样，先请求一次 learning/statuses 触发准备，再等着重试。
   */
  private wake(bookId: string): RequestOptions {
    return { wakePath: `/wordsapp/user_material_books/${bookId}/learning/statuses` }
  }

  /** 当前词书里你学过的词（网页端脚本里发现的接口，文档里没有）。total 是学过的词数，不是书的总词数 */
  learningItems(bookId: string, page: number): Promise<RawPage<RawItem>> {
    return this.http.getJson(
      `/wordsapp/user_material_books/${bookId}/learning/words/learning_items`,
      { ipp: MAX_PAGE_SIZE, page },
      this.wake(bookId)
    )
  }

  todayItems(bookId: string, typeOf: TodayType, page: number): Promise<RawPage<RawItem>> {
    return this.http.getJson(
      `/wordsapp/user_material_books/${bookId}/learning/words/today_learning_items`,
      { ipp: MAX_PAGE_SIZE, page, type_of: typeOf },
      this.wake(bookId)
    )
  }

  async examples(ids: string[], dictId: string): Promise<RawExampleGroup<RawExample>[]> {
    const r = await this.http.getJson<{ objects: RawExampleGroup<RawExample>[] }>(
      '/wordsapp/words/vocab_examples',
      { vocab_ids: ids.join(','), dict_id: dictId }
    )
    return r.objects
  }

  async extExamples(ids: string[], dictId: string): Promise<RawExampleGroup<RawExtExample>[]> {
    const r = await this.http.getJson<{ objects: RawExampleGroup<RawExtExample>[] }>(
      '/wordsapp/words/ext_examples',
      { vocab_ids: ids.join(','), dict_id: dictId }
    )
    return r.objects
  }

  async freqs(ids: string[], bookId: string): Promise<RawFreqGroup[]> {
    const r = await this.http.getJson<{ objects: RawFreqGroup[] }>(
      '/abc/words/vocabularies/batch/vocabulary_freqs',
      { ids: ids.join(','), book_id: bookId }
    )
    return r.objects
  }

  /** 今天还没学完的词和它们当前的学习状态（网页端恢复进度用的接口，只读） */
  learningSync(bookId: string): Promise<RawLearningSync> {
    return this.http.getJson(`/wordsapp/user_material_books/${bookId}/learning/items/sync`, {}, this.wake(bookId))
  }

  /**
   * 上报今天的学习快照（网页端每学完一组词发一次）。这是应用里唯一的写请求，会改你真实的学习记录，
   * 只在你打开“同步到扇贝”后才会调用；不自动重试。
   */
  putLearningSync(bookId: string, body: RawSyncPut): Promise<unknown> {
    return this.http.sendJson('PUT', `/wordsapp/user_material_books/${bookId}/learning/items/sync`, body)
  }
}
