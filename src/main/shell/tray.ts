import { Menu, nativeImage, Tray } from 'electron'
import type { DayStats } from '../../shared/progress'
import type { AuthStatus } from '../../shared/state'
import { SHORTCUTS } from './shortcuts'

export interface TrayActions {
  toggleVisible(): void
  togglePause(): void
  next(): void
  openSettings(): void
  syncNow(): void
  /** 点“有新版本”：打开适合这台电脑的安装包下载（没有就是发布页） */
  openUpdate(): void
  quit(): void
}

export interface TrayInfo {
  visible: boolean
  pauseNote: string | null
  userPaused: boolean
  stats: DayStats
  auth: AuthStatus['state']
  notice: string | null
  /** 有新版本时是它的版本号（不带 v），没有为 null */
  update: string | null
  /** 本地词库模式：不需要登录，也没有“同步词库” */
  local?: boolean
}

/** 菜单栏图标和菜单。macOS 的模板图片会自动适配深浅色菜单栏。 */
export class AppTray {
  private readonly tray: Tray

  constructor(iconPath: string, private readonly actions: TrayActions) {
    const icon = nativeImage.createFromPath(iconPath)
    icon.setTemplateImage(true)
    this.tray = new Tray(icon)
    this.tray.setToolTip('StudyWord')
  }

  update(info: TrayInfo): void {
    const s = info.stats
    const a = this.actions
    const local = info.local === true
    const loggedIn = info.auth === 'ok'
    const menu = Menu.buildFromTemplate([
      { label: info.visible ? '隐藏浮窗' : '显示浮窗', accelerator: SHORTCUTS.toggle, click: a.toggleVisible },
      { label: info.userPaused ? '继续轮播' : '暂停轮播', accelerator: SHORTCUTS.pause, click: a.togglePause },
      { label: '下一个单词', accelerator: SHORTCUTS.next, enabled: loggedIn || local, click: a.next },
      { type: 'separator' },
      ...(info.pauseNote ? [{ label: info.pauseNote, enabled: false } as const] : []),
      ...(info.notice ? [{ label: `⚠ ${info.notice}，点这里重新登录`, click: a.openSettings } as const] : []),
      ...(info.update ? [{ label: `有新版本 v${info.update}，点这里下载`, click: a.openUpdate } as const] : []),
      { label: `今日：看了 ${s.shown} 个 · 认识 ${s.known} · 模糊 ${s.vague} · 不认识 ${s.unknown}${local ? ` · 简单 ${s.easy}` : ''}`, enabled: false },
      { type: 'separator' },
      { label: '同步词库', enabled: loggedIn && !local, click: a.syncNow },
      { label: '设置…', click: a.openSettings },
      { type: 'separator' },
      { label: '退出 StudyWord', click: a.quit }
    ])
    this.tray.setContextMenu(menu)
  }

  destroy(): void {
    this.tray.destroy()
  }
}
