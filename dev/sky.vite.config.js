// Dev server of the sky builder: own port and own dependency cache, so it never shares state with the other dev servers.
import base from '../vite.config.js';
import { fileURLToPath } from 'node:url';
export default { ...base, root: fileURLToPath(new URL('..', import.meta.url)), cacheDir: process.env.SKY_CACHE ?? 'node_modules/.vite-sky', server: { ...base.server, port: 5183, hmr: false, watch: { ignored: ['**/shots/**', '**/docs/**', '**/assets-src/**', '**/public/world/**', '**/._*'] } } };
