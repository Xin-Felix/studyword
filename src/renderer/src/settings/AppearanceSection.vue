<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { parseHex, toneFor } from '../../../shared/appearance'
import { DEFAULT_SETTINGS, FLOAT_OPACITY_RANGE, FLOAT_SCALE_RANGE, type Settings } from '../../../shared/settings'

const props = defineProps<{ settings: Settings }>()
const emit = defineEmits<{ patch: [p: Partial<Settings>] }>()

const num = (e: Event): number => Number((e.target as HTMLInputElement).value)
const str = (e: Event): string => (e.target as HTMLInputElement).value

// 拖动滑块时先在本地显示数值，松手才提交（和别的滑块一致），避免设置回传时数值来回跳
const scale = ref(Math.round(props.settings.floatScale * 100))
const transparency = ref(Math.round((1 - props.settings.floatOpacity) * 100))
watch(() => props.settings.floatScale, (v) => (scale.value = Math.round(v * 100)))
watch(() => props.settings.floatOpacity, (v) => (transparency.value = Math.round((1 - v) * 100)))

const SCALE_MIN = Math.round(FLOAT_SCALE_RANGE.min * 100)
const SCALE_MAX = Math.round(FLOAT_SCALE_RANGE.max * 100)
const TRANS_MAX = Math.round((1 - FLOAT_OPACITY_RANGE.min) * 100)

// 颜色输入框必须有个具体的值：没设置时显示“实际生效的默认色”
const dark = window.matchMedia('(prefers-color-scheme: dark)').matches
const bgShown = computed(() => props.settings.floatBg ?? (dark ? '#202024' : '#fafafc'))
const fgShown = computed(() => {
  if (props.settings.floatFg) return props.settings.floatFg
  const bg = parseHex(props.settings.floatBg)
  const darkBg = bg ? toneFor(bg) === 'dark' : dark
  return darkBg ? '#f5f5f7' : '#1d1d1f'
})

const isDefault = computed(
  () =>
    props.settings.floatScale === DEFAULT_SETTINGS.floatScale &&
    props.settings.floatOpacity === DEFAULT_SETTINGS.floatOpacity &&
    props.settings.floatBg === null &&
    props.settings.floatFg === null
)
const resetAll = (): void =>
  emit('patch', { floatScale: DEFAULT_SETTINGS.floatScale, floatOpacity: DEFAULT_SETTINGS.floatOpacity, floatBg: null, floatFg: null })
</script>

<template>
  <section class="section">
    <h2>浮窗外观</h2>
    <label class="field">
      <span>大小：{{ scale }}%<small>整个浮窗按比例放大或缩小，宽度、字号一起变</small></span>
      <input
        type="range" :min="SCALE_MIN" :max="SCALE_MAX" step="5" :value="scale"
        @input="scale = num($event)" @change="emit('patch', { floatScale: num($event) / 100 })"
      />
    </label>
    <label class="field">
      <span>透明度：{{ transparency }}%<small>背景的透明程度，文字不变。展开后的详情卡片至少保持 90% 不透明，保证看得清</small></span>
      <input
        type="range" min="0" :max="TRANS_MAX" step="5" :value="transparency"
        @input="transparency = num($event)" @change="emit('patch', { floatOpacity: 1 - num($event) / 100 })"
      />
    </label>
    <div class="field">
      <span>背景色<small>{{ settings.floatBg ? '文字会按背景深浅自动用深色或浅色' : '默认跟随系统的浅色/深色' }}</small></span>
      <span class="inline-actions">
        <button :disabled="settings.floatBg === null" @click="emit('patch', { floatBg: null })">跟随系统</button>
        <input type="color" :value="bgShown" @change="emit('patch', { floatBg: str($event) })" />
      </span>
    </div>
    <div class="field">
      <span>文字色<small>{{ settings.floatFg ? '固定使用你选的颜色' : '默认按背景色自动选深色或浅色字' }}</small></span>
      <span class="inline-actions">
        <button :disabled="settings.floatFg === null" @click="emit('patch', { floatFg: null })">自动</button>
        <input type="color" :value="fgShown" @change="emit('patch', { floatFg: str($event) })" />
      </span>
    </div>
    <div class="field">
      <span>恢复默认外观<small>大小、透明度、背景色和文字色回到初始值</small></span>
      <button :disabled="isDefault" @click="resetAll">恢复默认</button>
    </div>
  </section>
</template>
