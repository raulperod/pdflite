/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// En desarrollo, las llamadas a /api se redirigen al backend FastAPI. El destino
// se puede ajustar con la variable de entorno VITE_BACKEND_URL (por defecto 8011),
// lo que permite cambiar el puerto del backend desde el script de arranque.
// En produccion, FastAPI sirve el contenido de "dist" y no hace falta proxy.
const BACKEND = process.env.VITE_BACKEND_URL || 'http://localhost:8011'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: BACKEND,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
})
