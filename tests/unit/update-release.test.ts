import { describe, expect, it, vi } from 'vitest'
import { LATEST_RELEASE_URL } from '../../src/shared/about'
import { asset, assets022, release, reply, TAG_URL } from './helpers/update'
import { fetchLatestRelease, installerName, LATEST_API_URL, parseAssets, parseRelease, pickInstaller, safeAssetUrl, safeReleaseUrl, tidyNotes, UpdateCheckError } from '../../src/main/update/release'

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
describe('发布里的安装包：parseAssets / safeAssetUrl（接口给的内容不可信）', () => {
  it('地址正好是本项目这个发布下的同名文件才收，带上名字和大小', () => {
    const got = parseAssets(assets022(), 'v0.2.2')
    expect(got.map((a) => a.name)).toEqual(['StudyWord-0.2.2-arm64.dmg', 'StudyWord-0.2.2-win-x64-setup.exe', 'StudyWord-0.2.2-win-x64.zip'])
    expect(got[0]).toEqual({
      name: 'StudyWord-0.2.2-arm64.dmg',
      size: 117_921_892,
      url: 'https://github.com/Xin-Felix/studyword/releases/download/v0.2.2/StudyWord-0.2.2-arm64.dmg'
    })
  })
  it('地址不对的文件整个丢掉：别的网站、别的仓库、别的发布、别的文件名、http、账号端口、查询串、路径穿越', () => {
    const name = 'StudyWord-0.2.2-arm64.dmg'
    const good = `https://github.com/Xin-Felix/studyword/releases/download/v0.2.2/${name}`
    const bad = [
      `https://evil.example/Xin-Felix/studyword/releases/download/v0.2.2/${name}`,
      `https://github.com.evil.example/Xin-Felix/studyword/releases/download/v0.2.2/${name}`,
      `http://github.com/Xin-Felix/studyword/releases/download/v0.2.2/${name}`,
      `https://user:pw@github.com/Xin-Felix/studyword/releases/download/v0.2.2/${name}`,
      `https://github.com:8443/Xin-Felix/studyword/releases/download/v0.2.2/${name}`,
      `https://github.com/Xin-Felix/other-repo/releases/download/v0.2.2/${name}`,
      `https://github.com/Xin-Felix/studyword/releases/download/v0.2.1/${name}`,
      'https://github.com/Xin-Felix/studyword/releases/download/v0.2.2/StudyWord-9.9.9-arm64.dmg',
      `https://github.com/Xin-Felix/studyword/releases/download/v0.2.2/${name}?x=1`,
      `https://github.com/Xin-Felix/studyword/releases/download/v0.2.2/${name}#frag`,
      `https://github.com/Xin-Felix/studyword/releases/download/v0.2.2/../../../../evil/${name}`,
      'javascript:alert(1)',
      'not a url',
      '',
      123,
      null,
      undefined
    ]
    for (const url of bad) expect(safeAssetUrl(url, 'v0.2.2', name), String(url)).toBeNull()
    expect(safeAssetUrl(good, 'v0.2.2', name)).toBe(good)
    expect(parseAssets([{ ...asset(name), browser_download_url: bad[0] }], 'v0.2.2')).toEqual([])
  })
  it('名字或大小不合理的丢掉，其余照收；不是数组就当没有', () => {
    const ok = asset('StudyWord-0.2.2-arm64.dmg')
    const junk = [
      null, 'x', 7, [],
      { ...ok, name: '' },
      { ...ok, name: 'a/b.dmg' },
      { ...ok, name: 'x'.repeat(201) },
      { ...ok, name: 42 },
      { ...ok, size: -1 },
      { ...ok, size: Number.NaN },
      { ...ok, size: '117' },
      { ...ok, browser_download_url: undefined }
    ]
    expect(parseAssets([...junk, ok], 'v0.2.2').map((a) => a.name)).toEqual(['StudyWord-0.2.2-arm64.dmg'])
    for (const raw of [undefined, null, 'x', 5, {}, { length: 1 }]) expect(parseAssets(raw, 'v0.2.2')).toEqual([])
  })
  it('最多只看前 50 个', () => {
    const many = Array.from({ length: 80 }, (_, i) => asset(`f${i}.bin`))
    expect(parseAssets(many, 'v0.2.2')).toHaveLength(50)
  })
  it('parseRelease：有合格的文件才带 assets 字段，没有就不带（和以前的返回一模一样）', () => {
    expect(parseRelease(release({ assets: assets022() })).assets).toHaveLength(3)
    expect('assets' in parseRelease(release())).toBe(false)
    expect('assets' in parseRelease(release({ assets: [] }))).toBe(false)
    expect('assets' in parseRelease(release({ assets: [{ ...asset('x.dmg'), browser_download_url: 'https://evil.example/x.dmg' }] }))).toBe(false)
  })
})
describe('installerName / pickInstaller：这台电脑该下哪个文件', () => {
  const arm = { os: 'darwin', arch: 'arm64' }
  const win = { os: 'win32', arch: 'x64' }
  it('Apple 芯片的 Mac 下 dmg；Windows（x64，ARM 版 Windows 也行）下安装包而不是 zip', () => {
    expect(installerName('0.2.2', arm)).toBe('StudyWord-0.2.2-arm64.dmg')
    expect(installerName('0.2.2', win)).toBe('StudyWord-0.2.2-win-x64-setup.exe')
    expect(installerName('0.2.2', { os: 'win32', arch: 'arm64' })).toBe('StudyWord-0.2.2-win-x64-setup.exe')
  })
  it('没发布的组合不给：Intel Mac、32 位 Windows、Linux、不认识的系统', () => {
    for (const p of [{ os: 'darwin', arch: 'x64' }, { os: 'win32', arch: 'ia32' }, { os: 'linux', arch: 'x64' }, { os: 'freebsd', arch: 'arm64' }, { os: '', arch: '' }]) {
      expect(installerName('0.2.2', p), `${p.os}/${p.arch}`).toBeNull()
    }
  })
  it('从发布的文件里挑出对应的那个', () => {
    const r = parseRelease(release({ assets: assets022() }))
    expect(pickInstaller(r, arm)?.name).toBe('StudyWord-0.2.2-arm64.dmg')
    expect(pickInstaller(r, win)?.name).toBe('StudyWord-0.2.2-win-x64-setup.exe')
    expect(pickInstaller(r, { os: 'linux', arch: 'x64' })).toBeNull()
  })
  it('发布里没有对应文件、或者版本号对不上的文件，宁可不给（退回发布页）', () => {
    const only = (name: string) => parseRelease(release({ assets: [asset(name)] }))
    expect(pickInstaller(only('StudyWord-0.2.2-win-x64.zip'), win)).toBeNull()
    expect(pickInstaller(only('StudyWord-9.9.9-arm64.dmg'), arm)).toBeNull()
    expect(pickInstaller(only('StudyWord-0.2.2-win-x64-setup.exe'), arm)).toBeNull()
    expect(pickInstaller(parseRelease(release()), arm)).toBeNull()
  })
})
