export type Mode = 'browse' | 'recall'
export type RecallFirst = 'word' | 'meaning'
export type PoolKind = 'today' | 'book'
export type Accent = 'us' | 'uk'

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
}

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
  writeBack: false
}
