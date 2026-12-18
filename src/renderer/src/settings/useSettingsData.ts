import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { DayStats } from '../../../shared/progress'
import type { Settings } from '../../../shared/settings'
import type { AuthStatus, StatsView, SyncStatus, WritebackStatus } from '../../../shared/state'

/** 设置页的数据：启动时取一次，之后跟着主进程的推送更新；统计每 3 秒刷新一次 */
export function useSettingsData() {
  const api = window.api.settings
  const settings = ref<Settings | null>(null)
  const auth = ref<AuthStatus>({ state: 'checking' })
  const sync = ref<SyncStatus | null>(null)
  const stats = ref<StatsView | null>(null)
  const writeback = ref<WritebackStatus>({ pending: 0, todayWords: 0, lastAt: 0 })
  const off: Array<() => void> = []
  let timer: number | undefined

  const loadStats = async (): Promise<void> => {
    stats.value = await api.getStats()
  }

  onMounted(async () => {
    off.push(api.onSettings((s) => (settings.value = s)))
    off.push(api.onAuth((a) => (auth.value = a)))
    off.push(api.onSync((s) => (sync.value = s)))
    off.push(api.onWriteback((s) => (writeback.value = s)))
    ;[settings.value, auth.value, sync.value, writeback.value] = await Promise.all([
      api.getSettings(),
      api.getAuth(),
      api.getSync(),
      api.getWriteback()
    ])
    await loadStats()
    timer = window.setInterval(loadStats, 3000)
  })

  onBeforeUnmount(() => {
    off.forEach((f) => f())
    window.clearInterval(timer)
  })

  const patch = async (p: Partial<Settings>): Promise<void> => {
    settings.value = await api.setSettings(p)
  }

  /** 月历按需取数据，不跟着 3 秒那个轮询走（翻到别的月份才会变，没必要每 3 秒都重新拉） */
  const getStatsMonth = (year: number, month: number): Promise<Record<string, DayStats>> => api.getStatsMonth(year, month)

  return { settings, auth, sync, stats, writeback, patch, getStatsMonth }
}
