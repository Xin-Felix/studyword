import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

import { tmpdir } from 'node:os'

/** 真实登录用的 token，从环境变量读，不写进仓库 */
export function realToken() {
  const t = process.env.SHANBAY_AUTH_TOKEN
  if (!t) throw new Error('需要环境变量 SHANBAY_AUTH_TOKEN（auth_token 的值）')
  return t
}

/** 截图输出目录，默认放在系统临时目录 */
export const SHOTS = process.env.STUDYWORD_SHOTS || join(tmpdir(), 'studyword-shots')

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const here = dirname(fileURLToPath(import.meta.url))

export const connect = (port = Number(process.env.PORT || 9333)) =>
  puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null })

/** 等某个页面出现（按 URL 里的文件名匹配），比如 'float.html' */
export async function pageOf(browser, name, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    const p = (await browser.pages()).find((x) => x.url().includes(name))
    if (p) return p
    await sleep(200)
  }
  throw new Error(`没有找到页面 ${name}`)
}

/** 浮窗页当前的显示状态（从主进程拉取） */
export const floatState = (page) => page.evaluate(() => window.api.float.getState())

/** 系统层面看到的本应用窗口（层级、位置、透明度） */
export function osWindows() {
  const out = execFileSync('osascript', ['-l', 'JavaScript', join(here, 'windows.js')], { encoding: 'utf8' })
  return JSON.parse(out.trim())
}

export async function waitFor(fn, what, timeoutMs = 20000, step = 250) {
  const end = Date.now() + timeoutMs
  let last
  while (Date.now() < end) {
    last = await fn()
    if (last) return last
    await sleep(step)
  }
  throw new Error(`等待超时：${what}`)
}

/** 设置页的接口只允许设置页自己调用；没开就先从浮窗打开，再返回设置页 */
export async function settingsPage(browser) {
  if (!(await browser.pages()).some((p) => p.url().includes('settings.html'))) {
    const float = await pageOf(browser, 'float.html')
    await float.evaluate(() => window.api.float.openSettings())
  }
  const page = await pageOf(browser, 'settings.html')
  // 测试前把会影响观察的设置恢复成确定值（人手动点过设置页的话，状态会不一样）
  await page.evaluate(() => window.api.settings.setSettings({ visible: true, openAtLogin: false, mode: 'browse', pool: 'today', clickThrough: false, hideOnMedia: false, pauseOnIdle: false, intervalSec: 180 }))
  return page
}
