import type { ImportOutcome, LocalBookView, LookupStatus } from '../../../shared/state'
export type Tone = 'idle' | 'ok' | 'warn' | 'bad'
/** 距离某个时刻还有多久，写成“约 30 秒”“约 2 分钟”；已经过了写“马上” */
export function untilText(at: number, now: number): string {
  const sec = Math.max(0, Math.round((at - now) / 1000))
  if (sec < 5) return '马上'
  if (sec < 90) return `约 ${sec} 秒后`
  return `约 ${Math.round(sec / 60)} 分钟后`
}
/** 在线查词的状态，一句话加一个颜色档位 */
export function describeLookup(s: LookupStatus, online: boolean, now = Date.now()): { tone: Tone; text: string } {
  if (!online) return { tone: 'idle', text: '在线查词已关闭：只能显示已经查到的词' }
  const total = s.ready + s.missing + s.pending
  if (s.state === 'stopped') return { tone: 'bad', text: s.error ?? '在线查词停下了' }
  if (s.state === 'waiting') {
    const when = s.retryAt ? `，${untilText(s.retryAt, now)}自动重试` : '，稍后自动重试'
    return { tone: 'warn', text: `${s.error ?? '有道词典暂时连不上'}${when}` }
  }
  if (total === 0) return { tone: 'idle', text: '还没有单词' }
  if (s.state === 'working') return { tone: 'ok', text: `正在查询… 已查到 ${s.ready} 个，还有 ${s.pending} 个` }
  if (s.pending > 0) return { tone: 'ok', text: `已查到 ${s.ready} 个；还有 ${s.pending} 个没查，浮窗上看过一些之后会自动接着查` }
  return { tone: 'ok', text: `全部查过了：查到 ${s.ready} 个${s.missing > 0 ? `，${s.missing} 个在词典里没找到` : ''}` }
}
/** 导入结果：新加了几个，重复和认不出的各几个 */
export function describeImport(r: ImportOutcome): string {
  const extra: string[] = []
  if (r.duplicates > 0) extra.push(`重复 ${r.duplicates} 个`)
  if (r.rejected > 0) extra.push(`无法识别 ${r.rejected} 个`)
  const head = r.added > 0 ? `已把 ${r.added} 个词加进「${r.name}」` : `没有新词加进「${r.name}」`
  return extra.length ? `${head}（${extra.join('，')}）` : head
}
/** 词书的一行说明：共多少词，其中查到、没找到、还没查的 */
export function describeBook(b: LocalBookView): string {
  const parts = [`${b.total} 词`]
  if (b.ready > 0) parts.push(`${b.ready} 已查到`)
  if (b.pending > 0) parts.push(`${b.pending} 待查`)
  if (b.missing > 0) parts.push(`${b.missing} 没找到`)
  return parts.join(' · ')
}
/** 词书市场的分类，显示用的中文名；没对上的分类直接显示它自己的 id，不会显示成空白 */
export const CATEGORY_LABELS: Record<string, string> = { exam: '考试', abroad: '留学' }
export const categoryLabel = (id: string): string => CATEGORY_LABELS[id] ?? id
/** Electron 的 invoke 出错时消息会带 “Error invoking remote method 'xxx': Error: ” 的前缀，给用户看时去掉 */
export function errorText(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e)
  return raw.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '').trim() || '操作失败'
}
