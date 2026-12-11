import type { Accent } from '../../../shared/settings'
import type { Freq, Sense } from '../../../shared/words'

/** 熟悉度 1-5 画成圆点，0 表示未知，不显示 */
export function familiarityDots(f: number): string {
  if (f < 1 || f > 5) return ''
  return '●'.repeat(f) + '○'.repeat(5 - f)
}

/** 收起态的一行释义：最多 max 条，用分号连接 */
export function briefMeaning(senses: Sense[], max = 3): string {
  return senses
    .slice(0, max)
    .map((s) => `${s.pos ? s.pos + ' ' : ''}${s.cn || s.en}`)
    .join('  ')
}

export function freqText(f: Freq | undefined): string {
  if (!f) return ''
  // kind 为 undefined 是老版本存下的数据（当时只支持考研）；空字符串是服务端给了不认识的类型
  const kind = f.kind === undefined ? '考研' : f.kind
  return `${kind}真题 ${f.years} 年出现 ${f.count} 次`
}

/** 取偏好口音的音频，没有就用另一种 */
export function pickAudio(accent: Accent, us?: string, uk?: string): string {
  return (accent === 'us' ? us || uk : uk || us) ?? ''
}

export const trimIpa = (ipa: string): string => ipa.replace(/^\/|\/$/g, '')
