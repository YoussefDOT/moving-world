// Dev server of the people builder: own port and own dependency cache, so it never shares state with the other dev servers.
import life from './life.vite.config.js';
export default { ...life, cacheDir: 'node_modules/.vite-people', server: { ...life.server, port: 5196 } };
