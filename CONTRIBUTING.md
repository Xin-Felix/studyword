# 参与贡献

欢迎提 Issue 和 Pull Request。开始前请先看下面的“红线”。

## 红线：不要提交这些东西

这个项目读取的是用户自己的扇贝账号，仓库公开，所以：

1. **任何凭据或账号信息**：`auth_token`、Cookie、手机号、验证码、用户名、session id，包括接口调试工具（Apifox、Postman、HAR 文件）的导出文件。`.gitignore` 里已经排除了 `*.Apifox.json` 和 `.env*`，但不要依赖它。
2. **扇贝的内容**：词义、例句、译文、出处、音频，包括从接口里复制出来的“就几条”的样本。版权归扇贝及其词典授权方。
3. **能识别个人的数据**：你的词库文件、学习进度、截图里的桌面。

测试数据的做法见下面的“测试数据”。提交前可以用 `git diff --cached` 过一眼；如果不小心提交了，**不要只在新提交里删除**，旧提交仍在历史里，请先联系维护者处理历史。

## 开发环境

需要 Node 24 以上（本地词库模式用的 `ts-fsrs` v6 要求的版本）和 macOS（浮窗、托盘、端到端检查都依赖 macOS）。

```bash
npm install
# Electron 45 不再在 npm install 时自动下载二进制，需要手动拉一次（国内用镜像）
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js

npm run dev          # 开发模式，带热更新
npm test             # 单元测试
npm run typecheck    # 主进程和渲染进程的类型检查
npm run build        # 构建到 out/
npm run dist         # 打 dmg 到 dist/（Apple 芯片）
```

打包时 electron-builder 会下载 dmg 工具，国内网络下加：
`ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`

开发时的环境变量（只在未打包时生效）：

| 变量 | 作用 |
| --- | --- |
| `STUDYWORD_DEV_TOKEN` | 直接提供登录 token，只放内存，不落盘 |
| `STUDYWORD_USER_DATA` | 把数据目录指到别处，不碰真实数据 |
| `STUDYWORD_E2E=1` | 设置窗口和登录窗口只加载、不弹出，端到端测试用 |
| `STUDYWORD_UPDATE_URL` | 把“检查更新”读的接口换成别的地址（比如本机的假服务）；端到端测试用 |

调试时请务必设置 `STUDYWORD_USER_DATA`，避免改坏自己真实在用的数据。

## 测试

- `npm test`：单元测试，不联网，400 多个用例。覆盖解码器、接口客户端、字段映射、同步、写回扇贝的快照和失败处理、请求量、轮播控制器、复习调度、存储、登录、浮窗外观、检查更新、本地词库的导入和在线查词、打包脚本等。
- `npm run smoke`：连真实扇贝接口的只读冒烟测试，需要环境变量 `SHANBAY_AUTH_TOKEN`。
- `tests/e2e/`：端到端检查，用真实的 Electron 应用，说明见 [tests/e2e/README.md](tests/e2e/README.md)。仅限 macOS。

### 测试数据

仓库里的测试数据**不含任何扇贝内容**：

- 映射、同步、控制器的测试用的是编造的单词和句子（`zorble`、`plinth` 之类）。
- 解码器的对照测试有两类样本：一是服务端返回的真实密文，来自当天没有内容的接口（“今日新词”），解出来只有空结构；二是用同一套算法自己编码的、内容自编的密文，生成时已用扇贝网页端的原版解码脚本验证过能还原。

新增测试时请沿用这个做法：造假数据，不要拷贝真实响应。需要真实密文时，找一个返回空列表的接口。

## 更新 README 截图

`docs/` 里的截图用 `scripts/docs-screenshots.mjs` 生成：

```bash
npm run build
node scripts/docs-screenshots.mjs        # 默认写进 docs/，也可以传一个输出目录
```

它在本机 Chrome 里打开构建好的 `out/renderer/float.html` 和 `settings.html`，用**编造的示例数据**代替真实的 `window.api`：不启动 Electron，不读你的账号和词库，也不联网。设置页的每个标签页一张图，浮窗有收起、展开、深色、回忆模式、自定义外观几张。设置的默认值直接读 `src/shared/settings.ts`，“现在”和时区是固定的，所以只有界面真的变了，重新生成的图才会变。

- 设置页加了一页、或某一页的内容变了：重新跑一遍，再把 README 里引用的图和文字对一下。新增标签页时，还要在脚本的 `SETTINGS_SHOTS` 里加一项。
- 需要本机装了 Chrome；不在默认位置时用环境变量 `CHROME_PATH` 指定。字体用的是 macOS 的，请在 macOS 上生成。
- 界面里用到了桩里还没有的接口时，脚本会报“页面报错”，到脚本里补上就行。
- **不要用真实数据截图**，原因见上面的“红线”。

## 许可

向本项目提交代码，即表示你同意你的贡献按本项目的 [MIT 许可证](LICENSE) 授权。

## 提交约定

- 一个提交做一件事，信息用简短的中文或英文说明做了什么。
- 提交前跑 `npm test` 和 `npm run typecheck`。
- 改了用户能看到的行为，同步更新 README。
- 改了解码、同步、登录这些和扇贝交互的部分，请说明你是怎么验证的（单元测试之外，有没有用真实账号只读跑过）。涉及写请求的改动，还要说明有没有在真实账号上验证、改动了哪几个词。

## 代码结构

```
src/main/
  shanbay/      扇贝接口：解码器、HTTP（限速、重试、412 唤醒）、字段映射、写回用的快照（snapshot.ts）
  sync/         同步：学过的词、今日列表（新词和复习）、后台补例句；写回扇贝（writeback.ts）
  learning/     轮播控制器、复习调度（扇贝模式用 Leitner 盒子 leitner.ts，本地词库模式用 FSRS fsrs.ts）、词池、环境监测（空闲、视频/演示）
  store/        本地存储：词库（按书分区）、学习进度、设置、待写回扇贝的评分，原子写入；local-words-store.ts 是本地词库单独的一份，同样格式、独立文件
  auth/         登录：令牌解析和加密存储、内嵌登录窗口
  windows/      浮窗（置顶、不抢焦点、可拖动）、设置窗口、几何计算
  shell/        托盘、全局快捷键、应用菜单
  update/       检查更新：读 GitHub 最新发布、比较版本号、定时检查、设置页链接白名单
  lookup/       本地词库的在线查词：读有道查词接口的返回（youdao.ts），限速、按需补足、出错退避（lookup-service.ts）
  local/        本地词库的增删查（library.ts）和导入/删除/重试之后要联动的东西，比如选中新词书、叫醒查词服务（local-ops.ts）；
                词书市场的内置词表数据和目录（builtin-wordlists.ts/.json，数据来自 scripts/generate-builtin-wordlists.py）
src/preload/    渲染进程能调用的接口白名单
src/renderer/   浮窗和设置页（Vue 3）
tests/          unit（单元）、live（真实接口，只读）、e2e（端到端）、fixtures
```

几个值得知道的设计点：

- **写回扇贝只有一个出口，而且默认关闭**：`PUT learning/items/sync`，用户在设置页读完风险提示、确认后才会打开；其余请求全是 GET。再增加写接口请先开 Issue 讨论，这会修改用户真实的学习数据。写回的规则：
  - 上报的是当天的整份快照（全部没学完的词加这次学完的词），不是单个词的操作，所以每次都先 GET 最新状态、只改被评分的词、立刻 PUT 回去；
  - 状态变化照搬网页端的状态机（`shanbay/snapshot.ts`，纯函数，有单元测试）。“模糊”扇贝没有对应按钮，按网页端的“提示”算，等同于不认识；
  - 同一个词一天最多记一次答错，已学完的词不会改回未学完；
  - 写请求不自动重试（服务端有没有生效不得而知，重做整轮“读 + 写”才安全）；扇贝返回的结构对不上时不写；
  - 评分先落盘到 `outbox.json`，断网或重启不丢，超过 6 小时作废；退出登录或换账号时清空。
- **词库按书分区**：账号的“当前词书”可能随时变（比如用户在手机上换书），所以每本书的数据分开存，换书不会清掉别的书。
- **学过的词，不是整本书**：`learning_items` 接口返回的是用户在这本书里学过的词，`total` 是学过的数量。
- **今日列表包含还没学的新词**：`today_learning_items` 的 `NEW` 类型是今天排给用户的新词，它们不在 `learning_items` 里（熟悉度记为 0），所以本机词库 = 学过的词 + 今日新词，默认词池也包含它们。
- **HTTP 412**：扇贝在准备某本书或某天的数据时返回 412，需要先请求一次 `learning/statuses` 唤醒，再每 500 毫秒重试，和网页端一致。唤醒请求必须在同一个限流槽里直接发出，不能再排进队列（会死锁）。
- **检查更新只检查，不下载不安装**：向 GitHub 的 `releases/latest` 发一个不带账号信息的 GET（走 Electron 的网络层，和系统代理一致）。接口返回的内容当作不可信输入：版本号要能解析，发布页地址必须在本项目仓库的 `releases/` 下，否则换成固定的兜底地址。“下载安装包”按钮只是让系统浏览器打开安装包的地址：文件名按系统和版本号推出来（`src/main/update/release.ts` 的 `installerName`，有单元测试对着 `electron-builder.yml`，改了产物命名要一起改），发布里文件的地址必须正好是 `releases/download/<tag>/<文件名>`，页面只拿到文件名和大小，地址只在主进程里。设置页只能按名字（`LINK_URLS` 里的键）打开预设链接，网址只在主进程里查表，页面没法让应用打开任意地址。要改仓库地址或制作人信息，改 `src/shared/about.ts`。
- **本地词库：单词可以内置或自己提供，释义永远在线查**：用户提供单词的方式有两种——词书市场一键导入内置词表，或者自己粘贴/导入文本（`src/shared/wordlist.ts` 解析，只收字母/撇号/连字符/空格，带编号和释义的单词本也只取英文词）。不管哪种方式，释义、音标、例句、发音都只来自有道词典网页端的接口（非官方，`src/main/lookup/youdao.ts`），这份返回当作不可信输入逐项校验和清洗（去标签、限长、发音地址必须是有道自己的域名）；近义词、词形变化、词源这几项是有道返回里给了才会有（`synonyms`/`forms`/`etymology`，都是可选字段），例句数量不够 `MAX_EXAMPLES` 条时还会从同一份返回里的柯林斯词典（`collins`）部分补，补的没有朗读地址，和主来源重复的会去重。`LookupService`（`lookup-service.ts`）一次只查一个词、至少间隔 600ms，只保证有 30~50 个“查到了、还没在浮窗上出现过”的词备着（不会一口气查完整本词书），出错等 10 秒重试同一个词、不翻倍（正常用量不至于被有道一直限制，等太久反而像卡死），连续 5 个词读不懂就停下（多半是接口格式变了）并提示用户。`LocalWordsStore` 和扇贝那一路的 `WordsStore` 是同一种文件格式但完全独立的文件和实例（`local-words.json`），词 id 固定以 `local:` 开头，词书 id 以 `local-` 开头，互不影响；评分（`services.ts` 里判断 `isLocalWordId`）只留在本机，不会进扇贝的写回发件箱。**词 id 只认单词本身，不带书的信息**，所以两本词书里的同一个单词 id 完全一样（`abandon` 在四级和 GRE 里都是 `local:abandon`）——按 id 找词的任何新方法都必须走 `WordsStore` 基类按当前书作用域的 `get()`/`all()`，不能自己去 `Object.values(books)` 跨书找，不然会在两本书共用某个词时，把查词结果写进"先找到的那本"而不是当前这本（出过真实事故：`applyLookup`/`markMissing` 曾经就是这么写的，用户切到共用首词的第二本词书后，查词服务反复查同一个词、算到当前书的头上却永远写不进去，表现为卡着不动、永远查不完）。`FloatController` 在本地词库模式下只从“已经查到”的词里选、词池永远是整本书（`poolKind`/`isReady` 两个可选依赖，不传就是原来扇贝模式的行为）。
- **复习调度按模式分两套，用同一个字段交接**：扇贝模式一直是简化的 Leitner 盒子（`learning/leitner.ts`）；本地词库模式换成了 **FSRS**（`learning/fsrs.ts`，第一个运行时依赖 [`ts-fsrs`](https://www.npmjs.com/package/ts-fsrs) v6，之前主/渲染进程都是 0 运行时依赖，只有 devDependencies；v6 要求 Node ≥24，这也是本项目把开发环境要求从 22 提到 24 的原因，不过发布的安装包里跑的是 Electron 自带的 Node，不受贡献者本机版本影响）。两套算法共用 `Progress.due` 表示下次复习时间，选词逻辑（`picker.ts`/`pool.ts`）不用关心背后是哪套算法；`Progress.box` 只有扇贝模式还在更新，本地词库模式的词这个字段会停在导入时的初始值，`boxCounts()` 统计盒子分布时已经按 `isLocalWordId` 把本地词库的词排除，不然会混进同一组盒子柱状图。`ProgressStore.recordRating` 按 id 是否本地词库分流（`recordFsrsRating`），调度器（`createFsrsScheduler()`，异步，要装载模型参数）还没准备好时直接抛错，不会悄悄退化成算错的 Leitner。评分从三档（`Rating`：认识/模糊/不认识）多出一档“简单”（`LocalRating = Rating | 'easy'`，对应 FSRS 的 Easy），只有本地词库的词（`word.lookup !== undefined`）才会多出这个按钮；扇贝模式的写回、发件箱等老代码仍然只认三档 `Rating`，没有也不应该见到 `'easy'`，万一真收到就按“认识”处理（防御性兜底，正常路径走不到）。ts-fsrs 导出的类型是按调度策略推出来的复杂泛型，业务代码里很难直接引用，`fsrs.ts` 自己按实测跑出来的真实字段定义了一套精简接口（`FsrsCard`/`FsrsScheduler`），只在 `createFsrsScheduler()` 里转一次类型，其余地方都是干净类型；它的卡片结构里 `scheduleStatus`/`cardId` 两个字段业务用不上，但 `scheduler.review()` 的入参校验要求必须带着，删掉会直接抛 `SRSSchemaError`（实测踩过）。同一次评分，FSRS 算出的 `stability` 在某些难度/稳定度组合下 Good 和 Easy 可能算出一样的值，真正能稳定区分两档的是 `scheduledDays`/`due`（下次复习的时间点），不是 `stability` 本身，写断言或排查问题时认这个。本地词库原有的 Leitner 进度不做迁移，下次评分直接按新卡片重新算（用户量小、刚上线，决定权衡掉了迁移的复杂度）。
- **统计页的月历：复用已经存的每日统计，不是另开一套**：`ProgressStore.stats`（90 天内每天一条 `DayStats`）本来就有，月历要的只是“按月取一批”——新加的 `statsForMonth(year, month)` 按 `YYYY-MM-` 前缀过滤一遍已有数据，没有新的存储结构。`dayKey()`（本地日期转 `YYYY-MM-DD`）原来只有主进程用，挪到了 `shared/day.ts`：渲染进程画月历格子要用同一份实现算日期字符串去对应统计数据的 key，两边各写一份容易因为时区/边界处理不一致而对不上。IPC 新开一条 `stats:month`，按需调用（翻月份才请求），不跟着设置页已有的"每 3 秒拉一次 `stats:get`"那个轮询走，省得月历没人看也一直在后台重复请求同一个月的数据。“今天”这一格是例外：直接读 `props.stats.today`（那条 3 秒轮询已经在推的数据），不用等按月接口重新拉一次，这样评完分立刻能在月历上看到变化，不用手动切月份刷新。纯日期计算（月历网格怎么对齐星期、翻页怎么跨年）拆进 `renderer/lib/calendar.ts` 两个纯函数，不掺 Vue 响应式，单测直接喂真实日历数据核对（比如 2026 年 11 月 1 号是周日这类事实，没有查错的话闰年 2 月、跨年翻页这些边界情况很容易算错一天）。
- **词从哪来（source）默认是 null，不是悄悄假定扇贝账号**：全新安装、从没碰过这个设置项时就是这个状态，浮窗显示 `choose` 视图，提示去设置里选扇贝账号还是本地词库（不会直接显示"登录扇贝"，那样会让人以为不登录就用不了）。`isLocal()`/`=== 'local'` 这类判断天然不受影响（`null` 不等于 `'local'`，也不等于 `'shanbay'`）。应用启动时（`app.ts` 的"启动"那段）会先看有没有迹象证明已经在用某种模式了——有扇贝登录凭据（哪怕过期了）就悄悄定成 `shanbay`，没有凭据但本地词库已经导了书就定成 `local`——这样老用户（包括本地词库模式上线前就存在的设置文件，那时候压根没有 `source` 这个字段）升级上来不会被打断；两边都没有迹象才是真的全新用户，才会看到提示。判断逻辑拆成纯函数 `detectExistingSource`/`chooseSourceOverlay`（`overlay.ts`），不掺 Electron，单测直接覆盖三种组合。
- **词书市场：内置词表只带单词和分类，不带释义**：六本内置词表（四级、六级、考研、雅思、托福、GRE）提取自 ECDICT（见 `THIRD_PARTY_NOTICES.md`），只有 `word` 和 `tag` 两列，不含 ECDICT 自己的释义/音标/例句，避免随安装包分发它的词典内容；导入后这些词和手动粘贴的词走同一条在线查词流水线，没有任何特殊待遇。词表数据（`src/main/local/builtin-wordlists.ts` 里的 `BUILTIN_WORDLISTS`，约 344KB 的 JSON）只在主进程，从不整份发给渲染进程；设置页要显示目录时走专门的只读接口 `local:catalog`，返回 `BuiltinCatalogEntry[]`（`src/shared/state.ts`）——只有 id/名字/简介/分类/词数，没有词本身。书的 id 是固定算出来的 `local-list-<目录 id>`（`builtinBookId()`，`src/shared/words.ts`，放在 shared 是因为渲染进程要判断“这本是不是已经导入过”，但不该为了这一个函数引入主进程那份带着全部单词的数据模块）；同一个目录重复点“导入”是幂等的，还是那一本书，`addWords` 本身的去重会保证不会把已经查过的词清空重查。要加新的内置词表，跑 `scripts/generate-builtin-wordlists.py`（脚本里的注释写了怎么下载 ECDICT 源文件），目前只做了“考试”“留学”两类，“开发”“职场”“基础”类没有找到许可证清楚、内容是单纯词表（不是从商业 App 扒的）的数据源，先空着。
- **只读渲染进程**：渲染进程只能通过 `src/preload` 暴露的白名单接口和主进程通信，主进程每个处理函数都校验来源窗口和参数。
- **浮窗大小是 CSS `transform: scale`**：渲染端把卡片按 `--scale` 缩放（布局尺寸不变），主进程按同一个比例换算窗口宽高（`FloatWindow.setScale`，窗口朝屏幕中间长，见 `geometry.ts` 的 `rescaledBounds`），渲染端上报的是缩放后的视觉高度（`getBoundingClientRect`）。`html, body` 必须和窗口一样高（`appearance.css`），否则 body 的 `overflow: hidden` 会按没缩放的布局高度，把放大的部分裁掉。透明度和颜色只改卡片上的 CSS 变量，换算在 `src/shared/appearance.ts`（纯函数，有单元测试）。
- **展开卡片的头和底永远露在外面，裁的是中间**：以前整张卡片不限高，内容一多（近义词、词形变化、词源都凑齐的词），底下的评分按钮会被主进程按 `MAX_H` 卡死的窗口高度直接吃掉，表现就是按钮凭空消失。现在 `.row.head`（词和操作按钮那一行）和 `.actions`（评分按钮）固定 `flex: none`，永远整行露出来；中间释义/例句/近义词/词形/词源/频率/提示这些挪进新的 `.scroll-body`（`flex: 1 1 auto; min-height: 0; overflow-y: auto`），内容撑爆时只在这一段内部出滚动条。`.card.expanded` 在 `float.css` 里设的 `max-height`（现在 620px）和主进程 `float-window.ts` 里窗口高度上限 `MAX_H` 是两份独立的数字，必须手动保持一致（两边都留了互相提醒的注释）——只改一边，要么窗口比卡片内容多留一截空白，要么卡片又被裁掉一块，还看不出来是哪边的问题。顺带修的一个关联小问题：给头部加了设置按钮之后，词本身长一点（比如 `resilient`）、扇贝模式的熟悉度圆点也在时，这一行本身会放不下、把新按钮挤到窗口外——不是上面说的内容区溢出，是头部这一行自己溢出。修法是让音标（`.ipa`）可以被压缩、超出用省略号代替（配一个 `title` 悬浮看全文），再把头部这一行的 `gap` 从 `8px` 收紧到 `6px`，没有动单词本身的字号、没有藏熟悉度点、也没去掉“美/英”的文字标签。
- **设置页是标签页**：`SettingsApp.vue` 里七个面板用 `v-show` 切换（切走再切回来，没写完的 token、没点完的确认面板都还在），标签栏是 `TabBar.vue`，键盘操作在 `lib/tabs.ts`。页面高度用 `height: 100vh`，不能写 `100%`：Vue 的挂载点 `#app` 没有高度，百分比会退化成自动高度，窗口变小时内容区就不会自己滚动。新增设置项请放进合适的一页，每一页在默认窗口下都不要超过一屏，`tests/e2e/probe-settings-tabs.mjs` 会检查。

## 发布（维护者）

发版走 GitHub Actions，不用本地打包、不用手动上传：

1. 把 `package.json` 里的版本号改成新版本并提交（`package-lock.json` 里的下载地址要是官方 registry `registry.npmjs.org`，不是本地镜像）。
2. 改 `.github/workflows/release.yml` 里版本号的默认值和发布说明。
3. 在仓库 Actions 页面手动运行 Release workflow，填版本号。它会在 macOS 和 Windows 上分别打包（dmg、安装包、zip），然后自动创建 Release 并上传三个文件。

本地打包只用于调试，见下面 Windows 一节和 `npm run dist`。

## 在 Windows 上打包

正式发布包由 GitHub Actions 在 Windows 上打包，作者已在 Windows 上安装验证过基本功能。这一节是本地自己打包的方法，遇到问题请开 Issue，附上脚本的完整输出。

**在虚拟机里打包**（比如 Parallels 会把 Mac 的文件夹以 `\\Mac\Home\...` 或 `\\psf\Home\...` 共享进来，Windows 的桌面、下载、文档也在其中）：脚本发现仓库在网络共享上，会先把源码复制一份到本机的 `%LOCALAPPDATA%\StudyWord-build`（不含 node_modules、dist、`.git`，也不含 `*.Apifox.json`、`.env*` 这类带凭据的文件），在那里装依赖、编译、打包，共享里的文件一个都不会改，产物在本机副本的 `dist\` 里。

不要自己在共享路径下手动跑 `npm ci` 或 `npm run build`：`npm ci` 会先清空 node_modules（共享里那份是 Mac 装的，会被删到一半就失败），`npm run` 起的 cmd.exe 又不支持把网络路径当工作目录，编译会因为找不到入口文件而失败。

需要 Windows 10 或 11（x64）、Node.js 22.12 以上，并且能联网（要下载 Electron 和 NSIS 等工具，几百 MB）。在仓库根目录，用终端（PowerShell 或 cmd）运行：

```powershell
scripts\build-win.bat              # 完整打包：装依赖、编译、出安装包和 zip
scripts\build-win.bat -DirOnly     # 只出免安装目录 dist\win-unpacked，最快，建议先用这个试
scripts\build-win.bat -SkipInstall # 依赖已经装好，跳过 npm ci 和 Electron 下载
scripts\build-win.bat -NoMirror    # 不用国内镜像（默认用 npmmirror）
```

脚本依次做：检查 Node 版本、`npm ci --ignore-scripts`、下载 Windows 版 Electron、`npm run build`、`electron-builder --win --x64`，最后列出产物和 SHA-256。它不跑单元测试：`token-store.test.ts` 里断言了文件权限是 600，Windows 上预计会失败。

也可以手动打（国内网络加上镜像变量）：

```powershell
npm ci --ignore-scripts
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
node node_modules\electron\install.js
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
npm run dist:win
```

产物在 `dist\`：

- `StudyWord-<版本>-win-x64-setup.exe`：安装包。向导式，可以选安装目录，配置为默认按当前用户安装；卸载时保留 `%APPDATA%\StudyWord` 里的登录凭据和学习记录。
- `StudyWord-<版本>-win-x64.zip`：免安装版。文件直接在压缩包根目录，请解压到一个单独的文件夹，再运行 `StudyWord.exe`。
- `latest.yml` 和 `*.blockmap`：自动更新用的元数据。应用没有自动更新，发布时只需要上面两个文件。

没有代码签名，第一次运行会被 SmartScreen 拦下：点“更多信息”，再点“仍要运行”。

### 和 macOS 不一样、还没验证的地方

- 点浮窗会不会抢走别的程序的焦点：macOS 用 `panel` 窗口类型避免了，Windows 没有这个类型。如果抢焦点，可以试试给浮窗加 `focusable: false`。
- “视频/演示时隐藏浮窗”靠 macOS 的 `pmset` 检测，Windows 上不生效。
- 透明窗口、鼠标穿透、高分屏缩放、多显示器。
- 全局快捷键都是 `Ctrl+Alt` 加字母或数字，有的键盘布局里 `Ctrl+Alt` 等同于 `AltGr`，可能和输入冲突。
- 托盘图标用的是彩色应用图标（`resources/tray.ico`），16 像素下字形不清楚。
- 端到端检查（`tests/e2e`）只支持 macOS。

## 路线图

- **Windows**：已发布安装包和免安装 zip，基本功能在 Windows 上验证过。还要做的：“视频/演示时隐藏”（现在用 macOS 的 `pmset`，Windows 要换检测方式）、`panel` 窗口类型的替代（避免点浮窗抢焦点）、代码签名。
- **Intel 芯片的 Mac**：打包配置里目前只出 arm64。
- **开发者证书签名和公证**，这样用户首次打开不会被系统拦截。
- 预习还没学的词：扇贝有“未学的词”接口（`unlearned_items`），可以加一个词池，目前没做，也没在有未学词的账号上验证过。
