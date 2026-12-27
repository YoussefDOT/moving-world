// Packs scanned plants (assets-src/ph/<id>, CC0 Poly Haven) into public/world/plants/scans.bin: header JSON + int16 positions, int8 normals, uint16 uvs, uint16 indices, two detail levels each.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { MeshoptSimplifier as S } from '../../node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js';
// [ name, id, node regex, scale, tris near, tris mid ]
const LIST = [
  ['celandine', 'celandine_01', /_a_LOD0/, 1.25, 622, 150], ['celandine', 'celandine_01', /_b_LOD0/, 1.25, 599, 150],
  ['fern', 'fern_02', /_b$/, 1.35, 2384, 420], ['fern', 'fern_02', /_a$/, 1.5, 784, 260],
  ['dandelion', 'dandelion_01', /_c_LOD0/, 1.5, 1700, 200],
  ['periwinkle', 'periwinkle_plant', /_06_LOD0/, 1.5, 1478, 260], ['periwinkle', 'periwinkle_plant', /_05_LOD0/, 1.4, 1700, 300],
  ['nettle', 'nettle_plant', /tall_a/, 3.4, 2400, 420],
  ['empodium', 'flower_empodium', /_a_LOD0/, 1.2, 758, 180], ['empodium', 'flower_empodium', /_d_LOD0/, 1.2, 360, 120],
  ['weed', 'weed_plant_02', /_c_LOD0/, 1.7, 1200, 200],
  ['shrub', 'shrub_02', /_a$/, 1, 5200, 900], ['shrub', 'shrub_02', /_b$/, 1.1, 4200, 800],
  ['drytuft', 'grass_medium_02', /_e$/, 1.3, 1664, 300], ['drytuft', 'grass_medium_02', /_c$/, 1.5, 1215, 260],
  ['tuft', 'grass_medium_01', /mid_a/, 1.5, 1500, 260], ['tuft', 'grass_medium_01', /tall_a/, 1.4, 290, 120],
];
await S.ready; const out = [], parts = []; let off = 0;
const push = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length & 3)) & 3; parts.push(b, Buffer.alloc(pad)); const o = off; off += b.length + pad; return o; };
const q3 = (q, v) => { const [x, y, z, w] = q, [a, b, c] = v, tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a); return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx]; };
// leaves are separate shells: keep whole shells, largest first, until the budget is met, then grow what is left
function thin(idx, pos, n, target) {
  const parent = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; }, weld = new Map();
  for (let i = 0; i < n; i++) { const k = `${pos[i * 3].toFixed(5)},${pos[i * 3 + 1].toFixed(5)},${pos[i * 3 + 2].toFixed(5)}`; if (weld.has(k)) parent[find(i)] = find(weld.get(k)); else weld.set(k, i); }
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); parent[find(idx[i + 1])] = a; parent[find(idx[i + 2])] = a; }
  const sh = new Map(); for (let i = 0; i < idx.length; i += 3) { const k = find(idx[i]); if (!sh.has(k)) sh.set(k, []); sh.get(k).push(idx[i], idx[i + 1], idx[i + 2]); } return [...sh.values()];
}
for (const [name, id, re, scale, t0, t1] of LIST) {
  const d = `assets-src/ph/${id}/`, f = readdirSync(d).filter((x) => x.endsWith('.gltf') && !x.startsWith('.'))[0], g = JSON.parse(readFileSync(d + f)), bin = readFileSync(d + g.buffers[0].uri), node = g.nodes.find((n) => n.mesh != null && re.test(n.name));
  const get = (i) => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], c = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType], st = v.byteStride ?? c * T.BYTES_PER_ELEMENT, o = new T(a.count * c); for (let k = 0; k < a.count; k++) for (let e = 0; e < c; e++) { const p = (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + k * st + e * T.BYTES_PER_ELEMENT; o[k * c + e] = T === Float32Array ? bin.readFloatLE(p) : T === Uint32Array ? bin.readUInt32LE(p) : bin.readUInt16LE(p); } return o; };
  const p = g.meshes[node.mesh].primitives[0], P = get(p.attributes.POSITION), N = get(p.attributes.NORMAL), U = get(p.attributes.TEXCOORD_0), I = Uint32Array.from(get(p.indices)), n = P.length / 3, q = node.rotation ?? [0, 0, 0, 1], s = node.scale ?? [1, 1, 1];
  let cx = 0, cz = 0, cw = 0, lo = 1e9; for (let i = 0; i < n; i++) { const v = q3(q, [P[i * 3] * s[0], P[i * 3 + 1] * s[1], P[i * 3 + 2] * s[2]]), m = q3(q, [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]); for (let k = 0; k < 3; k++) { P[i * 3 + k] = v[k] * scale; N[i * 3 + k] = m[k]; } lo = Math.min(lo, P[i * 3 + 1]); }
  let H = 0; for (let i = 0; i < n; i++) H = Math.max(H, P[i * 3 + 1]); for (let i = 0; i < n; i++) { const w = P[i * 3 + 1] < lo + (H - lo) * .12 ? 1 : 0; cx += P[i * 3] * w; cz += P[i * 3 + 2] * w; cw += w; } cx /= cw; cz /= cw; for (let i = 0; i < n; i++) { P[i * 3] -= cx; P[i * 3 + 2] -= cz; }
  let R = 0; for (let i = 0; i < n * 3; i++) R = Math.max(R, Math.abs(P[i]));
  const lods = [t0, t1].map((t, l) => {
    let ix = I; const pos = Float32Array.from(P); if (I.length / 3 > t * 1.05) { const mode = l === 0 ? [] : ['Permissive']; let r; try { r = S.simplify(I, P, 3, t * 3, l ? .08 : .03, mode)[0]; } catch { r = S.simplify(I, P, 3, t * 3, l ? .08 : .03)[0]; } ix = r;
      if (ix.length / 3 > t * 1.4) { // too many loose shells: drop the smallest ones, swell the rest around their own middle
        const sh = thin(ix, P, n, t).map((a) => { let A = 0; const c = [0, 0, 0]; for (let i = 0; i < a.length; i += 3) { const v = (k) => [P[a[i + k] * 3], P[a[i + k] * 3 + 1], P[a[i + k] * 3 + 2]], [x, y, z] = [v(0), v(1), v(2)], e = y.map((q, k) => q - x[k]), f = z.map((q, k) => q - x[k]); A += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2; for (let k = 0; k < 3; k++) c[k] += (x[k] + y[k] + z[k]) / 3; } return { a, A, c: c.map((q) => q / (a.length / 3)) }; }).sort((a, b) => b.A - a.A);
        const total = sh.reduce((q, b) => q + b.A, 0); let cnt = 0, area = 0; const keep = []; for (const b of sh) { if (cnt + b.a.length / 3 > t * 1.15 && keep.length) continue; keep.push(b); cnt += b.a.length / 3; area += b.A; }
        const k = Math.min(1.7, Math.sqrt(total / area)); const done = new Set(); for (const b of keep) for (const i of b.a) if (!done.has(i)) { done.add(i); for (let e = 0; e < 3; e++) pos[i * 3 + e] = b.c[e] + (P[i * 3 + e] - b.c[e]) * k; } ix = Uint32Array.from(keep.flatMap((b) => b.a)); } }
    const map = new Map(), order = []; const J = Uint16Array.from(ix, (i) => { if (!map.has(i)) { map.set(i, order.length); order.push(i); } return map.get(i); }), m = order.length;
    const a = new Int16Array(m * 4), b = new Int8Array(m * 4), c = new Float32Array(m * 2); order.forEach((i, k) => { for (let e = 0; e < 3; e++) { a[k * 4 + e] = Math.max(-32767, Math.min(32767, Math.round(pos[i * 3 + e] / (R * 1.4) * 32767))); b[k * 4 + e] = Math.round(N[i * 3 + e] * 127); } c[k * 2] = U[i * 2]; c[k * 2 + 1] = U[i * 2 + 1]; });
    return { v: m, i: J.length, pos: push(a), nor: push(b), uv: push(c), idx: push(J) };
  });
  out.push({ name, id, H, R: R * 1.4, lods }); console.log(name.padEnd(11), id, node.name, 'H', H.toFixed(2), lods.map((l) => `${l.i / 3} tris ${l.v} v`).join(' | '));
}
let head = Buffer.from(JSON.stringify(out)); head = Buffer.concat([head, Buffer.alloc((4 - (head.length & 3)) & 3, 32)]); const len = Buffer.alloc(4); len.writeUInt32LE(head.length);
mkdirSync('public/world/plants', { recursive: true }); writeFileSync('public/world/plants/scans.bin', Buffer.concat([len, head, ...parts])); console.log('scans.bin', ((off + head.length) / 1024).toFixed(0), 'KB');
