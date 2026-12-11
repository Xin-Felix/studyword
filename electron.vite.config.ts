import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

// 浮窗和设置页是两个独立的页面入口
export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [vue()],
    build: {
      rollupOptions: {
        input: {
          float: resolve(__dirname, 'src/renderer/float.html'),
          settings: resolve(__dirname, 'src/renderer/settings.html')
        }
      }
    }
  }
})
