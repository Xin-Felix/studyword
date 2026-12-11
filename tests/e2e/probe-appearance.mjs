// 浮窗外观：大小（窗口尺寸、右下角不动、点得到整张卡片）、透明度、背景色/文字色、恢复默认、落盘
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { connect, pageOf, settingsPage, sleep, waitFor, SHOTS } from './lib.mjs'

mkdirSync(SHOTS, { recursive: true })
const DATA = process.env.STUDYWORD_USER_DATA || '/private/tmp/studyword-userdata'
const browser = await connect()
const float = await pageOf(browser, 'float.html')
const settings = await settingsPage(browser)
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const DEFAULTS = { floatScale: 1, floatOpacity: 0.95, floatBg: null, floatFg: null }
const set = (p) => settings.evaluate((x) => window.api.settings.setSettings(x), p)
const info = () => float.evaluate(() => {
  const c = document.querySelector('.card')
  const cs = getComputedStyle(c)
  const r = c.getBoundingClientRect()
  const el = document.elementFromPoint(r.width / 2, Math.max(1, r.height - 5))
  return { sx: window.screenX, sy: window.screenY, ow: window.outerWidth, oh: window.outerHeight, rw: r.width, rh: r.height, lw: c.offsetWidth, lh: c.offsetHeight,
    hit: el?.closest('.card') ? 'card' : (el?.tagName ?? null), bg: cs.backgroundColor, color: cs.color, transform: cs.transform, tone: c.dataset.tone ?? null, cls: c.className }
})
const alpha = (rgba) => Number((/rgba?\([^)]*?,\s*([\d.]+)\)/.exec(rgba) || [])[1] ?? 1)
const near = (a, b, d = 1.5) => Math.abs(a - b) <= d
const until = (fn, what) => waitFor(async () => (await fn()) || null, what, 6000, 120)
const edge = (x) => ({ right: x.sx + x.ow, bottom: x.sy + x.oh })
const pin = () => float.evaluate(() => window.api.float.togglePin())
const shot = async (name) => {
  const i = await info()
  await float.evaluate(() => { document.body.style.background = 'repeating-linear-gradient(45deg,#7aa7e8 0 14px,#f2c14e 14px 28px)' })
  await sleep(150)
  writeFileSync(`${SHOTS}/appearance-${name}.png`, await float.screenshot({ clip: { x: 0, y: 0, width: i.ow, height: i.oh } }))
  await float.evaluate(() => { document.body.style.background = '' })
}

try {
  await waitFor(async () => (await float.evaluate(() => window.api.float.getState())).view === 'word', '浮窗里有词', 15000)
  await set(DEFAULTS)
  await settings.evaluate(() => window.api.settings.resetPosition())
  let i = await until(async () => { const x = await info(); return x.ow === 400 && x.oh === 56 ? x : null }, '默认大小 400x56')
  ok(i.transform === 'none' && i.tone === null && near(alpha(i.bg), 0.95, 0.011), `默认：窗口 ${i.ow}x${i.oh}，不缩放，背景不透明度 ${alpha(i.bg)}，跟随系统`)
  const home = await info()

  // 大小：窗口宽高按比例变，卡片整张点得到，窗口朝屏幕中间长
  await set({ floatScale: 1.5 })
  i = await until(async () => { const x = await info(); return x.ow === 600 && x.oh === 84 ? x : null }, '150%：窗口 600x84')
  ok(near(i.rw, 600) && near(i.rh, 84) && i.lw === 400 && i.hit === 'card', `150%：窗口 ${i.ow}x${i.oh}，视觉 ${i.rw}x${i.rh}，布局宽 ${i.lw}，底部命中 ${i.hit}`)
  ok(near(edge(i).right, edge(home).right) && near(edge(i).bottom, edge(home).bottom), `右下角的窗口放大后右下角不动：右 ${edge(home).right}→${edge(i).right}，下 ${edge(home).bottom}→${edge(i).bottom}`)
  await sleep(700)
  const saved = JSON.parse(readFileSync(`${DATA}/settings.json`, 'utf8'))
  ok(saved.floatScale === 1.5 && saved.position?.x === i.sx && saved.position?.y === i.sy, `落盘：大小 ${saved.floatScale}，位置 ${JSON.stringify(saved.position)}`)
  await shot('scale150')
  await pin()
  i = await until(async () => { const x = await info(); return x.rh > 150 && near(x.oh, x.rh, 2) ? x : null }, '150% 展开后窗口高度跟上内容')
  ok(i.ow === 600 && near(i.lh * 1.5, i.rh, 2) && i.hit === 'card', `150% 展开：窗口 ${i.ow}x${i.oh}，布局高 ${i.lh}，视觉高 ${i.rh}，底部命中 ${i.hit}`)
  await shot('scale150-expanded')
  await pin()
  await until(async () => (await info()).oh === 84, '收起')
  await set({ floatScale: 0.8 })
  i = await until(async () => { const x = await info(); return x.ow === 320 && near(x.oh, 45, 1.1) ? x : null }, '80%：窗口 320x45')
  ok(near(i.rw, 320) && i.hit === 'card', `80%：窗口 ${i.ow}x${i.oh}`)
  await shot('scale80')

  // 透明度：收起按设置，展开至少 0.9，文字加光晕
  await set({ ...DEFAULTS, floatOpacity: 0.4 })
  i = await until(async () => { const x = await info(); return x.ow === 400 && near(alpha(x.bg), 0.4, 0.011) ? x : null }, '背景不透明度 0.4')
  ok(i.cls.includes('faint'), `收起：背景不透明度 ${alpha(i.bg)}，文字有光晕`)
  await shot('opacity40')
  await pin()
  i = await until(async () => { const x = await info(); return x.rh > 150 && near(x.oh, x.rh, 2) && near(alpha(x.bg), 0.9, 0.011) ? x : null }, '展开后至少 0.9')
  ok(!i.cls.includes('faint'), `展开：背景不透明度 ${alpha(i.bg)}`)
  await pin()
  await until(async () => { const x = await info(); return near(alpha(x.bg), 0.4, 0.011) && x.oh === 56 ? x : null }, '收起后回到 0.4')

  // 颜色：背景深就用浅色字，浅就用深色字；文字色可以单独指定
  await set({ ...DEFAULTS, floatBg: '#1e3a8a' })
  i = await until(async () => { const x = await info(); return x.tone === 'dark' ? x : null }, '深蓝背景')
  ok(i.color === 'rgb(245, 245, 247)' && i.bg.startsWith('rgba(30, 58, 138'), `深蓝背景：文字 ${i.color}`)
  await set({ floatBg: '#ffe9a8' })
  i = await until(async () => { const x = await info(); return x.tone === 'light' ? x : null }, '浅黄背景')
  ok(i.color === 'rgb(29, 29, 31)', `浅黄背景：文字 ${i.color}`)
  await set({ floatBg: '#1e3a8a', floatFg: '#ff8800' })
  i = await until(async () => { const x = await info(); return x.color === 'rgb(255, 136, 0)' ? x : null }, '自定义文字色')
  ok(i.tone === 'dark', `自定义文字色 ${i.color}`)
  await shot('colors')
} finally {
  await set(DEFAULTS)
  const i = await until(async () => { const x = await info(); return x.tone === null && x.transform === 'none' ? x : null }, '恢复默认')
  ok(i.ow === 400 && i.oh === 56, `恢复默认：窗口 ${i.ow}x${i.oh}`)
  browser.disconnect()
}
