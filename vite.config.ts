import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // cuándo recargar lo decide src/actualizar.ts
      manifest: {
        name: 'Foto a kmz',
        short_name: 'Foto a kmz',
        display: 'standalone',
        start_url: './',
        background_color: '#0b2447',
        theme_color: '#0a5c7a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024, // el lector de PDF pesa más de los 2 MB que Workbox guarda por defecto
      },
    }),
  ],
})
