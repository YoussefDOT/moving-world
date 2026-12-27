// steps.js - footstep(surface, seed, {pace, weight}) -> Float32Array, heel contact at sample 0, loudest 100 ms = -23 LUFS.
// A step is: the weight arriving (thud, pad), what lies on the ground giving way (blades, crackle, grains),
// what the ground is made of answering (modes), and water if there is any.
import { SR, TAU, clamp, rng, white, range, SVF, ring, grains, crunch, strokes, swell, stickSlip, bubble, normHit, fade } from './dsp.js';
// Farnell ground-reaction curve P(x) = 1.5 (x - x^3)(1 - x), peak-normalised (max .302 at x = .40). Heel, ball, toe windows = Farnell foot patch.
// The heel window is pushed forward (^.62): what lies on the ground starts to give within 15 ms of contact, not 50.
const P = x => x <= 0 || x >= 1 ? 0 : 1.5 * (x - x * x * x) * (1 - x) / .3018;
const grf = (T, heel, ball, toe) => t => { const x = t / T; return Math.min(1, heel * P((x * 3) ** .62) + ball * P((x - .125) / .75) + toe * P((x - .6667) * 3)); };
// roll [heel, ball, toe]          thud [f0, f1, tau s, gain]: weight, a falling low tone, very short
// pad  [LP Hz, tau s, gain]: the soft "pff" of a sole     hush [HP, LP, gain, power]: continuous friction, kept low
// blade [count, f0, f1, Q, len0, len1, gain, tilt]: separate strokes of grass, leaf, cloth
// crisp [[events, size, spread s, f0, f1, Q, power, gain] ...]: clusters that crackle    gr [[rate, f0, f1, Q, power, gain] ...]: single grains
// modes [[f, tau, gain] ...], tick [f, gain], box [f, Q, tau, gain]: hollow air under planks     film: thin water between sole and stone
export const SURF = {
  grass:     { roll: [1, .40, .50], thud: [92, 54, .024, .15], pad: [500, .032, 1.9], hush: [700, 3600, .10, 1.3], blade: [34, 1100, 4300, 1.0, .010, .055, .62, .7], crisp: [[7, 3, .006, 1900, 4600, 1.8, 2, .20]] },
  lawn:      { roll: [1, .34, .40], thud: [88, 52, .026, .13], pad: [430, .036, 2.6], hush: [500, 2200, .10, 1.2], blade: [26, 900, 3400, .9, .010, .040, .62, .7] },
  tallGrass: { roll: [.8, .65, .75], thud: [86, 52, .024, .1], pad: [420, .032, 1.1], hush: [900, 4600, .16, 1.0], blade: [64, 1300, 5600, 1.0, .018, .120, .75, .5], crisp: [[14, 3, .008, 2200, 5600, 2, 2, .24]], T: 1.25 },
  dryGrass:  { roll: [1, .45, .60], thud: [90, 54, .022, .12], pad: [480, .028, 1.2], hush: [1500, 5600, .12, 1.2], blade: [34, 1900, 6000, 1.1, .008, .050, .55, .4], crisp: [[34, 4, .006, 2400, 7000, 2.2, 2, .42]], T: 1.1 },
  moss:      { roll: [1, .35, .30], thud: [80, 50, .034, .16], pad: [360, .044, 2.8], hush: [200, 1100, .14, 1.3], blade: [12, 600, 2200, .9, .020, .070, .46, .7], gr: [[60, 600, 1800, 2, 3, .15]] },
  leaves:    { roll: [1, .55, .70], thud: [92, 54, .022, .12], pad: [420, .030, 1.1], hush: [1400, 6000, .08, 1.2], blade: [22, 1200, 4800, 1.2, .012, .080, .42, .5], crisp: [[62, 7, .009, 1300, 6200, 2.4, 1.8, .62], [18, 4, .014, 500, 1500, 1.8, 2, .5]], T: 1.15 },
  needles:   { roll: [1, .42, .45], thud: [82, 50, .032, .15], pad: [400, .040, 2.4], hush: [500, 2600, .10, 1.3], blade: [18, 900, 3400, 1, .012, .050, .52, .6], crisp: [[14, 3, .010, 1500, 4600, 5, 1.6, .60]] },
  dirt:      { roll: [1, .38, .45], thud: [112, 62, .026, .24], pad: [640, .022, 1.8], hush: [300, 2200, .13, 1.4], blade: [6, 500, 1800, .9, .02, .06, .22, .6], crisp: [[34, 4, .006, 1300, 4600, 1.8, 2.0, .85]] },
  gravel:    { roll: [1, .55, .75], thud: [120, 66, .018, .15], pad: [620, .020, .8], hush: [900, 4200, .07, 1.2], crisp: [[58, 8, .007, 1500, 5600, 6, 1.8, .50], [26, 5, .011, 600, 1700, 5, 2, .55]], T: 1.05 },
  scree:     { roll: [1, .60, .80], thud: [130, 70, .018, .15], pad: [560, .022, .8], hush: [500, 2600, .08, 1.2], crisp: [[30, 7, .013, 620, 2600, 9, 1.6, .60], [26, 6, .009, 1800, 5200, 7, 2, .30]], tail: [10, .5, .45], T: 1.15 },
  stone:     { roll: [1, .18, .40], thud: [170, 92, .011, .14], pad: [900, .012, 1.5], hush: [1200, 4600, .07, 1.2], crisp: [[9, 3, .006, 1800, 5200, 2.4, 2.4, .20]], modes: [[415, .007, .20], [1130, .005, .20], [2350, .0035, .14]], tick: [2300, .34], T: .88 },
  wetStone:  { roll: [1, .22, .45], thud: [160, 90, .011, .12], pad: [800, .013, 1.3], hush: [1400, 5200, .10, 1.1], modes: [[415, .006, .14], [1130, .0045, .14]], tick: [1900, .22], film: .8, T: .92 },
  grit:      { roll: [1, .30, .50], thud: [150, 84, .013, .13], pad: [760, .015, 1.3], hush: [1300, 5200, .10, 1.2], crisp: [[24, 5, .005, 1900, 6000, 3, 2, .36]], tick: [2100, .2], T: .92 },   // bare limestone with a skin of sand and crumbs
  wood:      { roll: [1, .30, .40], thud: [128, 88, .018, .12], pad: [520, .020, 1.2], hush: [500, 2400, .06, 1.2], modes: [[172, .030, .30], [246, .026, .34], [391, .020, .34], [610, .014, .34], [980, .009, .30], [1540, .006, .22]], tick: [2000, .62], creak: .16, T: .92 },
  dock:      { roll: [1, .32, .42], thud: [112, 74, .026, .13], pad: [460, .022, 1.1], hush: [400, 2000, .05, 1.2], modes: [[121, .048, .36], [187, .042, .42], [286, .032, .36], [447, .022, .40], [705, .014, .34], [1120, .008, .26], [1730, .005, .16]], box: [118, 3.2, .075, .5], tick: [1800, .55], creak: .30, slosh: .10, T: .95 },
  mud:       { roll: [.9, .55, .60], thud: [84, 48, .040, .16], pad: [380, .048, 2.2], hush: [140, 1000, .16, 1.2], mud: 1, T: 1.2 },
  sand:      { roll: [1, .45, .50], thud: [86, 50, .028, .14], pad: [420, .040, 1.7], hush: [600, 3600, .22, 1.2], blade: [18, 900, 3400, .8, .015, .06, .3, .7], gr: [[1500, 1800, 5200, 1.5, 2, .22]], T: 1.15 },
  lily:      { roll: [.8, .5, .4], thud: [96, 54, .030, .12], pad: [700, .030, 1.5], hush: [400, 1800, .08, 1.2], blade: [5, 600, 1600, .9, .02, .06, .35, .6], film: .5, under: 1, T: 1.1 },          // thick leaf, water pushed out from under it
  puddle:    { roll: [1, .4, .5], thud: [110, 60, .020, .13], pad: [600, .020, 1.1], hush: [500, 2400, .05, 1.2], splash: .55, T: 1 },
  shallows:  { roll: [1, .6, .7], thud: [90, 45, .024, .1], pad: [500, .030, .6], splash: 1, T: 1.25 },              // ankle deep
};
export function footstep(surface, seed, { pace = 1, weight = 1 } = {}) {
  const p = SURF[surface] || SURF.dirt, r = rng(seed), j = (x, k = .1) => x * (1 + (r() * 2 - 1) * k), T = .40 * (p.T || 1) / Math.max(.7, pace), D = T + .34 + (p.splash ? .55 : 0) + (p.tail ? p.tail[1] : 0) + (p.slosh || p.under || p.film ? .3 : 0);
  const o = new Float32Array(D * SR | 0), n = o.length, toe = j(p.roll[2], .3), g = grf(T, j(p.roll[0]), j(p.roll[1], .25), toe), up = T * .72;
  { const [f0, f1, tau, a] = p.thud, F0 = j(f0, .1), F1 = j(f1, .1), A = a * weight, m = Math.min(n, (T + tau * 8) * SR | 0); let ph = 0; for (let i = 0; i < m; i++) { const t = i / SR; ph += TAU * (F1 + (F0 - F1) * Math.exp(-t / .012)) / SR; o[i] += A * Math.min(1, t / .002) * Math.sin(ph) * Math.exp(-t / tau);
      const u = t - up; if (u > 0) o[i] += A * .14 * p.roll[2] * Math.min(1, u / .004) * Math.sin(TAU * F1 * 1.15 * u) * Math.exp(-u / tau); } }
  if (p.pad) { const [f, tau, a] = p.pad; for (const [t0, k] of [[0, 1], [up, .3 * toe]]) { const L = new SVF(j(f, .15), .7), L2 = new SVF(j(f, .1) * 1.6, .6), m = tau * 7 * SR | 0, s = t0 * SR | 0; for (let i = 0; i < m && s + i < n; i++) { const t = i / SR; L.run(white(r)); L2.run(L.lp); o[s + i] += a * k * weight * L2.lp * Math.min(1, t / .003) * Math.exp(-t / tau); } } }
  if (p.hush) { const [hp, lp, a, pw] = p.hush, H = new SVF(j(hp), .7), L = new SVF(j(lp), .7), W = new SVF(6 + 9 * r(), .7), m = Math.min(n, T * SR | 0); for (let i = 0; i < m; i++) { W.run(white(r) * 1.7); const fl = clamp(1 + 16 * W.lp, .15, 2.4); H.run(white(r) * 1.7); L.run(H.hp); o[i] += a * g(i / SR) ** pw * fl * L.lp; } }
  if (p.blade) { const [c, f0, f1, Q, l0, l1, a, tilt] = p.blade; strokes(o, { count: c * (.8 + .4 * r()) | 0, f0, f1, Q, len: [l0, l1], gain: a, tilt, env: g, dur: T }, r); }
  for (const [ev, size, spread, f0, f1, Q, pow, a] of p.crisp || []) crunch(o, { events: ev * 2.2 | 0, size, spread, f0: j(f0, .08), f1: j(f1, .08), Q, pow, gain: a, env: t => g(t) ** 1.2, dur: T }, r);
  for (const [rate, f0, f1, Q, pow, a] of p.gr || []) grains(o, { rate, f0, f1, Q, pow, gain: a, env: t => g(t) ** 1.3, dur: T, wrap: false }, r);
  for (const [f, tau, a] of p.modes || []) { const f1 = j(f, .07), k = range(r, .7, 1.2); ring(o, 24, f1, 1 / tau, a * weight * k, 0, false); ring(o, up * SR, j(f1, .03), 1.2 / tau, a * .20 * toe * range(r, .6, 1.3), 0, false); }
  if (p.tick) { const q = new SVF(j(p.tick[0], .2), .8); for (let i = 0; i < 420; i++) o[i] += p.tick[1] * q.run(white(r) * 1.7) * Math.min(1, i / 10) * Math.exp(-i / 60); }
  if (p.box) { const [f, Q, tau, a] = p.box, q = new SVF(j(f, .08), Q), m = tau * 6 * SR | 0; for (let i = 0; i < m && i < n; i++) o[i] += a * weight * q.run(white(r) * 1.7 * Math.exp(-i / 380)) * Math.exp(-i / SR / tau) * 3; }
  if (p.creak && r() < p.creak) { const b = range(r, .8, 1.25), t0 = range(r, .04, T * .5); stickSlip(o, t0, range(r, .09, .26), { rate: x => range(r, 50, 58) + 50 * x, modes: [[430 * b, .006, .5], [860 * b, .004, .4], [1420 * b, .003, .22]], env: x => Math.sin(Math.PI * x) ** 1.3, gain: .10, rough: .4 }, r); }
  if (p.film) { const a = p.film; swell(o, 0, .05, { f: x => 2600 - 1200 * x, Q: .8, env: x => Math.min(1, x * 16) * (1 - x) ** 2.4, gain: .55 * a }, r); for (let i = 0; i < 16; i++) { const u = r(); bubble(o, (u < .5 ? .004 + r() * .05 : up + r() * .10), range(r, .0008, .0028), .16 * a * r() ** 1.6, .15); } swell(o, up, .07, { f: x => 1500 + 1900 * x, Q: 1.1, env: x => Math.sin(Math.PI * x ** .6), gain: .16 * a }, r); }   // the sole peels off the wet
  if (p.mud) { for (let i = 0; i < 150; i++) { const t = r() * T, e = g(t); if (r() < e) bubble(o, t, range(r, .0016, .008), .09 * r() ** 2 * e, .1, false, 2.4); } const t0 = up + range(r, -.02, .04), L = range(r, .10, .17), k = range(r, .8, 1.2); swell(o, t0, L, { f: x => (320 + 1300 * x * x) * k, Q: 2.2, env: x => x ** 1.4 * (1 - x ** 8), gain: .5 }, r); bubble(o, t0 + L, range(r, .0045, .008), .16, .22, false, 3); }     // the suck and the pop
  if (p.under) { swell(o, .01, .16, { f: x => 700 - 380 * x, Q: 1, env: x => Math.sin(Math.PI * x ** .5) ** 1.4, gain: .45 }, r); for (let i = 0; i < 14; i++) bubble(o, .02 + r() ** 1.6 * (T + .2), range(r, .0014, .0068), .13 * r() ** 1.7, .12, false, 2); }
  if (p.slosh) { swell(o, .05, .3, { f: x => 500 - 200 * x, Q: 1, env: x => Math.sin(Math.PI * x) ** 2, gain: p.slosh }, r); for (let i = 0; i < 4; i++) bubble(o, .06 + r() * .35, range(r, .003, .008), p.slosh * r(), .2, false, 1.6); }
  if (p.splash) splash(o, r, p.splash * weight, T, up);
  if (p.tail) { const [ev, len, a] = p.tail; for (let i = 0; i < ev; i++) { const x = r() ** 1.5, t = T * .5 + x * (T * .5 + len), f = range(r, 700, 3200); ring(o, t * SR, f, Math.PI * f / 11, a * (1 - x) * r() ** 1.5, 0, false); ring(o, t * SR, f * range(r, 1.4, 2.3), Math.PI * f / 7, a * .5 * (1 - x) * r() ** 1.5, 0, false); } }
  return normHit(fade(o, 2, 720), -23);
}
// Foot through a few centimetres of water: slap, water thrown sideways, glugs where it closes, drops falling back, the lift.
function splash(o, r, a, T, up) {
  swell(o, 0, .11, { f: x => 1500 - 700 * x, Q: .7, env: x => Math.min(1, x * 14) * (1 - x) ** 1.8, gain: 1.15 * a }, r);
  swell(o, .015, .26, { f: x => 2300 - 1100 * x, Q: .6, env: x => Math.sin(Math.PI * x ** .45) ** 1.6, gain: .42 * a }, r);
  for (let i = 0; i < 7; i++) bubble(o, .015 + r() * .11, range(r, .0035, .0088), .26 * a * r() ** 1.4, .12, false, 2.3);
  for (let i = 0; i < 90; i++) { const x = r() ** 1.7; bubble(o, .02 + x * (T + .35), range(r, .0008, .0034), .16 * a * (1 - x * .85) * r() ** 2.2, r() < .5 ? .14 : 0); }
  swell(o, up, .2, { f: x => 700 + 900 * x, Q: .8, env: x => Math.sin(Math.PI * x ** .7) ** 1.5, gain: .36 * a }, r);
  for (let i = 0; i < 26; i++) { const x = r(); bubble(o, up + .05 + x * .55, range(r, .0011, .0036), .15 * a * (1 - x) * r() ** 1.5, .14); }
}
