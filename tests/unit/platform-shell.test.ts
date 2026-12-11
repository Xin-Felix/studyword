import { afterEach, describe, expect, it, vi } from 'vitest'

const electron = vi.hoisted(() => ({
  app: { name: 'StudyWord' },
  Menu: {
    buildFromTemplate: vi.fn((template: unknown) => ({ template })),
    setApplicationMenu: vi.fn()
  }
}))
vi.mock('electron', () => electron)

import { installAppMenu } from '../../src/main/shell/menu'
import { trayIconFile } from '../../src/main/shell/tray-icon'

const realPlatform = process.platform
const setPlatform = (platform: NodeJS.Platform): void => {
  Object.defineProperty(process, 'platform', { value: platform, configurable: true })
}

afterEach(() => {
  setPlatform(realPlatform)
  vi.clearAllMocks()
})

describe('trayIconFile', () => {
  it('Windows 用彩色 .ico，其他系统用 macOS 的模板图片', () => {
    expect(trayIconFile('win32')).toBe('tray.ico')
    expect(trayIconFile('darwin')).toBe('trayTemplate.png')
    expect(trayIconFile('linux')).toBe('trayTemplate.png')
  })
})

describe('installAppMenu', () => {
  it('macOS：装应用菜单，窗口里的复制粘贴靠它', () => {
    setPlatform('darwin')
    installAppMenu()
    expect(electron.Menu.buildFromTemplate).toHaveBeenCalledTimes(1)
    const built = electron.Menu.buildFromTemplate.mock.results[0]!.value
    expect(electron.Menu.setApplicationMenu).toHaveBeenCalledWith(built)
  })

  it('Windows 和 Linux：不装菜单，去掉窗口顶部的菜单栏', () => {
    for (const platform of ['win32', 'linux'] as const) {
      setPlatform(platform)
      installAppMenu()
    }
    expect(electron.Menu.buildFromTemplate).not.toHaveBeenCalled()
    expect(electron.Menu.setApplicationMenu.mock.calls).toEqual([[null], [null]])
  })
})
