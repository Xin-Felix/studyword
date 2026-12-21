import type { BookInfo, Word } from './words'
import type { DayStats, LocalRating } from './progress'
import type { Accent, Mode, RecallFirst, Settings } from './settings'

/** 浮窗的外观设置（大小、透明度、颜色），随显示状态一起推给浮窗页面 */
export type FloatLook = Pick<Settings, 'floatScale' | 'floatOpacity' | 'floatBg' | 'floatFg'>

export type PauseReason = 'user' | 'idle' | 'hover' | 'media'
/** choose：还没选词库来源（全新安装才会有，老用户不受影响，见 app.ts 的自动识别逻辑） */
export type FloatView = 'word' | 'login' | 'syncing' | 'empty' | 'choose'

/** 主进程推给浮窗的完整显示状态 */
export interface FloatState {
  view: FloatView
  /** login/syncing/empty 时显示的文字 */
  message: string
  word: Word | null
  exampleIndex: number
  expanded: boolean
  /** 用户点击固定展开（鼠标移开也不收起） */
  pinned: boolean
  paused: PauseReason[]
  mode: Mode
  recallFirst: RecallFirst
  accent: Accent
  sentenceRate: number
  look: FloatLook
  /** 不挡路的提示，如登录已过期；没有则为 null */
  notice: string | null
  /** 有新版本时是它的版本号（不带 v），没有则为 null；浮窗和托盘据此提示，点一下去下载 */
  update: string | null
  /** 最近一次评分，用于做一下反馈动画 */
  lastRating: LocalRating | null
  /** 每次换词自增，渲染端据此重置状态 */
  seq: number
}

export interface AuthStatus {
  state: 'none' | 'checking' | 'ok' | 'expired'
  /** token 过期时间（毫秒） */
  expiresAt?: number
  book?: BookInfo
}

export interface SyncStatus {
  phase: 'idle' | 'book' | 'today' | 'extras'
  done: number
  total: number
  error?: string
  lastBookSync: number
  lastTodaySync: number
  extrasDone: number
  extrasTotal: number
}

/** “同步到扇贝”的运行情况，设置页显示用 */
export interface WritebackStatus {
  /** 还没上报给扇贝的评分条数 */
  pending: number
  /** 今天已经改到扇贝里的词数 */
  todayWords: number
  /** 最近一次成功上报的时间（毫秒），没有为 0 */
  lastAt: number
  error?: string
}

/** “检查更新”的结果，设置页“关于”里显示用 */
export interface UpdateStatus {
  state: 'idle' | 'checking' | 'latest' | 'available' | 'error'
  /** 正在运行的版本，如 0.2.1 */
  current: string
  /** 最新发布的版本（不带 v）；检查成功后才有 */
  latest?: string
  /** 最新发布的时间（毫秒），读不到为 0 */
  publishedAt?: number
  /** 有新版本时的更新说明（纯文本，已截短） */
  notes?: string
  /** 有新版本、且发布里有适合这台电脑的安装包时：文件名和大小（字节）。下载地址只在主进程里，页面按名字“download”去打开 */
  download?: { name: string; size: number }
  /** 最近一次检查结束的时间（毫秒），还没检查过为 0 */
  checkedAt: number
  /** state 为 error 时的原因 */
  error?: string
}
export interface StatsView {
  today: DayStats
  /** 各 Leitner 盒子里的词数，下标 0..5；只统计扇贝模式的词，本地词库模式用 FSRS，没有盒子概念 */
  boxes: number[]
  totalWords: number
  poolSize: number
}
/** 本地词库在线查词的状态，设置页显示用 */
export interface LookupStatus {
  /**
   * off：没开（不是本地词库模式，或者关了在线查词）；idle：存的够了，在等；working：正在查；
   * waiting：出错了，过一会儿自动重试；stopped：连续几次读不懂，停下了（接口的格式可能变了）
   */
  state: 'off' | 'idle' | 'working' | 'waiting' | 'stopped'
  /** 当前词书里：查到了、在线词典里没有、还没查的各有多少 */
  ready: number
  missing: number
  pending: number
  /** waiting 和 stopped 时的原因 */
  error?: string
  /** waiting 时，什么时候会再试（毫秒时间戳） */
  retryAt?: number
}
/** 本地词书的概览（设置页的词书列表用） */
export interface LocalBookView {
  id: string
  name: string
  total: number
  ready: number
  missing: number
  pending: number
  /** mine：自己导入的；builtin：内置词表 */
  origin: 'mine' | 'builtin'
}
export interface LocalLibraryView {
  books: LocalBookView[]
}
/** 导入单词的结果 */
export interface ImportOutcome {
  bookId: string
  name: string
  added: number
  rejected: number
  duplicates: number
}
/** “词书市场”里的一本内置词表（只是目录信息，不含单词本身） */
export interface BuiltinCatalogEntry {
  id: string
  name: string
  desc: string
  category: string
  count: number
}
