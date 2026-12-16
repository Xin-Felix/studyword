import { ABOUT } from '../../shared/about'
import type { UpdateStatus } from '../../shared/state'
import { fetchLatestRelease, pickInstaller, UpdateCheckError, type FetchLike, type LatestRelease, type Platform, type ReleaseAsset } from './release'
import { isNewer } from './version'

export interface UpdateDeps {
  /** 正在运行的版本，如 0.2.1 */
  currentVersion: string
  fetch: FetchLike
  /** 只给开发和测试用：换成别的接口地址 */
  apiUrl?: string
  /** 这台电脑的系统和架构，用来挑安装包；不给就不提供“直接下载”，只给发布页 */
  platform?: Platform
  /** 设置里“启动时自动检查更新”开着吗。只管自动检查，设置页的按钮不受它限制 */
  enabled: () => boolean
  onStatus: (s: UpdateStatus) => void
  now?: () => number
  log?: (msg: string, e?: unknown) => void
}

/** 启动后等一会儿再查，不和启动时的其它事情抢 */
export const FIRST_CHECK_DELAY_MS = 15_000
/** 之后每隔多久查一次（应用一直开着的话） */
export const CHECK_INTERVAL_MS = 24 * 3600 * 1000

/**
 * 去 GitHub 看有没有比当前更新的发布。
 *
 * 只检查、不下载、不安装：有新版本时设置页给一个发布页的链接，由用户自己去下。
 * 自动检查失败不打扰人（保留上一次的结果）；用户点按钮检查失败，才把原因显示出来。
 */
export class UpdateService {
  private status: UpdateStatus
  private release: LatestRelease | null = null
  private installer: ReleaseAsset | null = null
  private inflight: Promise<UpdateStatus> | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private disposed = false

  constructor(private readonly d: UpdateDeps) {
    this.status = { state: 'idle', current: d.currentVersion, checkedAt: 0 }
  }

  getStatus(): UpdateStatus {
    return this.status
  }

  /** 有新版本时，它的发布页地址（已校验过，一定在本项目的仓库里）；否则为 null */
  latestUrl(): string | null {
    return this.status.state === 'available' && this.release ? this.release.url : null
  }

  /** 有新版本且发布里有适合这台电脑的安装包时，它的下载地址（已校验过，一定是本项目这个发布下的文件）；否则为 null */
  downloadUrl(): string | null {
    return this.status.state === 'available' && this.installer ? this.installer.url : null
  }
  /** 设置页的“检查更新”按钮：不管自动检查开没开都查。正在查的时候再调用，拿到的是同一次的结果；不会抛错 */
  check(): Promise<UpdateStatus> {
    return this.run(true)
  }

  /** 启动后查一次，之后每天一次。到点时自动检查关着就什么也不做 */
  start(): void {
    this.schedule(FIRST_CHECK_DELAY_MS)
  }

  dispose(): void {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private schedule(ms: number): void {
    if (this.disposed) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.tick(), ms)
  }

  private async tick(): Promise<void> {
    this.timer = null
    try {
      if (this.d.enabled()) await this.run(false)
    } finally {
      this.schedule(CHECK_INTERVAL_MS)
    }
  }

  private run(manual: boolean): Promise<UpdateStatus> {
    if (this.inflight) return this.inflight
    const before = this.status
    this.emit({ ...before, state: 'checking', error: undefined })
    this.inflight = this.fetchAndJudge(manual, before).finally(() => {
      this.inflight = null
    })
    return this.inflight
  }

  private async fetchAndJudge(manual: boolean, before: UpdateStatus): Promise<UpdateStatus> {
    const now = (this.d.now ?? Date.now)()
    try {
      const r = await fetchLatestRelease(this.d.fetch, {
        userAgent: `${ABOUT.name}/${this.d.currentVersion} (+https://github.com/${ABOUT.repo})`,
        apiUrl: this.d.apiUrl
      })
      this.release = r
      const newer = isNewer(r.version, this.d.currentVersion)
      this.installer = newer && this.d.platform ? pickInstaller(r, this.d.platform) : null
      this.emit({
        state: newer ? 'available' : 'latest',
        current: this.d.currentVersion,
        latest: r.version,
        publishedAt: r.publishedAt,
        notes: newer ? r.notes : undefined,
        ...(this.installer ? { download: { name: this.installer.name, size: this.installer.size } } : {}),
        checkedAt: now
      })
    } catch (e) {
      this.d.log?.('检查更新失败', e)
      if (manual) {
        this.emit({ ...before, state: 'error', error: e instanceof UpdateCheckError ? e.message : '检查更新时出了意外的错误', checkedAt: now })
      } else {
        // 自动检查失败：悄悄回到检查之前的样子，下次再试
        this.emit(before)
      }
    }
    return this.status
  }

  private emit(s: UpdateStatus): void {
    this.status = s
    this.d.onStatus(s)
  }
}
