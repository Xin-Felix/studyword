/**
 * 本地日期 YYYY-MM-DD。主进程存统计数据用它当 key，渲染进程画月历也要按同一套规则
 * 算日期字符串，两边必须用同一份实现，不然月历对不上存的数据。
 */
export function dayKey(ms: number): string {
  const d = new Date(ms)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
