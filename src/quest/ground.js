// ground.js - one puzzle standing at one landmark. Gives a kind everything it needs in plain metres round the middle of its ground, and takes everything away again.
//   G.n people that count right now   G.s the shared state   G.lay layout 0..3   G.chance( k )() the same chance on every computer   G.live may be solved now
//   G.at( d, q ) -> { x, y, z } metres from the middle, on the land: d ahead ( towards the drum ), q to the right      G.H( x, z ) height of the land there
//   G.add( mesh, x, y, z )   G.solid.circle | box | surface( .. )   G.thing( { x, y, z, r, text, what } ) E there sends `what` to the keeper      G.sound( name, x, y, z, gain )      G.note( text )
import { CanvasTexture, Group, MeshStandardNodeMaterial, PlaneGeometry, Vector3 } from 'three/webgpu'; import { texture, uv } from 'three/tsl';
import { wrap, wrapD } from '../world/wrap.js'; import { rng, STONE, WOOD } from '../places/kit-stone.js'; import { KINDS } from './data.js';
export { STONE, WOOD }; export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, to = (rate, dt) => 1 - Math.exp(-rate * dt);
// how the ladder sounds: a little more than an octave from the first knock to the last, in even shares of the way and not in the steps of a scale. BEAT = seconds between two knocks that come together
export const pitch = (x) => .76 * 2.45 ** x, BEAT = .115;
export class Ground {
  constructor(ctx, P, i, puzzle, place, hooks) {
    Object.assign(this, { ctx, P, i, kind: KINDS[puzzle.kind], lay: puzzle.layout, place, hooks }); const f = place.f, m = this; this.x = place.x; this.z = place.z; this.y = ctx.field.height(this.x, this.z); this.n = 1; this.live = false; this.s = null; this.people = []; this.solids = []; this.things = []; this.loops = []; this.old = false; this.age = 0;
    this.seed = 1 + puzzle.kind * 97 + puzzle.layout * 13 + place.i * 1009; this.dx = f.dx; this.dz = f.dz; this.rx = f.rx; this.rz = f.rz; this.yaw = place.yaw;                       // yaw: an object turned by it looks back to who comes in
    this.root = new Group(); this.root.name = 'quest ' + this.kind.id; ctx.anchor(this.root, this.x, this.z, { far: 260, y: this.y });
    const W = ctx.colliders, X = (x) => wrap(this.x + x), Z = (z) => wrap(this.z + z), keep = (make) => { const o = { c: null, make, off: false }; m.solids.push(o); m.settle(o); return o; };
    this.solid = { circle: (x, z, r, y0, y1, walk = true, mat = WOOD) => keep(Object.assign(() => W.addCircle(X(x), Z(z), r, m.y + y0, m.y + y1, walk, mat), { x, z, r })), box: (x, z, hx, hz, yaw, y0, y1, walk = true, rise = 0, mat = WOOD) => keep(Object.assign(() => W.addBox(X(x), Z(z), hx, hz, yaw, m.y + y0, m.y + y1, walk, rise, mat), { x, z, r: Math.hypot(hx, hz), hx, hz, yaw })) };
    this.board();
  }
  chance(k = 0) { return rng(this.seed + k * 7919); }
  /** places round the ground for things to look for: dry, not steep, not in a wall, apart from each other. The same on every computer */
  scatter(n, r0, r1, k = 1) {
    const F = this.ctx.field, W = this.ctx.colliders, r = this.chance(k), out = []; for (let a = 0; a < 900 && out.length < n; a++) { const t = r() * 6.2832, d = r0 + (r1 - r0) * Math.sqrt(r()) * (a < 500 ? 1 : .6), x = Math.cos(t) * d, z = Math.sin(t) * d, X = this.x + x, Z = this.z + z; if (F.water(X, Z) || F.water(X + 1.5, Z) || F.water(X - 1.5, Z) || F.water(X, Z + 1.5) || F.water(X, Z - 1.5)) continue; if (Math.hypot(F.height(X + 1, Z) - F.height(X - 1, Z), F.height(X, Z + 1) - F.height(X, Z - 1)) > 1) continue; if (out.some((o) => Math.hypot(o.x - x, o.z - z) < Math.min(13, r1 * .5))) continue;
      let shut = false; for (const c of W.near(X, Z)) if (c.tile < 0 && !c.person && c.t !== 5 && Math.hypot(wrapD(c.x - X), wrapD(c.z - Z)) < (c.t === 0 ? c.r : Math.hypot(c.hx, c.hz)) + 1.1) { shut = true; break; } if (shut) continue; out.push({ x, z, y: this.H(x, z) }); } return out;
  }
  /** where somebody carries a thing: in both hands before the chest. My own I see low in the picture */
  carry(m, p, low = .40, far = .62) { const c = this.ctx.camera; if (p.self) { V.set(0, 0, -1).applyQuaternion(c.quaternion); V.y = Math.max(V.y, -.35); V.normalize(); m.position.set(wrapD(c.position.x - this.x) + V.x * far, c.position.y - this.y + V.y * far - low, wrapD(c.position.z - this.z) + V.z * far); m.rotation.set(0, this.ctx.player.rig.yaw.x, 0); } else { m.position.set(p.x - Math.sin(p.yaw) * .40, p.y + p.eye * .60, p.z - Math.cos(p.yaw) * .40); m.rotation.set(0, p.yaw, 0); } }
  person(tid) { return this.people.find((p) => p.tid === tid) ?? null; }
  /** how many hands a heavy thing may ask for: those within r metres, but never more than six. With twelve people about, half of them may look on without making it hopeless */
  hands(r) { let n = 0; for (const p of this.people) if (Math.hypot(p.x, p.z) < r) n++; return Math.min(6, Math.max(1, n)); }
  /** how many of those who are at it have arrived. seat = the table tid -> 2. Whoever only watches from afar is not needed */
  need(table) { let all = 0, there = 0; for (const p of this.people) if (Math.hypot(p.x, p.z) < 26 || table[p.tid]) { all++; if (table[p.tid] === 2) there++; } return { all: Math.max(1, all), there, done: there > 0 && there >= all }; }
  H(x, z) { return this.ctx.field.height(this.x + x, this.z + z) - this.y; }
  at(d, q) { const x = this.dx * d + this.rx * q, z = this.dz * d + this.rz * q; return { x, z, y: this.H(x, z) }; }
  /** turn of an object so that its own +z looks along d ( ahead ), plus a */
  face(a = 0) { return Math.atan2(this.dx, this.dz) + a; }
  add(o, x = 0, y = 0, z = 0, parent = this.root) { o.position.set(x, y, z); parent.add(o); return o; }
  /** things grow solid only once nobody stands in them */
  settle(o) { if (o.c || o.off) return; const { x, z, r } = o.make, b = this.ctx.player.body.p; if (Math.hypot(wrapD(b.x - this.x) - x, wrapD(b.z - this.z) - z) < r + .42 && !o.sure) return; o.c = o.make(); }
  gone(o) { o.off = true; if (o.c) { this.ctx.colliders.remove(o.c); o.c = null; } }
  thing({ x, y = 1, z, r = 1.7, text, what, when = () => true, any = false }) { const G = this, t = { x: wrap(this.x + x), y: this.y + y, z: wrap(this.z + z), r, id: 'quest', set(a, b, c) { t.x = wrap(G.x + a); t.y = G.y + b; t.z = wrap(G.z + c); }, when: () => !G.old && (G.live || any) && when(), text: typeof text === 'function' ? text : () => text, use: () => G.act(typeof what === 'function' ? what() : what) }; (this.ctx.interactables ??= []).push(t); this.things.push(t); return t; }
  act(what) { if (what !== undefined && what !== null) this.hooks.act(this.i, what); }
  sound(name, x, y, z, gain = 1, opts) { if (this.age < .6) return; try { this.ctx.audio?.oneShot?.(name, { x: this.x + x, y: this.y + y, z: this.z + z }, gain, opts); } catch { /* sound is optional */ } }
  note(text, x = 0) { if (this.near < 60) this.hooks.note(text, x); }
  /** one step of the ladder, x = 0..1 of the way: a knock that is higher the nearer one is, on a beat. Several at once come one after the other, never on top of each other */
  tick(x, X, Y, Z, gain = 1) {
    if (this.age < .6) return; x = clamp(x); const now = performance.now() / 1000, at = Math.max(now, this.beat ?? 0), wait = at - now; this.beat = at + BEAT * (1 - .25 * x); if (wait > 1.6) return; this.ticks = (this.ticks ?? 0) + 1;
    this.hooks.step(this.i, x, this.x + X, this.y + Y, this.z + Z, wait, gain * (.85 + .45 * x), pitch(x));
  }
  slip(X, Y, Z, x = .5) { this.sound('slip', X, Y, Z, .9, { rate: .82 + .4 * clamp(x) }); }
  /** k of `of` parts are right. Sounds only what has changed. slip: losing some is heard once ( false: not at all, best: only new records count ), calm: seconds it must hold before it counts */
  progress(id, k, of, X, Y, Z, { slip = true, best = false, calm = 0, from = 0, upto = 1 } = {}) {
    const L = this.ladder ??= new Map(); let s = L.get(id); if (!s) L.set(id, s = { k, want: k, at: 0, lost: false }); if (this.age < .6) { s.k = s.want = k; return s; } if (k !== s.want) { s.want = k; s.at = this.age; } if (k === s.k || this.age - s.at < calm) return s;
    if (k > s.k) { for (let i = s.k + 1; i <= k; i++) this.tick(from + (upto - from) * i / Math.max(1, of), X, Y, Z); s.k = k; s.lost = false; } else if (!best) { if (slip && !s.lost) { s.lost = true; this.slip(X, Y, Z, s.k / Math.max(1, of)); } s.k = k; } return s;
  }
  /** begin this ladder again from below, without a sound */
  again(id, k = 0) { const s = this.ladder?.get(id); if (s) { s.k = s.want = k; s.lost = false; } }
  /** the notice at the way in: what to do here, painted on a board */
  board() {
    const P = this.P, p = this.at(-9.2, -2.2), g = new Group(), c = document.createElement('canvas'); c.width = 1024; c.height = 512; const q = c.getContext('2d'); q.fillStyle = '#000'; q.fillRect(0, 0, 1024, 512); q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; const font = '"Hoefler Text", "Iowan Old Style", Palatino, Georgia, serif'; q.font = `400 92px ${font}`; q.fillText(this.kind.name, 512, 92, 940); q.fillRect(392, 152, 240, 4); q.font = `400 58px ${font}`; const words = this.kind.say.split(' '), rows = ['']; for (const w of words) { const l = rows[rows.length - 1]; if (q.measureText(l + ' ' + w).width > 900) rows.push(w); else rows[rows.length - 1] = (l + ' ' + w).trim(); } rows.forEach((l, k) => q.fillText(l, 512, 312 + (k - (rows.length - 1) / 2) * 76, 960));
    const t = this.tex = new CanvasTexture(c), ink = this.ink = new MeshStandardNodeMaterial({ roughness: .95, alphaTest: .45 }); t.anisotropy = 8; ink.name = 'quest letters'; ink.colorNode = P.letters; ink.opacityNode = texture(t, uv()).r;
    g.add(P.make((W) => { W.set({ tone: .44 }); for (const s of [-1, 1]) W.log([s * .52, -.45, -.03], [s * .52, 1.62, -.03], .045, .038, { seed: 3 + s, seg: 9, layer: P.LAYER.bark }); for (let k = 0; k < 4; k++) W.timber({ x: 0, y: .92 + k * .165, z: .02, hx: .62, hy: .080, hz: .016, seed: 40 + k + this.i * 5, tone: .62 }); })); const m = P.mesh(new PlaneGeometry(1.18, .59), ink, { shadow: false }); m.position.set(0, 1.17, .0385); g.add(m); g.rotation.y = this.yaw - .22; this.add(g, p.x, p.y, p.z); for (const s of [-1, 1]) this.solid.circle(p.x + Math.cos(g.rotation.y) * .52 * s, p.z - Math.sin(g.rotation.y) * .52 * s, .07, p.y - .3, p.y + 1.7, false);
  }
  /** once a frame, before the kind works. all = everybody on the walk */
  update(dt, all, live) {
    this.age += dt; this.live = live; const l = this.people; l.length = 0; let n = 0, me = 1e9; for (const p of all) { const x = wrapD(p.x - this.x), z = wrapD(p.z - this.z), d = Math.hypot(x, z); if (p.self) me = d; if (d > 70 || p.away) continue; n++; const o = p.at ??= {}; o.tid = p.tid; o.x = x; o.z = z; o.y = p.y - this.y; o.yaw = p.yaw; o.eye = p.eye; o.speed = p.speed; o.vx = p.vx; o.vz = p.vz; o.air = p.air; o.self = p.self; o.name = p.name; o.d = x * this.dx + z * this.dz; o.q = x * this.rx + z * this.rz; l.push(o); }
    this.n = Math.max(1, n); this.near = me; for (const o of this.solids) if (!o.c) this.settle(o); return l;
  }
  dispose() { const I = this.ctx.interactables; for (const t of this.things) { const k = I.indexOf(t); if (k >= 0) I.splice(k, 1); } for (const o of this.solids) this.gone(o); this.kindly?.dispose?.(); const A = this.ctx.modules.places?.anchors, k = A?.indexOf(this.root) ?? -1; if (k >= 0) A.splice(k, 1); this.root.removeFromParent(); this.root.traverse((o) => { if (o.isMesh) { o.dispatchEvent({ type: 'dispose' }); if (!o.userData.shared) o.geometry.dispose(); } }); this.tex.dispose(); this.ink.dispose(); }
}
const V = new Vector3();
