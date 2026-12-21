<script setup lang="ts">
import { computed } from 'vue'
import type { LocalRating } from '../../../shared/progress'
import type { Accent } from '../../../shared/settings'
import type { FloatState } from '../../../shared/state'
import type { Word } from '../../../shared/words'
import { familiarityDots, freqText } from '../lib/format'
import { splitHighlight } from '../lib/highlight'
import SettingsIcon from './SettingsIcon.vue'
import SpeakerIcon from './SpeakerIcon.vue'

const props = defineProps<{ state: FloatState; word: Word; ipa: string }>()
defineEmits<{ playWord: [accent: Accent]; playExample: []; rate: [r: LocalRating]; next: []; cycle: []; pin: []; login: []; openSettings: []; openUpdate: [] }>()

const example = computed(() => props.word.examples?.[props.state.exampleIndex] ?? null)
const segments = computed(() => (example.value ? splitHighlight(example.value.en) : []))
const total = computed(() => props.word.examples?.length ?? 0)
const BASE_RATINGS: { key: LocalRating; label: string }[] = [
  { key: 'known', label: '认识' },
  { key: 'vague', label: '模糊' },
  { key: 'unknown', label: '不认识' }
]
// 只有本地词库的词才有 lookup 字段（在线查词的状态）；FSRS 比 Leitner 多认一档“简单”，这里才多给个按钮
const ratings = computed(() => (props.word.lookup !== undefined ? [...BASE_RATINGS, { key: 'easy' as const, label: '简单' }] : BASE_RATINGS))
</script>

<template>
  <div class="expanded">
    <div class="row head">
      <span class="word big">{{ word.word }}</span>
      <span v-if="ipa" class="ipa" :title="`/${ipa}/`">/{{ ipa }}/</span>
      <button class="chip" data-nodrag title="美音" @click="$emit('playWord', 'us')"><SpeakerIcon />美</button>
      <button class="chip" data-nodrag title="英音" @click="$emit('playWord', 'uk')"><SpeakerIcon />英</button>
      <span class="dots" :title="`扇贝熟悉度 ${word.familiarity}/5`">{{ familiarityDots(word.familiarity) }}</span>
      <button class="chip icon-only" data-nodrag title="设置" @click="$emit('openSettings')"><SettingsIcon /></button>
    </div>
    <!-- 词条内容多了（近义词、词形变化、词源、长例句都有）会超过卡片的最大高度，这一块自己滚，
         上面的单词头部和下面的评分按钮永远留在外面，不会被顶出可见范围 -->
    <div class="scroll-body">
      <ul class="senses">
        <li v-for="(s, i) in word.senses.slice(0, 5)" :key="i"><span class="pos">{{ s.pos }}</span>{{ s.cn || s.en }}</li>
      </ul>
      <div v-if="example" class="example">
        <p class="en">
          <template v-for="(seg, i) in segments" :key="i"><mark v-if="seg.hit">{{ seg.text }}</mark><template v-else>{{ seg.text }}</template></template>
          <button class="chip icon-only" data-nodrag title="朗读例句" @click="$emit('playExample')"><SpeakerIcon /></button>
        </p>
        <p class="cn">{{ example.cn }}</p>
        <p v-if="example.source || total > 1" class="src">
          <span>{{ example.source }}</span>
          <button v-if="total > 1" class="link" data-nodrag @click="$emit('cycle')">换一句 {{ state.exampleIndex + 1 }}/{{ total }}</button>
        </p>
      </div>
      <p v-if="word.synonyms?.length" class="extra">
        <b>近义</b>
        <span v-for="(s, i) in word.synonyms" :key="i">{{ i > 0 ? '；' : '' }}{{ s.pos }} {{ s.words.join('、') }}<template v-if="s.cn">（{{ s.cn }}）</template></span>
      </p>
      <p v-if="word.forms?.length" class="extra">
        <b>词形</b>
        <span v-for="(f, i) in word.forms" :key="i">{{ i > 0 ? '、' : '' }}{{ f.word }}<template v-if="f.pos">（{{ f.pos }}）</template></span>
      </p>
      <p v-if="word.etymology" class="extra">
        <b>词源</b>{{ word.etymology }}
      </p>
      <p v-if="word.freq" class="freq">{{ freqText(word.freq) }}</p>
      <p v-if="state.notice" class="notice">⚠ {{ state.notice }}<button class="link" data-nodrag @click="$emit('login')">去登录</button></p>
      <p v-if="state.update" class="update"><span class="update-dot" />有新版本 v{{ state.update }}<button class="link" data-nodrag @click="$emit('openUpdate')">下载</button></p>
    </div>
    <div class="actions">
      <button v-for="r in ratings" :key="r.key" class="btn" :class="r.key" data-nodrag @click="$emit('rate', r.key)">{{ r.label }}</button>
      <span class="spacer" />
      <button class="chip pin" :class="{ on: state.pinned }" data-nodrag :title="state.pinned ? '取消固定，鼠标移开后收起' : '固定展开，鼠标移开也不收起'" @click="$emit('pin')">{{ state.pinned ? '已固定' : '固定' }}</button>
      <button class="link" data-nodrag @click="$emit('next')">下一个 ›</button>
    </div>
  </div>
</template>
