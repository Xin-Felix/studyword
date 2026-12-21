<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { LocalRating } from '../../../shared/progress'
import { cardLook } from '../../../shared/appearance'
import type { Accent } from '../../../shared/settings'
import type { FloatState } from '../../../shared/state'
import type { PlayKind } from '../../../shared/ipc'
import { pickAudio } from '../lib/format'
import { playUrl, stopAudio } from '../lib/player'
import MessageView from './MessageView.vue'
import WordView from './WordView.vue'
import { useCardInteraction } from './useCardInteraction'

const state = ref<FloatState | null>(null)
const card = ref<HTMLElement | null>(null)
const it = useCardInteraction(card)
const off: Array<() => void> = []
let observer: ResizeObserver | null = null

const flash = computed(() => (state.value?.lastRating ? `flash-${state.value.lastRating}` : ''))
const look = computed(() => (state.value ? cardLook(state.value.look, state.value.expanded) : null))
const FLASH_TEXT = { known: '认识 ✓', vague: '模糊', unknown: '不认识', easy: '简单 ✓' } as const

function playWord(accent?: Accent): void {
  const s = state.value
  if (!s?.word) return
  playUrl(pickAudio(accent ?? s.accent, s.word.audioUs, s.word.audioUk))
}

function playExample(): void {
  const s = state.value
  const ex = s?.word?.examples?.[s.exampleIndex]
  if (s && ex) playUrl(pickAudio(s.accent, ex.audioUs, ex.audioUk), s.sentenceRate)
}

const onPlay = (kind: PlayKind): void => (kind === 'word' ? playWord() : playExample())
const rate = (r: LocalRating): void => window.api.float.rate(r)
const next = (): void => window.api.float.next()
const cycle = (): void => window.api.float.cycleExample()
const pin = (): void => window.api.float.togglePin()
const login = (): void => window.api.float.openSettings()
const openUpdate = (): void => window.api.float.openUpdate()

// 换词时先停掉上一个词的发音；自动发音的播放请求在状态之后到达
watch(() => state.value?.seq, stopAudio)

// 把卡片实际占的高度（含缩放）告诉主进程，窗口按它调整
function reportSize(): void {
  const h = card.value?.getBoundingClientRect().height
  if (h) window.api.float.resize(h)
}
// 改大小时卡片自己的布局没变，ResizeObserver 不会触发，要手动报一次
watch(
  () => state.value?.look.floatScale,
  async () => {
    await nextTick()
    reportSize()
  }
)

onMounted(async () => {
  off.push(window.api.float.onState((s) => (state.value = s)))
  off.push(window.api.float.onPlay(onPlay))
  state.value = await window.api.float.getState()
  // 内容高度变化时通知主进程调整窗口大小
  observer = new ResizeObserver(reportSize)
  if (card.value) observer.observe(card.value)
})

onBeforeUnmount(() => {
  off.forEach((f) => f())
  observer?.disconnect()
})
</script>

<template>
  <div
    ref="card"
    class="card"
    :class="{ expanded: state?.expanded, paused: state?.paused.length, faint: look?.faint, scaled: look?.scaled }"
    :data-tone="look?.tone ?? undefined"
    :style="look?.vars"
    @mouseenter="it.enter"
    @mouseleave="it.leave"
    @pointerdown="it.down"
    @pointermove="it.move"
    @pointerup="it.up"
    @pointercancel="it.cancel"
  >
    <WordView
      v-if="state?.view === 'word' && state.word"
      :state="state"
      :word="state.word"
      @play-word="playWord"
      @play-example="playExample"
      @rate="rate"
      @next="next"
      @cycle="cycle"
      @pin="pin"
      @login="login"
      @open-settings="login"
      @open-update="openUpdate"
    />
    <MessageView v-else-if="state" :state="state" />
    <span v-if="state?.lastRating" :key="state.seq" class="flash" :class="flash">{{ FLASH_TEXT[state.lastRating] }}</span>
  </div>
</template>
