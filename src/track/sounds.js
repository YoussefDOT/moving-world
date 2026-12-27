// sounds.js - the few sounds hands make, and the small signs of the test at the start. Made here from noise and resonance, like every sound in this world. No tunes.
const SR = 48000, R = Math.random, buf = (s, f) => { const d = new Float32Array(SR * s | 0); f(d); return d; }, ring = (d, at, f0, f1, tau, amp) => { let ph = 0; for (let i = at * SR | 0; i < d.length; i++) { const t = i / SR - at, f = f1 + (f0 - f1) * Math.exp(-t / .03); ph += f / SR * 6.2832; d[i] += Math.sin(ph) * amp * Math.min(1, t * 900) * Math.exp(-t / tau); } };
const burst = (d, at, tau, amp, fc, q, rise = .0004) => { let a = 0, b = 0; const w = 2 * Math.sin(Math.PI * fc / SR), k = 1 / q; for (let i = at * SR | 0; i < d.length; i++) { const t = i / SR - at, e = Math.min(1, t / rise) * Math.exp(-t / tau); if (e < 1e-4 && t > .01) break; const n = (R() * 2 - 1) * e; a += w * b; b += w * (n - a - k * b); d[i] += b * amp; } };
const MAKE = {
  clap: () => buf(.32, (d) => { const f = 1050 + R() * 500; for (const t of [0, .003 + R() * .003, .008 + R() * .004]) burst(d, t, .0045, 1.1, f * (1 + R() * .3), 1.3); burst(d, .010, .030 + R() * .012, .85, f, 1.7); burst(d, .010, .055, .30, 2900, .8); }),
  drop: (k = 0) => buf(.30, (d) => { const f = 620 * 1.09 ** k * (.97 + R() * .06); burst(d, 0, .002, .25, 3800, .8); ring(d, .012, f * .72, f * 1.65, .034, .55); ring(d, .055 + R() * .01, f * 1.1, f * 2.1, .018, .16); }),
  wood: () => buf(.25, (d) => { burst(d, 0, .003, .5, 2100, .9); ring(d, 0, 432, 428, .040, .42); ring(d, 0, 1190, 1180, .018, .22); ring(d, 0, 2230, 2210, .008, .1); }),
  done: () => buf(1.1, (d) => { ring(d, 0, 331, 328, .085, .40); ring(d, 0, 902, 896, .040, .20); burst(d, 0, .003, .35, 1900, .9); for (const [t, f] of [[.09, 610], [.17, 790], [.235, 1010]]) { ring(d, t + R() * .008, f * .74, f * 1.6, .034, .34); burst(d, t, .002, .12, 3600, .8); } burst(d, .14, .16, .10, 5200, .6, .10); }),
  shutter: () => buf(.16, (d) => { burst(d, 0, .003, .8, 3100, 1.2); ring(d, 0, 1650, 1600, .006, .22); burst(d, .052, .005, .6, 2100, 1); ring(d, .052, 930, 900, .010, .18); }),
  pat: () => buf(.16, (d) => { burst(d, 0, .012, .9, 420, 1); burst(d, 0, .004, .25, 1700, .8); }),
  knock: () => buf(.30, (d) => { burst(d, 0, .003, .6, 900, 1); ring(d, 0, 178, 170, .050, .55); ring(d, 0, 410, 405, .030, .34); ring(d, 0, 760, 750, .016, .16); }),
};
export class Sounds {
  constructor(ctx) { this.ctx = ctx; this.kept = new Map(); }
  play(name, { gain = .5, pan = 0, wet = .25, k = 0, delay = 0, rate = 1 } = {}) {
    const E = this.ctx.audio?.engine; if (!E?.ctx || !E.running || E.muted) return false; const key = name + k; let L = this.kept.get(key); if (!L) this.kept.set(key, L = []); if (L.length < 3) L.push(E.toBuffer([MAKE[name](k)]));
    E.nearShot(L[Math.random() * L.length | 0], gain, pan, E.ctx.currentTime + delay, rate * (.98 + Math.random() * .04), wet, 'foot'); return true;
  }
}
