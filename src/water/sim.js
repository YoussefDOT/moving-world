// Camera-centred water memory. All fields are toroidal (cell = world cell & (N - 1)), so they scroll without copying and never see the 4096 m seam.
import { StorageTexture, HalfFloatType, RepeatWrapping, LinearFilter, NearestFilter, Vector2, Vector4, DataTexture, RGBAFormat, DataUtils } from 'three/webgpu';
import { Fn, If, Loop, uniform, uniformArray, instanceIndex, vec2, vec4, ivec2, uvec2, float, int, exp, clamp, max, min, dot, length, smoothstep, floor, textureLoad, textureStore, texture } from 'three/tsl';
import { tiling } from './tex.js';
const store = (N, name) => { const t = new StorageTexture(N, N); t.type = HalfFloatType; t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = t.magFilter = NearestFilter; t.generateMipmaps = false; t.name = name; return t; };       // nearest: see tex.js

/** Water depth (m, negative on land) and flow around the walker, 64 x 64 cells of 0.25 m, filled from the CPU world one row at a time. */
export class LocalHydro {
  constructor(probe) { const N = this.N = 64; this.dx = .25; this.probe = probe; this.o = { x: 1e9, z: 1e9 }; this.data = new Uint16Array(N * N * 4); this.wet = new Uint8Array(N * N); this.n = 0; this.r = { depth: -1, vx: 0, vz: 0 };
    const t = this.map = new DataTexture(this.data, N, N, RGBAFormat, HalfFloatType); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = t.magFilter = LinearFilter; t.name = 'Local hydro'; t.needsUpdate = true; this.tex = texture(t); }
  at(p) { return this.tex.sample(p.div(this.N * this.dx).add(0)).level(0); }                    // texel i is centred on (i + .5) dx
  cell(i, j) { const N = this.N, r = this.r; r.depth = -1; r.vx = r.vz = 0; this.probe((i + .5) * this.dx, (j + .5) * this.dx, r); const k = (j & (N - 1)) * N + (i & (N - 1)), o = k * 4, w = r.depth > 0 ? 1 : 0; this.n += w - this.wet[k]; this.wet[k] = w;
    this.data[o] = DataUtils.toHalfFloat(Math.max(-1, Math.min(12, r.depth))); this.data[o + 1] = DataUtils.toHalfFloat(r.vx); this.data[o + 2] = DataUtils.toHalfFloat(r.vz); }
  update(x, z, force) { const N = this.N, a = Math.floor(x / this.dx) - N / 2, b = Math.floor(z / this.dx) - N / 2, o = this.o, dx = a - o.x, dz = b - o.z; if (!dx && !dz && !force) return;
    if (force || Math.abs(dx) >= N || Math.abs(dz) >= N) { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.cell(a + i, b + j); }
    else { for (let i = dx > 0 ? N - dx : 0; i < (dx > 0 ? N : -dx); i++) for (let j = 0; j < N; j++) this.cell(a + i, b + j); for (let j = dz > 0 ? N - dz : 0; j < (dz > 0 ? N : -dz); j++) for (let i = 0; i < N; i++) this.cell(a + i, b + j); }
    o.x = a; o.z = b; this.map.needsUpdate = true; }
}

/** Ripples: shallow-water height field, 1/120 s steps in pairs, result always in A = (h, h previous, dh/dx, dh/dz). */
export class RippleField {
  constructor({ N = 512, dx = 1 / 64, depthAt, maxEvents = 12 }) {
    this.N = N; this.dx = dx; this.dt = 1 / 120; this.acc = 0; this.maxEvents = maxEvents; this.pool = Array.from({ length: 64 }, () => new Float32Array(7)); this.head = 0; this.queued = 0; this.quiet = 9;
    this.origin = uniform(new Vector2(), 'ivec2'); this.prev = uniform(new Vector2(1e6, 1e6), 'ivec2'); this.count = uniform(0, 'int'); this.gamma = uniform(.9);
    this.ev = uniformArray(Array.from({ length: maxEvents * 2 }, () => new Vector4()));             // [x, z, radius, amp] [dirX, dirZ, kind, 0]
    this.A = store(N, 'Ripple A'); this.B = store(N, 'Ripple B');
    const kernel = (src, dst) => Fn(() => {
      const m = int(N - 1), c = ivec2(int(instanceIndex).bitAnd(m), int(instanceIndex).shiftRight(Math.log2(N))).toVar(), w = this.origin.add(c.sub(this.origin).bitAnd(ivec2(m))).toVar();
      const q = w.sub(this.prev), fresh = q.x.lessThan(0).or(q.y.lessThan(0)).or(q.x.greaterThanEqual(N)).or(q.y.greaterThanEqual(N)), T = (x, y) => textureLoad(src, c.add(ivec2(x, y)).bitAnd(ivec2(m)));
      const s = T(0, 0).toVar(), l = T(-1, 0).x.toVar(), r = T(1, 0).x.toVar(), n = T(0, -1).x.toVar(), d = T(0, 1).x.toVar(), s4 = l.add(r).add(n).add(d).toVar(), s8 = T(-1, -1).x.add(T(1, -1).x).add(T(-1, 1).x).add(T(1, 1).x);
      const p = vec2(w).add(.5).mul(dx).toVar(), depth = depthAt(p).toVar(), lap = s4.mul(4).add(s8).sub(s.x.mul(20)).div(6).toVar(), C2 = clamp(depth, 0, .05).mul(9.81 * this.dt * this.dt / (dx * dx));   // real shallow-water speed, at most .7 m/s
      const h = s.x.add(s.x.sub(s.y).mul(float(1).sub(this.gamma.mul(this.dt)))).add(lap.mul(C2.add(.005))).toVar(), h0 = s.x.toVar();
      Loop(this.count, ({ i }) => { const a = this.ev.element(i.mul(2)), b = this.ev.element(i.mul(2).add(1)), e = p.sub(a.xy).div(a.z).toVar(), k = dot(e, e).toVar(), g = exp(k.negate()).mul(a.w).toVar(), dh = b.z.lessThan(.5).select(g.mul(float(1).sub(k)), g.mul(dot(e, b.xy))).toVar(); h.addAssign(dh); h0.addAssign(dh); });
      const edge = min(w.sub(this.origin), ivec2(m).sub(w.sub(this.origin))), rim = clamp(float(min(edge.x, edge.y)).div(N * .12), 0, 1).oneMinus(); h.mulAssign(exp(rim.mul(rim).mul(-30 * this.dt)));
      h.assign(clamp(h, max(depth.mul(-.8), -.12), .12)); If(depth.lessThanEqual(0), () => { h.assign(s4.mul(.25)); h0.assign(h); });   // dry cells mirror their neighbours: banks and stones reflect
      textureStore(dst, uvec2(c), fresh.select(vec4(0), vec4(h, h0, r.sub(l).mul(.5 / dx), d.sub(n).mul(.5 / dx)))).toWriteOnly();
    })().compute(N * N, [64]);
    this.ab = kernel(this.A, this.B).setName('Ripple ab'); this.ba = kernel(this.B, this.A).setName('Ripple ba'); this.tex = texture(this.A);
  }
  _q(x, z, r, a, dx, dz, k) { if (this.queued >= 64) return; const e = this.pool[(this.head + this.queued++) & 63]; e[0] = x; e[1] = z; e[2] = r; e[3] = a; e[4] = dx; e[5] = dz; e[6] = k; this.quiet = 0; }
  drop(x, z, r = .075, a = .05) { this._q(x, z, r, a, 0, 0, 0); }                                 // zero-sum hat: the mean level never drifts
  push(x, z, dx, dz, r = .11, a = .012) { this._q(x, z, r, a, dx, dz, 1); }                       // bow wave ahead, dip behind
  sample(xz) { return tiling(this.tex).at(xz.div(this.N * this.dx)); }
  update(renderer, dt, x, z) {
    this.quiet += dt; const o = this.origin.value, H = this.N / 2;
    if (!this.ready) { o.set(Math.floor(x / this.dx) - H, Math.floor(z / this.dx) - H); this.prev.value.set(1e6, 1e6); renderer.compute(this.ab); renderer.compute(this.ba); this.ready = true; }
    this.acc = Math.min(this.acc + dt, 4 / 120); let pairs = Math.floor(this.acc * 60 + 1e-3); this.acc -= pairs / 60;
    for (let k = 0; k < pairs; k++) {
      this.prev.value.copy(o); let n = 0;
      if (k === 0) { o.set(Math.floor(x / this.dx) - H, Math.floor(z / this.dx) - H); n = Math.min(this.queued, this.maxEvents); for (let i = 0; i < n; i++) { const e = this.pool[this.head]; this.head = (this.head + 1) & 63; this.ev.array[i * 2].set(e[0], e[1], e[2], e[3]); this.ev.array[i * 2 + 1].set(e[4], e[5], e[6], 0); } this.queued -= n; }
      this.count.value = n; renderer.compute(this.ab); this.count.value = 0; this.prev.value.copy(o); renderer.compute(this.ba);
    }
  }
}

/** What bodies leave behind: x wet prints, y stirred mud, z foam, w pressed plants. 1/64 m cells, 8 m window, 10 Hz in two half steps so readers always see A. */
export class TouchMap {
  // 12.8 m wide, 2.5 cm cells: enough to look back at your own trail. (4096 m is a whole number of widths, so the seam of the world stays invisible.)
  constructor({ N = 512, dx = 1 / 40, flowAt, maxEvents = 8 }) {
    this.N = N; this.dx = dx; this.step = 1 / 20; this.acc = 0; this.maxEvents = maxEvents; this.dry = uniform(60); this.quiet = 99; this.pool = Array.from({ length: 32 }, () => new Float32Array(11)); this.head = 0; this.queued = 0;
    this.origin = uniform(new Vector2(), 'ivec2'); this.prev = uniform(new Vector2(1e6, 1e6), 'ivec2'); this.count = uniform(0, 'int'); this.ev = uniformArray(Array.from({ length: maxEvents * 3 }, () => new Vector4()));
    this.A = store(N, 'Touch A'); this.B = store(N, 'Touch B'); const st = this.step;
    const kernel = (src, dst) => Fn(() => {
      const m = ivec2(N - 1), c = ivec2(int(instanceIndex).bitAnd(N - 1), int(instanceIndex).shiftRight(Math.log2(N))).toVar(), w = this.origin.add(c.sub(this.origin).bitAnd(m)).toVar(), q = w.sub(this.prev), out = q.x.lessThan(0).or(q.y.lessThan(0)).or(q.x.greaterThanEqual(N)).or(q.y.greaterThanEqual(N));
      const p = vec2(w).add(.5).mul(dx).toVar(), back = ivec2(floor(flowAt(p).mul(-st / dx).add(.5))).toVar(), T = (o) => textureLoad(src, c.add(o).bitAnd(m)), adv = T(back).toVar(), here = T(ivec2(0, 0)), n4 = T(back.add(ivec2(1, 0))).add(T(back.add(ivec2(-1, 0)))).add(T(back.add(ivec2(0, 1)))).add(T(back.add(ivec2(0, -1)))).mul(.25);
      const v = vec4(here.x.sub(this.dry.reciprocal().mul(st)), adv.y.mul(.72).add(n4.y.mul(.28)).mul(Math.exp(-st / 9)), adv.z.mul(.85).add(n4.z.mul(.15)).mul(Math.exp(-st / 1.6)), here.w.mul(Math.exp(-st / 1.6))).max(0).toVar(); v.assign(out.select(vec4(0), v));
      Loop(this.count, ({ i }) => { const a = this.ev.element(i.mul(3)), r = this.ev.element(i.mul(3).add(1)), g = this.ev.element(i.mul(3).add(2)), d = p.sub(a.xy).toVar(), e = vec2(d.x.mul(r.x).add(d.y.mul(r.y)).div(a.z), d.y.mul(r.x).sub(d.x.mul(r.y)).div(a.w)).toVar(); const oval = length(e.mul(vec2(1, float(1.12).sub(e.x.mul(.22))))), heel = length(vec2(e.x.add(.52).div(.50), e.y.div(.78))), ball = length(vec2(e.x.sub(.28).div(.74), e.y)), sole = min(heel, ball);
        v.assign(max(v, g.mul(smoothstep(1.12, .8, r.z.greaterThan(.5).select(sole, oval)))));  });
      textureStore(dst, uvec2(c), v).toWriteOnly();
    })().compute(N * N, [64]);
    this.ab = kernel(this.A, this.B).setName('Touch ab'); this.ba = kernel(this.B, this.A).setName('Touch ba'); this.tex = texture(this.A);
  }
  stamp(x, z, yaw, halfLen, halfWid, wet, mud = 0, foam = 0, press = 0, shoe = 0) { if (this.queued >= 32) return; const e = this.pool[(this.head + this.queued++) & 31]; e[0] = x; e[1] = z; e[2] = halfLen; e[3] = halfWid; e[4] = -Math.sin(yaw); e[5] = -Math.cos(yaw); e[6] = wet; e[7] = mud; e[8] = foam; e[9] = press; e[10] = shoe; this.quiet = 0; }
  sample(xz) { return tiling(this.tex).at(xz.div(this.N * this.dx)); }
  update(renderer, dt, x, z) {
    this.quiet += dt; this.acc += dt; if (this.acc < this.step * 2) return; this.acc %= this.step * 2; if (this.ready && this.quiet > this.dry.value + 5) return;
    if (this.ready) this.prev.value.copy(this.origin.value); else { this.prev.value.set(1e6, 1e6); this.ready = true; } this.origin.value.set(Math.floor(x / this.dx) - this.N / 2, Math.floor(z / this.dx) - this.N / 2);
    const n = Math.min(this.queued, this.maxEvents), a = this.ev.array; for (let i = 0; i < n; i++) { const e = this.pool[this.head]; this.head = (this.head + 1) & 31; a[i * 3].set(e[0], e[1], e[2], e[3]); a[i * 3 + 1].set(e[4], e[5], e[10], 0); a[i * 3 + 2].set(e[6], e[7], e[8], e[9]); } this.queued -= n;
    this.count.value = n; renderer.compute(this.ab); this.count.value = 0; this.prev.value.copy(this.origin.value); renderer.compute(this.ba);
  }
}
