// 浮窗交互：悬停展开、评分、固定展开、换例句、发音（拦截 play，不出声）
import { mkdirSync, writeFileSync } from 'node:fs'
import { connect, floatState, osWindows, pageOf, settingsPage, sleep, waitFor, SHOTS } from './lib.mjs'

mkdirSync(SHOTS, { recursive: true })
const browser = await connect()
const float = await pageOf(browser, 'float.html')
const settings = await settingsPage(browser)
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) process.exitCode = 1 }
const shot = async (name) => writeFileSync(`${SHOTS}/${name}.png`, await (await float.$('.card')).screenshot({ omitBackground: true }))
const os = () => osWindows().find((w) => w.bounds.Width === 400)
const st = () => floatState(float)

// 发音拦截：记录地址和语速，不真的播放
await float.evaluate(() => {
  window.__plays = []
  HTMLMediaElement.prototype.play = function () { window.__plays.push({ src: this.src, rate: this.playbackRate, pitch: this.preservesPitch }); return Promise.resolve() }
})
await float.mouse.move(700, 400).catch(() => {})
await sleep(600)

const s0 = await waitFor(async () => { const s = await st(); return s.view === 'word' && !s.expanded ? s : null }, '收起态出词')
const before = os()
console.log('collapsed os bounds:', JSON.stringify(before.bounds))
await shot('1-collapsed')

// —— 悬停展开 ——
await float.mouse.move(200, 20)
const s1 = await waitFor(async () => { const s = await st(); return s.expanded ? s : null }, '悬停后展开', 5000)
ok(s1.paused.includes('hover'), '悬停时轮播暂停（paused 含 hover）')
await sleep(700)
const after = os()
console.log('expanded os bounds:', JSON.stringify(after.bounds))
ok(after.bounds.Height > before.bounds.Height + 60, `窗口高度随内容增长 ${before.bounds.Height} → ${after.bounds.Height}`)
ok(Math.abs((after.bounds.Y + after.bounds.Height) - (before.bounds.Y + before.bounds.Height)) <= 1, '窗口在下半屏，向上长，下边缘不动')
ok(after.layer === 25, `展开后仍是置顶层级 ${after.layer}`)
const dom = await float.evaluate(() => ({
  word: document.querySelector('.word.big')?.textContent,
  ipa: document.querySelector('.ipa')?.textContent,
  senses: document.querySelectorAll('.senses li').length,
  mark: document.querySelector('.en mark')?.textContent ?? null,
  cn: document.querySelector('.example .cn')?.textContent ?? null,
  src: document.querySelector('.example .src span')?.textContent ?? null,
  freq: document.querySelector('.freq')?.textContent ?? null,
  buttons: [...document.querySelectorAll('.actions .btn')].map((b) => b.textContent),
  html: document.querySelector('.en')?.innerHTML.includes('<vocab') ?? false
}))
console.log('expanded DOM:', JSON.stringify(dom))
ok(dom.word === s1.word.word && dom.senses >= 1, '展开后显示单词和释义')
ok(dom.mark && dom.mark.length > 0 && !dom.html, `例句目标词高亮（${dom.mark}），且没有残留标签`)
ok(JSON.stringify(dom.buttons) === JSON.stringify(['认识', '模糊', '不认识']), '三个评分按钮')
await shot('2-expanded')

// —— 发音 ——
await float.click('.chip[title="美音"]')
await float.click('.chip[title="朗读例句"]')
const plays = await float.evaluate(() => window.__plays)
console.log('plays:', JSON.stringify(plays.map((p) => ({ host: new URL(p.src).host, rate: p.rate, pitch: p.pitch }))))
ok(plays.length === 2 && plays.every((p) => p.src.startsWith('https://media-audio')), '点击两个喇叭都请求了扇贝音频地址')
ok(plays[0].rate === 1 && plays[1].rate === 0.85 && plays[1].pitch === true, '单词原速，例句 0.85 倍速且保持音调')

// —— 换例句 ——
const total = (await st()).word.examples.length
if (total > 1) {
  await float.click('.src .link')
  ok((await st()).exampleIndex === 1, `换一句：索引 0 → 1（共 ${total} 条）`)
}

// —— 评分 ——
const idBefore = s1.word.id
const seqBefore = (await st()).seq
const statsBefore = await settings.evaluate(() => window.api.settings.getStats())
await float.click('.actions .btn.unknown')
const s2 = await waitFor(async () => { const s = await st(); return s.seq > seqBefore ? s : null }, '评分后换词', 5000)
ok(s2.word.id !== idBefore, `评分后换了词 ${s1.word.word} → ${s2.word.word}`)
ok(s2.lastRating === 'unknown' && !s2.expanded, '评分后收起，并带评分提示')
const stats = await settings.evaluate(() => window.api.settings.getStats())
ok(stats.today.unknown === statsBefore.today.unknown + 1 && stats.boxes[0] >= 1, `统计更新：今日“不认识” ${statsBefore.today.unknown} → ${stats.today.unknown}，盒子0 有 ${stats.boxes[0]} 个词`)
await sleep(300)
await shot('3-after-rate')
// 评分后鼠标还停在卡片上：不应立刻再展开
await sleep(900)
ok(!(await st()).expanded, '评分后鼠标没动，不会马上又展开')

// —— 移开再进入，固定展开 ——
await float.mouse.move(700, 600)
await sleep(600)
await float.mouse.move(200, 20)
await waitFor(async () => (await st()).expanded, '离开后再进入又能展开', 5000)
await float.mouse.move(700, 600)
await waitFor(async () => !(await st()).expanded, '移开后收起', 5000)
await float.click('.card')
ok((await st()).expanded && (await st()).paused.includes('hover'), '点击卡片固定展开')
await float.mouse.move(700, 600)
await sleep(700)
ok((await st()).expanded, '固定后鼠标移开也不收起')
await float.click('.word.big')
ok(!(await st()).expanded, '再点一次取消固定')
console.log('log: done')
await browser.disconnect()
