export type Mode = 'browse' | 'recall'
export type RecallFirst = 'word' | 'meaning'
export type PoolKind = 'today' | 'book'
export type Accent = 'us' | 'uk'
/** 词从哪来：扇贝账号，还是本机的本地词库（单词在线查） */
export type WordSource = 'shanbay' | 'local'

export interface Settings {
  /** 轮播间隔（秒） */
  intervalSec: number
  mode: Mode
  /** 回忆模式先显示什么 */
  recallFirst: RecallFirst
  pool: PoolKind
  accent: Accent
  /** 换词时自动读单词 */
  autoPlay: boolean
  /** 例句播放语速（0.5-1.5），单词始终按原速 */
  sentenceRate: number
  /** 收起时鼠标穿透（悬停仍会展开） */
  clickThrough: boolean
  pauseOnIdle: boolean
  idleSec: number
  /** 检测到视频/演示时隐藏浮窗 */
  hideOnMedia: boolean
  openAtLogin: boolean
  /** 用户是否希望显示浮窗 */
  visible: boolean
  position: { x: number; y: number } | null
  /** 把浮窗上的“认识/模糊/不认识”写回扇贝（会改真实的学习记录，默认关闭，设置页里确认风险后才能打开） */
  writeBack: boolean
  /** 浮窗整体大小：1 是默认（宽 400），字号、间距、宽度一起缩放 */
  floatScale: number
  /** 背景不透明度：1 完全不透明。收起的小条按它来；展开的详情卡片至少 0.9，保证看得清 */
  floatOpacity: number
  /** 背景色（#rrggbb）；null 跟随系统的浅色/深色 */
  floatBg: string | null
  /** 文字色（#rrggbb）；null 按背景色自动选深色或浅色字 */
  floatFg: string | null
  /** 启动后（以及之后每天）自动去 GitHub 看有没有新版本；只读版本号，不发送任何个人数据 */
  autoCheckUpdate: boolean
  /** 词从哪来。shanbay：扇贝账号；local：本地词库；null 表示还没选（只有全新安装会是这个状态） */
  source: WordSource | null
  /** 本地词库模式下正在用的词书；null 表示还没选 */
  localBookId: string | null
  /**
   * 本地词库里的词在线查释义和例句（有道词典网页端的接口，非官方）。
   * 只在 source 为 local 时才会联网；关掉之后只能显示已经查到并存在本机的词。
   */
  onlineLookup: boolean
}

/** 设置页的滑块和归一化共用这两个范围 */
export const FLOAT_SCALE_RANGE = { min: 0.7, max: 1.8 } as const
export const FLOAT_OPACITY_RANGE = { min: 0.2, max: 1 } as const

export const DEFAULT_SETTINGS: Settings = {
  intervalSec: 30,
  mode: 'browse',
  recallFirst: 'word',
  pool: 'today',
  accent: 'us',
  autoPlay: false,
  sentenceRate: 0.85,
  clickThrough: false,
  pauseOnIdle: true,
  idleSec: 120,
  hideOnMedia: true,
  openAtLogin: false,
  visible: true,
  position: null,
  writeBack: false,
  floatScale: 1,
  floatOpacity: 0.95,
  floatBg: null,
  floatFg: null,
  autoCheckUpdate: true,
  source: null,
  localBookId: null,
  onlineLookup: true
}
