import { describe, expect, it } from 'vitest'
import { LATEST_RELEASE_URL, LINK_URLS } from '../../src/shared/about'
import { resolveLink } from '../../src/main/update/links'
import { TAG_URL } from './helpers/update'

describe('resolveLink：设置页只能按名字打开预设的链接', () => {
  it('预设的名字换成对应的网址，全都在本项目或作者的 GitHub 下', () => {
    for (const [key, url] of Object.entries(LINK_URLS)) {
      expect(resolveLink(key, null), key).toBe(url)
      expect(url.startsWith('https://github.com/Xin-Felix'), key).toBe(true)
    }
    expect(LINK_URLS.repo).toBe('https://github.com/Xin-Felix/studyword')
    expect(LINK_URLS.issues).toBe('https://github.com/Xin-Felix/studyword/issues')
  })

  it('latest：有新版本就是那个发布页，否则是兜底的最新发布页', () => {
    expect(resolveLink('latest', TAG_URL)).toBe(TAG_URL)
    expect(resolveLink('latest', null)).toBe(LATEST_RELEASE_URL)
  })

  it('不在表里的一律不认：网址、空串、原型链上的名字、非字符串', () => {
    for (const key of ['https://evil.example', 'http://github.com', '', 'REPO', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 123, null, undefined, ['repo'], { repo: 1 }]) {
      expect(resolveLink(key, TAG_URL), String(key)).toBeNull()
    }
  })
})
