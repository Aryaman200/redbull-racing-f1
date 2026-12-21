import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: { target: 'esnext', chunkSizeWarningLimit: 1200 },
  // Freeze Frame uses 5174 and Hold the Water 5173, so all three can run at once.
  server: { host: 'localhost', port: 5175 },
  preview: { host: 'localhost', port: 4175 },
})
