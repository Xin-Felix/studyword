import { app, Menu } from 'electron'

/**
 * 应用没有 Dock 图标，菜单栏也不显示，但窗口里的 Cmd+C / Cmd+V / Cmd+W 等快捷键
 * 依赖应用菜单里的角色（role）才能工作，所以仍然要装一份。
 */
export function installAppMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    { label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'quit' }] },
    {
      label: '编辑',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    { label: '窗口', submenu: [{ role: 'minimize' }, { role: 'close' }] }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
