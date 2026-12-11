import { app } from 'electron'

/** 端到端测试用：窗口只加载、不弹出，避免抢走用户的焦点（打包后不生效） */
export const headlessForE2E = (): boolean => !app.isPackaged && process.env.STUDYWORD_E2E === '1'
