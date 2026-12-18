<script setup lang="ts">
import { computed } from 'vue'
import type { StatsView } from '../../../shared/state'
import { isMacPlatform, keyTokens, SHORTCUT_ROWS } from '../lib/keys'

const props = defineProps<{ stats: StatsView | null; isLocal: boolean }>()

const BOX_LABELS = ['3 分钟', '10 分钟', '1 小时', '1 天', '3 天', '7 天']
const max = computed(() => Math.max(1, ...(props.stats?.boxes ?? [0])))

// 快捷键按系统显示：macOS 用 ⌃ ⌥ 符号，Windows 用 Ctrl + Alt
const mac = isMacPlatform(navigator.platform)
const rows = SHORTCUT_ROWS.map((row) => ({ label: row.label, tokens: keyTokens(row, mac) }))
</script>

<template>
  <section v-if="stats" class="section">
    <h2>今日学习</h2>
    <p class="status">
      看了 {{ stats.today.shown }} 个 · 认识 {{ stats.today.known }} · 模糊 {{ stats.today.vague }} · 不认识
      {{ stats.today.unknown }}<template v-if="isLocal"> · 简单 {{ stats.today.easy }}</template>
    </p>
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
