// Local stand-in for the baked world: the prototype's height function on 1 m tiles, made on demand.
import * as P from '../docs/research/03-terrain-world.proto.mjs';
const T = 64; let g, prof, pre; const tiles = new Map();
const LEAT = [[355, -856], [292, -847], [213, -846], [135, -842], [59, -822], [-20, -823], [-87, -811], [-161, -789], [-210, -763]];
export function init(x0, z0) { // macro grid at 8 m
  const t = performance.now(); g = new P.Grid(513, 4096); for (let j = 0; j < 513; j++) for (let i = 0; i < 513; i++) g.d[j * 513 + i] = P.macro(i * 8 - 2048, j * 8 - 2048);
  P.solveRivers((x, z) => P.eroded(g, x, z)); pre = (x, z) => P.water(x, z, P.eroded(g, x, z))[0]; prof = P.solvePaths(pre); console.log('dev field', (performance.now() - t).toFixed(0) + 'ms');
}
const at = (x, z) => { const h = P.applyPath(prof, x, z, P.eroded(g, x, z)); return P.water(x, z, h); };
const seg = (x, z, L) => { let b = 1e9; for (let i = 0; i < L.length - 1; i++) { const [a, c] = L[i], [d, e] = L[i + 1], u = d - a, v = e - c, t = Math.max(0, Math.min(1, ((x - a) * u + (z - c) * v) / (u * u + v * v))); b = Math.min(b, Math.hypot(x - a - u * t, z - c - v * t)); } return b; };
function tile(i, j) { const k = i * 4096 + j; let t = tiles.get(k); if (!t) { t = { h: new Float32Array((T + 1) ** 2), w: new Float32Array((T + 1) ** 2) }; for (let b = 0; b <= T; b++) for (let a = 0; a <= T; a++) { const x = i * T + a, z = j * T + b, r = at(x, z); let h = r[0]; const o = b * (T + 1) + a; if (Math.abs(x - 90) < 60 && z > 750 && z < 1215) for (const L of [[[111, 764], [102, 955]], [[92, 1020], [60, 1203]]]) { const d = seg(x, z, L); if (d < 8) h = Math.max(h, 13.84 - 1.6 * Math.max(0, d - 1.3)); } t.h[o] = h; t.w[o] = r[1]; } tiles.set(k, t); } return t; }
const bil = (x, z, k) => { const i = Math.floor(x / T), j = Math.floor(z / T), t = tile(i, j)[k], u = x - i * T, v = z - j * T, a = Math.min(T - 1, u | 0), b = Math.min(T - 1, v | 0), f = u - a, g2 = v - b, n = T + 1, o = b * n + a; return (t[o] * (1 - f) + t[o + 1] * f) * (1 - g2) + (t[o + n] * (1 - f) + t[o + n + 1] * f) * g2; };
export const height = (x, z) => bil(x, z, 'h');
export const water = (x, z) => { const i = Math.floor(x / T), j = Math.floor(z / T), t = tile(i, j).w, a = Math.round(x - i * T), b = Math.round(z - j * T), y = t[b * (T + 1) + a]; return y > -900 ? { y, depth: y - height(x, z), vx: 0, vz: 0, body: 0 } : null; };
