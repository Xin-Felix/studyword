import { ABOUT, LATEST_RELEASE_URL, RELEASE_DOWNLOAD_PREFIX, RELEASE_URL_PREFIX } from '../../shared/about'
import { formatVersion, parseVersion } from './version'

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

/** 检查更新失败。message 是写给用户看的原因 */
export class UpdateCheckError extends Error {}

export interface LatestRelease {
  /** 不带 v 的版本号 */
  version: string
  /** 发布页地址，一定在本项目的仓库里 */
  url: string
  notes: string
  /** 发布时间（毫秒），读不到为 0 */
  publishedAt: number
  /** 发布里的文件。只收下载地址确实在本项目这个发布下的；一个也没有时不带这个字段 */
  assets?: ReleaseAsset[]
}
/** 发布里的一个文件（安装包） */
export interface ReleaseAsset {
  name: string
  /** 下载地址，一定是本项目这个发布下的这个文件 */
  url: string
  /** 字节数 */
  size: number
}

export const LATEST_API_URL = `https://api.github.com/repos/${ABOUT.repo}/releases/latest`

const UNREADABLE = 'GitHub 返回的内容读不懂'

function httpMessage(status: number): string {
  if (status === 404) return '没有找到发布信息（GitHub 返回 404）'
  if (status === 403 || status === 429) return 'GitHub 暂时限制了访问（请求太频繁），过一会儿再试'
  if (status >= 500) return `GitHub 暂时不可用（HTTP ${status}）`
  return `GitHub 返回了意外的状态（HTTP ${status}）`
}

const isTimeout = (e: unknown): boolean => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')

/**
 * 读 GitHub 上最新的正式发布（接口本身不会返回草稿和预发布）。
 * 只发一个不带任何账号信息的 GET 请求；返回的内容当作不可信的输入，逐项校验。
 */
export async function fetchLatestRelease(
  fetchImpl: FetchLike,
  opts: { userAgent: string; apiUrl?: string; timeoutMs?: number }
): Promise<LatestRelease> {
  let res: Response
  try {
    res = await fetchImpl(opts.apiUrl ?? LATEST_API_URL, {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': opts.userAgent },
      // 不带 cookie
      credentials: 'omit',
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000)
    })
  } catch (e) {
    throw new UpdateCheckError(isTimeout(e) ? '连接 GitHub 超时，可能是网络不通或需要代理' : '连不上 GitHub，可能是网络不通或需要代理', { cause: e })
  }
  if (!res.ok) throw new UpdateCheckError(httpMessage(res.status))
  let body: unknown
  try {
    body = await res.json()
  } catch (e) {
    throw new UpdateCheckError(isTimeout(e) ? '读取 GitHub 的回复超时' : UNREADABLE, { cause: e })
  }
  return parseRelease(body)
}

export function parseRelease(body: unknown): LatestRelease {
  const o = body as Record<string, unknown> | null
  if (typeof o !== 'object' || o === null || typeof o.tag_name !== 'string') throw new UpdateCheckError(UNREADABLE)
  if (o.draft === true || o.prerelease === true) throw new UpdateCheckError('最新的发布不是正式版')
  const v = parseVersion(o.tag_name)
  if (!v) throw new UpdateCheckError(`发布的版本号“${o.tag_name.slice(0, 30)}”格式不认识`)
  const published = typeof o.published_at === 'string' ? Date.parse(o.published_at) : NaN
  const assets = parseAssets(o.assets, o.tag_name)
  return {
    version: formatVersion(v),
    url: safeReleaseUrl(o.html_url),
    notes: tidyNotes(o.body),
    publishedAt: Number.isFinite(published) ? published : 0,
    ...(assets.length > 0 ? { assets } : {})
  }
}

/** 接口给的地址必须是本项目发布页（https、github.com、仓库路径之下），否则用兜底地址 */
export function safeReleaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return LATEST_RELEASE_URL
  try {
    const u = new URL(raw)
    const ok =
      u.protocol === 'https:' &&
      u.hostname === 'github.com' &&
      u.port === '' &&
      u.username === '' &&
      u.password === '' &&
      u.href.startsWith(RELEASE_URL_PREFIX)
    return ok ? u.href : LATEST_RELEASE_URL
  } catch {
    return LATEST_RELEASE_URL
  }
}

/** 发布说明是 Markdown，这里只去掉最碍眼的标记，当纯文本显示，并截短 */
export function tidyNotes(raw: unknown, max = 800): string {
  if (typeof raw !== 'string') return ''
  const text = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^\s{0,3}#{1,6}\s*/, '').replace(/\*\*|__|`/g, '').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text
}

const MAX_ASSETS = 50
/**
 * 发布里的文件列表，同样当作不可信的输入：名字和大小要合理，下载地址必须正好是
 * 本项目这个发布（tag）下、同名的那个文件，别的一律丢掉。
 */
export function parseAssets(raw: unknown, tag: string): ReleaseAsset[] {
  if (!Array.isArray(raw)) return []
  const out: ReleaseAsset[] = []
  for (const item of raw.slice(0, MAX_ASSETS)) {
    const a = item as Record<string, unknown> | null
    if (typeof a !== 'object' || a === null) continue
    const { name, size, browser_download_url: url } = a
    if (typeof name !== 'string' || name.length === 0 || name.length > 200 || name.includes('/')) continue
    if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) continue
    const safe = safeAssetUrl(url, tag, name)
    if (safe) out.push({ name, url: safe, size })
  }
  return out
}
/** 下载地址必须是 https://github.com/<本项目>/releases/download/<tag>/<文件名>，一个字符都不能多（查询串、片段都不行） */
export function safeAssetUrl(raw: unknown, tag: string, name: string): string | null {
  if (typeof raw !== 'string') return null
  try {
    const expected = new URL(`${RELEASE_DOWNLOAD_PREFIX}${encodeURIComponent(tag)}/${encodeURIComponent(name)}`)
    const u = new URL(raw)
    return u.href === expected.href ? u.href : null
  } catch {
    return null
  }
}
export interface Platform {
  /** process.platform */
  os: string
  /** process.arch */
  arch: string
}
/**
 * 这台电脑该下的安装包的文件名，没有适合的返回 null。
 * 命名来自 electron-builder.yml（有单元测试对着，改了配置这里没跟上会报出来）：
 * macOS 只发 Apple 芯片的 dmg；Windows 发 x64 安装包，ARM 版 Windows 靠系统自带的转译运行它。
 */
export function installerName(version: string, p: Platform): string | null {
  if (p.os === 'darwin' && p.arch === 'arm64') return `${ABOUT.name}-${version}-arm64.dmg`
  if (p.os === 'win32' && (p.arch === 'x64' || p.arch === 'arm64')) return `${ABOUT.name}-${version}-win-x64-setup.exe`
  return null
}
/** 在这个发布的文件里找适合这台电脑的安装包；只认文件名和发布版本号完全对得上的那个 */
export function pickInstaller(r: Pick<LatestRelease, 'version' | 'assets'>, p: Platform): ReleaseAsset | null {
  const want = installerName(r.version, p)
  return want ? (r.assets?.find((a) => a.name === want) ?? null) : null
}
