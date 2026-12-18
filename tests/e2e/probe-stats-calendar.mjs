// 设置页“统计”里的月历：翻页按月份切换、不能翻到未来；格子的提示框显示当天的明细；
// 今天那一格跟着主进程每 3 秒推的最新数据走（不用等按月取数据的接口重新拉一次）。
// 自己起一个应用实例：临时数据目录、自编的词、登录已过期（不联网），不碰你的账号和正在用的那份。
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { connect, pageOf, seedOfflineWords, startInstance, waitFor } from './lib.mjs'
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }

const now = new Date()
const p = (n) => String(n).padStart(2, '0')
const monthPrefix = `${now.getFullYear()}-${p(now.getMonth() + 1)}-`
// “前天”这个数字，同一个月才拿来测“按月取数据”那条路径；月初几天没有更早的日子，跳过那几项检查
const pastDay = now.getDate() - 2
const pastDate = pastDay >= 1 ? `${monthPrefix}${p(pastDay)}` : null
const seedStats = (dir) => {
  seedOfflineWords(dir)
  const stats = pastDate ? { [pastDate]: { shown: 9, known: 5, vague: 1, unknown: 3, easy: 0 } } : {}
  writeFileSync(join(dir, 'progress.json'), JSON.stringify({ version: 1, items: {}, today: null, stats }))
}
const app = startInstance({ settings: { visible: true, intervalSec: 600, pool: 'book', pauseOnIdle: false, hideOnMedia: false }, seed: seedStats, pagePort: 9541, inspectPort: 9542 })
try {
  const browser = await waitFor(async () => { try { return await connect(9541) } catch { return null } }, '页面调试端口可连', 30000, 500)
  const float = await pageOf(browser, 'float.html')
  // 不用 settingsPage()：它会把 pool 重置成 'today'，和这里特意 seed 的 'book' 冲突，浮窗会没词可评分
  await float.evaluate(() => window.api.float.openSettings())
  const page = await pageOf(browser, 'settings.html')
  await page.evaluate(() => document.querySelector('.tab:nth-child(6)').click())
  await waitFor(async () => page.evaluate(() => document.querySelector('#panel-stats .cal-month') !== null), '统计页的月历出现', 10000)

  const read = () => page.evaluate(() => ({
    month: document.querySelector('.cal-month').textContent.trim(),
    nextDisabled: document.querySelectorAll('.cal-head button')[1].disabled,
    overflow: document.querySelector('.panels').scrollHeight - document.querySelector('.panels').clientHeight,
    cells: [...document.querySelectorAll('.cal-cell')].map((c) => ({
      day: c.querySelector('.cal-day').textContent.trim(),
      out: c.classList.contains('out'),
      today: c.classList.contains('today'),
      tip: c.querySelector('.cal-tip').textContent.trim()
    }))
  }))
  // 提示框的文字一直在 DOM 里（CSS :hover 只是把透明度切成 1），不用真的悬浮鼠标也能读到内容
  let v = await read()
  ok(v.nextDisabled === true, `停在当前月，“下个月”按钮禁用：${v.nextDisabled}`)
  ok(v.cells.filter((c) => c.today).length === 1, '恰好一格标了“今天”')

  if (pastDate) {
    const cell = v.cells.find((c) => !c.out && Number(c.day) === pastDay)
    ok(cell?.tip === '看了 9 个 · 认识 5 · 模糊 1 · 不认识 3', `预先写好的那天，提示框明细对：${cell?.tip}`)
  } else {
    ok(true, '今天是本月第 1-2 天，跳过“本月更早的日子”这一项检查')
  }
  const noDataCell = v.cells.find((c) => !c.out && !c.today && Number(c.day) !== pastDay)
  ok(noDataCell?.tip === '看了 0 个 · 认识 0 · 模糊 0 · 不认识 0', `没数据的那天，提示框是全 0：${noDataCell?.tip}`)

  // 翻页：上个月 → 下个月按钮解禁 → 点回当前月
  const thisMonth = v.month
  await page.evaluate(() => document.querySelectorAll('.cal-head button')[0].click())
  await waitFor(async () => (await read()).month !== thisMonth, '点“上个月”后月份变了', 5000)
  ok((await read()).nextDisabled === false, '翻到上个月后，“下个月”按钮解禁')
  await page.evaluate(() => document.querySelectorAll('.cal-head button')[1].click())
  await waitFor(async () => (await read()).month === thisMonth, '点“下个月”翻回当前月', 5000)
  ok(true, `翻回了 ${thisMonth}`)

  // 月历是 5 周还是 6 周取决于那个月 1 号是星期几，不同月份的网格高度不一样；
  // 只测当前月份不够，专门翻到一个 6 周的月份看页面会不会跟着变高、滚起来
  // （这正是 CSS 第一版踩过的坑：当月 5 周不溢出，翻到 6 周的月份却溢出了 4px）
  const rowsOf = (y, m) => {
    const leading = (new Date(y, m - 1, 1).getDay() + 6) % 7
    const daysInMonth = new Date(y, m, 0).getDate()
    return Math.ceil((leading + daysInMonth) / 7)
  }
  let steps = 0
  let y = now.getFullYear()
  let m = now.getMonth() + 1
  while (rowsOf(y, m) !== 6 && steps < 12) {
    steps++
    m--
    if (m < 1) { m = 12; y-- }
  }
  if (rowsOf(y, m) === 6) {
    for (let i = 0; i < steps; i++) await page.evaluate(() => document.querySelectorAll('.cal-head button')[0].click())
    await waitFor(async () => (await read()).month === `${y} 年 ${m} 月`, `翻到 6 周的月份 ${y} 年 ${m} 月`, 5000)
    const v6 = await read()
    ok(v6.cells.length === 42, `这个月确实是 6 周（42 格）：${v6.cells.length}`)
    ok(v6.overflow <= 0, `6 周的月份一样不用往下滑（多出 ${v6.overflow}px）`)
    for (let i = 0; i < steps; i++) await page.evaluate(() => document.querySelectorAll('.cal-head button')[1].click())
    await waitFor(async () => (await read()).month === thisMonth, '翻回当前月', 5000)
  } else {
    ok(true, '往前翻了 12 个月都没找到 6 周的月份（理论上不会发生），跳过这一项')
  }

  // 评一次分，不碰月历，看“今天”那一格会不会跟着 3 秒轮询的 stats.today 一起更新。
  // float.rate() 走 ipcRenderer.send，不等主进程处理完；用 seq 变化确认评分真的处理完了再去看月历，
  // 不然偶尔会在“词刚出来、还没评分”那一瞬间就满足了条件，测的其实不是评分这件事本身
  const beforeRate = await waitFor(async () => { const s = await float.evaluate(() => window.api.float.getState()); return s.view === 'word' ? s : null }, '浮窗出词', 20000)
  await float.evaluate(() => window.api.float.rate('known'))
  await waitFor(async () => (await float.evaluate(() => window.api.float.getState())).seq > beforeRate.seq, '评分后换词，确认 rate() 真的处理完了', 5000)
  const updated = await waitFor(async () => {
    const cells = await read()
    const tip = cells.cells.find((c) => c.today)?.tip ?? ''
    return tip.includes('认识 1') ? tip : null
  }, '评分后“今天”格子的提示框自己更新：认识数变成 1（走 3 秒轮询，不用手动刷新月历）', 6000, 500)
  ok(true, `今天的格子已经反映最新评分：${updated}`)

  await browser.disconnect()
} catch (e) {
  ok(false, `脚本出错：${e.message}`)
} finally {
  app.stop()
}
