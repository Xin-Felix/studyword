# 端到端检查

用真实的 Electron 应用做检查：`launch.sh` 带调试端口启动应用，脚本用 puppeteer-core 连进去操作页面，
再用 macOS 的窗口列表接口（`windows.js`）核对浮窗在系统里真实的层级、位置。仅限 macOS。

## 准备

```bash
npm run build
export STUDYWORD_USER_DATA=/tmp/studyword-userdata      # 用临时数据目录，不碰真实数据
export SHANBAY_AUTH_TOKEN=<auth_token 的值>               # 需要登录的脚本才要
STUDYWORD_DEV_TOKEN="$SHANBAY_AUTH_TOKEN" tests/e2e/launch.sh
```

`launch.sh` 会设置 `STUDYWORD_E2E=1`，设置窗口和登录窗口只加载、不弹出，不打扰你。
测完 `tests/e2e/stop.sh`。端口默认 9333，用 `PORT` 改。
`probe-about.mjs` 要把检查更新指到它自己起的假服务，所以启动时多带一个变量：`STUDYWORD_UPDATE_URL=http://127.0.0.1:9447/latest tests/e2e/launch.sh`（端口用 `MOCK_PORT` 改）。这时“打开链接”不会真的开浏览器，只在应用日志里留一行，脚本从日志里核对。

## 脚本

| 脚本 | 检查什么 | 需要 token |
| --- | --- | --- |
| `probe-nologin.mjs` | 未登录的提示、浮窗的系统层级和位置 | 否 |
| `probe-sync.mjs` / `wait-sync.mjs` | 首次同步：何时出词、进度、例句补全 | 是（启动时） |
| `probe-interact.mjs` | 悬停展开、评分、固定、换例句、发音请求 | 是 |
| `probe-settings-tabs.mjs` | 设置页标签页：默认停在第一页、一次只显示一个面板、默认窗口下每页不用滚动、键盘切换、切走再切回来输入还在 | 否 |
| `probe-builtin-catalog.mjs` | 词书市场：目录接口的形状（不带词本身）、浮窗页调用被拒绝、真实点击“导入”把内置词表加进本地词库并自动选中、接着走在线查词、重复导入幂等。自己起实例和假“有道” | 否 |
| `probe-local-mode.mjs` | 本地词库模式：在线查词（假“有道”）查到的词连近义词/词形变化/词源一起进浮窗、CSP 放行发音地址、请求限速去重、查不到的词不进轮播且标成 missing；评分走 FSRS 而不是 Leitner 盒子（含本地词库独有的第四档“简单”），评分和扇贝模式的词库/发件箱文件完全隔离。自己起实例和假“有道” | 否 |
| `probe-about.mjs` | 设置页“关于”：版本、制作人、链接、检查更新（本机假的 GitHub 接口：有新版本、已是最新、限流、5xx、乱码）、自动检查开关、链接只认预设名字、浮窗页没权限调用 | 否 |
| `probe-appearance.mjs` | 浮窗外观：大小（窗口尺寸、右下角不动、点得到整张卡片）、透明度、背景色/文字色、落盘、恢复默认 | 是（浮窗里要有词） |
| `probe-stats-calendar.mjs` | 设置页“统计”的月历：停在当前月且不能翻到未来、翻页切月份、格子提示框的明细文字（有数据的/没数据的）、评分后“今天”格子跟着 3 秒轮询自己更新，不用手动刷新月历 | 否 |
| `probe-modes.mjs` | 回忆模式、自动发音、轮播间隔、悬停暂停 | 是 |
| `probe-env.mjs` | 看视频/演示时隐藏（用 `caffeinate -d` 制造）、显示/隐藏 | 是 |
| `probe-drag.mjs` / `probe-position.mjs` | 拖动、位置保存和折算、拖出屏幕后夹回 | 是 |
| `probe-clickthrough.mjs` | 鼠标穿透模式下的悬停和评分 | 是 |
| `probe-audio.mjs` | 真实音频能否解码播放（静音）、内容安全策略 | 需要先同步过 |
| `probe-login.mjs` | 内嵌登录窗口抓取 cookie、手动粘贴、错误提示、退出登录 | 是（`SHANBAY_AUTH_TOKEN`） |
| `probe-restart.mjs` | 重启后登录态恢复、token 失效后的表现 | 是 |
| `probe-single-instance.mjs` | 第二次启动只会打开设置窗口 | 是 |
| `probe-update-notice.mjs` | 有新版本时：浮窗的小点和展开后的“下载”、托盘菜单那一条、关于页的“下载安装包”，点下去打开的地址；没有安装包时退回发布页；检查失败提示不消失、已是最新提示消失；只认来自浮窗的消息。自己起实例并把 GitHub 接口指到本机假服务，不联网 | 否 |
| `probe-pinned-rate.mjs` | 固定展开后点认识/模糊/不认识：仍然固定展开，不收成小条；没固定时评完收起的老行为不变。自己起临时实例、自编的词、登录已过期（不联网），不碰你的账号 | 否 |
| `probe-float-close.mjs` | 浮窗不会被 Cmd+W 关掉（对它调 `close()` 被拦下），设置窗口照常能关，应用退出时不被拦。自己起临时实例、用主进程调试端口，不碰你在用的那份 | 否 |
| `probe-permissions.mjs` | 摄像头、麦克风、定位、通知请求一律被拒绝 | 否 |
| `probe-packaged.mjs` | 打包版的真实登录和首次同步 | 是 |

脚本里“PASS/FAIL”开头的行是断言结果。
