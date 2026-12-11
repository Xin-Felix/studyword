<script setup lang="ts">
import { computed } from 'vue'
import type { StatsView } from '../../../shared/state'

const props = defineProps<{ stats: StatsView | null }>()

const BOX_LABELS = ['3 分钟', '10 分钟', '1 小时', '1 天', '3 天', '7 天']
const max = computed(() => Math.max(1, ...(props.stats?.boxes ?? [0])))

const KEYS = [
  ['⌃⌥N', '下一个'],
  ['⌃⌥P', '读单词'],
  ['⌃⌥R', '展开 / 收起'],
  ['⌃⌥H', '显示 / 隐藏浮窗'],
  ['⌃⌥S', '暂停 / 继续轮播'],
  ['⌃⌥1 / 2 / 3', '认识 / 模糊 / 不认识']
]
</script>

<template>
  <section v-if="stats" class="section">
    <h2>今日学习</h2>
    <p class="status">
      看了 {{ stats.today.shown }} 个 · 认识 {{ stats.today.known }} · 模糊 {{ stats.today.vague }} · 不认识
      {{ stats.today.unknown }}
    </p>
    <p class="muted">本机词库有 {{ stats.totalWords }} 个词（学过的词加上今日要学的新词），当前词池 {{ stats.poolSize }} 词。下面是评过分的词所在的复习盒子（括号是下次复现间隔）：</p>
    <div v-for="(n, i) in stats.boxes" :key="i" class="bar-row">
      <span class="bar-label">盒子 {{ i }}（{{ BOX_LABELS[i] }}）</span>
      <span class="bar"><span class="bar-fill" :style="{ width: `${(n / max) * 100}%` }" /></span>
      <span class="bar-n">{{ n }}</span>
    </div>
  </section>
  <section class="section">
    <h2>快捷键</h2>
    <p v-for="[k, v] in KEYS" :key="k" class="key-row"><kbd>{{ k }}</kbd>{{ v }}</p>
  </section>
</template>
