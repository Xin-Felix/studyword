// 三件事：1）内容特别多的词展开后，评分按钮不会被顶出卡片看不见，中间内容自己滚；
// 2）展开后卡片头部有个设置按钮，点了能打开设置页；3）全新安装（没登录过扇贝、也没导过本地词库）
// 浮窗会提示去设置里选词库来源，不会直接假定你要登录扇贝。
// 自己起实例、自编的词，不联网，不碰你的账号和正在用的那份。
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { connect, pageOf, sleep, startInstance, waitFor } from './lib.mjs'
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }

// —— 1 和 2：内容特别多的本地词库词 + 设置按钮 ——
function seedHeavyLocalWord(dir) {
  const word = {
    id: 'local:aggregate', word: 'aggregate', ipaUs: '/ˈægrɪgət/', ipaUk: '/ˈægrɪgət/', audioUs: '', audioUk: '',
    // 本地词库模式的词熟悉度其实恒为 0、不会显示圆点，这里故意给非 0 测最坏情况（头部这一行最挤的时候，
    // 单词、音标、发音按钮、熟悉度圆点、设置按钮全都在）：真实触发这个问题的是扇贝模式里熟悉度不是 0 的长单词
    familiarity: 3, unit: '', lookup: 'ok',
    senses: Array.from({ length: 5 }, (_, i) => ({ pos: 'n.', cn: `第 ${i + 1} 条很长的释义内容，用来撑开卡片的高度，测试极端情况下滚动区域是否正常工作`, en: '' })),
    examples: [{ kind: 'normal', en: 'The full WGI volume shows how the six <vocab>aggregate</vocab> indicators are constructed across many countries.', cn: '展示了六项综合指标是如何构造起来的。' }],
    synonyms: Array.from({ length: 4 }, (_, i) => ({ pos: 'vi.', words: ['amount', 'concentrate', 'collect', 'mass', 'crowd'], cn: `第 ${i + 1} 组近义词的释义` })),
    forms: Array.from({ length: 6 }, (_, i) => ({ pos: 'adj.', word: `aggregate-form-${i}` })),
    etymology: '很长很长的词源说明文字，专门用来测试内容超过卡片最大高度时的滚动行为是否正常。'.repeat(6),
    freq: { count: 6, years: '86-26', kind: '考研' }
  }
  const data = { version: 2, current: 'local-mine-1', books: { 'local-mine-1': { book: { id: 'local-mine-1', name: '测试词库', dictionaryId: 'mine', total: 1 }, syncedAt: 0, words: { [word.id]: word } } } }
  writeFileSync(join(dir, 'local-words.json'), JSON.stringify(data))
}
const app1 = startInstance({
  settings: { visible: true, source: 'local', localBookId: 'local-mine-1', onlineLookup: false, intervalSec: 600, pauseOnIdle: false, hideOnMedia: false },
  seed: seedHeavyLocalWord, pagePort: 9561, inspectPort: 9562
})
try {
  const browser = await waitFor(async () => { try { return await connect(9561) } catch { return null } }, '页面调试端口可连', 30000, 500)
  const float = await pageOf(browser, 'float.html')
  await waitFor(async () => float.evaluate(() => window.api.float.getState().then((s) => s.view === 'word')), '浮窗出词', 20000)
  await float.mouse.move(200, 20)
  await waitFor(async () => float.evaluate(() => window.api.float.getState().then((s) => s.expanded)), '悬停展开', 5000)
  await sleep(300)

  const layout = await float.evaluate(() => {
    const card = document.querySelector('.card')
    const body = document.querySelector('.scroll-body')
    const actions = document.querySelector('.actions')
    const head = document.querySelector('.row.head')
    const settingsBtn = [...document.querySelectorAll('.row.head button')].find((b) => b.title === '设置')
    return {
      cardBottom: card.getBoundingClientRect().bottom,
      actionsBottom: actions.getBoundingClientRect().bottom,
      // 真正要紧的是窗口实际能看到的范围（html/body 是 overflow:hidden，card 本身没封顶的话
      // getBoundingClientRect 还是会报出它没被裁切之前的“理论”大小，看不出已经被窗口边界裁掉了）
      windowHeight: window.innerHeight,
      bodyScrollable: body.scrollHeight > body.clientHeight,
      headOverflowing: head.scrollWidth > head.clientWidth + 1, // +1 容忍亚像素舍入
      settingsBtnVisible: !!settingsBtn && settingsBtn.getBoundingClientRect().right <= card.getBoundingClientRect().right
    }
  })
  console.log('布局：', JSON.stringify(layout))
  ok(layout.bodyScrollable, '内容多到需要在中间区域滚动（不是正好塞得下）')
  ok(layout.actionsBottom <= layout.windowHeight + 0.5, `评分按钮在窗口可见范围内，没被顶出去（按钮底边 ${layout.actionsBottom.toFixed(1)} ≤ 窗口高度 ${layout.windowHeight}）`)
  ok(layout.cardBottom <= layout.windowHeight + 0.5, `卡片本身也没超出窗口可见范围（卡片底边 ${layout.cardBottom.toFixed(1)} ≤ 窗口高度 ${layout.windowHeight}）`)
  ok(!layout.headOverflowing, '单词这一行（含设置按钮）没有超出卡片宽度')
  ok(layout.settingsBtnVisible, '设置按钮完整显示在卡片范围内，没被裁掉')

  // 评分按钮即使内容很多也点得到、能生效
  const before = await float.evaluate(() => window.api.float.getState())
  await float.click('.actions .btn.known')
  await waitFor(async () => (await float.evaluate(() => window.api.float.getState())).seq > before.seq, '内容很多的词也能正常评分换词', 5000)
  ok(true, '评分按钮在内容很多时依然可点、能生效')

  // 点头部的设置按钮，确认打开了设置页。评分后鼠标没挪开过，收起态有个“评完分鼠标没离开就不会立刻
  // 又展开”的保护（见 controller.ts 的 suppressHover），要先移开再移回来，和真实用户操作一致
  await float.mouse.move(700, 650)
  await sleep(300)
  await float.mouse.move(200, 20)
  await waitFor(async () => float.evaluate(() => window.api.float.getState().then((s) => s.expanded)), '再次展开', 5000)
  await float.evaluate(() => [...document.querySelectorAll('.row.head button')].find((b) => b.title === '设置').click())
  await waitFor(async () => (await browser.pages()).some((p) => p.url().includes('settings.html')), '点头部设置按钮后，设置页打开了', 5000)
  ok(true, '展开卡片头部的设置按钮能打开设置页')

  await browser.disconnect()
} catch (e) {
  ok(false, `脚本出错（内容过多/设置按钮这部分）：${e.message}`)
} finally {
  app1.stop()
}

// —— 2.5：已经导过本地词库、但设置文件是老版本写的（没有 source 这一项）：自动识别成本地词库模式，
// 不会弹“请选择”打断已经在用的人（settings.json 里压根不写 source，让它走 normalizeSettings 的默认值 null）
function seedExistingLocalBook(dir) {
  const words = { 'local:hello': { id: 'local:hello', word: 'hello', ipaUs: '', ipaUk: '', audioUs: '', audioUk: '', familiarity: 0, unit: '', lookup: 'ok', senses: [{ pos: 'int.', cn: '你好', en: '' }] } }
  const data = { version: 2, current: 'local-mine-1', books: { 'local-mine-1': { book: { id: 'local-mine-1', name: '老用户的词库', dictionaryId: 'mine', total: 1 }, syncedAt: 0, words } } }
  writeFileSync(join(dir, 'local-words.json'), JSON.stringify(data))
  // 特意不在这里写 settings.json：等同于真实世界里“设置文件存在，但是本地词库模式上线前写的，没有 source 字段”
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ visible: true, localBookId: 'local-mine-1', onlineLookup: false, intervalSec: 600, pauseOnIdle: false, hideOnMedia: false }))
}
const app15 = startInstance({ seed: seedExistingLocalBook, pagePort: 9565, inspectPort: 9566 })
try {
  const browser = await waitFor(async () => { try { return await connect(9565) } catch { return null } }, '页面调试端口可连', 30000, 500)
  const float = await pageOf(browser, 'float.html')
  const s = await waitFor(async () => { const r = await float.evaluate(() => window.api.float.getState()); return r.view === 'word' ? r : null }, '老用户已经导过本地词库：直接显示词，不弹选择提示', 10000)
  ok(s.word?.word === 'hello', `自动识别成本地词库模式，直接出词：${s.word?.word}`)
  // settings.json 的写盘有节流（JsonFile 的 400ms 合并写入），要等自动识别真的把 source 写进去再读，
  // 不能读到的是种子文件本来就有的旧内容（这时候文件已经存在，只是还没被 source:'local' 这次写覆盖）
  const settingsAfter = await waitFor(async () => {
    try { const d = JSON.parse(readFileSync(join(app15.data, 'settings.json'), 'utf8')); return d.source === 'local' ? d : null } catch { return null }
  }, 'settings.json 里 source 被自动识别写成 local', 5000, 300)
  ok(settingsAfter.source === 'local', `设置文件里 source 被悄悄补成了 local：${settingsAfter.source}`)
  await browser.disconnect()
} catch (e) {
  ok(false, `脚本出错（老用户自动识别这部分）：${e.message}`)
} finally {
  app15.stop()
}

// —— 3：全新安装，没登录过扇贝也没导过本地词库，提示去设置里选 ——
const app2 = startInstance({ settings: { visible: true }, pagePort: 9563, inspectPort: 9564 })
try {
  const browser = await waitFor(async () => { try { return await connect(9563) } catch { return null } }, '页面调试端口可连', 30000, 500)
  const float = await pageOf(browser, 'float.html')
  const s = await waitFor(async () => { const r = await float.evaluate(() => window.api.float.getState()); return r.view === 'choose' ? r : null }, '全新安装：浮窗提示选词库来源', 10000)
  ok(s.message.includes('设置') && s.message.includes('扇贝') && s.message.includes('本地词库'), `提示文案提到设置、扇贝、本地词库：${s.message}`)
  const btnText = await float.evaluate(() => document.querySelector('.message button')?.textContent.trim())
  ok(btnText === '打开设置', `按钮文案是“打开设置”，不是“登录扇贝”：${btnText}`)
  await float.evaluate(() => document.querySelector('.message button').click())
  await waitFor(async () => (await browser.pages()).some((p) => p.url().includes('settings.html')), '点按钮后设置页打开了', 5000)
  ok(true, '全新安装的提示按钮能打开设置页')
  await browser.disconnect()
} catch (e) {
  ok(false, `脚本出错（全新安装这部分）：${e.message}`)
} finally {
  app2.stop()
}
