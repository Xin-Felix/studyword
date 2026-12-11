/** 标签栏的键盘操作：左右方向键切换、到头了绕回另一头，Home / End 跳到第一个 / 最后一个；别的键返回 null */
export function nextTab(ids: readonly string[], current: string, key: string): string | null {
  const i = ids.indexOf(current)
  if (i < 0) return null
  switch (key) {
    case 'ArrowRight':
      return ids[(i + 1) % ids.length]
    case 'ArrowLeft':
      return ids[(i - 1 + ids.length) % ids.length]
    case 'Home':
      return ids[0]
    case 'End':
      return ids[ids.length - 1]
    default:
      return null
  }
}
