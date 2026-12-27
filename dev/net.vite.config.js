// Private dev server for walking together: node node_modules/vite/bin/vite.js --config dev/net.vite.config.js      ( and `npm run dev` in server/ )
import base from './player.vite.config.js';
export default { ...base, cacheDir: 'node_modules/.vite-net', server: { ...base.server, port: 5195 } };
