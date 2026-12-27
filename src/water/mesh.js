// Builds every water surface at load from the CPU world: flat sheets for still water, ribbons for running water, small discs for puddles and cups.
// Edges are searched, not guessed: a sheet always runs under its bank, so the depth buffer draws the shoreline per pixel.
import { BufferGeometry, BufferAttribute, Sphere, Vector3 } from 'three/webgpu';
const { hypot, max, min, abs, sqrt, atan2, sin, cos, floor, ceil, pow, sign, PI } = Math;
export const catmull = (pts, step) => { const out = [], n = pts.length, dim = pts[0].length; for (let i = 0; i < n - 1; i++) { const p0 = pts[max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[min(n - 1, i + 2)], m = max(1, ceil(hypot(p2[0] - p1[0], p2[1] - p1[1]) / step)); for (let j = 0; j < m; j++) { const t = j / m, t2 = t * t, t3 = t2 * t, r = []; for (let c = 0; c < dim; c++) r[c] = c < 2 ? .5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3) : p1[c] == null || p2[c] == null ? null : p1[c] + (p2[c] - p1[c]) * t; out.push(r); } } out.push(pts[n - 1].slice()); return out; };
const riverDepth = (w) => { const k = min(1, max(0, (w - 1.15) / .75)), q = k * k * (3 - 2 * k); return (.07 + .2 * w) * (1 - q) + (.25 + .165 * w) * q; };
export const manning = (S, w) => { S = max(.0008, S); const R = riverDepth(w) * .6, n = max(.04, .32 * pow(S, .38) * pow(R, -.16)); return min(2.2, pow(R, 2 / 3) * sqrt(S) / n); };

/** Connected still water around a seed at one level, as a grid sheet. field.water decides what is wet, so an outlet river ends the sheet by itself. */
export function flatSheet(field, x, z, level, cell, { tol = .04, cap = 60000 } = {}) {
  const wet = new Map(), key = (i, j) => (i + 40000) * 80001 + (j + 40000), isWet = (i, j) => { const k = key(i, j); let v = wet.get(k); if (v === undefined) { const q = field.water(i * cell, j * cell); v = q && abs(q.y - level) < tol && q.y - field.height(i * cell, j * cell) > -.02 ? 1 : 0; wet.set(k, v); } return v; };
  const c0 = [floor(x / cell), floor(z / cell)], todo = [], seen = new Set(), cells = []; let start = null; for (let r = 0; r < 12 && !start; r++) for (let j = -r; j <= r && !start; j++) for (let i = -r; i <= r; i++) if (isWet(c0[0] + i, c0[1] + j)) { start = [c0[0] + i, c0[1] + j]; break; } if (!start) return null;
  todo.push(start); while (todo.length && seen.size < cap) { const [i, j] = todo.pop(), k = key(i, j); if (seen.has(k)) continue; seen.add(k); if (!isWet(i, j)) continue; cells.push([i, j]); todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
  const quads = new Set(), Q = []; for (const [i, j] of cells) for (let b = -2; b <= 1; b++) for (let a = -2; a <= 1; a++) { const k = key(i + a, j + b); if (!quads.has(k)) { quads.add(k); Q.push([i + a, j + b]); } }
  const id = new Map(), P = [], I = [], v = (i, j) => { const k = key(i, j); let n = id.get(k); if (n === undefined) { n = P.length / 3; id.set(k, n); P.push(i * cell, level, j * cell); } return n; };
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [i, j] of Q) { const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1); I.push(a, c, b, b, c, d); } for (const [i, j] of cells) { x0 = min(x0, i * cell); x1 = max(x1, i * cell); z0 = min(z0, j * cell); z1 = max(z1, j * cell); }
  return { P, I, N: null, F: null, area: cells.length * cell * cell, box: [x0, x1, z0, z1], cells: cells.map((c) => [c[0] * cell, c[1] * cell]) };
}
const ACROSS = [-1, -.74, -.4, 0, .4, .74, 1];
/** L: rows [x, z, y, halfWidth, depth, speed, turbulence] (last three optional). Returns geometry arrays plus per-row data used by falls, sound and leaves. */
export function ribbon(field, L, { bury = .35, calmEnd = 0, seed = 1 } = {}) {
  const P = [], F = [], N = [], I = [], D = [], n = L.length, m = ACROSS.length, rows = []; let s = 0, arc = 0;
  for (let i = 0; i < n; i++) {
    const a = L[max(0, i - 1)], b = L[min(n - 1, i + 1)], c = L[i], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; if (i) { const h = hypot(c[0] - L[i - 1][0], c[1] - L[i - 1][1]); s += h; arc += hypot(h, c[2] - L[i - 1][2]); }
    const a0 = atan2(c[1] - a[1], c[0] - a[0]), a1 = atan2(b[1] - c[1], b[0] - c[0]), k = i && i < n - 1 ? atan2(sin(a1 - a0), cos(a1 - a0)) / (l / 2) : 0, slope = max(0, (a[2] - b[2]) / l), hw = c[3];
    const side = (q) => { const lim = min(2.2 * hw + 4, sign(k) === q ? .9 / max(abs(k), 1e-3) : 1e9); for (let d = .25; d < lim; d += .25) if (field.height(c[0] - tz * d * q, c[1] + tx * d * q) > c[2] + .04) return d + bury; return min(lim, hw * 1.2 + .5); }, ML = side(-1), MR = side(1);
    // riffles and pools, 6 widths long, so the speed and the sound of the water keep changing
    const ph = s / (12 * hw + 1e-3) * 6.2831853 + seed * 2.1, rif = .5 + .5 * sin(ph + 1.3 * sin(ph * .37)), U0 = manning(slope, hw) * (.72 + .56 * rif), dep = c[4] ?? riverDepth(hw), u0 = c[5] ?? U0, Fr = u0 / sqrt(9.81 * max(.06, dep)), end = calmEnd ? min(1, (n - 1 - i) / calmEnd) : 1, U = u0 * (.15 + .85 * end);
    const tb = (c[6] ?? min(1, max(0, 1.3 * (Fr - .34) + 2.4 * max(0, slope - .025) + (rif - .55) * .38))) * end, nl = 1 / hypot(slope, 1); rows.push({ x: c[0], z: c[1], y: c[2], hw, tx, tz, slope, U, turb: tb, s });
    for (const t of ACROSS) { const d = t * (t < 0 ? ML : MR), e = abs(d) / hw, prof = sqrt(max(0, 1 - e * e * .9)), out = max(0, k * d) * 1.1; D.push(d, arc, hw); P.push(c[0] - tz * d, c[2] - .02 * max(0, e - 1), c[1] + tx * d); F.push(tx * U * prof, tz * U * prof, min(1, tb * (.45 + .55 * prof) + min(.3, out * U * .6))); N.push(tx * slope * nl, nl, tz * slope * nl); }
    if (i) for (let j = 0; j < m - 1; j++) { const o = i * m + j, p = o - m; I.push(p, p + 1, o, o, p + 1, o + 1); }
  }
  return { P, I, N, F, D, rows, length: s };
}
/** A puddle or rock cup: an ellipse a little larger than its hollow, long axis on the heading. */
export function disc(x, z, y, a, b, heading = 0, seg = 14) { const P = [x, y, z], I = [], h = heading * PI / 180, tx = sin(h), tz = -cos(h); for (let i = 0; i < seg; i++) { const q = i / seg * 6.2831853, u = cos(q) * a, v = sin(q) * b; P.push(x + tx * u - tz * v, y, z + tz * u + tx * v); I.push(0, 1 + (i + 1) % seg, 1 + i); } return { P, I, N: null, F: null }; }
export function merge(parts) { const P = [], I = [], N = [], F = []; for (const p of parts) { const o = P.length / 3, n = p.P.length / 3; for (const v of p.P) P.push(v); for (const i of p.I) I.push(i + o); for (let i = 0; i < n; i++) { if (p.N) N.push(p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]); else N.push(0, 1, 0); if (p.F) F.push(p.F[i * 3], p.F[i * 3 + 1], p.F[i * 3 + 2]); else F.push(0, 0, 0); } } return { P, I, N, F }; }
/** Arrays -> BufferGeometry around a local origin, so vertex coordinates stay small. */
export function toGeometry(p) {
  const n = p.P.length / 3; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2]; x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y); z0 = min(z0, z); z1 = max(z1, z); }
  const ox = Math.round((x0 + x1) / 2), oz = Math.round((z0 + z1) / 2), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), flow = new Float32Array(n * 4); for (let i = 0; i < n; i++) { pos[i * 3] = p.P[i * 3] - ox; pos[i * 3 + 1] = p.P[i * 3 + 1]; pos[i * 3 + 2] = p.P[i * 3 + 2] - oz; if (p.N) nor.set(p.N.slice(i * 3, i * 3 + 3), i * 3); else nor[i * 3 + 1] = 1; if (p.F) flow.set(p.F.slice(i * 3, i * 3 + 3), i * 4); if (p.S) flow[i * 4 + 3] = p.S[i]; }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('wflow', new BufferAttribute(flow, 4)); const can = new Float32Array(n * 4); for (let i = 0; i < n; i++) { can[i * 4] = p.C ? p.C[i] : 0; if (p.D) for (let k = 0; k < 3; k++) can[i * 4 + 1 + k] = p.D[i * 3 + k]; } g.setAttribute('wcan', new BufferAttribute(can, 4));     // canopy above, metres across the stream, metres along its bed, half width
  g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(p.I) : new Uint16Array(p.I), 1));
  g.boundingSphere = new Sphere(new Vector3((x0 + x1) / 2 - ox, (y0 + y1) / 2, (z0 + z1) / 2 - oz), hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 1); return { geometry: g, x: ox, z: oz, r: g.boundingSphere.radius };
}
