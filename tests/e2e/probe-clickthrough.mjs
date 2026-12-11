// “收起时鼠标穿透”开启后：悬停仍能展开、展开后评分仍能点、收起后重新穿透。
// 说明：点击是否真的穿透到下面的窗口，是 Electron/系统的行为，需要真实鼠标，这里只验证我们这一侧的逻辑。
import { connect, floatState, pageOf, settingsPage, sleep, waitFor } from './lib.mjs'

const browser = await connect()
const float = await pageOf(browser, 'float.html')
const settings = await settingsPage(browser)
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const st = () => floatState(float)

await settings.evaluate(() => window.api.settings.setSettings({ clickThrough: true }))
await float.mouse.move(700, 600)
await waitFor(async () => !(await st()).expanded, '先收起', 5000)
await sleep(400)

await float.mouse.move(200, 20)
await waitFor(async () => (await st()).expanded, '穿透模式下悬停仍会展开', 5000)
ok(true, '穿透模式下，鼠标停在卡片上仍会展开')
await sleep(500)
const seq = (await st()).seq
await float.click('.actions .btn.known')
const s = await waitFor(async () => { const x = await st(); return x.seq > seq ? x : null }, '评分生效', 5000)
ok(s.lastRating === 'known' && !s.expanded, '展开后评分按钮可点，评完收起')
await float.mouse.move(700, 600)
await sleep(600)
ok(!(await st()).expanded, '鼠标移开后保持收起')
await settings.evaluate(() => window.api.settings.setSettings({ clickThrough: false }))
await browser.disconnect()
