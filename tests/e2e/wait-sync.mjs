// 等同步全部结束（整本、今日、例句），只在阶段变化和每 20 秒打印一次
import { connect, pageOf, sleep } from './lib.mjs'

const browser = await connect()
const float = await pageOf(browser, 'float.html')
// 设置类接口只允许设置页调用（主进程会校验来源），没有就先打开
if (!(await browser.pages()).some((p) => p.url().includes('settings.html'))) await float.evaluate(() => window.api.float.openSettings())
const page = await pageOf(browser, 'settings.html')
const t0 = Date.now()
const sec = () => ((Date.now() - t0) / 1000).toFixed(0)
let lastPhase = ''
let lastPrint = 0
for (;;) {
  const s = await page.evaluate(() => window.api.settings.getSync())
  const now = Date.now()
  if (s.phase !== lastPhase || now - lastPrint > 20000) {
    console.log(`[${sec()}s] phase=${s.phase} book=${s.done}/${s.total} extras=${s.extrasDone}/${s.extrasTotal} err=${s.error ?? '-'}`)
    lastPhase = s.phase
    lastPrint = now
  }
  if (s.error) { console.log('同步报错：', s.error); break }
  if (s.phase === 'idle' && s.lastBookSync > 0 && s.lastTodaySync > 0 && s.extrasTotal > 0) { console.log(`[${sec()}s] 全部完成 extras=${s.extrasDone}/${s.extrasTotal}`); break }
  if (now - t0 > 600000) { console.log('超时'); break }
  await sleep(1000)
}
const stats = await page.evaluate(() => window.api.settings.getStats())
console.log('stats:', JSON.stringify(stats))
await browser.disconnect()
