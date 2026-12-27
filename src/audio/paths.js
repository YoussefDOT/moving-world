// paths.js - what stands between two places: hills, walls, closed doors, the rock over a mine. One answer for voices and for every sound other people make.
//
//   between(ax, ay, az, bx, by, bz, out) -> out { db, lp, k, x, y, z }      a = ear, b = source ( both already the images that belong together )
//     db 0 .. -30 = what it costs, lp = highest frequency that still comes through, k 0..1 = how much of it arrives through the opening at x, y, z instead of straight
// Sound takes the best of three ways: straight through what is in the way, over the top of it, or round by the door. Queries do not allocate.
import { ridge, maekawa, near, len } from './engine.js'; import { LANDMARKS } from '../world/data.js';
const { min, max, abs, sqrt, floor, log10, sin, cos, PI } = Math, clamp = (x, a, b) => min(b, max(a, x)), ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const S = 4096, H = 2048, CELL = 8, NC = 512, BOX = 1, FIELD = 2, DOME = 3, wrapD = d => d - S * floor(d / S + .5);
export const OUT = 0, HOUSE = 1, MINE = 2, TOWER = 3, UNDER = 4;
// bending round an edge: `delta` metres longer than straight. Maekawa's law, but it starts from nothing instead of from 5 dB, so nobody hears a hill switch on
export const bend = delta => delta <= 0 ? 0 : maekawa(delta) * ease(0, .05, delta), bendLP = delta => delta <= .001 ? 20000 : clamp(343 / (2 * delta) * 1.6, 520, 20000);
export const makeWay = () => ({ db: 0, lp: 20000, k: 0, x: 0, y: 0, z: 0, walls: 0 });
export class Paths {
  constructor(ctx, world) { this.c = ctx; this.w = world; this.t0 = new Float32Array(12); this.t1 = new Float32Array(12); this.loss = new Float32Array(12); this.cut = new Float32Array(12); this.top = new Float32Array(12); this.seen = new Array(12).fill(null); this.n = 0;
    const T = LANDMARKS?.Tower, a = 80 * PI / 180; this.gates = T ? [{ room: TOWER, x: T[0] + sin(a) * 4.8, z: T[1] - cos(a) * 4.8, y: null, open: 1 }] : []; this.door = { room: HOUSE, x: 0, y: 0, z: 0, open: 1 }; }
  // which closed place a head is in. The listener's reverb has its own rules ( index.js, rooms ), this one only asks: are the two of them in the same place?
  room(x, y, z) { const c = this.c, f = c.field, list = c.zones?.list; const t = f?.tunnel?.(x, z); if (t && t.d < t.w + .5 && y - t.y > -.5 && y - t.y < 3 && t.s > .6) return MINE;
    if (list) for (let i = 0; i < list.length; i++) { const q = list[i]; if (q.kind === 'mine') continue; const dx = wrapD(x - q.X), dz = wrapD(z - q.Z); if (abs(dx) + abs(dz) < 60 && q.inside(dx, y - 1.2, dz) > .5) return q.kind === 'tower' ? TOWER : /mine|cave|cellar|cool|spring/.test(q.kind) ? UNDER : HOUSE; }
    const h = this.w.heightAt(x, z), T = LANDMARKS?.Tower; if (T && len(wrapD(x - T[0]), wrapD(z - T[1])) < 4.6 && y - h < 24 && y - h > -1) return TOWER; return h - y > .6 ? UNDER : OUT; }
  hit(t0, t1, loss, cut, top) { let i = this.n; if (i >= 12) return; while (i > 0 && this.t0[i - 1] > t0) { this.t0[i] = this.t0[i - 1]; this.t1[i] = this.t1[i - 1]; this.loss[i] = this.loss[i - 1]; this.cut[i] = this.cut[i - 1]; this.top[i] = this.top[i - 1]; i--; } this.t0[i] = t0; this.t1[i] = t1; this.loss[i] = loss; this.cut[i] = cut; this.top[i] = top; this.n++; }
  // the part of a line between two faces, cut down face by face
  slab(p, v, lo, hi) { if (abs(v) < 1e-7) return p >= lo && p <= hi; let m = (lo - p) / v, n = (hi - p) / v; if (m > n) { const o = m; m = n; n = o; } if (m > this.a) this.a = m; if (n < this.b) this.b = n; return this.b > this.a; }
  // every box, boulder and door leaf the straight line runs through, in order. Reads the collider cells as they are: asking the world politely ( near ) would grow trees at the other end
  scan(ax, ay, az, bx, by, bz, D) { this.n = 0; const W = this.c.colliders, cells = W?.cells; if (!cells || D < .3) return; const dx = bx - ax, dy = by - ay, dz = bz - az, steps = min(40, Math.ceil(D / 4)); let last = -1, ns = 0;
    for (let s = 0; s <= steps; s++) { const u = s / steps, i = floor((ax + dx * u + H) / CELL) & (NC - 1), j = floor((az + dz * u + H) / CELL) & (NC - 1), k = j * NC + i; if (k === last) continue; last = k; const l = cells[k]; if (!l) continue;
      for (let q = 0; q < l.length; q++) { const c = l[q], t = c.t; if (t !== BOX && t !== DOME && t !== FIELD) continue; const y1 = c.y1 + max(0, c.rise); if (y1 - c.y0 < .45 && c.hx * c.hz < 1) continue; if (c.hx < .3 && c.hz < .3) continue;                      // a post or a shelf hides nobody
        const px = wrapD(ax - c.x), pz = wrapD(az - c.z), lx = px * c.c - pz * c.sn, lz = px * c.sn + pz * c.c, vx = dx * c.c - dz * c.sn, vz = dx * c.sn + dz * c.c, r = t === BOX ? 1 : .86; this.a = 0; this.b = 1;
        if (!this.slab(lx, vx, -c.hx * r, c.hx * r) || !this.slab(lz, vz, -c.hz * r, c.hz * r) || !this.slab(ay, dy, c.y0, t === BOX ? y1 : c.y0 + (y1 - c.y0) * .85)) continue; const a = this.a, b = this.b; if ((b - a) * D < .01) continue;
        let dup = false; for (let m = 0; m < ns; m++) if (this.seen[m] === c) { dup = true; break; } if (dup) continue; if (ns < 12) this.seen[ns++] = c;
        const leaf = !!c.door, thin = min(c.hx, c.hz) < .09, wood = c.mat?.surface === 'wood'; this.hit(a, b, leaf ? 11 : thin ? 9 : wood ? 14 : 17, leaf ? 850 : thin ? 1200 : wood ? 620 : 430, y1); } }
    for (let m = 0; m < ns; m++) this.seen[m] = null; }
  // the way through one opening: longer, bent, and dull while the door is closed. Gentler than the edge of a hill: a room full of voice speaks out of its door in every direction
  gate(q, y, open, ax, ay, az, bx, by, bz, D, more0 = 0) { const x = near(q.x, ax), z = near(q.z, az), more = max(0, len(x - ax, y - ay, z - az) + len(bx - x, by - y, bz - z) - D), w = 1.5 + min(10, 3.4 * sqrt(more)) + 13 * (1 - open) + more0; if (w < this.best) { this.best = w; this.g = q; this.gy = y; this.bl = 850 * (max(1100, 9000 / (1 + 1.3 * more)) / (1 + more0 * .25) / 850) ** open; } }
  between(ax, ay, az, bx, by, bz, o) {
    const D = len(bx - ax, by - ay, bz - az); o.db = 0; o.lp = 20000; o.k = 0; o.x = bx; o.y = by; o.z = bz; o.walls = 0; if (D < .5) return o;
    const A = this.room(ax, ay, az), B = this.room(bx, by, bz), inside = A !== OUT && A === B, open = A === OUT && B === OUT;
    // straight on: walls first ( boxes that touch count once, the heaviest of them )
    this.scan(ax, ay, az, bx, by, bz, D); let loss = 0, lp = 20000; for (let i = 0; i < this.n;) { let e = this.t1[i], L = this.loss[i], c = this.cut[i], top = this.top[i], j = i + 1; const s = this.t0[i]; while (j < this.n && (this.t0[j] - e) * D < .2) { e = max(e, this.t1[j]); if (this.loss[j] > L) { L = this.loss[j]; c = this.cut[j]; } top = max(top, this.top[j]); j++; } i = j;
      if (open) { const m = (s + e) / 2, up = top - (ay + (by - ay) * m) + .05, d1 = max(.3, D * m), d2 = max(.3, D * (1 - m)), over = len(d1, up) + len(d2, up) - d1 - d2; if (bend(over) < L) { L = bend(over); c = max(c, bendLP(over)); } }              // a garden wall is heard over
      loss += loss > 0 ? L * .55 : L; lp = min(lp, c * (loss > L ? .8 : 1)); o.walls++; }
    // then the land. Two people in the same gallery have the hill above them, not between them
    if (!inside && D > 4) { const d = ridge(ax, ay, az, bx, by, bz, this.w.heightAt); if (d > 0) { loss += bend(d) * (open ? 1 : 1.25); lp = min(lp, bendLP(d)); } }
    else if (A === MINE && D > 5) { const f = this.c.field, t = f.tunnel?.((ax + bx) / 2, (az + bz) / 2); if (!t || t.d > t.w + .6) { loss += 5; lp = min(lp, 2200); } }                          // round a bend of the gallery
    loss = min(30, loss); if (loss < .05) return o;
    // or round by the door, if one of them stands inside and the other does not
    if (A !== B) { this.best = 99; this.g = null; const d = this.c.house?.door; if (d && (A === HOUSE || B === HOUSE)) { const q = this.door, a = d.yaw; q.x = d.x + cos(a) * (d.w ?? .9) * .5; q.z = d.z - sin(a) * (d.w ?? .9) * .5; this.gate(q, d.y + 1.2, ease(.03, .9, abs(d.angle ?? 0)), ax, ay, az, bx, by, bz, D); }
      for (let i = 0; i < this.gates.length; i++) { const q = this.gates[i]; if (q.room === A || q.room === B) this.gate(q, q.y ??= this.w.heightAt(q.x, q.z) + 1.3, 1, ax, ay, az, bx, by, bz, D); }
      if (A === MINE || B === MINE) { const M = this.c.colliders?.mouths; if (M) for (let i = 0; i < M.length; i++) { const m = M[i], far = A === MINE ? len(wrapD(m.x - ax), wrapD(m.z - az)) : len(wrapD(m.x - bx), wrapD(m.z - bz)); this.gate(m, m.y + 1.2, 1, ax, ay, az, bx, by, bz, D, .3 * max(0, far - 8)); } }         // a gallery swallows a voice along its length
      const g = this.g, best = this.best, bl = this.bl, gy = this.gy;
      if (g) { const s = 10 ** (-loss / 10), r = 10 ** (-best / 10), k = r / (s + r); loss = -10 * log10(s + r); lp = Math.exp(Math.log(lp) * (1 - k) + Math.log(bl) * k); o.k = k; o.x = near(g.x, ax); o.y = gy; o.z = near(g.z, az); } }
    o.db = -max(0, loss); o.lp = clamp(lp, 320, 20000); return o; }
}
