import { BrowserWindow, session } from 'electron'
import { headlessForE2E } from '../e2e'

const LOGIN_URL = 'https://web.shanbay.com/web/account/login/'
const PARTITION = 'persist:shanbay-login'

/**
 * 弹出扇贝官方登录页，用户照常登录（验证码、微信都由官方页面处理），
 * 页面写入 auth_token cookie 后取出来。关闭窗口返回 null。
 * 登录窗口用独立会话、没有预加载脚本，网页拿不到应用内的任何接口。
 */
export async function captureTokenViaWindow(parent?: BrowserWindow | null): Promise<string | null> {
  const ses = session.fromPartition(PARTITION)
  await ses.clearStorageData({ storages: ['cookies'] })
  return new Promise((resolve) => {
    let finished = false
    const win = new BrowserWindow({
      width: 480,
      height: 780,
      title: '登录扇贝',
      show: !headlessForE2E(),
      parent: parent ?? undefined,
      webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    const finish = (token: string | null): void => {
      if (finished) return
      finished = true
      ses.cookies.removeListener('changed', onChanged)
      if (!win.isDestroyed()) win.close()
      resolve(token)
    }
    const onChanged = (_e: unknown, cookie: Electron.Cookie, _cause: string, removed: boolean): void => {
      if (!removed && cookie.name === 'auth_token' && cookie.value && cookie.domain?.endsWith('shanbay.com')) {
        finish(cookie.value)
      }
    }
    ses.cookies.on('changed', onChanged)
    win.on('closed', () => finish(null))
    win.webContents.setWindowOpenHandler(({ url }) => {
      void win.loadURL(url)
      return { action: 'deny' }
    })
    void win.loadURL(LOGIN_URL)
  })
}

export async function clearLoginSession(): Promise<void> {
  await session.fromPartition(PARTITION).clearStorageData()
}
