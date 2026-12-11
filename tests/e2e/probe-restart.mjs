// 重启后登录态从加密存储读回；以及 token 在服务端失效后的表现
// 用法：node probe-restart.mjs login    先登录（把 token 经设置页保存进加密存储）
//       node probe-restart.mjs check    重启后检查
//       node probe-restart.mjs expire   把保存的 token 换成“长得对但服务端不认”的，重启后检查过期表现
import { writeFileSync } from 'node:fs'
import { connect, floatState, pageOf, settingsPage, sleep, waitFor, realToken, SHOTS } from './lib.mjs'

const mode = process.argv[2]
const browser = await connect()
const float = await pageOf(browser, 'float.html')
const settings = await settingsPage(browser)
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const auth = () => settings.evaluate(() => window.api.settings.getAuth())
const st = () => floatState(float)

if (mode === 'login') {
  const token = realToken()
  const r = await settings.evaluate((t) => window.api.settings.loginWithToken(t), token)
  ok(!r.error && r.state === 'ok', '通过设置页粘贴 token 登录成功')
  await waitFor(async () => (await st()).view === 'word', '开始出词', 40000)
  ok(true, '浮窗开始出词')
}

if (mode === 'check') {
  const a = await auth()
  ok(a.state === 'ok', `重启后无需重新登录：状态 ${a.state}，凭证到期 ${a.expiresAt ? new Date(a.expiresAt).toLocaleDateString('zh-CN') : '?'}`)
  const s = await waitFor(async () => { const x = await st(); return x.view === 'word' ? x : null }, '重启后直接出词', 15000)
  ok(s.notice === null, `重启后直接出词：${s.word.word}，没有多余提示`)
  const sync = await settings.evaluate(() => window.api.settings.getSync())
  ok(sync.lastTodaySync > 0 && sync.lastBookSync > 0, `同步时间已从本地恢复：整本 ${new Date(sync.lastBookSync).toLocaleTimeString('zh-CN')}，今日 ${new Date(sync.lastTodaySync).toLocaleTimeString('zh-CN')}`)
}

if (mode === 'expire') {
  const a = await waitFor(async () => { const x = await auth(); return x.state === 'expired' ? x : null }, '启动时发现 token 被服务端拒绝', 15000)
  ok(a.state === 'expired', '服务端不认 token：状态变为 expired（启动时就发现，不用等到明天）')
  const s = await waitFor(async () => { const x = await st(); return x.notice ? x : null }, '卡片出现提示', 8000)
  ok(s.view === 'word' && !!s.word, `本地词库照常出词：${s.word.word}，没有被“请登录”盖住`)
  ok(s.notice.includes('过期'), `卡片提示：「${s.notice}」`)
  const sync = await settings.evaluate(() => window.api.settings.getSync())
  ok((sync.error || '').includes('登录'), `设置页同步区提示：「${sync.error}」`)
  await float.mouse.move(200, 20)
  await waitFor(async () => (await st()).expanded, '展开', 5000)
  await sleep(600)
  ok(await float.evaluate(() => !!document.querySelector('.notice .link')), '展开态里有“去登录”入口')
  writeFileSync(`${SHOTS}/expired-notice.png`, await (await float.$('.card')).screenshot({ omitBackground: true }))
  await float.mouse.move(700, 600)
}
await browser.disconnect()
