import { join } from 'node:path'
import type { BrowserWindow } from 'electron'
import { app } from 'electron'

/** 开发时走 Vite 开发服务器（带热更新），打包后读本地文件 */
export function loadPage(win: BrowserWindow, page: 'float' | 'settings'): void {
  const dev = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && dev) void win.loadURL(`${dev}/${page}.html`)
  else void win.loadFile(join(__dirname, `../renderer/${page}.html`))
}

export const preloadPath = (): string => join(__dirname, '../preload/index.js')

/** 打包后的资源放在 Resources 目录，开发时在项目的 resources 目录 */
export const resourcePath = (name: string): string =>
  app.isPackaged ? join(process.resourcesPath, name) : join(app.getAppPath(), 'resources', name)
