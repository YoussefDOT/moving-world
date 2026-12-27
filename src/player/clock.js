// Snaps rAF jitter to whole display refreshes. Report 04.
const snapHz = (p) => { for (const hz of [60, 120, 75, 90, 100, 144, 165, 240, 30]) if (Math.abs(p * hz - 1) < 0.04) return 1 / hz; return p; };
export class FrameClock {
  constructor(hz = 60) { this.last = 0; this.per = 1 / hz; this.err = 0; this.h = []; }
  tick(ts) {
    let dt = (ts - this.last) / 1000; this.last = ts; if (!(dt > 0) || dt > 0.25) return this.per;
    if (this.h.length < 90) { this.h.push(dt); if (this.h.length === 90) this.per = snapHz(this.h.slice().sort((a, b) => a - b)[45]); }
    const n = Math.round(dt / this.per), s = n * this.per;
    if (n >= 1 && Math.abs(dt - s) < 0.003) { this.err += dt - s; const c = Math.max(-2e-4, Math.min(2e-4, this.err)); this.err -= c; dt = s + c; }
    return Math.min(dt, 0.05);
  }
}
