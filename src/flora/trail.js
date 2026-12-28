// Ground the walker has pressed down: a small toroidal map around the feet, plus the body itself pushing stems aside.
import { StorageBufferAttribute, Vector4 } from 'three/webgpu';
import { Fn, If, storage, uniform, uniformArray, instanceIndex, uint, int, ivec2, uvec2, vec2, vec3, vec4, float, floor, fract, mix, smoothstep, max, length, exp, packSnorm2x16, unpackSnorm2x16, select, dot } from 'three/tsl';
import { u } from '../core/uniforms.js';
// 65536 cells of 1/16 m go round the world once: the pressed ground stays where it is when the walker crosses the seam
const N = 256, C = .0625;
export class Trail {
  constructor() {
    this.crowd = uniform(0);                                                                         // 0 = alone: then the part for other people costs nothing
    const attr = this.attr = new StorageBufferAttribute(new Uint32Array(N * N * 2), 2), buf = storage(attr, 'uvec2', N * N); this.read = storage(attr, 'uvec2', N * N).toReadOnly();
    // what the map held one frame ago: a stem that is being pressed down moves, and its motion vector must say so
    const old = new StorageBufferAttribute(new Uint32Array(N * N * 2), 2), keep = storage(old, 'uvec2', N * N); this.readOld = storage(old, 'uvec2', N * N).toReadOnly();
    this.dt = uniform(0); this.feet = uniformArray([new Vector4(0, 0, 0, 0), new Vector4(0, 0, 0, 0)], 'vec4'); this.go = uniform(new Vector4(0, 0, 0, 0));   // go: walk direction xz, body press 0..1, seated 0..1
    this.folk = uniformArray(Array.from({ length: 4 }, () => new Vector4()), 'vec4'); this.tread = uniformArray(Array.from({ length: 6 }, () => new Vector4()), 'vec4'); this.treadT = [0, 0, 0, 0, 0, 0]; this.treadN = 0;   // other people close by ( src/net ): folk xz, z = legs brush, w = seated; tread = where a foot of theirs has just come down
    this.linger = uniform(1); this.hands = uniformArray([new Vector4(), new Vector4()], 'vec4'); this.handsOld = uniformArray([new Vector4(), new Vector4()], 'vec4');   // hands of the camera player ( src/track/touch.js ): xyz, w = 0..1 there
    this.pass = Fn(() => {
      const ij = ivec2(int(instanceIndex.bitAnd(uint(N - 1))), int(instanceIndex.shiftRight(uint(8)))), c0 = ivec2(floor(u.walker.xz.div(C))).sub(N / 2).toVar();
      const w = c0.add(ij.sub(c0).bitAnd(ivec2(N - 1, N - 1))).toVar(), tag = uint(w.x.shiftRight(int(8)).bitAnd(int(255))).bitOr(uint(w.y.shiftRight(int(8)).bitAnd(int(255))).shiftLeft(uint(8))).toVar();
      const e = buf.element(instanceIndex), v = e.toVar(), lean = vec2(0).toVar(), flat = float(0).toVar();
      If(v.y.bitAnd(uint(65535)).equal(tag), () => { lean.assign(unpackSnorm2x16(v.x).mul(1.5)); flat.assign(float(v.y.shiftRight(uint(16))).div(65535)); });
      keep.element(instanceIndex).assign(uvec2(packSnorm2x16(lean.div(1.5).clamp(-1, 1)), uint(flat.clamp(0, 1).mul(65535)).shiftLeft(uint(16))));
      lean.mulAssign(exp(this.dt.negate().div(this.linger.mul(2.8)))); flat.mulAssign(exp(this.dt.negate().div(this.linger.mul(8))));
      const p = vec2(w).add(.5).mul(C).toVar();
      for (let i = 0; i < 2; i++) { const f = this.feet.element(i), d = p.sub(f.xy).toVar(), l = length(d).max(1e-3).toVar(), a = smoothstep(.07, .20, l).oneMinus().mul(f.z).toVar(); lean.assign(mix(lean, d.div(l).mul(.75).add(this.go.xy.mul(.55)), a)); flat.assign(max(flat, a)); }
      const d = p.sub(u.walker.xz).toVar(), l = length(d).max(1e-3).toVar(), a = smoothstep(.14, .50, l).oneMinus().mul(this.go.z).toVar();       // shins and legs brush a softer lane
      lean.assign(mix(lean, d.div(l).mul(.45).add(this.go.xy.mul(.5)), a.mul(.55))); flat.assign(max(flat, a.mul(.78)));
      const s = smoothstep(.30, .62, l).oneMinus().mul(this.go.w); flat.assign(max(flat, s)); lean.assign(mix(lean, d.div(l).mul(1.1), s.mul(.3)));
      If(this.crowd.greaterThan(0), () => {
        for (let i = 0; i < 6; i++) { const f = this.tread.element(i), d = p.sub(f.xy).toVar(), l = length(d).max(1e-3).toVar(), a = smoothstep(.07, .20, l).oneMinus().mul(f.z).toVar(); lean.assign(mix(lean, d.div(l).mul(.9), a)); flat.assign(max(flat, a)); }
        for (let i = 0; i < 4; i++) { const f = this.folk.element(i), d = p.sub(f.xy).toVar(), l = length(d).max(1e-3).toVar(), a = smoothstep(.14, .50, l).oneMinus().mul(f.z).toVar(), s = smoothstep(.30, .62, l).oneMinus().mul(f.w).toVar(); lean.assign(mix(lean, d.div(l).mul(.7), a.mul(.55))); flat.assign(max(flat, max(a.mul(.78), s))); lean.assign(mix(lean, d.div(l).mul(1.1), s.mul(.3))); }
      });
      e.assign(uvec2(packSnorm2x16(lean.div(1.5).clamp(-1, 1)), tag.bitOr(uint(flat.clamp(0, 1).mul(65535)).shiftLeft(uint(16)))));
    })().compute(N * N).setName('Trail');
    this.used = [0, 0]; this.last = new Vector4(); this._n = 0;
  }
  // -> vec3( lean x, lean z, flatten ), prev = true: of the frame before
  at(xz, prev = false) {
    const c0 = ivec2(floor(u.walker.xz.div(C))).sub(N / 2), g = xz.div(C).sub(.5).toVar(), b = ivec2(floor(g)).toVar(), f = fract(g).toVar(), out = vec3(0).toVar();
    const rel = b.sub(c0).toVar();
    If(rel.x.greaterThan(int(1)).and(rel.y.greaterThan(int(1))).and(rel.x.lessThan(int(N - 3))).and(rel.y.lessThan(int(N - 3))), () => {
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const c = b.add(ivec2(i, j)).bitAnd(ivec2(N - 1, N - 1)), v = (prev ? this.readOld : this.read).element(uint(c.y.mul(N).add(c.x))).toVar(), w = (i ? f.x : f.x.oneMinus()).mul(j ? f.y : f.y.oneMinus()); out.addAssign(vec3(unpackSnorm2x16(v.x).mul(1.5), float(v.y.shiftRight(uint(16))).div(65535)).mul(w)); }
    });
    return out;
  }
  // body without memory; prev = true gives last frame's position for motion vectors
  body(xz, y, radius, prev = false) { const w = prev ? u.walkerPrev : u.walker, d = xz.sub(w.xz).toVar(), l = length(d).max(1e-3).toVar(), a = smoothstep(radius.mul(.25), radius, l).oneMinus().mul(select(w.y.sub(y).abs().lessThan(1.6), 1, 0)), out = d.div(l).mul(a).toVar();
    const H = prev ? this.handsOld : this.hands; for (let i = 0; i < 2; i++) { const h = H.element(i), e = xz.sub(h.xz).toVar(), m = length(e).max(1e-3).toVar(); out.addAssign(e.div(m).mul(smoothstep(.06, .24, m).oneMinus().mul(h.w).mul(smoothstep(radius.mul(1.7), radius.mul(1.2), h.y.sub(y))).mul(1.2))); } return out; }
  update(ctx, dt) {
    const p = ctx.player, b = p?.body, s = this.used; this.dt.value = Math.min(dt, .1); if (!b) return;
    const v = Math.hypot(b.v.x, b.v.z), g = this.go.value; if (v > .1) { g.x = b.v.x / v; g.y = b.v.z / v; } g.z = b.grounded === false ? 0 : Math.min(1, v / .5); g.w += ((p.seated || p.sliding ? 1 : 0) - g.w) * Math.min(1, dt * (p.sliding ? 14 : 2));
    for (let i = 0; i < 2; i++) if (s[i] > 0 && --s[i] === 0) this.feet.array[i].z = 0;
  }
  // others: people near the walker, nearest first ( subjects of src/net )
  company(list, n) { this.crowd.value = n; for (let i = 0; i < 4; i++) { const f = this.folk.array[i], s = i < n ? list[i] : null; if (s) f.set(s.p.x, s.p.z, s.state === 'air' || s.state === 'swim' ? 0 : Math.min(1, s.speed / .5), s.state === 'sit' && !s.bench || s.state === 'lie' || s.state === 'slide' ? 1 : 0); else f.set(0, 0, 0, 0); } for (let i = 0; i < 6; i++) if (this.treadT[i] > 0 && --this.treadT[i] === 0) this.tread.array[i].z = 0; }
  trod(x, z) { const i = this.treadN = (this.treadN + 1) % 6; this.tread.array[i].set(x, z, .85, 0); this.treadT[i] = 8; }
  step(e, ctx) { const y = ctx.player.yaw ?? 0, side = e.foot ? 1 : -1, f = this.feet.array[e.foot & 1], g = this.go.value; f.set(e.x + Math.cos(y) * .1 * side + g.x * .22, e.z - Math.sin(y) * .1 * side + g.y * .22, .85, 0); this.used[e.foot & 1] = 8; }
}
