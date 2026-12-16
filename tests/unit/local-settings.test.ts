import { describe, expect, it } from 'vitest'
import { normalizeSettings } from '../../src/shared/normalize'
import { DEFAULT_SETTINGS } from '../../src/shared/settings'
describe('本地词库的设置项', () => {
  it('默认：用扇贝账号，没选本地词书，在线查词开着（本地词库模式里才会真的联网）', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ source: 'shanbay', localBookId: null, onlineLookup: true })
  })
  it('老用户的设置文件里没有这些项：读进来补成默认值，别的设置原样保留', () => {
    const old = { intervalSec: 45, writeBack: true, floatScale: 1.2, pool: 'book' }
    const s = normalizeSettings(old)
    expect(s).toMatchObject({ source: 'shanbay', localBookId: null, onlineLookup: true, intervalSec: 45, writeBack: true, floatScale: 1.2, pool: 'book' })
  })
  it('source 只认 shanbay 和 local，别的都回到 shanbay', () => {
    expect(normalizeSettings({ source: 'local' }).source).toBe('local')
    for (const bad of ['', 'LOCAL', 'youdao', null, 1, undefined, {}]) expect(normalizeSettings({ source: bad }).source, String(bad)).toBe('shanbay')
  })
  it('localBookId 只认 local- 开头的短 id；别的（路径、网址、超长、大写）一律当没选', () => {
    for (const ok of ['local-mine-1', 'local-list-cet4', 'local-a']) expect(normalizeSettings({ localBookId: ok }).localBookId, ok).toBe(ok)
    for (const bad of ['', 'mine-1', 'local-', 'local-../x', 'local-A', 'local-a b', `local-${'a'.repeat(61)}`, 'http://x', null, 5, {}, undefined]) {
      expect(normalizeSettings({ localBookId: bad }).localBookId, String(bad)).toBeNull()
    }
  })
  it('onlineLookup 只认布尔值；别的类型用默认值（开）', () => {
    expect(normalizeSettings({ onlineLookup: false }).onlineLookup).toBe(false)
    expect(normalizeSettings({ onlineLookup: true }).onlineLookup).toBe(true)
    for (const bad of ['false', 0, null, undefined]) expect(normalizeSettings({ onlineLookup: bad }).onlineLookup, String(bad)).toBe(true)
  })
})
