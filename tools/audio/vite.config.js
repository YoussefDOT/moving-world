// Private dev server for the sound lab: own port and dependency cache, does not reload while others work.
//   node node_modules/vite/bin/vite.js --config tools/audio/vite.config.js --port 5182 --strictPort      then open http://localhost:5182/dev/audio-lab.html
import base from '../../vite.config.js';
export default { ...base, root: new URL('../..', import.meta.url).pathname.replaceAll('%20', ' '), cacheDir: 'node_modules/.vite-audio', server: { ...base.server, port: 5182, hmr: false, watch: { ignored: ['**/public/**', '**/shots/**', '**/docs/**', '**/assets-src/**', '**/src/{sky,water,places,flora,life,render}/**'] } }, plugins: [] };
