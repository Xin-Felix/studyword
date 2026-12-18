import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { CH, RATINGS, SYNC_KINDS, type LoginResult, type SyncKind } from '../shared/ipc'
import type { DayStats, LocalRating } from '../shared/progress'
import type { Settings } from '../shared/settings'
import type { AuthStatus, BuiltinCatalogEntry, FloatState, ImportOutcome, LocalLibraryView, LookupStatus, StatsView, SyncStatus, UpdateStatus, WritebackStatus } from '../shared/state'
import { LibraryError } from './local/library'
import type { LocalOps } from './local/local-ops'
import type { FloatWindow } from './windows/float-window'
import type { SettingsWindow } from './windows/settings-window'
import type { Services } from './services'
import { resolveLink } from './update/links'
import type { UpdateService } from './update/service'

export interface IpcContext {
  services: Services
  float: () => FloatWindow
  settingsWin: SettingsWindow
  openSettings(): void
  /** 有新版本时打开适合这台电脑的安装包下载（没有就是发布页），没有新版本什么也不做 */
  openUpdate(): void
  loginWithWindow(): Promise<LoginResult>
  loginWithToken(text: string): Promise<LoginResult>
  logout(): Promise<AuthStatus>
  startSync(kind: SyncKind): Promise<void>
  resetPosition(): void
  stats(): StatsView
  /** 某个月每一天的统计（month 1-12），月历用 */
  statsMonth(year: number, month: number): Record<string, DayStats>
  updates: UpdateService
  /** 用系统浏览器打开网址（调用前已在这里查表校验过） */
  openExternal(url: string): Promise<void>
  /** 本地词库的操作和在线查词 */
  local: LocalOps
  lookupStatus(): LookupStatus
}

type AnyEvent = IpcMainEvent | IpcMainInvokeEvent

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** 注册全部 IPC。每个处理函数都先确认消息来自对应的窗口，再校验参数。 */
export function registerIpc(ctx: IpcContext): () => void {
  const { controller, settings, auth, sync, writeback } = ctx.services
  const { updates } = ctx
  const fromFloat = (e: AnyEvent): boolean => e.sender === ctx.float().win.webContents
  const fromSettings = (e: AnyEvent): boolean => !!ctx.settingsWin.webContents && e.sender === ctx.settingsWin.webContents
  const channels: string[] = []

  const on = (ch: string, guard: (e: AnyEvent) => boolean, fn: (...args: unknown[]) => void): void => {
    channels.push(ch)
    ipcMain.on(ch, (e, ...args) => guard(e) && fn(...args))
  }
  const handle = <T>(ch: string, guard: (e: AnyEvent) => boolean, fn: (...args: unknown[]) => T | Promise<T>): void => {
    channels.push(ch)
    ipcMain.handle(ch, (e, ...args) => {
      if (!guard(e)) throw new Error('不允许的调用来源')
      return fn(...args)
    })
  }

  // —— 浮窗 ——
  handle<FloatState>(CH.floatGetState, fromFloat, () => controller.getState())
  on(CH.floatHover, fromFloat, (h) => controller.setHover(h === true))
  on(CH.floatResize, fromFloat, (h) => {
    const n = num(h)
    if (n !== null) ctx.float().setContentHeight(n)
  })
  on(CH.floatRate, fromFloat, (r) => RATINGS.includes(r as LocalRating) && controller.rate(r as LocalRating))
  on(CH.floatNext, fromFloat, () => controller.next())
  on(CH.floatTogglePin, fromFloat, () => controller.togglePin())
  on(CH.floatCycleExample, fromFloat, () => controller.cycleExample())
  on(CH.floatDragStart, fromFloat, (x, y) => num(x) !== null && num(y) !== null && ctx.float().dragStart(x as number, y as number))
  on(CH.floatDragMove, fromFloat, (x, y) => num(x) !== null && num(y) !== null && ctx.float().dragMove(x as number, y as number))
  on(CH.floatDragEnd, fromFloat, () => ctx.float().dragEnd())
  // 浮窗上的“有新版本”：下载地址只由主进程决定，页面传不进任何网址
  on(CH.floatOpenUpdate, fromFloat, () => ctx.openUpdate())
  // 设置页和浮窗都可以打开设置
  on(CH.openSettings, (e) => fromFloat(e) || fromSettings(e), () => ctx.openSettings())

  // —— 设置页 ——
  handle<Settings>(CH.settingsGet, fromSettings, () => settings.get())
  handle<Settings>(CH.settingsSet, fromSettings, (patch) => {
    if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) throw new Error('设置格式不对')
    // position 只允许由拖动和“重置位置”修改
    const { position: _ignored, ...rest } = patch as Partial<Settings>
    return settings.update(rest)
  })
  handle<void>(CH.resetPosition, fromSettings, () => ctx.resetPosition())
  handle<AuthStatus>(CH.authGet, fromSettings, () => auth.getStatus())
  handle<LoginResult>(CH.authLoginWindow, fromSettings, () => ctx.loginWithWindow())
  handle<LoginResult>(CH.authLoginToken, fromSettings, (text) => {
    if (typeof text !== 'string' || text.length > 8192) throw new Error('内容不合法')
    return ctx.loginWithToken(text)
  })
  handle<AuthStatus>(CH.authLogout, fromSettings, () => ctx.logout())
  handle<SyncStatus>(CH.syncGet, fromSettings, () => sync.getStatus())
  handle<void>(CH.syncStart, fromSettings, (kind) => {
    if (!SYNC_KINDS.includes(kind as SyncKind)) throw new Error('未知的同步类型')
    return ctx.startSync(kind as SyncKind)
  })
  handle<StatsView>(CH.statsGet, fromSettings, () => ctx.stats())
  handle<Record<string, DayStats>>(CH.statsMonth, fromSettings, (year, month) => {
    const y = num(year)
    const m = num(month)
    if (y === null || m === null || m < 1 || m > 12) throw new Error('年月参数不对')
    return ctx.statsMonth(y, m)
  })
  handle<WritebackStatus>(CH.writebackGet, fromSettings, () => writeback.getStatus())
  handle<void>(CH.writebackFlush, fromSettings, () => writeback.flush())
  // —— 关于页：检查更新、打开链接 ——
  handle<UpdateStatus>(CH.updateGet, fromSettings, () => updates.getStatus())
  handle<UpdateStatus>(CH.updateCheck, fromSettings, () => updates.check())
  handle<void>(CH.openLink, fromSettings, (key) => {
    const url = resolveLink(key, updates.latestUrl(), updates.downloadUrl())
    if (!url) throw new Error('不认识的链接')
    return ctx.openExternal(url)
  })

  // —— 本地词库：词书列表、导入、删除、在线查词状态 ——
  handle<LocalLibraryView>(CH.localGet, fromSettings, () => ctx.local.view())
  handle<ImportOutcome>(CH.localImport, fromSettings, (req) => {
    try {
      return ctx.local.import(req)
    } catch (e) {
      // 参数不对的原因是写给用户看的；别的意外错误不把内部细节透出去
      throw e instanceof LibraryError ? e : new Error('导入失败')
    }
  })
  handle<boolean>(CH.localRemove, fromSettings, (id) => ctx.local.remove(id))
  handle<number>(CH.localRetryMissing, fromSettings, () => ctx.local.retryMissing())
  handle<BuiltinCatalogEntry[]>(CH.localCatalog, fromSettings, () => ctx.local.catalog())
  handle<ImportOutcome>(CH.localImportBuiltin, fromSettings, (id) => {
    try {
      return ctx.local.importBuiltin(id)
    } catch (e) {
      throw e instanceof LibraryError ? e : new Error('导入失败')
    }
  })
  handle<LookupStatus>(CH.lookupGet, fromSettings, () => ctx.lookupStatus())
  handle<void>(CH.lookupRetry, fromSettings, () => ctx.local.retryLookup())
  return () => {
    for (const ch of channels) {
      ipcMain.removeAllListeners(ch)
      ipcMain.removeHandler(ch)
    }
  }
}
