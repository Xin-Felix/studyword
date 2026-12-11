// 单实例：再次启动应用时，不会多开一个，而是让已在运行的那个打开设置窗口。
// 用开发版 + 临时数据目录 + 无头测试模式，不会弹窗打扰。
import { execFileSync, spawnSync } from 'node:child_process'
import { connect, osWindows, pageOf, sleep, waitFor } from './lib.mjs'

const ELECTRON = 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const count = () => Number(execFileSync('bash', ['-c', "ps -ax -o command | grep -c '[E]lectron . --remote-debugging-port=9333' || true"], { encoding: 'utf8' }).trim())

const browser = await connect()
const float = await pageOf(browser, 'float.html')
ok(!(await browser.pages()).some((p) => p.url().includes('settings.html')), '基线：设置窗口没开')
const before = count()

const t0 = Date.now()
const r = spawnSync(ELECTRON, ['.'], { env: { ...process.env, STUDYWORD_USER_DATA: process.env.STUDYWORD_USER_DATA, STUDYWORD_E2E: '1' }, timeout: 20000, encoding: 'utf8' })
const took = Date.now() - t0
ok(r.status === 0 && took < 8000, `第二个实例很快自己退出了（退出码 ${r.status}，用时 ${(took / 1000).toFixed(1)} 秒）`)
await waitFor(async () => (await browser.pages()).some((p) => p.url().includes('settings.html')), '已运行的实例打开了设置窗口', 8000)
ok(true, '已运行的那个实例响应了第二次启动，打开了设置窗口')
ok(count() === before, `进程数没有增加（${before} → ${count()}）`)
ok(osWindows().filter((w) => w.bounds.Width === 400).length === 1, '浮窗仍然只有一个')
await browser.disconnect()
