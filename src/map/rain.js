// rain.js - drops on the parchment. Each one lands, spreads along the fibres for a moment and leaves a dark spot that dries from its edge. Nothing here knows pictures: it fills one number per square ( chart.js, 256 x 256 ).
import { N } from './chart.js'; import { SHEET, INNER } from './places.js';
const { exp, min, max, hypot, floor, ceil, random } = Math, PX = N / INNER * SHEET.px;                                       // squares over the whole sheet, rim included
export class Rain {
  constructor() { this.wet = new Float32Array(N * N); this.any = 0; this.drops = []; this.due = 0; this.hits = 0; this.clock = 0; }
  /** a drop at x, y ( 0..1 over the sheet ), r = metres it will spread, on a sheet `size` metres wide */
  land(x, y, r, size) { if (this.drops.length > 40) return; this.drops.push({ x: (x * SHEET.px - SHEET.rim) / INNER * N, y: (y * SHEET.px - SHEET.rim) / INNER * N, r: r / size * PX, t: 0, a: random() * 6.283 }); this.hits++; this.any = 1; }
  /** rate: drops a second. true while something changes */
  update(dt, rate, size) {
    this.hits = 0; for (this.due += rate * dt; this.due > 1; this.due--) { const s = random(); this.land(random(), random(), .0022 + .0042 * s * s * s, size); } if (!this.any) return false; const W = this.wet, k = exp(-dt / 17), sub = dt * .012; let live = 0; for (let i = 0; i < N * N; i++) { const v = W[i]; if (v > 0) { const q = max(0, v * k - sub); W[i] = q; if (q > 0) live = 1; } }
    for (let i = this.drops.length - 1; i >= 0; i--) { const d = this.drops[i]; d.t += dt; const g = 1 - exp(-d.t / .16), r = d.r * (.35 + .65 * g), n = ceil(r + 2), x0 = floor(d.x), y0 = floor(d.y); for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const X = x0 + a, Y = y0 + b; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const e = hypot(X + .5 - d.x, Y + .5 - d.y), v = min(1, max(0, (r - e) / 1.5 + .5)); if (v > W[Y * N + X]) W[Y * N + X] = v; } live = 1; if (d.t > .8) this.drops.splice(i, 1); } this.any = live; return true;
  }
}
