import { describe, expect, it, vi } from 'vitest'
import { LATEST_RELEASE_URL } from '../../src/shared/about'
import { release, reply, TAG_URL } from './helpers/update'
import { fetchLatestRelease, LATEST_API_URL, parseRelease, safeReleaseUrl, tidyNotes, UpdateCheckError } from '../../src/main/update/release'

const get = (fetchImpl: () => Promise<Response>) => fetchLatestRelease(fetchImpl, { userAgent: 'StudyWord/0.2.1 test' })
const message = async (p: Promise<unknown>): Promise<string> => {
  const e = await p.then(() => null, (x: unknown) => x)
  expect(e).toBeInstanceOf(UpdateCheckError)
  return (e as Error).message
}

describe('fetchLatestRelease', () => {
  it('读最新发布：版本号去掉 v，带上发布页、说明和发布时间', async () => {
    const r = await get(async () => reply(release()))
    expect(r).toEqual({ version: '0.2.2', url: TAG_URL, notes: 'StudyWord v0.2.2\n- 新增“关于”页和检查更新', publishedAt: Date.parse('2026-12-12T01:02:03Z') })
  })

  it('请求：只读 GET，不带 cookie，带上 User-Agent，有超时', async () => {
    const f = vi.fn(async (..._a: [string, RequestInit?]) => reply(release()))
    await fetchLatestRelease(f, { userAgent: 'StudyWord/0.2.1 test' })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe(LATEST_API_URL)
    expect(url).toBe('https://api.github.com/repos/Xin-Felix/studyword/releases/latest')
    expect(init).toMatchObject({ credentials: 'omit', headers: { 'User-Agent': 'StudyWord/0.2.1 test', Accept: 'application/vnd.github+json' } })
    expect(init?.method).toBeUndefined()
    expect(init?.body).toBeUndefined()
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('HTTP 错误换成能看懂的原因', async () => {
    expect(await message(get(async () => reply('{}', 404)))).toContain('404')
    expect(await message(get(async () => reply('{}', 403)))).toContain('限制')
    expect(await message(get(async () => reply('{}', 429)))).toContain('限制')
    expect(await message(get(async () => reply('{}', 503)))).toContain('503')
    expect(await message(get(async () => reply('{}', 418)))).toContain('418')
  })

  it('断网和超时分开说，都提示可能要代理', async () => {
    expect(await message(get(async () => Promise.reject(new TypeError('fetch failed'))))).toContain('连不上')
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    const slow = await message(get(async () => Promise.reject(timeout)))
    expect(slow).toContain('超时')
    expect(slow).toContain('代理')
  })

  it('回复不是 JSON、缺 tag_name、版本号不认识、草稿或预发布：都当作失败', async () => {
    expect(await message(get(async () => reply('<html>rate limited</html>')))).toContain('读不懂')
    expect(await message(get(async () => reply({ name: 'x' })))).toContain('读不懂')
    expect(await message(get(async () => reply(null)))).toContain('读不懂')
    expect(await message(get(async () => reply(release({ tag_name: 'nightly-2026' }))))).toContain('nightly-2026')
    expect(await message(get(async () => reply(release({ prerelease: true }))))).toContain('不是正式版')
    expect(await message(get(async () => reply(release({ draft: true }))))).toContain('不是正式版')
  })
})

describe('safeReleaseUrl：接口给的地址不可信', () => {
  it('本项目发布页的地址原样用', () => {
    expect(safeReleaseUrl(TAG_URL)).toBe(TAG_URL)
    expect(safeReleaseUrl('https://github.com/Xin-Felix/studyword/releases/latest')).toBe('https://github.com/Xin-Felix/studyword/releases/latest')
  })

  it('别的网站、http、带账号密码或端口、路径穿越、非网址、不是字符串：一律换成兜底地址', () => {
    const bad = [
      'https://evil.example/Xin-Felix/studyword/releases/tag/v1',
      'http://github.com/Xin-Felix/studyword/releases/tag/v1',
      'https://github.com.evil.example/Xin-Felix/studyword/releases/tag/v1',
      'https://user:pw@github.com/Xin-Felix/studyword/releases/tag/v1',
      'https://github.com:8443/Xin-Felix/studyword/releases/tag/v1',
      'https://github.com/Xin-Felix/studyword/releases/../../evil/x',
      'https://github.com/Xin-Felix/other-repo/releases/tag/v1',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'not a url',
      '',
      123,
      null,
      undefined
    ]
    for (const raw of bad) expect(safeReleaseUrl(raw), String(raw)).toBe(LATEST_RELEASE_URL)
  })

  it('parseRelease 里用的就是它', () => {
    expect(parseRelease(release({ html_url: 'https://evil.example/' })).url).toBe(LATEST_RELEASE_URL)
  })
})

describe('tidyNotes', () => {
  it('去掉标题井号、加粗和反引号，压缩连续空行', () => {
    expect(tidyNotes('## 标题\r\n\r\n\r\n\r\n- **新增** `a`\n### 小标题')).toBe('标题\n\n- 新增 a\n小标题')
  })

  it('太长的截断并加省略号；不是字符串当作没有', () => {
    const out = tidyNotes('字'.repeat(1000), 50)
    expect(out).toBe(`${'字'.repeat(50)}…`)
    expect(tidyNotes(null)).toBe('')
    expect(tidyNotes(undefined)).toBe('')
    expect(tidyNotes(42)).toBe('')
  })
})
