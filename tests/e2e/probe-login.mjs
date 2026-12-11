// 登录：内嵌登录窗口抓取 cookie、手动粘贴 token、错误提示、退出登录。
// 不依赖 STUDYWORD_DEV_TOKEN，走真实的凭据存储。真实 token 只经过本进程内存，不打印。
import { existsSync, readFileSync } from 'node:fs'
import { connect, floatState, pageOf, settingsPage, sleep, waitFor, realToken } from './lib.mjs'

const DATA = process.env.STUDYWORD_USER_DATA || '/private/tmp/studyword-userdata'
const token = realToken()
const browser = await connect()
const float = await pageOf(browser, 'float.html')
const settings = await settingsPage(browser)
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const auth = () => settings.evaluate(() => window.api.settings.getAuth())
const text = (sel) => settings.$eval(sel, (e) => e.textContent.trim()).catch(() => null)

// —— 0. 初始：没登录，浮窗提示登录 ——
ok((await auth()).state === 'none', '初始状态：未登录')
const s0 = await waitFor(async () => { const s = await floatState(float); return s.view === 'login' ? s : null }, '浮窗提示登录', 8000)
ok(s0.message.includes('登录'), `浮窗遮罩：「${s0.message}」`)

// —— 1. 手动粘贴：内容不对 ——
await settings.click('.fold summary')
await settings.type('.fold textarea', '这不是 token')
await settings.click('.fold button')
await waitFor(async () => (await text('.note')) !== null, '出现错误提示', 8000)
ok((await text('.note')).includes('没有找到有效的 auth_token'), `乱填内容的提示：「${await text('.note')}」`)
ok(!existsSync(`${DATA}/secrets.bin`), '没有保存任何东西')

// —— 2. 手动粘贴：长得像 token 但扇贝不认 ——
const fake = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ exp: 1900000000 })).toString('base64url')}.c2lnbmF0dXJlc2lnbmF0dXJl`
await settings.$eval('.fold textarea', (e) => { e.value = '' })
await settings.type('.fold textarea', fake)
await settings.click('.fold button')
await waitFor(async () => ((await text('.note')) || '').includes('不认'), '扇贝拒绝伪造 token', 15000)
ok(true, `伪造 token 的提示：「${await text('.note')}」`)
ok((await auth()).state === 'none' && !existsSync(`${DATA}/secrets.bin`), '验证失败不会保存，仍是未登录')

// —— 3. 内嵌登录窗口：模拟官方页面写入 auth_token cookie ——
await settings.click('.buttons button.primary')
const login = await pageOf(browser, 'web.shanbay.com', 20000)
const loginUrl = login.url()
ok(loginUrl.startsWith('https://web.shanbay.com/web/account/login'), `登录窗口打开了扇贝登录页 ${loginUrl}`)
await sleep(1500)
const title = await login.title()
console.log('login page title:', JSON.stringify(title))
await login.setCookie({ name: 'auth_token', value: token, domain: '.shanbay.com', path: '/', secure: true, httpOnly: true })
await waitFor(async () => (await auth()).state === 'ok', '抓到 cookie 并登录成功', 20000)
ok(true, '登录窗口抓取到 auth_token，自动完成登录')
await sleep(1000)
ok(!(await browser.pages()).some((p) => p.url().includes('web.shanbay.com')), '登录窗口自动关闭')

// —— 4. 凭据落盘：加密，且文件里没有明文 ——
const raw = readFileSync(`${DATA}/secrets.bin`)
ok(raw.subarray(0, 5).toString() === 'enc1:', `token 用系统凭据库加密保存（前缀 ${raw.subarray(0, 5)}）`)
ok(!raw.includes(Buffer.from(token.slice(0, 40))), '文件里找不到明文 token')
ok((raw.length > 0) && ((await import('node:fs')).statSync(`${DATA}/secrets.bin`).mode & 0o777) === 0o600, '文件权限 600')

// —— 5. 登录后开始同步 ——
const first = await waitFor(async () => { const s = await floatState(float); return s.view === 'word' ? s : null }, '登录后浮窗开始出词', 40000)
ok(true, `登录后浮窗出词：${first.word.word}`)

// —— 6. 退出登录 ——
await settings.evaluate(() => window.api.settings.logout())
await waitFor(async () => (await auth()).state === 'none', '退出登录', 5000)
ok(!existsSync(`${DATA}/secrets.bin`), '退出登录后凭据文件已删除')
const s6 = await waitFor(async () => { const s = await floatState(float); return s.view === 'login' ? s : null }, '退出后浮窗提示登录', 8000)
ok(true, `退出后浮窗：「${s6.message}」`)
await browser.disconnect()
