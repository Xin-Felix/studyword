// 应用不使用摄像头、麦克风等：渲染页面请求这些权限时必须被拒绝。
// 需要应用已启动（见 tests/e2e/README.md）。
import { connect, pageOf } from './lib.mjs'

const browser = await connect()
const float = await pageOf(browser, 'float.html')
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }

const r = await float.evaluate(async () => {
  // 每一项都限时：被拒绝时有的接口会立刻抛错，有的会一直不返回，一直不返回也算“没有被授予”
  const within = (p, ms = 4000) => Promise.race([p, new Promise((res) => setTimeout(() => res('no-response'), ms))])
  const out = {}
  out.microphone = await within(navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'granted', (e) => `denied (${e.name})`))
  out.camera = await within(navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'granted', (e) => `denied (${e.name})`))
  out.notification = typeof Notification === 'undefined' ? 'unavailable' : await within(Notification.requestPermission())
  out.geolocation = await within(new Promise((res) => navigator.geolocation.getCurrentPosition(() => res('granted'), (e) => res(`denied (code ${e.code})`), { timeout: 3000 })))
  return out
})
console.log(JSON.stringify(r))
ok(r.microphone !== 'granted', `麦克风没有被授予（${r.microphone}）`)
ok(r.camera !== 'granted', `摄像头没有被授予（${r.camera}）`)
ok(r.notification !== 'granted', `通知没有被授予（${r.notification}）`)
ok(r.geolocation !== 'granted', `定位没有被授予（${r.geolocation}）`)
await browser.disconnect()
