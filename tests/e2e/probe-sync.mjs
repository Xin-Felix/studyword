// 首次同步：浮窗什么时候开始出词、同步进度、今日列表、例句补全
import { mkdirSync, writeFileSync } from 'node:fs'
import { connect, floatState, pageOf, sleep, waitFor, SHOTS } from './lib.mjs'

mkdirSync(SHOTS, { recursive: true })
const browser = await connect()
const float = await pageOf(browser, 'float.html')
const t0 = Date.now()
const sec = () => ((Date.now() - t0) / 1000).toFixed(1)

const first = await waitFor(async () => {
  const s = await floatState(float)
  return s.view === 'word' ? s : null
}, '浮窗出现第一个单词', 60000, 200)
console.log(`[${sec()}s] 第一个词出现: ${first.word.word}（浮窗此时 view=${first.view}）`)
await sleep(500)
writeFileSync(`${SHOTS}/first-word.png`, await (await float.$('.card')).screenshot({ omitBackground: true }))

await float.evaluate(() => window.api.float.openSettings())
const settings = await pageOf(browser, 'settings.html')
let lastLine = ''
const done = await waitFor(async () => {
  const s = await settings.evaluate(() => window.api.settings.getSync())
  const line = `phase=${s.phase} book=${s.done}/${s.total} extras=${s.extrasDone}/${s.extrasTotal} lastBook=${s.lastBookSync > 0} lastToday=${s.lastTodaySync > 0} err=${s.error ?? '-'}`
  if (line !== lastLine && (s.phase !== 'extras' || s.extrasDone % 200 < 50)) { console.log(`[${sec()}s] ${line}`); lastLine = line }
  if (s.error) throw new Error('同步报错：' + s.error)
  return s.lastBookSync > 0 && s.lastTodaySync > 0 && s.extrasDone >= 1000 ? s : null
}, '整本词表、今日列表、今日词的例句都同步完成', 300000, 1000)
console.log(`[${sec()}s] 完成:`, JSON.stringify({ lastBook: done.lastBookSync > 0, lastToday: done.lastTodaySync > 0, extrasDone: done.extrasDone, extrasTotal: done.extrasTotal }))
const stats = await settings.evaluate(() => window.api.settings.getStats())
console.log('stats:', JSON.stringify(stats))
await browser.disconnect()
