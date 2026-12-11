import { ABOUT, LATEST_RELEASE_URL, RELEASE_URL_PREFIX } from '../../shared/about'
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
  return {
    version: formatVersion(v),
    url: safeReleaseUrl(o.html_url),
    notes: tidyNotes(o.body),
    publishedAt: Number.isFinite(published) ? published : 0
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
