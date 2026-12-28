// Holds 60 fps by moving the internal resolution, slowly. It listens to frames that really arrive late, not to GPU milliseconds:
// at a paced 60 Hz an Apple GPU lowers its clock and every frame looks expensive, which used to drop the resolution for nothing.
import { flags } from '../core/config.js';
export const TIERS = [0.5, 0.6, 2 / 3, 0.75, 0.85, 1];   // never below 0.6: distant grass turns to mush while walking. Only the lighter graphics settings may use the first one ( floor = 0 )
export class Governor {
  constructor(ctx, pipe) { this.ctx = ctx; this.pipe = pipe; this.on = flags.scale == null; this.last = 0; this.n = this.late = 0; this.clean = 0; this.hold = 5; this.barred = TIERS.map(() => 0); this.t = 0; this.floor = 1; this.heavy = 0; }
  tier() { return TIERS.reduce((b, t, k) => (Math.abs(t - this.pipe.scale) < Math.abs(TIERS[b] - this.pipe.scale) ? k : b), 0); }
  go(i) { this.ctx.quality.scale = TIERS[i]; this.pipe.setScale(TIERS[i]); this.n = this.late = 0; this.clean = 0; this.hold = 3; }
  // ts: raw frame time stamp in ms, period: the display's refresh period in seconds
  frame(ts, period) {
    const dt = (ts - this.last) / 1000; this.last = ts; if (!this.on || document.hidden || !(dt > 0) || dt > .25) return;     // tab switches and resting frames say nothing
    this.t += dt; if ((this.hold -= dt) > 0) return; this.n++; if (dt > period * 1.5) this.late++; if (this.n < 120) return;
    const share = this.late / this.n, i = this.tier(); this.n = this.late = 0;
    if (share > .08 && i <= this.floor) this.heavy++;                                                                      // nothing left to give: the menu may say that there are lighter pictures
    if (share > .08 && i > this.floor) { this.barred[i] = this.t + 90; this.go(i - 1); }                                             // about two seconds of real stutter
    else if (share < .01) { if (++this.clean >= 3 && i < TIERS.length - 1 && this.t > this.barred[i + 1] && this.ctx.stats.gpu < period * 1000 * 1.02) this.go(i + 1); } else this.clean = 0;
  }
}
