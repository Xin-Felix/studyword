import { app, net, shell } from 'electron'
import type { UpdateStatus } from '../../shared/state'
import { headlessForE2E } from '../e2e'
import { UpdateService } from './service'

/**
 * 把检查更新接到 Electron 上：版本号取应用自己的，请求走 Electron 的网络层（和系统代理设置一致，
 * 在需要代理才能上 GitHub 的网络里也能用）。
 * 开发时可以用环境变量 STUDYWORD_UPDATE_URL 换成本地的假接口；打包后不生效。
 */
export function createUpdateService(deps: { enabled: () => boolean; onStatus: (s: UpdateStatus) => void }): UpdateService {
  const apiUrl = !app.isPackaged ? process.env.STUDYWORD_UPDATE_URL || undefined : undefined
  // 端到端测试默认不联网：没指定假接口时，自动检查不跑（设置页的“检查更新”按钮不受影响）
  const quiet = headlessForE2E() && !apiUrl
  return new UpdateService({
    currentVersion: app.getVersion(),
    fetch: (url, init) => net.fetch(url, init),
    apiUrl,
    platform: { os: process.platform, arch: process.arch },
    enabled: () => !quiet && deps.enabled(),
    onStatus: deps.onStatus,
    log: (msg, e) => console.warn(`[update] ${msg}`, e)
  })
}

/** 用系统默认浏览器打开。调用前网址已经在主进程里查表、校验过 */
export function openExternal(url: string): Promise<void> {
  // 端到端测试不真的去开浏览器，只在日志里留一行，测试脚本从日志里核对打开的是哪个网址
  if (headlessForE2E()) {
    console.log(`[e2e] open-external ${url}`)
    return Promise.resolve()
  }
  return shell.openExternal(url)
}
