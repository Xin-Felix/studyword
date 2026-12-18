// 本地词库模式：不登录，导入的词在线查释义（本机假的“有道”），查到的词出现在浮窗里，评分只留在本机。
// 自己起实例和假服务，不联网，不碰你的账号和正在用的那份。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { connect, floatState, localSettings, pageOf, seedLocalBook, sleep, startFakeYoudao, startInstance, waitFor } from './lib.mjs'
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const fake = await startFakeYoudao()
const app = startInstance({
  settings: localSettings(),
  seed: seedLocalBook(['alpha', 'bravo', 'zzmissing', 'charlie']),
  env: { STUDYWORD_LOOKUP_URL: fake.url },
  pagePort: 9539,
  inspectPort: 9540
})
try {
  const browser = await waitFor(async () => { try { return await connect(9539) } catch { return null } }, '页面调试端口可连', 30000, 500)
  const float = await pageOf(browser, 'float.html')
  const st = () => floatState(float)
  // 1. 自己去查，查到之后浮窗出词
  const s1 = await waitFor(async () => { const s = await st(); return s.view === 'word' ? s : null }, '浮窗出词（词是在线查到的）', 30000, 300)
  ok(s1.view === 'word' && /的自编释义/.test(s1.word.senses[0].cn), `浮窗出词：${s1.word.word}，释义「${s1.word.senses[0].cn}」来自假服务`)
  ok(s1.word.id.startsWith('local:') && s1.word.lookup === 'ok', '词是本地词库里的（local: 开头，已查到）')
  ok(s1.word.ipaUs === 'ˈfeɪk' && s1.word.audioUs.startsWith(`${fake.url}/dictvoice?audio=`), '音标和发音地址写进了词里')
  ok(s1.word.examples?.length === 1 && s1.word.examples[0].en.includes('<vocab>'), '例句带上了，目标词被标出来')
  ok(
    s1.word.synonyms?.[0]?.words?.[0] === `${s1.word.word}-syno` && s1.word.forms?.[0]?.word === `${s1.word.word}ish` && s1.word.etymology === `${s1.word.word} 的自编词源说明`,
    '近义词、词形变化、词源也跟着查词一起写进了词里（真实链路，不是单测直接调 parseYoudao）'
  )
  // 真实环境下（不是这里测的假服务）有道的发音地址是 https://dict.youdao.com/dictvoice?...，
  // 内容安全策略必须放行这个域名，点发音才会有声音（曾经漏掉，CSP 只认了扇贝的 *.baydn.com，点了没反应也不报错）
  const cspViolations = await float.evaluate(async () => {
    const v = []
    const onViolation = (e) => v.push(`${e.violatedDirective} ${e.blockedURI}`)
    document.addEventListener('securitypolicyviolation', onViolation)
    new Audio('https://dict.youdao.com/dictvoice?audio=test').play().catch(() => {})
    await new Promise((r) => setTimeout(r, 300))
    document.removeEventListener('securitypolicyviolation', onViolation)
    return v
  })
  ok(cspViolations.length === 0, `内容安全策略放行有道的发音地址 dict.youdao.com：${JSON.stringify(cspViolations)}`)
  // 2. 等所有词都处理完（3 个查得到，1 个查不到），然后看请求
  await waitFor(async () => fake.hits.length >= 4, '四个词都问过一遍', 20000, 300)
  await sleep(1500)
  ok(fake.hits.length === 4, `一共只发了 ${fake.hits.length} 个请求（4 个词各 1 次，没有重复）`)
  ok(fake.hits.every((h) => /^StudyWord\/\d+\.\d+\.\d+ /.test(h.ua) && !h.cookie), `请求带自己的 User-Agent（${fake.hits[0]?.ua}），没有 cookie`)
  const gaps = fake.hits.slice(1).map((h, i) => h.at - fake.hits[i].at)
  ok(gaps.every((g) => g >= 550), `相邻请求至少隔 0.6 秒：${gaps.join(', ')} 毫秒`)
  // 3. 查不到的词不出现在浮窗里
  const seen = new Set()
  for (let i = 0; i < 12; i++) {
    await float.evaluate(() => window.api.float.next())
    await sleep(150)
    seen.add((await st()).word?.word)
  }
  ok(!seen.has('zzmissing') && seen.size >= 2, `换了 12 次词，只出现查到的词：${[...seen].join('、')}`)
  const lw = JSON.parse(readFileSync(join(app.data, 'local-words.json'), 'utf8'))
  const book = lw.books['local-mine-1'].words
  ok(book['local:zzmissing'].lookup === 'missing' && book['local:alpha'].lookup === 'ok', '查不到的词标成 missing，查到的标成 ok')
  // 4. 评分：只留在本机，不进扇贝的发件箱；本地词库模式走 FSRS，不再碰 Leitner 的盒子字段
  const before = await st()
  await float.evaluate(() => window.api.float.rate('known'))
  await waitFor(async () => (await st()).seq > before.seq, '评分后换词', 5000)
  ok((await st()).lastRating === 'known', '评分照常记下')
  await sleep(300)
  ok(!existsSync(join(app.data, 'outbox.json')) || JSON.parse(readFileSync(join(app.data, 'outbox.json'), 'utf8')).items?.length === 0, '评分没有进扇贝的发件箱')
  // progress.json 的写盘有节流（2 秒内的多次 save 会合并），读之前要等它真的落盘，不能只 sleep 固定时间
  const progressOf = (id) => waitFor(async () => JSON.parse(readFileSync(join(app.data, 'progress.json'), 'utf8')).items[id] ?? null, `progress.json 写出 ${id} 的评分`, 5000, 300)
  const p1 = await progressOf(before.word.id)
  ok(p1.fsrs !== undefined && p1.box === 0, `本地词库模式的评分走 FSRS，不碰盒子字段：fsrs=${JSON.stringify(p1.fsrs)}，box=${p1.box}`)
  // 5. “简单”按钮：本地词库模式独有的第四档评分，映射到 FSRS 的 Easy，正常记下、不报错
  const beforeEasy = await st()
  const t0 = Date.now()
  await float.evaluate(() => window.api.float.rate('easy'))
  await waitFor(async () => (await st()).seq > beforeEasy.seq, '评分后换词', 5000)
  ok((await st()).lastRating === 'easy', '“简单”评分照常记下')
  const p2 = await waitFor(async () => { const p = JSON.parse(readFileSync(join(app.data, 'progress.json'), 'utf8')).items[beforeEasy.word.id]; return p?.due > t0 ? p : null }, `progress.json 写出 ${beforeEasy.word.id} 的“简单”评分（due 更新到 t0 之后）`, 5000, 300)
  ok(p2.fsrs !== undefined && p2.box === 0, `“简单”评分同样走 FSRS，不碰盒子字段：fsrs=${JSON.stringify(p2.fsrs)}`)
  ok(p2.due > t0, `算出了下次复习时间，晚于评分那一刻：due=${p2.due}`)
  // 6. 隔离：没有动扇贝那一路的词库文件
  ok(!existsSync(join(app.data, 'words.json')), '扇贝词库文件（words.json）没有被创建或修改')
  await browser.disconnect()
} catch (e) {
  ok(false, `脚本出错：${e.message}`)
} finally {
  app.stop()
  await fake.close()
}
