#!/bin/bash
# 把 SVG 转成应用需要的图标：托盘模板图、应用图标 PNG 和 icns。
# 只用本机自带的 Chrome（无头截图，透明背景）、sips、iconutil，不需要额外安装。
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

render() { # render <svg> <out.png>   输出 1024x1024 透明背景 PNG
  cat > "$TMP/page.html" <<HTML
<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{display:block;width:1024px;height:1024px}</style>
$(cat "$1")
HTML
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --default-background-color=00000000 --window-size=1024,1024 \
    --screenshot="$2" "file://$TMP/page.html" >/dev/null 2>&1
}

render build/icon.svg "$TMP/icon-1024.png"
render resources/tray.svg "$TMP/tray-1024.png"

sips -z 18 18 "$TMP/tray-1024.png" --out resources/trayTemplate.png >/dev/null
sips -z 36 36 "$TMP/tray-1024.png" --out "resources/trayTemplate@2x.png" >/dev/null
cp "$TMP/icon-1024.png" build/icon.png

SET="$TMP/icon.iconset"
mkdir -p "$SET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$TMP/icon-1024.png" --out "$SET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$TMP/icon-1024.png" --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$SET" -o build/icon.icns
echo "done"
