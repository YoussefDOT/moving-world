import { pwaPlugin } from './build/pwa-plugin.js';
import { execFileSync } from 'node:child_process';
// The number on the title page: how many commits this version is made of, so it grows by itself with every push. VERSION=... sets it by hand
const count = () => { const git = (...a) => execFileSync('git', a, { cwd: import.meta.dirname, encoding: 'utf8' }).trim(); try { return git('rev-parse', '--is-shallow-repository') === 'true' ? '' : git('rev-list', '--count', 'HEAD'); } catch { return ''; } };
const version = process.env.VERSION ?? count(); if (process.env.CI && !version) throw new Error('No version number: the checkout needs fetch-depth: 0');
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
export default {
  define: { __VERSION__: JSON.stringify(version) },
  base: process.env.BASE_PATH ?? '/',            // GitHub Pages serves from a folder, see .github/workflows/pages.yml
  server: { port: 5173, strictPort: true, headers },
  preview: { port: 4173, strictPort: true, headers },
  build: { target: 'esnext', assetsInlineLimit: 0 },
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },   // used only inside a worker: found late, it would reload the page in the middle of setting up the camera
  plugins: [pwaPlugin({ site: process.env.SITE_ORIGIN })],
};
