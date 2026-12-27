// All animals share one material and one set of buffers, so there is a single shader to compile and a single upload per frame.
// Each species is one draw call. An animal hands over its bone matrices (rows, 12 floats per bone) for this frame and the last one, so motion vectors are exact.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Sphere, StorageBufferAttribute, Vector3, Vector4 } from 'three/webgpu';
import { Fn, If, abs, attribute, dot, float, instanceIndex, max, mx_noise_float, normalize, positionLocal, positionPrevious, positionWorld, saturate, smoothstep, storage, transformNormalToView, uint, uniform, varying, vec3, vec4 } from 'three/tsl';
import { u } from '../core/uniforms.js'; import { Wake, lightOnly } from './glow.js'; import { lap } from './lap.js';
const dec = new TextDecoder(), GLASS = 251;                                 // tone.a at or above this = clear wing, drawn as light only
export function parse(buf) {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(dec.decode(new Uint8Array(buf, 4, n))); let o = 4 + n;
  const take = (A, c) => { const r = new A(buf, o, c); o += c * A.BYTES_PER_ELEMENT; return r; };
  return { ...h, pos: take(Float32Array, h.v * 3), nor: take(Int8Array, h.v * 4), col: take(Uint8Array, h.v * 4), bi: take(Uint8Array, h.v * 4), bw: take(Uint8Array, h.v * 4), idx: take(Uint16Array, h.i) };
}
const perObject = (name) => uniform(new Vector4()).onObjectUpdate(({ object }, self) => object.userData[name] ?? self.value);

export class Flock {
  constructor(ctx, root) { this.ctx = ctx; this.root = root; this.herds = []; this.rows = 0; this.heads = 0; this.prime = true; }
  // cast: throws a shadow. wake: metres, clears the old picture round a small thing that moves ( see Wake ). mirror: seen in still water. fur, furScale, stretch: fine hair pattern. thin: light let through by wings, petals and paper. shadowOnly: never drawn by the camera
  herd(name, def, count, { fur = 0, furScale = 90, stretch = .25, thin = .45, cast = true, shadowOnly = false, wake = 0, mirror = false } = {}) {
    const h = new Herd(this, name, def, count, { cast, shadowOnly, wake, mirror }); h.base = this.rows; h.first = this.heads; this.rows += count * def.bones.length * 3; this.heads += count;
    h.where = new Vector4(h.base, def.bones.length * 3, h.first, thin); h.look = new Vector4(fur, furScale, stretch, 0); this.herds.push(h); return h;
  }
  // call once, when every species is registered
  build() {
    const mk = (n) => new StorageBufferAttribute(new Float32Array(n * 4), 4);
    this.cur = mk(this.rows); this.prv = mk(this.rows); this.tone = mk(this.heads); this.tone.array.fill(1);
    const S = [this.cur, this.prv].map((a) => storage(a, 'vec4', this.rows).toReadOnly()), T = storage(this.tone, 'vec4', this.heads).toReadOnly();
    this.wake = new Wake(); this.root.add(this.wake.mesh); this.solid = solidMaterial(S, T); this.wing = wingMaterial(S, T);
    for (const h of this.herds) { h.bind(); h.end(); }                       // visible until `prime` ends, so every pipeline exists before the game is shown
  }
  // one upload per buffer, only the parts that are in use
  flush() {
    for (const a of [this.cur, this.prv, this.tone]) a.updateRanges.length = 0; let any = false;
    for (const h of this.herds) { if (!h.count) continue; any = true; h.rBone.count = h.count * h.F; this.cur.updateRanges.push(h.rBone); this.prv.updateRanges.push(h.rBone); h.rTone.count = h.count * 4; this.tone.updateRanges.push(h.rTone); }
    this.trails(); if (any) this.cur.needsUpdate = this.prv.needsUpdate = this.tone.needsUpdate = true;
  }
  trails() {
    const W = this.wake, e = u.eye.value, ex = e.x - lap.value.x, ey = e.y, ez = e.z - lap.value.z;
    for (const h of this.herds) { const r = h.o.wake; if (!r || !h.count) continue; const { cur, prv, F } = h;
      for (let i = 0; i < h.count; i++) { const o = i * F, x = cur[o + 3], y = cur[o + 7], z = cur[o + 11], px = prv[o + 3], py = prv[o + 7], pz = prv[o + 11], m = Math.abs(x - px) + Math.abs(y - py) + Math.abs(z - pz), d = Math.abs(x - ex) + Math.abs(y - ey) + Math.abs(z - ez); if (m > .0006 && d < r * 500) W.add(x, y, z, px, py, pz, r); } }
    W.end();
  }
}
export class Herd {
  constructor(flock, name, def, count, o) { let m = 0; for (let i = 0; i < def.pos.length; i += 3) m = Math.max(m, Math.hypot(def.pos[i], def.pos[i + 1], def.pos[i + 2])); this.size = m * 1.15; this.ball = new Sphere(new Vector3(), 1e5); this.flock = flock; this.name = name; this.def = def; this.max = count; this.o = o; this.count = 0; this.F = def.bones.length * 12; }
  bind() {
    const { flock, def, o } = this, at = this.base * 4, len = this.max * this.F; this.cur = flock.cur.array.subarray(at, at + len); this.prv = flock.prv.array.subarray(at, at + len); this.tints = flock.tone.array.subarray(this.first * 4, (this.first + this.max) * 4);
    this.rBone = { start: at, count: 0 }; this.rTone = { start: this.first * 4, count: 0 };
    const set = [['position', def.pos, 3], ['normal', def.nor, 4, true], ['tone', def.col, 4, true], ['bi', def.bi, 4], ['bw', def.bw, 4, true]].map(([n, a, s, q]) => [n, new BufferAttribute(a, s, q)]);
    const solid = [], clear = []; for (let i = 0; i < def.idx.length; i += 3) (def.col[def.idx[i] * 4 + 3] >= GLASS ? clear : solid).push(def.idx[i], def.idx[i + 1], def.idx[i + 2]);
    const make = (idx, mat) => { const g = new BufferGeometry(); for (const [n, a] of set) g.setAttribute(n, a); g.setIndex(new BufferAttribute(new Uint16Array(idx), 1)); g.boundingSphere = this.ball;
      const m = new Mesh(g, mat); m.name = 'life:' + this.name; m.userData.where = this.where; m.userData.mirror = o.mirror; m.userData.look = this.look; m.frustumCulled = false; m.count = 1; m.visible = true; m.matrixAutoUpdate = false; flock.root.add(m); return m; };
    this.mesh = make(solid, flock.solid); this.mesh.castShadow = o.cast; this.mesh.receiveShadow = true; if (o.shadowOnly) this.mesh.layers.set(2);
    this.glass = clear.length ? make(clear, flock.wing) : null; if (this.glass) this.glass.renderOrder = 1098;
  }
  begin() { this.count = 0; }
  add(mat, prev, tint) { const k = this.count; if (k >= this.max) return false; this.cur.set(mat, k * this.F); this.prv.set(prev, k * this.F); if (tint) this.tints.set(tint, k * 4); this.count++; return true; }
  end() {
    const n = this.count, all = this.flock.prime, k = all ? Math.max(1, n) : n, cull = !all && !this.o.shadowOnly; if (n && cull) this.bound();
    for (const m of [this.mesh, this.glass]) if (m) { m.count = k; m.visible = k > 0; m.frustumCulled = cull; }
  }
  // one ball round all of them, so that the camera and each shadow map can skip a species that is not in its view
  bound() {
    const { cur, F, count: n, ball } = this; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9, s = 0;
    for (let i = 0; i < n; i++) { const o = i * F, x = cur[o + 3], y = cur[o + 7], z = cur[o + 11]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; s = Math.max(s, cur[o] * cur[o] + cur[o + 4] * cur[o + 4] + cur[o + 8] * cur[o + 8]); }
    ball.center.set((x0 + x1) / 2 + lap.value.x, (y0 + y1) / 2, (z0 + z1) / 2 + lap.value.z); ball.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + this.size * 2 * Math.max(.05, Math.sqrt(s));
  }
}

// ---------- shaders
function skin([cur, prv], normalOut) {
  const where = perObject('where'), bi = attribute('bi', 'uvec4'), bw = attribute('bw', 'vec4'), base = uint(where.x).add(instanceIndex.mul(uint(where.y)));
  const blend = (s) => { const r = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()]; for (const k of ['x', 'y', 'z', 'w']) { const o = base.add(bi[k].mul(3)); for (let i = 0; i < 3; i++) r[i].addAssign(s.element(o.add(i)).mul(bw[k])); } return r; };
  return { where, head: uint(where.z).add(instanceIndex), position: Fn((b) => {
    const p = vec4(positionLocal, 1).toVar(), r = blend(cur), n = attribute('normal', 'vec4').xyz; normalOut.assign(vec3(dot(r[0].xyz, n), dot(r[1].xyz, n), dot(r[2].xyz, n)));
    if (b.needsPreviousData()) { const q = blend(prv); positionPrevious.assign(vec3(dot(q[0], p), dot(q[1], p), dot(q[2], p)).add(lap)); }
    return vec3(dot(r[0], p), dot(r[1], p), dot(r[2], p)).add(lap);
  })() };
}
function solidMaterial(S, T) {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }), vN = varying(vec3(0, 1, 0), 'vLifeN'), k = skin(S, vN), look = perObject('look'); m.name = 'life'; m.positionNode = k.position;
  const tone = varying(attribute('tone', 'vec4')), ao = varying(attribute('normal', 'vec4').w), rp = varying(attribute('position', 'vec3')), tint = varying(T.element(k.head).rgb), wn = normalize(vN), isThin = tone.w.greaterThan(.955);
  // hair: two octaves of fine noise, each one gone before its grain gets as small as a pixel, so distant animals never sparkle
  const colour = Fn(() => {
    const c = tone.rgb.mul(tone.rgb).mul(tint).toVar(), px = u.fovScale.div(positionWorld.sub(u.eye).length()).mul(2).div(look.y).toVar(), a = smoothstep(1.6, 4, px).mul(look.x).toVar();
    If(a.greaterThan(.004), () => { const q = vec3(look.y, look.y, look.y.mul(look.z)), h = mx_noise_float(rp.mul(q)).mul(.6).add(mx_noise_float(rp.mul(q).mul(3.1)).mul(.4).mul(smoothstep(1.6, 4, px.div(3.1)))); c.mulAssign(h.mul(a).add(1)); });
    return c;
  })().toVar();
  m.normalNode = normalize(transformNormalToView(wn)); m.colorNode = colour; m.roughnessNode = isThin.select(float(.62), tone.w); m.aoNode = ao;
  // light through feathers, petals of wing and paper; a soft rim where low sun catches the hair tips
  const V = normalize(u.eye.sub(positionWorld)), L = u.sunDir, back = saturate(dot(wn, L).negate()), rim = saturate(float(1).sub(max(dot(wn, V), 0))).pow(3).mul(saturate(dot(V, L).negate().mul(.6).add(.4))), up = saturate(dot(wn, L).add(.55));
  m.emissiveNode = colour.mul(u.sunColor).mul(isThin.select(back.mul(k.where.w).div(Math.PI), rim.mul(up).mul(look.x.greaterThan(0).select(.10, 0))));
  return m;
}
// clear wings only add light: a glint when they face the sun, a faint sheen else. No dots, no sorting, nothing to smear.
function wingMaterial(S, T) {
  const m = lightOnly(new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending })), vN = varying(vec3(0, 1, 0), 'vLifeN'), k = skin(S, vN); m.name = 'life wings'; m.fog = false; m.positionNode = k.position;
  const tone = varying(attribute('tone', 'vec4')), d = positionWorld.sub(u.eye), V = normalize(d.negate()), n = normalize(vN), glint = abs(dot(n, normalize(V.add(u.sunDir)))).pow(24), fade = smoothstep(16, 6, d.length());
  m.colorNode = vec4(tone.rgb.mul(u.sunColor.mul(glint.mul(.6).add(.022)).add(u.skyAmbient.mul(.10))).mul(fade), 1); return m;
}
