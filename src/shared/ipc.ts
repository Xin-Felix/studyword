import type { LinkKey } from './about'
import type { DayStats, LocalRating } from './progress'
import type { Settings } from './settings'
import type { AuthStatus, BuiltinCatalogEntry, FloatState, ImportOutcome, LocalLibraryView, LookupStatus, StatsView, SyncStatus, UpdateStatus, WritebackStatus } from './state'

/** 主进程和渲染进程之间的通道名，两边都从这里引用，避免拼写不一致 */
export const CH = {
  floatGetState: 'float:get-state',
  floatState: 'float:state',
  floatPlay: 'float:play',
  floatHover: 'float:hover',
  floatResize: 'float:resize',
  floatRate: 'float:rate',
  floatNext: 'float:next',
  floatTogglePin: 'float:toggle-pin',
  floatCycleExample: 'float:cycle-example',
  floatDragStart: 'float:drag-start',
  floatDragMove: 'float:drag-move',
  floatDragEnd: 'float:drag-end',
  floatOpenUpdate: 'float:open-update',
  lookupChanged: 'lookup:changed',
  lookupGet: 'lookup:get',
  lookupRetry: 'lookup:retry',
  localGet: 'local:get',
  localChanged: 'local:changed',
  localImport: 'local:import',
  localRemove: 'local:remove',
  localRetryMissing: 'local:retry-missing',
  localCatalog: 'local:catalog',
  localImportBuiltin: 'local:import-builtin',
  openSettings: 'app:open-settings',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsChanged: 'settings:changed',
  resetPosition: 'settings:reset-position',
  authGet: 'auth:get',
  authChanged: 'auth:changed',
  authLoginWindow: 'auth:login-window',
  authLoginToken: 'auth:login-token',
  authLogout: 'auth:logout',
  syncGet: 'sync:get',
  syncChanged: 'sync:changed',
  syncStart: 'sync:start',
  statsGet: 'stats:get',
  statsMonth: 'stats:month',
  updateGet: 'update:get',
  updateCheck: 'update:check',
  updateChanged: 'update:changed',
  openLink: 'app:open-link',
  writebackGet: 'writeback:get',
  writebackChanged: 'writeback:changed',
  writebackFlush: 'writeback:flush'
} as const

export type PlayKind = 'word' | 'example'
export type SyncKind = 'book' | 'today' | 'extras'
export const SYNC_KINDS: readonly SyncKind[] = ['book', 'today', 'extras']
/** 'easy' 只有本地词库的第四个评分按钮会用到，扇贝模式的词被 controller.rate() 挡掉，不会真的按这个算 */
export const RATINGS: readonly LocalRating[] = ['known', 'vague', 'unknown', 'easy']

export type Unsubscribe = () => void

export interface FloatApi {
  getState(): Promise<FloatState>
  onState(cb: (s: FloatState) => void): Unsubscribe
  onPlay(cb: (kind: PlayKind) => void): Unsubscribe
  hover(hovering: boolean): void
  resize(height: number): void
  rate(rating: LocalRating): void
  next(): void
  togglePin(): void
  cycleExample(): void
  dragStart(screenX: number, screenY: number): void
  dragMove(screenX: number, screenY: number): void
  dragEnd(): void
  openSettings(): void
  /** 有新版本时点“下载”：主进程自己决定打开哪个地址 */
  openUpdate(): void
}

export interface LoginResult extends AuthStatus {
  error?: string
}

export interface SettingsApi {
  getSettings(): Promise<Settings>
  setSettings(patch: Partial<Settings>): Promise<Settings>
  onSettings(cb: (s: Settings) => void): Unsubscribe
  resetPosition(): Promise<void>
  getAuth(): Promise<AuthStatus>
  onAuth(cb: (a: AuthStatus) => void): Unsubscribe
  loginWithWindow(): Promise<LoginResult>
  loginWithToken(text: string): Promise<LoginResult>
  logout(): Promise<AuthStatus>
  getSync(): Promise<SyncStatus>
  onSync(cb: (s: SyncStatus) => void): Unsubscribe
  startSync(kind: SyncKind): Promise<void>
  getStats(): Promise<StatsView>
  /** 某个月每一天的统计，月历用；month 从 1 开始。没数据的日期不会出现在结果里 */
  getStatsMonth(year: number, month: number): Promise<Record<string, DayStats>>
  getWriteback(): Promise<WritebackStatus>
  onWriteback(cb: (s: WritebackStatus) => void): Unsubscribe
  flushWriteback(): Promise<void>
  getUpdate(): Promise<UpdateStatus>
  /** 马上检查一次更新（不管“启动时自动检查”开没开），返回检查完的结果 */
  checkUpdate(): Promise<UpdateStatus>
  onUpdate(cb: (s: UpdateStatus) => void): Unsubscribe
  /** 用系统浏览器打开一个预设的链接；网址只在主进程里查表 */
  openLink(key: LinkKey): Promise<void>
  /** 本地词库：词书列表、导入、删除 */
  getLocal(): Promise<LocalLibraryView>
  onLocal(cb: (v: LocalLibraryView) => void): Unsubscribe
  importWords(req: { text: string; name?: string; bookId?: string }): Promise<ImportOutcome>
  removeBook(bookId: string): Promise<boolean>
  /** 词书市场的目录：固定的列表，不会变，不用订阅推送 */
  getCatalog(): Promise<BuiltinCatalogEntry[]>
  /** 从词书市场一键导入一本 */
  importBuiltinList(id: string): Promise<ImportOutcome>
  /** 在线查词：状态、重试（清掉退避和“停下了”）、把查不到的词放回待查 */
  getLookup(): Promise<LookupStatus>
  onLookup(cb: (s: LookupStatus) => void): Unsubscribe
  retryLookup(): Promise<void>
  retryMissing(): Promise<number>
}

export interface Api {
  float: FloatApi
  settings: SettingsApi
}
