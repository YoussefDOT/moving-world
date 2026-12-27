import { pwaPlugin } from './build/pwa-plugin.js';
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
export default {
  base: process.env.BASE_PATH ?? '/',            // GitHub Pages serves from a folder, see .github/workflows/pages.yml
  server: { port: 5173, strictPort: true, headers },
  preview: { port: 4173, strictPort: true, headers },
  build: { target: 'esnext', assetsInlineLimit: 0 },
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },   // used only inside a worker: found late, it would reload the page in the middle of setting up the camera
  plugins: [pwaPlugin({ site: process.env.SITE_ORIGIN })],
};
