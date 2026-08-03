/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  // GitHub Pages 部署在子路径 (/<repo-name>/)，本地开发用 '/'。
  // CI 中设置 VITE_BASE 环境变量（如 /mise/）。
  const env = loadEnv(mode, '.', '')
  const base = env.VITE_BASE || '/'

  return {
    base,
    test: {
      include: ['src/**/*.test.ts'],
    },
    plugins: [
      vue(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg'],
        manifest: {
          name: 'MiSE',
          short_name: 'MiSE',
          description: '个人专属菜谱管理应用',
          theme_color: '#ffffff',
          background_color: '#ffffff',
          display: 'standalone',
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,webp}'],
        },
      }),
    ],
  }
})
