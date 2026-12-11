import { describe, expect, it, vi } from 'vitest'
import { isMacPlatform, keyTokens, SHORTCUT_ROWS } from '../../src/renderer/src/lib/keys'

// shortcuts.ts 顶上会 import electron；这里只读它的常量表，不需要真的 electron
vi.mock('electron', () => ({ globalShortcut: {} }))
const { SHORTCUTS } = await import('../../src/main/shell/shortcuts')

const text = (tokens: ReturnType<typeof keyTokens>): string => tokens.map((t) => t.text).join(' ')
const row = (label: string) => SHORTCUT_ROWS.find((r) => r.label === label)!

describe('isMacPlatform', () => {
  it('macOS（含 Apple 芯片）是 MacIntel；Windows、Linux 和空串都不是', () => {
    expect(isMacPlatform('MacIntel')).toBe(true)
    expect(isMacPlatform('MacARM')).toBe(true)
    for (const p of ['Win32', 'Linux x86_64', 'iPhone', '']) expect(isMacPlatform(p), p).toBe(false)
  })
})

describe('keyTokens：一行快捷键怎么画', () => {
  it('macOS：符号按键帽紧挨着排，中间没有加号', () => {
    expect(text(keyTokens(row('下一个'), true))).toBe('⌃ ⌥ N')
    expect(keyTokens(row('下一个'), true).every((t) => t.kind === 'cap')).toBe(true)
  })

  it('Windows：写 Ctrl、Alt，用加号连起来', () => {
    expect(text(keyTokens(row('下一个'), false))).toBe('Ctrl + Alt + N')
    expect(keyTokens(row('下一个'), false).filter((t) => t.kind === 'cap').map((t) => t.text)).toEqual(['Ctrl', 'Alt', 'N'])
  })

  it('认识 / 模糊 / 不认识 对应 1、2、3：三个键用斜杠隔开', () => {
    expect(text(keyTokens(row('认识 / 模糊 / 不认识'), true))).toBe('⌃ ⌥ 1 / 2 / 3')
    expect(text(keyTokens(row('认识 / 模糊 / 不认识'), false))).toBe('Ctrl + Alt + 1 / 2 / 3')
  })
})

describe('设置页里的快捷键表和主进程注册的是同一批', () => {
  const registered = Object.values(SHORTCUTS).map((s) => s.split('+'))

  it('主进程注册的都是 Control+Alt+<键>，所以设置页才能统一写成修饰键加一个键', () => {
    for (const parts of registered) expect(parts.slice(0, 2), parts.join('+')).toEqual(['Control', 'Alt'])
  })

  it('设置页显示的键和主进程注册的键一一对应，多了或少了都会在这里报出来', () => {
    const shown = SHORTCUT_ROWS.flatMap((r) => r.keys).sort()
    const real = registered.map((parts) => parts.at(-1)!).sort()
    expect(shown).toEqual(real)
  })

  it('每一行都有说明文字，说明不重复', () => {
    const labels = SHORTCUT_ROWS.map((r) => r.label)
    expect(labels.every((l) => l.length > 0)).toBe(true)
    expect(new Set(labels).size).toBe(labels.length)
  })
})
