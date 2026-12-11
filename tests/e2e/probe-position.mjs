// 控制变量：每做一个动作，就读一次浮窗在系统里的真实位置，找出是哪一步让窗口动了
import { readFileSync } from 'node:fs'
import { connect, osWindows, pageOf, sleep } from './lib.mjs'

const DATA = process.env.STUDYWORD_USER_DATA || '/private/tmp/studyword-userdata'
const browser = await connect()
const float = await pageOf(browser, 'float.html')
const pos = (label) => {
  const w = osWindows().find((x) => x.bounds.Width === 400)
  const saved = (() => { try { return JSON.parse(readFileSync(`${DATA}/settings.json`, 'utf8')).position } catch { return 'no-file' } })()
  console.log(label.padEnd(34), `os=(${w.bounds.X},${w.bounds.Y}) ${w.bounds.Width}x${w.bounds.Height}`, 'saved=', JSON.stringify(saved))
}
await sleep(1500)
pos('1 刚启动')
await float.evaluate(() => window.api.float.openSettings())
await sleep(1500)
pos('2 打开设置窗口后')
const card = await float.$('.card')
await card.screenshot()
await sleep(500)
pos('3 元素截图后')
await float.mouse.move(200, 20)
await sleep(1200)
pos('4 鼠标移入（展开）后')
await float.mouse.move(700, 600)
await sleep(1200)
pos('5 鼠标移出（收起）后')
await float.mouse.click(200, 20)
await sleep(800)
pos('6 点击卡片后')
await float.mouse.click(200, 20)
await sleep(800)
pos('7 再点一次后')
await browser.disconnect()
