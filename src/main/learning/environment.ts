export interface DisplayAssertions {
  active: boolean
  owners: string[]
}

const SUMMARY = /^\s*PreventUserIdleDisplaySleep\s+(\d+)/m
const OWNER = /^\s*pid \d+\(([^)]+)\):.*\b(?:PreventUserIdleDisplaySleep|NoDisplaySleepAssertion|PreventDisplaySleep)\b/gm

/**
 * 解析 `pmset -g assertions`：有程序在阻止屏幕休眠，通常就是在播视频、做演示或开会。
 * 用它近似“全屏看视频/演示”，不需要任何系统权限。
 */
export function parseDisplayAssertions(text: string): DisplayAssertions {
  const owners = [...new Set([...text.matchAll(OWNER)].map((m) => m[1]))]
  const count = Number(SUMMARY.exec(text)?.[1] ?? 0)
  return { active: count > 0 || owners.length > 0, owners }
}

export interface Watcher {
  stop(): void
}

/** 周期性检测视频/演示。run 取不到结果（命令失败、非 macOS）时按“没有”处理。 */
export function watchMedia(
  run: () => Promise<string>,
  onChange: (active: boolean, owners: string[]) => void,
  intervalMs = 8000
): Watcher {
  let last = false
  let busy = false
  const poll = async (): Promise<void> => {
    if (busy) return
    busy = true
    try {
      const r = parseDisplayAssertions(await run())
      if (r.active !== last) {
        last = r.active
        onChange(r.active, r.owners)
      }
    } catch {
      if (last) onChange((last = false), [])
    } finally {
      busy = false
    }
  }
  void poll()
  const timer = setInterval(() => void poll(), intervalMs)
  return { stop: () => clearInterval(timer) }
}

/** 周期性检测用户是否离开电脑（系统空闲时间超过阈值） */
export function watchIdle(
  getIdleSec: () => number,
  getThresholdSec: () => number,
  onChange: (idle: boolean) => void,
  intervalMs = 5000
): Watcher {
  let last = false
  const check = (): void => {
    const idle = getIdleSec() >= getThresholdSec()
    if (idle !== last) {
      last = idle
      onChange(idle)
    }
  }
  const timer = setInterval(check, intervalMs)
  return { stop: () => clearInterval(timer) }
}
