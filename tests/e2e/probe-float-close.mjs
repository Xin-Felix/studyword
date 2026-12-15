// 浮窗有焦点时按 Cmd+W（菜单“窗口 → 关闭”）不能把浮窗关掉，而应用退出时窗口要能正常关。
// 自己起一个应用实例（临时数据目录、带主进程调试端口），不需要登录，也不碰正在用的那份。
// 怎么模拟 Cmd+W：macOS 上它是系统向有焦点的窗口发 performClose:，Electron 的 win.close() 内部调的就是 [window performClose:nil]，
// 两者走同一条 close 事件；而菜单项在没有键盘焦点的测试实例里 click() 什么也不做，所以直接调 win.close()，菜单只检查有没有这一项。
// 没有真的按键盘：要看真实按键，装好后在浮窗有焦点时按一下 Cmd+W。
// 用法：node probe-float-close.mjs        要测别处的构建：APP_DIR=/path/to/repo node probe-float-close.mjs
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import WebSocket from 'ws'
import { sleep, waitFor } from './lib.mjs'
const here = dirname(fileURLToPath(import.meta.url))
const appDir = process.env.APP_DIR || join(here, '../..')
const INSPECT = Number(process.env.INSPECT_PORT || 9534)
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const bin = join(appDir, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron')
// 浮窗设成不显示：测试时不在屏幕角落冒出一张卡片；“关闭被拦下”和窗口显不显示无关
const data = mkdtempSync(join(tmpdir(), 'sw-close-'))
writeFileSync(join(data, 'settings.json'), JSON.stringify({ visible: false }))
const child = spawn(bin, ['.', `--remote-debugging-port=${INSPECT - 1}`, `--inspect=${INSPECT}`], {
  cwd: appDir,
  stdio: 'ignore',
  env: { ...process.env, STUDYWORD_E2E: '1', STUDYWORD_USER_DATA: data }
})
/** 在主进程里执行一段表达式（通过 Node 调试协议），返回它的值；连接中途断开（比如应用退出了）返回 undefined */
async function mainEval(expression) {
  const targets = await (await fetch(`http://127.0.0.1:${INSPECT}/json`)).json()
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject) })
  return new Promise((resolve, reject) => {
    ws.once('close', () => resolve(undefined))
    ws.once('message', (m) => {
      ws.close()
      const r = JSON.parse(m).result
      r.exceptionDetails ? reject(new Error(r.exceptionDetails.exception?.description ?? 'eval 出错')) : resolve(r.result.value)
    })
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
  })
}
const E = "process.mainModule.require('electron')"
const FLOAT = `${E}.BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('float.html'))`
const CLOSE_ITEM = `(() => {
  const walk = (items) => items.flatMap((i) => [i, ...(i.submenu ? walk(i.submenu.items) : [])])
  return walk(${E}.Menu.getApplicationMenu().items).find((i) => i.role === 'close')
})()`
const SETTINGS = `${E}.BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('settings.html'))`
const exited = new Promise((resolve) => child.once('exit', resolve))
const alive = async () => (await mainEval(`(() => { const w = ${FLOAT}; return !!w && !w.isDestroyed() })()`)) === true
try {
  await waitFor(async () => { try { return await mainEval(`!!(${FLOAT})`) } catch { return false } }, '浮窗窗口建好', 30000, 500)
  ok(true, '实例已启动，主进程可以连上')
  ok((await mainEval(`!!(${CLOSE_ITEM})`)) === true, '应用菜单里有“关闭”（Cmd+W）这一项：这正是浮窗会被关掉的原因')
  // 1. 直接关窗口
  await mainEval(`(${FLOAT}).close()`)
  await sleep(500)
  ok(await alive(), '对浮窗调用 close()（等同 Cmd+W）被拦下，浮窗还在')
  // 2. 设置窗口照常能用 Cmd+W 关掉
  await mainEval(`(${FLOAT}).webContents.executeJavaScript('window.api.float.openSettings()')`)
  await waitFor(async () => (await mainEval(`!!(${SETTINGS})`)) === true, '设置窗口建好', 10000)
  await mainEval(`(${SETTINGS}).close()`)
  await waitFor(async () => (await mainEval(`!(${SETTINGS})`)) === true, '设置窗口被关掉', 5000)
  ok(true, '设置窗口的 close() 照常有效，仍然关得掉（它的 Cmd+W 不受影响）')
  ok(await alive(), '关设置窗口没有连带关掉浮窗')
  // 3. 应用退出时窗口不能拦着
  await mainEval(`${E}.app.quit()`)
  const code = await Promise.race([exited.then(() => 'exited'), sleep(8000).then(() => 'timeout')])
  ok(code === 'exited', '应用退出（app.quit）后进程正常结束，浮窗没有挡住退出')
} catch (e) {
  ok(false, `脚本出错：${e.message}`)
} finally {
  if (child.exitCode === null) child.kill('SIGKILL')
}
