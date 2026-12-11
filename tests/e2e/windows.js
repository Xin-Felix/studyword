// 用系统接口列出本应用的窗口：层级、位置、透明度。只读，只列 Electron/StudyWord 自己的窗口。
// 运行：osascript -l JavaScript tests/e2e/windows.js
ObjC.import('CoreGraphics')
const raw = $.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID)
const list = ObjC.deepUnwrap(ObjC.castRefToObject(raw))
const mine = list.filter((w) => w.kCGWindowOwnerName === 'Electron' || w.kCGWindowOwnerName === 'StudyWord')
JSON.stringify(
  mine.map((w) => ({
    owner: w.kCGWindowOwnerName,
    layer: w.kCGWindowLayer,
    bounds: w.kCGWindowBounds,
    alpha: w.kCGWindowAlpha,
    number: w.kCGWindowNumber
  }))
)
