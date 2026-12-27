// outfits.js - four travellers of long ago, as patterns for cloth.js. A pattern says where each point of a sheet lies on the resting body, how long the threads are ( more than the body needs: that makes the folds ),
// what it is sewn to and which parts of the body it feels. The stiff parts ( turban, torso, sleeves, boots, belts, hands ) are baked by tools/people/bake.mjs.
import { B } from './skeleton.js'; import { CAP } from './caps.js'; import { clamp, lerp, ss } from '../life/rig.js';
const { sin, cos, PI, hypot, min, max, abs, sqrt } = Math, D = PI / 180, FREE = Infinity;
export const SLOT = { head: 0, cloak: 1, tunic: 2, sash: 3 }, CLOTH = { linen: 0, wool: 1, stripe: 2, check: 3, leather: 4, skin: 5, void: 6, glass: 7, sole: 8 };   // cloth: which weave the shader paints
export const OUTFITS = [
  { id: 'rider', name: 'The Rider', colors: ['#ddd0b8', '#26221d', '#54432f', '#6b3a24'] },
  { id: 'scout', name: 'The Scout', colors: ['#26282c', '#45453a', '#8a7756', '#74291e'] },
  { id: 'traveller', name: 'The Traveller', colors: ['#e4dccb', '#231d1a', '#c9bda3', '#a77c34'] },
  { id: 'maghrebi', name: 'The Maghrebi', colors: ['#c9b48f', '#b59c78', '#6a4a34', '#33424a'] },
].map((o) => ({ ...o, slots: ['Head cloth', 'Cloak', 'Tunic', 'Sash'] }));

// ---- which bones carry a point of the trunk
export function trunk(x, y, z, arm = 1) {
  const w = {}; const add = (n, k) => { if (k > .002) w[n] = (w[n] ?? 0) + k; }, ax = abs(x), S = x > 0 ? 'L' : 'R', p = 1 - ss(.97, 1.09, y), c = ss(1.08, 1.24, y); add('pelvis', p); add('spine', max(0, 1 - p - c)); const out = ss(.10, .20, ax) * ss(1.22, 1.38, y) * arm; add('chest', c * (1 - out)); add('clav' + S, c * out * .55); add('arm' + S, c * out * .45); return w; }
const top3 = (w) => { const l = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 3), s = l.reduce((a, e) => a + e[1], 0); return l.map(([n, k]) => [B[n], k / s]); };
/** nu points round, nv down. at( u, v, i, j ) -> place on the resting body, wide( v, j ) -> length of the thread across, or null = as it lies, lim( u, v, j ) -> how far it may leave its place */
function sheet({ name, slot, cloth, nu, nv, at, wide = null, down = 1, lim, skin = trunk, weld = null, rods, uv = null, air = 1.6, flutter = .6, shear = .22, fold = .62, bend = .5, thick = .012, mu = .35, damp = .8, calm = .12, over = 0, rank = 1, memory = .06, hem = .006, trim = 0, two = 2, gather = 0, arms = false, seam = false, tie = null, side = .10, guard = false }) {
  const N = nu * nv, p = { name, slot, cloth, nu, nv, weld, air, flutter, shear, fold, bend, thick, mu, damp, calm, over, rank, memory, hem, trim, two, gather, arms, seam, tie, side, guard, pos: new Float64Array(N * 3), bi: new Uint8Array(N * 3), bw: new Float64Array(N * 3), lim: new Float64Array(N), lu: new Float64Array(N), lv: new Float64Array(N), tether: new Float64Array(N), mass: new Float64Array(N), ld: new Float64Array(N), lu2: new Float64Array(N), lv2: new Float64Array(N), press: new Float64Array(N), anchor: new Uint16Array(N), uv: new Float32Array(N * 2) };
  const P = (i, j) => { const o = (j * nu + i) * 3; return [p.pos[o], p.pos[o + 1], p.pos[o + 2]]; }, far = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * nu + i, u = i / (nu - 1), v = j / (nv - 1), q = at(u, v, i, j); p.pos.set(q, k * 3); p.lim[k] = lim(u, v, j, q); top3(skin(...q, u, v)).forEach(([b, w], s) => { p.bi[k * 3 + s] = b; p.bw[k * 3 + s] = w; }); }
  let down_ = 0; for (let j = 0; j < nv; j++) { const W = wide?.(j / (nv - 1), j); for (let i = 0; i < nu; i++) { const k = j * nu + i; p.lu[k] = i < nu - 1 ? (W ? W / (nu - 1) : far(P(i, j), P(i + 1, j))) : p.lu[k - 1]; if (j < nv - 1) p.lv[k] = typeof down === 'function' ? down(i / (nu - 1), j) : far(P(i, j), P(i, j + 1)) * down; else p.lv[k] = p.lv[k - nu]; } }
  // where cloth is sewn on or held close it is cut to fit: no thread shorter than the way it has to go
  const near = (k) => p.lim[k] < .04; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * nu + i; if (i < nu - 1 && (near(k) || near(k + 1))) p.lu[k] = max(p.lu[k], far(P(i, j), P(i + 1, j)) * 1.02); if (j < nv - 1 && near(k)) p.lv[k] = max(p.lv[k], far(P(i, j), P(i, j + 1))); }
  for (let k = 0; k < N; k++) { p.mass[k] = p.lim[k] === 0 ? 0 : 1; if (k >= nu) p.ld[k] = p.lu[k] * p.lu[k - nu] + p.lv[k - nu] * p.lv[k - nu]; p.lu2[k] = p.lu[k] * p.lu[k]; p.lv2[k] = p.lv[k] * p.lv[k]; }
  // folds that were pressed in: how far every second point is apart in the pattern as it was laid
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu - 2; i++) p.press[j * nu + i] = min(far(P(i, j), P(i + 2, j)) * 1.01, (p.lu[j * nu + i] + p.lu[j * nu + i + 1]) * .995) ** 2;
  // a free point hangs from the last sewn or held one above it
  for (let i = 0; i < nu; i++) { let a = -1, L = 0; for (let j = 0; j < nv; j++) { const k = j * nu + i; if (p.lim[k] < .05) { a = k; L = 0; } else if (a >= 0) { p.anchor[k] = a; p.tether[k] = L * 1.012 + (p.lim[a] || 0); } L += p.lv[k]; } }
  p.first = 0; while (p.first < N && p.lim[p.first] === 0) p.first++; p.held = N; while (p.held > 0 && p.lim[p.held - 1] === FREE) p.held--; p.arm = Uint8Array.from(rods, ([n]) => /^(fore|hand)L/.test(n) ? 1 : /^(fore|hand)R/.test(n) ? 2 : 0); p.rods = new Float64Array(rods.flatMap(([n, e, a, b]) => [CAP[n], e, a ?? 0, b ?? nv]));
  // threads in metres: x across, y down. A fixed width, so the pattern spreads with the cloth
  let mean = 0; for (let k = 0; k < N; k++) mean += p.lu[k] / N; for (let i = 0; i < nu; i++) { down_ = 0; for (let j = 0; j < nv; j++) { const k = j * nu + i, q = uv ? uv(i / (nu - 1), down_, i, j) : [(i - (nu - 1) / 2) * mean, down_]; p.uv[k * 2] = q[0]; p.uv[k * 2 + 1] = q[1]; down_ += p.lv[k]; } }
  return p;
}
const wave = (u, n, s) => sin(u * n * 2 * PI + s) * .7 + sin(u * (n * 1.63) * 2 * PI + s * 2.3) * .45;
const LEGS = (e = 0) => [['hips', e * .3], ['thighL', .004 + e], ['thighR', .004 + e], ['shinL', .006 + e], ['shinR', .006 + e], ['footL', .004], ['footR', .004]], TORSO = [['torsoL', .004], ['torsoR', .004]], ARMS = (e = 0) => [['shoulderL', .004], ['shoulderR', .004], ['upperL', .012 + e * .5], ['upperR', .012 + e * .5], ['foreL', .012 + e], ['foreR', .012 + e], ['handL', .010 + e * .8], ['handR', .010 + e * .8]];
/** The skirt of a tunic or robe: a ring at the belt that widens downwards */
function skirt({ y0, y1, nu, nv, w0 = .96, w1, a = .152, b = .122, slit = 99, hold = [0, .030], waves = 6, seed = 1, flare = .30, legs = 0, ...o }) {
  const len = y0 - y1; return sheet({ nu, nv, weld: [0, slit], rank: 1, guard: true, rods: LEGS(legs), wide: (v) => lerp(w0, w1, Math.pow(v, .85)), at(u, v) { const t = u * 2 * PI, y = y0 - v * len, g = 1 + v * flare, r = v * .030 * wave(u, waves, seed) * (u > .02 && u < .98 ? 1 : 0); return [sin(t) * (a * g + r), y, cos(t) * (b * g + r) - .008]; }, lim: (u, v, j) => hold[j] ?? FREE, skin: (x, y, z) => ({ pelvis: 1 }), ...o }); }
/** Cloak, bisht, burnous: from the neck over the shoulders and the hanging arms, open in front */
function cloak({ nu, nv, len, open = 24, w1, a = .270, b = .168, seed = 2, waves = 7, neck = .082, hold = 1, flare = .16, collar = 1.505, full = 1.12, arms = 0, ...o }) {
  const edge = (t) => { const s = sin(t), c = cos(t), m = Math.pow(Math.pow(abs(s) / a, 2.5) + Math.pow(abs(c) / b, 2.5), -1 / 2.5); return [s * m, 1.378 + .086 * s * s + (c < 0 ? .034 * c * c : -.008 * c * c), c * m - .012]; }, ring = (t) => [sin(t) * (neck + .012), collar - (cos(t) > 0 ? .055 * cos(t) : 0), cos(t) * neck - .022];
  const T = (u) => (open + u * (360 - 2 * open)) * D, d = (p, q) => hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), part = (360 - 2 * open) / 360, per = (r) => 2 * PI * r * part, W = (s) => (s < .20 ? lerp(per(.086), per(.222), s / .20) : lerp(per(.222), w1, Math.pow((s - .20) / (len - .20), .9))) * lerp(1, full, ss(0, .25, s));
  // where the folds are: not evenly, a person did not iron them
  const ph = (u) => u * waves * 2 * PI + 1.1 * sin(u * 2 * PI * 2 + seed) + .7 * sin(u * 2 * PI * 3.3 + seed * 2.1), size = (u) => .85 + .35 * sin(u * 2 * PI * 2.7 + seed * 3);
  return sheet({ nu, nv, rods: [['neck', .012, 0, 4], ...TORSO, ...ARMS(arms), ['hips', .012], ['thighL', .012], ['thighR', .012], ['shinL', .012], ['shinR', .012]], wide: (v) => W(v * len),
    at(u, v) { const t = T(u), s = v * len, n = ring(t), e = edge(t), l = d(n, e) * 1.03, g = max(0, s - l), k = clamp(s / l), bow = sin(k * PI) * .030, q = [0, 1, 2].map((i) => lerp(n[i], e[i], k)); q[1] += bow; const f = 1 + g * flare, P = per(.222) * f, more = max(0, W(s) / P - 1), r = min(1, g * 5) * sqrt(more) * P / waves * .46 * size(u) * sin(ph(u)); q[0] = q[0] * f + sin(t) * (r + abs(r) * .25); q[2] = (q[2] + .012) * f - .012 + cos(t) * (r + abs(r) * .25); q[1] -= g; return q; },
    down: () => len / (nv - 1), lim: (u, v, j) => { const s = v * len, side = abs(sin(T(u))); return s < .07 ? 0 : s < .13 ? .010 * hold : s < .13 + .075 * side ? .030 * hold : FREE; }, over: .034, rank: 2, thick: .016, side: .06, memory: .07, ...o });
}
/** A strip that hangs from a knot: turban end, sash end. dir = the way it leaves the knot */
function tail({ nu, nv, len, w, from, skin, rods, dir = [0, -1, 0], side = [1, 0, 0], ...o }) { return sheet({ nu, nv, rods, skin: () => skin, wide: (v) => w * lerp(.55, 1, min(1, v * 4)), at(u, v) { const s = v * len, k = min(1, s / .10), c = (u - .5) * w * lerp(.5, 1, k); return [0, 1, 2].map((i) => from[i] + side[i] * c + dir[i] * min(s, .06) + (i === 1 ? -max(0, s - .06) : 0)); }, down: () => len / (nv - 1), lim: (u, v, j) => j < 1 ? 0 : FREE, fold: .5, bend: .3, shear: .3, rank: 4, memory: 0, ...o }); }
/** Keffiyeh: one square cloth over crown and shoulders. i goes round the head, j from the crown outwards. Closed from crown to brow, below it the edges run past the temples and cheeks and down over the chest: the face lies in their shadow */
function keffiyeh({ nu, nv, len, brow, ...o }) {
  const step = len / (nv - 1), wide = (s) => ss(brow * step - .005, brow * step + .10, s) * 40 * D - ss(.28, .52, s) * 17 * D, T = (u, s) => { const o = wide(s); return o + u * (2 * PI - 2 * o); };
  return sheet({ nu, nv, weld: [0, brow], rods: [['head', .020, 0, 10], ['neck', .02], ['torsoL', .034], ['torsoR', .034], ['shoulderL', .040], ['shoulderR', .040], ['upperL', .040], ['upperR', .040]], skin: (x, y) => { const h = ss(1.50, 1.60, y); return { head: h, chest: 1 - h }; },
    at(u, v, i, j) { const s = j * step, t = T(u, s), hx = .116, hz = .134, hy = .146, a = min(s / .165, PI / 2 * .98), g = max(0, s - .165 * PI / 2 * .98), c = cos(t), r = sin(a); let x = sin(t) * hx * r, z = c * hz * r - .012, y = 1.690 + hy * cos(a) - g; const f = 1 + max(0, g - .07) * 1.1, w = min(1, g * 6) * .020 * wave(u, 6, 1.7) * (i > 0 && i < nu - 1 ? 1 : .3); x = x * f + sin(t) * w; z = (z + .012) * f - .012 + c * w; if (c > 0) z += ss(.14, .22, s) * .030 * c; return [x, y, z]; },
    wide: (v, j) => { const s = j * step; return max(.02, 2 * PI * s * lerp(1, .56, ss(.10, .50, s)) * (1 - wide(s) / PI)); }, down: () => step, lim: (u, v, j) => { const s = j * step, e = min(u, 1 - u) * (nu - 1); return s < .115 ? 0 : s < .20 ? .006 : s < .29 ? (e < 1.5 ? .012 : .030) : s < .36 && e < 1.5 ? .035 : FREE; }, uv: (u, d, i, j) => { const s = j * step, a = T(u, s) + .6; return [sin(a) * s, cos(a) * s]; }, side: .09, over: .024, rank: 3, memory: .03, ...o }); }
/** The hood of a burnous, deep and pointed. i along the opening from the left collar over the brow to the right one, j from the opening back to the seam that runs from the point down to the nape */
function hood({ nu, nv, ...o }) {
  const open = (u) => { const t = (u - .5) * 2, a = abs(t), k = Math.pow(a, 1.25); return [Math.sign(t) * -1 * lerp(0, .135, ss(0, .42, a)) * lerp(1, .72, ss(.6, 1, a)), 1.848 - .378 * k - .02 * ss(.8, 1, a), .176 - .055 * ss(.35, 1, a) + .020 * (1 - ss(0, .25, a))]; }, seam = (u) => { const a = abs((u - .5) * 2); return [0, lerp(1.955, 1.485, Math.pow(a, 1.1)), lerp(-.285, -.118, ss(0, .55, a))]; };
  return sheet({ nu, nv, seam: true, rods: [['head', .020], ['neck', .034]], skin: (x, y, z) => { const h = ss(1.47, 1.60, y); return { head: h, chest: 1 - h }; }, at(u, v) { const A = open(u), C = seam(u), a = abs((u - .5) * 2), s = Math.sign(u - .5) * -1, b = sin(v * PI) * lerp(.02, .062, ss(0, .4, a)) + .035 * sin(PI * v) * ss(.2, .6, a); return [lerp(A[0], C[0], Math.pow(v, 1.7)) + s * b * .75, lerp(A[1], C[1], v) + sin(v * PI) * .028 * (1 - a), lerp(A[2], C[2], v)]; },
    lim: (u, v, j) => { const a = abs((u - .5) * 2); return a > .93 ? 0 : v < .2 ? .012 : lerp(.026, .010, a) + .030 * ss(.6, 1, v) * (1 - ss(0, .35, a)); }, uv: (u, d, i, j) => [(u - .5) * 1.0, d], ...o }); }

const HEADTAIL = [['torsoL', .052, 3], ['torsoR', .052, 3], ['shoulderL', .040, 3], ['shoulderR', .040, 3], ['neck', .078, 3], ['head', .030, 2], ['upperL', .02, 3], ['upperR', .02, 3]], HIPTAIL = [['hips', .035, 2], ['thighL', .035, 2], ['thighR', .035, 2], ['shinL', .03, 2], ['shinR', .03, 2]];
/** The sheets of an outfit, from the skin outwards */
export function patterns(id) {
  const o = typeof id === 'number' ? OUTFITS[id].id : id, { linen, wool, stripe, check } = CLOTH, S = SLOT;
  if (o === 'rider') return [
    skirt({ name: 'tunic', slot: S.tunic, cloth: linen, nu: 29, nv: 9, y0: 1.035, y1: .52, w1: 2.10, slit: 5, air: 1.5, waves: 6, hem: .005, gather: .5 }),
    tail({ name: 'sash', slot: S.sash, cloth: linen, nu: 4, nv: 9, len: .46, w: .11, from: [.118, 1.015, .110], dir: [.2, -.9, .4], side: [.82, 0, -.57], skin: { pelvis: 1 }, rods: HIPTAIL, air: 1.7, hem: .003, trim: 3 }),
    cloak({ name: 'cloak', slot: S.cloak, cloth: wool, nu: 35, nv: 18, len: 1.30, w1: 2.75, open: 20, air: .80, flutter: .35, fold: .66, bend: .5, hem: .010, damp: .9, waves: 7, gather: .25, arms: .010 }),
    tail({ name: 'end', slot: S.head, cloth: linen, nu: 5, nv: 11, len: .55, w: .17, from: [-.048, 1.645, -.118], dir: [-.1, -.3, -1], side: [1, 0, 0], skin: { head: 1 }, rods: HEADTAIL, over: .014, air: 2.2, flutter: 1, hem: .003, trim: 2 }),
  ];
  if (o === 'scout') return [
    skirt({ name: 'tunic', slot: S.tunic, cloth: linen, nu: 29, nv: 8, y0: 1.035, y1: .62, w1: 1.80, slit: 9, air: 1.7, waves: 7, hem: .004, gather: .6, legs: .038, a: .160, b: .130 }),
    tail({ name: 'sashA', slot: S.sash, cloth: linen, nu: 4, nv: 11, len: .58, w: .13, from: [.134, 1.03, .080], dir: [.5, -.8, .3], side: [.55, 0, -.83], skin: { pelvis: 1 }, rods: HIPTAIL, air: 1.9, flutter: .8, hem: .003, trim: 2 }),
    tail({ name: 'sashB', slot: S.sash, cloth: linen, nu: 4, nv: 8, len: .40, w: .11, from: [.142, 1.03, .054], dir: [.7, -.7, .1], side: [.35, 0, -.93], skin: { pelvis: 1 }, rods: HIPTAIL, air: 1.9, flutter: .8, hem: .003, trim: 2 }),
    tail({ name: 'tail', slot: S.head, cloth: linen, nu: 6, nv: 21, len: 1.12, w: .21, from: [.026, 1.672, -.124], dir: [.15, 0, -1], side: [1, 0, .1], skin: { head: 1 }, rods: HEADTAIL, over: .012, air: 2.3, flutter: 1.25, hem: .003, trim: 2 }),
    tail({ name: 'tail2', slot: S.head, cloth: linen, nu: 5, nv: 12, len: .60, w: .15, from: [-.026, 1.655, -.122], dir: [-.25, -.2, -1], side: [1, 0, -.1], skin: { head: 1 }, rods: HEADTAIL, over: .012, air: 2.3, flutter: 1.25, hem: .003, trim: 2 }),
  ];
  if (o === 'traveller') return [
    skirt({ name: 'thobe', slot: S.tunic, cloth: linen, nu: 26, nv: 14, y0: 1.18, y1: .13, w0: 1.04, w1: 2.60, a: .166, b: .138, flare: .55, slit: 6, hold: [0, .016, .045], skin: trunk, air: 1.6, waves: 6, hem: .004, gather: .2 }),
    cloak({ name: 'bisht', slot: S.cloak, cloth: wool, nu: 32, nv: 18, len: 1.40, w1: 2.75, open: 17, air: 1.05, flutter: .5, fold: .62, bend: .4, hem: .005, waves: 8, seed: 5, trim: 1, gather: .3, arms: .020 }),
    keffiyeh({ name: 'keffiyeh', slot: S.head, cloth: check, nu: 26, nv: 13, len: .70, brow: 3, air: 1.5, flutter: .55, shear: .30, thick: .012, hem: .003, trim: 4 }),
  ];
  return [
    skirt({ name: 'djellaba', slot: S.tunic, cloth: stripe, nu: 29, nv: 14, y0: 1.035, y1: .15, w1: 2.55, flare: .55, slit: 5, air: 1.3, waves: 6, hem: .006, gather: .4 }),
    cloak({ name: 'burnous', slot: S.cloak, cloth: wool, nu: 35, nv: 19, len: 1.36, w1: 3.0, open: 6, weld: [2, 5], air: .85, flutter: .35, fold: .66, bend: .5, hem: .009, waves: 7, seed: 3.4, neck: .098, gather: .25, trim: 5, arms: .036 }),
    hood({ name: 'hood', slot: S.cloak, cloth: wool, nu: 17, nv: 9, air: .7, flutter: .2, fold: .7, bend: .6, hem: .011, thick: .010, trim: 5 }),
    tail({ name: 'tassel', slot: S.sash, cloth: linen, nu: 3, nv: 7, len: .26, w: .035, tie: [2, 8 * 17 + 8], from: [0, 1.945, -.292], dir: [0, -.5, -1], side: [1, 0, 0], skin: { head: 1 }, rods: HEADTAIL, air: 1.2, flutter: .6, hem: .008, trim: 0 }),
  ];
}
