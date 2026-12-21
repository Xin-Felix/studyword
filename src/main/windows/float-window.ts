import { app, BrowserWindow, screen } from 'electron'
import type { Settings } from '../../shared/settings'
import {
  clampInto,
  collapsedTopLeft,
  clamp,
  defaultPosition,
  fitToScreens,
  rescaledBounds,
  resizedBounds,
  type Rect
} from './geometry'
import { loadPage, preloadPath } from './load-page'

export const FLOAT_WIDTH = 400
const COLLAPSED_H = 56
const MIN_H = 44
// 和渲染端 float.css 的 .card.expanded { max-height } 对应：内容特别多的词展开后会在渲染端
// 自己滚动（看不下的部分滚着看），这里只需要保证窗口真的能长到那么高，不要比它还矮
const MAX_H = 620
const MARGIN = 24

const workAreas = (): Rect[] => screen.getAllDisplays().map((d) => d.workArea)

/** 桌面浮窗：置顶、无边框、透明，不抢焦点；高度跟随渲染端内容，位置可拖动并记住 */
export class FloatWindow {
  readonly win: BrowserWindow
  private height = COLLAPSED_H
  private collapsedHeight = COLLAPSED_H
  /** 设置里的“大小”：宽高和高度上下限都按它换算，1 是默认 */
  private scale = 1
  private expanded = false
  private clickThrough: boolean
  private ignoring = false
  private drag: { dx: number; dy: number } | null = null

  constructor(
    initial: { position: Settings['position']; clickThrough: boolean; scale?: number },
    private readonly onMoved: (p: { x: number; y: number }) => void
  ) {
    this.clickThrough = initial.clickThrough
    this.scale = initial.scale ?? 1
    this.height = this.collapsedHeight = this.scaled(COLLAPSED_H)
    this.win = new BrowserWindow({
      ...this.startBounds(initial.position),
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      // macOS 的 panel 窗口点击时不会激活应用，也能浮在全屏应用之上
      type: process.platform === 'darwin' ? 'panel' : undefined,
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: false
      }
    })
    this.win.setAlwaysOnTop(true, 'status')
    this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    this.win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    this.win.webContents.on('will-navigate', (e) => e.preventDefault())
    // 浮窗有焦点时按 Cmd+W（菜单里的“关闭”）或 Alt+F4 会把它关掉，而浮窗没有地方可以再打开，
    // 所以平时不让关；应用真的要退出（退出菜单、Cmd+Q、Windows 关机或注销）时放行
    let quitting = false
    app.on('before-quit', () => (quitting = true))
    this.win.on('session-end', () => (quitting = true))
    this.win.on('close', (e) => {
      if (!quitting) e.preventDefault()
    })
    screen.on('display-removed', () => this.refit())
    screen.on('display-metrics-changed', () => this.refit())
    loadPage(this.win, 'float')
  }

  private scaled(n: number): number {
    return Math.round(n * this.scale)
  }

  private get width(): number {
    return this.scaled(FLOAT_WIDTH)
  }

  private startBounds(position: Settings['position']): Rect {
    const primary = screen.getPrimaryDisplay().workArea
    const pos = position ?? defaultPosition(primary, this.width, this.height, MARGIN)
    const b = { x: pos.x, y: pos.y, width: this.width, height: this.height }
    return fitToScreens(b, workAreas(), primary, MARGIN)
  }

  private refit(): void {
    if (this.win.isDestroyed()) return
    const primary = screen.getPrimaryDisplay().workArea
    this.win.setBounds(fitToScreens(this.win.getBounds(), workAreas(), primary, MARGIN))
  }

  send(channel: string, payload?: unknown): void {
    if (!this.win.isDestroyed()) this.win.webContents.send(channel, payload)
  }

  show(): void {
    if (!this.win.isDestroyed() && !this.win.isVisible()) this.win.showInactive()
  }
  hide(): void {
    if (!this.win.isDestroyed() && this.win.isVisible()) this.win.hide()
  }
  isVisible(): boolean {
    return !this.win.isDestroyed() && this.win.isVisible()
  }

  /** 展开时接收鼠标；收起且开了“穿透”时，点击穿过浮窗，鼠标移动仍会转发给页面以便悬停展开 */
  private applyInteractivity(): void {
    const ignore = this.clickThrough && !this.expanded
    if (ignore === this.ignoring) return
    this.ignoring = ignore
    this.win.setIgnoreMouseEvents(ignore, ignore ? { forward: true } : undefined)
  }

  setExpanded(expanded: boolean): void {
    this.expanded = expanded
    this.applyInteractivity()
  }

  setClickThrough(on: boolean): void {
    this.clickThrough = on
    this.applyInteractivity()
  }

  /** 渲染端量出内容高度后调用 */
  setContentHeight(h: number): void {
    const height = clamp(Math.ceil(h), this.scaled(MIN_H), this.scaled(MAX_H))
    if (!this.expanded) this.collapsedHeight = height
    if (height === this.height || this.win.isDestroyed()) return
    this.height = height
    const b = this.win.getBounds()
    const area = screen.getDisplayMatching(b).workArea
    this.win.setBounds(resizedBounds({ ...b, width: this.width }, height, area))
  }

  /**
   * 设置里改了大小：宽度、高度按比例换算，窗口朝屏幕中间长，并把新位置存下来。
   * 精确的高度稍后由渲染端按缩放后的内容量出来再报一次。
   */
  setScale(scale: number): void {
    if (scale === this.scale) return
    const ratio = scale / this.scale
    this.scale = scale
    this.height = Math.round(this.height * ratio)
    this.collapsedHeight = Math.round(this.collapsedHeight * ratio)
    if (this.win.isDestroyed()) return
    const b = this.win.getBounds()
    const area = screen.getDisplayMatching(b).workArea
    this.win.setBounds(rescaledBounds(b, this.width, this.height, area))
    this.onMoved(this.collapsedPosition())
  }

  dragStart(sx: number, sy: number): void {
    const b = this.win.getBounds()
    this.drag = { dx: sx - b.x, dy: sy - b.y }
  }

  dragMove(sx: number, sy: number): void {
    if (!this.drag || this.win.isDestroyed()) return
    this.win.setBounds({
      x: Math.round(sx - this.drag.dx),
      y: Math.round(sy - this.drag.dy),
      width: this.width,
      height: this.height
    })
  }

  /** 松手时把窗口夹回离它最近的那块屏幕，防止拖到屏幕外找不回来 */
  dragEnd(): void {
    if (!this.drag) return
    this.drag = null
    const b = this.win.getBounds()
    const near = screen.getDisplayNearestPoint({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
    this.win.setBounds(clampInto(b, near.workArea))
    this.onMoved(this.collapsedPosition())
  }

  /** 要保存的位置：折算成“收起状态”下的左上角，下次启动不会错位 */
  collapsedPosition(): { x: number; y: number } {
    const b = this.win.getBounds()
    const area = screen.getDisplayMatching(b).workArea
    return collapsedTopLeft(b, this.collapsedHeight, area)
  }

  resetPosition(): { x: number; y: number } {
    const primary = screen.getPrimaryDisplay().workArea
    const pos = defaultPosition(primary, this.width, this.height, MARGIN)
    this.win.setBounds({ ...pos, width: this.width, height: this.height })
    return this.collapsedPosition()
  }

  destroy(): void {
    if (!this.win.isDestroyed()) this.win.destroy()
  }
}
