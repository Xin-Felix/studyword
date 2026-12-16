import { execFile } from 'node:child_process'
import { app, powerMonitor, safeStorage, session } from 'electron'
import { CH, type LoginResult, type SyncKind } from '../shared/ipc'
import type { AuthStatus, StatsView } from '../shared/state'
import { captureTokenViaWindow, clearLoginSession } from './auth/login-window'
import type { Cipher } from './auth/token-store'
import { watchIdle, watchMedia } from './learning/environment'
import { buildPool } from './learning/pool'
import { registerIpc } from './ipc'
import { computeNotice, computeOverlay } from './overlay'
import { createServices } from './services'
import { createUpdateService, openExternal } from './update/wire'
import { installAppMenu } from './shell/menu'
import { registerShortcuts, unregisterShortcuts } from './shell/shortcuts'
import { AppTray } from './shell/tray'
import { trayIconFile } from './shell/tray-icon'
import { FloatWindow } from './windows/float-window'
import { resourcePath } from './windows/load-page'
import { SettingsWindow } from './windows/settings-window'

const cipher: Cipher = {
  available: () => safeStorage.isAsyncEncryptionAvailable(),
  encrypt: (s) => safeStorage.encryptStringAsync(s),
  decrypt: async (b) => {
    const r = await safeStorage.decryptStringAsync(b)
    return { plain: r.result, shouldReEncrypt: r.shouldReEncrypt }
  }
}

const runPmset = (): Promise<string> =>
  new Promise((resolve, reject) => {
    if (process.platform !== 'darwin') return resolve('')
    execFile('/usr/bin/pmset', ['-g', 'assertions'], { timeout: 3000 }, (err, out) => (err ? reject(err) : resolve(out)))
  })

/** 应用不需要摄像头、麦克风、通知等任何权限，一律拒绝 */
function lockDownSessions(): void {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((_wc, _permission, cb) => cb(false))
  ses.setPermissionCheckHandler(() => false)
  app.on('web-contents-created', (_e, wc) => wc.on('will-attach-webview', (ev) => ev.preventDefault()))
}

const THIRTY_MIN = 30 * 60 * 1000

export interface AppHandle {
  openSettings(): void
  dispose(): void
}

/** 创建全部服务和窗口并接线 */
export async function boot(): Promise<AppHandle> {
  app.dock?.hide()
  installAppMenu()
  lockDownSessions()

  const settingsWin = new SettingsWindow()
  let float!: FloatWindow
  let tray: AppTray | null = null
  const env = { media: false, mediaOwners: [] as string[] }

  const services = await createServices(
    {
      dataDir: app.getPath('userData'),
      cipher,
      devToken: app.isPackaged ? null : process.env.STUDYWORD_DEV_TOKEN || null
    },
    {
      emitFloat: (s) => {
        float?.send(CH.floatState, s)
        float?.setExpanded(s.expanded)
        refreshTray()
      },
      onPlay: (k) => float?.send(CH.floatPlay, k),
      onSync: (s) => {
        settingsWin.send(CH.syncChanged, s)
        updateOverlay()
        if (s.phase === 'idle') services.controller.refresh()
      },
      onAuth: (a) => {
        settingsWin.send(CH.authChanged, a)
        updateOverlay()
        refreshTray()
      },
      onWriteback: (s) => settingsWin.send(CH.writebackChanged, s)
    }
  )
  const { settings, words, progress, auth, sync, writeback, controller } = services
  const updates = createUpdateService({
    enabled: () => settings.get().autoCheckUpdate,
    onStatus: (s) => {
      settingsWin.send(CH.updateChanged, s)
      // 浮窗和托盘的提示只在“有新版本”和“已是最新”之间切换；检查中、出错时保持原样，免得提示一闪一闪
      if (s.state === 'available') controller.setUpdate(s.latest ?? null)
      else if (s.state === 'latest') controller.setUpdate(null)
    }
  })
  const openUpdate = (): void => {
    const url = updates.downloadUrl() ?? updates.latestUrl()
    if (url) void openExternal(url)
  }

  const updateOverlay = (): void => {
    const a = auth.getStatus()
    controller.setNotice(computeNotice(a, words.count()))
    controller.setOverlay(computeOverlay(a, sync.getStatus(), words.count()))
  }

  const applyVisibility = (): void => {
    const s = settings.get()
    if (s.visible && !(s.hideOnMedia && env.media)) float.show()
    else float.hide()
  }

  const refreshTray = (): void => {
    if (!tray) return
    const s = settings.get()
    const reasons = controller.pauseReasons()
    const pauseNote =
      env.media && s.hideOnMedia
        ? `检测到 ${env.mediaOwners[0] ?? '视频/演示'}，浮窗已隐藏`
        : reasons.includes('idle')
          ? '你离开了一会儿，轮播已暂停'
          : null
    tray.update({
      visible: s.visible,
      pauseNote,
      userPaused: reasons.includes('user'),
      stats: progress.statsFor(Date.now()),
      auth: auth.getStatus().state,
      notice: computeNotice(auth.getStatus(), words.count()),
      update: controller.getState().update
    })
  }

  const applyLoginItem = (openAtLogin: boolean): void => {
    // 开发时登记的会是 Electron 本身，只在打包后设置；
    // 系统里已经是想要的状态就不动，避免没用到这个功能的人也被系统拒绝或弹授权
    if (!app.isPackaged || app.getLoginItemSettings().openAtLogin === openAtLogin) return
    try {
      app.setLoginItemSettings({ openAtLogin })
    } catch (e) {
      console.warn('[login-item] 设置开机启动失败：', (e as Error).message)
    }
  }

  float = new FloatWindow(
    { position: settings.get().position, clickThrough: settings.get().clickThrough, scale: settings.get().floatScale },
    (position) => settings.update({ position })
  )
  float.win.webContents.on('did-finish-load', () => controller.emitState())

  // —— 登录、同步、统计 ——
  const loginWithToken = async (text: string): Promise<LoginResult> => {
    const result = await auth.login(text)
    if (!result.error) {
      writeback.reset()
      void sync.startup().then(() => writeback.flush())
    }
    return result
  }
  const loginWithWindow = async (): Promise<LoginResult> => {
    const token = await captureTokenViaWindow(settingsWin.window)
    return token ? loginWithToken(token) : auth.getStatus()
  }
  const logout = async (): Promise<AuthStatus> => {
    sync.abort()
    writeback.reset()
    const status = await auth.logout()
    void clearLoginSession()
    return status
  }
  const startSync = async (kind: SyncKind): Promise<void> => {
    if (auth.getStatus().state !== 'ok') throw new Error('请先登录扇贝')
    if (kind === 'book') void sync.syncBook().then(() => sync.syncToday()).then(() => sync.fillExtras())
    else if (kind === 'today') void sync.syncToday().then(() => sync.fillExtras())
    else void sync.fillExtras()
  }
  const stats = (): StatsView => {
    const pool = buildPool({
      kind: settings.get().pool,
      all: words.all(),
      todayIds: progress.todayIds(),
      progress: (id) => progress.get(id)
    })
    return {
      today: progress.statsFor(Date.now()),
      boxes: progress.boxCounts(),
      totalWords: words.count(),
      poolSize: pool.length
    }
  }
  const resetPosition = (): void => void settings.update({ position: float.resetPosition() })
  const toggleVisible = (): void => void settings.update({ visible: !settings.get().visible })

  const disposeIpc = registerIpc({
    services, float: () => float, settingsWin, openSettings: () => settingsWin.open(), openUpdate,
    updates, openExternal,
    loginWithWindow, loginWithToken, logout, startSync, resetPosition, stats
  })

  settings.onChange((next, prev) => {
    const onlyMoved = JSON.stringify({ ...next, position: null }) === JSON.stringify({ ...prev, position: null })
    if (onlyMoved) return
    float.setClickThrough(next.clickThrough)
    if (next.floatScale !== prev.floatScale) float.setScale(next.floatScale)
    if (next.openAtLogin !== prev.openAtLogin) applyLoginItem(next.openAtLogin)
    applyVisibility()
    controller.refresh(next.pool !== prev.pool)
    if (next.writeBack !== prev.writeBack) {
      if (next.writeBack) writeback.notify()
      else writeback.reset()
    }
    settingsWin.send(CH.settingsChanged, next)
    refreshTray()
  })

  // —— 环境监测、托盘、快捷键、定时器 ——
  const idleWatcher = watchIdle(
    () => powerMonitor.getSystemIdleTime(),
    () => settings.get().idleSec,
    (idle) => (controller.setIdle(idle), refreshTray())
  )
  const mediaWatcher = watchMedia(runPmset, (active, owners) => {
    env.media = active
    env.mediaOwners = owners
    controller.setMedia(active)
    applyVisibility()
    refreshTray()
  })
  tray = new AppTray(resourcePath(trayIconFile()), {
    toggleVisible,
    togglePause: () => controller.toggleUserPaused(),
    next: () => controller.next(),
    openSettings: () => settingsWin.open(),
    syncNow: () => void startSync('book'),
    openUpdate,
    quit: () => app.quit()
  })
  const failed = registerShortcuts({
    next: () => controller.next(),
    play: () => controller.play('word'),
    reveal: () => controller.togglePin(),
    toggle: toggleVisible,
    pause: () => controller.toggleUserPaused(),
    known: () => controller.rate('known'),
    vague: () => controller.rate('vague'),
    unknown: () => controller.rate('unknown')
  })
  if (failed.length > 0) console.warn('[shortcuts] 以下快捷键被其他程序占用：', failed.join(', '))

  const ticker = setInterval(() => controller.tick(), 1000)
  const daily = setInterval(() => {
    if (auth.getStatus().state === 'ok') void sync.refreshIfStale()
    if (auth.getStatus().state === 'ok') void writeback.flush()
  }, THIRTY_MIN)

  // —— 启动 ——
  applyLoginItem(settings.get().openAtLogin)
  updateOverlay()
  controller.start()
  updates.start()
  applyVisibility()
  refreshTray()
  if (auth.getStatus().state === 'ok') void sync.startup().then(() => writeback.flush())

  return {
    openSettings: () => settingsWin.open(),
    dispose: () => {
      clearInterval(ticker)
      clearInterval(daily)
      writeback.dispose()
      updates.dispose()
      idleWatcher.stop()
      mediaWatcher.stop()
      unregisterShortcuts()
      disposeIpc()
      services.flushAll()
      tray?.destroy()
      float.destroy()
    }
  }
}
