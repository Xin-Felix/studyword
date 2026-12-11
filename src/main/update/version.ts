export interface Version {
  major: number
  minor: number
  patch: number
  /** 预发布标识，如 0.3.0-rc.1 里的 ['rc', '1']；正式版为空 */
  pre: string[]
}

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

/** 解析 `v0.2.1`、`0.2.1`、`0.3.0-rc.1`；格式不对返回 null */
export function parseVersion(text: string): Version | null {
  const m = SEMVER.exec(text.trim())
  if (!m) return null
  const nums = [m[1], m[2], m[3]].map(Number)
  if (!nums.every(Number.isSafeInteger)) return null
  return { major: nums[0], minor: nums[1], patch: nums[2], pre: m[4] ? m[4].split('.') : [] }
}

export function formatVersion(v: Version): string {
  return `${v.major}.${v.minor}.${v.patch}${v.pre.length > 0 ? `-${v.pre.join('.')}` : ''}`
}

const isNumeric = (s: string): boolean => /^\d+$/.test(s)

/** 按 semver 的优先级比较：a 大返回正数，小返回负数，相同返回 0；预发布版比同号的正式版小 */
export function compareVersions(a: Version, b: Version): number {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1
  }
  if (a.pre.length === 0 || b.pre.length === 0) return a.pre.length === b.pre.length ? 0 : a.pre.length === 0 ? 1 : -1
  for (let i = 0; i < Math.min(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i]
    const y = b.pre[i]
    if (x === y) continue
    // 纯数字的标识比较数值，并且比含字母的小；都含字母就按字符串比
    if (isNumeric(x) && isNumeric(y)) return Number(x) < Number(y) ? -1 : 1
    if (isNumeric(x) !== isNumeric(y)) return isNumeric(x) ? -1 : 1
    return x < y ? -1 : 1
  }
  return a.pre.length === b.pre.length ? 0 : a.pre.length < b.pre.length ? -1 : 1
}

/** latest 比 current 新吗？任何一个读不懂就当不新，宁可不提示也不乱提示 */
export function isNewer(latest: string, current: string): boolean {
  const l = parseVersion(latest)
  const c = parseVersion(current)
  return !!l && !!c && compareVersions(l, c) > 0
}
