// Private dev server for water: node node_modules/vite/bin/vite.js --config dev/water.vite.config.js --port 5189 --strictPort
import base from '../vite.config.js';
export default { ...base, root: new URL('..', import.meta.url).pathname.replaceAll('%20', ' '), cacheDir: 'node_modules/.vite-water', server: { ...base.server, port: 5189, hmr: false, watch: { ignored: ['**/public/**', '**/shots/**', '**/docs/**', '**/assets-src/**'] } }, plugins: [] };
