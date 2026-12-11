import { describe, expect, it } from 'vitest'
import { normalizeSettings } from '../../src/shared/normalize'
import { DEFAULT_SETTINGS } from '../../src/shared/settings'

describe('设置项 autoCheckUpdate（启动时自动检查更新）', () => {
  it('默认开；老版本存下的设置里没有这一项，也按默认开', () => {
    expect(DEFAULT_SETTINGS.autoCheckUpdate).toBe(true)
    expect(normalizeSettings({}).autoCheckUpdate).toBe(true)
    expect(normalizeSettings({ intervalSec: 60, floatScale: 1.2 }).autoCheckUpdate).toBe(true)
  })

  it('用户关掉后保持关；不是布尔值的乱输入回到默认', () => {
    expect(normalizeSettings({ autoCheckUpdate: false }).autoCheckUpdate).toBe(false)
    expect(normalizeSettings({ autoCheckUpdate: true }).autoCheckUpdate).toBe(true)
    for (const junk of ['false', 0, 1, null, undefined, {}, []]) {
      expect(normalizeSettings({ autoCheckUpdate: junk }).autoCheckUpdate, String(junk)).toBe(true)
    }
  })
})
