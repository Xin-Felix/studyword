import { describe, expect, it } from 'vitest'
import { nextTab } from '../../src/renderer/src/lib/tabs'

const IDS = ['account', 'study', 'look', 'behavior', 'stats']

describe('nextTab：标签栏的键盘操作', () => {
  it('右方向键切到下一个，到最后一个再按绕回第一个', () => {
    expect(nextTab(IDS, 'account', 'ArrowRight')).toBe('study')
    expect(nextTab(IDS, 'behavior', 'ArrowRight')).toBe('stats')
    expect(nextTab(IDS, 'stats', 'ArrowRight')).toBe('account')
  })

  it('左方向键切到上一个，在第一个上再按绕到最后一个', () => {
    expect(nextTab(IDS, 'look', 'ArrowLeft')).toBe('study')
    expect(nextTab(IDS, 'account', 'ArrowLeft')).toBe('stats')
  })

  it('Home 跳到第一个，End 跳到最后一个', () => {
    expect(nextTab(IDS, 'look', 'Home')).toBe('account')
    expect(nextTab(IDS, 'look', 'End')).toBe('stats')
  })

  it('别的按键不处理（Tab 键要照常把焦点移出标签栏）；当前页不在列表里也不处理', () => {
    for (const key of ['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'a']) expect(nextTab(IDS, 'look', key)).toBeNull()
    expect(nextTab(IDS, 'nope', 'ArrowRight')).toBeNull()
    expect(nextTab([], 'account', 'ArrowRight')).toBeNull()
  })

  it('只有一页时左右键停在原地', () => {
    expect(nextTab(['only'], 'only', 'ArrowRight')).toBe('only')
    expect(nextTab(['only'], 'only', 'ArrowLeft')).toBe('only')
  })
})
