<script setup lang="ts">
import { computed } from 'vue'
import { ABOUT, type LinkKey } from '../../../shared/about'
import type { Settings } from '../../../shared/settings'
import type { UpdateStatus } from '../../../shared/state'
import { checkedAtText, describeUpdate, downloadText, publishedText } from '../lib/update-text'

const props = defineProps<{ settings: Settings; update: UpdateStatus }>()
const emit = defineEmits<{ patch: [p: Partial<Settings>]; check: [] }>()

const line = computed(() => describeUpdate(props.update))
const checking = computed(() => props.update.state === 'checking')
const open = (key: LinkKey): Promise<void> => window.api.settings.openLink(key)
const checked = (e: Event): boolean => (e.target as HTMLInputElement).checked
</script>

<template>
  <section class="section">
    <div class="about-head">
      <span class="about-name">{{ ABOUT.name }}</span>
      <span v-if="update.current" class="about-version">v{{ update.current }}</span>
    </div>
    <p class="about-slogan">桌面浮窗背单词，词库来自你自己的扇贝账号。</p>
    <p class="about-free">完全免费，按 {{ ABOUT.license }} 许可证开源。没有广告和内购，没有统计和遥测。</p>
    <div class="field">
      <span>制作人</span>
      <span class="inline-actions">{{ ABOUT.author }}<button class="link" @click="open('author')">@{{ ABOUT.authorGithub }}</button></span>
    </div>
    <div class="field">
      <span>项目主页</span>
      <span class="inline-actions">
        <button class="link" @click="open('repo')">github.com/{{ ABOUT.repo }}</button>
        <button class="link" @click="open('issues')">问题反馈</button>
      </span>
    </div>
    <div class="field">
      <span>许可证</span>
      <span class="inline-actions">
        <button class="link" @click="open('license')">{{ ABOUT.license }}</button>
        <button class="link" @click="open('notices')">第三方组件声明</button>
      </span>
    </div>
    <p class="muted">非官方项目：与扇贝网没有关联，也未获得其授权。词义、例句、音频的版权归扇贝及其词典授权方，应用不内置任何词库内容。</p>
  </section>

  <section class="section">
    <h2>检查更新</h2>
    <div class="field">
      <span>当前版本 v{{ update.current }}<small v-if="update.checkedAt">{{ checkedAtText(update.checkedAt) }}</small></span>
      <span class="inline-actions">
        <button class="link" @click="open('releases')">所有版本</button>
        <button :disabled="checking" @click="emit('check')">{{ checking ? '正在检查…' : '检查更新' }}</button>
      </span>
    </div>
    <div class="status-row">
      <p class="status" aria-live="polite"><span class="dot" :class="line.tone" />{{ line.text }}</p>
      <button v-if="update.state === 'available' && !update.download" class="primary" @click="open('latest')">前往下载</button>
      <span v-else-if="update.state === 'available' && update.download" class="inline-actions">
        <button class="link" @click="open('latest')">发布页</button>
        <button class="primary" @click="open('download')">下载安装包</button>
      </span>
    </div>
    <template v-if="update.state === 'available'">
      <p v-if="update.download" class="muted">适合这台电脑的安装包：{{ downloadText(update.download) }}</p>
      <p class="muted">{{ publishedText(update.publishedAt) }}　下载新版后覆盖安装即可，词库和学习记录会保留。</p>
      <details v-if="update.notes" class="fold">
        <summary>更新内容</summary>
        <pre class="notes">{{ update.notes }}</pre>
      </details>
    </template>
    <label class="field">
      <span>启动时自动检查更新<small>每次启动检查一次，之后每天一次。只读取版本号，不发送你的数据</small></span>
      <input type="checkbox" :checked="settings.autoCheckUpdate" @change="emit('patch', { autoCheckUpdate: checked($event) })" />
    </label>
  </section>
</template>
