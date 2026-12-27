// Own dev server for the stone builder: own cache folder, so it never disturbs the lead's server.
import base from '../vite.config.js';
export default { ...base, root: new URL('..', import.meta.url).pathname.replace(/%20/g, ' ').replace(/\/$/, ''), cacheDir: 'node_modules/.vite-stone', server: { ...base.server, port: 5186, hmr: false, watch: { ignored: ['**/shots/**', '**/public/**', '**/docs/**', '**/._*', '**/assets-src/**'] } } };
