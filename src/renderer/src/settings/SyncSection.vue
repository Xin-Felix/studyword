<script setup lang="ts">
import { computed } from 'vue'
import type { SyncKind } from '../../../shared/ipc'
import type { AuthStatus, SyncStatus } from '../../../shared/state'

const props = defineProps<{ auth: AuthStatus; sync: SyncStatus | null }>()

const running = computed(() => !!props.sync && props.sync.phase !== 'idle')
const disabled = computed(() => props.auth.state !== 'ok' || running.value)

const phase = computed(() => {
  const s = props.sync
  if (!s) return ''
  if (s.phase === 'book') return `正在同步学过的词 ${s.done}/${s.total}`
  if (s.phase === 'today') return `正在拉取今日列表（已 ${s.done} 个）`
  if (s.phase === 'extras') return `正在补全例句和词频 ${s.extrasDone}/${s.extrasTotal}`
  return '空闲'
})

const when = (t: number | undefined): string => (t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '从未')
const start = (kind: SyncKind): Promise<void> => window.api.settings.startSync(kind)
</script>

<template>
  <section class="section">
    <h2>词库同步</h2>
    <p class="status">{{ phase }}</p>
    <p v-if="sync?.error" class="note error">{{ sync.error }}</p>
    <p class="muted">学过的词：{{ when(sync?.lastBookSync) }}　今日列表：{{ when(sync?.lastTodaySync) }}</p>
    <div class="buttons">
      <button :disabled="disabled" @click="start('book')">同步学过的词</button>
      <button :disabled="disabled" @click="start('today')">刷新今日列表</button>
      <button :disabled="disabled" @click="start('extras')">补全例句</button>
    </div>
    <p class="muted">词库保存在本机，同步完成后断网也能用。“学过的词”每 7 天自动刷新一次；“今日列表”是扇贝今天排给你的新词和要复习的词，每天刷新一次。</p>
  </section>
</template>
