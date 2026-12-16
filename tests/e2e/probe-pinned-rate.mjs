// 固定展开之后点“认识/模糊/不认识”：评分照常记、换成下一个词，但卡片仍然固定、保持展开，不收成小条。
// 没固定时的老行为不变：评完收起，鼠标离开再进来才重新展开。
// 自己起一个应用实例：临时数据目录、自编的词、登录已过期（所以完全不联网），不碰你的账号和正在用的那份。
import { connect, floatState, pageOf, seedOfflineWords, sleep, startInstance, waitFor } from './lib.mjs'
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
// visible:true 是为了让页面按真实尺寸排版；卡片会短暂出现在屏幕右下角，测完就退出
const app = startInstance({ settings: { visible: true, intervalSec: 600, pool: 'book', pauseOnIdle: false, hideOnMedia: false }, seed: seedOfflineWords, pagePort: 9535, inspectPort: 9536 })
try {
  const browser = await waitFor(async () => { try { return await connect(9535) } catch { return null } }, '页面调试端口可连', 30000, 500)
  const float = await pageOf(browser, 'float.html')
  const st = () => floatState(float)
  const click = (label) => float.evaluate((l) => { const b = [...document.querySelectorAll('.card button')].find((x) => x.textContent.trim().startsWith(l)); if (!b) throw new Error(`没有按钮 ${l}`); b.click() }, label)
  const hasExpandedUi = () => float.evaluate(() => !!document.querySelector('.card .expanded'))
  await waitFor(async () => (await st()).view === 'word', '浮窗出词', 20000)
  const first = await st()
  ok(first.word && !first.expanded && first.update === null, `起始：收起，没有新版本提示，当前词 ${first.word.word}`)
  // 展开并固定
  await float.mouse.move(200, 20)
  await waitFor(async () => (await st()).expanded, '悬停展开', 5000)
  await click('固定')
  await waitFor(async () => (await st()).pinned, '点“固定”后已固定', 5000)
  ok(true, '点了“固定”，状态是已固定')
  // 固定着评分
  const before = await st()
  await click('认识')
  const after = await waitFor(async () => { const s = await st(); return s.seq > before.seq ? s : null }, '评分后换词', 5000)
  await sleep(600)
  const settled = await st()
  ok(after.word.id !== before.word.id, `评分后换成了下一个词：${before.word.word} → ${after.word.word}`)
  ok(settled.pinned === true && settled.expanded === true, `固定着评分：仍然固定、保持展开（pinned=${settled.pinned}, expanded=${settled.expanded}）`)
  ok(await hasExpandedUi(), '界面上还是展开的大卡片，没有变回小条')
  ok(settled.lastRating === 'known', '评分反馈是“认识”')
  // 连评两次也一样
  await click('模糊')
  await waitFor(async () => (await st()).seq > settled.seq, '第二次评分后换词', 5000)
  await sleep(400)
  ok((await st()).pinned && (await st()).expanded && (await hasExpandedUi()), '连着评第二次，还是固定展开')
  // 取消固定：鼠标还在卡片上，应该继续展开；鼠标移开后才收起
  await click('已固定')
  await waitFor(async () => !(await st()).pinned, '取消固定', 5000)
  ok((await st()).expanded === true, '取消固定后鼠标还在卡片上，仍然展开')
  await float.mouse.move(700, 650)
  await waitFor(async () => !(await st()).expanded, '鼠标移开后收起', 5000)
  ok(true, '鼠标移开后收起')
  // 没固定时评分：老行为，评完收起，鼠标离开再进来才展开
  await float.mouse.move(200, 20)
  await waitFor(async () => (await st()).expanded, '再次悬停展开', 5000)
  const b2 = await st()
  await click('不认识')
  await waitFor(async () => (await st()).seq > b2.seq, '没固定时评分后换词', 5000)
  await sleep(500)
  const s2 = await st()
  ok(s2.expanded === false && s2.pinned === false, `没固定时评分：收成小条，和以前一样（expanded=${s2.expanded}）`)
  await browser.disconnect()
} catch (e) {
  ok(false, `脚本出错：${e.message}`)
} finally {
  app.stop()
}
