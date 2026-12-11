// 拖动：用精确坐标驱动主进程的拖动接口，核对窗口位移、展开状态下的位置折算、重置位置
import { readFileSync } from 'node:fs'
import { connect, osWindows, pageOf, settingsPage, sleep, waitFor } from './lib.mjs'

const DATA = process.env.STUDYWORD_USER_DATA || '/private/tmp/studyword-userdata'
const browser = await connect()
const float = await pageOf(browser, 'float.html')
const settings = await settingsPage(browser)
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const win = () => osWindows().find((w) => w.bounds.Width === 400).bounds
const saved = () => JSON.parse(readFileSync(`${DATA}/settings.json`, 'utf8')).position
const drag = async (from, to) => {
  await float.evaluate(([a, b]) => { window.api.float.dragStart(a[0], a[1]); window.api.float.dragMove(b[0], b[1]); window.api.float.dragEnd() }, [from, to])
  await sleep(500)
}

// 先让窗口回到收起状态、位置重置到右下角
await float.mouse.move(700, 600)
await settings.evaluate(() => window.api.settings.resetPosition())
await waitFor(async () => (await float.evaluate(() => window.api.float.getState())).expanded === false, '收起', 5000)
await sleep(500)
const home = win()
console.log('home:', JSON.stringify(home), 'saved:', JSON.stringify(saved()))

await drag([1200, 870], [1100, 800])
const moved = win()
ok(moved.X === home.X - 100 && moved.Y === home.Y - 70, `拖动 (-100,-70)：窗口 (${home.X},${home.Y}) → (${moved.X},${moved.Y})`)
ok(JSON.stringify(saved()) === JSON.stringify({ x: moved.X, y: moved.Y }), `松手后保存了新位置 ${JSON.stringify(saved())}`)
ok(moved.Width === 400 && moved.Height === home.Height, '拖动不改变窗口大小')

// 展开状态下拖动：保存的是“收起时”的位置，下次启动不会错位
await float.mouse.move(200, 20)
await waitFor(async () => (await float.evaluate(() => window.api.float.getState())).expanded, '展开', 5000)
await sleep(700)
const exp = win()
await drag([1100, 700], [1050, 650])
const expMoved = win()
ok(expMoved.X === exp.X - 50 && expMoved.Y === exp.Y - 50, `展开状态拖动 (-50,-50)：(${exp.X},${exp.Y}) → (${expMoved.X},${expMoved.Y})`)
const s = saved()
console.log('expanded window:', JSON.stringify(expMoved), 'saved:', JSON.stringify(s))
ok(s.x === expMoved.X && s.y === expMoved.Y + expMoved.Height - 56, '展开状态下保存的是折算后的收起位置（下边缘固定，按 56 高度反推）')

// 越界拖动：窗口被夹回屏幕内，不会丢到屏幕外
await float.mouse.move(700, 600)
await sleep(700)
await drag([100, 100], [-3000, -3000])
const far = win()
console.log('dragged far away:', JSON.stringify(far))
// 两块屏幕的可用区域：主屏 (0,56)-(1512,948)，副屏 (-1280,122)-(0,842)
const inside = (a) => far.X >= a[0] && far.Y >= a[1] && far.X + far.Width <= a[2] && far.Y + far.Height <= a[3]
ok(inside([0, 56, 1512, 948]) || inside([-1280, 122, 0, 842]), '拖到很远的地方松手后，窗口整个落在某块屏幕的可用区域内')

await settings.evaluate(() => window.api.settings.resetPosition())
await sleep(500)
const back = win()
ok(back.X === home.X && back.Y === home.Y, `重置位置后回到右下角 (${back.X},${back.Y})`)
await browser.disconnect()
