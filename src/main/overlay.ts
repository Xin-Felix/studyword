import type { AuthStatus, SyncStatus } from '../shared/state'
import type { Overlay } from './learning/controller'

/** 登录过期但还能用本地词库时，在卡片上给一条不挡路的提示 */
export function computeNotice(auth: AuthStatus, wordCount: number): string | null {
  return auth.state === 'expired' && wordCount > 0 ? '扇贝登录已过期，词库暂停更新' : null
}

/** 浮窗在“没法显示单词”时要显示什么：没登录、登录过期、词库还在首次同步 */
export function computeOverlay(auth: AuthStatus, sync: SyncStatus, wordCount: number): Overlay | null {
  if (auth.state === 'none') return { view: 'login', message: '还没有登录扇贝，点击登录' }
  // 登录只是同步要用；本地有词库就继续学，没有词库才需要先登录
  if (auth.state === 'expired' && wordCount === 0) return { view: 'login', message: '扇贝登录已过期，点击重新登录' }
  if (wordCount > 0) return null
  if (sync.phase === 'book' || sync.phase === 'today') {
    const progress = sync.total > 0 ? ` ${sync.done}/${sync.total}` : '…'
    return { view: 'syncing', message: `正在同步词库${progress}` }
  }
  if (sync.error) return { view: 'empty', message: `同步失败：${sync.error}` }
  if (sync.lastBookSync > 0) return { view: 'empty', message: '这本书里你还没有学过的词，先去扇贝学几个吧' }
  return { view: 'syncing', message: '正在准备词库…' }
}
