// kit-stone.js - one material and one level-of-detail manager for everything built of stone and old timber.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshStandardNodeMaterial, Sphere, Vector3 } from 'three/webgpu';
import { Fn, attribute, cross, dFdx, dFdy, dot, float, fwidth, int, inverseSqrt, max, min, mix, normalView, normalWorld, normalize, positionView, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, clamp as tclamp } from 'three/tsl';
import { L } from '../core/config.js';
import { LiteWriter, Recorder, Writer, clamp } from './stone-geo.js';
export * from './stone-geo.js';

export const TEX = ['rock_boulder_dry', 'rock_face_03', 'dark_rock_02', 'mossy_rock', 'forrest_ground_01', 'weathered_brown_planks', 'pine_bark', 'rusty_metal_04'];

// normal map without stored tangents: cotangent frame from screen derivatives (after C. Schueler). t = normal xy, OpenGL, uv with v down
export const bump = Fn(([t, st]) => {
  const N = normalize(normalView).toVar(), a = dFdx(positionView), b = dFdy(positionView), ua = dFdx(st), ub = dFdy(st), p = cross(b, N).toVar(), q = cross(N, a).toVar();
  const T = p.mul(ua.x).add(q.mul(ub.x)).toVar(), Bt = p.mul(ua.y).add(q.mul(ub.y)).toVar(), k = inverseSqrt(max(max(dot(T, T), dot(Bt, Bt)), 1e-12));
  return normalize(T.mul(t.x.mul(k)).add(Bt.mul(t.y.negate().mul(k))).add(N));
});
const LUMA = vec3(.2126, .7152, .0722);

// old stone and timber. inputs: st (uv node), sa (tone, moss, joint, lichen), sb (layer, damp, hue, sky)
export function dressStone(m, { A, N, R, u, noise = null, st, sa, sb, near = null, nz = normalize(normalWorld).y }) {
  const bias = u.mipBias, lf = sb.x.mul(255).add(.5).toVar(), layer = int(lf).toVar(), at = (T, p, l) => texture(T, p).depth(l).bias(bias), a = at(A, st, layer).toVar(), nt = at(N, st, layer).xy.mul(2).sub(1).toVar(), ra = at(R, st, layer).xy.toVar();
  // far off a stone is smaller than a pixel: its own shade must melt into the wall, or it sparkles on every step
  const mild = near ? mix(sa.x, float(.47), smoothstep(55, 170, positionWorld.sub(u.eye).length()).mul(.75)) : sa.x;
  // broad weather on top: patches as wide as a room and long runs of rain down the walls. Tied to the place, not to the stone, so a building keeps its face from one step away to the other side of the valley
  const P = positionWorld, wall = float(1).sub(max(nz, 0)), broad = noise ? texture(noise, vec2(P.x.add(P.z), P.y.add(P.x.sub(P.z).mul(.5))).div(64)).level(0).r.sub(.5).mul(.44).add(texture(noise, vec2(P.x.sub(P.z).add(P.y.mul(.06)).div(16), P.y.div(128))).level(0).g.sub(.52).mul(.52).mul(wall)) : float(0), own = mild.add(broad.mul(smoothstep(4.9, 5.1, sb.x.mul(255).add(.5)).oneMinus())), damp = max(sb.y, u.wetness).toVar(), wood = smoothstep(4.9, 5.1, lf).toVar(), tone = mix(float(.60), float(1.36), own).toVar(), hue = sb.z.sub(.5).mul(2), h = a.a, lum = dot(a.rgb, LUMA).toVar();
  // timber with a hue near 0 is driftwood: bleached to silver by sun and salt
  // old limestone: calm the scan's colour, then give each stone its own value and warmth
  const stone = mix(vec3(lum), a.rgb, .60).mul(vec3(.90, .885, .82)), woodC = mix(mix(vec3(lum).mul(vec3(1.16, 1.05, .92)), a.rgb, .40).mul(1.3), vec3(lum).mul(1.30).add(.004).mul(vec3(2.10, 1.99, 1.80)), smoothstep(.22, .08, sb.z)), base = mix(stone, woodC, wood).mul(tone).mul(vec3(1).add(vec3(.10, .015, -.12).mul(hue))).toVar();
  // lichen: the photographed crust of the mossy rock scan, only where the stone is weathered
  const st2 = st.mul(1.31).add(.37), lt = at(A, st2, int(3)).toVar(), lk = smoothstep(.40, .66, sa.w.add(lt.a.sub(.5).mul(.35)).add(h.sub(.5).mul(.2))).mul(wood.oneMinus()).mul(.85).toVar(), ln = at(N, st2, int(3)).xy.mul(2).sub(1);
  const c1 = mix(base, mix(lt.rgb, vec3(dot(lt.rgb, vec3(.333))), .4).mul(1.5).mul(tone), lk);
  // moss: upward faces, joints and the wet foot. Grows out of the low parts of the stone
  const st3 = st.mul(2.7), mt = at(A, st3, int(4)).toVar(), mn = at(N, st3, int(4)).xy.mul(2).sub(1).mul(1.4), mk = smoothstep(.45, .62, sa.y.add(nz.mul(.10)).add(h.oneMinus().sub(.5).mul(.24)).add(mt.a.sub(.5).mul(.20)).add(sa.z.oneMinus().mul(.08))).toVar();
  const moss = mix(vec3(.036, .050, .017), vec3(.135, .165, .034), smoothstep(.03, .30, dot(mt.rgb, vec3(.3, .6, .1)))).mul(mix(.75, 1.2, sb.z)), c2 = mix(c1, moss, mk);
  let jointV = sa.z;
  if (near) { // the core: close to the walker it is the dark filling behind the real stones; further off it draws the joints itself, as wide as they are and never thinner than a pixel can hold
    const sc = attribute('sc', 'vec4'), hs = sc.zw.mul(2.55), at = sc.xy.mul(2).sub(1).mul(hs).toVar(), q = hs.sub(at.abs()), w = fwidth(at).max(1e-4).toVar(), jw = float(.013), l = smoothstep(w.mul(.75).add(jw), jw.sub(w.mul(.75)), q).mul(w.reciprocal().mul(jw.mul(1.5)).min(1)); jointV = sa.z.mul(max(l.x, l.y).mul(-.62).mul(near.oneMinus()).add(1)).mul(mix(float(.97), float(.64), near)); }
  jointV = jointV.toVar();
  m.colorNode = c2.mul(mix(vec3(1), vec3(.50, .47, .42), damp.mul(mk.oneMinus().mul(.6).add(.4)))).mul(mix(float(.32), float(1), jointV));
  m.roughnessNode = mix(mix(tclamp(ra.x.mul(.5).add(.46), 0, 1), .98, mk), float(.32), smoothstep(.45, 1, damp).mul(mk.oneMinus().mul(.8).add(.2)));
  m.aoNode = ra.y.mul(mix(float(.5), float(1), jointV)).mul(sb.w); m.normalNode = bump(mix(mix(nt.mul(1.15), ln, lk.mul(.7)), mn, mk), st); return m;
}
export async function loadStone(ctx) { const g = (k) => ctx.assets.array(TEX.map((n) => n + '_' + k)), [A, N, R] = await Promise.all([g('a'), g('n'), g('r')]); return { A, N, R, u: ctx.u, noise: ctx.maps?.noise ?? null }; }

export function toGeometry(M) {
  const g = new BufferGeometry(), at = (n, a, k, norm) => g.setAttribute(n, new BufferAttribute(a.slice(0, M.vc * k), k, norm)); at('position', M.p, 3, false); at('normal', M.n, 4, true); at('uv', M.t, 2, false); at('sa', M.a, 4, true); at('sb', M.b, 4, true); if (M.c) at('sc', M.c, 4, true);
  g.setIndex(new BufferAttribute(M.vc < 65536 ? new Uint16Array(M.i.subarray(0, M.ic)) : M.i.slice(0, M.ic), 1));
  let r = 0, c = new Vector3(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < M.vc; i++) for (let k = 0; k < 3; k++) { const v = M.p[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  c.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2; g.boundingSphere = new Sphere(c, r); return g;
}

// Heightfield collider: a boulder or outcrop one can walk over. h = Float32Array n*n of heights above y0 in a box of half size hx, hz (NaN or -1 = empty)
export function installSurfaces(world) {
  if (world.addSurface) return world; const top = world.top.bind(world), collide = world.collide.bind(world), DIR = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
  const sample = (c, x, z) => { const dx = x - c.x, dz = z - c.z, u = ((dx * c.c - dz * c.sn) / c.hx + 1) * .5 * (c.n - 1), v = ((dx * c.sn + dz * c.c) / c.hz + 1) * .5 * (c.n - 1); if (u < 0 || v < 0 || u > c.n - 1.001 || v > c.n - 1.001) return -Infinity; const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * c.n + i, h = (c.h[o] * (1 - a) + c.h[o + 1] * a) * (1 - b) + (c.h[o + c.n] * (1 - a) + c.h[o + c.n + 1] * a) * b; return h > .02 ? c.y + h * c.s : -Infinity; };
  world.addSurface = (x, z, hx, hz, yaw, y, h, n, s = 1, mat) => { let m = 0; for (const v of h) if (v > m) m = v; const e = Math.hypot(hx, hz) + 1; return world.add({ t: 2, x, z, hx, hz, c: Math.cos(yaw), sn: Math.sin(yaw), y, h, n, s, y0: y, y1: y + m * s, walk: true, mat }, e, e); };
  world.top = (c, x, z) => (c.t === 2 ? sample(c, x, z) : top(c, x, z));
  world.collide = (px, pz, y0, y1, r, out) => { collide2(px, pz, y0, y1, r, out); for (const c of world.near(px, pz)) if (c.t === 2 && c.y1 > y0 && c.y0 < y1) { let nx = 0, nz = 0, k = 0; const mid = sample(c, px, pz); for (const [a, b] of DIR) { const h = sample(c, px + a * r, pz + b * r); if (h > y0) { const w = Math.min(1, (h - y0) * 3 + .15); nx -= a * w; nz -= b * w; k = Math.max(k, w); } } const l = Math.hypot(nx, nz); if (l > 1e-3) out.push({ nx: nx / l, nz: nz / l, depth: mid > y0 ? .12 : k * .05 }); } };
  const flat = []; function collide2(px, pz, y0, y1, r, out) { const all = world.near(px, pz); let any = false; for (const c of all) if (c.t === 2) { any = true; break; } if (!any) return collide(px, pz, y0, y1, r, out); flat.length = 0; for (const c of all) if (c.t !== 2) flat.push(c); const keep = world.near; world.near = () => flat; try { collide(px, pz, y0, y1, r, out); } finally { world.near = keep; } }
  return world;
}

// ------------------------------------------------------------------ level of detail
// Two meshes per place. The core is always there: one flat quad or a coarse solid per stone, it carries the colour of every stone and casts the shadows.
// The skin holds the real bevelled stones. It is built a few milliseconds per frame when the walker comes near and shown inside NEAR metres. Past that a
// bevel is smaller than half a rendered pixel: it would only crawl. Cores of neighbouring chunks can share one mesh (group), so a whole town is one draw.
export const NEAR = 22, CAST = 17;
const SP = { x: 0, z: 0 }, wrap = (v) => v - L * Math.floor(v / L + .5);
export class StoneKit {
  constructor(ctx, tex) {
    this.ctx = ctx; this.tex = tex; this.chunks = []; this.groups = new Map(); this.keep = []; this.fars = []; const near = smoothstep(NEAR - 1, NEAR - 8, positionWorld.sub(ctx.u.eye).length());
    const make = (near) => dressStone(new MeshStandardNodeMaterial({ metalness: 0 }), { ...tex, st: uv(), sa: attribute('sa', 'vec4'), sb: attribute('sb', 'vec4'), near });
    this.skinMat = make(null); this.skinMat.name = 'stone skin'; this.coreMat = make(near); this.coreMat.name = 'stone core'; this.coreMat.shadowSide = DoubleSide; this.job = null; this.slice = 2.5; this.stats = { skins: 0, tris: 0 };
    this.world = installSurfaces(ctx.colliders); ctx.seats ??= []; this.ground = (x, z) => ctx.field.height(x, z);
  }
  // colliders, any coordinate. mat = footstep surface
  box(x, z, hx, hz, yaw, y0, y1, walk = true, rise = 0, mat = STONE) { return this.world.addBox(wrap(x), wrap(z), hx, hz, yaw, y0, y1, walk, rise, mat); }
  circle(x, z, r, y0, y1, walk = true, mat = STONE) { return this.world.addCircle(wrap(x), wrap(z), r, y0, y1, walk, mat); }
  // one shared core mesh. Call seal(name) when all its chunks are in
  group(name, { x, z, y = this.ground(x, z), far = 700, lite = 0, shadow = true }) { const W = new Writer({ x, y, z, core: true, ground: this.ground }); W.box = (...a) => this.box(...a); const G = { name, x, y, z, far, lite, shadow, W, builds: [] }; this.groups.set(name, G); return G; }
  seal(name) { const G = this.groups.get(name); if (!G?.W) return null; const M = G.W.core; G.W = null; if (!M.vc) return null; const m = new Mesh(toGeometry(M), this.coreMat); m.name = 'stone ' + name; m.castShadow = G.shadow; m.receiveShadow = true; this.ctx.anchor(m, G.x, G.z, { far: G.lite || G.far, y: G.y });
    if (G.lite) { const Q = new LiteWriter({ x: G.x, y: G.y, z: G.z, ground: this.ground }), s0 = { ...Q.s }; Q.box = () => {}; for (const b of G.builds) { Q.s = { ...s0 }; Q.sky = Q.T = null; b(Q, this); } G.builds = null; if (Q.core.vc) { const l = new Mesh(toGeometry(Q.core), this.coreMat), g = new Group(); l.name = 'stone far ' + name; l.castShadow = G.shadow; l.receiveShadow = true; l.layers.set(CAST); l.userData.mirror = false; m.castShadow = false; g.add(l); if (!this.cast) { this.cast = true; for (const q of this.ctx.shadow?.lights ?? []) q.shadow.camera.layers.enable(CAST); }   // the simple form throws the shadows at every distance, on a layer only the shadow maps see
      this.ctx.anchor(g, G.x, G.z, { far: G.far, y: G.y }); this.fars.push({ g, l, from: G.lite }); } }
    return G.mesh = m; }
  // build(W, kit) writes into W. It runs once for the core at load time (W.first true: add colliders there) and once for the skin when the walker comes near.
  chunk({ x, z, y = this.ground(x, z), r = 10, near = NEAR, far = 700, build, name = '', from = 0, y0 = -1e4, y1 = 1e4, shadow = true, group = null, hide = null, mat = this.coreMat }) {   // mat: far shells take skinMat, which keeps every tone at every distance. hide(e) true = the skin cannot be seen from there
    let core = null, g = null, W;
    if (group) { const G = this.groups.get(group); W = G.W; W.s = { tone: .5, moss: 0, lichen: 0, damp: 0, hue: .5, layer: 0, sky: 1, vary: 1 }; W.sky = W.T = null; build(W, this); G.builds.push(build); }
    else { g = new Group(); g.name = 'stone ' + name; W = new Writer({ x, y, z, core: true, ground: this.ground }); W.box = (...a) => this.box(...a); build(W, this); core = new Mesh(toGeometry(W.core), mat); core.castShadow = shadow; core.receiveShadow = true; g.add(core); this.ctx.anchor(g, x, z, { far, y }); }
    const c = { g, core, skin: null, x, y, z, r, near, build, name, y0, y1, from, hide }; this.chunks.push(c); return c;
  }
  start(c) { const W = new Recorder({ x: c.x, y: c.y, z: c.z, ground: this.ground }); W.box = () => {}; c.build(W, this); return W; }
  finish(c, M) { if (!M.vc) { c.empty = true; return; } c.skin = new Mesh(toGeometry(M), this.skinMat); c.skin.name = 'stone skin'; c.skin.userData.mirror = false; c.skin.receiveShadow = true; c.skin.castShadow = false; if (!c.g) { c.g = new Group(); c.g.name = 'stone ' + c.name; this.ctx.anchor(c.g, c.x, c.z, { far: c.near + 50 + c.r, y: c.y }); } const e = this.ctx.u.eye.value; c.g.position.x = e.x + wrap(c.x - e.x); c.g.position.z = e.z + wrap(c.z - e.z); c.g.add(c.skin); c.g.updateMatrixWorld(true); }
  // Edits the baked cover map before it reaches the GPU, so that no grass or tree cover grows through a floor. inside(x, z) in world metres; grass 0..1 multiplies.
  clear(x, z, r, inside = (a, b) => Math.hypot(a - x, b - z) < r, { grass = 0, canopy = 1, layer = null, set = null } = {}) {   // set = an absolute density instead
    const f = this.ctx.field, m = f.mask, k = f.control; if (!m) return; for (let j = Math.floor((z - r) / 2); j <= Math.ceil((z + r) / 2); j++) for (let i = Math.floor((x - r) / 2); i <= Math.ceil((x + r) / 2); i++) { if (!inside(i * 2, j * 2)) continue; const q = (((j + 1024) & 2047) * 2048 + ((i + 1024) & 2047)) * 4; m[q + 2] = set === null ? m[q + 2] * grass : set * 255; m[q + 3] *= canopy; if (layer !== null && k) { k[q] = k[q + 1] = layer; } }
    if (this.ctx.maps?.mask) this.ctx.maps.mask.needsUpdate = true; if (layer !== null && this.ctx.maps?.control) this.ctx.maps.control.needsUpdate = true;
  }
  // Paved ways that the baked map does not know: writes their distance into the map, so that beds of flowers follow them. dist(x, z) in metres
  ways(x, z, r, dist) { const m = this.ctx.field.mask; if (!m) return; for (let j = Math.floor((z - r) / 2); j <= Math.ceil((z + r) / 2); j++) for (let i = Math.floor((x - r) / 2); i <= Math.ceil((x + r) / 2); i++) { const d = dist(i * 2, j * 2), q = (((j + 1024) & 2047) * 2048 + ((i + 1024) & 2047)) * 4; if (d < 16) m[q] = Math.min(m[q], Math.max(0, d) / 16 * 255); } if (this.ctx.maps?.mask) this.ctx.maps.mask.needsUpdate = true; }
  // No tree may stand here (houses, bridges). Also keeps boulders out
  noTrees(x, z, r, rocks = true) {
    const f = this.ctx.field, C = 32, N = L / C, key = (a, b) => (Math.floor(b / C) & (N - 1)) * N + (Math.floor(a / C) & (N - 1));
    if (!this.open) { this.open = new Map(); const c = f.corridor ?? (() => 0); f.corridor = (x, z) => { const l = this.open.get(key(x, z)); if (l) for (const q of l) if (Math.hypot(wrap(x - q[0]), wrap(z - q[1])) < q[2]) return 1; return c(x, z); }; }
    const q = [x, z, r], seen = new Set(), n = Math.ceil(2 * r / C); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const k = key(x - r + 2 * r * i / n, z - r + 2 * r * j / n); if (seen.has(k)) continue; seen.add(k); if (!this.open.has(k)) this.open.set(k, []); this.open.get(k).push(q); }
    if (rocks) this.keep.push([x, z, r * .8]);
  }
  update() {
    if (this.tick === this.ctx.stats?.frames) return; this.tick = this.ctx.stats?.frames; this.step();
  }
  step() {
    const e = this.ctx.u.eye.value; let best = null, bd = 1e9, live = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i], dx = wrap(c.x - e.x), dz = wrap(c.z - e.z), h = Math.max(0, Math.hypot(dx, dz) - c.r); if (c.from) c.core.visible = h >= c.from; if (h > c.near + 50) { if (c.skin) this.drop(c); continue; } const k = Math.max(0, c.y0 - e.y, e.y - c.y1), d = k > 0 ? Math.hypot(h, k) : h;
      if (c.skin) { c.skin.visible = d < c.near && !(c.hide && c.hide(e, (SP.x = e.x + dx, SP.z = e.z + dz, SP))); live++; if (d > c.near + 45) this.drop(c); } else if (d < c.near + 14 && !c.empty && d < bd && this.job?.c !== c) { bd = d; best = c; }
    }
    for (let i = 0; i < this.fars.length; i++) { const f = this.fars[i], p = f.g.position; const on = Math.hypot(p.x - e.x, p.z - e.z) >= f.from; if (on !== f.on) { f.on = on; f.l.userData.mirror = on; for (const k of [0, 5]) on ? f.l.layers.enable(k) : f.l.layers.disable(k); } }   // 5 = the water mirror
    this.stats.skins = live;
    if (this.job) { if (this.job.W.run(this.slice)) { const { c, W } = this.job; this.job = null; this.finish(c, W.w.skin); } } else if (best) this.job = { c: best, W: this.start(best) };
  }
  // the renderer keeps a removed mesh alive through its shared material until the mesh itself says it is gone
  drop(c) { c.skin.dispatchEvent({ type: 'dispose' }); c.skin.geometry.dispose(); c.g.remove(c.skin); c.skin = null; }
  settle() { this.slice = 1e6; for (let i = 0, idle = 0; i < 900 && idle < 2; i++) { this.step(); idle = this.job ? 0 : idle + 1; } this.slice = 2.5; }
}
export const STONE = { rough: .25, hard: .95, surface: 'stone', name: 'stone' }, WOOD = { rough: .15, hard: .7, surface: 'wood', name: 'wood' };
export const getKit = (ctx) => (ctx.stoneKit ??= loadStone(ctx).then((t) => new StoneKit(ctx, t)));
