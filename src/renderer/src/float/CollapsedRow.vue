<script setup lang="ts">
import { computed } from 'vue'
import type { FloatState } from '../../../shared/state'
import type { Word } from '../../../shared/words'
import { briefMeaning } from '../lib/format'

const props = defineProps<{ state: FloatState; word: Word; ipa: string }>()

const recall = computed(() => props.state.mode === 'recall')
// 回忆模式：先藏起答案，悬停或点击后展开才显示
const hideWord = computed(() => recall.value && props.state.recallFirst === 'meaning')
const hideMeaning = computed(() => recall.value && props.state.recallFirst === 'word')
const brief = computed(() => briefMeaning(props.word.senses))
</script>

<template>
  <div class="row collapsed">
    <template v-if="!hideWord">
      <span class="word">{{ word.word }}</span>
      <span v-if="ipa && !hideMeaning" class="ipa">/{{ ipa }}/</span>
    </template>
    <span v-if="!hideMeaning" class="meaning">{{ brief }}</span>
    <span v-else class="hint">想想它的意思，悬停查看</span>
    <span v-if="hideWord" class="hint">想想这是哪个词，悬停查看</span>
    <span v-if="state.notice" class="notice-dot" :title="state.notice" />
    <span v-if="state.update" class="update-dot" :title="`有新版本 v${state.update}，鼠标移上来展开后可以下载`" />
  </div>
</template>
