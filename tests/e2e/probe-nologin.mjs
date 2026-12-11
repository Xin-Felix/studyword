// 未登录状态：浮窗应显示“请登录”，且是置顶的无边框小窗
import { writeFileSync, mkdirSync } from 'node:fs'
import { connect, floatState, osWindows, pageOf, waitFor, SHOTS } from './lib.mjs'

mkdirSync(SHOTS, { recursive: true })
const browser = await connect()
const page = await pageOf(browser, 'float.html')

const s = await waitFor(async () => {
  const st = await floatState(page)
  return st.view === 'login' ? st : null
}, '浮窗进入登录提示')
console.log('state:', JSON.stringify({ view: s.view, message: s.message, word: s.word }))

await new Promise((r) => setTimeout(r, 600))
const card = await page.$('.card')
const box = await card.boundingBox()
console.log('card box:', JSON.stringify(box))
writeFileSync(`${SHOTS}/nologin.png`, await card.screenshot({ omitBackground: true }))
console.log('os windows:', JSON.stringify(osWindows()))
console.log('pages:', (await browser.pages()).map((p) => p.url().split('/').pop()).join(', '))
await browser.disconnect()
