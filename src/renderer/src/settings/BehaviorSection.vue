<script setup lang="ts">
import type { Settings } from '../../../shared/settings'

defineProps<{ settings: Settings }>()
const emit = defineEmits<{ patch: [p: Partial<Settings>] }>()
const checked = (e: Event): boolean => (e.target as HTMLInputElement).checked
const resetPosition = (): Promise<void> => window.api.settings.resetPosition()
</script>

<template>
  <section class="section">
    <h2>行为</h2>
    <label class="field">
      <span>收起时鼠标穿透<small>不挡你点下面的窗口，鼠标停在上面仍会展开</small></span>
      <input type="checkbox" :checked="settings.clickThrough" @change="emit('patch', { clickThrough: checked($event) })" />
    </label>
    <label class="field">
      <span>离开电脑时暂停轮播</span>
      <input type="checkbox" :checked="settings.pauseOnIdle" @change="emit('patch', { pauseOnIdle: checked($event) })" />
    </label>
    <label v-if="settings.pauseOnIdle" class="field">
      <span>空闲多久算离开：{{ settings.idleSec }} 秒</span>
      <input
        type="range" min="30" max="600" step="30" :value="settings.idleSec"
        @change="emit('patch', { idleSec: Number(($event.target as HTMLInputElement).value) })"
      />
    </label>
    <label class="field">
      <span>看视频或演示时隐藏浮窗<small>检测到有程序阻止屏幕休眠（播视频、做演示、开会）时生效</small></span>
      <input type="checkbox" :checked="settings.hideOnMedia" @change="emit('patch', { hideOnMedia: checked($event) })" />
    </label>
    <label class="field">
      <span>开机自动启动<small>仅安装版有效</small></span>
      <input type="checkbox" :checked="settings.openAtLogin" @change="emit('patch', { openAtLogin: checked($event) })" />
    </label>
    <div class="field">
      <span>浮窗位置<small>也可以直接用鼠标拖动浮窗</small></span>
      <button @click="resetPosition">重置到右下角</button>
    </div>
  </section>
</template>
