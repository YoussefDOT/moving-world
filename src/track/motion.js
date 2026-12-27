// motion.js - from 30 uneven readings a second to a movement without steps. Two halves:
//   take( z, t )       a reading, true at time t. Corrects what we believe about place and speed: gently when you hold still ( the rest is camera noise ), at once when you move.
//   show( now, dt )    asked for every drawn frame. Carries the movement on to this very moment and glides there: place and speed are both continuous, whatever the camera does.
// So a late or missing picture is bridged, never shown as a stop and a jump. Seconds everywhere.
const { exp, min, max, sqrt, abs } = Math, ss = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
export class Motion {
  /** n values. noise: how much a resting value flickers with a good camera; the real figure is learned, a cheap camera in a dim room can be four times worse. free: values that move on their own ( finger joints ), otherwise they share one judgement ( a place, a turn ). quat: a rotation */
  constructor(n, { noise, lo = .16, hi = .93, run = .19, hold = .08, slow = 24, fast = 44, free = false, quat = false }) { Object.assign(this, { n, noise, lo, hi, run, hold, slow, fast, free, quat }); this.x = new Float64Array(n); this.v = new Float64Array(n); this.p = new Float64Array(n); this.pv = new Float64Array(n); this.e = new Float64Array(n); this.w = new Float64Array(n).fill(slow); this.t = null; this.fresh = true; this.rest = noise * .5; this.en = 0; this.a = new Float64Array(n); this.b = new Float64Array(n); }
  reset() { this.t = null; this.fresh = true; }
  take(z, t, calm = 1) {
    for (let i = 0; i < this.n; i++) if (!Number.isFinite(z[i])) return; const { x, v, e, n } = this; let s = 1; if (this.quat) { let d = 0; const r = this.t === null ? this.p : x; for (let i = 0; i < n; i++) d += r[i] * z[i]; s = d < 0 ? -1 : 1; }
    if (this.t === null || t - this.t > .4) { for (let i = 0; i < n; i++) { x[i] = this.a[i] = this.b[i] = z[i] * s; v[i] = 0; e[i] = 0; } this.t = t; return; } const dt = t - this.t; if (dt < .004) return; this.t = t;
    // what is left of the speed after dt: a hand does not fly on for ever
    const keep = exp(-dt / this.hold), go = this.hold * (1 - keep), k = min(1, dt * 30), floor = this.noise * .5; let all = 0, sum = 0; for (let i = 0; i < n; i++) { const r = z[i] * s - (x[i] + v[i] * go); const zz = z[i] * s - 2 * this.a[i] + this.b[i]; sum += zz * zz / 6; this.b[i] = this.a[i]; this.a[i] = z[i] * s; e[i] += (r - e[i]) * .5; all += r * r * .6 + e[i] * e[i] * .4 + (v[i] * dt * .5) ** 2; } all = sqrt(all);
    // the camera's own flicker: what zigzags from picture to picture. Real movement hardly does, so the quietest moments of the last seconds tell
    { this.en += ((this.free ? sum / n : sum) - this.en) * .22; const m = sqrt(this.en), f = this.rest; this.rest = min(floor * 4, max(floor, f + (m - f) * (m < f ? .20 : .0022))); } const noise = this.rest * 2 * calm;
    for (let i = 0; i < n; i++) { const xp = x[i] + v[i] * go, r = z[i] * s - xp, m = this.free ? sqrt(r * r * .6 + e[i] * e[i] * .4 + (v[i] * dt * .5) ** 2) : all, live = ss((m / noise - .7) / 2.6), a = 1 - (1 - (this.lo + (this.hi - this.lo) * live)) ** k, b = a * a / (2 - a); x[i] = xp + a * r; v[i] = v[i] * keep + b * r / dt; this.w[i] += (this.slow + (this.fast - this.slow) * live - this.w[i]) * .5; }
    if (this.quat) { let l = 0; for (let i = 0; i < n; i++) l += x[i] * x[i]; l = 1 / sqrt(l || 1); for (let i = 0; i < n; i++) x[i] *= l; }
  }
  show(now, dt, ahead = 0) {
    const { x, v, p, pv, n, run } = this; if (this.t === null) return p; const tau = min(.20, max(0, now - this.t + ahead)), keep = exp(-tau / run), go = run * (1 - keep);
    if (this.fresh) { this.fresh = false; for (let i = 0; i < n; i++) { p[i] = x[i] + v[i] * go; pv[i] = 0; } }
    else for (let i = 0; i < n; i++) { const w = this.w[i], gv = v[i] * keep, goal = x[i] + v[i] * go, er = p[i] - (goal - gv * dt), ev = pv[i] - gv, j = ev + w * er, k = exp(-w * dt); p[i] = goal + (er + j * dt) * k; pv[i] = gv + (ev - w * j * dt) * k; }
    if (this.quat) { let l = 0; for (let i = 0; i < n; i++) l += p[i] * p[i]; l = 1 / sqrt(l || 1); for (let i = 0; i < n; i++) { p[i] *= l; pv[i] *= l; } } return p;
  }
}
void abs;
