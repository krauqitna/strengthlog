import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// PWA 插件会在构建时自动生成 manifest.webmanifest 和 Service Worker，
// 让应用可以安装到主屏幕，并缓存静态资源实现离线访问。
export default defineConfig({
  // 使用相对路径，适配 GitHub Pages 的子路径部署（/仓库名/）。
  // 本地开发访问 127.0.0.1 不受影响。
  base: './',
  server: { host: '0.0.0.0', allowedHosts: true },
  preview: { host: '0.0.0.0', allowedHosts: true },
  plugins: [

    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: '力量训练记录',
        short_name: '力量记录',
        description: '个人力量训练记录与管理，离线可用，数据存在本机',
        lang: 'zh-CN',
        theme_color: '#1b5cf5',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // 重新构建后旧 HTML 引用的 JS hash 已被删除，若继续用缓存的旧 HTML 会白屏。
        // 清理过期缓存，并让页面导航优先走网络，离线时再回退到 precache 的 index.html。
        cleanupOutdatedCaches: true,
        navigateFallback: './index.html',
        runtimeCaching: [
          {
            urlPattern: ({ request }: { request: Request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'strengthlog-navigation',
              networkTimeoutSeconds: 3,
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
})
