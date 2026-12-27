// Endless terrain: CDLOD (after F. Strugar, MIT) over a periodic 4096 m heightfield, hex-tiled ground (M. Mikkelsen, MIT), side-plane cliffs.
import { InstancedBufferGeometry, InstancedBufferAttribute, BufferAttribute, Sphere, Vector3, Vector4, Color, Mesh, MeshStandardNodeMaterial, Frustum, Matrix4, Box3 } from 'three/webgpu';
import { Fn, If, attribute, positionGeometry, positionPrevious, positionWorld, transformNormalToView, texture, uniformArray, vec2, vec3, vec4, float, int, fract, floor, mix, smoothstep, saturate, step, exp2, distance, dot, max, pow, abs, sin, cos, dFdx, dFdy, normalize, mrt, packNormalToRGB, normalView, sqrt, property, varying, ivec2, textureLoad } from 'three/tsl';
import { u } from '../core/uniforms.js'; import { L } from '../core/config.js';
import { GROUND } from '../../tools/textures/ground.js';

export const LOD = { leaf: 16, grid: 32, levels: 7, R0: 48, m0: .80, m1: .98, reach: 3400, keep: 24, max: 640 };
const range = (l) => LOD.R0 * 2 ** l, H2 = L / 2;

function geometry() {
  const G = LOD.grid, n = G + 1, pos = new Float32Array(n * n * 3), idx = new Uint16Array(G * G * 6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 3; pos[o] = i / G; pos[o + 2] = j / G; }
  let k = 0; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.set((i + j) & 1 ? [a, c, d, a, d, b] : [a, c, b, b, c, d], k); k += 6; }
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(new BufferAttribute(idx, 1));
  const node = new InstancedBufferAttribute(new Float32Array(LOD.max * 4), 4); node; g.setAttribute('node', node); g.instanceCount = 1; g.boundingSphere = new Sphere(new Vector3(), 1e7); return g;
}
function minMax(H) {
  const lv = []; let n = L / LOD.leaf, a = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let lo = 1e9, hi = -1e9; for (let b = 0; b <= 16; b += 2) for (let c = 0; c <= 16; c += 2) { const h = H(i * 16 - H2 + c, j * 16 - H2 + b); if (h < lo) lo = h; if (h > hi) hi = h; } a[(j * n + i) * 2] = lo - .5; a[(j * n + i) * 2 + 1] = hi + .5; } lv.push({ n, a });
  for (let l = 1; l < LOD.levels; l++) { const p = lv[l - 1], m = p.n / 2, o = new Float32Array(m * m * 2); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let lo = 1e9, hi = -1e9; for (let q = 0; q < 4; q++) { const k = ((j * 2 + (q >> 1)) * p.n + i * 2 + (q & 1)) * 2; lo = Math.min(lo, p.a[k]); hi = Math.max(hi, p.a[k + 1]); } o[(j * m + i) * 2] = lo; o[(j * m + i) * 2 + 1] = hi; } lv.push({ n: m, a: o }); } return lv;
}
// World tile images are addressed with unwrapped node indices, so the quadtree simply continues past every border.
class Selector {
  constructor(H) { this.mm = minMax(H); this.fr = new Frustum(); this.m = new Matrix4(); this.box = new Box3(); this.count = 0; }
  run(camera, eye, out) {
    this.out = out; this.eye = eye; this.count = 0; this.fr.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const l = LOD.levels - 1, s = LOD.leaf * 2 ** l, a = Math.floor((eye.x + H2 - LOD.reach) / s), b = Math.floor((eye.x + H2 + LOD.reach) / s), c = Math.floor((eye.z + H2 - LOD.reach) / s), d = Math.floor((eye.z + H2 + LOD.reach) / s);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) this.rec(i, j, l); return this.count;
  }
  bounds(i, j, l) { const M = this.mm[l], n = M.n, k = ((((j % n) + n) % n) * n + ((i % n) + n) % n) * 2; this.lo = M.a[k]; this.hi = M.a[k + 1]; }
  visible(x, z, s) { const e = this.eye, dx = Math.max(x - e.x, 0, e.x - x - s), dz = Math.max(z - e.z, 0, e.z - z - s); if (dx * dx + dz * dz < LOD.keep * LOD.keep) return true; this.box.min.set(x, this.lo, z); this.box.max.set(x + s, this.hi, z + s); return this.fr.intersectsBox(this.box); }
  put(x, z, s, w) { if (this.count >= LOD.max) return; const o = this.count++ * 4; this.out[o] = x; this.out[o + 1] = z; this.out[o + 2] = s; this.out[o + 3] = w; }
  rec(i, j, l) {
    const e = this.eye, s = LOD.leaf * 2 ** l, x = i * s - H2, z = j * s - H2; this.bounds(i, j, l); const lo = this.lo, hi = this.hi;
    const d = Math.hypot(Math.max(x - e.x, 0, e.x - x - s), Math.max(lo - e.y, 0, e.y - hi), Math.max(z - e.z, 0, e.z - z - s));
    if (l < LOD.levels - 1 ? d > range(l) : d > LOD.reach) return false; if (!this.visible(x, z, s)) return true;
    if (l === 0 || d > range(l - 1)) { this.put(x, z, s, l); return true; }
    for (let q = 0; q < 4; q++) { const a = i * 2 + (q & 1), b = j * 2 + (q >> 1); if (!this.rec(a, b, l - 1)) { const h = s / 2, x2 = x + (q & 1) * h, z2 = z + (q >> 1) * h; this.bounds(a, b, l - 1); if (this.visible(x2, z2, h)) this.put(x2, z2, h, l + .5); } } return true;
  }
}

const TAU = Math.PI * 2, hash2 = (p) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453));
// Three rotated, offset taps per hexagon: no visible repeat. Returns albedo + height and the matching normal xz + roughness + AO.
function hexGround(A, N, layer, st, withDetail) {
  const q = st.mul(3.4641016), sk = vec2(q.x.sub(q.y.mul(.57735027)), q.y.mul(1.15470054)), b = floor(sk), f = fract(sk), z = float(1).sub(f.x).sub(f.y), s = step(0, z.negate()), s2 = s.mul(2).sub(1);
  const w = vec3(z.negate().mul(s2), s.sub(f.y.mul(s2)), s.sub(f.x.mul(s2))), ids = [b.add(vec2(s, s)), b.add(vec2(s, s.oneMinus())), b.add(vec2(s.oneMinus(), s))], bias = exp2(u.mipBias), dx = dFdx(st).mul(bias).toVar(), dy = dFdy(st).mul(bias).toVar();
  const taps = ids.map((id) => { const a = abs(id.x.mul(id.y)).add(abs(id.x.add(id.y))).add(Math.PI).mod(TAU), an = a.greaterThan(Math.PI).select(a.sub(TAU), a), c = cos(an).toVar(), n = sin(an).toVar(), rot = (p) => vec2(p.x.mul(c).add(p.y.mul(n)), p.y.mul(c).sub(p.x.mul(n)));
    const cen = vec2(id.x.add(id.y.mul(.5)), id.y.mul(.8660254)).div(3.4641016), uv = rot(st.sub(cen)).add(cen).add(hash2(id)).toVar(), gx = rot(dx).toVar(), gy = rot(dy).toVar();
    const alb = texture(A, uv).depth(layer).grad(gx, gy).toVar(); if (!withDetail) return { alb };
    const t = texture(N, uv).depth(layer).grad(gx, gy).xy.mul(2).sub(1), nr = vec2(t.x, t.y.negate()); return { alb, nor: vec2(nr.x.mul(c).sub(nr.y.mul(n)), nr.x.mul(n).add(nr.y.mul(c))).toVar() }; });
  const Y = vec3(.299, .587, .114), D = mix(vec3(1), vec3(dot(taps[0].alb.rgb, Y), dot(taps[1].alb.rgb, Y), dot(taps[2].alb.rgb, Y)).mul(4), .6), W0 = max(D, .02).mul(pow(max(w, vec3(1e-4)), vec3(7))).toVar(), W = W0.div(W0.x.add(W0.y).add(W0.z)).toVar();
  const sum = (k) => taps[0][k].mul(W.x).add(taps[1][k].mul(W.y)).add(taps[2][k].mul(W.z)); return withDetail ? { alb: sum('alb').toVar(), nor: sum('nor').toVar() } : { alb: sum('alb').toVar() };
}
const heightBlend = (hA, hB, t, depth = .12) => { const a = hA.add(t.oneMinus()), b = hB.add(t), m = max(a, b).sub(depth), wa = max(a.sub(m), 0), wb = max(b.sub(m), 0); return wb.div(wa.add(wb).add(1e-5)); };

// Mean roughness per ground scan; height adds the rest (hollows rougher, polished tops smoother)
const ROUGH = { forrest_ground_01: .93, withered_grass: .95, forest_leaves_02: .92, leaves_forest_ground: .88, forrest_ground_03: .95, rocky_trail: .9, gravel_floor: .92, ganges_river_pebbles: .78, mossy_rock: .86, rock_face_03: .84, mud_forest: .82, sand_03: .94, snow_02: .7, mossy_cobblestone: .8, grassy_cobblestone: .82, rock_boulder_dry: .84 };
// Lit ground colour per area (report 03, section 6), as multipliers around the scan's own colour.
const TINT = { down: '#626c40', lawn: '#5c6a3a', stair: '#7d8474', cloud: '#7d6037', amber: '#6c5534', canola: '#4a3a1c', hearth: '#6f5220', lake: '#4b4730', bone: '#a3a39c', lily: '#32342c', hollow: '#5a5836', grey: '#40403e' };

export async function create(ctx) {
  const { maps, field, assets, scene, camera } = ctx, names = GROUND, id = (n) => names.indexOf(n), CLIFF = id('rock_face_03'), PATH = id('rocky_trail'), FARROCK = id('aerial_rocks_02');
  const roughOf = uniformArray(names.map((n) => ROUGH[n] ?? .9), 'float');
  const [A, N, tintMod] = await Promise.all([assets.array(names.map((n) => n + '_a')), assets.array(names.map((n) => n + '_n')), import.meta.glob('../flora/tint.js')['../flora/tint.js']?.().catch(() => null)]), waterMod = await import.meta.glob('../water/index.js')['../water/index.js']?.().catch(() => null);
  const mat = new (tintMod?.GroundMaterial ?? MeshStandardNodeMaterial)({ metalness: 0 }), geo = geometry(), sel = new Selector((x, z) => field.height(x, z));
  const holes = uniformArray(Array.from({ length: 8 }, () => new Vector4(0, 0, 0, 0)), 'vec4'); ctx.terrainHoles = holes;            // x, z, radius, floor y (above it the ground is cut)

  mat.positionNode = Fn(() => {
    const n = attribute('node', 'vec4'), lvl = floor(n.w), m = fract(n.w).greaterThan(.25).select(float(2), float(1)), g = floor(positionGeometry.xz.mul(LOD.grid).add(.25).div(m)).mul(m).toVar();
    const wp = n.xy.add(g.div(LOD.grid).mul(n.z)).toVar(), d = distance(vec3(wp.x, maps.heightAt(wp), wp.y), u.eye);
    const k = saturate(d.div(exp2(lvl).mul(LOD.R0)).sub(LOD.m0).div(LOD.m1 - LOD.m0)).mul(step(lvl, LOD.levels - 1.5));
    wp.subAssign(fract(g.div(m).mul(.5)).mul(2).mul(m).div(LOD.grid).mul(n.z).mul(k)); const p = vec3(wp.x, maps.heightAt(wp), wp.y).toVar(); positionPrevious.assign(p); return p;
  })();

  const xz = positionWorld.xz.toVar(), n4 = maps.normalAt(xz).toVar(), Nw = n4.xyz.toVar(), dist = distance(positionWorld, u.eye).toVar(), noise = (s) => texture(maps.noise, xz.div(s));
  const jit = noise(1.7).rg.sub(.5).add(noise(7.3).ba.sub(.5).mul(1.6)), ctl = textureLoad(maps.control, ivec2(floor(xz.add(jit.mul(1.5)).add(L / 2).div(2))).bitAnd(ivec2(L / 2 - 1))).toVar(), L0 = int(ctl.r.mul(255).add(.5)).toVar(), L1 = int(ctl.g.mul(255).add(.5)).toVar(), msk = maps.maskAt(xz).toVar();
  const macro = noise(311).r.mul(.5).add(noise(83).g.mul(.3)).add(noise(23).b.mul(.2)).toVar(), pathRaw = msk.r.mul(16).toVar(), pathD = pathRaw.add(noise(2.9).r.sub(.5).mul(.38)).add(noise(.81).g.sub(.5).mul(.42)).add(noise(.27).b.sub(.5).mul(.16)).toVar(), film = waterMod?.filmNodes?.(ctx, { xz }), wet = (film ? max(max(msk.g, u.wetness), film.wet) : max(msk.g, u.wetness)).toVar();   // film: puddles and wet footprints
  const mean = (l) => texture(A, vec2(.5)).depth(l).level(12);
  const alb = vec3(0).toVar(), hgt = float(.5).toVar(), nor = vec2(0).toVar(), ra = vec2(.92, 1).toVar();
  const gx = dFdx(xz).mul(exp2(u.mipBias)).toVar(), gz = dFdy(xz).mul(exp2(u.mipBias)).toVar(), tapG = (t, l, tile, off = 0) => texture(t, xz.div(tile).add(off)).depth(l).grad(gx.div(tile), gz.div(tile));
  const body = Fn(() => {
    const far = mix(mean(L0), mean(L1), ctl.b).toVar(); alb.assign(far.rgb); hgt.assign(.5);
    If(dist.lessThan(115), () => {
      const a = hexGround(A, N, L0, xz.div(2.4), true), c = a.alb.toVar(), nn = a.nor.toVar(), rough = roughOf.element(L0).toVar();
      If(ctl.b.greaterThan(.03), () => { const bA = tapG(A, L1, 3.1, .37).toVar(), t = heightBlend(c.a, bA.a, ctl.b).toVar(), bN = tapG(N, L1, 3.1, .37).xy.mul(2).sub(1); c.assign(mix(c, bA, t)); nn.assign(mix(nn, vec2(bN.x, bN.y.negate()), t)); rough.assign(mix(rough, roughOf.element(L1), t)); });
      const onPath = smoothstep(1.02, .74, pathD).mul(ctl.r.mul(255).greaterThan(12.5).select(float(0), float(1))).toVar();                       // built paths keep their own paving
      If(onPath.greaterThan(.01), () => { const pA = tapG(A, int(PATH), 2.05).toVar(), pN = tapG(N, int(PATH), 2.05).xy.mul(2).sub(1), pt = heightBlend(c.a, pA.a, onPath, .2).toVar(); // beaten earth: a pale worn line in the middle, damp dark shoulders, patches that differ every few steps
        const wear = smoothstep(.95, .15, pathRaw.add(noise(5.3).a.sub(.5).mul(smoothstep(45, 10, dist).mul(.55).add(.15)))), tone = mix(float(.66), float(1.10), wear).mul(mix(noise(6.7).r.mul(.34).add(.83).mul(noise(1.13).b.mul(.35).add(.82)), float(1), smoothstep(10, 45, dist)));
        pA.assign(vec4(pA.rgb.mul(tone).mul(mix(vec3(.86, .92, .86), vec3(1.03, 1, .95), wear)), pA.a));
        c.assign(mix(c, pA, pt)); nn.assign(mix(nn, vec2(pN.x, pN.y.negate()), pt)); });
      const k = smoothstep(28, 115, dist).toVar(), rr = vec2(rough.sub(c.a.sub(.5).mul(.16)), smoothstep(.0, .42, c.a).mul(.45).add(.55));
      alb.assign(mix(c.rgb, far.rgb, k)); hgt.assign(mix(c.a, .5, k)); nor.assign(nn.mul(k.oneMinus())); ra.assign(mix(rr, vec2(.92, 1), k));
    }).Else(() => { alb.assign(mix(far.rgb, mean(int(PATH)).rgb.mul(noise(23).a.mul(.2).add(.9)), smoothstep(1.7, .8, pathD).mul(.8))); });
    return alb;
  });
  // Everything is computed once inside the colour function; roughness, AO and normal read the results through private properties.
  const pRough = property('float', 'terRough'), pAO = property('float', 'terAO'), pN = property('vec3', 'terNormal'), areaTint = varying(texture(maps.tint, positionWorld.xz.add(L / 2 + 4).div(L)).level(0).rgb);
  const fields = tintMod ? new Map([tintMod.T.tip, tintMod.T.form, tintMod.T.cover, tintMod.T.head].map((t) => [t, varying(texture(t, positionWorld.xz.div(L).add(.5)).level(0))])) : null;
  mat.colorNode = Fn(() => {
    const base = body().toVar(), an = abs(Nw.xz).add(1e-3).toVar(), sum = an.x.add(an.y).toVar(), steep = smoothstep(.12, .30, Nw.y.oneMinus().add(macro.sub(.5).mul(.12)).add(noise(5.1).g.sub(.5).mul(.07))).toVar();
    const cliff = float(0).toVar(), rock = vec3(.12).toVar(), rkN = vec2(0).toVar(), P = positionWorld, dX = dFdx(P).mul(exp2(u.mipBias)).toVar(), dY = dFdy(P).mul(exp2(u.mipBias)).toVar();
    If(steep.greaterThan(.004), () => {                                      // flat ground never pays for rock
      const side = (t, l, tile) => texture(t, P.zy.div(tile)).depth(l).grad(dX.zy.div(tile), dY.zy.div(tile)).mul(an.x).add(texture(t, P.xy.div(tile)).depth(l).grad(dX.xy.div(tile), dY.xy.div(tile)).mul(an.y)).div(sum);
      const big = side(A, int(FARROCK), 47).rgb.toVar(), rk = vec4(mean(int(CLIFF)).rgb, .5).toVar();
      If(dist.lessThan(420), () => { const near = side(A, int(CLIFF), 4.6).toVar(); rk.assign(mix(near, rk, smoothstep(90, 420, dist))); });
      If(dist.lessThan(160), () => { rkN.assign(side(N, int(CLIFF), 4.6).xy.mul(2).sub(1)); });
      cliff.assign(heightBlend(hgt, rk.a, steep, .18)); rock.assign(rk.rgb.mul(big.div(.16).mul(.65).add(.35)));
      const lum = dot(rock, vec3(.3, .55, .15)); rock.assign(mix(vec3(lum).mul(mix(vec3(.98, 1, 1.01), areaTint.div(dot(areaTint, vec3(.3, .55, .15))), .45)), rock, .28));   // the scan is orange: grey it, then let the area lend its warmth
      rock.mulAssign(P.y.mul(.55).add(noise(41).r.mul(5)).sin().mul(.5).add(.5).mul(smoothstep(60, 260, dist)).mul(.22).oneMinus());   // faint strata far away
    });
    const canopy = msk.a, col = mix(base.mul(areaTint), rock, cliff).mul(macro.mul(.75).add(.62)).toVar();
    col.assign(mix(col, col.mul(vec3(.30, .38, .22)).add(vec3(.004, .009, .003)), canopy.mul(smoothstep(500, 1500, dist)).mul(cliff.oneMinus())));   // forests read as forests beyond the drawn trees
    if (tintMod?.groundUnderGrass) col.assign(tintMod.withFields(fields, () => tintMod.groundUnderGrass(ctx, { xz, color: col, density: msk.b, dist, cliff, pathDist: pathD })));
    col.mulAssign(mix(float(1), mix(float(.46), float(.70), cliff), wet));
    pRough.assign(mix(mix(ra.x, float(.82), cliff), float(.16), smoothstep(.55, 1, wet).mul(.9).mul(smoothstep(240, 50, dist)).mul(smoothstep(.08, 0, varying(texture(maps.hydro, positionWorld.xz.add(L / 2 + 1).div(L)).level(0).x))))); pAO.assign(n4.w.mul(mix(ra.y, 1, .35)));
    const detail = mix(nor.mul(1.05), vec2(0), cliff), side3 = vec3(rkN.x.mul(an.y).div(sum), rkN.y.negate().mul(.6), rkN.x.negate().mul(an.x).div(sum)).mul(cliff).mul(smoothstep(160, 30, dist)).mul(1.1);
    pN.assign(normalize(Nw.add(vec3(detail.x, 0, detail.y)).add(side3)));
    return col;
  })();
  mat.roughnessNode = pRough; mat.aoNode = pAO; mat.normalNode = transformNormalToView(pN);
  mat.maskNode = Fn(() => { let keep = float(1); for (let i = 0; i < 4; i++) { const h = holes.element(i); keep = keep.mul(distance(xz, h.xy).lessThan(h.z).and(positionWorld.y.greaterThan(h.w)).select(float(0), float(1))); } return keep.greaterThan(.5); })();

  const mesh = new Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'terrain';   // hills shade the world through the sky module's baked skyline, which is right at every distance; a million triangles per shadow level bought nothing
  mesh.renderOrder = 10; scene.add(mesh);
  const node = geo.attributes.node, select = () => { geo.instanceCount = Math.max(1, sel.run(camera, u.eye.value, node.array)); node.clearUpdateRanges(); node.addUpdateRange(0, geo.instanceCount * 4); node.needsUpdate = true; };
  select(); return { name: 'terrain', mesh, material: mat, update: select, debug: { get nodes() { return geo.instanceCount; } } };
}
export { TINT };
