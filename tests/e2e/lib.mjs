import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, openSync, writeFileSync } from 'node:fs'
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
/**
 * 自己起一个应用实例：临时数据目录、E2E 模式、开着页面调试端口和主进程调试端口。
 * 不需要登录，也不碰正在用的那份。settings 是预先写进数据目录的设置（默认把浮窗设成不显示，
 * 测试时不在屏幕角落冒出一张卡片）。env 里的 STUDYWORD_UPDATE_URL 之类会原样带给应用。
 */
export function startInstance({ settings = { visible: false }, seed, env = {}, pagePort = 9533, inspectPort = 9534, appDir = join(here, '../..') } = {}) {
  const data = mkdtempSync(join(tmpdir(), 'sw-e2e-'))
  writeFileSync(join(data, 'settings.json'), JSON.stringify(settings))
  seed?.(data)
  const logFile = `${data}.log`
  const bin = join(appDir, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron')
  const child = spawn(bin, ['.', `--remote-debugging-port=${pagePort}`, `--inspect=${inspectPort}`], {
    cwd: appDir,
    stdio: ['ignore', openSync(logFile, 'a'), openSync(logFile, 'a')],
    env: { ...process.env, STUDYWORD_E2E: '1', STUDYWORD_USER_DATA: data, ...env }
  })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  /** 在主进程里执行一段表达式（Node 调试协议），返回它的值；连接中途断开（比如应用退出了）返回 undefined */
  async function mainEval(expression) {
    const targets = await (await fetch(`http://127.0.0.1:${inspectPort}/json`)).json()
    const ws = new WebSocket(targets[0].webSocketDebuggerUrl)
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }) })
    return new Promise((resolve, reject) => {
      ws.addEventListener('close', () => resolve(undefined), { once: true })
      ws.addEventListener('message', (m) => {
        ws.close()
        const r = JSON.parse(m.data).result
        r.exceptionDetails ? reject(new Error(r.exceptionDetails.exception?.description ?? 'eval 出错')) : resolve(r.result.value)
      }, { once: true })
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
    })
  }
  const stop = () => { if (child.exitCode === null) child.kill('SIGKILL') }
  return { child, data, logFile, exited, mainEval, stop, pagePort }
}
/**
 * 往数据目录里预置“有几个自编的词、登录已过期”的状态：浮窗照常出词（本地有词库就继续学），
 * 同时因为登录已过期，应用不会联网同步。假 token 只是格式像 JWT、exp 在过去，没有任何真实凭据。
 * 用法：startInstance({ seed: seedOfflineWords })
 */
export function seedOfflineWords(dir) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  writeFileSync(join(dir, 'secrets.bin'), `raw1:${b64({ alg: 'none' })}.${b64({ exp: 1_600_000_000 })}.${b64({ sig: 'fake-for-e2e' })}`)
  const word = (id) => ({
    id, word: id, ipaUs: '', ipaUk: '', audioUs: '', audioUk: '', familiarity: 3, unit: '',
    senses: [{ pos: 'n.', cn: `自编释义 ${id}`, en: '' }],
    examples: [{ kind: 'normal', en: `This is an invented example for ${id}.`, cn: '自编例句。' }]
  })
  const ids = ['alpha', 'bravo', 'charlie', 'delta', 'echo']
  const words = Object.fromEntries(ids.map((id) => [id, word(id)]))
  writeFileSync(join(dir, 'words.json'), JSON.stringify({
    version: 2, current: 'demo',
    books: { demo: { book: { id: 'demo', name: '自编示例', dictionaryId: 'demo', total: ids.length }, syncedAt: Date.now(), words } }
  }))
}
