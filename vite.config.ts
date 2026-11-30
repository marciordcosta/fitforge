import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: 'fitforge',
        short_name: 'fitforge',
        description: 'Treino, dieta e acompanhamento físico em um só app.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#111318',
        theme_color: '#111318',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Peças pesadas e raras (leitor de código de barras e gerador de PDF) saem da pré-carga: o app instala e
        // atualiza bem mais leve, e elas ficam em cache só depois do primeiro uso (nomes com hash = imutáveis).
        globIgnores: ['**/DietaScanear-*.js', '**/jspdf*.js', '**/html2canvas*.js', '**/purify*.js', '**/index.es-*.js', '**/relatorio*.js'],
        runtimeCaching: [
          {
            urlPattern: ({ url }: { url: URL }) => /\/assets\/(DietaScanear|jspdf|html2canvas|purify|index\.es|relatorio)[^/]*\.js$/.test(url.pathname),
            handler: 'CacheFirst' as const,
            options: { cacheName: 'chunks-sob-demanda', expiration: { maxEntries: 20 } },
          },
        ],
      },
    }),
  ],
})
