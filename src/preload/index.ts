import { contextBridge, ipcRenderer } from 'electron'
import { CH, type Api, type Unsubscribe } from '../shared/ipc'

const listen =
  <T>(channel: string) =>
  (cb: (v: T) => void): Unsubscribe => {
    const handler = (_e: unknown, v: T): void => cb(v)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }

const send = (channel: string, ...args: unknown[]): void => ipcRenderer.send(channel, ...args)
const call = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args)

const api: Api = {
  float: {
    getState: () => call(CH.floatGetState),
    onState: listen(CH.floatState),
    onPlay: listen(CH.floatPlay),
    hover: (h) => send(CH.floatHover, h),
    resize: (height) => send(CH.floatResize, height),
    rate: (r) => send(CH.floatRate, r),
    next: () => send(CH.floatNext),
    togglePin: () => send(CH.floatTogglePin),
    cycleExample: () => send(CH.floatCycleExample),
    dragStart: (x, y) => send(CH.floatDragStart, x, y),
    dragMove: (x, y) => send(CH.floatDragMove, x, y),
    dragEnd: () => send(CH.floatDragEnd),
    openSettings: () => send(CH.openSettings),
    openUpdate: () => send(CH.floatOpenUpdate)
  },
  settings: {
    getSettings: () => call(CH.settingsGet),
    setSettings: (patch) => call(CH.settingsSet, patch),
    onSettings: listen(CH.settingsChanged),
    resetPosition: () => call(CH.resetPosition),
    getAuth: () => call(CH.authGet),
    onAuth: listen(CH.authChanged),
    loginWithWindow: () => call(CH.authLoginWindow),
    loginWithToken: (text) => call(CH.authLoginToken, text),
    logout: () => call(CH.authLogout),
    getSync: () => call(CH.syncGet),
    onSync: listen(CH.syncChanged),
    startSync: (kind) => call(CH.syncStart, kind),
    getStats: () => call(CH.statsGet),
    getStatsMonth: (year, month) => call(CH.statsMonth, year, month),
    getUpdate: () => call(CH.updateGet),
    checkUpdate: () => call(CH.updateCheck),
    onUpdate: listen(CH.updateChanged),
    openLink: (key) => call(CH.openLink, key),
    getWriteback: () => call(CH.writebackGet),
    onWriteback: listen(CH.writebackChanged),
    flushWriteback: () => call(CH.writebackFlush),
    getLocal: () => call(CH.localGet),
    onLocal: listen(CH.localChanged),
    importWords: (req) => call(CH.localImport, req),
    removeBook: (id) => call(CH.localRemove, id),
    getCatalog: () => call(CH.localCatalog),
    importBuiltinList: (id) => call(CH.localImportBuiltin, id),
    getLookup: () => call(CH.lookupGet),
    onLookup: listen(CH.lookupChanged),
    retryLookup: () => call(CH.lookupRetry),
    retryMissing: () => call(CH.localRetryMissing)
  }
}

contextBridge.exposeInMainWorld('api', api)
