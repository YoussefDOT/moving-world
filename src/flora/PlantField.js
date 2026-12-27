// Flowers, ferns, crops and reeds. One compute pass picks a species for every 16 cm of land in view, culls, sorts by detail level and bends the stems; each ( species, level ) is one indirect draw.
// For a walking camera: the choice of species never depends on the distance, plants grow and sink by a fixed rank instead of blinking, and stems, petals and far flower heads are never thinner than about a pixel.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Return, storage, uniform, uniformArray, instancedArray, instanceIndex, attribute, atomicAdd, atomicStore, atomicLoad, uint, int, uvec4, ivec2, vec2, vec3, vec4, float, floor, mix, smoothstep, sin, cos, max, min, length, normalize, dot, cross, select, abs, saturate, clamp,
  packHalf2x16, unpackHalf2x16, packUnorm4x8, unpackUnorm4x8, packSnorm2x16, unpackSnorm2x16, floatBitsToUint, uintBitsToFloat, varying, cameraViewMatrix, faceDirection, positionPrevious, texture, positionView, dFdx, dFdy
} from 'three/tsl';
import { FoliageMaterial } from './foliage.js'; import { pcg2, u01, cellU, child, SHADOW_LAYER } from './GrassField.js'; import { u } from '../core/uniforms.js'; import { calmEye } from './env.js';
import { BIOMES, areaAt, weightsAt, noiseAt, grassTint, fieldColour, daisyField, saltMarsh, canopyAt, coverOf, sheen, areasAt, LAND, landAt } from './tint.js'; import { SPECIES, PLAN } from './species.js'; import { buildPlant, SPINE } from './flowers.js';

const CELL = .16, LAP = 4096 / CELL, TILE = 16, MAX_TILES = 1024;
export const LEVELS = [[0, 21], [21, 50], [50, 112], [112, 262]];             // metres; the cell doubles at every level
const NAMES = Object.keys(SPECIES), WHERE = { '': 0, path: 1, shade: 2, sun: 3, shore: 4, bed: 5, marsh: 6, salt: 7, dune: 8 }, OWN2 = ['oat', 'pinkgrass', 'heather', 'reed', 'canola', 'glasswort', 'sealavender', 'marram', 'bleached'], SAME2 = ['clover', 'hosta', 'cattail', 'moss', 'fallen'];
const RINGS_AT = [0, 15, 40, 80, 150, 250];
export const SHADOW_LAYER_MID = SHADOW_LAYER + 1;                              // seen only by the second shadow map
// colonies repeat after a whole number of tiles in 4096 m
export const colonySize = (m) => (m > .5 ? 4096 / Math.round(4096 / Math.max(1, m * 4)) / 4 : m);
const half = () => new THREE.Vector4(), pxHalf = (d) => mix(.36, .74, smoothstep(3, 24, d));      // half the least width of anything drawn, internal pixels

// Crossed diamonds per flower head: what is left of a flower at 20 m. Only tall flowers keep a stem, the grass hides the others.
function farMesh(g, reach = .055) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array, n = P.length / 3, H = Math.max(...Array.from({ length: n }, (_, i) => P[i * 3 + 1])), cl = [];
  for (let i = 0; i < n; i++) { if (N[i * 4 + 3] < 60) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let b = cl.find((c) => Math.hypot(c.x / c.n - x, (c.y / c.n - y) * .7, c.z / c.n - z) < reach); if (!b) cl.push(b = { x: 0, y: 0, z: 0, n: 0, r: 0, c: [0, 0, 0], p: [] }); b.x += x; b.y += y; b.z += z; b.n++; b.p.push(x, y, z); for (let k = 0; k < 3; k++) b.c[k] += C[i * 4 + k]; }
  cl.sort((a, b) => b.n - a.n); cl.length = Math.min(cl.length, 5); const p = [], no = [], co = [], sp = [], ix = []; let R = 0;
  for (const b of cl) {
    const x = b.x / b.n, y = b.y / b.n, z = b.z / b.n, c = b.c.map((q) => q / b.n); let rx = 0, ry = 0; for (let i = 0; i < b.p.length; i += 3) { rx = Math.max(rx, Math.hypot(b.p[i] - x, b.p[i + 2] - z)); ry = Math.max(ry, Math.abs(b.p[i + 1] - y)); } rx = Math.max(rx, .007) * .92; ry = Math.max(ry, rx * .62) * .92; R += Math.sqrt(rx * ry) / cl.length;
    const v = (dx, dy, dz, q, shade) => { const l = Math.hypot(dx, dy, dz); p.push(x + dx, y + dy, z + dz); no.push(...q.map((e) => e * 127), 127); co.push(...c.map((e) => e * shade), 220); sp.push(dx / l * 127, dy / l * 127, dz / l * 127, Math.sqrt(Math.min(1, l / SPINE)) * 127); return p.length / 3 - 1; };
    for (let q = 0; q < 2; q++) { const a = q * 1.571 + .4, dx = Math.cos(a) * rx, dz = Math.sin(a) * rx, nn = [-Math.sin(a) * .3, .92, Math.cos(a) * .3], i = v(-dx, 0, -dz, nn, 1); v(0, -ry, 0, nn, .88); v(dx, 0, dz, nn, 1); v(0, ry, 0, nn, 1); ix.push(i, i + 1, i + 2, i, i + 2, i + 3); }
    if (H > .36) { const i = p.length / 3; for (const [cx, cy, cz, c] of [[x * .12, 0, z * .12, [62, 86, 40]], [x, y, z, [86, 114, 54]]]) for (let k = 0; k < 3; k++) { const a = k * 2.0944, dx = Math.cos(a), dz = Math.sin(a), r = .0014; p.push(cx + dx * r, cy, cz + dz * r); no.push(dx * 90, 60, dz * 90, 0); co.push(...c, 190); sp.push(dx * 127, 0, dz * 127, Math.sqrt(r / SPINE) * 127); } for (let k = 0; k < 3; k++) { const q = (k + 1) % 3; ix.push(i + k, i + q, i + 3 + q, i + k, i + 3 + q, i + 3 + k); } }
  }
  const o = new THREE.BufferGeometry(), i8 = (a) => new THREE.BufferAttribute(Int8Array.from(a, (q) => Math.max(-127, Math.min(127, Math.round(q)))), 4, true); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setAttribute('normal', i8(no)); o.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(co, (q) => Math.max(0, Math.min(255, Math.round(q)))), 4, true)); o.setAttribute('spine', i8(sp)); o.setIndex(ix); return { geometry: o, H, R };
}
// Many meshes in one buffer, so that one object draws them all with one indirect call each: most of the price of a small draw is the object, not the call.
function merge(list) {
  const uniq = [...new Set(list)], names = Object.keys(uniq[0].attributes), range = new Map(); let nv = 0, ni = 0; for (const g of uniq) { range.set(g, [ni, nv]); nv += g.attributes.position.count; ni += g.index.count; }
  const o = new THREE.BufferGeometry(), index = new Uint32Array(ni); for (const n of names) { const a = uniq[0].attributes[n], T = a.array.constructor, k = a.itemSize, arr = new T(nv * k); for (const g of uniq) arr.set(g.attributes[n].array.subarray(0, g.attributes.position.count * k), range.get(g)[1] * k); o.setAttribute(n, new THREE.BufferAttribute(arr, k, a.normalized)); }
  for (const g of uniq) index.set(g.index.array, range.get(g)[0]); o.setIndex(new THREE.BufferAttribute(index, 1)); return { geometry: o, range };
}
async function loadScans(assets) {
  const b = await assets.bin('/world/plants/scans.bin'), n = new DataView(b).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), base = 4 + n, out = {};
  for (const s of list) (out[s.name] ??= []).push({ H: s.H, lods: s.lods.map((l) => {
    const g = new THREE.BufferGeometry(), q = new Int16Array(b, base + l.pos, l.v * 4), p = new Float32Array(l.v * 3); for (let i = 0; i < l.v; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = q[i * 4 + k] / 32767 * s.R;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, base + l.nor, l.v * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b, base + l.uv, l.v * 2), 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, base + l.idx, l.i), 1)); return g; }) });
  return out;
}

export class PlantField {
  static async create(o) { const scans = await loadScans(o.ctx.assets), tex = {}; await Promise.all(NAMES.filter((n) => SPECIES[n].tex).map(async (n) => { const id = SPECIES[n].tex; tex[n] = await Promise.all([o.ctx.assets.tex(id + '_a'), o.ctx.assets.tex(id + '_n')]); })); return new PlantField({ ...o, scans, tex }); }

  constructor({ env, trail, scans, tex }) {
    this.planes = uniformArray([0, 1, 2, 3].map(half), 'vec4'); this.lod = uniform(1); this.density = uniform(1); this.layers = uniform(7);
    // ---- buckets: ( species, variant, level )
    const buckets = []; let total = 0; this.species = NAMES.map((name, id) => {
      const S = SPECIES[name], vs = S.scan ? scans[S.scan] : null, nV = vs ? vs.length : S.variants ?? 1, first = buckets.length; let H = 0, headR = .05;
      for (let v = 0; v < nV; v++) {
        const seed = 7 + v * 5, g = (l) => buildPlant(S.mesh, l, seed).geometry; let lods;
        if (vs) { lods = vs[v].lods; H = Math.max(H, vs[v].H); } else { H = Math.max(H, buildPlant(S.mesh, 0, seed).H); if (OWN2.includes(S.mesh)) { lods = [g(0), g(1), g(2)]; headR = .035; } else if (SAME2.includes(S.mesh)) lods = [g(0), g(1), g(1)]; else { const f = farMesh(g(0), S.head); headR = f.R; lods = [g(0), g(1), f.geometry]; } }
        const caps = S.cap ?? (S.scan ? [1200, 6000] : [1400, 6000, 9000]); lods.forEach((geo, l) => { buckets.push({ name, id, v, l, g: geo, cap: caps[l], off: total }); total += caps[l]; });
      }
      return { name, id, S, H, headR, first, nV, nL: S.scan ? 2 : 3 };
    });
    // shadow casters: the same plants in the next simpler mesh. Close ones in the first shadow map only; tall middle ones in the second
    const casters = []; for (const [i, b] of buckets.entries()) { const S = SPECIES[b.name], nL = S.scan ? 2 : 3, tall = ['canola', 'reed', 'bracken'].includes(b.name); if (b.l === 0) casters.push({ i, g: buckets[i + 1].g, layer: SHADOW_LAYER }); if (b.name === 'canola' && b.l === 2) casters.push({ i, g: b.g, layer: SHADOW_LAYER_MID }); if (tall && b.l === 1) casters.push({ i, g: buckets[i + (nL > 2 ? 1 : 0)].g, layer: SHADOW_LAYER_MID }, { i, g: buckets[i + (nL > 2 ? 1 : 0)].g, layer: SHADOW_LAYER }); }
    this.buckets = buckets; this.total = total; const NB = buckets.length, args = new Uint32Array((NB + casters.length) * 5), draws = [...buckets.map((b, i) => ({ g: b.g, b, i, layer: 0 })), ...casters.map((c, i) => ({ g: c.g, b: buckets[c.i], i: NB + i, layer: c.layer }))];
    // one object per material and layer: everything grown from numbers shares one, each scan has its own cut-out picture
    const scanOf = (d) => (SPECIES[d.b.name].scan ? d.b.name : ''), pools = new Map(); for (const d of draws) { const k = scanOf(d); if (!pools.has(k)) pools.set(k, []); pools.get(k).push(d); } for (const l of pools.values()) l.merged = merge(l.map((d) => d.g));
    for (const l of pools.values()) for (const d of l) { const [first, base] = l.merged.range.get(d.g); args.set([d.g.index.count, 0, first, base, d.b.off], d.i * 5); }
    const argAttr = this.args = new THREE.IndirectStorageBufferAttribute(args, 1), argS = storage(argAttr, 'uint', args.length).toAtomic(), bU = uniformArray(buckets.map((b) => new THREE.Vector2(b.off, b.cap)), 'vec2'), cU = uniformArray(casters.map((c) => c.i), 'uint'), count = (i) => argS.element(i.mul(uint(5)).add(uint(1)));
    const R0 = instancedArray(total, 'uvec4'), R1 = instancedArray(total, 'uvec4'), R2 = instancedArray(total, 'uvec4');
    // ---- tables
    // one array for all numbers of a species: a compute stage may only bind 12 uniform buffers
    const table = uniformArray(this.species.flatMap((s) => { const S = s.S; return [[s.H, S.s[0], S.s[1], S.bend ?? .5], [S.d[0], S.d[1], S.d[2] ?? S.d[1], S.low ?? 0], [s.first, s.nV, s.nL, S.part ?? .7], [s.headR, S.crop ?? 0, S.wet ?? 0, S.scan ? 1 : 0]].map((v) => new THREE.Vector4(...v)); }), 'vec4'), row = (sp, k) => table.element(sp.mul(4).add(k));
    const tints = uniformArray(this.species.flatMap((s) => Array.from({ length: 5 }, (_, i) => { const t = s.S.tints ?? [[1, 1, 1]], c = t[i % t.length]; return new THREE.Vector4(c[0] / 2, c[1] / 2, c[2] / 2, t.length); })), 'vec4');
    this.plan = uniformArray(Array.from({ length: 120 }, half), 'vec4'); this.room = uniformArray(Array.from({ length: 12 }, () => 1), 'float'); this.setPlan(PLAN); const { plan, room } = this;
    this.tileData = new Int32Array(MAX_TILES * 4); this.tileAttr = new THREE.StorageBufferAttribute(this.tileData, 4); this.tileCount = 0; const tiles = storage(this.tileAttr, 'ivec4', MAX_TILES).toReadOnly(), lvU = uniformArray(LEVELS.map((l) => new THREE.Vector2(...l)), 'vec2');

    this.reset = Fn(() => { atomicStore(count(instanceIndex), uint(0)); })().compute(NB).setName('Plants reset');
    this.kernel = Fn(() => {
      const tile = tiles.element(instanceIndex.shiftRight(uint(8))).toVar(), ci = instanceIndex.bitAnd(uint(255)), lvl = tile.z.toVar(), ring = lvU.element(tile.z).toVar();
      const cell = ivec2(tile.xy).mul(TILE).add(ivec2(int(ci.bitAnd(uint(15))), int(ci.shiftRight(uint(4))))).toVar(), id = ivec2(cell).toVar();
      for (let l = LEVELS.length - 1; l >= 1; l--) If(lvl.greaterThanEqual(l), () => { id.assign(child(id, 20 + l, LAP >> l)); });
      const h1 = pcg2(cellU(id, LAP).add(uint(77777))).toVar(), xz = vec2(id).add(vec2(u01(h1.x), u01(h1.y))).mul(CELL).toVar(), d = length(xz.sub(u.eye.xz)).toVar();
      If(d.lessThan(ring.x).or(d.greaterThanEqual(ring.y)), () => { Return(); });
      const h2 = pcg2(h1.add(uint(13))).toVar(), q = vec2(u01(h2.x), u01(h2.y)).toVar(), h3 = pcg2(h2).toVar(), w = vec2(u01(h3.x), u01(h3.y)).toVar(), h4 = pcg2(h3).toVar(), z4 = vec2(u01(h4.x), u01(h4.y)).toVar();
      const y = env.height(xz).toVar(), root = vec3(xz.x, y, xz.y).toVar(), side = (i) => { const p = this.planes.element(i); return dot(p.xyz, root).add(p.w); };
      If(min(min(side(0), side(1)), min(side(2), side(3))).lessThan(-1.9), () => { Return(); });
      const mask = env.mask(xz).toVar(), pathM = env.path(xz, mask).toVar(); If(pathM.lessThan(.9), () => { Return(); });
      // One area by its weight, one species by its share in the plan, and only then the question whether this is a spot for it: two noise reads instead of twenty. Nothing here may depend on where the walker is.
      const W = weightsAt(xz).map((t) => t.toVar()), pick = q.x.mul(W[0].add(W[1]).add(W[2]).dot(vec4(1))).toVar(), biome = int(0).toVar();
      for (let b = 0; b < 12; b++) { const v = W[b >> 2]['xyzw'[b & 3]]; pick.subAssign(v); if (b < 11) If(pick.greaterThan(0), () => { biome.assign(b + 1); }); }
      const E = vec4(-1, 0, 0, 0).toVar(); for (let e = 9; e >= 0; e--) { const t = plan.element(biome.mul(10).add(e)); If(t.x.greaterThanEqual(0).and(q.y.lessThan(t.y)), () => { E.assign(t); }); }
      If(E.x.lessThan(0), () => { Return(); });
      const sp = int(E.x).toVar(), wh = E.w, sd = E.x.mul(37.7).add(float(biome).mul(5.3)).toVar(), colony = float(1).toVar(), fit = float(1).toVar(), dens = coverOf(mask.z).toVar(), wat = env.water(xz).toVar(), wet = max(wat.x, 0).toVar();
      If(E.z.greaterThan(.5), () => { colony.assign(smoothstep(.50, .63, noiseAt(xz.add(vec2(sd.mul(13.1), sd.mul(7.7))), E.z.mul(4).max(1)).r.mul(.8).add(noiseAt(xz.add(sd), 4096 / 455).g.mul(.2)))); });
      If(E.x.lessThan(.5), () => { colony.assign(daisyField(xz)); });          // daisies: the far ground whitens in the same places
      const pathNear = smoothstep(1.0, 1.6, pathM).mul(smoothstep(7, 2.2, pathM)), dry = smoothstep(.10, .02, wet), open = dens.mul(dry);
      If(wh.lessThan(.5), () => { fit.assign(pathNear.mul(.7).add(1).mul(open)); }).ElseIf(wh.lessThan(1.5), () => { fit.assign(pathNear.mul(2).add(.15).mul(open)); }).ElseIf(wh.lessThan(2.5), () => { fit.assign(smoothstep(.08, .4, mask.w).mul(.9).add(.1).mul(open)); }).ElseIf(wh.lessThan(3.5), () => { fit.assign(smoothstep(.55, .15, mask.w).mul(open)); }).ElseIf(wh.lessThan(4.5), () => {
        fit.assign(smoothstep(-.02, .08, wat.x).mul(smoothstep(.70, .46, wat.x)).mul(smoothstep(.45, .15, length(wat.zw)))); If(fit.greaterThan(.01), () => { fit.mulAssign(smoothstep(.22, .42, max(max(env.water(xz.add(vec2(5, 1))).x, env.water(xz.add(vec2(-2, 5))).x), env.water(xz.add(vec2(-3, -5))).x))); });     // a puddle or a trickle grows no reeds
      }).ElseIf(wh.greaterThan(5.5), () => { const S = saltMarsh(xz, y); fit.assign(select(wh.lessThan(6.5), S.wort, select(wh.lessThan(7.5), S.lavender, S.dune)).mul(smoothstep(.22, .06, wet)));          // the salt flat sorts its plants by height
      }).Else(() => { fit.assign(smoothstep(1.5, 1.9, mask.x.mul(16)).mul(smoothstep(15, 10, pathM)).add(.04).mul(max(dens, .8)).mul(dry)); });                // dug beds beside the garden ways
      // nothing with a root hangs on a rock face: it thins out from 36 degrees and ends at 47
      const n2 = env.normal(xz).toVar(); fit.mulAssign(smoothstep(.73, .59, length(n2)));
      const h5 = pcg2(h4).toVar(), rank = u01(h5.x).toVar(), seat = env.clear(xz).toVar(); If(u01(h5.y).greaterThanEqual(colony.mul(fit).mul(this.density).div(room.element(biome))), () => { Return(); });
      const A = row(sp, 0).toVar(), D = row(sp, 1).toVar(), B = row(sp, 2).toVar(), X = row(sp, 3).toVar(), crop = X.y.toVar();
      const size = mix(A.y, A.z, w.y).mul(mix(1, noiseAt(xz, 4096 / 132).b.mul(.7).add(.65), .5)).mul(mix(smoothstep(.7, 2.6, pathM).mul(.35).add(.65), 1, D.w)).toVar(), sward = canopyAt(xz, areaAt(xz).tip.w, pathM, mask.w);
      size.mulAssign(clamp(sward.mul(1.12).div(A.x.mul(size)), 1, 1.7)); size.mulAssign(wet.div(A.x).mul(.7).add(1));                       // a flower stands on top of its grass, a reed on top of its water
      // the walked way stays open, and nothing that reaches the eye of a seated person stands in the view from a bench
      const tallP = smoothstep(.42, .62, A.x.mul(size)).toVar(), back = mix(1, smoothstep(1.7, 3.1, pathM), tallP.mul(crop.oneMinus())).mul(mix(1, seat.y.oneMinus(), smoothstep(.72, 1.0, A.x.mul(size)).mul(crop.oneMinus()))).mul(mix(1, seat.z.oneMinus(), smoothstep(1.0, 1.25, A.x.mul(size)).mul(crop.oneMinus()))).mul(seat.x.oneMinus());
      size.mulAssign(mix(1, .62, seat.y.mul(crop)));
      // How many of them: enough to close the crop, or as many small heads as there are pixels for. A fixed rank decides which; the quarter that lives on in the next level takes over before the border.
      const dist0 = max(d, .5), H0 = A.x.mul(size), facing = dot(vec3(u.eye.x.sub(xz.x), calmEye.y.sub(y).sub(H0.mul(.8)), u.eye.z.sub(xz.y)), vec3(n2.x, 1, n2.y)).div(dist0).clamp(.03, 1), px = pxHalf(d).mul(dist0).div(u.fovScale).toVar();
      const perM2 = float(PLAN.canola[0][1]).div(float(int(1).shiftLeft(uint(lvl.mul(2))))), deep = perM2.mul(float(1.6)).mul(max(px, .044)).mul(H0.mul(.34).div(facing).add(.05));
      const need = select(crop.greaterThan(.5), this.layers.div(deep), max(px.div(X.x), 1).pow(-1.8).mul(float(int(1).shiftLeft(uint(lvl.mul(2)))))).toVar();
      const kid = child(cell.shiftRight(ivec2(1, 1)), lvl.add(int(21)), int(LAP).shiftRight(uint(lvl.add(1)))), survives = kid.x.equal(cell.x).and(kid.y.equal(cell.y)).and(D.z.greaterThan(ring.y)), overAt = (d) => smoothstep(ring.y.mul(.60), ring.y.mul(.985), d);
      const shareAt = (d) => { const o = overAt(d).toVar(); return select(survives, mix(min(need, 1), min(need.mul(4), 1), o), min(need, 1).mul(o.oneMinus())).mul(back).mul(smoothstep(D.z, D.z.mul(.74), d)); }, share = shareAt(d).toVar(), span = min(need, 1).mul(back).mul(.28).max(1e-4).toVar(), grown = saturate(share.sub(rank).div(span)).toVar(); If(grown.lessThan(.05), () => { Return(); });
      const tallAt = (g) => g.mul(g.oneMinus().mul(.6).add(1)).mul(.85).add(.15);
      // its size a frame ago, as a share of now: what grows or sinks while one walks moves too
      const grew = tallAt(saturate(shareAt(length(xz.sub(u.eyePrev.xz))).sub(rank).div(span))).div(tallAt(grown)).sub(1).mul(4).clamp(-1, .99).mul(127 / 255).add(128 / 255).toVar();
      size.mulAssign(tallAt(grown)); If(X.w.greaterThan(.5).and(grown.lessThan(.2)), () => { Return(); });
      const H = A.x.mul(size).toVar(), ps = trail.at(xz).toVar(), ps1 = trail.at(xz, true).toVar(), yaw = z4.x.mul(6.28318).toVar(), phase = z4.y.mul(6.28318).toVar(), hw = areaAt(xz).head.w;
      const own = vec2(cos(phase), sin(phase)).mul(w.x.mul(w.x).mul(.20)).toVar(), press = (s) => own.add(s.xy.mul(s.z.mul(.7).add(.75)).mul(B.w)), rest = press(ps).toVar(), rest1 = press(ps1).toVar(), tall = smoothstep(.15, .9, H).toVar(), R = H.mul(.34).add(.28).toVar(), bobK = smoothstep(60, 16, d).mul(.9).add(.1);
      const leanAt = (t, prev) => { const wv = env.wind(xz, t).toVar(), dir = wv.xy, g = wv.z.mul(hw.mul(.6).add(.4)).toVar(), bob = sin(t.mul(mix(5.2, 2.3, tall)).add(phase)).mul(g.mul(.13).add(.02)).mul(bobK); return { g, L: (prev ? rest1 : rest).add(dir.mul(g.mul(.8).add(bob)).add(vec2(dir.y.negate(), dir.x).mul(bob.mul(.7))).mul(A.w)).add(trail.body(xz, y, R, prev).mul(B.w).mul(mix(.45, 1.15, tall))) }; };
      const now = leanAt(u.time, false), L0 = now.L.toVar(), L1 = leanAt(u.timePrev, true).L.toVar();
      const dj = d.mul(w.x.sub(.5).mul(.24).add(1)).mul(this.lod).toVar(), lev = select(dj.lessThan(D.x), 0, select(dj.lessThan(D.y).or(B.z.lessThan(2.5)), 1, 2)), vr = floor(z4.x.mul(7.13).fract().mul(B.y));
      const bucket = uint(B.x.add(vr.mul(B.z)).add(float(lev))).toVar(), cap = bU.element(bucket).toVar(), slot = atomicAdd(count(bucket), uint(1)).toVar(); If(slot.greaterThanEqual(uint(cap.y)), () => { Return(); });
      const o = slot.add(uint(cap.x)).toVar(), tn = tints.element(sp.mul(5)).w, ti = floor(saturate(noiseAt(xz.add(float(sp).mul(91)), 4096 / 72).b.sub(.28).mul(1.5).mul(.55).add(z4.y.mul(7.7).fract().mul(.45))).mul(.999).mul(tn)), tint = tints.element(sp.mul(5).add(int(ti))).xyz.mul(mix(.86, 1.10, z4.y));
      const nrm = n2.div(max(.35, float(1).sub(dot(n2, n2)).max(0).sqrt())), settle = mix(max(px.div(X.x), 1).pow(-.8).oneMinus().mul(X.w.oneMinus()), smoothstep(70, 230, d), crop), base = mix(grassTint(xz).mul(4), fieldColour(xz, true).div(.72), crop).clamp(0, 1.4);
      R0.element(o).assign(uvec4(floatBitsToUint(root.x), floatBitsToUint(root.y), floatBitsToUint(root.z), packHalf2x16(vec2(size, H))));
      R1.element(o).assign(uvec4(packSnorm2x16(vec2(cos(yaw), sin(yaw))), packHalf2x16(L0), packHalf2x16(L1), packUnorm4x8(vec4(tint, now.g))));
      R2.element(o).assign(uvec4(packHalf2x16(nrm), packHalf2x16(vec2(d, settle)), packUnorm4x8(vec4(base.div(1.4), w.y)), packUnorm4x8(vec4(crop, crop.mul(smoothstep(13, 34, d)), grew, 0))));
    })().computeKernel([64]).setName('Plants place'); this.kernel.dispatchSize = [0, 1, 1];
    this.limit = Fn(() => { const c = min(atomicLoad(count(instanceIndex)), uint(bU.element(instanceIndex).y)); atomicStore(count(instanceIndex), c); })().compute(NB).setName('Plants limit');
    this.copy = Fn(() => { atomicStore(count(instanceIndex.add(uint(NB))), atomicLoad(count(cU.element(instanceIndex)))); })().compute(casters.length).setName('Plants shade');

    // ---- drawing
    const vN = varying(vec3(0), 'pN'), vC = varying(vec4(0), 'pC'), vT = varying(vec4(0), 'pT'), vH = varying(vec4(0), 'pH'), vU = varying(vec2(0), 'pU');
    const place = (scan) => Fn((builder) => {
      const a = R0.element(instanceIndex).toVar(), b = R1.element(instanceIndex).toVar(), c = R2.element(instanceIndex).toVar(), root = vec3(uintBitsToFloat(a.x), uintBitsToFloat(a.y), uintBitsToFloat(a.z)).toVar(), sh = unpackHalf2x16(a.w).toVar(), cs = unpackSnorm2x16(b.x).toVar(), ds = unpackHalf2x16(c.y).toVar(), sl = unpackHalf2x16(c.x).toVar();
      const P = attribute('position', 'vec3').toVar(), N = attribute('normal', 'vec4').toVar(), rot = (v) => vec2(v.x.mul(cs.x).sub(v.z.mul(cs.y)), v.x.mul(cs.y).add(v.z.mul(cs.x)));
      if (!scan) { const S = attribute('spine', 'vec4').toVar(), len = S.w.mul(S.w).mul(SPINE).toVar(), stem = saturate(N.w).oneMinus(), least = pxHalf(ds.x).mul(stem.mul(mix(.35, .55, smoothstep(12, 30, ds.x))).oneMinus()).mul(ds.x).div(u.fovScale).div(sh.x); P.addAssign(S.xyz.mul(select(len.greaterThan(1e-6), max(least.sub(len), len.mul(unpackUnorm4x8(c.w).y).mul(.55)), 0))); }      // thin parts grow from their own middle line; far heads of a crop stand for their neighbours too
      const xz = rot(P).mul(sh.x).toVar(), h = P.y.mul(sh.x).toVar(), nr = vec3(rot(N.xyz), 0).xzy.toVar(); nr.y.assign(N.y);
      // the stem is a circular arc; everything that grows from it turns with it
      const bent = (L) => { const len = length(L).max(1e-3).toVar(), dir = L.div(len).toVar(), s = saturate(h.div(sh.y)), th = min(len, 1.45).mul(s).mul(1.25).max(1e-3).toVar(), e = dot(xz, dir).toVar(), sn = sin(th).toVar(), co = cos(th).toVar(), run = h.mul(co.oneMinus().div(th)).add(e.mul(co)).toVar(), up = h.mul(sn.div(th)).sub(e.mul(sn)); return { p: vec3(xz.sub(dir.mul(e)).add(dir.mul(run)), up).xzy, dir, sn, co }; };
      const now = bent(unpackHalf2x16(b.y)), low = dot(sl, xz).mul(smoothstep(.0, .22, h).oneMinus()).negate(), p = root.add(now.p.toVar()).add(vec3(0, low.sub(.008), 0)).toVar();
      const ne = dot(nr.xz, now.dir).toVar(), n = vec3(nr.xz.sub(now.dir.mul(ne)).add(now.dir.mul(ne.mul(now.co).add(nr.y.mul(now.sn)))), nr.y.mul(now.co).sub(ne.mul(now.sn))).xzy;
      if (builder.needsPreviousData()) positionPrevious.assign(root.add(bent(unpackHalf2x16(b.z)).p.mul(unpackUnorm4x8(c.w).z.mul(255).sub(128).div(127).mul(.25).add(1))).add(vec3(0, low.sub(.008), 0)));
      vN.assign(n); vH.assign(vec4(h.div(sh.y), ds.x, N.w, ds.y.mul(scan ? 0 : unpackUnorm4x8(c.w).x))); vT.assign(unpackUnorm4x8(b.w));
      if (scan) { vU.assign(attribute('uv', 'vec2')); vC.assign(unpackUnorm4x8(c.z)); } else { const col = attribute('color', 'vec4'), lt = unpackUnorm4x8(c.z).xyz.mul(1.4), far = unpackUnorm4x8(c.w).toVar(), tuck = mix(1, smoothstep(.72, 1.0, h.div(sh.y)).mul(.62).add(.38), far.y),                 // heads below their neighbours stand in their shade: shadow maps show it close by, this far off
        own = col.xyz.mul(col.xyz).mul(mix(mix(vec3(1), lt, .35), vT.xyz.mul(2), saturate(N.w))).mul(tuck); vC.assign(vec4(mix(own, lt.mul(mix(.25, .72, far.x)), ds.y), col.w)); } return p;
    })();
    const eyeD = vH.y, petal = saturate(vH.z), settled = vH.w, foot = smoothstep(0, .55, vH.x).toVar(), relax = max(smoothstep(12, 50, eyeD), settled), viewN = (n) => normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
    const m = this.material = new FoliageMaterial({ side: THREE.DoubleSide }); m.wrap = .38; m.positionNode = place(false);
    m.colorNode = vC.xyz.mul(mix(mix(mix(.34, .75, relax), 1, foot), 1, settled)).mul(sheen(vT.w, float(.5))); m.aoNode = mix(mix(.35, .8, relax), 1, foot); m.thicknessNode = vC.w; m.tintThrough = mix(vec3(1.3, 1.25, .45), vec3(1.15, 1.05, .95), petal); m.glossNode = petal.oneMinus().mul(.30).mul(smoothstep(12, 4, eyeD));
    m.normalNode = viewN(normalize(mix(normalize(vN).mul(mix(faceDirection, 1, petal.mul(.55))).add(vec3(0, .22, 0)), vec3(0, 1, 0), relax.mul(.75))));
    const mats = {}; for (const s of this.species) if (s.S.scan) {
      const [a, nm] = tex[s.name], t = new FoliageMaterial({ side: THREE.DoubleSide }), s4 = texture(a, vU).bias(-.35), nx = texture(nm, vU).xy.mul(2).sub(1); t.positionNode = place(true); t.wrap = .35; t.through = .5;
      const lift = s.S.scan === 'fern' ? 1.35 : s.name === 'drytuft' ? 1.25 : 1.2; t.colorNode = s4.rgb.mul(lift).mul(mix(.45, 1, foot)).mul(mix(.82, 1.15, vC.w)); t.opacityNode = s4.a; t.alphaTest = .5; t.aoNode = mix(.4, 1, foot); t.thicknessNode = float(.8); t.glossNode = float(.35).mul(smoothstep(12, 3, eyeD));
      t.normalNode = Fn(() => { const N = viewN(normalize(vN).mul(faceDirection)).toVar(), p0 = dFdx(positionView).toVar(), p1 = dFdy(positionView).toVar(), t0 = dFdx(vU).toVar(), t1 = dFdy(vU).toVar(), a1 = cross(p1, N).toVar(), a0 = cross(N, p0).toVar(), T = a1.mul(t0.x).add(a0.mul(t1.x)).toVar(), Bt = a1.mul(t0.y).add(a0.mul(t1.y)).toVar(), k = max(dot(T, T), dot(Bt, Bt)).max(1e-12).inverseSqrt().toVar(); return normalize(N.add(T.mul(k).mul(nx.x).mul(.8)).add(Bt.mul(k).mul(nx.y.negate()).mul(.8)).add(viewN(vec3(0, .25, 0)).mul(.25))); })();
      mats[s.name] = t;
    }
    this.materials = [m, ...Object.values(mats)]; this.object = new THREE.Group(); this.object.name = 'Plants'; this.meshes = []; this.casters = []; this.groups = [];
    for (const [name, l] of pools) for (const layer of [0, SHADOW_LAYER, SHADOW_LAYER_MID]) {
      const items = l.filter((d) => d.layer === layer).map((d) => { const w = SPECIES[d.b.name].d; return { at: d.i * 20, species: d.b.id, far: w[d.b.l] * (d.b.l < w.length - 1 ? 1.15 : 1) }; }); if (!items.length) continue;
      const g = new THREE.BufferGeometry(), src = l.merged.geometry, offs = []; for (const n in src.attributes) g.setAttribute(n, src.attributes[n]); g.setIndex(src.index); g.setIndirect(argAttr, offs); const o = new THREE.Mesh(g, mats[name] ?? m); o.frustumCulled = false; o.renderOrder = 6; o.name = `Plants ${name || 'grown'}${layer ? ' shade ' + (layer - SHADOW_LAYER) : ''}`;
      if (layer) { o.castShadow = true; o.layers.set(layer); this.casters.push(o); } else { o.receiveShadow = true; this.meshes.push(o); } this.object.add(o); this.groups.push({ o, items, offs });
    }
    this.records = { R0, R1, R2 }; this.nodes = [this.reset, this.kernel, this.limit, this.copy]; this._vp = new THREE.Matrix4(); this._fr = new THREE.Frustum(); this._box = new THREE.Box3(); this._y = [0, 0]; this._w = new Float32Array(12); this._near = new Float32Array(NAMES.length);
  }
  /** plan: area -> [ species, plants per m2 inside a colony, colony size m, place ]. Stored as running shares of a 16 cm cell; room is what is left for paths and favourite spots to be denser than the plan. */
  setPlan(p) { this.grows = BIOMES.map((b) => (p[b] ?? []).map((e) => [NAMES.indexOf(e[0]), e[3] === 'shore'])); BIOMES.forEach((b, i) => { const l = p[b] ?? [], sum = l.reduce((a, e) => a + e[1] * CELL * CELL, 0), M = this.room.array[i] = Math.min(2.15, .985 / Math.max(sum, .01)); let c = 0; for (let k = 0; k < 10; k++) { const e = l[k], v = this.plan.array[i * 10 + k]; if (e) v.set(NAMES.indexOf(e[0]), c += e[1] * CELL * CELL * M, colonySize(e[2]), WHERE[e[3] ?? '']); else v.set(-1, 0, 0, 0); } }); }
  // What cannot be in sight costs nothing, not even a draw call: the nearest place where each species can stand decides which of its detail levels are drawn at all. Called twice a second.
  present(ctx, x, z, all = false) {
    const near = this._near.fill(all ? 0 : 1e9), W = this._w; if (this.only) for (let i = 0; i < near.length; i++) near[i] = this.only.has(i) ? 0 : 1e9; else if (!all) {
      let wet = 1e9; const c = LAND.cell; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) if (LAND.wet[landAt(x + i * c, z + j * c)]) wet = Math.min(wet, Math.max(0, Math.hypot(i, j) - 1.5) * c);
      for (let r = 0; r < RINGS_AT.length; r++) { const R = RINGS_AT[r], n = r ? 6 + r * 2 : 1, inner = r ? RINGS_AT[r - 1] : 0; for (let k = 0; k < n; k++) { const a = k / n * 6.283 + r; areasAt(ctx.field, x + Math.cos(a) * R, z + Math.sin(a) * R, W); for (let b = 0; b < 12; b++) if (W[b] > .01) for (const [s, shore] of this.grows[b]) near[s] = Math.min(near[s], shore ? Math.max(inner, wet) : inner); } }
    }
    for (const g of this.groups) { g.offs.length = 0; for (const t of g.items) if (near[t.species] <= t.far) g.offs.push(t.at); g.o.visible = g.offs.length > 0; } this.long = near[NAMES.indexOf('canola')] < 262;
  }
  update(camera, yRange) {
    const c = camera.position, n = this.tileData, box = this._box; let k = 0; this._vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this._fr.setFromProjectionMatrix(this._vp, camera.coordinateSystem, camera.reversedDepth);
    for (let i = 0; i < 4; i++) { const p = this._fr.planes[i]; this.planes.array[i].set(p.normal.x, p.normal.y, p.normal.z, p.constant); }
    for (let l = 0; l < LEVELS.length; l++) { const [r0, r1] = LEVELS[l], s = CELL * (1 << l) * TILE, cx = Math.floor(c.x / s), cz = Math.floor(c.z / s), m = Math.ceil(r1 / s) + 1; if (l === 3 && !this.long) continue;
      for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const x = (cx + i) * s, z = (cz + j) * s, nx = Math.max(x - c.x, 0, c.x - x - s), nz = Math.max(z - c.z, 0, c.z - z - s); if (nx * nx + nz * nz > r1 * r1) continue; const fx = Math.max(Math.abs(x - c.x), Math.abs(x + s - c.x)), fz = Math.max(Math.abs(z - c.z), Math.abs(z + s - c.z)); if (fx * fx + fz * fz < r0 * r0) continue;
        const cell = landAt(x + s * .5, z + s * .5); if (LAND.any[cell] === 0 || (l === 3 && LAND.sown[cell] === 0)) continue; const y = yRange(x, z, s, this._y); box.min.set(x - .8, y[0] - .3, z - .8); box.max.set(x + s + .8, y[1] + 2, z + s + .8); if (k < MAX_TILES && this._fr.intersectsBox(box)) { const o = 4 * k++; n[o] = cx + i; n[o + 1] = cz + j; n[o + 2] = l; n[o + 3] = 0; } } }
    this.tileCount = k; this.tileAttr.needsUpdate = true; this.kernel.dispatchSize[0] = k * 4;
  }
}
