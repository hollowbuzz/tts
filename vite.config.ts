import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const emptyShim = resolve(__dirname, 'src/shims/empty.ts');

// Relative base './' ensures the static build works on any GitHub Pages subpath
// (e.g. https://<user>.github.io/<repo>/) as well as root domains and local preview.
export default defineConfig({
  base: './',
  plugins: [react()],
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
