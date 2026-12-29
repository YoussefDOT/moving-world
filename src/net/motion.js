// motion.js - from uneven packets to a person who walks smoothly. Shows everybody a moment in the past, just long enough that the next packet is nearly always there.
//   take( state )            a packet has come, at local time `now` ( ms )
//   show( now, dt, out )     where this person is for the frame being drawn. Place and speed are continuous: between two packets a curve through both places with both speeds,
//                            after the last one a step or so further in the same direction that comes to rest by itself, and any correction is spread over a fifth of a second
import { wrapD } from '../world/wrap.js'; import { makeState } from './state.js';
const N = 32, TAU = Math.PI * 2, lerp = (a, b, k) => a + (b - a) * k, clamp = (x, a, b) => x < a ? a : x > b ? b : x, arc = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; }, beatD = (a) => { a = (a + 32) % 64; return a < 0 ? a + 32 : a - 32; };
export const LATE = { least: 60, most: 400, spare: 25, ahead: 260 };       // ms
export class Motion {
  constructor() { this.q = Array.from({ length: N }, makeState); this.at = new Float64Array(N); this.n = 0; this.head = -1; this.lag = 100; this.off = null; this.off2 = Infinity; this.offT = 0; this.gap = 50; this.clock = null; this.fresh = true; this.e = { x: 0, y: 0, z: 0, yaw: 0, beat: 0 }; this.ev = { x: 0, y: 0, z: 0 }; this.last = { x: 0, y: 0, z: 0, yaw: 0, beat: 0, vx: 0, vy: 0, vz: 0 }; this.lost = 0; this.count = 0; this.jump = false; this.wasOver = false; this.seen = -1; }
  slot(i) { return this.q[((this.head - i) % N + N) % N]; } when(i) { return this.at[((this.head - i) % N + N) % N]; }
  take(s, now) {
    if (this.head >= 0) { const d = (s.seq - this.slot(0).seq) << 16 >> 16; if (d <= 0) return false; this.lost += d - 1; } this.count++;
    // the quickest packets tell how the two clocks differ; what is later than that is the network being uneven
    const o = now - s.t; if (this.off === null || Math.abs(o - this.off) > 5000) { this.off = o; this.off2 = o; this.offT = now; this.late = 0; this.dev = 15; }
    if (o < this.off) this.off = o; if (o < this.off2) this.off2 = o; if (now - this.offT > 10000) { this.off = this.off2; this.off2 = Infinity; this.offT = now; }        // clocks drift: forget the oldest ten seconds
    const late = o - this.off; this.dev = late > this.dev ? late : this.dev + (late - this.dev) * .02; let t = s.t + this.off; if (this.head >= 0) { t = Math.max(t, this.when(0) + 1); const g = clamp(t - this.when(0), 5, 300); this.gap += (g - this.gap) * .1; }
    this.head = (this.head + 1) % N; Object.assign(this.q[this.head], s); this.at[this.head] = t; this.n = Math.min(N, this.n + 1); return true;
  }
  shift(dx, dz) { for (const s of this.q) { s.x += dx; s.z += dz; } this.last.x += dx; this.last.z += dz; }
  // near: where the viewer is, so that the right copy of the round world is used
  show(now, dt, out, near) {
    if (!this.n) return false; const want = clamp(this.gap * 1.15 + this.dev + LATE.spare, LATE.least, LATE.most); this.lag += (want - this.lag) * (1 - Math.exp(-dt * (want > this.lag ? 4 : .35)));                   // wait longer at once, shorter only slowly
    const t = now - this.lag; let i = 0; while (i < this.n - 1 && this.when(i) > t) i++; const a = this.slot(i), ta = this.when(i), L = this.last; this.jump = false;
    let x, y, z, yaw, pitch, beat, eye, depth, climb, vx, vy, vz, k = 0, b = null;
    if (i > 0 && t >= ta) { b = this.slot(i - 1); const h = Math.max(1, this.when(i - 1) - ta) / 1000; k = clamp((t - ta) / 1000 / h, 0, 1); const dx = wrapD(b.x - a.x), dy = b.y - a.y, dz = wrapD(b.z - a.z);
      if (b.cut !== a.cut || Math.hypot(dx, dy, dz) > 4 + 14 * h) { const s = k < .999 ? a : b; x = s.x; y = s.y; z = s.z; vx = s.vx; vy = s.vy; vz = s.vz; }                                                          // was put somewhere else: never slide there
      else { const u = k * k, w = u * k, h1 = w - 2 * u + k, h2 = 3 * u - 2 * w, h3 = w - u, d1 = 3 * u - 4 * k + 1, d2 = (6 * k - 6 * u) / h, d3 = 3 * u - 2 * k, c = Math.min(1, 1.6 * Math.hypot(dx, dz) / Math.max(1e-3, h * Math.max(Math.hypot(a.vx, a.vz), Math.hypot(b.vx, b.vz))) + .1);   // c: pushing against a wall has speed but goes nowhere
        const ax = a.vx * h * c, az = a.vz * h * c, ay = a.vy * h, bx = b.vx * h * c, bz = b.vz * h * c, by = b.vy * h; x = a.x + h2 * dx + h1 * ax + h3 * bx; z = a.z + h2 * dz + h1 * az + h3 * bz; y = a.y + h2 * dy + h1 * ay + h3 * by; vx = d2 * dx + (d1 * ax + d3 * bx) / h; vz = d2 * dz + (d1 * az + d3 * bz) / h; vy = d2 * dy + (d1 * ay + d3 * by) / h; }
      yaw = a.yaw + arc(b.yaw - a.yaw) * k; pitch = lerp(a.pitch, b.pitch, k); beat = a.beat + beatD(b.beat - a.beat) * k; eye = lerp(a.eye, b.eye, k); depth = lerp(a.depth, b.depth, k); climb = a.state === b.state ? lerp(a.climb, b.climb, k) : a.climb; }
    else { // nothing newer: walk on a little, slower and slower, then stand
      const over = Math.max(0, t - ta), T = LATE.ahead / 1000, s = T * (1 - Math.exp(-over / 1000 / T)), f = Math.exp(-over / 1000 / T), up = a.state === 'air' ? 0 : 1; x = a.x + a.vx * s; z = a.z + a.vz * s; y = a.y + (up ? a.vy * s : 0); vx = a.vx * f; vz = a.vz * f; vy = a.vy * f; yaw = a.yaw; pitch = a.pitch; eye = a.eye; depth = a.depth; climb = a.climb; const p = i > 0 ? null : this.n > 1 ? this.slot(1) : null, r = p ? beatD(a.beat - p.beat) / Math.max(.01, (ta - this.when(1)) / 1000) : 0; beat = a.beat + (a.moving ? clamp(r, 0, 4) * s : 0); }
    x = near.x + wrapD(x - near.x); z = near.z + wrapD(z - near.z);
    // A late packet may bend the path that was already shown. The difference is kept and melts away, so nobody ever jumps
    const E = this.e, V = this.ev, s = k >= .5 && b ? b : a, moved = Math.hypot(wrapD(x - (L.x + L.vx * dt)), y - (L.y + L.vy * dt), wrapD(z - (L.z + L.vz * dt)));
    if (this.fresh || s.cut !== this.cut || moved > 6) { this.jump = true; this.fresh = false; E.x = E.y = E.z = E.yaw = E.beat = V.x = V.y = V.z = 0; }
    else if (this.wasOver && b || !b && !this.wasOver && moved > .02) { E.x = wrapD(L.x + L.vx * dt - x); E.y = L.y + L.vy * dt - y; E.z = wrapD(L.z + L.vz * dt - z); E.yaw = arc(L.yaw - yaw); E.beat = beatD(L.beat - beat); }
    this.cut = s.cut; this.wasOver = !b; const m = Math.exp(-dt * Math.min(9, 3 / (Math.hypot(E.x, E.y, E.z) + 1e-6))), ox = E.x, oy = E.y, oz = E.z; E.x *= m; E.y *= m; E.z *= m; E.yaw *= m; E.beat *= m; const q = 1 / Math.max(dt, 1e-3);
    out.x = L.x = x + E.x; out.y = L.y = y + E.y; out.z = L.z = z + E.z; L.vx = vx + (E.x - ox) * q; L.vy = vy + (E.y - oy) * q; L.vz = vz + (E.z - oz) * q; out.vx = L.vx; out.vy = L.vy; out.vz = L.vz; out.yaw = L.yaw = yaw + E.yaw; out.beat = L.beat = beat + E.beat; out.pitch = pitch; out.eye = eye; out.depth = depth; out.climb = climb; out.speed = Math.hypot(L.vx, L.vz);
    out.state = s.state; out.bench = s.bench; out.moving = s.moving; out.away = s.away; out.loud = s.loud; out.hold = s.hold; out.shown = s.shown; out.short = s.short; out.act = s.act; out.actT = s.act ? s.actT + Math.max(0, t - (s === b ? this.when(i - 1) : ta)) / 1000 : 0; if (s.act) { out.ax = near.x + wrapD(s.ax - near.x); out.ay = s.ay; out.az = near.z + wrapD(s.az - near.z); } return true;
  }
}
