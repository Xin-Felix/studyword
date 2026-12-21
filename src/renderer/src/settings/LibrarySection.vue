<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Settings } from '../../../shared/settings'
import { builtinBookId } from '../../../shared/words'
import type { BuiltinCatalogEntry, ImportOutcome, LocalLibraryView, LookupStatus } from '../../../shared/state'
import { categoryLabel, describeBook, describeImport, describeLookup, errorText } from '../lib/local-text'
const props = defineProps<{
  settings: Settings
  library: LocalLibraryView
  lookup: LookupStatus
  catalog: BuiltinCatalogEntry[]
  importWords: (req: { text: string; name?: string; bookId?: string }) => Promise<ImportOutcome>
  removeBook: (id: string) => Promise<boolean>
  retryLookup: () => Promise<void>
  retryMissing: () => Promise<number>
  importBuiltinList: (id: string) => Promise<ImportOutcome>
}>()
const emit = defineEmits<{ patch: [p: Partial<Settings>] }>()
const text = ref('')
const name = ref('')
const target = ref('new')
const busy = ref(false)
const message = ref('')
const failed = ref(false)
const removing = ref<string | null>(null)
// 一本词书都没有时直接展开导入区，免得新用户看着一片空白不知道下一步
const open = computed(() => props.library.books.length === 0)
const appendable = computed(() => props.library.books.filter((b) => b.origin === 'mine'))
const status = computed(() => describeLookup(props.lookup, props.settings.onlineLookup))
// 选着“追加到某本”的时候那本被删了：回到“新词书”，不然下拉框会显示成空白
watch(appendable, (books) => {
  if (target.value !== 'new' && !books.some((b) => b.id === target.value)) target.value = 'new'
})
const removingName = computed(() => props.library.books.find((b) => b.id === removing.value)?.name ?? '')
const checked = (e: Event): boolean => (e.target as HTMLInputElement).checked
// —— 词书市场 ——
const category = ref('all')
const categories = computed(() => ['all', ...new Set(props.catalog.map((c) => c.category))])
const filteredCatalog = computed(() => (category.value === 'all' ? props.catalog : props.catalog.filter((c) => c.category === category.value)))
const importedIds = computed(() => new Set(props.library.books.map((b) => b.id)))
const isImported = (entryId: string): boolean => importedIds.value.has(builtinBookId(entryId))
const importingId = ref<string | null>(null)
const marketMessage = ref('')
const marketFailed = ref(false)
async function importBuiltin(entryId: string): Promise<void> {
  importingId.value = entryId
  marketMessage.value = ''
  marketFailed.value = false
  try {
    marketMessage.value = describeImport(await props.importBuiltinList(entryId))
  } catch (e) {
    marketFailed.value = true
    marketMessage.value = errorText(e)
  } finally {
    importingId.value = null
  }
}
async function doImport(): Promise<void> {
  busy.value = true
  message.value = ''
  failed.value = false
  try {
    const r = await props.importWords({ text: text.value, ...(target.value === 'new' ? { name: name.value } : { bookId: target.value }) })
    message.value = describeImport(r)
    text.value = ''
    if (target.value === 'new') name.value = ''
  } catch (e) {
    failed.value = true
    message.value = errorText(e)
  } finally {
    busy.value = false
  }
}
async function confirmRemove(): Promise<void> {
  const id = removing.value
  removing.value = null
  if (id) await props.removeBook(id)
}
</script>
<template>
  <section class="section">
    <h2>学习来源</h2>
    <label class="field">
      <span>单词从哪来<small>扇贝账号：用你扇贝里的词书，需要登录。本地词库：不用登录，你给英文单词，释义、例句和发音联网查，存在本机</small></span>
      <select :value="settings.source ?? ''" @change="emit('patch', { source: ($event.target as HTMLSelectElement).value as Settings['source'] })">
        <option v-if="settings.source === null" value="" disabled>请选择…</option>
        <option value="shanbay">扇贝账号</option>
        <option value="local">本地词库</option>
      </select>
    </label>
  </section>
  <section class="section">
    <h2>本地词书</h2>
    <details class="fold" :open="open">
      <summary>词书市场（一键导入，{{ catalog.length }} 本）</summary>
      <p v-if="library.books.length === 0" class="muted">免费的常见考试词表，点“导入”就有一整本；内容只有单词本身，释义例句照样走在线查词。</p>
      <div class="chips">
        <button v-for="c in categories" :key="c" class="chip-btn" :class="{ on: category === c }" @click="category = c">
          {{ c === 'all' ? '全部' : categoryLabel(c) }}
        </button>
      </div>
      <div class="market">
        <div v-for="entry in filteredCatalog" :key="entry.id" class="market-row">
          <span class="market-text">
            {{ entry.name }}<small>{{ entry.count }} 词 · {{ entry.desc }}</small>
          </span>
          <button v-if="isImported(entry.id)" disabled>已导入</button>
          <button v-else :disabled="importingId === entry.id" @click="importBuiltin(entry.id)">
            {{ importingId === entry.id ? '导入中…' : '导入' }}
          </button>
        </div>
      </div>
      <p v-if="marketMessage" class="note" :class="{ error: marketFailed }">{{ marketMessage }}</p>
    </details>
    <div v-if="library.books.length > 0" class="books">
      <div v-for="b in library.books" :key="b.id" class="field book">
        <label>
          <input type="radio" name="book" :checked="settings.localBookId === b.id" @change="emit('patch', { localBookId: b.id })" />
          <span class="book-text">{{ b.name }}<small>{{ describeBook(b) }}</small></span>
        </label>
        <button class="link" @click="removing = b.id">删除</button>
      </div>
    </div>
    <div v-if="removing" class="warnbox">
      删除词书「{{ removingName }}」？只会删掉这本词书，别的词书不受影响；以后再导入同样的单词，会接着之前的学习进度。
      <div class="buttons">
        <button class="primary" @click="confirmRemove">删除</button>
        <button @click="removing = null">取消</button>
      </div>
    </div>
    <details class="fold">
      <summary>自己导入单词</summary>
      <p v-if="library.books.length === 0" class="muted">还没有词书：粘贴英文单词导入就能开始学，一行一个词，或用逗号隔开；带编号、释义的单词本也能直接粘贴，只取英文词。</p>
      <textarea v-model="text" rows="2" placeholder="resilient&#10;look up&#10;ice-cream" spellcheck="false" />
      <div class="import-row">
        <select v-if="appendable.length > 0" v-model="target" aria-label="放进哪本词书">
          <option value="new">新词书</option>
          <option v-for="b in appendable" :key="b.id" :value="b.id">追加到「{{ b.name }}」</option>
        </select>
        <input v-if="target === 'new'" v-model="name" type="text" maxlength="40" placeholder="新词书的名字（可不填）" aria-label="新词书的名字" />
        <button class="primary" :disabled="busy || !text.trim()" @click="doImport">导入</button>
      </div>
      <p v-if="message" class="note" :class="{ error: failed }">{{ message }}</p>
    </details>
  </section>
  <section class="section">
    <h2>在线查词</h2>
    <label class="field">
      <span>用有道词典在线查释义和例句<small>用有道词典网页端的接口（非官方），会把单词发给有道，结果存在本机。只在本地词库下联网</small></span>
      <input type="checkbox" :checked="settings.onlineLookup" @change="emit('patch', { onlineLookup: checked($event) })" />
    </label>
    <p class="status" aria-live="polite"><span class="dot" :class="status.tone" />{{ status.text }}</p>
    <div v-if="lookup.state === 'waiting' || lookup.state === 'stopped' || lookup.missing > 0" class="buttons">
      <button v-if="lookup.state === 'waiting' || lookup.state === 'stopped'" @click="retryLookup()">立即重试</button>
      <button v-if="lookup.missing > 0" @click="retryMissing()">重新查没找到的词</button>
    </div>
  </section>
</template>
