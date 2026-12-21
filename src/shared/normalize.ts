import { DEFAULT_SETTINGS, FLOAT_OPACITY_RANGE, FLOAT_SCALE_RANGE, type Settings } from './settings'

const clamp = (n: unknown, min: number, max: number, fallback: number): number => {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback
  return Math.min(max, Math.max(min, v))
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback

const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback)

/** #rrggbb（大小写都行）整理成小写；别的写法一律当没设置 */
const hexColor = (v: unknown): string | null => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null)

const round2 = (n: number): number => Math.round(n * 100) / 100

const position = (v: unknown): Settings['position'] => {
  const p = v as { x?: unknown; y?: unknown } | null
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
    return { x: Math.round(p.x as number), y: Math.round(p.y as number) }
  }
  return null
}

/** 本地词书 id：local- 开头，只含字母数字和连字符；别的写法一律当没选 */
const bookId = (v: unknown): string | null => (typeof v === 'string' && /^local-[a-z0-9-]{1,60}$/.test(v) ? v : null)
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
    writeBack: bool(input.writeBack, d.writeBack),
    floatScale: round2(clamp(input.floatScale, FLOAT_SCALE_RANGE.min, FLOAT_SCALE_RANGE.max, d.floatScale)),
    floatOpacity: round2(clamp(input.floatOpacity, FLOAT_OPACITY_RANGE.min, FLOAT_OPACITY_RANGE.max, d.floatOpacity)),
    floatBg: hexColor(input.floatBg),
    floatFg: hexColor(input.floatFg),
    autoCheckUpdate: bool(input.autoCheckUpdate, d.autoCheckUpdate),
    // 没选过（null）是合法状态，不是“输入不对就退回默认值”的那种情况；默认值本身现在也是 null
    source: input.source === 'shanbay' || input.source === 'local' ? input.source : null,
    localBookId: bookId(input.localBookId),
    onlineLookup: bool(input.onlineLookup, d.onlineLookup)
  }
}
