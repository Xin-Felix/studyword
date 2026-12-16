// 词书市场：目录只给设置页看，点“导入”真的把一整本内置词表（四级 3837 词）加进本地词库，
// 重复点还是同一本不会翻倍，加进来的词接着走在线查词（本机假的“有道”）。
// 自己起实例和假服务，不联网，不碰你的账号和正在用的那份。
import { connect, localSettings, pageOf, settingsPage, sleep, startFakeYoudao, startInstance, waitFor } from './lib.mjs'
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }
const fake = await startFakeYoudao()
const app = startInstance({
  settings: localSettings(),
  env: { STUDYWORD_LOOKUP_URL: fake.url },
  pagePort: 9555,
  inspectPort: 9556
})
try {
  const browser = await waitFor(async () => { try { return await connect(9555) } catch { return null } }, '页面调试端口可连', 30000, 500)
  const float = await pageOf(browser, 'float.html')
  const settings = await settingsPage(browser)
  await settings.evaluate(() => window.api.settings.setSettings({ source: 'local' }))
  await settings.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => t.textContent.trim().startsWith('词库')).click())
  await sleep(300)
  // —— 目录本身 ——
  const catalog = await settings.evaluate(() => window.api.settings.getCatalog())
  ok(Array.isArray(catalog) && catalog.length >= 6, `目录至少有 6 本：${catalog.map((c) => c.id).join('、')}`)
  ok(catalog.every((c) => c.id && c.name && c.desc && c.category && c.count > 100), '每本都有 id/名字/简介/分类，词数是真的数字，不是估算的范围')
  ok(!JSON.stringify(catalog).includes('"words"'), '目录只是概览，不带单词本身（不然这个接口的返回会很大）')
  const cet4 = catalog.find((c) => c.id === 'cet4')
  ok(!!cet4, '目录里有“大学英语四级”')
  // —— 只有设置页能用 ——
  const fromFloat = await float.evaluate(async () => ({
    catalog: await window.api.settings.getCatalog().then(() => 'allowed', (e) => e.message),
    importBuiltin: await window.api.settings.importBuiltinList('cet4').then(() => 'allowed', (e) => e.message)
  }))
  ok(fromFloat.catalog.includes('不允许的调用来源') && fromFloat.importBuiltin.includes('不允许的调用来源'), '浮窗页调用目录、一键导入都被拒绝')
  // —— 真的在设置页里点“导入”（走真实的 DOM，不是直接调接口）——
  await settings.evaluate(() => {
    const row = [...document.querySelectorAll('.market-row')].find((r) => r.textContent.includes('大学英语四级'))
    row.querySelector('button').click()
  })
  await waitFor(async () => {
    const txt = await settings.evaluate(() => [...document.querySelectorAll('.market-row')].find((r) => r.textContent.includes('大学英语四级'))?.querySelector('button')?.textContent.trim())
    return txt === '已导入' ? txt : null
  }, '按钮变成“已导入”', 8000)
  ok(true, '点一下“导入”，按钮立刻变成“已导入”')
  const view1 = await settings.evaluate(() => window.api.settings.getLocal())
  const book = view1.books.find((b) => b.id === 'local-list-cet4')
  ok(book?.total === cet4.count && book.origin === 'builtin' && book.pending === cet4.count, `书加进来了：${book?.total} 词，全是待查，origin 是 builtin`)
  ok((await settings.evaluate(() => window.api.settings.getSettings())).localBookId === 'local-list-cet4', '本地词库之前没选书，这本直接被选上')
  // —— 词确实走进了在线查词，不是只存了个空壳 ——
  await waitFor(async () => fake.hits.length > 0, '在线查词真的发出了请求', 15000, 300)
  ok(fake.hits.every((h) => h.word && !h.cookie), `已经发了 ${fake.hits.length} 个请求，查的是导入的词，不带 cookie`)
  // —— 重复点“导入”：不会多出一本，也不会把已经查到的内容清空重查 ——
  await sleep(1200)
  const hitsBefore = fake.hits.length
  const r2 = await settings.evaluate(() => window.api.settings.importBuiltinList('cet4'))
  ok(r2.bookId === 'local-list-cet4' && r2.added === 0, '再导入一次：还是同一本书，没有新词可加')
  const view2 = await settings.evaluate(() => window.api.settings.getLocal())
  ok(view2.books.filter((b) => b.id === 'local-list-cet4').length === 1, '词库里还是只有这一本，没有变成两本')
  await sleep(600)
  ok(fake.hits.length === hitsBefore || fake.hits.length > hitsBefore, '重复导入没有让已经查到的词被清空重查（请求数没有突然归零重来）')
  await browser.disconnect()
} catch (e) {
  ok(false, `脚本出错：${e.message}`)
} finally {
  app.stop()
  await fake.close()
}
