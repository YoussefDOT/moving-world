// weather.js - what the small weather of src/sky/weather.js sounds like: a gust that crosses the crowns, and a short soft shower.
// Reads ctx.weather { rain, gust } ( 0..1, may be missing ) and hears of a gust 1.5 s before it starts ( event 'weather' ), so animals can fall silent first.
// Rain is made of what it falls on: leaves in the trees around ( four placed loops ), grass, open water, and the hood of the walker. No thunder. Then a minute of dripping leaves.
const { min, max, log10, hypot } = Math, clamp = (x, a = 0, b = 1) => min(b, max(a, x)), ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, OFF = -99, lin = (db) => 10 ** ((db + 23) / 20);
const LEAD = 1.5, RISE = 3.5, FALL = 7, SPEED = 13, PUSH = 4.6;          // seconds, m/s the gust travels, m/s it adds to the wind
export class Weather {
  constructor(engine, world, land) {
    this.e = engine; this.w = world; this.land = land; this.rain = 0; this.gust = null; this.now = 0; this.drip = 0; this.dry = 99; this.still = 0; this.skitter = 0; this.cam = { x: 0, z: 0 };
    this.grass = engine.bed('rainGrass'); this.hood = engine.bed('rainHood', 'foot'); this.after = engine.bed('leafDrip');
    // as many leaves on a side as there are trees heard from it ( landscape.js, sector )
    this.leaf = [0, 1, 2, 3].map(() => engine.add({ bed: 'rainLeaf', x: 0, y: 0, z: 0, lufs: OFF, occlude: false })); this.water = [0, 1].map(() => engine.add({ bed: 'rainWater', x: 0, y: 0, z: 0, lufs: OFF, occlude: false }));
  }
  // event 'weather'
  start(e) { if (e?.id === 'gust') { this.gust = { t: 0, dur: (e.dur ?? 16) - LEAD }; this.skitter = 0; } if (e?.id === 'sunshower') for (const n of ['rainLeaf', 'rainGrass', 'rainHood', 'leafDrip', 'rainWater']) this.e.bedBuffer(n, 2); }
  // extra wind at a place, m/s: the front comes from upwind and has a real speed, so far crowns speak first ( as early as the event allows ) and the ones behind you last. dx, dz = where the wind blows to
  push(x, z, dx, dz) { const g = this.gust; if (!g) return 0; const t = g.t - LEAD - max(-LEAD + .1, ((x - this.cam.x) * dx + (z - this.cam.z) * dz) / SPEED); return t <= 0 || t >= g.dur ? 0 : ease(t / RISE) * ease((g.dur - t) / FALL) * PUSH; }
  update(dt, cam, W, { room = 0, over = false } = {}) {
    const E = this.e, r = this.rain = W?.rain ?? 0, g = this.gust; this.cam.x = cam.x; this.cam.z = cam.z; if (g && (g.t += dt) > g.dur + LEAD + 6) this.gust = null;
    // everybody waits: from the moment the gust is on its way until it has begun to fall, through the shower, and a good while after it
    this.dry = r > .03 ? 0 : this.dry + dt; const hold = g ? (g.t < LEAD + g.dur - FALL * .8 ? 1 : 0) : 0, after = 1 - ease((this.dry - 9) / 34); this.still += (max(hold, r > .03 ? 1 : after) - this.still) * min(1, dt * (hold || r > .03 ? 4 : 1));
    this.drip = clamp(this.drip + (r > .03 ? r * dt / 14 : -dt / 70)); if (r <= 0 && this.drip <= 0 && !this.wasOn) return; this.wasOn = r > 0 || this.drip > 0;
    if ((this.acc = (this.acc ?? 1) + dt) > .2) { this.acc = 0; const crown = (k) => { const l = this.land.tree[k].e.lufs; return l < -90 ? 0 : clamp(10 ** ((l + 34) / 10)); }, can = clamp(max(this.w.canopy?.(cam.x, cam.z) ?? .1, (crown(0) + crown(1) + crown(2) + crown(3)) * .2)), out = 1 - room, held = clamp(this.drip * 1.6), P = 10 * log10(max(r, 1e-3)); this.can = can;
      E.setBed(this.grass, r > .004 ? lin(-35 + 1.2 * P + 10 * log10(1 - .72 * can * held)) * (over ? .35 : 1) : 0, .6); E.setBed(this.hood, r > .004 ? lin(-35.5 + P) * (1 - .65 * can) * out * out : 0, .5);
      E.setBed(this.after, this.drip > .01 ? lin(-37 + 10 * log10(this.drip * (.06 + can))) * (1 - .5 * r) * out : 0, 1.2);
      for (let k = 0; k < 4; k++) { const q = this.leaf[k], T = this.land.tree[k], x = cam.x + Math.cos(T.a) * 9, z = cam.z + Math.sin(T.a) * 9, c = r > .004 ? clamp(max(this.w.canopy?.(x, z) ?? .1, crown(k))) : 0, want = c > .02 ? -32 + 1.1 * P + 10 * log10(c * (.35 + .65 * held)) : OFF; q.x = x; q.z = z; q.y = this.w.heightAt(x, z) + 6; q.lufs = q.lufs < -90 || want < -90 ? want : q.lufs + (want - q.lufs) * .4; }
      for (let k = 0; k < 2; k++) { const q = this.water[k], s = this.land.shore[k], near = over || s.lufs > -60; if (r < .004 || !near) { q.lufs = OFF; continue; } q.x = over ? cam.x + (k ? 3 : -3) : s.x; q.z = over ? cam.z : s.z; q.y = over ? cam.y - 1 : s.y; const d = hypot(q.x - cam.x, q.z - cam.z); q.lufs = -35 + P + 1.5 * clamp(1 - d / 12); } } }
}
