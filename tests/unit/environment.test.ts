import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseDisplayAssertions, watchIdle, watchMedia } from '../../src/main/learning/environment'

// 来自这台机器的真实输出（没有视频播放时）
const IDLE_OUTPUT = `Assertion status system-wide:
   BackgroundTask                 0
   PreventUserIdleDisplaySleep    0
   PreventSystemSleep             0
   PreventUserIdleSystemSleep     1
Listed by owning process:
   pid 24745(NeteaseMusic): [0x00018a4b00018bbe] 00:23:59 PreventUserIdleSystemSleep named: "NetEase CloudMusic is playing music"
   pid 367(powerd): [0x00018a4500018b3b] 00:24:05 PreventUserIdleSystemSleep named: "Powerd - Prevent sleep while display is on"
`
const PLAYING_OUTPUT = `Assertion status system-wide:
   PreventUserIdleDisplaySleep    1
   PreventUserIdleSystemSleep     1
Listed by owning process:
   pid 701(Google Chrome): [0x0001] 00:01:02 PreventUserIdleDisplaySleep named: "Video Wake Lock"
   pid 24745(NeteaseMusic): [0x0002] 00:23:59 PreventUserIdleSystemSleep named: "playing music"
`

afterEach(() => vi.useRealTimers())

describe('parseDisplayAssertions', () => {
  it('只在放音乐、没有显示器休眠阻止时判为没有', () => {
    expect(parseDisplayAssertions(IDLE_OUTPUT)).toEqual({ active: false, owners: [] })
  })
  it('有程序阻止屏幕休眠时判为有，并给出是谁', () => {
    expect(parseDisplayAssertions(PLAYING_OUTPUT)).toEqual({ active: true, owners: ['Google Chrome'] })
  })
  it('空输出或乱码不报错', () => {
    expect(parseDisplayAssertions('').active).toBe(false)
    expect(parseDisplayAssertions('???').active).toBe(false)
  })
})

describe('watchMedia', () => {
  it('只在状态变化时回调；命令失败按“没有”处理', async () => {
    vi.useFakeTimers()
    let output: string | Error = IDLE_OUTPUT
    const run = async (): Promise<string> => {
      if (output instanceof Error) throw output
      return output
    }
    const seen: [boolean, string[]][] = []
    const w = watchMedia(run, (a, o) => seen.push([a, o]), 1000)
    await vi.advanceTimersByTimeAsync(0)
    output = PLAYING_OUTPUT
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(1000)
    output = new Error('pmset 不可用')
    await vi.advanceTimersByTimeAsync(1000)
    w.stop()
    expect(seen).toEqual([[true, ['Google Chrome']], [false, []]])
  })
})

describe('watchIdle', () => {
  it('超过阈值才算空闲，回来后恢复，只在变化时回调', () => {
    vi.useFakeTimers()
    let idleSec = 0
    const seen: boolean[] = []
    const w = watchIdle(() => idleSec, () => 120, (i) => seen.push(i), 1000)
    idleSec = 119
    vi.advanceTimersByTime(1000)
    idleSec = 130
    vi.advanceTimersByTime(2000)
    idleSec = 2
    vi.advanceTimersByTime(1000)
    w.stop()
    expect(seen).toEqual([true, false])
  })
})
