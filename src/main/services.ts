import { join } from 'node:path'
import type { AuthStatus, FloatState, SyncStatus, WritebackStatus } from '../shared/state'
import type { PlayKind } from '../shared/ipc'
import { AuthService } from './auth/auth-service'
import { TokenStore, type Cipher } from './auth/token-store'
import { FloatController } from './learning/controller'
import { ShanbayApi } from './shanbay/api'
import { ShanbayHttp } from './shanbay/http'
import { JsonFile } from './store/json-file'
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
}

/** 把存储、扇贝客户端、同步、登录、控制器接在一起（不涉及任何窗口） */
export async function createServices(
  opts: { dataDir: string; cipher: Cipher; devToken: string | null },
  hooks: ServiceHooks
) {
  const file = (name: string): string => join(opts.dataDir, name)
  const settings = new SettingsStore(new JsonFile(file('settings.json'), () => ({}), 400))
  const words = new WordsStore(new JsonFile(file('words.json'), emptyWordsFile, 5000))
  const progress = new ProgressStore(new JsonFile(file('progress.json'), emptyProgressFile, 2000))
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
  const controller = new FloatController({
    settings,
    words,
    progress,
    emit: hooks.emitFloat,
    onPlay: hooks.onPlay,
    onRated: (id, rating) => {
      // 同步失败不能影响浮窗本身的评分
      try {
        writeback.record(id, rating)
      } catch (e) {
        console.warn('[writeback] 记录评分失败', e)
      }
    }
  })
  const flushAll = (): void => {
    words.flush()
    progress.flush()
    settings.flush()
    outbox.flush()
  }
  return { settings, words, progress, tokens, auth, sync, writeback, controller, flushAll }
}

export type Services = Awaited<ReturnType<typeof createServices>>
