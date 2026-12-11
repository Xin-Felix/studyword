import { describe, expect, it } from 'vitest'
import { cardLook, EXPANDED_MIN_OPACITY, luminance, parseHex, toneFor } from '../../src/shared/appearance'
import { DEFAULT_SETTINGS } from '../../src/shared/settings'
import type { FloatLook } from '../../src/shared/state'

const look = (over: Partial<FloatLook> = {}): FloatLook => ({
  floatScale: DEFAULT_SETTINGS.floatScale,
  floatOpacity: DEFAULT_SETTINGS.floatOpacity,
  floatBg: null,
  floatFg: null,
  ...over
})

describe('颜色工具', () => {
  it('parseHex 只认 #rrggbb', () => {
    expect(parseHex('#1d1d1f')).toEqual({ r: 29, g: 29, b: 31 })
    expect(parseHex('#FFAA00')).toEqual({ r: 255, g: 170, b: 0 })
    for (const bad of ['1d1d1f', '#fff', '#12345', '#gggggg', '', null, undefined]) expect(parseHex(bad)).toBeNull()
  })

  it('亮度：黑 0、白 1', () => {
    expect(luminance({ r: 0, g: 0, b: 0 })).toBe(0)
    expect(luminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 5)
  })

  it('背景浅就配深色字（light 这一套），背景深就配浅色字（dark 这一套）', () => {
    expect(toneFor(parseHex('#ffffff')!)).toBe('light')
    expect(toneFor(parseHex('#fafafc')!)).toBe('light')
    expect(toneFor(parseHex('#ffe9a8')!)).toBe('light')
    expect(toneFor(parseHex('#000000')!)).toBe('dark')
    expect(toneFor(parseHex('#202024')!)).toBe('dark')
    expect(toneFor(parseHex('#1e3a8a')!)).toBe('dark')
    expect(toneFor(parseHex('#7c3aed')!)).toBe('dark')
  })
})

describe('cardLook：设置折算成卡片样式', () => {
  it('默认设置：不加任何自定义，只带大小和不透明度', () => {
    const c = cardLook(look(), false)
    expect(c).toEqual({ tone: null, faint: false, scaled: false, vars: { '--scale': '1', '--bg-alpha': '0.95' } })
  })

  it('大小不是 1 才算缩放过', () => {
    expect(cardLook(look({ floatScale: 1.5 }), false)).toMatchObject({ scaled: true, vars: { '--scale': '1.5' } })
    expect(cardLook(look({ floatScale: 0.8 }), false).scaled).toBe(true)
  })

  it('背景透到 75% 以下，文字加光晕', () => {
    expect(cardLook(look({ floatOpacity: 0.75 }), false).faint).toBe(false)
    expect(cardLook(look({ floatOpacity: 0.74 }), false).faint).toBe(true)
    expect(cardLook(look({ floatOpacity: 0.3 }), false).vars['--bg-alpha']).toBe('0.3')
  })

  it('展开的详情卡片至少 90% 不透明，再透的设置也一样；本来更实的不变', () => {
    expect(cardLook(look({ floatOpacity: 0.3 }), true)).toMatchObject({ faint: false, vars: { '--bg-alpha': String(EXPANDED_MIN_OPACITY) } })
    expect(cardLook(look({ floatOpacity: 0.97 }), true).vars['--bg-alpha']).toBe('0.97')
  })

  it('自定义背景色：写入 RGB，并按深浅选文字那一套', () => {
    expect(cardLook(look({ floatBg: '#1e3a8a' }), false)).toMatchObject({ tone: 'dark', vars: { '--bg-rgb': '30 58 138' } })
    expect(cardLook(look({ floatBg: '#ffe9a8' }), false)).toMatchObject({ tone: 'light', vars: { '--bg-rgb': '255 233 168' } })
  })

  it('自定义文字色：固定用它，次要文字用它淡一点的版本；不影响背景那套', () => {
    const c = cardLook(look({ floatFg: '#ff8800' }), false)
    expect(c.tone).toBeNull()
    expect(c.vars['--fg']).toBe('#ff8800')
    expect(c.vars['--muted']).toContain('#ff8800')
    expect(c.vars['--bg-rgb']).toBeUndefined()
  })

  it('颜色不合法时当没设置', () => {
    const c = cardLook(look({ floatBg: 'red', floatFg: '#12' }), false)
    expect(c.tone).toBeNull()
    expect(c.vars['--bg-rgb']).toBeUndefined()
    expect(c.vars['--fg']).toBeUndefined()
  })
})
