import { describe, expect, it } from 'vitest'
import { compareVersions, formatVersion, isNewer, parseVersion } from '../../src/main/update/version'

describe('parseVersion', () => {
  it('认 v 开头或不带 v 的 x.y.z，带预发布标识和构建信息也行', () => {
    expect(parseVersion('v0.2.1')).toEqual({ major: 0, minor: 2, patch: 1, pre: [] })
    expect(parseVersion(' 1.10.0 ')).toEqual({ major: 1, minor: 10, patch: 0, pre: [] })
    expect(parseVersion('0.3.0-rc.1')).toEqual({ major: 0, minor: 3, patch: 0, pre: ['rc', '1'] })
    expect(parseVersion('1.0.0+build.5')).toEqual({ major: 1, minor: 0, patch: 0, pre: [] })
  })

  it('格式不对一律返回 null', () => {
    for (const bad of ['', 'v1', '1.2', '1.2.3.4', 'latest', 'v1.2.x', '1.2.3-', '１.２.３', '99999999999999999999.0.0']) {
      expect(parseVersion(bad), bad).toBeNull()
    }
  })

  it('formatVersion 去掉 v，保留预发布标识', () => {
    expect(formatVersion(parseVersion('v0.2.1')!)).toBe('0.2.1')
    expect(formatVersion(parseVersion('v0.3.0-rc.1+abc')!)).toBe('0.3.0-rc.1')
  })
})

describe('isNewer', () => {
  it('按数字比较，不是按字符串：0.10.0 比 0.9.9 新', () => {
    expect(isNewer('0.2.2', '0.2.1')).toBe(true)
    expect(isNewer('0.10.0', '0.9.9')).toBe(true)
    expect(isNewer('1.0.0', '0.99.99')).toBe(true)
    expect(isNewer('v0.2.2', '0.2.1')).toBe(true)
  })

  it('相同或更旧都不算新（开发版比线上新时不提示降级）', () => {
    expect(isNewer('0.2.1', '0.2.1')).toBe(false)
    expect(isNewer('0.2.0', '0.2.1')).toBe(false)
    expect(isNewer('0.1.9', '0.2.0')).toBe(false)
  })

  it('预发布版比同号的正式版小，预发布之间按 semver 规则比', () => {
    const c = (a: string, b: string): number => compareVersions(parseVersion(a)!, parseVersion(b)!)
    expect(c('0.3.0-rc.1', '0.3.0')).toBeLessThan(0)
    expect(c('0.3.0', '0.3.0-rc.1')).toBeGreaterThan(0)
    expect(c('0.3.0-rc.2', '0.3.0-rc.1')).toBeGreaterThan(0)
    expect(c('0.3.0-rc.10', '0.3.0-rc.2')).toBeGreaterThan(0)
    expect(c('0.3.0-beta', '0.3.0-rc')).toBeLessThan(0)
    expect(c('0.3.0-1', '0.3.0-alpha')).toBeLessThan(0)
    expect(c('0.3.0-rc', '0.3.0-rc.1')).toBeLessThan(0)
    expect(c('0.3.0-rc.1', '0.3.0-rc.1')).toBe(0)
    expect(isNewer('0.3.0', '0.3.0-rc.1')).toBe(true)
    expect(isNewer('0.3.0-rc.1', '0.3.0')).toBe(false)
  })

  it('任何一边读不懂就不提示', () => {
    expect(isNewer('nightly', '0.2.1')).toBe(false)
    expect(isNewer('0.2.2', 'dev')).toBe(false)
    expect(isNewer('', '')).toBe(false)
  })
})
