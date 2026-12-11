export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))

const contains = (area: Rect, px: number, py: number): boolean =>
  px >= area.x && px < area.x + area.width && py >= area.y && py < area.y + area.height

/** 浮窗默认放在主屏幕工作区右下角 */
export function defaultPosition(area: Rect, width: number, height: number, margin: number): { x: number; y: number } {
  return { x: area.x + area.width - width - margin, y: area.y + area.height - height - margin }
}

/** 把窗口整个挪进给定的工作区；窗口比工作区还大时贴着左上角 */
export function clampInto(b: Rect, area: Rect): Rect {
  return {
    ...b,
    x: clamp(b.x, area.x, Math.max(area.x, area.x + area.width - b.width)),
    y: clamp(b.y, area.y, Math.max(area.y, area.y + area.height - b.height))
  }
}

/**
 * 保证窗口落在某块屏幕的工作区内：窗口中心不在任何屏幕上（比如外接显示器拔了）就回默认位置，
 * 否则只把越界的部分挪回来。
 */
export function fitToScreens(b: Rect, areas: Rect[], primary: Rect, margin: number): Rect {
  const cx = b.x + b.width / 2
  const cy = b.y + b.height / 2
  const area = areas.find((a) => contains(a, cx, cy))
  if (!area) return { ...b, ...defaultPosition(primary, b.width, b.height, margin) }
  return clampInto(b, area)
}

/**
 * 内容高度变化时的新位置：窗口在屏幕下半部分就固定下边缘向上长，否则固定上边缘向下长；
 * 长出屏幕的部分挪回工作区。
 */
export function resizedBounds(b: Rect, newHeight: number, area: Rect): Rect {
  const anchorBottom = b.y + b.height / 2 > area.y + area.height / 2
  const y = anchorBottom ? b.y + b.height - newHeight : b.y
  return { ...b, height: newHeight, y: clamp(y, area.y, Math.max(area.y, area.y + area.height - newHeight)) }
}

/**
 * 大小变了（设置里调整缩放）：窗口在屏幕右半边就固定右边缘、否则固定左边缘，
 * 在下半边就固定下边缘、否则固定上边缘，也就是让窗口朝屏幕中间长；长出屏幕的部分挪回工作区。
 */
export function rescaledBounds(b: Rect, width: number, height: number, area: Rect): Rect {
  const anchorRight = b.x + b.width / 2 > area.x + area.width / 2
  const anchorBottom = b.y + b.height / 2 > area.y + area.height / 2
  const x = anchorRight ? b.x + b.width - width : b.x
  const y = anchorBottom ? b.y + b.height - height : b.y
  return clampInto({ x, y, width, height }, area)
}

/** 窗口当前是展开的，要存“收起时”的位置：下边缘固定则按收起高度反推上边缘 */
export function collapsedTopLeft(b: Rect, collapsedHeight: number, area: Rect): { x: number; y: number } {
  const anchorBottom = b.y + b.height / 2 > area.y + area.height / 2
  return { x: b.x, y: anchorBottom ? b.y + b.height - collapsedHeight : b.y }
}
