import { describe, expect, it } from 'vitest'
import { clampInto, collapsedTopLeft, defaultPosition, fitToScreens, rescaledBounds, resizedBounds } from '../../src/main/windows/geometry'

const MAIN = { x: 0, y: 25, width: 1440, height: 875 }
const SIDE = { x: 1440, y: 0, width: 1920, height: 1080 }
const SIDE_LEFT = { x: -1280, y: 122, width: 1280, height: 720 }

describe('geometry', () => {
  it('默认位置在工作区右下角并留边距', () => {
    expect(defaultPosition(MAIN, 400, 56, 24)).toEqual({ x: 1016, y: 820 })
  })

  it('保存的位置在屏幕内时保持不变', () => {
    const b = { x: 100, y: 200, width: 400, height: 56 }
    expect(fitToScreens(b, [MAIN, SIDE], MAIN, 24)).toEqual(b)
  })

  it('外接显示器拔掉后，窗口中心不在任何屏幕上就回主屏默认位置', () => {
    const b = { x: 2000, y: 300, width: 400, height: 56 }
    expect(fitToScreens(b, [MAIN], MAIN, 24)).toMatchObject({ x: 1016, y: 820 })
  })

  it('中心在屏幕内但边缘越界时，只挪回工作区内', () => {
    const b = { x: 1200, y: 860, width: 400, height: 56 }
    expect(fitToScreens(b, [MAIN, SIDE], MAIN, 24)).toMatchObject({ x: 1040, y: 844 })
  })

  it('跨两块屏幕时按中心所在的屏幕算', () => {
    const b = { x: 1300, y: 880, width: 400, height: 56 }
    expect(fitToScreens(b, [MAIN, SIDE], MAIN, 24)).toMatchObject({ x: 1440, y: 880 })
  })

  it('下半屏的窗口展开时向上长，上半屏的向下长', () => {
    const low = { x: 1000, y: 820, width: 400, height: 56 }
    expect(resizedBounds(low, 300, MAIN)).toMatchObject({ y: 576, height: 300 })
    const high = { x: 100, y: 60, width: 400, height: 56 }
    expect(resizedBounds(high, 300, MAIN)).toMatchObject({ y: 60, height: 300 })
  })

  it('上半屏的窗口向下长出屏幕下沿时，挪回来', () => {
    const b = { x: 100, y: 400, width: 400, height: 56 }
    expect(resizedBounds(b, 600, { x: 0, y: 0, width: 1440, height: 900 }).y).toBe(300)
  })

  it('下半屏的窗口向上长超过屏幕上沿时，贴着上沿', () => {
    const b = { x: 100, y: 800, width: 400, height: 56 }
    expect(resizedBounds(b, 1000, { x: 0, y: 0, width: 1440, height: 900 }).y).toBe(0)
  })

  it('展开状态下换算收起位置', () => {
    const expandedLow = { x: 1000, y: 576, width: 400, height: 300 }
    expect(collapsedTopLeft(expandedLow, 56, MAIN)).toEqual({ x: 1000, y: 820 })
    const expandedHigh = { x: 100, y: 60, width: 400, height: 300 }
    expect(collapsedTopLeft(expandedHigh, 56, MAIN)).toEqual({ x: 100, y: 60 })
  })

  it('clampInto：越界的窗口整个挪回工作区，已在区内的不动，比区域还大时贴左上角', () => {
    expect(clampInto({ x: -1640, y: 171, width: 400, height: 56 }, SIDE_LEFT)).toEqual({ x: -1280, y: 171, width: 400, height: 56 })
    expect(clampInto({ x: 100, y: 100, width: 400, height: 56 }, MAIN)).toEqual({ x: 100, y: 100, width: 400, height: 56 })
    expect(clampInto({ x: 900, y: 900, width: 2000, height: 56 }, MAIN)).toMatchObject({ x: 0, y: 844 })
  })
  it('改大小：窗口朝屏幕中间长，右下角的小条放大后右边缘和下边缘不动', () => {
    const corner = { x: 1016, y: 820, width: 400, height: 56 }
    expect(rescaledBounds(corner, 600, 84, MAIN)).toEqual({ x: 816, y: 792, width: 600, height: 84 })
  })
  it('改大小：左上角的窗口固定左边缘和上边缘，缩小时也一样', () => {
    const tl = { x: 40, y: 60, width: 400, height: 56 }
    expect(rescaledBounds(tl, 560, 78, MAIN)).toEqual({ x: 40, y: 60, width: 560, height: 78 })
    expect(rescaledBounds(tl, 280, 39, MAIN)).toEqual({ x: 40, y: 60, width: 280, height: 39 })
  })
  it('改大小：长出屏幕的部分挪回工作区；比工作区还大时贴着左上角', () => {
    // 中心在左半边，固定左边缘；放大后右边缘超出工作区，整体左移
    const left = { x: 500, y: 200, width: 400, height: 56 }
    expect(rescaledBounds(left, 1000, 90, MAIN)).toMatchObject({ x: 440, width: 1000 })
    const mid = { x: 600, y: 300, width: 400, height: 56 }
    expect(rescaledBounds(mid, 2000, 90, MAIN)).toMatchObject({ x: 0, width: 2000 })
  })
})
