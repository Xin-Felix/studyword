import type { UpdateStatus } from '../../../shared/state'

export type Tone = 'idle' | 'ok' | 'warn' | 'bad'

/** “检查更新”结果的一行文字，和它的颜色档位 */
export function describeUpdate(s: UpdateStatus): { tone: Tone; text: string } {
  switch (s.state) {
    case 'checking':
      return { tone: 'idle', text: '正在检查…' }
    case 'latest':
      return { tone: 'ok', text: `已是最新版本（v${s.current}）` }
    case 'available':
      return { tone: 'warn', text: `发现新版本 v${s.latest ?? '?'}（当前 v${s.current}）` }
    case 'error':
      return { tone: 'bad', text: `检查失败：${s.error ?? '原因不明'}` }
    default:
      return { tone: 'idle', text: '还没有检查过' }
  }
}

/** “上次检查：…”；没检查过返回空串 */
export function checkedAtText(t: number): string {
  return t > 0 ? `上次检查：${new Date(t).toLocaleString('zh-CN', { hour12: false })}` : ''
}

/** “发布于 …”；不知道发布时间返回空串 */
export function publishedText(t: number | undefined): string {
  return t && t > 0 ? `发布于 ${new Date(t).toLocaleDateString('zh-CN')}` : ''
}
/** 文件大小：“112 MB”。GitHub 发布页也是按 1024 换算、写 MB */
export function sizeText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  return bytes >= 1024 * 1024 ? `${Math.round(bytes / 1024 / 1024)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}
/** “StudyWord-0.2.4-arm64.dmg（112 MB）”；不知道大小就只写文件名 */
export function downloadText(d: { name: string; size: number }): string {
  const size = sizeText(d.size)
  return size ? `${d.name}（${size}）` : d.name
}
