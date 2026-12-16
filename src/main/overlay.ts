import type { AuthStatus, LookupStatus, SyncStatus } from '../shared/state'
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
  if (sync.lastBookSync > 0) return { view: 'empty', message: '这本书里还没有可显示的词，先去扇贝学几个吧' }
  return { view: 'syncing', message: '正在准备词库…' }
}
/**
 * 本地词库模式下浮窗要不要显示一条提示来代替单词。
 * 只有在“还没有任何一个能显示的词”时才会有提示；有词可看就返回 null，哪怕后台还在查。
 */
export function computeLocalOverlay(input: { hasBook: boolean; lookup: LookupStatus; online: boolean }): Overlay | null {
  const { hasBook, lookup: l, online } = input
  if (l.ready > 0) return null
  const total = l.ready + l.missing + l.pending
  if (!hasBook || total === 0) return { view: 'empty', message: '本地词库里还没有单词，点“打开设置”导入' }
  if (l.state === 'stopped') return { view: 'empty', message: l.error ?? '在线查词停下了' }
  if (l.pending > 0) {
    if (!online) return { view: 'empty', message: '在线查词已关闭，还没有可显示的词；在设置里打开在线查词' }
    if (l.state === 'waiting') return { view: 'syncing', message: `在线查词暂时不通${l.error ? `（${l.error}）` : ''}，稍后自动重试` }
    return { view: 'syncing', message: `正在查询单词… ${l.ready + l.missing}/${total}` }
  }
  // 全都查过了、一个也没查到
  return { view: 'empty', message: '导入的词在在线词典里都没有找到，换一些词试试' }
}
