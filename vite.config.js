import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const API = process.env.PORT ? `http://localhost:${process.env.PORT}` : 'http://localhost:8787'

// 프런트(5173)에서 /api 와 /data 요청을 백엔드로 넘깁니다.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/data': { target: API, changeOrigin: true },
    },
  },
})
