// Own dev server of the wood builder: same project, separate dependency cache, so it never disturbs the server on 5173.
import base from '../vite.config.js';
export default { ...base, root: new URL('..', import.meta.url).pathname.replace(/%20/g, ' '), cacheDir: 'build/places/vite-cache', server: { ...base.server, port: 5187, hmr: false, watch: { ignored: ['**/shots/**', '**/assets-src/**', '**/build/**'] } } };
