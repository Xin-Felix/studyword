import { globalShortcut } from 'electron'

/**
 * 全局快捷键（macOS 上 Alt 就是 Option）。都用 Control+Option+字母，和常见软件冲突的概率很小。
 * 1/2/3/4 对应认识/模糊/不认识/简单；“简单”只有本地词库模式的词有意义，扇贝模式的词按了会被
 * controller.rate() 忽略（见那边的注释），不用在这里按模式区分注册不注册。
 */
export const SHORTCUTS = {
  next: 'Control+Alt+N',
  play: 'Control+Alt+P',
  reveal: 'Control+Alt+R',
  toggle: 'Control+Alt+H',
  pause: 'Control+Alt+S',
  known: 'Control+Alt+1',
  vague: 'Control+Alt+2',
  unknown: 'Control+Alt+3',
  easy: 'Control+Alt+4'
} as const

export type ShortcutName = keyof typeof SHORTCUTS

/** 注册全部快捷键，返回注册失败的（多半是被别的程序占用了） */
export function registerShortcuts(handlers: Record<ShortcutName, () => void>): ShortcutName[] {
  const failed: ShortcutName[] = []
  for (const name of Object.keys(SHORTCUTS) as ShortcutName[]) {
    const ok = globalShortcut.register(SHORTCUTS[name], handlers[name])
    if (!ok) failed.push(name)
  }
  return failed
}

export const unregisterShortcuts = (): void => globalShortcut.unregisterAll()
