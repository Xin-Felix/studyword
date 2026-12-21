<script setup lang="ts">
import { computed } from 'vue'
import type { LocalRating } from '../../../shared/progress'
import type { Accent } from '../../../shared/settings'
import type { FloatState } from '../../../shared/state'
import type { Word } from '../../../shared/words'
import CollapsedRow from './CollapsedRow.vue'
import ExpandedCard from './ExpandedCard.vue'

const props = defineProps<{ state: FloatState; word: Word }>()
defineEmits<{ playWord: [accent: Accent]; playExample: []; rate: [r: LocalRating]; next: []; cycle: []; pin: []; login: []; openSettings: []; openUpdate: [] }>()

const ipa = computed(() => {
  const w = props.word
  return (props.state.accent === 'us' ? w.ipaUs || w.ipaUk : w.ipaUk || w.ipaUs).replace(/^\/|\/$/g, '')
})
</script>

<template>
  <ExpandedCard
    v-if="state.expanded"
    :state="state"
    :word="word"
    :ipa="ipa"
    @play-word="$emit('playWord', $event)"
    @play-example="$emit('playExample')"
    @rate="$emit('rate', $event)"
    @next="$emit('next')"
    @cycle="$emit('cycle')"
    @pin="$emit('pin')"
    @login="$emit('login')"
    @open-settings="$emit('openSettings')"
    @open-update="$emit('openUpdate')"
  />
  <CollapsedRow v-else :state="state" :word="word" :ipa="ipa" />
</template>
