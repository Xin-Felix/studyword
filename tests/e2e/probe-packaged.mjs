// 打包版端到端：真实的“粘贴 token 登录 → 加密存储 → 同步 → 出词”。
// 打包版不认 STUDYWORD_DEV_TOKEN / STUDYWORD_USER_DATA / STUDYWORD_E2E，所以走的是真实路径，
// 设置窗口也会真的弹出来（脚本里会在用完后关掉）。
import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { connect, floatState, osWindows, pageOf, sleep, waitFor, realToken } from './lib.mjs'

const DATA = join(homedir(), 'Library/Application Support/StudyWord')
const token = realToken()
const browser = await connect()
const float = await pageOf(browser, 'float.html')
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }

await float.evaluate(() => window.api.float.openSettings())
const settings = await pageOf(browser, 'settings.html')
await sleep(800)
ok(osWindows().some((w) => w.layer === 0 && w.bounds.Width === 620), '设置窗口真的弹出来了（普通窗口层级）')

const r = await settings.evaluate((t) => window.api.settings.loginWithToken(t), token)
ok(!r.error && r.state === 'ok', '粘贴 token 登录成功')
const raw = readFileSync(join(DATA, 'secrets.bin'))
ok(raw.subarray(0, 5).toString() === 'enc1:' && !raw.includes(Buffer.from(token.slice(0, 40))), `打包版用系统钥匙串加密保存（${raw.subarray(0, 5)}），文件里没有明文`)
ok((statSync(join(DATA, 'secrets.bin')).mode & 0o777) === 0o600, '凭据文件权限 600')

const first = await waitFor(async () => { const s = await floatState(float); return s.view === 'word' ? s : null }, '开始出词', 60000)
ok(true, `登录后浮窗开始出词：${first.word.word}`)
const t0 = Date.now()
await waitFor(async () => { const s = await settings.evaluate(() => window.api.settings.getSync()); return s.phase === 'idle' && s.lastBookSync > 0 && s.lastTodaySync > 0 && s.extrasTotal > 0 && s.extrasDone === s.extrasTotal ? s : null }, '同步全部完成', 400000, 2000)
const sync = await settings.evaluate(() => window.api.settings.getSync())
ok(true, `首次同步完成，用时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒，例句 ${sync.extrasDone}/${sync.extrasTotal}`)
const stats = await settings.evaluate(() => window.api.settings.getStats())
ok(stats.totalWords === 6543 && stats.poolSize === 1000, `词库 ${stats.totalWords} 词，今日词池 ${stats.poolSize}`)
ok(existsSync(join(DATA, 'words.json')), '词库已落盘')
await browser.disconnect()
