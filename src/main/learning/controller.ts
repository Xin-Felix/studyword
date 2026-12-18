import type { LocalRating, Progress } from '../../shared/progress'
import type { PoolKind, Settings } from '../../shared/settings'
import type { FloatState, FloatView, PauseReason } from '../../shared/state'
import { isLocalWordId, type Word } from '../../shared/words'
import { pickNext } from './picker'
import { buildPool } from './pool'

export interface Overlay {
  view: Exclude<FloatView, 'word'>
  message: string
}

export interface ControllerDeps {
  settings: { get(): Settings }
  words: { all(): Word[]; get(id: string): Word | undefined }
  progress: {
    get(id: string): Progress | undefined
    markShown(id: string, now: number): void
    recordRating(id: string, rating: LocalRating, now: number): Progress
    todayIds(): string[]
  }
  emit: (state: FloatState) => void
  onPlay: (kind: 'word' | 'example') => void
  /** 评分已经记到本地之后调用，用来把评分同步到别处（比如写回扇贝） */
  onRated?: (id: string, rating: LocalRating) => void
  now?: () => number
  random?: () => number
  /** 返回非空就用它当词池，不看设置里的“今日列表/整本书”。本地词库模式永远用整本书 */
  poolKind?: () => PoolKind | null
  /** 只让返回 true 的词进入轮播。本地词库里还没在线查到释义的词不能出现在浮窗里 */
  isReady?: (w: Word) => boolean
}

/** 管“现在显示哪个词、什么时候换、哪些情况下暂停”。不碰 Electron，也不自带定时器，由外部每秒调一次 tick()。 */
export class FloatController {
  private currentId: string | null = null
  private exampleIndex = 0
  private pinned = false
  private hovering = false
  private suppressHover = false
  private userPaused = false
  private idle = false
  private media = false
  private overlay: Overlay | null = null
  private notice: string | null = null
  private update: string | null = null
  private lastRating: LocalRating | null = null
  private seq = 0
  /** 当前词开始计时的时间；到点与否按“现在的间隔设置”判断，改了间隔立刻生效 */
  private since = 0

  constructor(private readonly d: ControllerDeps) {}

  private now(): number {
    return (this.d.now ?? Date.now)()
  }

  start(): void {
    if (!this.overlay && !this.currentId) this.next()
    else this.emitState()
  }

  tick(): void {
    if (this.overlay || this.pauseReasons().length > 0) return
    if (this.now() - this.since >= this.d.settings.get().intervalSec * 1000) this.next()
  }

  next(rated: LocalRating | null = null): void {
    if (this.overlay) return
    const { words, progress } = this.d
    const settings = this.d.settings.get()
    const built = buildPool({
      kind: this.d.poolKind?.() ?? settings.pool,
      all: words.all(),
      todayIds: progress.todayIds(),
      progress: (id) => progress.get(id)
    })
    const pool = this.d.isReady ? built.filter(this.d.isReady) : built
    const now = this.now()
    const w = pickNext({
      words: pool,
      progress: (id) => progress.get(id),
      now,
      random: this.d.random ?? Math.random,
      excludeId: this.currentId
    })
    this.currentId = w?.id ?? null
    this.exampleIndex = 0
    this.lastRating = rated
    this.seq++
    this.since = now
    if (w) progress.markShown(w.id, now)
    this.emitState()
    if (w && settings.autoPlay && !this.overlay) this.d.onPlay('word')
  }

  rate(rating: LocalRating): void {
    if (!this.currentId || this.overlay) return
    // “简单”是本地词库多出来的一档（对应 FSRS 的 Easy），扇贝模式的词没有这个概念，忽略掉
    if (rating === 'easy' && !isLocalWordId(this.currentId)) return
    this.d.progress.recordRating(this.currentId, rating, this.now())
    this.d.onRated?.(this.currentId, rating)
    // 固定着就保持展开，直接看下一个词；没固定时才收起，鼠标离开再进来才重新展开
    if (!this.pinned) {
      this.hovering = false
      this.suppressHover = true
    }
    this.next(rating)
  }

  setHover(hovering: boolean): void {
    if (!hovering) this.suppressHover = false
    else if (this.suppressHover) return
    this.mutate(() => (this.hovering = hovering))
  }

  togglePin(): void {
    this.mutate(() => (this.pinned = !this.pinned))
  }
  setUserPaused(paused: boolean): void {
    this.mutate(() => (this.userPaused = paused))
  }
  toggleUserPaused(): void {
    this.setUserPaused(!this.userPaused)
  }
  setIdle(idle: boolean): void {
    this.mutate(() => (this.idle = idle))
  }
  setMedia(media: boolean): void {
    this.mutate(() => (this.media = media))
  }

  setOverlay(overlay: Overlay | null): void {
    this.overlay = overlay
    if (!overlay && !this.currentWord()) this.next()
    else this.emitState()
  }

  setNotice(notice: string | null): void {
    if (notice === this.notice) return
    this.notice = notice
    this.emitState()
  }

  /** 有新版本时给它的版本号（不带 v），没有就传 null；浮窗和托盘据此提示 */
  setUpdate(version: string | null): void {
    if (version === this.update) return
    this.update = version
    this.emitState()
  }
  cycleExample(): void {
    const n = this.currentWord()?.examples?.length ?? 0
    if (n > 1) {
      this.exampleIndex = (this.exampleIndex + 1) % n
      this.emitState()
    }
  }

  play(kind: 'word' | 'example'): void {
    if (this.currentWord()) this.d.onPlay(kind)
  }

  /** 设置或词库变了：只刷新显示；repick 为 true 时换一个词（比如词池切换了） */
  refresh(repick = false): void {
    if (repick && !this.overlay) this.next()
    else this.emitState()
  }

  currentWord(): Word | null {
    return this.currentId ? (this.d.words.get(this.currentId) ?? null) : null
  }

  pauseReasons(): PauseReason[] {
    const s = this.d.settings.get()
    const r: PauseReason[] = []
    if (this.userPaused) r.push('user')
    if (this.idle && s.pauseOnIdle) r.push('idle')
    if (this.hovering || this.pinned) r.push('hover')
    if (this.media && s.hideOnMedia) r.push('media')
    return r
  }

  /** 状态变化后：若从暂停恢复，重新计时，让这个词再完整显示一个间隔 */
  private mutate(change: () => void): void {
    const wasPaused = this.pauseReasons().length > 0
    change()
    if (wasPaused && this.pauseReasons().length === 0) this.since = this.now()
    this.emitState()
  }

  emitState(): void {
    this.d.emit(this.getState())
  }

  getState(): FloatState {
    const s = this.d.settings.get()
    const word = this.currentWord()
    return {
      view: this.overlay ? this.overlay.view : word ? 'word' : 'empty',
      message: this.overlay?.message ?? (word ? '' : '词池是空的，请先同步词库'),
      word,
      exampleIndex: this.exampleIndex,
      expanded: this.hovering || this.pinned,
      pinned: this.pinned,
      paused: this.pauseReasons(),
      mode: s.mode,
      recallFirst: s.recallFirst,
      accent: s.accent,
      sentenceRate: s.sentenceRate,
      look: { floatScale: s.floatScale, floatOpacity: s.floatOpacity, floatBg: s.floatBg, floatFg: s.floatFg },
      notice: this.notice,
      update: this.update,
      lastRating: this.lastRating,
      seq: this.seq
    }
  }
}
