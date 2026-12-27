// Small lived-in things for the House: split firewood, boots, dried herbs, a map without words, an enamel mug, a woollen blanket over a chair.
// Everything is ordinary and used. No figures, no writing, nothing that hangs there only to be looked at.
import { mat, rng, board, tube, sheet, lathe, curve, lerp, smooth, noise3, fbm, clamp, PLANK, METAL, REED, BARK, PINE, BOULDER, DEG, TAU } from './wood-gen.mjs';

// One split billet along +X, length L: a wedge of a round log, bark on the outer arc, pale wood on the split faces and the ends.
export function billet(g, L, r, open, seed) {
  const R = rng(seed), n = 5, ns = 3, P = [], Q = [], I = [], pale = [lerp(.52, .66, R()), lerp(.36, .46, R()), lerp(.20, .27, R())];
  const rim = (s, k) => { const a = -open / 2 + open * k / n, q = r * (1 + .07 * noise3(s * 5 + seed, k, 2)); return [s * L - L / 2, Math.cos(a) * q, Math.sin(a) * q]; };
  const heart = (s) => [s * L - L / 2, .06 * r + .10 * r * noise3(s * 4, seed, 7), .10 * r * noise3(s * 4, seed, 3)];
  for (let s = 0; s <= ns; s++) for (let k = 0; k <= n; k++) { P.push(...rim(s / ns, k)); Q.push(4 + k / n * .5, 4 + s / ns * L / 2); }
  for (let s = 0; s < ns; s++) for (let k = 0; k < n; k++) { const o = s * (n + 1) + k, d = o + n + 1; I.push(o, o + 1, d, o + 1, d + 1, d); }
  g.emit(P, Q, I, { l: seed % 3 ? BARK : PINE, t: [.95, .90, .84], crease: -1 });
  for (const side of [0, n]) {
    const p = [], q = [], i = []; for (let s = 0; s <= ns; s++) { p.push(...heart(s / ns), ...rim(s / ns, side)); q.push(4 + s / ns * L / 1.8, 4.05, 4 + s / ns * L / 1.8, 4.05 + r / 1.8); }
    for (let s = 0; s < ns; s++) { const o = s * 2; if (side) i.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); else i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.emit(p, q, i, { l: PLANK, t: pale, pt: .80 });
  }
  for (const e of [0, 1]) {
    const p = [...heart(e)], q = [4, 4], i = []; for (let k = 0; k <= n; k++) { p.push(...rim(e, k)); q.push(4 + Math.cos(k) * .03, 4 + Math.sin(k) * .03); }
    for (let k = 0; k < n; k++) { if (e) i.push(0, k + 1, k + 2); else i.push(0, k + 2, k + 1); }
    const tone = R.r(.72, 1.02); g.emit(p, q, i, { l: PLANK, t: pale.map((v) => v * tone), pt: .85, sh: (v) => (v ? .72 : 1.05) });
  }
}

// One leather boot, sole at y 0, toe towards +Z. side = 1 left, -1 right. Rings fan round the instep from the shaft to the ball of the foot, then run on to the toe.
export function boot(g, side, lod, { seed = 1, slump = .02 } = {}) {
  const seg = lod ? 10 : 22, rows = [], F = [.118, .040], back = (a) => lerp(.104, .150, Math.sin(clamp(a / (55 * DEG), 0, 1) * Math.PI / 2)) * lerp(1, .74, smooth(62 * DEG, 90 * DEG, a));
  for (const [y, w, d, z] of [[.285, .058, .062, -.012], [.283, .062, .066, -.012], [.26, .060, .064, -.013], [.215, .056, .060, -.012], [.165, .051, .056, -.012]]) rows.push({ y, z: z + slump * (y - .12) * 2, w, d, a: 0 });
  for (const a of [4, 22, 40, 56, 70, 82, 90]) { const t = a * DEG, l = back(t) / 2; rows.push({ y: F[0] - Math.sin(t) * l, z: F[1] - Math.cos(t) * l, w: lerp(.046, .040, smooth(20, 60, a)), d: l, a: t }); }
  for (const [z, top, w] of [[.075, .092, .045], [.110, .078, .049], [.145, .067, .048], [.175, .059, .042], [.198, .048, .030], [.210, .034, .012]]) rows.push({ y: (top + .012) / 2, z, w, d: (top - .012) / 2, a: 90 * DEG });
  const p = [], q = [], idx = [], st = { l: BOULDER, pt: .985, tf: (v, x, y, z) => { const wear = .75 + .5 * smooth(.02, .12, z) * smooth(.09, .03, y) + .22 * noise3(x * 40, y * 40 + seed, z * 40), dust = smooth(.05, .012, y) * .5; return [lerp(.27 * wear, .34, dust), lerp(.150 * wear, .27, dust), lerp(.078 * wear, .19, dust)]; } };
  rows.forEach((r, j) => { for (let i = 0; i <= seg; i++) { const t = i / seg * TAU, c = Math.cos(t), s = Math.sin(t), x = s * r.w * (1 - .10 * smooth(.0, .9, c) * (r.a > .5 ? 1 : 0)), u = c * r.d, crease = r.a > .2 && r.a < 1.3 ? .0030 * Math.sin(j * 2.4 + 1) * smooth(.2, 1, c) : 0, dy = Math.sin(r.a) * (u + crease), dz = Math.cos(r.a) * (u + crease), y = Math.max(.013, r.y + dy); p.push(x * (1 + (r.z > .06 ? side * .10 * Math.sign(x) : 0)) + (r.z > .06 ? side * -.006 : 0), y, r.z + dz); q.push(4 + i / seg * .12, 4 + j * .02); } });
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < seg; i++) { const o = j * (seg + 1) + i, d = o + seg + 1; idx.push(o, d, o + 1, o + 1, d, d + 1); }
  g.emit(p, q, idx, { crease: -.2, ...st });
  // the dark inside of the shaft, the sole and the heel
  lathe(g, [[.052, .282], [.049, .20], [.0, .19]], lod ? 8 : 16, { l: BOULDER, t: [.030, .020, .014], pt: 1 });
  const out = Array.from({ length: seg + 1 }, (_, i) => { const t = i / seg * TAU, z = .078 + Math.cos(t) * .138, w = lerp(.040, .052, smooth(-.02, .14, z)) * (1 - .22 * smooth(.10, .02, Math.abs(z - .055))); return [Math.sin(t) * w, z]; }), P = [], U = [], I = [];
  for (const y of [0, .014]) for (const [x, z] of out) { P.push(x, y, z); U.push(4 + x, 4 + z); } for (let i = 0; i < seg; i++) I.push(i, i + 1, i + seg + 1, i + 1, i + seg + 2, i + seg + 1); const c = P.length / 3; P.push(0, .014, .078); U.push(4, 4); for (let i = 0; i < seg; i++) I.push(c, i + seg + 1, i + seg + 2);
  g.emit(P, U, I, { l: BOULDER, t: [.13, .095, .065], pt: 1, crease: .3 });
  if (!lod) for (let k = 0; k < 5; k++) { const y = .112 + k * .028, z = lerp(.052, .040, k / 4) + slump * (y - .12) * 2; tube(g, [[-.022, y, z - .004], [0, y + .006, z + .010], [.022, y + .010, z - .004]], .0022, 5, { l: PLANK, t: [.30, .24, .16], pt: 1 }); }
}

// A bunch of drying herbs, hanging down from the origin. kind: 0 lavender, 1 sage, 2 yarrow, 3 thyme
export function herbs(g, lod, kind, seed) {
  const R = rng(seed), stem = [[.20, .22, .13], [.26, .27, .18], [.25, .22, .12], [.22, .18, .11]][kind], len = [.34, .28, .36, .24][kind], n = lod ? 7 : 26, tie = .055;
  tube(g, [[0, .02, 0], [0, -tie, 0]], .0022, 4, { l: PLANK, t: [.42, .34, .22], pt: 1 }); for (const y of [-tie, -tie - .006, -tie - .012]) g.at(mat(0, y, 0), () => lathe(g, [[.0125, -.003], [.0145, 0], [.0125, .003]], lod ? 6 : 12, { l: PLANK, t: [.45, .36, .23], pt: 1 }));
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, k = Math.sqrt(R()), sp = k * [.060, .075, .070, .060][kind], L = len * R.r(.78, 1.08), x = Math.cos(a), z = Math.sin(a), at = (t) => [x * (k * .008 + sp * t * t), .015 - t * L, z * (k * .008 + sp * t * t)], tone = R.r(.75, 1.2);
    tube(g, [0, .3, .65, 1].map(at), .0013, lod ? 3 : 4, { l: PLANK, t: stem.map((v) => v * tone), pt: 1 }, { caps: false });
    const tip = at(1); if (kind === 0) for (let q = 0; q < (lod ? 2 : 6); q++) { const p = at(1 - q * .045); g.at(mat(p[0], p[1], p[2], a + q), () => lathe(g, [[.0006, -.010], [.0052, -.004], [.0042, .003], [.0006, .008]], lod ? 3 : 5, { l: REED, t: [.20 * tone, .155 * tone, .285 * tone], pt: 1 })); }
    else if (kind === 2) g.at(mat(tip[0], tip[1], tip[2], a, .3 * k), () => lathe(g, [[0, -.010], [.017, -.009], [.019, -.004], [.010, .004], [.001, .012]], lod ? 5 : 9, { l: REED, t: [.52 * tone, .47 * tone, .32 * tone], pt: 1 }, { wob: .25, seed: i }));
    else for (let q = 0; q < (lod ? 3 : kind === 1 ? 6 : 9); q++) { const t = R.r(.35, 1), p = at(t), b = R() * TAU, w = kind === 1 ? .0095 : .0045, l = kind === 1 ? .036 : .013, c = kind === 1 ? [.235, .265, .20] : [.165, .175, .095], cb = Math.cos(b), sb = Math.sin(b); sheet(g, 1, 2, (u, v) => { const s = Math.sin(Math.PI * clamp(v * .92 + .08, 0, 1)) * w * (u * 2 - 1); return [p[0] + cb * l * v - sb * s, p[1] - l * .55 * v * v - .003 * (u ? 1 : 0), p[2] + sb * l * v + cb * s]; }, { l: REED, t: c.map((e) => e * tone), pt: 1 }, { two: .0004, uv: (u, v) => [u * .02, v * .05] }); }
  }
}

// The valley, drawn by hand on a sheet of linen paper: water, paths, woods and hills. No words, no signs. Hangs in the XY plane, faces +Z, centre at the origin.
export function chart(g, lod, W = .82, H = .60) {
  const nx = lod ? 24 : 110, ny = lod ? 18 : 82, near = (p, x, y) => { let d = 9; for (let i = 0; i < p.length - 1; i++) { const [ax, ay] = p[i], [bx, by] = p[i + 1], dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1); d = Math.min(d, Math.hypot(ax + dx * t - x, ay + dy * t - y)); } return d; };
  const river = curve([[.34, -.02, 0], [.22, .06, 0], [.17, .16, 0], [.08, .10, 0], [.03, -.02, 0], [-.05, -.06, 0], [-.10, -.15, 0], [-.18, -.18, 0], [-.23, -.30, 0]], 8), brook = curve([[-.12, .24, 0], [-.06, .13, 0], [.02, .09, 0], [.08, .10, 0]], 6), way = curve([[-.36, .02, 0], [-.24, .06, 0], [-.14, .02, 0], [-.02, .05, 0], [.12, .01, 0], [.20, -.12, 0], [.33, -.16, 0]], 8), hills = [[-.27, .19], [-.20, .22], [-.14, .19], [-.32, .15], [.29, .20], [.24, .23]], woods = [[.22, -.04], [.26, -.06], [.29, .06], [.25, .11], [-.30, -.12], [-.26, -.16], [-.33, -.18], [.02, -.20], [.07, -.22], [-.02, .17]];
  const tf = (v, x, y) => {
    const old = .90 + .10 * fbm(x * 9, y * 9, 1, 3), edge = smooth(.05, 0, Math.min(W / 2 - Math.abs(x), H / 2 - Math.abs(y))), fold = smooth(.006, 0, Math.abs(x)) * .10 + smooth(.006, 0, Math.abs(y - .01)) * .08; let c = [.80 * old, .715 * old, .53 * old].map((q, i) => q * (1 - edge * [.18, .24, .34][i] - fold));
    const ink = (k, t) => { c = c.map((q, i) => lerp(q, t[i], k)); }, wob = .004 * noise3(x * 30, y * 30, 5);
    const lake = Math.hypot((x + .03) / 1.5, y + .115 + .3 * wob) - .052 + .012 * noise3(x * 22, y * 22, 3); ink(smooth(.012, -.004, lake) * .72, [.24, .36, .40]);
    ink(smooth(.0085, .0030, near(river, x, y) + wob) * .78, [.24, .36, .40]); ink(smooth(.0060, .0020, near(brook, x, y) + wob) * .65, [.26, .37, .40]);
    const pd = near(way, x, y) + wob * .5; ink(smooth(.0055, .0015, pd) * (Math.sin((x + y * .4) * 260) > -.2 ? .70 : .05), [.36, .16, .09]);
    for (const [a, b] of hills) { const t = (x - a) / .040, r = b + .038 * (1 - t * t); if (Math.abs(t) < 1) { ink(smooth(.0055, .0010, Math.abs(y - r)) * .75, [.24, .17, .11]); if (t > .1 && y < r && y > r - .030) ink(.28 * (Math.sin((x * 1.6 + y) * 420) > 0 ? 1 : .3), [.27, .20, .13]); } }
    for (const [a, b] of woods) for (const [p, q] of [[0, 0], [.018, .006], [.009, -.012]]) { const d = Math.hypot(x - a - p, y - b - q); ink(smooth(.0095, .0060, d) * .55, [.24, .29, .14]); }
    return c; };
  const sag = (x, y) => .004 * Math.sin(x * 9 + 1) * Math.cos(y * 7) + .010 * Math.pow(Math.abs(y) / (H / 2), 6) * Math.sin(x * 5 + 2);
  sheet(g, nx, ny, (u, v) => { const x = (u - .5) * W, y = (v - .5) * H; return [x, y, .010 + sag(x, y)]; }, { l: BOULDER, pt: 1, tf }, { flip: true, uv: (u, v) => [u * .05, v * .04] });
  for (const s of [-1, 1]) g.at(mat(0, s * (H / 2 + .004), .012), () => board(g, W + .05, .022, .018, { l: PLANK, t: [1.1, .95, .8], lod }, { seed: 61 + s, bevel: .004, ns: 3 }));
  tube(g, [[-.28, H / 2 + .012, .012], [0, H / 2 + .075, .006], [.28, H / 2 + .012, .012]], .0016, 5, { l: PLANK, t: [.42, .34, .22], pt: 1 });
}

// Enamel mug: chipped white, a dark blue rim, coffee in it
export function mug(g, lod, body = [.70, .69, .64], rim = [.030, .055, .115]) {
  const s = lod ? 12 : 28, tf = (v, x, y, z) => { const chip = noise3(x * 90 + 3, y * 70, z * 90) > .58 && (y < .012 || y > .060); return chip ? [.035, .033, .034] : y > .0765 ? rim : body; };
  lathe(g, [[0, .001], [.034, .001], [.0385, .006], [.0390, .030], [.0392, .072], [.0402, .077], [.0412, .0800], [.0402, .0822], [.0378, .0800], [.0372, .072], [.0368, .030], [.034, .008], [0, .007]], s, { l: BOULDER, pt: .995, tf });
  tube(g, curve([[.038, .064, 0], [.058, .066, 0], [.064, .046, 0], [.057, .024, 0], [.038, .020, 0]], 5), .0042, 7, { l: BOULDER, pt: .995, t: rim }); lathe(g, [[.0366, .062], [0, .0625]], s, { l: METAL, t: [.050, .024, .010], pt: 1 });
}

// A woollen blanket thrown over a chair back or a rail. w wide (X), hangs `front` metres towards -Z and `rear` towards +Z. Stripes run across.
export function throwOver(g, lod, { w = .40, front = .34, rear = .30, thick = .012, base = [.66, .62, .52], stripe = [.15, .24, .29], seed = 1 } = {}) {
  const L = front + rear + .05, n = lod ? 8 : 30, m = lod ? 12 : 44;
  sheet(g, n, m, (u, v) => { const x = (u - .5) * w, s = v * L - front, over = .025, ang = clamp((s + over) / (2 * over), 0, 1) * Math.PI, y = s < -over ? s + over : s > over ? -(s - over) : 0, hang = clamp((Math.abs(s) - over) / .3, 0, 1), fold = .010 * hang * Math.sin(u * 15 + seed + v * 2) + .006 * noise3(x * 9, s * 7, seed); return [x * (1 - .05 * hang) + .008 * noise3(s * 6, seed, 2), y + Math.sin(ang) * over + .010 * hang * Math.sin(u * 5 + seed), -Math.cos(ang) * (over + fold)]; },
    { l: REED, pt: 1, tf: (v) => { const j = Math.floor(v / (n + 1)) / m, t = Math.min(j, 1 - j), k = (t > .05 && t < .085) || (t > .115 && t < .135) || (t > .165 && t < .20) ? 1 : 0, f = .9 + .2 * noise3(v * .7, seed, 1); return base.map((q, i) => lerp(q, stripe[i], k) * f); } }, { two: thick, uv: (u, v) => [u * w * 1.6, v * L * 1.6] });
  if (!lod) for (const e of [0, 1]) for (let i = 0; i < 26; i++) { const x = ((i + .5) / 26 - .5) * w * .95, y = -(e ? rear : front) + .028, z = (e ? 1 : -1) * .030; tube(g, [[x, y, z], [x + .003 * Math.sin(i * 5), y - .018, z + .002], [x + .005 * Math.sin(i * 7), y - .034, z]], .0016, 4, { l: PLANK, t: base.map((q) => q * 1.05), pt: 1 }, { caps: false }); }
}
