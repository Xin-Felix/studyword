import type { FloatLook } from './state'

export interface Rgb {
  r: number
  g: number
  b: number
}

export function parseHex(hex: string | null | undefined): Rgb | null {
  const m = typeof hex === 'string' ? /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex) : null
  return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : null
}

/** WCAG 相对亮度：0 纯黑，1 纯白 */
export function luminance({ r, g, b }: Rgb): number {
  const f = (c: number): number => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

const contrast = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** 和 float.css 里浅色、深色两套文字色一致 */
const DARK_TEXT = luminance({ r: 0x1d, g: 0x1d, b: 0x1f })
const LIGHT_TEXT = luminance({ r: 0xf5, g: 0xf5, b: 0xf7 })

/** 'light' 是浅色背景配深色字那一套，'dark' 是深色背景配浅色字那一套 */
export type Tone = 'light' | 'dark'

/** 自定义了背景色：看深色字和浅色字哪个和它的对比度更高，就用哪一套 */
export function toneFor(bg: Rgb): Tone {
  const l = luminance(bg)
  return contrast(l, DARK_TEXT) >= contrast(l, LIGHT_TEXT) ? 'light' : 'dark'
}

/** 展开的详情卡片有例句和按钮，背景再透也至少这么实，保证看得清 */
export const EXPANDED_MIN_OPACITY = 0.9
/** 背景透到这个程度以下，文字外加一圈和背景同色的光晕，压在桌面内容上也读得出来 */
export const FAINT_BELOW = 0.75

export interface CardLook {
  /** null：跟随系统的浅色/深色 */
  tone: Tone | null
  faint: boolean
  scaled: boolean
  /** 写到卡片元素上的 CSS 变量 */
  vars: Record<string, string>
}

/** 把设置折算成浮窗卡片的样式；展开和收起的透明度不同 */
export function cardLook(look: FloatLook, expanded: boolean): CardLook {
  const opacity = expanded ? Math.max(look.floatOpacity, EXPANDED_MIN_OPACITY) : look.floatOpacity
  const bg = parseHex(look.floatBg)
  const fg = parseHex(look.floatFg)
  const vars: Record<string, string> = { '--scale': String(look.floatScale), '--bg-alpha': String(opacity) }
  if (bg) vars['--bg-rgb'] = `${bg.r} ${bg.g} ${bg.b}`
  if (fg && look.floatFg) {
    vars['--fg'] = look.floatFg
    vars['--muted'] = `color-mix(in srgb, ${look.floatFg} 68%, transparent)`
  }
  return { tone: bg ? toneFor(bg) : null, faint: opacity < FAINT_BELOW, scaled: look.floatScale !== 1, vars }
}
