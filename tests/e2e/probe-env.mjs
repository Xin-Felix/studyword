// 环境感知：看视频/演示时隐藏浮窗、用户暂停。
// “阻止屏幕休眠”用 caffeinate -d 制造，和浏览器播视频、Keynote 演示时系统里的状态一致。
import { spawn } from 'node:child_process'
import { connect, floatState, osWindows, pageOf, settingsPage, sleep, waitFor } from './lib.mjs'

const browser = await connect()
const float = await pageOf(browser, 'float.html')
const settings = await settingsPage(browser)
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const st = () => floatState(float)
const set = (p) => settings.evaluate((x) => window.api.settings.setSettings(x), p)
const onScreen = () => osWindows().some((w) => w.bounds.Width === 400)

await set({ hideOnMedia: true, visible: true, intervalSec: 180 })
await sleep(500)
ok(onScreen(), '基线：浮窗在屏幕上')

// —— 看视频 / 演示 ——
const caf = spawn('caffeinate', ['-d', '-t', '120'], { stdio: 'ignore' })
const t0 = Date.now()
await waitFor(() => !onScreen(), '检测到阻止休眠后隐藏浮窗', 20000, 500)
ok(true, `开始“阻止屏幕休眠”后 ${((Date.now() - t0) / 1000).toFixed(1)} 秒，浮窗自动隐藏`)
ok((await st()).paused.includes('media'), '轮播同时暂停（paused 含 media）')

caf.kill()
const t1 = Date.now()
await waitFor(() => onScreen(), '结束后重新显示', 20000, 500)
ok(true, `阻止休眠结束后 ${((Date.now() - t1) / 1000).toFixed(1)} 秒，浮窗重新出现`)
ok(!(await st()).paused.includes('media'), '轮播恢复')

// —— 关掉“看视频时隐藏”则不隐藏 ——
await set({ hideOnMedia: false })
const caf2 = spawn('caffeinate', ['-d', '-t', '60'], { stdio: 'ignore' })
await sleep(11000)
ok(onScreen(), '关掉“看视频时隐藏”后，即使有阻止休眠也保持显示')
caf2.kill()

// —— 用户手动显示/隐藏、暂停 ——
await set({ visible: false })
await sleep(400)
ok(!onScreen(), '设置里关掉“显示浮窗”后隐藏')
await set({ visible: true })
await sleep(400)
ok(onScreen(), '重新打开后显示')
await float.evaluate(() => 0)
await browser.disconnect()
