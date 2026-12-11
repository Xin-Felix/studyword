<script setup lang="ts">
import { nextTab } from '../lib/tabs'

const props = defineProps<{ tabs: readonly { id: string; label: string; dot?: boolean }[]; modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [id: string] }>()

function onKey(e: KeyboardEvent): void {
  const id = nextTab(props.tabs.map((t) => t.id), props.modelValue, e.key)
  if (!id) return
  e.preventDefault()
  emit('update:modelValue', id)
  // 焦点跟着走，键盘和读屏的用户才知道切到了哪一页
  requestAnimationFrame(() => document.getElementById(`tab-${id}`)?.focus())
}
</script>

<template>
  <div class="tabs" role="tablist" aria-label="设置分类" @keydown="onKey">
    <button
      v-for="t in tabs"
      :id="`tab-${t.id}`"
      :key="t.id"
      class="tab"
      :class="{ active: t.id === modelValue }"
      role="tab"
      :aria-selected="t.id === modelValue"
      :aria-controls="`panel-${t.id}`"
      :aria-label="t.dot ? `${t.label}，有新版本` : undefined"
      :tabindex="t.id === modelValue ? 0 : -1"
      @click="emit('update:modelValue', t.id)"
    >
      {{ t.label }}<span v-if="t.dot" class="tab-dot" />
    </button>
  </div>
</template>
