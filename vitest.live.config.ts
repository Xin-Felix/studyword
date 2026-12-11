import { defineConfig } from 'vitest/config'

// 连真实扇贝接口的冒烟测试（只读）。需要环境变量 SHANBAY_AUTH_TOKEN。
export default defineConfig({
  test: {
    include: ['tests/live/**/*.live.test.ts'],
    environment: 'node',
    testTimeout: 180_000
  }
})
