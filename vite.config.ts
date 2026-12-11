import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const emptyShim = resolve(__dirname, 'src/shims/empty.ts');

// Relative base './' ensures the static PWA build works on any GitHub Pages subpath
// (e.g. https://<user>.github.io/<repo>/) as well as root domains and local preview.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'VoxLocal — Offline Neural Speech Studio',
        short_name: 'VoxLocal',
        description:
          '100% offline-capable in-browser English (Kokoro-82M) & Arabic (Nabra) neural Text-to-Speech studio with waveform player and MP3 export.',
        theme_color: '#0b0d12',
        background_color: '#0b0d12',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        categories: ['utilities', 'productivity', 'multimedia'],
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,webmanifest}'],
        // Exclude raw bundled ort-wasm from eager precache (cached on-demand via runtimeCaching)
        globIgnores: ['**/*.wasm'],
        // Allow precaching worker bundles (~2.2-2.6 MB each, including espeak-ng Arabic WASM)
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/(@huggingface\/transformers|onnxruntime-web)@.*\/dist\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ort-wasm-runtime',
              expiration: {
                maxEntries: 16,
                maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      path: emptyShim,
      'fs/promises': emptyShim,
    },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['kokoro-js', '@huggingface/transformers', 'onnxruntime-web'],
  },
  build: {
    target: 'es2022',
  },
});
