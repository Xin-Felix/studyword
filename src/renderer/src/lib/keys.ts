/**
 * 设置页“快捷键”一栏要显示的按键。
 * 全局快捷键都是 Control+Alt+<键>，在主进程的 shell/shortcuts.ts 里注册；这里的键要和它保持一致（有单元测试对着）。
 */
export interface ShortcutRow {
  label: string
  /** 修饰键后面的那个键；有几个就是几个都行，如 认识 / 模糊 / 不认识 对应 1、2、3 */
  keys: readonly string[]
}

export const SHORTCUT_ROWS: readonly ShortcutRow[] = [
  { label: '下一个', keys: ['N'] },
  { label: '读单词', keys: ['P'] },
  { label: '展开 / 收起', keys: ['R'] },
  { label: '显示 / 隐藏浮窗', keys: ['H'] },
  { label: '暂停 / 继续轮播', keys: ['S'] },
  { label: '认识 / 模糊 / 不认识', keys: ['1', '2', '3'] },
  { label: '简单（本地词库模式）', keys: ['4'] }
]

/** navigator.platform：macOS 上是 MacIntel（Apple 芯片也是），Windows 是 Win32 */
export const isMacPlatform = (platform: string): boolean => /^mac/i.test(platform)

export type KeyToken = { kind: 'cap'; text: string } | { kind: 'sep'; text: string }

/**
 * 一行快捷键拆成要画的零件：按键帽和中间的连接符。
 * macOS 用符号紧挨着排（⌃ ⌥ N），别的系统写名字并用加号连起来（Ctrl + Alt + N）。
 */
export function keyTokens(row: ShortcutRow, mac: boolean): KeyToken[] {
  const out: KeyToken[] = []
  const cap = (text: string): void => {
    if (!mac && out.length > 0) out.push({ kind: 'sep', text: '+' })
    out.push({ kind: 'cap', text })
  }
  for (const m of mac ? ['⌃', '⌥'] : ['Ctrl', 'Alt']) cap(m)
  row.keys.forEach((k, i) => {
    if (i === 0) cap(k)
    else out.push({ kind: 'sep', text: '/' }, { kind: 'cap', text: k })
  })
  return out
}
