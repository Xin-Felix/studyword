import { app } from 'electron'
import { boot, type AppHandle } from './app'

app.setName('StudyWord')
// 测试用：把数据目录指到临时位置，不碰真实数据。打包后不生效。
if (!app.isPackaged && process.env.STUDYWORD_USER_DATA) {
  app.setPath('userData', process.env.STUDYWORD_USER_DATA)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let handle: AppHandle | null = null
  app.whenReady().then(async () => {
    handle = await boot()
  })
  // 再次启动应用时，打开设置窗口
  app.on('second-instance', () => handle?.openSettings())
  // 浮窗和托盘常驻，关掉设置窗口不退出
  app.on('window-all-closed', () => {})
  app.on('before-quit', () => handle?.dispose())
}
