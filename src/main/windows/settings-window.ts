import { app, BrowserWindow, nativeTheme } from 'electron'
import { headlessForE2E } from '../e2e'
import { loadPage, preloadPath } from './load-page'

/** 设置窗口：随用随开，关掉后释放；再次打开会聚焦已有的窗口 */
export class SettingsWindow {
  private win: BrowserWindow | null = null

  get webContents(): Electron.WebContents | null {
    return this.win && !this.win.isDestroyed() ? this.win.webContents : null
  }

  get window(): BrowserWindow | null {
    return this.win && !this.win.isDestroyed() ? this.win : null
  }

  open(): void {
    const existing = this.window
    if (existing) {
      if (existing.isMinimized()) existing.restore()
      existing.show()
      existing.focus()
      return
    }
    const win = new BrowserWindow({
      width: 620,
      height: 760,
      minWidth: 520,
      minHeight: 520,
      title: 'StudyWord 设置',
      show: false,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#f5f5f7',
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false
      }
    })
    this.win = win
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.once('ready-to-show', () => {
      if (headlessForE2E()) return
      // 应用没有 Dock 图标，需要主动抢到前台，否则窗口会出现在别的程序后面
      if (process.platform === 'darwin') app.focus({ steal: true })
      win.show()
    })
    win.on('closed', () => {
      this.win = null
    })
    loadPage(win, 'settings')
  }

  send(channel: string, payload?: unknown): void {
    this.webContents?.send(channel, payload)
  }
}
