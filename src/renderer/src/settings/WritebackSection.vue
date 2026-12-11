<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Settings } from '../../../shared/settings'
import type { AuthStatus, WritebackStatus } from '../../../shared/state'

const props = defineProps<{ settings: Settings; auth: AuthStatus; status: WritebackStatus }>()
const emit = defineEmits<{ patch: [p: Partial<Settings>] }>()

const confirming = ref(false)
const busy = ref(false)
const loggedIn = computed(() => props.auth.state === 'ok')

const when = (t: number): string => (t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '还没有')
const enable = (): void => {
  confirming.value = false
  emit('patch', { writeBack: true })
}
const disable = (): void => emit('patch', { writeBack: false })
async function flush(): Promise<void> {
  busy.value = true
  try {
    await window.api.settings.flushWriteback()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="section">
    <h2>同步到扇贝</h2>
    <p class="muted">
      打开后，浮窗上点的“认识 / 模糊 / 不认识”会写回你的扇贝账号，手机和网页版里这个词今天的学习状态跟着变。默认关闭。
    </p>

    <template v-if="!settings.writeBack">
      <div v-if="!confirming" class="buttons">
        <button :disabled="!loggedIn" @click="confirming = true">开启…</button>
        <span v-if="!loggedIn" class="muted">需要先登录扇贝</span>
      </div>
      <div v-else class="warnbox">
        <strong>开启前请确认：</strong>
        <ul>
          <li>会修改你在扇贝里的真实学习记录，不能撤销。</li>
          <li>点“认识”，扇贝会当作你今天已经学会这个词，之后的复习间隔会拉长。扇贝里即使开了拼写模式，这里也不用拼写。</li>
          <li>“不认识”和“模糊”都按“不认识”记：这个词今天要再认识两次才算学完，答错次数一天只记一次。</li>
          <li>只同步今天排给你的词（要学的新词和到期要复习的老词）。扇贝里已经学完的词不会被改回去。</li>
          <li>用的是扇贝网页端的非官方接口，可能违反扇贝的使用条款，后果由你自己承担。</li>
        </ul>
        <div class="buttons">
          <button class="primary" @click="enable">我了解风险，开启</button>
          <button @click="confirming = false">取消</button>
        </div>
      </div>
    </template>

    <template v-else>
      <p class="status">
        <span class="dot" :class="status.error ? 'expired' : 'ok'" />已开启 · 今天已改到扇贝 {{ status.todayWords }} 个词
      </p>
      <p class="muted">上次同步：{{ when(status.lastAt) }}　待同步：{{ status.pending }} 条</p>
      <p v-if="status.error" class="note error">{{ status.error }}</p>
      <div class="buttons">
        <button :disabled="busy || !loggedIn || status.pending === 0" @click="flush">立即同步</button>
        <button @click="disable">关闭</button>
      </div>
    </template>
  </section>
</template>
