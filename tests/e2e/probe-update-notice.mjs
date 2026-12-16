// 有新版本时：浮窗（收起的小点、展开的“下载”）、托盘菜单、关于页的“下载安装包”，点下去打开的是哪个地址。
// 自己起一个应用实例，把 GitHub 接口指到本机起的假服务（发布和安装包都是自编的），不联网、不碰你的账号和正在用的那份。
// “打开浏览器”在 E2E 模式下只往日志里写一行 [e2e] open-external <地址>，脚本从日志里核对。
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { connect, floatState, pageOf, seedOfflineWords, sleep, startInstance, waitFor } from './lib.mjs'
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const MOCK_PORT = Number(process.env.MOCK_PORT || 9448)
const TAG = 'v9.9.9'
const dl = (name) => `https://github.com/Xin-Felix/studyword/releases/download/${TAG}/${name}`
const asset = (name, size) => ({ name, size, browser_download_url: dl(name) })
const hits = []
let mode = 'new'
const server = http.createServer((req, res) => {
  hits.push(req.url)
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
  if (mode === 'down') return send(503, {})
  const newer = mode !== 'same'
  const tag = newer ? TAG : 'v0.0.1'
  send(200, {
    tag_name: tag, html_url: `https://github.com/Xin-Felix/studyword/releases/tag/${tag}`, body: '- 自编的更新说明',
    published_at: '2026-12-12T01:02:03Z', draft: false, prerelease: false,
    assets: mode === 'noassets' ? [] : [
      asset('StudyWord-9.9.9-arm64.dmg', 117_921_892),
      asset('StudyWord-9.9.9-win-x64-setup.exe', 113_455_244),
      asset('StudyWord-9.9.9-win-x64.zip', 142_875_191),
      // 地址指到别处的文件：应该被丢掉，哪怕名字对得上
      { name: 'StudyWord-9.9.9-arm64.dmg', size: 1, browser_download_url: 'https://evil.example/StudyWord-9.9.9-arm64.dmg' }
    ]
  })
})
await new Promise((r) => server.listen(MOCK_PORT, '127.0.0.1', r))
const app = startInstance({
  settings: { visible: true, intervalSec: 600, pool: 'book', pauseOnIdle: false, hideOnMedia: false, autoCheckUpdate: false },
  seed: seedOfflineWords, pagePort: 9537, inspectPort: 9538,
  env: { STUDYWORD_UPDATE_URL: `http://127.0.0.1:${MOCK_PORT}/latest` }
})
const opened = () => readFileSync(app.logFile, 'utf8').split('\n').filter((l) => l.includes('[e2e] open-external ')).map((l) => l.split('[e2e] open-external ')[1].trim())
try {
  const browser = await waitFor(async () => { try { return await connect(9537) } catch { return null } }, '页面调试端口可连', 30000, 500)
  const float = await pageOf(browser, 'float.html')
  const st = () => floatState(float)
  await waitFor(async () => (await st()).view === 'word', '浮窗出词', 20000)
  await float.mouse.move(700, 650)
  await waitFor(async () => !(await st()).expanded, '起始是收起状态', 5000)
  ok((await st()).update === null, '起始：收起，没有新版本提示')
  // 抓托盘菜单：包一层 buildFromTemplate，记下最近一次的模板（里面的 click 就是应用自己的处理函数）
  await app.mainEval(`(() => {
    const { Menu } = process.mainModule.require('electron')
    if (!Menu.__wrapped) { const orig = Menu.buildFromTemplate.bind(Menu); Menu.__wrapped = true; globalThis.__lastMenu = []; Menu.buildFromTemplate = (t) => { if (t.some((i) => i.label === '退出 StudyWord')) globalThis.__lastMenu = t; return orig(t) } }
    return true
  })()`)
  const trayLabels = async () => app.mainEval('(globalThis.__lastMenu || []).map((i) => i.label || "")')
  const trayClick = (needle) => app.mainEval(`(() => { const i = (globalThis.__lastMenu || []).find((x) => (x.label || '').includes(${JSON.stringify(needle)})); if (!i) return false; i.click(); return true })()`)
  // 触发一次检查（设置页的按钮会走同一条路，这里直接用设置页接口）
  await float.evaluate(() => window.api.float.openSettings())
  const settings = await pageOf(browser, 'settings.html')
  await waitFor(async () => (await settings.$$('.tab')).length > 0, '设置页标签栏出现', 10000)
  const check = (m) => { mode = m; return settings.evaluate(() => window.api.settings.checkUpdate()) }
  const s1 = await check('new')
  ok(s1.state === 'available' && s1.latest === '9.9.9', '检查到新版本 9.9.9')
  ok(s1.download?.name === 'StudyWord-9.9.9-arm64.dmg' && s1.download.size === 117_921_892, `状态里带适合这台 Mac 的安装包：${s1.download?.name}（${s1.download?.size} 字节）`)
  ok(!JSON.stringify(s1).includes('releases/download') && !JSON.stringify(s1).includes('evil.example'), '页面拿到的状态里没有任何下载网址')
  // 浮窗
  const f1 = await waitFor(async () => { const s = await st(); return s.update ? s : null }, '浮窗状态带上新版本', 5000)
  ok(f1.update === '9.9.9', `浮窗状态：update = ${f1.update}`)
  const dot = await waitFor(() => float.evaluate(() => document.querySelector('.card .row.collapsed .update-dot')?.getAttribute('title') ?? null), '收起的小条上画出蓝点', 5000)
  ok(true, '收起的小条上有蓝点')
  ok(dot.includes('9.9.9'), `蓝点的提示文字：「${dot}」`)
  await float.mouse.move(200, 20)
  await waitFor(async () => (await st()).expanded, '悬停展开', 5000)
  const line = await waitFor(() => float.evaluate(() => document.querySelector('.card .update')?.textContent.replace(/\s+/g, '') ?? null), '展开卡片上出现新版本一行', 5000)
  ok(line === '有新版本v9.9.9下载', `展开后多一行：「${line}」（文字和按钮之间的空隙是样式留的）`)
  // 点浮窗上的“下载”：打开的是 dmg 的地址
  const n0 = opened().length
  await float.evaluate(() => [...document.querySelectorAll('.card .update button')].find((b) => b.textContent.trim() === '下载').click())
  await sleep(400)
  ok(opened().length === n0 + 1 && opened().at(-1) === dl('StudyWord-9.9.9-arm64.dmg'), `点浮窗的“下载”：打开 ${opened().at(-1)}`)
  // 托盘
  const labels = await waitFor(async () => { const l = await trayLabels(); return l.some((x) => x.includes('新版本')) ? l : null }, '托盘菜单里出现新版本一条', 5000)
  ok(labels.includes('有新版本 v9.9.9，点这里下载'), `托盘菜单：「${labels.find((x) => x.includes('新版本'))}」`)
  await trayClick('新版本')
  await sleep(400)
  ok(opened().at(-1) === dl('StudyWord-9.9.9-arm64.dmg'), `点托盘的这一条：打开 ${opened().at(-1)}`)
  // 关于页
  await settings.evaluate(() => [...document.querySelectorAll('.tab')].find((b) => b.textContent.trim().startsWith('关于')).click())
  await sleep(300)
  const about = await settings.$eval('#panel-about', (e) => e.textContent.replace(/\s+/g, ' '))
  ok(about.includes('StudyWord-9.9.9-arm64.dmg（112 MB）'), '关于页写着安装包文件名和大小')
  const labelsOf = () => settings.$$eval('#panel-about .status-row button', (bs) => bs.map((b) => b.textContent.trim()))
  ok((await labelsOf()).join('|') === '发布页|下载安装包', `按钮：${(await labelsOf()).join(' / ')}`)
  await settings.evaluate(() => [...document.querySelectorAll('#panel-about button')].find((b) => b.textContent.trim() === '下载安装包').click())
  await sleep(300)
  ok(opened().at(-1) === dl('StudyWord-9.9.9-arm64.dmg'), `关于页“下载安装包”：打开 ${opened().at(-1)}`)
  await settings.evaluate(() => [...document.querySelectorAll('#panel-about button')].find((b) => b.textContent.trim() === '发布页').click())
  await sleep(300)
  ok(opened().at(-1) === `https://github.com/Xin-Felix/studyword/releases/tag/${TAG}`, `关于页“发布页”：打开 ${opened().at(-1)}`)
  const over = await settings.evaluate(() => { const p = document.querySelector('.panels'); return p.scrollHeight - p.clientHeight })
  ok(over <= 0, `关于页有新版本时不用往下滑（多出 ${over}px）`)
  // 页面乱传名字也拿不到别的地址
  const sneaky = await settings.evaluate(async () => (await Promise.all(['https://evil.example', 'Download', 'dmg'].map((k) => window.api.settings.openLink(k).then(() => 'opened', (e) => e.message)))))
  ok(sneaky.every((m) => m.includes('不认识的链接')), '乱传的链接名被拒绝')
  // 重新检查期间、检查失败时提示不闪、不消失
  const down = await check('down')
  ok(down.state === 'error', '接口 503 时，检查按钮显示失败')
  ok((await st()).update === '9.9.9', '检查失败：浮窗上的新版本提示还在')
  // 发布里没有安装包：回退到发布页
  const na = await check('noassets')
  ok(na.state === 'available' && !na.download, '发布里没有对应安装包：只有发布页，没有 download')
  ok((await settings.$$eval('#panel-about .status-row button', (bs) => bs.map((b) => b.textContent.trim()))).join('|') === '前往下载', '按钮退回原来的“前往下载”')
  await float.evaluate(() => window.api.float.openUpdate())
  await sleep(300)
  ok(opened().at(-1) === `https://github.com/Xin-Felix/studyword/releases/tag/${TAG}`, `没有安装包时点浮窗的下载：打开发布页 ${opened().at(-1)}`)
  // 已是最新：提示消失
  const same = await check('same')
  ok(same.state === 'latest', '换成已是最新')
  await waitFor(async () => (await st()).update === null, '浮窗提示消失', 5000)
  ok(!(await float.evaluate(() => !!document.querySelector('.card .update, .card .update-dot'))), '浮窗上的蓝点和“下载”都没了')
  const after = await waitFor(async () => { const l = await trayLabels(); return l.length > 0 && !l.some((x) => x.includes('新版本')) ? l : null }, '托盘菜单里的新版本一条消失', 5000)
  ok(after.length > 0, '托盘菜单里的新版本一条也没了')
  const n1 = opened().length
  await float.evaluate(() => window.api.float.openUpdate())
  await sleep(300)
  ok(opened().length === n1, '没有新版本时点浮窗的“下载”什么也不会打开')
  // 只认来自浮窗的消息：这时有新版本，浮窗发会打开，设置页发不能打开
  await check('new')
  const n2 = opened().length
  await settings.evaluate(() => window.api.float.openUpdate())
  await sleep(400)
  ok(opened().length === n2, '有新版本时，设置页冒充浮窗发“下载”消息不会打开任何网址（只认来自浮窗的）')
  await float.evaluate(() => window.api.float.openUpdate())
  await sleep(400)
  ok(opened().length === n2 + 1, '同样的消息由浮窗发出就会打开（说明上一条不是因为消息本身没起作用）')
  ok(hits.every((u) => u === '/latest'), `假服务只收到对 /latest 的请求（共 ${hits.length} 次）`)
  await browser.disconnect()
} catch (e) {
  ok(false, `脚本出错：${e.message}`)
} finally {
  app.stop()
  server.close()
}
