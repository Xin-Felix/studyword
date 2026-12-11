<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AuthStatus } from '../../../shared/state'

const props = defineProps<{ auth: AuthStatus }>()
const api = window.api.settings
const busy = ref(false)
const message = ref('')
const token = ref('')

const label = computed(
  () => ({ none: '未登录', checking: '检查中…', ok: '已登录', expired: '登录已过期' })[props.auth.state]
)
const expiry = computed(() => {
  const at = props.auth.expiresAt
  if (!at) return ''
  const days = Math.max(0, Math.round((at - Date.now()) / 86_400_000))
  return `${new Date(at).toLocaleDateString('zh-CN')} 到期（还有约 ${days} 天）`
})

async function run(job: () => Promise<{ error?: string; state: string }>, okText: string): Promise<void> {
  busy.value = true
  message.value = ''
  try {
    const r = await job()
    message.value = r.error ?? (r.state === 'ok' ? okText : '')
  } catch (e) {
    message.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
const loginWindow = (): Promise<void> => run(() => api.loginWithWindow(), '登录成功，正在同步词库')
const loginToken = async (): Promise<void> => {
  await run(() => api.loginWithToken(token.value), '登录成功，正在同步词库')
  if (props.auth.state === 'ok') token.value = ''
}
const logout = (): Promise<void> => run(async () => ({ ...(await api.logout()) }), '')
</script>

<template>
  <section class="section">
    <h2>扇贝账号</h2>
    <p class="status">
      <span class="dot" :class="auth.state" />{{ label }}
      <template v-if="auth.book"> · {{ auth.book.name }}（{{ auth.book.total }} 词）</template>
    </p>
    <p v-if="expiry" class="muted">登录凭证 {{ expiry }}</p>
    <div class="buttons">
      <button class="primary" :disabled="busy" @click="loginWindow">
        {{ auth.state === 'ok' ? '重新登录' : '登录扇贝' }}
      </button>
      <button v-if="auth.state === 'ok' || auth.state === 'expired'" :disabled="busy" @click="logout">退出登录</button>
    </div>
    <details class="fold">
      <summary>登录不了？手动粘贴 token</summary>
      <p class="muted">在浏览器登录 web.shanbay.com，复制名为 auth_token 的 Cookie 的值（或整串 Cookie）粘贴到这里。</p>
      <textarea v-model="token" rows="3" placeholder="eyJhbGciOi…" spellcheck="false" />
      <button :disabled="busy || !token.trim()" @click="loginToken">验证并保存</button>
    </details>
    <p v-if="message" class="note">{{ message }}</p>
  </section>
</template>
