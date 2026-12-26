import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Installable and offline: the app shell, fonts, board art, the opening book and the Stockfish engine are
 * precached on install; puzzle shards (≈7 MB over 611 files) are cached the first time each is used, so
 * themes you have trained keep working offline without a 7 MB first download.
 * chess.com / Lichess requests always go to the network (games are cached by the app in IndexedDB).
 */
export default defineConfig({
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Chess Coach',
        short_name: 'Chess Coach',
        description: 'Find the habits that cost you games, and train them with your own positions.',
        theme_color: '#312e2b',
        background_color: '#312e2b',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2,wasm,png,ico,txt}', 'openings/book.json', 'puzzles/index.json'],
        globIgnores: ['puzzles/themes/**', 'puzzles/openings/**'],
        // the Stockfish WASM is ~1.8 MB; leave headroom over the 2 MiB default
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        // the static guides under /learn/ are real pages, never the app shell
        navigateFallbackDenylist: [/^\/learn\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/puzzles/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'puzzles',
              expiration: { maxEntries: 700, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
});
