<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { dayKey } from '../../../shared/day'
import { emptyDayStats, type DayStats } from '../../../shared/progress'
import type { StatsView } from '../../../shared/state'
import { buildCalendarWeeks, shiftMonth } from '../lib/calendar'
import { isMacPlatform, keyTokens, SHORTCUT_ROWS } from '../lib/keys'

const props = defineProps<{
  stats: StatsView | null
  isLocal: boolean
  /** 某个月每一天的统计，按需取（不跟着 3 秒轮询），month 从 1 开始 */
  getStatsMonth: (year: number, month: number) => Promise<Record<string, DayStats>>
}>()

const BOX_LABELS = ['3 分钟', '10 分钟', '1 小时', '1 天', '3 天', '7 天']
const max = computed(() => Math.max(1, ...(props.stats?.boxes ?? [0])))

// 快捷键按系统显示：macOS 用 ⌃ ⌥ 符号，Windows 用 Ctrl + Alt
const mac = isMacPlatform(navigator.platform)
const rows = SHORTCUT_ROWS.map((row) => ({ label: row.label, tokens: keyTokens(row, mac) }))

// —— 每日统计：按月翻看，格子颜色深浅代表当天看了多少个词 ——
const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']
const partsOfNow = (): { year: number; month: number } => {
  const d = new Date()
  return { year: d.getFullYear(), month: d.getMonth() + 1 }
}
const shown = ref(partsOfNow())
const monthData = ref<Record<string, DayStats>>({})
const weeks = computed(() => buildCalendarWeeks(shown.value.year, shown.value.month))
const monthLabel = computed(() => `${shown.value.year} 年 ${shown.value.month} 月`)
// 用“当前显示的月份”和“现在真实所在的月份”比较，翻页翻不到还没发生的月份
const isCurrentMonth = computed(() => {
  const now = partsOfNow()
  return shown.value.year === now.year && shown.value.month === now.month
})

watch(
  shown,
  async (v) => {
    monthData.value = await props.getStatsMonth(v.year, v.month)
  },
  { immediate: true }
)
const prevMonth = (): void => {
  shown.value = shiftMonth(shown.value.year, shown.value.month, -1)
}
const nextMonth = (): void => {
  if (!isCurrentMonth.value) shown.value = shiftMonth(shown.value.year, shown.value.month, 1)
}

const isToday = (date: string): boolean => date === dayKey(Date.now())
/** 这一天的统计：今天用主进程每 3 秒推来的最新数据，保持和“今日学习”那一行同步；别的日子用按月取的那份 */
const dayStatsOf = (date: string): DayStats => (props.stats && isCurrentMonth.value && isToday(date) ? props.stats.today : (monthData.value[date] ?? emptyDayStats()))
// 热力图的深浅封顶在当前月份看得最多的那天，不会因为某天特别多就把其他天都挤成看不出深浅
const maxShown = computed(() => Math.max(1, ...weeks.value.flat().filter((c) => c.inMonth).map((c) => dayStatsOf(c.date).shown)))
const heat = (cell: { date: string; inMonth: boolean }): number => {
  if (!cell.inMonth) return 0
  const n = dayStatsOf(cell.date).shown
  return n === 0 ? 0 : 0.18 + (n / maxShown.value) * 0.62
}
const summary = (date: string): string => {
  const s = dayStatsOf(date)
  return `看了 ${s.shown} 个 · 认识 ${s.known} · 模糊 ${s.vague} · 不认识 ${s.unknown}${props.isLocal ? ` · 简单 ${s.easy}` : ''}`
}
</script>

<template>
  <section v-if="stats" class="section">
    <h2>今日学习</h2>
    <p class="status">
      看了 {{ stats.today.shown }} 个 · 认识 {{ stats.today.known }} · 模糊 {{ stats.today.vague }} · 不认识
      {{ stats.today.unknown }}<template v-if="isLocal"> · 简单 {{ stats.today.easy }}</template>
    </p>
    <div class="cal-head">
      <button class="link" title="上个月" @click="prevMonth">‹</button>
      <span class="cal-month">{{ monthLabel }}</span>
      <button class="link" title="下个月" :disabled="isCurrentMonth" @click="nextMonth">›</button>
    </div>
    <div class="cal-weekdays">
      <span v-for="w in WEEKDAY_LABELS" :key="w">{{ w }}</span>
    </div>
    <div class="cal-grid">
      <div v-for="cell in weeks.flat()" :key="cell.date" class="cal-cell" :class="{ out: !cell.inMonth, today: isToday(cell.date) }">
        <span class="cal-heat" :style="{ opacity: heat(cell) }" />
        <span class="cal-day">{{ cell.day }}</span>
        <div class="cal-tip">{{ summary(cell.date) }}</div>
      </div>
    </div>
    <p v-if="isLocal" class="muted">本机词库有 {{ stats.totalWords }} 个词（学过的词加上今日要学的新词），当前词池 {{ stats.poolSize }} 词。本地词库模式用 FSRS 算法安排复习，不是下面这种固定盒子，这里不展示。</p>
    <template v-else>
      <p class="muted">本机词库有 {{ stats.totalWords }} 个词（学过的词加上今日要学的新词），当前词池 {{ stats.poolSize }} 词。下面是评过分的词所在的复习盒子（括号是下次复现间隔）：</p>
      <div v-for="(n, i) in stats.boxes" :key="i" class="bar-row">
        <span class="bar-label">盒子 {{ i }}（{{ BOX_LABELS[i] }}）</span>
        <span class="bar"><span class="bar-fill" :style="{ width: `${(n / max) * 100}%` }" /></span>
        <span class="bar-n">{{ n }}</span>
      </div>
    </template>
  </section>
  <section class="section">
    <h2>快捷键</h2>
    <div class="keys">
      <template v-for="row in rows" :key="row.label">
        <span class="caps">
          <template v-for="(t, i) in row.tokens" :key="i">
            <kbd v-if="t.kind === 'cap'" class="cap">{{ t.text }}</kbd>
            <span v-else class="cap-sep">{{ t.text }}</span>
          </template>
        </span>
        <span>{{ row.label }}</span>
      </template>
    </div>
  </section>
</template>
