// beds.js - every looped bed. bake(name, seed) -> mono Float32Array at 48 kHz, seamless, normalised to -23 LUFS.
import { SR, TAU, clamp, dB, rng, white, range, SVF, shapedLoop, livingLoop, slowMod, modTable, swellTable, tab, bubbles, bubble, grains, strokes, swell, ring, normLoop, normHit, scaleRMS, mixIn, loopLP } from './dsp.js';
const N19 = 2 ** 19, N20 = 2 ** 20;                                   // 10.92 s, 21.85 s
const hp = (f, c, n = 4) => { const x = (f / c) ** n; return x / (1 + x); }, lp = (f, c, n = 4) => 1 / (1 + (f / c) ** n);
const bell = (f, c, w) => Math.exp(-((Math.log(f / c) / w) ** 2));
// Fegeant/Bolin vegetation spectra (relative power density)
const TREE = { birch: [932, .8, 2, 4500], aspen: [120, 1, 1, 3200], oak: [1580, .5, 1, 3000] };
export const leafPSD = k => { const [C1, C2, C3, fd] = TREE[k]; return f => (C1 / f + C2 * Math.exp(-C3 * ((f - fd) / fd) ** 2)) * hp(f, 140) * lp(f, 10500, 5); };
export const needlePSD = (dn, lam, Cc, l2, dbt, U = 4) => { const fc = .2 * U / dn, f2 = .2 * U / dbt; const g = (l, a, f) => Math.exp(-l * Math.log10(f / a) ** 2);
  return f => (g(lam, fc, f) + .02 * Cc * g(l2 * 6, f2, f) * .01) * hp(f, 90) + 4e-3 * hp(f, 1500) * lp(f, 7000); };

export const BEDS = {
  // ---- air
  air:      r => livingLoop(N19, f => hp(f, 45) / (1 + (f / 160) ** 2) * lp(f, 2600, 3), r, { edges: [180, 500], depth: .22, fmax: .8 }),
  windBody: r => livingLoop(N19, f => hp(f, 38) * (1 + (f / 90) ** 2) ** (-5 / 6) * lp(f, 1400, 3), r, { edges: [110, 320], depth: .3, fmin: .3, fmax: 6 }),   // turbulence at the ear: fast flutter on top of the wind field
  // wind drawn through a hollow place (tower, mine mouth, ribs, crest). Three very broad humps that swell separately: breath, never a note.
  hollowWind: r => livingLoop(N19, f => (bell(f, 260, .62) + .55 * bell(f, 620, .5) + .22 * bell(f, 1500, .6)) * hp(f, 70), r, { edges: [240, 480, 950], depth: .55, fmin: .1, fmax: 1.3 }),
  // ---- leaves, needles, grass
  birch:    r => leaves(r, 'birch', 620, 2400, 7600, .38),
  aspen:    r => leaves(r, 'aspen', 1500, 1900, 6600, .7),
  oak:      r => leaves(r, 'oak', 420, 1500, 5200, .3),
  pine:     r => livingLoop(N19, needlePSD(.0013, 9, 100, .5, .03), r, { edges: [420, 900, 2200], depth: .3, fmax: 1.6 }),     // baked at U = 4 m/s, see the playbackRate rule in engine.js
  spruce:   r => livingLoop(N19, needlePSD(.0010, 14, 100, .16, .20), r, { edges: [500, 1100, 2400], depth: .3, fmax: 1.4 }),
  grass:    r => { const o = livingLoop(N19, f => bell(f, 3300, .8) * hp(f, 600) * lp(f, 9000, 4), r, { edges: [1500, 3200, 5600], depth: .45, fmin: .2, fmax: 4 }), c = new Float32Array(N19);
                 strokes(c, { count: 700, f0: 1500, f1: 5600, Q: 1.1, len: [.03, .2], pow: 2, dur: N19 / SR, wrap: true }, r); return mixIn(o, scaleRMS(c, .1), .5); },
  dryGrass: r => { const o = livingLoop(N19, f => bell(f, 4300, .62) * hp(f, 1000) * lp(f, 10000, 4), r, { edges: [2200, 4200, 6800], depth: .5, fmin: .2, fmax: 5 }), c = new Float32Array(N19);
                 grains(c, { rate: 800, f0: 2400, f1: 8000, Q: 2.6, pow: 3 }, r); return mixIn(o, scaleRMS(c, .1), .5); },
  crop:     r => { const o = livingLoop(N19, f => (bell(f, 1500, .8) + .5 * bell(f, 4200, .6)) * hp(f, 300), r, { edges: [900, 2200, 4600], depth: .45, fmin: .15, fmax: 3 }), c = new Float32Array(N19);   // waist-high stems knocking softly: lower than grass
                 strokes(c, { count: 420, f0: 700, f1: 3600, Q: 1.8, len: [.02, .12], pow: 2.2, dur: N19 / SR, wrap: true }, r); grains(c, { rate: 60, f0: 500, f1: 1800, Q: 5, pow: 3, gain: .5 }, r); return mixIn(o, scaleRMS(c, .1), .6); },
  // ---- water
  seep:     r => seep(r, 17 * SR),
  trickle:  r => water(r, 13056 * 64, { rate: 420, rmin: .0006, rmax: .005, gamma: .8, alpha: .5, beta: 4, xi: .12, rise: .75 }, -20, .4),
  brook:    r => water(r, 14208 * 64, { rate: 3000, rmin: .0004, rmax: .0062, gamma: 1.5, alpha: .45, beta: 5, xi: .1, rise: .85 }, -10, .38),
  stream:   r => water(r, 12032 * 64, { rate: 7500, rmin: .0003, rmax: .0075, gamma: 1.45, alpha: .45, beta: 4, xi: .1, rise: .95 }, -4, .28),
  rapids:   r => water(r, N19, { rate: 13000, rmin: .00026, rmax: .010, gamma: 1.4, alpha: .55, beta: 3, xi: .06, rise: .97 }, 1, .2, f => hp(f, 90) / (1 + (f / 520) ** 1.1) * lp(f, 8000, 3)),
  fall:     r => water(r, N19, { rate: 22000, rmin: .0002, rmax: .009, gamma: 1.6, alpha: .5, beta: 2, xi: 0 }, 3, .1, f => hp(f, 45) / (1 + f / 350) * lp(f, 9000, 3)),
  lapping:  r => lapping(r, 16384 * 64),
  under:    r => under(r, N20),
  leafDrip: r => leafDrip(r, N20),
  // ---- a light shower, by what it falls on
  rainLeaf: r => { const o = livingLoop(N19, f => bell(f, 2300, .85) * hp(f, 300) * lp(f, 7500, 4), r, { edges: [900, 2100, 4300], depth: .28, fmin: .1, fmax: 1.2 }), c = new Float32Array(N19); grains(c, { rate: 420, f0: 620, f1: 2300, Q: 1.5, pow: 2.6 }, r); grains(c, { rate: 1100, f0: 1700, f1: 5600, Q: 1.2, pow: 3, gain: .5 }, r); return mixIn(scaleRMS(c, .1), scaleRMS(o, .1), .42); },
  rainGrass: r => { const o = livingLoop(N19, f => bell(f, 4300, .8) * hp(f, 800) * lp(f, 9500, 4), r, { edges: [2100, 4300, 6700], depth: .22, fmin: .08, fmax: .9 }), c = new Float32Array(N19); grains(c, { rate: 2400, f0: 1700, f1: 7600, Q: 1.2, pow: 2.8 }, r); return mixIn(scaleRMS(c, .1), scaleRMS(o, .1), .55); },
  rainWater: r => { const o = water(r, N19, { rate: 1500, rmin: .00042, rmax: .0019, gamma: 1.2, alpha: .5, beta: 3, xi: .06, rise: .5 }, -15, .22), c = new Float32Array(N19); grains(c, { rate: 900, f0: 2300, f1: 7800, Q: 1.3, pow: 3 }, r); return mixIn(o, scaleRMS(c, .1), .4); },
  rainHood: r => rainHood(r, N20),
  kettle:   r => { const o = water(r, N19, { rate: 460, rmin: .0026, rmax: .0098, gamma: .8, alpha: .5, beta: 3, xi: .12, rise: .6 }, -13, .4, f => hp(f, 160) / (1 + (f / 500) ** 1.8) * lp(f, 3600, 3)); return o; },     // a small kettle kept at the boil
  // ---- insects, fire
  cicada:   r => cicada(r, N19),
  meadowBuzz: r => meadowBuzz(r, N20),
  midges:   r => midges(r, N19),
  fire:     r => fire(r, 10496 * 64),
};
// Beds made of single far-apart events are levelled by their loudest 100 ms, everything else by its average.
export const SPARSE = new Set(['leafDrip', 'rainHood']);
export const bake = (name, seed = 1) => (SPARSE.has(name) ? normHit : normLoop)(BEDS[name](rng(seed * 7919 + name.length * 104729 + name.charCodeAt(0) * 31)), -23);

function leaves(r, k, rate, f0, f1, g) { const o = livingLoop(N19, leafPSD(k), r, { edges: [600, 1900, 4300], depth: .42, fmin: .2, fmax: 5 }), c = new Float32Array(N19), T = N19 / SR, m = slowMod(T, r, .5, .4, 6, 12);
  grains(c, { rate: rate * .7, f0, f1, Q: 2.2, pow: 2.5, env: t => clamp(m(t) * .5, 0, 1) }, r); strokes(c, { count: rate * T * .06, f0: f0 * .8, f1, Q: 1.2, len: [.01, .07], pow: 2, gain: .8, env: t => clamp(m(t) * .6, 0, 1), dur: T, wrap: true }, r);
  return mixIn(o, scaleRMS(c, .1), g); }
function water(r, N, p, noiseDb, depth, psd = f => hp(f, 260) / (1 + (f / 900) ** 1.2) * lp(f, 7500, 3)) {
  const o = new Float32Array(N), T = N / SR; bubbles(o, { ...p, flow: slowMod(T, r, depth) }, r); scaleRMS(o, .1);
  const M = 2 ** Math.ceil(Math.log2(N)), n = livingLoop(M, psd, r, { edges: [500, 1400, 3600], depth: depth * .8, fmin: .3, fmax: 4 }), g = dB(noiseDb), X = M - N, K = 9600;   // seam-blend the noise if N is not 2^k
  for (let i = 0; i < N; i++) { let v = n[i]; if (X && i < K) { const a = i / K; v = n[i] * Math.sqrt(a) + n[(N + i) % M] * Math.sqrt(1 - a); } o[i] += v * g; }
  return o; }
// Water finding its way through stones: a few steady drip points, each with its own size and nearly steady clock.
function seep(r, N) { const o = new Float32Array(N), T = N / SR;
  for (let k = 0; k < 7; k++) { const R = range(r, .0016, .0042), per = range(r, .11, .6), a = .3 + r() * .7; let t = r() * per; while (t < T) { if (r() < .82) { bubble(o, t, R * range(r, .8, 1.25), a * (.3 + .7 * r()), .12, true); if (r() < .4) bubble(o, t + range(r, .01, .05), R * range(r, .35, .7), a * .4 * r(), .1, true); } t += per * range(r, .55, 1.45); } }
  scaleRMS(o, .1); return mixIn(o, water(r, N, { rate: 260, rmin: .0005, rmax: .003, gamma: 1, alpha: .5, beta: 4, xi: .1, rise: .8 }, -14, .4), .5); }
// Small waves on a shore: a soft push of water (dull, 200 to 800 Hz), two to six glugs as air is trapped under stones or planks,
// then a thin drain back. Almost no hiss, that would be surf. Two wave trains with different periods overlap.
function lapping(r, N) { const o = new Float32Array(N), w = new Float32Array(N), T = N / SR;
  for (const [per, lev] of [[2.7, 1], [4.1, .7], [1.55, .32]]) { const n = Math.round(T / per);
    for (let k = 0; k < n; k++) { const t = ((k + range(r, -.28, .28)) * T / n + T) % T, s = lev * range(r, .45, 1), d = range(r, .5, .95), c = range(r, 240, 420);
      swell(w, t, d, { f: x => c * (1 + 1.5 * Math.sin(Math.PI * Math.min(1, x * 1.3))), Q: .9, env: x => Math.sin(Math.PI * x ** .6) ** 1.6, gain: .55 * s, wrap: true }, r);
      const g = 1 + r() * 5 | 0; for (let j = 0; j < g; j++) { const R = range(r, .0036, .0095), q = t + d * range(r, .12, .55); bubble(o, q, R, .30 * s * (.3 + .7 * r()), range(r, .1, .35), true, 1.5); if (r() < .5) bubble(o, q + range(r, .03, .08), R * .7, .14 * s, .2, true, 1.5); }
      const m = 26 * s | 0; for (let j = 0; j < m; j++) { const x = r() ** 1.5, R = range(r, .0009, .0032); bubble(o, t + d * .4 + x * .9, R, .085 * s * (1 - x) * r() ** 2, r() < .4 ? .12 : 0, true); }
      if (r() < .35) { const u = t + d * range(r, .05, .3); swell(w, u, .06, { f: x => 900 - 500 * x, Q: 1.1, env: x => (1 - x) ** 2 * Math.min(1, x * 20), gain: .7 * s, wrap: true }, r); } } }     // a slap now and then
  mixIn(o, loopLP(w, 1900), .8); scaleRMS(o, .1); const b = water(r, N, { rate: 40, rmin: .0009, rmax: .005, gamma: 1, alpha: .5, beta: 3 }, 1, .35, f => hp(f, 140) / (1 + (f / 500) ** 1.6) * lp(f, 3200, 3)); return mixIn(o, b, .2); }
// Inside the water: weight, slow swirls, a far muffled gurgle. Nothing above about 900 Hz.
function under(r, N) { const o = livingLoop(N, f => hp(f, 32) / (1 + (f / 95) ** 2.2) * lp(f, 700, 3), r, { edges: [80, 190], depth: .5, fmin: .08, fmax: .9 }), b = new Float32Array(N), T = N / SR;
  for (let k = 0; k < 26; k++) { let t = r() * T; const m = 2 + r() * 7 | 0; let R = range(r, .005, .013); for (let j = 0; j < m; j++) { bubble(b, t, R, .2 + .5 * r(), .3, true, 1.6); R *= range(r, .85, 1.12); t += range(r, .04, .13); } }
  return mixIn(o, scaleRMS(b, .1), .32); }
// Fog gathered on leaves and let go: single drops on leaf, stone and wet soil, far apart.
function leafDrip(r, N) { const o = new Float32Array(N), T = N / SR;
  for (let k = 0; k < 120; k++) { const t = r() * T, a = r() ** 1.6, kind = r(), s = t * SR; if (kind < .6) { const f = range(r, 500, 1500); ring(o, s, f, 260, a * .5, 0, true); ring(o, s, f * range(r, 2.1, 3.3), 500, a * .3, 0, true); swell(o, t, .012, { f: () => range(r, 2500, 5500), Q: 1, env: x => (1 - x) ** 2, gain: a * .5, wrap: true }, r); }
    else if (kind < .85) { swell(o, t, .03, { f: x => 900 - 400 * x, Q: 1, env: x => (1 - x) ** 2, gain: a * .8, wrap: true }, r); } else bubble(o, t + .01, range(r, .0016, .0034), a * .6, .12, true); }
  return mixIn(scaleRMS(o, .1), livingLoop(N, f => hp(f, 120) * lp(f, 1200, 3) / (1 + (f / 300) ** 1.5), r, { edges: [300], depth: .2, fmax: .5 }), .1); }
// Drops on the cloth over your own head: short dull pats, each with a little of the fabric in it, some of them a second drop running after.
function rainHood(r, N) { const o = new Float32Array(N), T = N / SR, m = slowMod(T, r, .45, .08, .5, 7); let t = .05;
  while (t < T - .05) { const a = .25 + .75 * r() ** 1.8, f = range(r, 520, 1250), n = r() < .16 ? 2 : 1; for (let k = 0; k < n; k++) { const at = t + k * range(r, .03, .07), g = a * (k ? .45 : 1); swell(o, at, range(r, .014, .026), { f: x => f * (1.5 - .8 * x), Q: .9, env: x => min1(x * 9) * (1 - x) ** 2.2, gain: g, wrap: true }, r); swell(o, at, .006, { f: () => range(r, 2400, 4600), Q: .9, env: x => (1 - x) ** 2, gain: g * .30, wrap: true }, r); } t += -Math.log(1 - r()) / (6.5 * m(t)) + .012; }
  return mixIn(scaleRMS(o, .1), livingLoop(N, f => bell(f, 1700, .7) * hp(f, 300) * lp(f, 5000), r, { edges: [900, 2600], depth: .3, fmax: .8 }), .10); }
const min1 = (x) => (x > 1 ? 1 : x);
function cicada(r, N) { const T = N / SR, k1 = Math.round(88 * T) / T, k2 = Math.round(19 * T) / T, n = shapedLoop(N, f => bell(f, 6000, .17), r), m = slowMod(T, r, .25, .1, .6, 5);
  for (let i = 0; i < N; i++) { const t = i / SR, a = (1 - (t * k1 % 1)) ** 2, b = (1 - (t * k2 % 1)) ** 2; n[i] *= (.25 + a * a + .5 * b) * m(t); } return n; }
// Far summer meadow: about sixteen grasshoppers, each a soft pulsed rasp with its own band, rate and habit of stopping.
function meadowBuzz(r, N) { const o = new Float32Array(N), T = N / SR;
  for (let k = 0; k < 16; k++) { const f = range(r, 4800, 8600), q = new SVF(f, 3.2), rate = range(r, 11, 26), g = .25 + .75 * r() ** 2; let t = r() * 3;
    while (t < T) { const L = range(r, .8, 3.4), n = L * SR | 0, s = t * SR | 0, ph = r(); for (let i = 0; i < n; i++) { const x = i / n, p = (i / SR * rate + ph) % 1, e = Math.min(1, x * 5, (1 - x) * 7) * (p < .55 ? Math.sin(Math.PI * p / .55) : 0) * (.7 + .3 * Math.sin(x * 9)); o[(s + i) % N] += q.run(white(r)) * e * g; } t += L + range(r, 1.2, 6); } }
  return mixIn(scaleRMS(o, .1), livingLoop(N, f => bell(f, 5600, .4), r, { edges: [5000], depth: .3, fmax: 1.2 }), .16); }
// Midges over water: a very quiet cloud of thin wing hum with the pitch smeared over a third of an octave.
function midges(r, N) { const n = livingLoop(N, f => bell(f, 520, .2) + .35 * bell(f, 1040, .2) + .12 * bell(f, 1560, .2), r, { edges: [700], depth: .5, fmin: .2, fmax: 3 }); return n; }
function fire(r, N) { const o = new Float32Array(N), T = N / SR, M = 2 ** 20, w = livingLoop(M, f => hp(f, 700) * lp(f, 6500), r, { edges: [2000], depth: .3 }), l = shapedLoop(M, f => hp(f, 30) * lp(f, 110, 3), r), m = modTable(N, r, .5, .3, 7, 12), h = swellTable(N, r, .9, .2, 3, 9), K = 9600;
  const at = (b, i) => { if (i >= K) return b[i]; const a = i / K; return b[i] * Math.sqrt(a) + b[(N + i) % M] * Math.sqrt(1 - a); };
  for (let i = 0; i < N; i++) o[i] = Math.tanh(at(l, i) * 9 * tab(m, i)) * .045 + at(w, i) * .02 * tab(h, i);                   // flame flutter and hiss
  let t = .2; while (t < T - .1) { const a = r() ** 3.4, n = 1 + (r() < .22 ? r() * 6 | 0 : 0); let q = t; for (let k = 0; k < n; k++) { const f = 900 * 6 ** r(), len = .002 + r() * .018 * a + .002, m = len * SR | 0, s = new SVF(f, 1.1); for (let i = 0; i < m; i++) { const e = (1 - i / m) ** 2.2; o[(q * SR + i | 0) % N] += s.run(white(r)) * e * a * .95 * .8 ** k; } q += .006 + r() * .05; }   // snaps come in stumbles
    t += -Math.log(1 - r()) / 11; }
  for (let k = 0; k < 5; k++) { const u = r() * T, a = .06 + .06 * r(); ring(o, u * SR, range(r, 140, 240), 42, a, 0, true); swell(o, u, .05, { f: () => 700, Q: .8, env: x => (1 - x) ** 2, gain: a * 2, wrap: true }, r); }     // a log settles
  return o; }
