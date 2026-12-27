// spaces.js - generated impulse responses. impulse(space, seed) -> [L, R] with unit energy (use ConvolverNode with disableNormalization: true)
import { SR, TAU, clamp, dB, rng, SVF } from './dsp.js';
// rt = RT60 s at [125, 500, 2k, 6k]; dens = echoes/s; grow: 1 = density rises like a room, 0 = constant (forest); early = [ms, dB, pan] taps; width 0..1
export const SPACES = {
  open:   { len: 1.4, rt: [.30, .25, .20, .12], pre: .006, dens: 260, grow: 0, tail: -14, width: 1, early: [[180, -20, -.7], [415, -23, .8], [760, -27, -.2]], lp: 2600 },
  forest: { len: 1.9, rt: [1.1, 1.5, 1.3, .55], pre: .018, dens: 900, grow: 0, tail: 0, width: 1, early: [[23, -9, .5], [41, -10, -.7], [67, -12, .2]], lp: 6000 },
  mist:   { len: 1.7, rt: [1.2, 1.3, .8, .3], pre: .022, dens: 700, grow: 0, tail: -2, width: 1, early: [[19, -10, -.5], [48, -11, .6], [88, -14, -.2]], lp: 3400 },          // fog and clipped hedges: the highs never come back
  valley: { len: 3.0, rt: [1.6, 1.9, 1.3, .5], pre: .09, dens: 420, grow: 0, tail: -4, width: 1, early: [[340, -8, -.8], [610, -11, .7], [980, -14, .1], [1450, -18, -.4]], lp: 3200 },
  rock:   { len: 1.8, rt: [1.0, 1.1, .9, .4], pre: .012, dens: 520, grow: 0, tail: -6, width: 1, early: [[34, -8, .6], [71, -10, -.7], [152, -13, .3], [290, -17, -.5]], lp: 5200 },   // stone stair, limestone flats: hard faces, open sky
  lake:   { len: 2.2, rt: [1.2, 1.4, 1.1, .5], pre: .05, dens: 300, grow: 0, tail: -5, width: 1, early: [[9, -10, 0], [260, -13, .6], [520, -17, -.6]], lp: 4200 },
  hollow: { len: 2.3, rt: [1.5, 1.8, 1.4, .6], pre: .015, dens: 1000, grow: 0, tail: 0, width: 1, early: [[17, -8, -.6], [36, -9, .5], [58, -11, -.1], [120, -14, .7]], lp: 5200 },        // tall trunks, dell around the pond
  cave:   { len: 3.6, rt: [3.4, 3.0, 2.0, .9], pre: .012, dens: 1400, grow: 1, tail: 0, width: 1, early: [[14, -4, -.4], [22, -5, .5], [37, -6, -.1], [58, -8, .3]], lp: 7000 },
  mine:   { len: 2.0, rt: [1.9, 1.6, 1.1, .6], pre: .004, dens: 1800, grow: 1, tail: 0, width: .6, early: [[5, -2, -.8], [7, -3, .8], [12, -5, -.6], [16, -6, .6]], lp: 6500 },           // no tube modes: a tunnel that hums is a note
  tower:  { len: 2.1, rt: [1.9, 1.7, 1.2, .5], pre: .008, dens: 1500, grow: 1, tail: -1, width: .9, early: [[17, -4, -.5], [35, -6, .5], [52, -8, -.4], [71, -10, .4], [89, -12, -.2]], lp: 6000 },   // round shell, open to the sky
  ruin:   { len: 1.2, rt: [.8, .8, .65, .4], pre: .007, dens: 1300, grow: 1, tail: -4, width: .9, early: [[12, -5, -.6], [19, -6, .7], [33, -8, -.2], [47, -10, .4]], lp: 7500 },
  house:  { len: .7, rt: [.42, .40, .34, .24], pre: .003, dens: 2600, grow: 1, tail: 0, width: .8, early: [[4, -3, -.5], [7, -4, .6], [11, -6, -.2], [16, -8, .3]], lp: 5200 },            // one timber room, rug, books
  under:  { len: 1.0, rt: [.8, .5, .2, .1], pre: .002, dens: 2400, grow: 1, tail: 0, width: 1, early: [[3, -4, -.4], [6, -5, .4]], lp: 900 },
};
export function impulse(space, seed = 1) {
  const p = SPACES[space], r = rng(seed * 31 + 7), n = p.len * SR | 0, ch = [new Float32Array(n), new Float32Array(n)], k = 6.9078;
  const X = [250, 1000, 3500];                                          // 3 first-order-ish splits into 4 bands, each with its own decay
  ch.forEach(o => { const raw = new Float32Array(n); let t = p.pre;
    while (t < p.len) { const d = p.dens * (p.grow ? clamp((t / .08) ** 2, .15, 6) : 1); t += -Math.log(1 - r()) / d; const i = t * SR | 0; if (i < n) raw[i] += (r() < .5 ? -1 : 1) * (.4 + .6 * r()) / Math.sqrt(d); }
    const f = X.map(x => new SVF(x, .6)), L = new SVF(p.lp, .6), g = dB(p.tail);
    for (let i = 0; i < n; i++) { const t = i / SR; let x = raw[i], y = 0; for (let b = 0; b < 3; b++) { f[b].run(x); y += f[b].lp * Math.exp(-k * t / p.rt[b]); x -= f[b].lp; } y += x * Math.exp(-k * t / p.rt[3]); L.run(y); o[i] = L.lp * g * 12; } });
  if (p.width < 1) for (let i = 0; i < n; i++) { const m = (ch[0][i] + ch[1][i]) / 2, s = (ch[0][i] - ch[1][i]) / 2 * p.width; ch[0][i] = m + s; ch[1][i] = m - s; }
  let e = 0; for (const o of ch) for (const x of o) e += x * x; const g0 = 1 / Math.sqrt(e / 2 + 1e-20) * Math.max(.05, dB(p.tail)); for (const o of ch) for (let i = 0; i < n; i++) o[i] *= g0;
  for (const [ms, a, pan] of p.early) { const i = ms / 1000 * SR | 0, L = new SVF(p.lp * 1.2, .6), R = new SVF(p.lp * 1.2, .6), A = dB(a) * .5; for (let q = 0; q < 200 && i + q < n; q++) { L.run(q ? 0 : 1); R.run(q ? 0 : 1); ch[0][i + q] += L.lp * 6 * A * Math.sqrt((1 - pan) / 2); ch[1][i + q] += R.lp * 6 * A * Math.sqrt((1 + pan) / 2); } }
  e = 0; for (const o of ch) for (const x of o) e += x * x; const G = 1 / Math.sqrt(e / 2); for (const o of ch) { for (let i = 0; i < n; i++) o[i] *= G; for (let i = 0; i < 960; i++) o[n - 1 - i] *= i / 960; }
  return ch;
}
