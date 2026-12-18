import { join } from 'node:path'
import type { AuthStatus, FloatState, LookupStatus, SyncStatus, WritebackStatus } from '../shared/state'
import { isLocalWordId, type Word } from '../shared/words'
import type { PlayKind } from '../shared/ipc'
import { AuthService } from './auth/auth-service'
import { TokenStore, type Cipher } from './auth/token-store'
import { FloatController } from './learning/controller'
import { createFsrsScheduler } from './learning/fsrs'
import { LookupService, type FetchLike } from './lookup/lookup-service'
import { ShanbayApi } from './shanbay/api'
import { ShanbayHttp } from './shanbay/http'
import { JsonFile } from './store/json-file'
import { LocalWordsStore } from './store/local-words-store'
import { emptyOutboxFile, OutboxStore } from './store/outbox-store'
import { emptyProgressFile, ProgressStore } from './store/progress-store'
import { SettingsStore } from './store/settings-store'
import { emptyWordsFile, WordsStore } from './store/words-store'
import { SyncService } from './sync/sync-service'
import { WritebackService } from './sync/writeback'

export interface ServiceHooks {
  emitFloat(s: FloatState): void
  onPlay(kind: PlayKind): void
  onSync(s: SyncStatus): void
  onAuth(a: AuthStatus): void
  onWriteback(s: WritebackStatus): void
  /** 本地词库的在线查词状态变了，或者有词查到了 */
  onLookup?(s: LookupStatus): void
}
export interface LocalOptions {
  /** 在线查词用的请求函数（Electron 里是 net.fetch，走系统代理） */
  fetch: FetchLike
  userAgent: string
  /** 只给开发和测试用：把有道换成本机的假服务 */
  lookupOrigin?: string
}

/** 把存储、扇贝客户端、同步、登录、控制器接在一起（不涉及任何窗口） */
export async function createServices(
  opts: { dataDir: string; cipher: Cipher; devToken: string | null; local?: LocalOptions },
  hooks: ServiceHooks
) {
  const file = (name: string): string => join(opts.dataDir, name)
  const settings = new SettingsStore(new JsonFile(file('settings.json'), () => ({}), 400))
  const words = new WordsStore(new JsonFile(file('words.json'), emptyWordsFile, 5000))
  // 本地词库的调度用 FSRS，调度器要先装好模型参数，所以是异步的；扇贝模式不用它
  const fsrsScheduler = await createFsrsScheduler()
  const progress = new ProgressStore(new JsonFile(file('progress.json'), emptyProgressFile, 2000), fsrsScheduler)
  const tokens = new TokenStore(file('secrets.bin'), opts.cipher, opts.devToken)
  await tokens.load()
  const api = new ShanbayApi(new ShanbayHttp({ getToken: () => tokens.get() }))
  const auth = new AuthService({
    tokens,
    currentBook: async () => {
      const book = await api.currentBook()
      words.setBook(book)
      return book
    },
    getBook: () => words.book,
    onChange: hooks.onAuth
  })
  const sync = new SyncService({
    api,
    words,
    progress,
    onStatus: hooks.onSync,
    onAuthExpired: () => auth.markExpired(),
    log: (msg, e) => console.warn(`[sync] ${msg}`, e)
  })
  const outbox = new OutboxStore(new JsonFile(file('outbox.json'), emptyOutboxFile, 500))
  const writeback = new WritebackService({
    api,
    outbox,
    bookId: () => words.book?.id ?? null,
    inToday: (id) => progress.todayIds().includes(id),
    enabled: () => settings.get().writeBack,
    onStatus: hooks.onWriteback,
    onAuthExpired: () => auth.markExpired(),
    log: (msg, e) => console.warn(`[writeback] ${msg}`, e)
  })
  // —— 本地词库：单独的文件、单独的实例，和上面扇贝那一路互不相干 ——
  const localWords = new LocalWordsStore(new JsonFile(file('local-words.json'), emptyWordsFile, 5000))
  const isLocal = (): boolean => settings.get().source === 'local'
  /** 控制器看到的词库：按当前模式在扇贝词库和本地词库之间切换 */
  const activeWords = {
    all: (): Word[] => (isLocal() ? localWords.all() : words.all()),
    get: (id: string): Word | undefined => (isLocal() ? localWords.get(id) : words.get(id)),
    count: (): number => (isLocal() ? localWords.count() : words.count())
  }
  const lookup = new LookupService({
    words: localWords,
    shown: (id) => progress.get(id)?.shown ?? 0,
    fetch: opts.local?.fetch ?? ((url, init) => fetch(url, init)),
    userAgent: opts.local?.userAgent ?? 'StudyWord',
    origin: opts.local?.lookupOrigin,
    enabled: () => isLocal() && settings.get().onlineLookup,
    onChange: () => hooks.onLookup?.(lookup.status()),
    log: (msg, e) => console.warn(`[lookup] ${msg}`, e ?? '')
  })
  const controller = new FloatController({
    settings,
    words: activeWords,
    progress,
    // 本地词库永远用整本书，并且只让在线查到了释义的词出现
    poolKind: () => (isLocal() ? 'book' : null),
    isReady: (w) => !isLocal() || w.lookup === 'ok',
    emit: hooks.emitFloat,
    onPlay: hooks.onPlay,
    onRated: (id, rating) => {
      // 本地词库的词和扇贝没有关系，评分只留在本机
      if (isLocalWordId(id)) return
      // 同步失败不能影响浮窗本身的评分；'easy' 只有本地词库会给，这里按惯例兜底成“认识”，不会真的走到
      try {
        writeback.record(id, rating === 'easy' ? 'known' : rating)
      } catch (e) {
        console.warn('[writeback] 记录评分失败', e)
      }
    }
  })
  const flushAll = (): void => {
    words.flush()
    localWords.flush()
    progress.flush()
    settings.flush()
    outbox.flush()
  }
  return { settings, words, localWords, activeWords, lookup, progress, tokens, auth, sync, writeback, controller, flushAll }
}

export type Services = Awaited<ReturnType<typeof createServices>>
