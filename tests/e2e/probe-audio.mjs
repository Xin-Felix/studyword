// 音频真的能解码播放吗：用静音方式加载单词(mp3)、普通例句(aac)、真题例句(mp3)的真实地址，
// 检查内容安全策略没有拦截，且 0.85 倍速 + 保持音调能正常推进播放进度。
import { readFileSync } from 'node:fs'
import { connect, pageOf } from './lib.mjs'

const DATA = process.env.STUDYWORD_USER_DATA || '/private/tmp/studyword-userdata'
const words = Object.values(JSON.parse(readFileSync(`${DATA}/words.json`, 'utf8')).words)
const pick = (pred) => words.find(pred)
const wordUrl = pick((w) => w.audioUs).audioUs
const normal = pick((w) => w.examples?.some((e) => e.kind === 'normal' && e.audioUs)).examples.find((e) => e.kind === 'normal' && e.audioUs)
const exam = pick((w) => w.examples?.some((e) => e.kind === 'exam' && e.audioUs)).examples.find((e) => e.kind === 'exam' && e.audioUs)
const cases = [
  ['单词发音', wordUrl, 1],
  ['普通例句', normal.audioUs, 0.85],
  ['真题例句', exam.audioUs, 0.85]
]

const browser = await connect()
const float = await pageOf(browser, 'float.html')
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }

const result = await float.evaluate(async (cases) => {
  const violations = []
  document.addEventListener('securitypolicyviolation', (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`))
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const out = []
  for (const [name, url, rate] of cases) {
    const a = new Audio(url)
    a.muted = true // 静音：只验证能解码和推进，不出声
    a.preservesPitch = true
    a.playbackRate = rate
    let error = null
    a.addEventListener('error', () => (error = `code ${a.error?.code} ${a.error?.message}`))
    try {
      await Promise.race([new Promise((res) => a.addEventListener('canplay', res, { once: true })), wait(10000).then(() => { throw new Error(error || '10 秒内没有加载完') })])
      await a.play()
      await wait(700)
      out.push({ name, ext: new URL(url).pathname.split('.').pop(), ready: a.readyState, duration: Number(a.duration.toFixed(2)), time: Number(a.currentTime.toFixed(2)), rate: a.playbackRate, pitch: a.preservesPitch, error })
      a.pause()
    } catch (e) {
      out.push({ name, ext: new URL(url).pathname.split('.').pop(), failed: String(e.message || e), error })
    }
  }
  return { out, violations }
}, cases)

for (const r of result.out) {
  console.log(JSON.stringify(r))
  ok(!r.failed && r.ready >= 3 && r.duration > 0.3 && r.time > 0.2, `${r.name}（${r.ext}）能解码并推进播放：时长 ${r.duration}s，已播 ${r.time}s，倍速 ${r.rate}`)
}
ok(result.violations.length === 0, `内容安全策略没有拦截音频 ${JSON.stringify(result.violations)}`)
await browser.disconnect()
