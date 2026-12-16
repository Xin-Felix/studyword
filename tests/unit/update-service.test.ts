import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UpdateStatus } from '../../src/shared/state'
import { CHECK_INTERVAL_MS, FIRST_CHECK_DELAY_MS, UpdateService } from '../../src/main/update/service'
import { asset, assets022, release, reply, TAG_URL } from './helpers/update'

afterEach(() => vi.useRealTimers())
const NOW = Date.parse('2026-12-12T08:00:00Z')

type Step = () => Promise<Response>
function setup(opts: { current?: string; enabled?: boolean } = {}) {
  const steps: Step[] = []
  const statuses: UpdateStatus[] = []
  const calls: Array<[string, RequestInit | undefined]> = []
  const flags = { enabled: opts.enabled ?? true }
  const svc = new UpdateService({
    currentVersion: opts.current ?? '0.2.1',
    fetch: async (url, init) => {
      calls.push([url, init])
      const next = steps.shift()
      if (!next) throw new Error('测试里没有安排这次请求')
      return next()
    },
    enabled: () => flags.enabled,
    onStatus: (s) => statuses.push(s),
    now: () => NOW
  })
  const answer = (body: unknown, status = 200): void => void steps.push(async () => reply(body, status))
  const fail = (e: unknown): void => void steps.push(async () => Promise.reject(e))
  return { svc, statuses, calls, flags, steps, answer, fail }
}

describe('UpdateService.check（设置页的按钮）', () => {
  it('发现新版本：先通知“正在检查”，再给出新版本、更新说明和发布页', async () => {
    const s = setup()
    s.answer(release())
    const done = await s.svc.check()
    expect(s.statuses.map((x) => x.state)).toEqual(['checking', 'available'])
    expect(done).toEqual({ state: 'available', current: '0.2.1', latest: '0.2.2', publishedAt: Date.parse('2026-12-12T01:02:03Z'), notes: 'StudyWord v0.2.2\n- 新增“关于”页和检查更新', checkedAt: NOW })
    expect(s.svc.getStatus()).toBe(done)
    expect(s.svc.latestUrl()).toBe(TAG_URL)
  })

  it('已是最新、或者本机版本比线上还新：显示最新，没有更新说明，也没有下载链接', async () => {
    for (const current of ['0.2.2', '0.3.0']) {
      const s = setup({ current })
      s.answer(release())
      expect(await s.svc.check()).toMatchObject({ state: 'latest', current, latest: '0.2.2', notes: undefined })
      expect(s.svc.latestUrl()).toBeNull()
    }
  })

  it('请求头里带上应用名、版本和项目地址，方便 GitHub 识别', async () => {
    const s = setup()
    s.answer(release())
    await s.svc.check()
    expect((s.calls[0][1]?.headers as Record<string, string>)['User-Agent']).toBe('StudyWord/0.2.1 (+https://github.com/Xin-Felix/studyword)')
  })

  it('失败：显示原因，不抛错；下一次成功后错误消失', async () => {
    const s = setup()
    s.fail(new TypeError('fetch failed'))
    const bad = await s.svc.check()
    expect(bad).toMatchObject({ state: 'error', current: '0.2.1', checkedAt: NOW })
    expect(bad.error).toContain('连不上 GitHub')
    s.answer(release({ tag_name: 'v0.2.1' }))
    const ok = await s.svc.check()
    expect(ok.state).toBe('latest')
    expect(ok.error).toBeUndefined()
  })

  it('同时点两次只发一次请求，拿到同一个结果', async () => {
    const s = setup()
    s.answer(release())
    const [a, b] = await Promise.all([s.svc.check(), s.svc.check()])
    expect(a).toBe(b)
    expect(s.calls).toHaveLength(1)
  })

  it('自动检查关着时，按钮照样能查', async () => {
    const s = setup({ enabled: false })
    s.answer(release())
    expect((await s.svc.check()).state).toBe('available')
  })

  it('有新版本后手动重查失败：状态变成失败，不再给下载链接', async () => {
    const s = setup()
    s.answer(release())
    await s.svc.check()
    s.answer('{}', 503)
    expect((await s.svc.check()).state).toBe('error')
    expect(s.svc.latestUrl()).toBeNull()
  })
})

describe('UpdateService.start（自动检查）', () => {
  it('启动 15 秒后查一次，之后每 24 小时一次', async () => {
    vi.useFakeTimers()
    const s = setup()
    s.answer(release())
    s.answer(release({ tag_name: 'v0.2.3' }))
    s.svc.start()
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS - 1)
    expect(s.calls).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(s.calls).toHaveLength(1)
    expect(s.svc.getStatus()).toMatchObject({ state: 'available', latest: '0.2.2' })
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS - 1)
    expect(s.calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(s.calls).toHaveLength(2)
    expect(s.svc.getStatus()).toMatchObject({ latest: '0.2.3' })
    s.svc.dispose()
  })

  it('到点时自动检查关着：不发请求；之后打开了，下一个整天再查', async () => {
    vi.useFakeTimers()
    const s = setup({ enabled: false })
    s.svc.start()
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS)
    expect(s.calls).toHaveLength(0)
    expect(s.statuses).toEqual([])
    s.flags.enabled = true
    s.answer(release())
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS)
    expect(s.calls).toHaveLength(1)
    s.svc.dispose()
  })

  it('自动检查失败不打扰：回到检查前的样子（包括已经发现的新版本），到时间再试', async () => {
    vi.useFakeTimers()
    const s = setup()
    s.answer(release())
    s.answer('{}', 500)
    s.svc.start()
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS)
    expect(s.svc.getStatus().state).toBe('available')
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS)
    expect(s.calls).toHaveLength(2)
    expect(s.svc.getStatus()).toMatchObject({ state: 'available', latest: '0.2.2' })
    expect(s.svc.getStatus().error).toBeUndefined()
    s.svc.dispose()
  })

  it('dispose 之后不再检查；正在查的那次在 dispose 之后才结束，也不再排下一次', async () => {
    vi.useFakeTimers()
    const s = setup()
    let finish!: () => void
    s.steps.push(() => new Promise<Response>((resolve) => (finish = () => resolve(reply(release())))))
    s.svc.start()
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS)
    expect(s.calls).toHaveLength(1)
    s.svc.dispose()
    finish()
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS * 3)
    expect(s.calls).toHaveLength(1)
    const early = setup()
    early.svc.start()
    early.svc.dispose()
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS * 2)
    expect(early.calls).toHaveLength(0)
  })
})
describe('UpdateService：直接下载安装包', () => {
  const MAC = { os: 'darwin', arch: 'arm64' }
  function withPlatform(platform: { os: string; arch: string } | undefined, current = '0.2.1') {
    const statuses: UpdateStatus[] = []
    let body: unknown = release({ assets: assets022() })
    const svc = new UpdateService({
      currentVersion: current,
      platform,
      fetch: async () => reply(body),
      enabled: () => true,
      onStatus: (s) => statuses.push(s),
      now: () => NOW
    })
    return { svc, statuses, serve: (b: unknown) => (body = b) }
  }
  it('有新版本又有适合的安装包：状态里带文件名和大小，下载地址只在主进程里取', async () => {
    const { svc } = withPlatform(MAC)
    const st = await svc.check()
    expect(st).toMatchObject({ state: 'available', download: { name: 'StudyWord-0.2.2-arm64.dmg', size: 117_921_892 } })
    expect(JSON.stringify(st)).not.toContain('releases/download')
    expect(svc.downloadUrl()).toBe('https://github.com/Xin-Felix/studyword/releases/download/v0.2.2/StudyWord-0.2.2-arm64.dmg')
    expect(svc.latestUrl()).toBe(TAG_URL)
  })
  it('Windows 取安装包；系统没有对应安装包时没有 download，只剩发布页', async () => {
    const win = withPlatform({ os: 'win32', arch: 'x64' })
    expect((await win.svc.check()).download?.name).toBe('StudyWord-0.2.2-win-x64-setup.exe')
    for (const p of [{ os: 'linux', arch: 'x64' }, { os: 'darwin', arch: 'x64' }, undefined]) {
      const s = withPlatform(p)
      const st = await s.svc.check()
      expect(st.state).toBe('available')
      expect('download' in st).toBe(false)
      expect(s.svc.downloadUrl()).toBeNull()
      expect(s.svc.latestUrl()).toBe(TAG_URL)
    }
  })
  it('发布里没有对应文件（比如还在上传）：只给发布页，不报错', async () => {
    const s = withPlatform(MAC)
    s.serve(release({ assets: [] }))
    const st = await s.svc.check()
    expect(st.state).toBe('available')
    expect(st.download).toBeUndefined()
    expect(s.svc.downloadUrl()).toBeNull()
  })
  it('已是最新：没有 download，也没有下载地址；之后又发现新版本才有', async () => {
    const s = withPlatform(MAC, '0.2.2')
    const latest = await s.svc.check()
    expect(latest.state).toBe('latest')
    expect(latest.download).toBeUndefined()
    expect(s.svc.downloadUrl()).toBeNull()
    s.serve(release({ tag_name: 'v0.2.3', html_url: TAG_URL.replace('v0.2.2', 'v0.2.3'), assets: [asset('StudyWord-0.2.3-arm64.dmg', 117_000_000, 'v0.2.3')] }))
    const next = await s.svc.check()
    expect(next).toMatchObject({ state: 'available', latest: '0.2.3', download: { name: 'StudyWord-0.2.3-arm64.dmg' } })
    expect(s.svc.downloadUrl()).toContain('/download/v0.2.3/StudyWord-0.2.3-arm64.dmg')
  })
  it('检查失败或正在检查时没有下载地址（和发布页一样）', async () => {
    const s = withPlatform(MAC)
    await s.svc.check()
    s.serve('<html>junk</html>')
    const p = s.svc.check()
    expect(s.svc.downloadUrl()).toBeNull()
    expect((await p).state).toBe('error')
    expect(s.svc.downloadUrl()).toBeNull()
  })
})
