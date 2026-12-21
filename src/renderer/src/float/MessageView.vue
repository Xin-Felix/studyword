<script setup lang="ts">
import type { FloatState } from '../../../shared/state'

defineProps<{ state: FloatState }>()
const openSettings = (): void => window.api.float.openSettings()
</script>

<template>
  <div class="message">
    <span class="message-text">{{ state.message }}</span>
    <button v-if="state.view === 'login'" class="btn primary" data-nodrag @click="openSettings">登录扇贝</button>
    <button v-else-if="state.view === 'choose'" class="btn primary" data-nodrag @click="openSettings">打开设置</button>
    <button v-else-if="state.view === 'empty'" class="btn" data-nodrag @click="openSettings">打开设置</button>
  </div>
</template>
