import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

// 浮窗和设置页是两个独立的页面入口
export default defineConfig({
  main: {
    // ts-fsrs（和它的依赖 srs-kit）直接打进 out/main/index.js，不留运行时 require：
    // electron-builder v26 的依赖收集器有已知 bug，打包时会漏掉这个 scoped 包
    // （resolve 出 "xxx@undefined"，见 https://github.com/electron-userland/electron-builder/issues/9011），
    // 实测装出来的 .app 启动就会报 Cannot find module '@open-spaced-repetition/srs-kit'——
    // 这个依赖是无条件加载的（services.ts 不分扇贝/本地模式都会建 FSRS 调度器），
    // 所以不是“本地词库模式用不了”，是全体用户打开就崩。
    build: { externalizeDeps: { exclude: ['ts-fsrs', '@open-spaced-repetition/srs-kit'] } }
  },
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
