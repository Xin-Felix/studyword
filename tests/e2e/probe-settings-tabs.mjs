// 设置页的标签页：默认停在第一页、一次只显示一页、默认窗口尺寸下每页都不用滚动、键盘切换、切走再切回来输入还在
import { connect, pageOf, sleep, waitFor } from './lib.mjs'

const browser = await connect()
const float = await pageOf(browser, 'float.html')
// 不用 settingsPage()：它会把浮窗设成显示，这里不需要浮窗
if (!(await browser.pages()).some((p) => p.url().includes('settings.html'))) await float.evaluate(() => window.api.float.openSettings())
const page = await pageOf(browser, 'settings.html')
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const LABELS = ['账号与同步', '词库', '学习', '外观', '行为', '统计', '关于']
const view = () => page.evaluate(() => {
  const panels = document.querySelector('.panels')
  return {
    selected: [...document.querySelectorAll('.tab[aria-selected="true"]')].map((b) => b.textContent.trim()),
    visible: [...document.querySelectorAll('.panel-body')].filter((p) => p.checkVisibility()).map((p) => p.id),
    overflow: panels.scrollHeight - panels.clientHeight,
    pageOverflow: document.documentElement.scrollHeight - innerHeight,
    focused: document.activeElement?.textContent?.trim() ?? null,
    size: [innerWidth, innerHeight]
  }
})
const click = (label) => page.evaluate((l) => [...document.querySelectorAll('.tab')].find((b) => b.textContent.trim() === l).click(), label)

await waitFor(async () => (await view()).selected.length === 1, '标签栏出现', 10000)
let v = await view()
const tabs = await page.$$eval('.tab', (bs) => bs.map((b) => b.textContent.trim()))
ok(JSON.stringify(tabs) === JSON.stringify(LABELS), `标签：${tabs.join(' / ')}`)
ok(v.selected[0] === LABELS[0] && v.visible.length === 1 && v.visible[0] === 'panel-account', `打开时停在第一页（${v.selected[0]}），只显示一个面板：${v.visible}`)
ok(await page.evaluate(() => !!document.querySelector('#panel-account .fold textarea') && !!document.querySelector('#panel-account .buttons button.primary')), '第一页里有登录入口（登录按钮、手动粘贴 token）')
console.log(`设置窗口内容区 ${v.size[0]}x${v.size[1]}`)

for (const [i, label] of LABELS.entries()) {
  await click(label)
  await sleep(150)
  v = await view()
  ok(v.selected.length === 1 && v.selected[0] === label && v.visible.length === 1, `点“${label}”：选中 ${v.selected}，可见面板 ${v.visible}`)
  ok(v.overflow <= 0 && v.pageOverflow <= 0, `“${label}”在 ${v.size[0]}x${v.size[1]} 下不用往下滑（内容区多出 ${v.overflow}px，整页多出 ${v.pageOverflow}px）`)
  if (i === 0) await page.evaluate(() => document.querySelector('.fold').setAttribute('open', ''))
}

// 键盘：左右方向键、Home、End，焦点跟着走
await click(LABELS[0])
await page.focus('.tab[aria-selected="true"]')
await page.keyboard.press('ArrowRight')
await sleep(120)
v = await view()
ok(v.selected[0] === LABELS[1] && v.focused === LABELS[1], `→：切到“${v.selected[0]}”，焦点在“${v.focused}”`)
await page.keyboard.press('End')
await sleep(120)
ok((await view()).selected[0] === LABELS.at(-1), 'End：最后一页')
await page.keyboard.press('ArrowRight')
await sleep(120)
ok((await view()).selected[0] === LABELS[0], '最后一页再按 →：绕回第一页')
await page.keyboard.press('ArrowLeft')
await sleep(120)
ok((await view()).selected[0] === LABELS.at(-1), '第一页按 ←：绕到最后一页')
await page.keyboard.press('Home')
await sleep(120)
ok((await view()).selected[0] === LABELS[0], 'Home：第一页')

// 切走再切回来，没写完的内容还在
await page.evaluate(() => { const t = document.querySelector('.fold textarea'); t.value = 'not-a-real-token'; t.dispatchEvent(new Event('input')) })
await click(LABELS[2])
await sleep(150)
await click(LABELS[0])
await sleep(150)
ok((await page.$eval('.fold textarea', (t) => t.value)) === 'not-a-real-token', '切走再切回来，没写完的 token 还在')
await page.evaluate(() => { const t = document.querySelector('.fold textarea'); t.value = ''; t.dispatchEvent(new Event('input')); document.querySelector('.fold').removeAttribute('open') })
browser.disconnect()
