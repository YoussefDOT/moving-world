// Private dev server for the grass bench and the picture tour ( dev/grass-tour.html ): own port and dependency cache. No hot reload: another builder's save never restarts a capture, but the next page load sees it.
// node node_modules/vite/bin/vite.js --config dev/grass.vite.config.js --port 5185 --strictPort
import { mkdirSync, writeFileSync } from 'node:fs';
import base from '../vite.config.js';
const root = new URL('..', import.meta.url).pathname.replaceAll('%20', ' '), out = root + 'shots/grass/';
const save = { name: 'save-pictures', configureServer(s) { s.middlewares.use('/__save', (q, r) => { const n = new URL(q.url, 'http://x').searchParams.get('n').replace(/[^\w.-]/g, ''), b = []; q.on('data', (d) => b.push(d)); q.on('end', () => { mkdirSync(out, { recursive: true }); writeFileSync(out + n, Buffer.concat(b)); r.end('ok'); }); }); } };
export default { ...base, root, cacheDir: 'node_modules/.vite-grass', server: { ...base.server, port: 5185, hmr: false, watch: { ignored: ['**/shots/**', '**/docs/**', '**/assets-src/**', '**/._*'] } }, plugins: [save] };
