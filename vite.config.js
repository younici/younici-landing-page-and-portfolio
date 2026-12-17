import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/',
  plugins: [react()],
  server: {
    port: 5173,
    allowedHosts: ['younici.com'],
    proxy: {
      '/api/work': {
        target: process.env.WORK_API_TARGET || 'http://127.0.0.1:3010',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
  build: {
    assetsInlineLimit: 0,
  },
})