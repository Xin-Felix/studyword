# StudyWord

桌面浮窗背单词。词库来自你自己的扇贝账号，常驻在屏幕角落，没事瞟一眼就能复习。

目前只做了 macOS（Apple 芯片）版本。Windows 的差异点见文末“后续工作”。

## 它做什么

- 屏幕角落一个置顶的小浮窗，默认收起成一行：单词、音标、释义。鼠标停上去展开，显示例句（优先考研真题例句，带出处）、考研真题词频、美/英音发音。
- 自动轮播，悬停时暂停；你离开电脑、或在看视频/做演示时自动暂停或隐藏。
- 两种看词方式：**浏览**（信息全显示）和**回忆**（先藏起答案，悬停揭晓再自评）。
- 自评“认识/模糊/不认识”，本地用简化的 Leitner 盒子安排下次出现的时间。**不会回写扇贝**，不影响你在扇贝里的复习计划。
- 词池默认是“今日复习的词 + 你标过不认识的词”，也可以切成“这本书里学过的全部词”。
- 词库、例句、词频同步到本机，之后断网也能用。

## 使用

1. 打开应用，点浮窗上的“登录扇贝”。会弹出扇贝官方登录页，照常登录（微信扫码或手机号都行）。
2. 登录后自动同步词库，首次约 2 分钟（学过 6000 多个词的话），浮窗在同步过程中就会开始出词。
3. 菜单栏有托盘图标：显示/隐藏、暂停、下一个、设置、退出。

登录不了时可以在设置页手动粘贴 `auth_token`：在浏览器登录 web.shanbay.com，复制名为 `auth_token` 的 Cookie 的值。

全局快捷键（⌃ 是 Control，⌥ 是 Option）：

| 快捷键 | 作用 |
| --- | --- |
| ⌃⌥N | 下一个 |
| ⌃⌥P | 读单词 |
| ⌃⌥R | 展开 / 收起（固定） |
| ⌃⌥H | 显示 / 隐藏浮窗 |
| ⌃⌥S | 暂停 / 继续轮播 |
| ⌃⌥1 / 2 / 3 | 认识 / 模糊 / 不认识 |

## 需要知道的几件事

- **这是扇贝的非公开接口**，加密方式、字段随时可能变。解码器单独放在 `src/main/shanbay/crypto/`，并有对照测试，改版后能很快发现。
- “整本词表”接口返回的是**你在这本书里学过的词**，不是书的全部词（实测：书 6085 词、你学了 917，接口返回 917）。
- 登录凭据（`auth_token`）用系统钥匙串加密保存在应用数据目录，不会写进日志，也不会离开本机。
- 安装包没有开发者证书签名（ad-hoc）。第一次打开如果被系统拦截，右键选“打开”；读取钥匙串时可能弹授权框，点“始终允许”。
- 词义、例句、音频的版权在扇贝及其词典方。**只供个人使用，仓库请保持私有**。`tests/fixtures` 里有十来个单词的真实样本响应，如果将来要公开仓库，先换成合成数据。

## 开发

需要 Node 22 以上（本机 26）。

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

### 开发时的环境变量（只在未打包时生效）

| 变量 | 作用 |
| --- | --- |
| `STUDYWORD_DEV_TOKEN` | 直接提供登录 token，只放内存，不落盘 |
| `STUDYWORD_USER_DATA` | 把数据目录指到别处，不碰真实数据 |
| `STUDYWORD_E2E=1` | 设置窗口和登录窗口只加载、不弹出，端到端测试用 |

### 测试

- `npm test`：单元测试，不联网。覆盖解码器（对照扇贝官方脚本的输出逐字比对）、接口客户端、字段映射、同步、轮播控制器、复习调度、存储、登录等。
- `npm run smoke`：连真实扇贝接口的只读冒烟测试，需要 `SHANBAY_AUTH_TOKEN` 环境变量。
- `tests/e2e/*.mjs`：端到端检查。用 `tests/e2e/launch.sh` 启动带调试端口的应用，脚本用 puppeteer-core 驱动页面，再用 macOS 的窗口列表接口核对浮窗真实的层级和位置。这些脚本依赖本机的 Chrome 以外的东西很少，但需要一个能提供 token 的方式（见脚本开头的注释）。

## 代码结构

```
src/main/
  shanbay/      扇贝接口：解码器、HTTP（限速、重试、412 唤醒）、字段映射
  sync/         同步：学过的词、今日复习、后台补例句
  learning/     轮播控制器、复习调度、词池、环境监测（空闲、视频/演示）
  store/        本地存储：词库（按书分区）、学习进度、设置，原子写入
  auth/         登录：令牌解析和加密存储、内嵌登录窗口
  windows/      浮窗（置顶、不抢焦点、可拖动）、设置窗口、几何计算
  shell/        托盘、全局快捷键、应用菜单
src/preload/    渲染进程能调用的接口白名单
src/renderer/   浮窗和设置页（Vue 3）
tests/          unit（单元）、live（真实接口，只读）、e2e（端到端）、fixtures
```

数据存放在 `~/Library/Application Support/StudyWord/`：`words.json`（词库）、`progress.json`（学习进度）、`settings.json`、`secrets.bin`（加密的登录凭据）。

## 后续工作

- **Windows**：浮窗的置顶、透明、鼠标穿透在 Electron 里是跨平台的，但这些地方要单独处理：托盘图标要 `.ico`；“视频/演示时隐藏”目前用 macOS 的 `pmset`，Windows 要换检测方式；macOS 专用的 `panel` 窗口类型；打包配置和签名；还没有在 Windows 上实机验证过。
- 学过的词很少的书（比如刚开始学的新书），词池会很小，可以考虑结合今日新词。
