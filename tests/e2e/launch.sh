#!/bin/bash
# 用临时数据目录启动应用（带调试端口），供端到端检查使用。
# 登录凭证通过环境变量 STUDYWORD_DEV_TOKEN 传入（只在未打包时生效，不会落盘）。
# 用法：tests/e2e/launch.sh [electron 可执行文件]    默认用 node_modules 里的 Electron，加载项目根目录
set -euo pipefail
cd "$(dirname "$0")/../.."
DATA="${STUDYWORD_USER_DATA:-/private/tmp/studyword-userdata}"
PORT="${PORT:-9333}"
mkdir -p "$DATA"
export STUDYWORD_USER_DATA="$DATA"
export STUDYWORD_E2E=1
if [ -n "${1:-}" ]; then
  nohup "$1" --remote-debugging-port="$PORT" > "$DATA.log" 2>&1 &
else
  nohup node_modules/electron/dist/Electron.app/Contents/MacOS/Electron . --remote-debugging-port="$PORT" > "$DATA.log" 2>&1 &
fi
echo $! > "$DATA.pid"
echo "started pid $(cat "$DATA.pid"), debug port $PORT, data $DATA"
