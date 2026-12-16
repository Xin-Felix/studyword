import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TrayInfo } from '../../src/main/shell/tray'
// 假的 electron：只记下托盘菜单的模板，不需要真的有菜单栏
type Item = { label?: string; type?: string; enabled?: boolean; click?: () => void }
const captured: { template: Item[] } = { template: [] }
vi.mock('electron', () => ({
  globalShortcut: {},
  nativeImage: { createFromPath: () => ({ setTemplateImage: () => undefined }) },
  Menu: { buildFromTemplate: (template: Item[]) => ((captured.template = template), { template }) },
  Tray: class {
    setToolTip(): void {}
    setContextMenu(): void {}
    destroy(): void {}
  }
}))
const { AppTray } = await import('../../src/main/shell/tray')
const info = (over: Partial<TrayInfo> = {}): TrayInfo => ({
  visible: true,
  pauseNote: null,
  userPaused: false,
  stats: { shown: 3, known: 1, vague: 1, unknown: 1 } as TrayInfo['stats'],
  auth: 'ok',
  notice: null,
  update: null,
  ...over
})
const actions = () => ({ toggleVisible: vi.fn(), togglePause: vi.fn(), next: vi.fn(), openSettings: vi.fn(), syncNow: vi.fn(), openUpdate: vi.fn(), quit: vi.fn() })
const labels = (): string[] => captured.template.map((i) => i.label ?? '')
beforeEach(() => (captured.template = []))
describe('托盘菜单：有新版本', () => {
  it('没有新版本时没有这一条', () => {
    new AppTray('x.png', actions()).update(info())
    expect(labels().some((l) => l.includes('新版本'))).toBe(false)
  })
  it('有新版本：多一条“有新版本 vX，点这里下载”，点它调用 openUpdate，别的动作不受影响', () => {
    const a = actions()
    new AppTray('x.png', a).update(info({ update: '0.2.4' }))
    const item = captured.template.find((i) => i.label?.includes('新版本'))
    expect(item?.label).toBe('有新版本 v0.2.4，点这里下载')
    item?.click?.()
    expect(a.openUpdate).toHaveBeenCalledTimes(1)
    expect(a.openSettings).not.toHaveBeenCalled()
    expect(labels()).toContain('设置…')
    expect(labels()).toContain('退出 StudyWord')
  })
  it('和“登录已过期”的提示可以同时出现，各管各的', () => {
    new AppTray('x.png', actions()).update(info({ update: '0.2.4', notice: '扇贝登录已过期，词库暂停更新' }))
    expect(labels().filter((l) => l.includes('重新登录') || l.includes('新版本'))).toHaveLength(2)
  })
})
describe('托盘菜单：本地词库模式', () => {
  const item = (label: string) => captured.template.find((i) => i.label === label)
  it('没登录扇贝、也不是本地模式：“下一个单词”“同步词库”都是灰的', () => {
    new AppTray('x.png', actions()).update(info({ auth: 'none' }))
    expect(item('下一个单词')?.enabled).toBe(false)
    expect(item('同步词库')?.enabled).toBe(false)
  })
  it('本地词库模式、没登录扇贝：“下一个单词”能点，“同步词库”还是灰的（本地词库没有同步）', () => {
    new AppTray('x.png', actions()).update(info({ auth: 'none', local: true }))
    expect(item('下一个单词')?.enabled).toBe(true)
    expect(item('同步词库')?.enabled).toBe(false)
  })
  it('本地词库模式、但扇贝账号其实是登录状态：“同步词库”照样是灰的，本地词库优先', () => {
    new AppTray('x.png', actions()).update(info({ auth: 'ok', local: true }))
    expect(item('下一个单词')?.enabled).toBe(true)
    expect(item('同步词库')?.enabled).toBe(false)
  })
  it('普通扇贝模式、已登录：都能点，和一直以来的行为一样', () => {
    new AppTray('x.png', actions()).update(info({ auth: 'ok' }))
    expect(item('下一个单词')?.enabled).toBe(true)
    expect(item('同步词库')?.enabled).toBe(true)
  })
})
