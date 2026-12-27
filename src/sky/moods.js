// The thirteen moods. Colours are scene-linear before exposure (E0 = 10), solved by inverting the grade against the reference photos.
// Order of the first twelve = order of ctx.field.biomes. `ember` is a pocket around Ember Court.
// L(ist) blending: everything multiplicative is mixed in log space, so a border crossing never shows a bright or dark bump.
const D = {
  elev: 34, sun: [9, 7.8, 6.3], fill: 1.4, fillC: [.75, .95, 1.2], bounce: [.62, .60, .36], side: [.25, .2, .14],
  top: [.133, .513, 1.497], hor: [1.10, 2.00, 2.68], art: .75, lut: 2.6, pw: .45, halo: 1,
  fog: [1.10, 2.00, 2.68], dens: .0004, y0: 0, k: .03, nz: .5, shaft: 1, g: .55,
  air: [1.10, 2.00, 2.68], airD: 9e-5,
  cov: .62, cden: 20, cbase: 1.5, ctop: 3.0, cloudL: [4.7, 4.2, 4.6], cloudS: [1.2, 1.45, 2.1], streak: 0, shadow: .8,
  sea: 0, range: 1, rock: [.10, .12, .10], snow: .25,
  dust: .5, seed: 0, leaf: 0, fly: 0, mist: 0,
  ev: .5, lift: [.085, .110, .095], gain: [.955, .950, .965], pow: 1.22, sat: 1.22, bloom: .10,
};
const M = (id, o) => ({ ...D, id, ...o });
export const MOODS = [
  M('down', { seed: 1, lift: [0.06, 0.08, 0.07], pow: 1.26, shadow: 0.55 }),
  M('lawn', { elev: 42, sun: [13.8, 11.8, 9.2], fill: 1.5, fillC: [0.82, 1, 1.06], top: [.26, .56, 1.12], hor: [1.25, 1.95, 2.45], art: .60, lut: 2, pw: .5, fog: [0.7, 0.98, 1.16], dens: 0.00032, k: .05, air: [0.86, 1.25, 1.58], airD: 6e-05,
    cov: 0.42, cden: 18, cloudL: [5.0, 4.5, 4.7], cloudS: [1.0, 1.25, 1.5], shadow: 0.52, leaf: .5, ev: 0.62, lift: [0.045, 0.072, 0.062], gain: [0.97, 0.97, 0.93], pow: 1.29, sat: 1.18, bloom: .08 }),
  M('stair', { elev: 46, sun: [14.5, 12.6, 10.2], fill: 2.7, fillC: [.85, 1, 1.12], top: [.386, 1.23, 2.80], hor: [3.21, 5.44, 6.35], art: .65, fog: [1.5, 2.5, 3.1], dens: .0002, k: .04, nz: .3, air: [1.35, 2.35, 3.1], airD: 6e-5,
    cov: .42, cden: 18, cloudL: [11, 10.6, 9.6], cloudS: [2.6, 3.8, 5.0], shadow: 0.4, snow: .5, seed: .6, ev: .42, lift: [0.045, 0.066, 0.056], gain: [1, 1, 1], pow: 1.27, sat: 1.20, bloom: .08 }),
  M('cloud', { elev: 19, sun: [8.6, 5.6, 2.9], fill: 2.9, fillC: [0.86, 1.02, 1.06], bounce: [.7, .62, .5], side: [.5, .38, .26], top: [4.9, 4.4, 4.0], hor: [2.75, 2.85, 2.95], art: .90, lut: 1.5, pw: .50, fog: [1.55, 1.75, 2.05], dens: .0004, k: .02, nz: .4, air: [1.38, 1.60, 1.99], airD: 0.00015,
    cov: .30, cden: 8, cbase: 2.4, ctop: 3.4, cloudL: [6.4, 5.8, 5.2], cloudS: [2.6, 2.8, 3.1], streak: .35, shadow: 0.3, sea: 1, range: 1.25, rock: [.06, .08, .085], snow: 0, dust: .3, mist: .7,
    ev: 0.5, lift: [0.075, 0.105, 0.092], gain: [.945, .930, .900], pow: 1.27, sat: 1.28, bloom: .14 }),
  M('amber', { elev: 11, sun: [7.6, 5.1, 2.7], fill: 1.5, fillC: [.95, 1, .95], bounce: [.75, .55, .32], side: [.5, .33, .16], top: [.27, .70, 1.38], hor: [2.8, 1.85, 1.0], art: .82, lut: 1.4, pw: .42, fog: [.17, .19, .17], dens: .0009, k: .025, air: [.21, .27, .27], airD: 1.7e-4, shaft: 1.2, g: .6,
    cov: .40, cden: 12, cbase: 1.9, ctop: 3.2, cloudL: [5.4, 3.4, 1.5], cloudS: [.62, .66, .66], streak: .35, shadow: .7, rock: [.07, .085, .07], snow: 0, dust: .8, seed: .8, leaf: .6, ev: .58, lift: [.062, .080, .074], gain: [.970, .925, .865], pow: 1.28, sat: 1.15, bloom: .12 }),
  M('canola', { elev: 6, sun: [6.4, 3.2, 1.15], fill: 1.5, fillC: [1.10, .95, .95], bounce: [.8, .58, .3], side: [.8, .42, .28], top: [1.51, 1.53, 1.81], hor: [4.41, 1.90, 1.51], art: .85, lut: 2, pw: .42, fog: [1.91, .936, .650], dens: .0006, k: .03, g: .6, air: [1.75, .86, .66], airD: 1.5e-4,
    cov: .37, cden: 7, cbase: 2.8, ctop: 3.5, cloudL: [5.6, 2.05, 1.25], cloudS: [1.0, .72, .78], streak: 1, shadow: .25, rock: [.10, .08, .08], snow: 0, dust: 1, seed: .7, ev: .55, lift: [.150, .110, .060], gain: [.930, .880, .860], pow: 1.18, sat: 1.18, bloom: .16 }),
  M('hearth', { elev: 10, sun: [13, 8.4, 4.2], fill: 1.5, fillC: [1.10, 1, .70], bounce: [.7, .5, .24], side: [.85, .58, .25], top: [8.6, 5.8, 3.8], hor: [7.6, 4.9, 2.4], art: .85, lut: 2.5, pw: .55, fog: [1.15, 0.86, 0.44], dens: 0.00026, k: .015, nz: .4, g: .66, air: [1.35, 1.05, 0.56], airD: 8e-05,
    cov: .62, cden: 20, cbase: 1.3, ctop: 4.0, cloudL: [19, 16.6, 12], cloudS: [6.6, 3.8, 1.55], streak: .3, shadow: .5, rock: [.10, .09, .05], snow: 0, dust: .9, seed: .4, ev: 0.47, lift: [0.045, 0.033, 0.014], gain: [1, .975, .840], pow: 1.34, sat: 1.12, bloom: 0.16 }),
  M('lake', { elev: 13, sun: [8, 5.7, 3.3], fill: 2.2, fillC: [1.05, 1, .80], bounce: [.6, .5, .26], side: [.8, .58, .28], top: [1.45, 1.85, 2.60], hor: [3.55, 3.05, 1.90], art: .78, lut: 1.8, pw: .5, fog: [.80, .74, .48], dens: .0034, k: .14, nz: .8, g: .66, air: [.95, .90, .64], airD: 1.2e-4, shaft: 1.1,
    cov: .34, cden: 9, cbase: 2.4, ctop: 3.4, cloudL: [7.0, 5.9, 3.8], cloudS: [1.5, 1.6, 1.6], streak: .5, shadow: .3, rock: [.09, .1, .06], snow: 0, dust: .9, leaf: .8, mist: .5, ev: .55, lift: [.045, .045, .020], gain: [1, .970, .930], pow: 1.22, sat: 1.18, bloom: .18 }),
  M('bone', { elev: 24, sun: [11.5, 9.8, 7.4], fill: 2, fillC: [0.88, 1, 1.16], bounce: [.7, .7, .65], top: [.58, 1.02, 1.80], hor: [2.30, 2.80, 3.30], art: .80, lut: 1.8, pw: .5, fog: [1.30, 1.65, 2.05], dens: .0004, k: .02, nz: .4, g: .5, air: [1.2, 1.6, 2.05], airD: 1.0e-4,
    cov: .46, cden: 10, cbase: 2.2, ctop: 3.4, cloudL: [10.5, 9.8, 7.4], cloudS: [1.7, 2.3, 2.6], streak: .7, shadow: .55, rock: [.13, .14, .14], snow: .3, dust: .25, seed: .2, ev: 0.47, lift: [0.045, 0.056, 0.064], gain: [0.98, 0.97, 0.96], pow: 1.3, sat: 1.16, bloom: .08 }),
  M('lily', { elev: 40, sun: [6.8, 6, 5], fill: 2, fillC: [.95, 1, 1.05], top: [.215, .315, .470], hor: [.52, .66, .70], art: .70, lut: 1.5, pw: .55, fog: [.10, .12, .14], dens: .0050, k: .20, nz: .8, air: [.21, .26, .28], airD: 1.2e-4, shaft: 1.3,
    cov: .46, cden: 14, cloudL: [1.9, 1.95, 1.9], cloudS: [.27, .33, .37], shadow: .6, rock: [.06, .08, .06], snow: 0, dust: .7, fly: .5, mist: .5, ev: .78, lift: [.010, .014, .010], gain: [.960, .960, .920], pow: 1.35, sat: 1, bloom: .08 }),
  M('hollow', { elev: 20, sun: [8.4, 6.7, 4.6], fill: 1.4, fillC: [.80, 1, 1.25], bounce: [.45, .45, .4], side: [.4, .32, .2], top: [.24, .33, .46], hor: [.78, .80, .78], art: .80, lut: 1.4, pw: .55, fog: [.150, .205, .315], dens: .0125, y0: 4, k: .06, nz: .75, g: .60, shaft: .85, air: [.26, .305, .392], airD: 3e-4,
    cov: .40, cden: 10, cloudL: [1.35, 1.25, 1.1], cloudS: [.34, .42, .54], shadow: .35, rock: [.05, .06, .06], snow: 0, dust: 1.6, leaf: .8, fly: .15, mist: .4, ev: 1.16, lift: [0.012, 0.04, 0.052], gain: [.970, .950, .910], pow: 1.28, sat: 1.16, bloom: .18 }),
  M('grey', { elev: 38, sun: [1.9, 1.7, 1.45], fill: 2.3, fillC: [.98, 1, 1.03], bounce: [.4, .4, .4], side: [0, 0, 0], top: [2.42, 2.56, 2.52], hor: [1.52, 1.77, 1.84], art: .95, lut: 1, pw: .6, halo: .15, fog: [.75, .87, .93], dens: .0092, y0: 2, k: .032, nz: .6, g: .4, shaft: .6, air: [.9, 1.05, 1.12], airD: 6e-4,
    cov: .66, cden: 5, cbase: 1.2, ctop: 2.6, cloudL: [2.9, 3.1, 2.9], cloudS: [1.7, 1.9, 1.95], shadow: 0, rock: [.06, .07, .07], snow: 0, dust: .15, mist: .8, ev: .72, lift: [0.04, 0.043, 0.048], gain: [.970, .975, .985], pow: 1.3, sat: 0.66, bloom: .10 }),
  M('ember', { elev: null, sun: [.62, .20, .05], fill: .64, fillC: [.95, 1, 1.10], bounce: [.5, .42, .3], side: [.10, .06, .03], top: [.026, .032, .051], hor: [.079, .083, .091], art: .90, lut: 1, pw: .6, fog: [.034, .038, .036], dens: .006, y0: 1, k: .15, nz: .7, g: .65, air: [.06, .062, .07], airD: 1.6e-4,
    cov: .42, cden: 9, cbase: 2.2, ctop: 3.2, cloudL: [.10, .085, .085], cloudS: [.024, .029, .042], streak: .6, shadow: .1, rock: [.05, .055, .055], snow: 0, dust: .5, fly: 1, mist: .2, ev: 2.7, lift: [.046, .046, .034], gain: [.955, .910, .865], pow: 1.22, sat: .96, bloom: .25 }),
];
export const MOOD_ID = Object.fromEntries(MOODS.map((m, i) => [m.id, i]));
export const EMBER = { i: 12, x: -430, z: 690, r: 110 };
const LOG = ['sun', 'fill', 'fillC', 'top', 'hor', 'lut', 'fog', 'dens', 'k', 'air', 'airD', 'cloudL', 'cloudS', 'ev'];
const LIN = ['bounce', 'side', 'art', 'pw', 'halo', 'nz', 'shaft', 'g', 'cov', 'cden', 'cbase', 'ctop', 'streak', 'shadow', 'sea', 'range', 'rock', 'snow', 'dust', 'seed', 'leaf', 'fly', 'mist', 'lift', 'gain', 'pow', 'sat', 'bloom'];
const isA = Array.isArray, ln = (v) => Math.log(Math.max(v, 1e-6));
// Flat tables: no allocation per frame.
const PLAN = [...LOG.map((k) => [k, true]), ...LIN.map((k) => [k, false])].map(([key, log]) => ({ key, log, n: isA(D[key]) ? 3 : 1, t: MOODS.map((m) => (isA(m[key]) ? m[key] : [m[key]]).map((v) => (log ? ln(v) : v))) }));

/** Tuning aid: change one mood while the game runs, e.g. ctx.modules.sky.retune('lawn', { ev: .7 }). */
export function retune(id, patch) { const i = MOOD_ID[id]; Object.assign(MOODS[i], patch); for (const p of PLAN) if (p.key in patch) { const v = patch[p.key]; p.t[i] = (isA(v) ? v : [v]).map((x) => (p.log ? ln(x) : x)); } }
export function emptyMood() { const o = { id: 'down', elev: 34 }; for (const p of PLAN) o[p.key] = p.n === 3 ? [0, 0, 0] : 0; return o; }
/** Mix all moods with weights w (length 13, sum 1) into out. */
export function mixMoods(w, out) {
  for (const p of PLAN) for (let c = 0; c < p.n; c++) {
    let s = 0; for (let i = 0; i < 13; i++) if (w[i] > 1e-5) s += w[i] * p.t[i][c];
    if (p.log) s = Math.exp(s); if (p.n === 3) out[p.key][c] = s; else out[p.key] = s;
  }
  let e = 0, es = 0, b = 0; for (let i = 0; i < 13; i++) { if (i < 12) { e += w[i] * MOODS[i].elev; es += w[i]; } if (w[i] > w[b]) b = i; }
  out.elev = es > .05 ? e / es : 13; out.id = MOODS[b].id; return out;
}
/** Highest elevation speed (deg/s) at which a 10 m tree's shadow tip crawls slower than v m/s. */
export const crawl = (elevDeg, v = .035) => { const s = Math.sin(Math.max(elevDeg, 3) * Math.PI / 180); return v * s * s / 10 * 180 / Math.PI; };
