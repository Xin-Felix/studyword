#!/usr/bin/env node
// 生成 README 用的截图（docs/*.png）。
// 全是编造的示例数据：在本机 Chrome 里打开构建好的 out/renderer/{float,settings}.html，
// 用桩对象代替 window.api。不启动 Electron，不读任何真实数据，也不联网。
//
// 用法：npm run build && node scripts/docs-screenshots.mjs [输出目录，默认 docs]
// 需要本机装了 Chrome；不在默认位置时用环境变量 CHROME_PATH 指定。
// 界面加了、改了设置页的某一页之后，重新跑一遍，再把 README 里引用的图对一下。
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import ts from 'typescript'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = resolve(process.argv[2] ?? join(root, 'docs'))
const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// 设置的默认值直接读 src/shared/settings.ts，不在这里抄一份，改了默认值截图会自己跟上
const loadTs = async (rel) => {
  const js = ts.transpileModule(readFileSync(join(root, rel), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
}
const { DEFAULT_SETTINGS } = await loadTs('src/shared/settings.ts')
const VERSION = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version

// 固定“现在”和时区：每次生成的日期、“还有约 80 天”都一样，截图只有在界面真的变了才会变
const NOW = Date.parse('2026-12-11T14:10:51+08:00')
const MIN = 60_000
const DAY = 86_400_000

// —— 示例数据（单词、释义、例句、词频、账号、词书、统计都是编的，不是扇贝的内容）——
const WORD = {
  id: 'demo-1', word: 'resilient', ipaUs: '/rɪˈzɪliənt/', ipaUk: '/rɪˈzɪliənt/', audioUs: '', audioUk: '',
  senses: [{ pos: 'adj.', cn: '有韧性的；能迅速恢复的', en: '' }, { pos: 'adj.', cn: '（材料）有弹性的', en: '' }],
  familiarity: 3, unit: '',
  examples: [
    { kind: 'exam', en: 'Children are often more <vocab>resilient</vocab> than adults expect.', cn: '孩子往往比大人以为的更有韧性。' },
    { kind: 'normal', en: 'The town proved <vocab>resilient</vocab> after the flood.', cn: '洪水过后，这座小镇很快恢复了元气。' }
  ],
  freq: { count: 6, years: '86-26', kind: '考研' }
}
// 本地词库模式：在线查到的词，带近义词/词形变化/词源，FSRS 多出的第四个“简单”按钮也在这张图里
const LOCAL_WORD = {
  id: 'local:abandon', word: 'abandon', ipaUs: '/əˈbændən/', ipaUk: '/əˈbændən/', audioUs: '', audioUk: '',
  senses: [{ pos: 'vt.', cn: '放弃；抛弃', en: '' }],
  familiarity: 0, unit: '', lookup: 'ok',
  examples: [{ kind: 'normal', en: 'They had to <vocab>abandon</vocab> the car in the snow.', cn: '他们不得不把车丢在雪地里。' }],
  synonyms: [{ pos: 'v.', words: ['desert', 'forsake'], cn: '遗弃；放弃' }],
  forms: [{ pos: 'n.', word: 'abandonment', cn: '放弃；遗弃' }],
  etymology: '源自古法语 abandoner，字面意为"交由……处置"。'
}
// 月历截图用：编几天不同的学习量，让热力图深浅看得出差别；11 号是截图里的“今天”，
// 走 stats.today（下面 demo() 里那份 48 个），这里不用重复编
const MONTH_STATS = Object.fromEntries(
  [[2, 5], [3, 12], [5, 40], [6, 18], [7, 0], [9, 25], [10, 33]].map(([day, shown]) => [
    `2026-12-${String(day).padStart(2, '0')}`,
    { shown, known: Math.round(shown * 0.6), vague: Math.round(shown * 0.15), unknown: shown - Math.round(shown * 0.6) - Math.round(shown * 0.15), easy: 0 }
  ])
)
const LOOK = { floatScale: 1, floatOpacity: 0.95, floatBg: null, floatFg: null }
// 外观页和 float-custom.png 用同一组自定义值
const CUSTOM_LOOK = { floatScale: 1, floatOpacity: 0.9, floatBg: '#1f3a5f', floatFg: '#f2f7ff' }
const floatState = (over = {}) => ({
  view: 'word', message: '', word: WORD, exampleIndex: 0, expanded: false, pinned: false, paused: [],
  mode: 'browse', recallFirst: 'word', accent: 'us', sentenceRate: 0.85, look: LOOK,
  notice: null, update: null, lastRating: null, seq: 1, ...over
})
const demo = (settings = {}) => ({
  now: NOW,
  floatState: floatState(),
  settings: { ...DEFAULT_SETTINGS, ...settings },
  auth: { state: 'ok', expiresAt: NOW + 80 * DAY, book: { id: 'demo', name: '示例词书', dictionaryId: 'demo', total: 3200 } },
  sync: { phase: 'idle', done: 0, total: 0, lastBookSync: NOW - 55 * MIN, lastTodaySync: NOW - 5 * MIN, extrasDone: 0, extrasTotal: 0 },
  stats: { today: { shown: 48, known: 31, vague: 9, unknown: 8, easy: 0 }, boxes: [5, 8, 12, 17, 14, 9], totalWords: 320, poolSize: 96 },
  monthStats: MONTH_STATS,
  writeback: { pending: 0, todayWords: 0, lastAt: 0 },
  update: { state: 'latest', current: VERSION, latest: VERSION, publishedAt: NOW - 2 * DAY, checkedAt: NOW - 3 * MIN },
  // 截图里用全新用户的状态（还没有词书）：词书市场会自动展开，截图能一次看到市场长什么样
  library: { books: [] },
  lookup: { state: 'idle', ready: 0, missing: 0, pending: 0 },
  // 词书市场的目录，和真实数据同一套 id/分类，方便对账；词数用示例数字，不用去读真实的词表文件
  catalog: [
    { id: 'cet4', name: '大学英语四级', desc: '四级核心词汇，大学英语四级考试大纲范围', category: 'exam', count: 3837 },
    { id: 'cet6', name: '大学英语六级', desc: '六级核心词汇，大学英语六级考试大纲范围', category: 'exam', count: 5396 },
    { id: 'kaoyan', name: '考研英语', desc: '全国硕士研究生入学考试英语科目核心词汇', category: 'exam', count: 4801 },
    { id: 'toefl', name: '托福（TOEFL）', desc: 'TOEFL 考试核心词汇', category: 'abroad', count: 6951 },
    { id: 'ielts', name: '雅思（IELTS）', desc: 'IELTS 考试核心词汇', category: 'abroad', count: 5013 },
    { id: 'gre', name: 'GRE', desc: 'GRE 考试核心词汇', category: 'abroad', count: 7479 }
  ]
})

// 在页面里运行：用桩代替预加载脚本提供的 window.api，并固定 Date.now
function installStub(d) {
  Date.now = () => d.now
  const noop = () => {}
  const off = () => noop
  window.api = {
    float: {
      getState: async () => d.floatState, onState: off, onPlay: off,
      hover: noop, resize: noop, rate: noop, next: noop, togglePin: noop, cycleExample: noop,
      dragStart: noop, dragMove: noop, dragEnd: noop, openSettings: noop, openUpdate: noop
    },
    settings: {
      getSettings: async () => d.settings, setSettings: async () => d.settings, onSettings: off, resetPosition: async () => {},
      getAuth: async () => d.auth, onAuth: off, loginWithWindow: async () => d.auth, loginWithToken: async () => d.auth, logout: async () => d.auth,
      getSync: async () => d.sync, onSync: off, startSync: async () => {}, getStats: async () => d.stats,
      getStatsMonth: async () => d.monthStats,
      getWriteback: async () => d.writeback, onWriteback: off, flushWriteback: async () => {},
      getUpdate: async () => d.update, checkUpdate: async () => d.update, onUpdate: off, openLink: async () => {},
      getLocal: async () => d.library, onLocal: off, importWords: async () => ({ bookId: 'local-mine-1', name: '我的词库', added: 0, rejected: 0, duplicates: 0 }),
      removeBook: async () => true, getLookup: async () => d.lookup, onLookup: off, retryLookup: async () => {}, retryMissing: async () => 0,
      getCatalog: async () => d.catalog, importBuiltinList: async () => ({ bookId: 'local-list-cet4', name: '大学英语四级', added: 0, rejected: 0, duplicates: 0 })
    }
  }
}

// —— 要生成哪些图 ——
const FLOAT_SHOTS = [
  { file: 'float-collapsed.png', scheme: 'light', state: {} },
  { file: 'float-expanded.png', scheme: 'light', state: { expanded: true } },
  { file: 'float-expanded-dark.png', scheme: 'dark', state: { expanded: true } },
  { file: 'float-recall.png', scheme: 'light', state: { mode: 'recall', recallFirst: 'word' } },
  { file: 'float-custom.png', scheme: 'light', state: { expanded: true, look: CUSTOM_LOOK } },
  { file: 'float-local.png', scheme: 'light', state: { expanded: true, word: LOCAL_WORD } },
  // 还没选词库来源：不是 word 视图，走 MessageView（没有 .row），等的选择器不一样
  { file: 'float-choose.png', scheme: 'light', state: { view: 'choose', word: null, message: '还没有选词库来源，点击去设置里选扇贝账号还是本地词库' }, selector: '.card .message' }
]
// 设置页一次只显示一个标签页，一页一张图（id 和 SettingsApp.vue 里的 TABS 一致）
const SETTINGS_SHOTS = [
  { tab: 'account', file: 'settings-account.png', settings: {} },
  { tab: 'library', file: 'settings-library.png', settings: { source: 'local', localBookId: null } },
  { tab: 'study', file: 'settings-study.png', settings: {} },
  { tab: 'look', file: 'settings-look.png', settings: CUSTOM_LOOK },
  { tab: 'behavior', file: 'settings-behavior.png', settings: {} },
  { tab: 'stats', file: 'settings-stats.png', settings: {} },
  { tab: 'about', file: 'settings-about.png', settings: {} }
]

if (!existsSync(join(root, 'out/renderer/settings.html'))) throw new Error('还没有构建：先运行 npm run build')
if (!existsSync(chrome)) throw new Error(`找不到 Chrome：${chrome}（用环境变量 CHROME_PATH 指定）`)
mkdirSync(outDir, { recursive: true })

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--allow-file-access-from-files', '--hide-scrollbars'] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 打开一个渲染页面，装好桩；页面里有未捕获的报错就算失败（多半是界面用了桩里还没有的接口） */
async function open(name, data, { scheme, width, height, scale }) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewport({ width, height, deviceScaleFactor: scale })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
  await page.emulateTimezone('Asia/Shanghai')
  await page.evaluateOnNewDocument(installStub, data)
  await page.goto(pathToFileURL(join(root, 'out/renderer', `${name}.html`)).href)
  return { page, check: () => { if (errors.length) throw new Error(`${name}.html 报错：${errors[0]}`) } }
}

const report = (file) => console.log(`${file}  ${Math.round(statSync(join(outDir, file)).size / 1024)} KB`)

try {
  for (const s of FLOAT_SHOTS) {
    const { page, check } = await open('float', { ...demo(), floatState: floatState(s.state) }, { scheme: s.scheme, width: 560, height: 720, scale: 2 })
    await page.waitForSelector(s.selector ?? '.card .row')
    await page.evaluate(() => document.fonts.ready)
    await sleep(250)
    check()
    // 只截卡片本身，四角透明
    await (await page.$('.card')).screenshot({ path: join(outDir, s.file), omitBackground: true })
    report(s.file)
    await page.close()
  }
  for (const s of SETTINGS_SHOTS) {
    const { page, check } = await open('settings', demo(s.settings), { scheme: 'light', width: 620, height: 1400, scale: 1.5 })
    await page.waitForSelector('#panel-account .section')
    await page.evaluate((id) => document.getElementById(`tab-${id}`).click(), s.tab)
    await page.waitForFunction((id) => document.getElementById(`panel-${id}`)?.checkVisibility() && document.querySelector(`#panel-${id} .section`), {}, s.tab)
    await page.evaluate(() => document.fonts.ready)
    await sleep(300)
    check()
    // 从顶上的标题和标签栏开始，裁到这一页最后一块的下面一点
    const bottom = await page.evaluate((id) => Math.ceil(Math.max(...[...document.querySelectorAll(`#panel-${id} .section`)].map((e) => e.getBoundingClientRect().bottom))) + 16, s.tab)
    await page.screenshot({ path: join(outDir, s.file), clip: { x: 0, y: 0, width: 620, height: bottom } })
    report(s.file)
    await page.close()
  }
} finally {
  await browser.close()
}
