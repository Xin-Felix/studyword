// 回忆模式、自动发音、按间隔轮播、悬停暂停
import { mkdirSync, writeFileSync } from 'node:fs'
import { connect, floatState, pageOf, settingsPage, sleep, waitFor, SHOTS } from './lib.mjs'

mkdirSync(SHOTS, { recursive: true })
const browser = await connect()
const float = await pageOf(browser, 'float.html')
const settings = await settingsPage(browser)
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const st = () => floatState(float)
const set = (p) => settings.evaluate((x) => window.api.settings.setSettings(x), p)
const shot = async (n) => writeFileSync(`${SHOTS}/${n}.png`, await (await float.$('.card')).screenshot({ omitBackground: true }))
const collapsedDom = () => float.evaluate(() => ({
  word: document.querySelector('.row.collapsed .word')?.textContent ?? null,
  meaning: document.querySelector('.row.collapsed .meaning')?.textContent ?? null,
  hints: [...document.querySelectorAll('.row.collapsed .hint')].map((h) => h.textContent)
}))
await float.evaluate(() => { window.__plays = []; HTMLMediaElement.prototype.play = function () { window.__plays.push(this.src); return Promise.resolve() } })
await float.mouse.move(700, 600)
await sleep(500)

// —— 回忆模式：先显示单词 ——
await set({ mode: 'recall', recallFirst: 'word' })
await waitFor(async () => (await st()).mode === 'recall', '切到回忆模式', 5000)
await sleep(300)
let d = await collapsedDom()
console.log('recall/word collapsed:', JSON.stringify(d))
ok(d.word && !d.meaning && d.hints.some((h) => h.includes('意思')), '回忆·先显示单词：收起时只有单词，没有释义，有提示语')
await shot('4-recall-word')
await float.mouse.move(200, 20)
await waitFor(async () => (await st()).expanded, '悬停揭晓', 5000)
ok(await float.evaluate(() => document.querySelectorAll('.senses li').length > 0), '悬停后揭晓释义')
await float.mouse.move(700, 600)
await waitFor(async () => !(await st()).expanded, '收起', 5000)

// —— 回忆模式：先显示释义 ——
await set({ recallFirst: 'meaning' })
await sleep(500)
d = await collapsedDom()
console.log('recall/meaning collapsed:', JSON.stringify(d))
ok(!d.word && d.meaning && d.hints.some((h) => h.includes('哪个词')), '回忆·先显示释义：收起时只有释义，不显示单词')
await shot('5-recall-meaning')

// —— 浏览模式恢复 ——
await set({ mode: 'browse' })
await sleep(400)
d = await collapsedDom()
ok(d.word && d.meaning && d.hints.length === 0, '切回浏览模式，词和释义都显示')

// —— 自动发音 ——
await set({ autoPlay: true })
await float.evaluate(() => { window.__plays = [] })
await float.evaluate(() => window.api.float.next())
await waitFor(async () => (await float.evaluate(() => window.__plays.length)) >= 1, '自动发音', 5000)
const auto = await float.evaluate(() => window.__plays)
ok(auto.length === 1 && auto[0].includes('baydn.com'), `开启自动发音：换词后请求了单词音频 ${new URL(auto[0]).pathname.slice(0, 40)}…`)
await set({ autoPlay: false })
await float.evaluate(() => { window.__plays = [] })
await float.evaluate(() => window.api.float.next())
await sleep(800)
ok((await float.evaluate(() => window.__plays.length)) === 0, '关闭自动发音后，换词不再发声')

// —— 轮播：到点自动换词，悬停时暂停 ——
await set({ intervalSec: 5 })
await sleep(300)
const seq0 = (await st()).seq
const t0 = Date.now()
const s1 = await waitFor(async () => { const s = await st(); return s.seq > seq0 ? s : null }, '到点自动换词', 12000, 200)
const took = (Date.now() - t0) / 1000
ok(took >= 4 && took <= 8, `间隔 5 秒：${took.toFixed(1)} 秒后自动换词（${s1.seq - seq0} 次）`)
await float.mouse.move(200, 20)
await waitFor(async () => (await st()).expanded, '悬停展开', 5000)
const seq1 = (await st()).seq
await sleep(8000)
ok((await st()).seq === seq1, '悬停期间 8 秒内不换词')
await float.mouse.move(700, 600)
await waitFor(async () => !(await st()).expanded, '移开收起', 5000)
const seq2 = (await st()).seq
await waitFor(async () => (await st()).seq > seq2, '移开后恢复轮播', 12000, 200)
ok(true, '移开后恢复轮播')

// —— 用户暂停 ——
await float.evaluate(() => 0)
await set({ intervalSec: 180 })
await browser.disconnect()
