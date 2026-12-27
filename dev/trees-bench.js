// In-page cost experiments for the trees. shot.mjs --bench --eval "import('/dev/trees-bench.js').then(m=>m.run('ab'))"
import * as THREE from 'three/webgpu'; import { vec3, vec4, varying, positionWorld } from 'three/tsl'; import * as G from '../src/flora/treegpu.js';
const c = () => __mw.ctx, sleep = (t) => new Promise((r) => setTimeout(r, t));
export async function time(n = 30) { const s = c().stats; let w = s.frames + 10; while (s.frames < w) await sleep(2); const f = s.frames, t = performance.now(); while (s.frames < f + n) await sleep(1); return (performance.now() - t) / (s.frames - f); }
const hide = (l) => { l.forEach((o) => { o.__v = o.visible; Object.defineProperty(o, 'visible', { configurable: true, get: () => false, set() {} }); }); return () => l.forEach((o) => { delete o.visible; o.visible = o.__v; }); };
const newV = (p) => ({ n: varying(vec3(0), p + 'N'), c: varying(vec3(0), p + 'C'), l: varying(vec4(0), p + 'L'), t: varying(vec4(0), p + 'T'), k: varying(vec3(0), p + 'K') });
export async function run(what = '') {
  const T = c().modules.trees, M = T.meshes, by = (n) => M.filter((m) => m.name.startsWith(n)), out = [], leaf = by('Tree leaves'), add = async (k, f) => { const undo = await f(); await sleep(250); const m = await time(); undo?.(); out.push([k, +m.toFixed(2)]); };
  await sleep(500); await add('all', () => {});
  await add('-leaves', () => hide(leaf)); await add('-bark', () => hide(by('Tree bark').slice(0, 1))); await add('-cards', () => hide(by('Tree cards'))); await add('-cards near', () => hide(by('Tree cards near'))); await add('-cards low', () => hide(by('Tree cards low'))); await add('-main', () => hide([...leaf, ...by('Tree bark').slice(0, 1), ...by('Tree cards')]));
  await add('-shadows', () => { const S = c().shadow, e = S.every.slice(); S.every = [1e9, 1e9, 1e9]; return () => { S.every = e; }; });
  await add('-shadows -main', () => { const S = c().shadow, e = S.every.slice(); S.every = [1e9, 1e9, 1e9]; const h = hide([...leaf, ...by('Tree bark').slice(0, 1), ...by('Tree cards')]); return () => { S.every = e; h(); }; });
  if (what.includes('a')) { const old = leaf.map((m) => m.material);
    await add('basic frag', () => { leaf.forEach((m, k) => { const V = newV('x' + k), b = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); b.positionNode = T.lib.leafVertex(k, false, V); b.colorNode = V.c.mul(V.l.x).add(V.n.mul(.01)).add(V.t.xyz.mul(.001)).add(V.k.mul(.001)); m.material = b; }); return () => leaf.forEach((m, k) => { m.material = old[k]; }); });
    await add('basic frag, no fog', () => { leaf.forEach((m, k) => { const V = newV('y' + k), b = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); b.fog = false; b.positionNode = T.lib.leafVertex(k, false, V); b.colorNode = V.c.mul(V.l.x).add(V.n.mul(.01)).add(V.t.xyz.mul(.001)).add(V.k.mul(.001)); m.material = b; }); return () => leaf.forEach((m, k) => { m.material = old[k]; }); });
    await add('few varyings', () => { leaf.forEach((m, k) => { const b = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); b.fog = false; b.positionNode = T.lib.leafVertex(k, true); b.colorNode = vec3(.05, .1, .02); m.material = b; }); return () => leaf.forEach((m, k) => { m.material = old[k]; }); }); }
  if (what.includes('b')) { const { treeU } = await import('../src/flora/treegpu.js'), old = leaf.map((m) => m.material), swap = (f) => () => { leaf.forEach((m, k) => { m.material = f(m, k); }); return () => leaf.forEach((m, k) => { m.material = old[k]; m.receiveShadow = k === 0; }); };
    await add('leaves size 0 (vertex only)', () => { treeU.size.value = 0; return () => { treeU.size.value = 1; }; });
    await add('all again', () => {});
    await add('no vertex shade', swap((m, k) => { const S = T.lib.shade; T.lib.shade = null; const q = T.lib.leafMaterial(k); T.lib.shade = S; return q; }));
    await add('fragment shade', swap((m, k) => { const S = T.lib.shade; T.lib.shade = null; const q = T.lib.leafMaterial(k); T.lib.shade = S; m.receiveShadow = true; return q; }));
    if (0) await add('basic, no light', swap((m, k) => { const V = { n: varying(vec3(0), 'z' + k + 'N'), c: varying(vec3(0), 'z' + k + 'C'), l: varying(vec4(0), 'z' + k + 'L'), k: varying(vec3(0), 'z' + k + 'K') }, b = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); return m.material; }));
    await add('bare', swap((m, k) => { const b = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); b.fog = false; b.positionNode = T.lib.leafVertex(k, true); b.colorNode = vec3(.05, .1, .02); return b; }));
    await add('px 12', async () => { T.tune.px = 12; await sleep(300); return () => { T.tune.px = 0; T.stats.px = 6; }; });
    await add('px 4', async () => { T.tune.px = 4; await sleep(300); return () => { T.tune.px = 0; T.stats.px = 6; }; }); await add('all last', () => {}); }
  const s = T.stats; return { out, tris: s.tris, kinds: leaf.map((m) => [m.n, m.tris]), bark: by('Tree bark')[0].tris, shadow: M.filter((m) => m.name.includes('shadow')).map((m) => [m.name, m.tris ?? m.geometry.instanceCount]), cards: s.cards };
}
