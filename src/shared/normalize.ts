import { DEFAULT_SETTINGS, type Settings } from './settings'

const clamp = (n: unknown, min: number, max: number, fallback: number): number => {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback
  return Math.min(max, Math.max(min, v))
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback

const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback)

const position = (v: unknown): Settings['position'] => {
  const p = v as { x?: unknown; y?: unknown } | null
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
    return { x: Math.round(p.x as number), y: Math.round(p.y as number) }
  }
  return null
}

/** 把任意输入整理成合法设置：缺的补默认值，越界的夹回范围 */
export function normalizeSettings(input: Partial<Record<keyof Settings, unknown>>): Settings {
  const d = DEFAULT_SETTINGS
  return {
    intervalSec: Math.round(clamp(input.intervalSec, 5, 600, d.intervalSec)),
    mode: pick(input.mode, ['browse', 'recall'], d.mode),
    recallFirst: pick(input.recallFirst, ['word', 'meaning'], d.recallFirst),
    pool: pick(input.pool, ['today', 'book'], d.pool),
    accent: pick(input.accent, ['us', 'uk'], d.accent),
    autoPlay: bool(input.autoPlay, d.autoPlay),
    sentenceRate: Math.round(clamp(input.sentenceRate, 0.5, 1.5, d.sentenceRate) * 100) / 100,
    clickThrough: bool(input.clickThrough, d.clickThrough),
    pauseOnIdle: bool(input.pauseOnIdle, d.pauseOnIdle),
    idleSec: Math.round(clamp(input.idleSec, 30, 3600, d.idleSec)),
    hideOnMedia: bool(input.hideOnMedia, d.hideOnMedia),
    openAtLogin: bool(input.openAtLogin, d.openAtLogin),
    visible: bool(input.visible, d.visible),
    position: position(input.position),
    writeBack: bool(input.writeBack, d.writeBack)
  }
}
