import { onBeforeUnmount, type Ref } from 'vue'

const ENTER_DELAY = 280
const LEAVE_DELAY = 220
/** 按下后移动超过这个距离才算拖动，否则算点击 */
const DRAG_THRESHOLD = 4

/**
 * 卡片上的鼠标交互：
 * - 悬停意图：停留一会儿才展开，划过不触发；离开一会儿才收起
 * - 拖动：自己处理指针事件，把屏幕坐标发给主进程移动窗口（CSS 的拖拽区域会吞掉鼠标事件）
 * - 点击：没有移动的点击等同于“固定展开/取消固定”
 */
export function useCardInteraction(card: Ref<HTMLElement | null>) {
  let inside = false
  let timer: number | undefined
  let drag: { x: number; y: number; moved: boolean } | null = null

  const enter = (): void => {
    inside = true
    window.clearTimeout(timer)
    timer = window.setTimeout(() => inside && window.api.float.hover(true), ENTER_DELAY)
  }
  const leave = (): void => {
    inside = false
    window.clearTimeout(timer)
    timer = window.setTimeout(() => !inside && window.api.float.hover(false), LEAVE_DELAY)
  }

  const down = (e: PointerEvent): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('[data-nodrag]')) return
    drag = { x: e.screenX, y: e.screenY, moved: false }
    card.value?.setPointerCapture(e.pointerId)
    window.api.float.dragStart(e.screenX, e.screenY)
  }
  const move = (e: PointerEvent): void => {
    if (!drag) return
    if (!drag.moved && Math.hypot(e.screenX - drag.x, e.screenY - drag.y) < DRAG_THRESHOLD) return
    drag.moved = true
    window.api.float.dragMove(e.screenX, e.screenY)
  }
  const up = (): void => {
    if (!drag) return
    const { moved } = drag
    drag = null
    window.api.float.dragEnd()
    if (!moved) window.api.float.togglePin()
  }
  const cancel = (): void => {
    if (drag) window.api.float.dragEnd()
    drag = null
  }

  onBeforeUnmount(() => window.clearTimeout(timer))
  return { enter, leave, down, move, up, cancel }
}
