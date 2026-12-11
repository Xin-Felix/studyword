/**
 * 托盘图标文件名（位于 resources 目录）。
 * macOS 用单色模板图片，系统按深浅色菜单栏自动着色；
 * Windows 没有模板图片这回事，黑色图标在深色任务栏上看不见，所以用彩色的 .ico。
 */
export const trayIconFile = (platform: NodeJS.Platform = process.platform): string =>
  platform === 'win32' ? 'tray.ico' : 'trayTemplate.png'
