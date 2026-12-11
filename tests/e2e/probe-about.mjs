// 设置页“关于”：版本、制作人、链接、检查更新、自动检查开关；不联网，GitHub 接口用本机的假服务代替。
// 启动：STUDYWORD_UPDATE_URL=http://127.0.0.1:9447/latest tests/e2e/launch.sh        （假服务端口用 MOCK_PORT 改，默认 9447）
// 启动后 15 秒应用会自动检查一次，这里先把自动检查关掉（自动检查的时间表由单元测试覆盖），再逐项点按钮，请求数才算得准。
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { connect, pageOf, sleep, waitFor } from './lib.mjs'

const MOCK_PORT = Number(process.env.MOCK_PORT || 9447)
const LOG = `${process.env.STUDYWORD_USER_DATA || '/private/tmp/studyword-userdata'}.log`
let mode = 'new'
const hits = []
const server = http.createServer((req, res) => {
  hits.push({ url: req.url, method: req.method, ua: req.headers['user-agent'], accept: req.headers.accept, cookie: req.headers.cookie, auth: req.headers.authorization })
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)) }
  if (mode === 'rate') return send(403, { message: 'API rate limit exceeded' })
  if (mode === 'down') return send(503, {})
  if (mode === 'junk') return send(200, '<html>not json</html>')
  const tag = mode === 'new' ? 'v9.9.9' : 'v0.0.1'
  send(200, { tag_name: tag, html_url: `https://github.com/Xin-Felix/studyword/releases/tag/${tag}`, body: `## StudyWord ${tag}\n- 假的更新说明（自编）`, published_at: '2026-12-12T01:02:03Z', draft: false, prerelease: false })
})
await new Promise((r) => server.listen(MOCK_PORT, '127.0.0.1', r))

const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const browser = await connect()
const float = await pageOf(browser, 'float.html')
if (!(await browser.pages()).some((p) => p.url().includes('settings.html'))) await float.evaluate(() => window.api.float.openSettings())
const page = await pageOf(browser, 'settings.html')
const openedUrls = () => readFileSync(LOG, 'utf8').split('\n').filter((l) => l.includes('[e2e] open-external ')).map((l) => l.split('[e2e] open-external ')[1].trim())
const state = () => page.evaluate(() => window.api.settings.getUpdate())
const text = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null)
const clickButton = (label) => page.evaluate((l) => { const b = [...document.querySelectorAll('#panel-about button')].find((x) => x.textContent.trim() === l); if (!b) throw new Error(`没有按钮 ${l}`); b.click() }, label)
const statusLine = () => text('#panel-about .status')
const runCheck = async (m) => {
  mode = m
  const prev = (await state()).checkedAt
  await clickButton('检查更新')
  return waitFor(async () => { const s = await state(); return s.checkedAt > prev && s.state !== 'checking' ? s : null }, `检查（${m}）完成`, 8000)
}

await waitFor(async () => (await page.$$('.tab')).length > 0, '标签栏出现', 10000)
ok((await page.evaluate(() => window.api.settings.getSettings())).autoCheckUpdate === true, '“启动时自动检查更新”默认开')
await page.evaluate(() => window.api.settings.setSettings({ autoCheckUpdate: false }))
await page.evaluate(() => [...document.querySelectorAll('.tab')].find((b) => b.textContent.trim() === '关于').click())
await sleep(200)
const before = await state()
ok((await page.$$eval('.panel-body', (ps) => ps.filter((p) => p.checkVisibility()).map((p) => p.id))).join() === 'panel-about', '点“关于”：只显示关于面板')
const body = (await text('#panel-about')) ?? ''
ok(body.includes('StudyWord') && body.includes(`v${before.current}`) && /^\d+\.\d+\.\d+/.test(before.current), `显示应用名和版本 v${before.current}`)
ok(body.includes('完全免费') && body.includes('MIT') && body.includes('没有广告和内购'), '写明免费、开源（MIT）、没有广告和内购')
ok(body.includes('huangxin') && body.includes('@Xin-Felix'), '制作人信息')
ok(body.includes('非官方项目') && body.includes('扇贝'), '非官方声明')
const over = await page.evaluate(() => ({ panel: document.querySelector('.panels').scrollHeight - document.querySelector('.panels').clientHeight, page: document.documentElement.scrollHeight - innerHeight, size: [innerWidth, innerHeight] }))
ok(over.panel <= 0 && over.page <= 0, `在 ${over.size.join('x')} 下不用往下滑（多出 ${over.panel}px / ${over.page}px）`)

// —— 检查更新：有新版本 ——
hits.length = 0
ok((await runCheck('new')).state === 'available', '检查到新版本')
let line = await statusLine()
ok(line.includes('发现新版本 v9.9.9') && line.includes(`当前 v${before.current}`), `状态行：${line}`)
ok((await text('#panel-about .notes'))?.includes('假的更新说明'), '更新内容里有发布说明（先折叠，点开才看得到）')
ok(await page.$eval('#tab-about', (b) => !!b.querySelector('.tab-dot') && b.getAttribute('aria-label') === '关于，有新版本' && b.textContent.trim() === '关于'), '“关于”标签上有小红点，读屏会说“有新版本”')
const h = hits.at(-1)
ok(hits.length === 1 && h.method === 'GET' && h.url === '/latest' && /^StudyWord\/\d+\.\d+\.\d+ /.test(h.ua) && !h.cookie && !h.auth, `只发了 1 个 GET，带 User-Agent（${h?.ua}），没有 cookie 和账号信息`)
ok(h.accept === 'application/vnd.github+json', 'Accept 是 GitHub 要求的类型')
const overNew = await page.evaluate(() => ({ panel: document.querySelector('.panels').scrollHeight - document.querySelector('.panels').clientHeight, page: document.documentElement.scrollHeight - innerHeight }))
ok(overNew.panel <= 0 && overNew.page <= 0, `有新版本时也不用往下滑（更新内容折叠着；多出 ${overNew.panel}px / ${overNew.page}px）`)
await clickButton('前往下载')
await sleep(300)
ok(openedUrls().at(-1) === 'https://github.com/Xin-Felix/studyword/releases/tag/v9.9.9', `“前往下载”打开的是新版本的发布页：${openedUrls().at(-1)}`)

// —— 已是最新 ——
ok((await runCheck('same')).state === 'latest', '检查到已是最新')
line = await statusLine()
ok(line.includes('已是最新版本'), `状态行：${line}`)
ok(!(await page.$('#panel-about .notes')) && !(await page.$('#tab-about .tab-dot')), '没有“前往下载”和小红点了')
ok((await text('#panel-about .field small'))?.length > 0 && (await page.$eval('#panel-about', (e) => e.textContent.includes('上次检查：'))), '显示“上次检查”的时间')

// —— 各种失败，原因都能看懂 ——
for (const [m, want] of [['rate', '限制了访问'], ['down', '503'], ['junk', '读不懂']]) {
  ok((await runCheck(m)).state === 'error', `${m}：检查失败`)
  line = await statusLine()
  ok(line.startsWith('检查失败：') && line.includes(want), `${m}：${line}`)
}
ok((await runCheck('new')).state === 'available' && !(await statusLine()).includes('检查失败'), '失败之后再点，恢复正常')

// —— 自动检查开关：界面上的勾选和设置一致，关着时按钮照样能查 ——
const auto = () => page.evaluate(() => window.api.settings.getSettings().then((s) => s.autoCheckUpdate))
const box = () => page.$eval('#panel-about input[type=checkbox]', (c) => c.checked)
ok((await auto()) === false && (await box()) === false, '勾选框显示的是关（刚才关掉了）')
await page.evaluate(() => document.querySelector('#panel-about input[type=checkbox]').click())
await waitFor(auto, '勾上之后设置里是开', 5000)
ok((await box()) === true, '勾上，设置里保存为开')
await page.evaluate(() => document.querySelector('#panel-about input[type=checkbox]').click())
await waitFor(async () => (await auto()) === false, '取消勾选后设置里是关', 5000)
ok(true, '取消勾选，设置里保存为关')
hits.length = 0
await runCheck('new')
ok(hits.length === 1, '自动检查关着，按钮照样能查（只发 1 个请求）')

// —— 链接：只认预设的名字 ——
for (const [label, want] of [['@Xin-Felix', 'https://github.com/Xin-Felix'], ['github.com/Xin-Felix/studyword', 'https://github.com/Xin-Felix/studyword'], ['问题反馈', 'https://github.com/Xin-Felix/studyword/issues'], ['MIT', 'https://github.com/Xin-Felix/studyword/blob/main/LICENSE'], ['第三方组件声明', 'https://github.com/Xin-Felix/studyword/blob/main/THIRD_PARTY_NOTICES.md'], ['所有版本', 'https://github.com/Xin-Felix/studyword/releases']]) {
  await clickButton(label)
  await sleep(250)
  ok(openedUrls().at(-1) === want, `“${label}”打开 ${openedUrls().at(-1)}`)
}
const refused = await page.evaluate(async () => {
  const out = []
  for (const key of ['https://evil.example', '__proto__', 'constructor', '', 42, null]) out.push(await window.api.settings.openLink(key).then(() => 'opened', (e) => e.message))
  return out
})
ok(refused.every((m) => m.includes('不认识的链接')), `乱传的名字全被拒绝：${refused.map((m) => m.slice(-12)).join(' | ')}`)
const count = openedUrls().length
await sleep(200)
ok(openedUrls().length === count, '被拒绝的没有真的去打开任何网址')
// 浮窗页没有权限调用设置页的接口
const fromFloat = await float.evaluate(async () => ({ check: await window.api.settings.checkUpdate().then(() => 'allowed', (e) => e.message), link: await window.api.settings.openLink('repo').then(() => 'allowed', (e) => e.message) }))
ok(fromFloat.check.includes('不允许的调用来源') && fromFloat.link.includes('不允许的调用来源'), '浮窗页调用检查更新、打开链接都被拒绝')

await page.evaluate(() => window.api.settings.setSettings({ autoCheckUpdate: true }))
// 把设置页放回第一页，别影响接着跑的其它脚本（它们默认设置页停在第一页）
await page.evaluate(() => document.querySelector('.tab').click())
server.close()
browser.disconnect()
