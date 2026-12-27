// Private dev server for the walker: own port and dependency cache, no reloads when another builder saves a file.
// node node_modules/vite/bin/vite.js --config dev/player.vite.config.js --port 5190 --strictPort      ( public/ stays watched: files baked after the start must be found )
import base from '../vite.config.js';
const deps = ['three/webgpu', 'three/tsl', 'three/addons/geometries/ConvexGeometry.js', 'three/addons/math/Halton.js', 'three/addons/tsl/display/BloomNode.js', 'three/addons/tsl/display/GTAONode.js', 'three/addons/tsl/utils/TAAUtils.js', 'three/addons/utils/Reprojection.js', 'three/examples/jsm/utils/BufferGeometryUtils.js'];
export default { ...base, root: new URL('..', import.meta.url).pathname.replaceAll('%20', ' '), cacheDir: 'node_modules/.vite-player', server: { ...base.server, port: 5190, hmr: false, watch: { ignored: ['**/shots/**', '**/docs/**', '**/assets-src/**'] } }, optimizeDeps: { include: deps }, plugins: [] };
