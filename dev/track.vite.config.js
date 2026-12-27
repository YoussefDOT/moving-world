// Private dev server for the camera work: port 5195.
import base from '../vite.config.js';
const deps = ['three/webgpu', 'three/tsl', 'three/addons/geometries/ConvexGeometry.js', 'three/addons/math/Halton.js', 'three/addons/tsl/display/BloomNode.js', 'three/addons/tsl/display/GTAONode.js', 'three/addons/tsl/utils/TAAUtils.js', 'three/addons/utils/Reprojection.js', 'three/examples/jsm/utils/BufferGeometryUtils.js', '@mediapipe/tasks-vision'];
export default { ...base, root: new URL('..', import.meta.url).pathname.replaceAll('%20', ' '), cacheDir: 'node_modules/.vite-track', server: { ...base.server, port: 5195, hmr: false, watch: { ignored: ['**/shots/**', '**/docs/**', '**/assets-src/**'] } }, optimizeDeps: { include: deps }, plugins: [] };
