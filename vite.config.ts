import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base + hash routing lets the built `dist/` run from any static path.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 4173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  build: {
    // Blocks (Three.js + GLTFLoader) is an intentional lazy chunk (~670 kB / ~169 kB gzip).
    chunkSizeWarningLimit: 800,
  },
});
