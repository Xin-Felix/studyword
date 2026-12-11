<script setup lang="ts">
import type { Settings } from '../../../shared/settings'

defineProps<{ settings: Settings }>()
const emit = defineEmits<{ patch: [p: Partial<Settings>] }>()
const num = (e: Event): number => Number((e.target as HTMLInputElement).value)
</script>

<template>
  <section class="section">
    <h2>浮窗与学习</h2>
    <label class="field">
      <span>显示浮窗</span>
      <input type="checkbox" :checked="settings.visible" @change="emit('patch', { visible: ($event.target as HTMLInputElement).checked })" />
    </label>
    <label class="field">
      <span>看词方式<small>浏览：信息全部显示。回忆：先藏起答案，悬停后再看</small></span>
      <select :value="settings.mode" @change="emit('patch', { mode: ($event.target as HTMLSelectElement).value as Settings['mode'] })">
        <option value="browse">浏览</option>
        <option value="recall">回忆</option>
      </select>
    </label>
    <label v-if="settings.mode === 'recall'" class="field">
      <span>回忆时先显示</span>
      <select :value="settings.recallFirst" @change="emit('patch', { recallFirst: ($event.target as HTMLSelectElement).value as Settings['recallFirst'] })">
        <option value="word">单词（想释义）</option>
        <option value="meaning">释义（想单词）</option>
      </select>
    </label>
    <label class="field">
      <span>词池<small>今日词：扇贝今天排给你的词（要学的新词和到期要复习的老词），加上你标过不认识的。全部词：本机词库里的所有词</small></span>
      <select :value="settings.pool" @change="emit('patch', { pool: ($event.target as HTMLSelectElement).value as Settings['pool'] })">
        <option value="today">今日新词和复习 + 难词</option>
        <option value="book">全部词</option>
      </select>
    </label>
    <label class="field">
      <span>换词间隔：{{ settings.intervalSec }} 秒</span>
      <input type="range" min="5" max="180" step="5" :value="settings.intervalSec" @change="emit('patch', { intervalSec: num($event) })" />
    </label>
    <label class="field">
      <span>发音口音</span>
      <select :value="settings.accent" @change="emit('patch', { accent: ($event.target as HTMLSelectElement).value as Settings['accent'] })">
        <option value="us">美音</option>
        <option value="uk">英音</option>
      </select>
    </label>
    <label class="field">
      <span>换词时自动读单词</span>
      <input type="checkbox" :checked="settings.autoPlay" @change="emit('patch', { autoPlay: ($event.target as HTMLInputElement).checked })" />
    </label>
    <label class="field">
      <span>例句语速：{{ settings.sentenceRate.toFixed(2) }}×<small>放慢不变调，单词始终原速</small></span>
      <input type="range" min="0.5" max="1.5" step="0.05" :value="settings.sentenceRate" @change="emit('patch', { sentenceRate: num($event) })" />
    </label>
  </section>
</template>
