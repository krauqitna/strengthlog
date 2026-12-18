import { defineConfig } from 'vitest/config'

// 测试使用独立配置，不加载 PWA 插件；用 fake-indexeddb 提供真实的 IndexedDB API 语义，
// 让备份恢复相关测试能在 Node 环境下验证事务行为。
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts'],
  },
})
