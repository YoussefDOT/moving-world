// Geometry kit for the wooden and stone places. Pure JS, runs in Node: every stone, plank and pot is real, irregular geometry.
// Frame: metres, X/Z level, Y up. A Geo collects one draw call. Vertex data: position + flex, normal, uv, kit (layer, ao, warm, moss), tint (rgb, paint).
export const LAYERS = ['weathered_brown_planks', 'rock_boulder_dry', 'rock_face_03', 'mossy_rock', 'dark_rock_02', 'pine_bark', 'bark_brown_02', 'rusty_metal_04', 'reed_roof_04', 'old_stone_wall', 'mossy_stone_wall', 'gravel_floor', 'forrest_ground_01', 'mud_forest', 'wd_props', 'wd_stove', 'wd_trunk', 'wd_moss1', 'wd_moss2', 'wd_boulder'];
export const TILE = [1.8, 1.8, 2.7, 3, 2, 2, 1, 2, 2.5, 2, 2, 2.25, 2, 2.35, 1, 1, 1, 1, 1, 1];
export const PLANK = 0, BOULDER = 1, FACE = 2, LICHEN = 3, DARK = 4, PINE = 5, BARK = 6, METAL = 7, REED = 8, OLDWALL = 9, MOSSWALL = 10, GRAVEL = 11, TURF = 12, MUD = 13;
const SEAMS = [40, 118, 197, 276, 355, 434, 512, 590, 669, 748, 826, 906, 986].map((v) => v / 1024);       // joints between the boards in the plank scan
export const TAU = Math.PI * 2, DEG = Math.PI / 180, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, t) => { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function rng(seed) { let s = (seed * 2654435761) >>> 0; const f = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.r = (a, b) => a + (b - a) * f(); f.i = (n) => Math.floor(f() * n); f.pick = (a) => a[Math.floor(f() * a.length)]; f.s = () => (f() < .5 ? -1 : 1); return f; }
const h3 = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export function noise3(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), g = (a, b, c) => h3(i + a, j + b, k + c); return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w) * 2 - 1; }
export const fbm = (x, y, z, o = 3) => { let a = .5, s = 0; for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= .5; } return s; };

export const mat = (x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, s = 1) => { // Ry * Rx * Rz * scale
  const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch), e = Math.cos(roll), f = Math.sin(roll);
  return [(a * e + b * d * f) * s, c * f * s, (-b * e + a * d * f) * s, (-a * f + b * d * e) * s, c * e * s, (b * f + a * d * e) * s, b * c * s, -d * s, a * c * s, x, y, z]; };
export const mul = (A, B) => { const o = new Array(12); for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = A[r] * B[c * 3] + A[3 + r] * B[c * 3 + 1] + A[6 + r] * B[c * 3 + 2] + (c === 3 ? A[9 + r] : 0); return o; };
export const apply = (M, x, y, z) => [M[0] * x + M[3] * y + M[6] * z + M[9], M[1] * x + M[4] * y + M[7] * z + M[10], M[2] * x + M[5] * y + M[8] * z + M[11]];
// frame whose local +X runs from p to q, +Y as close to `up` as possible
export const along = (p, q, up = [0, 1, 0]) => { const X = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...X) || 1; X.forEach((v, i) => { X[i] = v / l; }); let Z = [X[1] * up[2] - X[2] * up[1], X[2] * up[0] - X[0] * up[2], X[0] * up[1] - X[1] * up[0]]; let m = Math.hypot(...Z); if (m < 1e-4) { Z = [0, 0, 1]; m = 1; } Z = Z.map((v) => v / m); const Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]]; return { M: [...X, ...Y, ...Z, ...p], l }; };

export class Geo {
  constructor() { this.P = []; this.N = []; this.U = []; this.K = []; this.T = []; this.W = []; this.I = []; this.M = [mat()]; }
  get m() { return this.M[this.M.length - 1]; }
  at(M, fn) { this.M.push(mul(this.m, M)); const r = fn(this); this.M.pop(); return r; }
  get count() { return this.P.length / 3; }
  // p, uv flat arrays, i indices, st = style { l layer, t [r,g,b] linear multiplier or colour, pt paint 0..1, m moss 0..1, sh(i, x, y, z) -> brightness factor, flex }
  emit(p, uv, i, st, n = null) {
    const M = this.m, b = this.count, t = st.t ?? [1, 1, 1], pt = st.pt ?? 0, nr = n ?? smoothNormals(p, i, st.crease); const det = M[0] * (M[4] * M[8] - M[5] * M[7]) - M[3] * (M[1] * M[8] - M[2] * M[7]) + M[6] * (M[1] * M[5] - M[2] * M[4]), flip = det < 0;
    for (let v = 0; v < p.length / 3; v++) {
      const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2], a = nr[v * 3], c = nr[v * 3 + 1], d = nr[v * 3 + 2]; this.P.push(M[0] * x + M[3] * y + M[6] * z + M[9], M[1] * x + M[4] * y + M[7] * z + M[10], M[2] * x + M[5] * y + M[8] * z + M[11]);
      let q = M[0] * a + M[3] * c + M[6] * d, r = M[1] * a + M[4] * c + M[7] * d, s = M[2] * a + M[5] * c + M[8] * d; const l = Math.hypot(q, r, s) || 1; this.N.push(q / l, r / l, s / l); this.U.push(uv[v * 2], uv[v * 2 + 1]);
      const glow = st.glow; const k = st.sh ? st.sh(v, x, y, z) : 1, tc = st.tf ? st.tf(v, x, y, z) : t; this.K.push(st.l ?? 0, 1, 0, st.mf ? st.mf(v, x, y, z) : st.m ?? 0); this.T.push(tc[0] * k, tc[1] * k, tc[2] * k, st.pf ? st.pf(v) : pt); this.W.push(typeof st.flex === 'function' ? st.flex(v, x, y, z) : st.flex ?? 0);
    }
    for (let k = 0; k < i.length; k += 3) this.I.push(b + i[k], b + i[k + (flip ? 2 : 1)], b + i[k + (flip ? 1 : 2)]); return this;
  }
}
// area weighted normals, shared between vertices at the same place; crease = cos of the angle above which an edge stays sharp
export function smoothNormals(p, idx, crease = -1) {
  const n = p.length / 3, key = new Map(), id = new Int32Array(n), out = new Float32Array(n * 3); for (let v = 0; v < n; v++) { const k = `${Math.round(p[v * 3] * 5e3)},${Math.round(p[v * 3 + 1] * 5e3)},${Math.round(p[v * 3 + 2] * 5e3)}`; let i = key.get(k); if (i === undefined) key.set(k, i = key.size); id[v] = i; }
  const F = [], at = crease > -1 ? Array.from({ length: key.size }, () => []) : null, acc = new Float32Array(key.size * 3);
  for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], f = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; F.push(f); for (const q of [a, b, c]) { const g = id[q / 3]; if (at) at[g].push(f); else { acc[g * 3] += f[0]; acc[g * 3 + 1] += f[1]; acc[g * 3 + 2] += f[2]; } } }
  if (at) { const own = Array.from({ length: n }, () => [0, 0, 0]); for (let t = 0; t < idx.length; t++) { const f = F[(t / 3) | 0], o = own[idx[t]]; o[0] += f[0]; o[1] += f[1]; o[2] += f[2]; } for (let v = 0; v < n; v++) { const o = own[v], ol = Math.hypot(...o) || 1; let x = 0, y = 0, z = 0; for (const f of at[id[v]]) { const l = Math.hypot(...f) || 1; if ((f[0] * o[0] + f[1] * o[1] + f[2] * o[2]) / (l * ol) > crease) { x += f[0]; y += f[1]; z += f[2]; } } const l = Math.hypot(x, y, z) || 1; out[v * 3] = x / l; out[v * 3 + 1] = y / l; out[v * 3 + 2] = z / l; } }
  else for (let v = 0; v < n; v++) { const g = id[v] * 3, l = Math.hypot(acc[g], acc[g + 1], acc[g + 2]) || 1; out[v * 3] = acc[g] / l; out[v * 3 + 1] = acc[g + 1] / l; out[v * 3 + 2] = acc[g + 2] / l; }
  return out;
}

// ---------------------------------------------------------------- surfaces
// sheet: fn(u, v) -> [x, y, z], uv(u, v) -> [s, t] in metres of the layer tile. two = also a back side
export function sheet(g, nu, nv, fn, st, { uv = null, two = 0, flip = false } = {}) {
  const p = [], q = [], i = [], T = TILE[st.l ?? 0], P0 = []; for (let b = 0; b <= nv; b++) for (let a = 0; a <= nu; a++) { const r = fn(a / nu, b / nv); P0.push(r); p.push(...r); const w = uv ? uv(a / nu, b / nv, r) : [r[0] / T, r[2] / T]; q.push(w[0] + 4, w[1] + 4); }
  for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) { const o = b * (nu + 1) + a, d = o + nu + 1; if (flip) i.push(o, o + 1, d, o + 1, d + 1, d); else i.push(o, d, o + 1, o + 1, d, d + 1); }
  g.emit(p, q, i, st);
  if (two) { const n = smoothNormals(p, i), p2 = p.map((v, k) => v - n[k] * two), i2 = []; for (let k = 0; k < i.length; k += 3) i2.push(i[k], i[k + 2], i[k + 1]); g.emit(p2, q, i2, st);
    const rim = []; for (let a = 0; a <= nu; a++) rim.push(a); for (let b = 1; b <= nv; b++) rim.push(b * (nu + 1) + nu); for (let a = nu - 1; a >= 0; a--) rim.push(nv * (nu + 1) + a); for (let b = nv - 1; b >= 0; b--) rim.push(b * (nu + 1));
    const p3 = [], q3 = [], i3 = []; rim.forEach((v, k) => { p3.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2], p2[v * 3], p2[v * 3 + 1], p2[v * 3 + 2]); q3.push(q[v * 2], q[v * 2 + 1], q[v * 2] + .004, q[v * 2 + 1] + .004); if (k) { const o = k * 2; if (flip) i3.push(o - 2, o - 1, o, o, o - 1, o + 1); else i3.push(o - 2, o, o - 1, o, o + 1, o - 1); } }); g.emit(p3, q3, i3, st); }
}
// lathe: profile [[r, y], ...] from bottom to top, outside facing out
export function lathe(g, prof, seg, st, { wob = 0, seed = 1, arc = TAU } = {}) {
  const p = [], q = [], i = [], T = TILE[st.l ?? 0]; let s = 0; for (let b = 0; b < prof.length; b++) { if (b) s += Math.hypot(prof[b][0] - prof[b - 1][0], prof[b][1] - prof[b - 1][1]); for (let a = 0; a <= seg; a++) { const t = a / seg * arc, r = prof[b][0] * (1 + wob * noise3(Math.cos(t) * 2 + seed, prof[b][1] * 6, Math.sin(t) * 2)); p.push(Math.cos(t) * r, prof[b][1], -Math.sin(t) * r); q.push(4 + a / seg * Math.max(.2, prof[b][0]) * arc / T, 4 + s / T); } }
  for (let b = 0; b < prof.length - 1; b++) for (let a = 0; a < seg; a++) { const o = b * (seg + 1) + a, d = o + seg + 1; i.push(o, o + 1, d, o + 1, d + 1, d); } g.emit(p, q, i, { crease: .5, ...st });
}
// tube along points. r number or fn(t). strand > 0 gives the look of laid rope
export function tube(g, pts, r, seg, st, { strand = 0, pitch = .05, caps = true } = {}) {
  const p = [], q = [], i = [], T = TILE[st.l ?? 0], n = pts.length; let up = [0, 1, 0], s = 0; const R = typeof r === 'function' ? r : () => r;
  for (let k = 0; k < n; k++) { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; d.forEach((v, j) => { d[j] = v / l; }); if (k) s += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]);
    if (k === 0 && Math.abs(d[1]) > .9) up = [1, 0, 0]; const dt = up[0] * d[0] + up[1] * d[1] + up[2] * d[2]; up = up.map((v, j) => v - d[j] * dt); const ul = Math.hypot(...up) || 1; up = up.map((v) => v / ul); const sd = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], r0 = R(k / (n - 1));
    for (let a2 = 0; a2 <= seg; a2++) { const t = a2 / seg * TAU, rr = r0 * (strand ? 1 + .17 * Math.abs(Math.cos(1.5 * (t - s / pitch * TAU / 1))) * 1.4 - .12 : 1), c = Math.cos(t) * rr, e = Math.sin(t) * rr; p.push(pts[k][0] + up[0] * c + sd[0] * e, pts[k][1] + up[1] * c + sd[1] * e, pts[k][2] + up[2] * c + sd[2] * e); q.push(4 + s / T, 4 + a2 / seg * Math.max(.05, r0 * TAU) / T); } }
  for (let b = 0; b < n - 1; b++) for (let a = 0; a < seg; a++) { const o = b * (seg + 1) + a, d = o + seg + 1; i.push(o, o + 1, d, o + 1, d + 1, d); }
  if (caps) for (const e of [0, n - 1]) { const c = p.length / 3; p.push(...pts[e]); q.push(4, 4); for (let a = 0; a <= seg; a++) { const o = (e * (seg + 1) + a) * 3; p.push(p[o], p[o + 1], p[o + 2]); q.push(4 + Math.cos(a / seg * TAU) * .02, 4 + Math.sin(a / seg * TAU) * .02); } for (let a = 0; a < seg; a++) e ? i.push(c, c + 1 + a, c + 2 + a) : i.push(c, c + 2 + a, c + 1 + a); }
  g.emit(p, q, i, { crease: .3, ...st });
}
export const curve = (P, n) => { const o = [], c = (a, b, d, e, t) => .5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < n; k++) o.push([0, 1, 2].map((j) => c((P[i - 1] ?? P[i])[j], P[i][j], P[i + 1][j], (P[i + 2] ?? P[i + 1])[j], k / n))); o.push(P[P.length - 1]); return o; };

// ---------------------------------------------------------------- stone
const FACES = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];   // normal axis, two tangent axes (right handed), sign. order +x -x +y -y +z -z
// One irregular, bevelled block of half size h, centred on the current origin. n = cells between the bevels. quad = [c00,c10,c11,c01] offsets of the xy corners (dry-stone fit)
export function stone(g, h, st, { n = 3, r = .02, rough = .012, chips = 2, seed = 1, skip = '', quad = null, dome = 0, uvs = 1, dark = 0, built = false } = {}) {
  const R = rng(seed + 17), cut = [], hm = Math.min(...h), [ox, oy, oz] = [R() * 60, R() * 60, R() * 60]; r = Math.min(r, hm * .8);
  for (let k = 0; k < chips; k++) { const d = [R.s() * R.r(.5, 1), R.s() * R.r(.5, 1), R.s() * R.r(.25, 1)], l = Math.hypot(...d); d.forEach((v, i) => { d[i] = v / l; }); cut.push([...d, (Math.abs(d[0]) * h[0] + Math.abs(d[1]) * h[1] + Math.abs(d[2]) * h[2]) * R.r(.80, .94)]); }
  const lines = (a) => { const e = clamp(r / a, .02, .45), o = n < 1 ? [-1] : [-1, -1 + e]; for (let k = 1; k < n; k++) o.push(-1 + e + (2 - 2 * e) * k / n); if (n >= 1) o.push(1 - e); o.push(1); return o; }, L = h.map((a, i) => { const l = lines(a); return built && i === 2 && n >= 1 ? [-1, ...l.slice(-2)] : l; }), f1 = 1 / Math.max(.12, hm * 2.2), names = ['+x', '-x', '+y', '-y', '+z', '-z'];
  const shape = (x, y, z) => { const q = [x * h[0], y * h[1], z * h[2]]; if (n >= 1) { const a = q.map((v, i) => clamp(v, -h[i] + r, h[i] - r)), d = q.map((v, i) => v - a[i]), l = Math.hypot(...d); if (l > 1e-6) for (let i = 0; i < 3; i++) q[i] = a[i] + d[i] / l * Math.min(l, r); }
    const w = [q[0] / h[0], q[1] / h[1], q[2] / h[2]], wl = Math.hypot(w[0] ** 3, w[1] ** 3, w[2] ** 3) || 1, b = rough * (1.5 * noise3(q[0] * f1 + ox, q[1] * f1 + oy, q[2] * f1 + oz) + (n > 2 ? .8 * noise3(q[0] * 17 + oz, q[1] * 17, q[2] * 17 + ox) : 0)); for (let i = 0; i < 3; i++) q[i] += w[i] ** 3 / wl * b; if (dome && y > 0) q[1] += dome * (1 - w[0] * w[0]) * (1 - w[2] * w[2]) * y;
    for (const c of cut) { const s = q[0] * c[0] + q[1] * c[1] + q[2] * c[2] - c[3]; if (s > 0) for (let i = 0; i < 3; i++) q[i] -= c[i] * s; }
    if (quad) { const u = clamp((w[0] + 1) / 2, -.1, 1.1), v = clamp((w[1] + 1) / 2, -.1, 1.1); q[0] += lerp(lerp(quad[0][0], quad[1][0], u), lerp(quad[3][0], quad[2][0], u), v); q[1] += lerp(lerp(quad[0][1], quad[1][1], u), lerp(quad[3][1], quad[2][1], u), v); } return q; };
  const T = TILE[st.l] * uvs, p = [], uv = [], idx = [];
  for (let f = 0; f < 6; f++) { if (skip.includes(names[f])) continue; const [a, b, c, s] = FACES[f], lb = L[b], lc = L[c], base = p.length / 3, an = R() * TAU, co = Math.cos(an) / T, si = Math.sin(an) / T, ou = 4 + R() * 3, ov = 4 + R() * 3;
    for (const v of lc) for (const u of lb) { const k = [0, 0, 0]; k[a] = s; k[b] = u; k[c] = v; p.push(...shape(...k)); const x = u * h[b], y = v * h[c]; uv.push(ou + x * co - y * si, ov + x * si + y * co); }
    const m = lb.length; for (let v = 0; v < lc.length - 1; v++) for (let u = 0; u < m - 1; u++) { const o = base + v * m + u, d = o + m; if (s > 0) idx.push(o, o + 1, d, o + 1, d + 1, d); else idx.push(o, d, o + 1, o + 1, d, d + 1); } }
  g.emit(p, uv, idx, dark ? { ...st, sh: (v, x, y, z) => lerp(1, 1 - dark, smooth(h[2] * .3, -h[2], z)) } : st);
}
// natural stone colours that read as one quarry: [layer, tint]
const STONES = [[BOULDER, .62, .60, .56], [BOULDER, .54, .54, .53], [BOULDER, .70, .66, .59], [FACE, 1.05, 1.18, 1.30], [LICHEN, 1.30, 1.28, 1.25], [BOULDER, .47, .46, .44], [FACE, .92, 1.02, 1.10]];
export function stoneStyle(R, { moss = 0, w = [5, 5, 4, 2, 2, 2, 1], bright = 1, warm = 0 } = {}) { let k = R() * w.reduce((a, b) => a + b, 0), i = 0; while ((k -= w[i]) > 0) i++; const s = STONES[i], b = R.r(.82, 1.18) * bright; return { l: s[0], t: [s[1] * b * (1 + warm), s[2] * b, s[3] * b * (1 - warm)], m: moss * R.r(.4, 1.3) }; }

// Dry-stone face in the local XY plane, outside = +Z, stones from z = 0 (face) back to -D. H(x) = height. holes [[x0,x1,y0,y1]] stay open.
export function rubble(g, { L, H, D = .2, cell = [.14, .115], holes = [], n = 3, seed = 1, moss = 0, bright = 1, warm = 0, gap = .012, big = 1, rough = .014, batter = 0, w, skipBack = true, out = .02, mossf = null }) {
  const R = rng(seed), hf = typeof H === 'function' ? H : () => H; let top = 0; for (let x = 0; x <= L; x += .1) top = Math.max(top, hf(x)); const nx = Math.max(1, Math.round(L / cell[0])), ny = Math.max(1, Math.round(top / cell[1])), cx = L / nx, cy = top / ny, used = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (i + .5) * cx, y = (j + .5) * cy; if (y > hf(x) || holes.some((q) => x > q[0] && x < q[1] && y > q[2] && y < q[3])) used[j * nx + i] = 1; }
  const free = (i, j) => i < nx && j < ny && !used[j * nx + i], edge = (i, j) => i <= 0 || i >= nx || j <= 0 || !free2(i, j), blocked = (x, y) => y > hf(x) || holes.some((q) => x > q[0] && x < q[1] && y > q[2] && y < q[3]), free2 = (i, j) => ![[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]].some(([a, b]) => blocked((i + a) * cx, (j + b) * cy));
  const warp = (i, j) => { const e = edge(i, j) ? 0 : 1; return [i * cx + e * cx * .55 * noise3(i * .73 + seed, j * .61, 3.3), j * cy + e * cy * .55 * noise3(i * .53, j * .87 + seed, 9.1)]; }, right = new Int16Array(ny * nx).fill(-1), put = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (!free(i, j)) continue; let hw = 1 + (R() < .55 * big ? 1 : 0) + (R() < .16 * big ? 1 : 0), ww = Math.round(R.r(1.6, 4.6) * (hw === 1 ? 1.1 : .9 * hw ** .5)); let a = 1; while (a < ww && free(i + a, j)) a++; ww = a; if (free(i + ww, j) && !free(i + ww + 1, j) && ww < 6) ww++;
    if (j && right[(j - 1) * nx + i + ww - 1] === i + ww && ww > 1 && free(i + ww, j)) ww += R() < .5 && ww > 2 ? -1 : 1; let b = 1; ok: while (b < hw) { for (let q = 0; q < ww; q++) if (!free(i + q, j + b)) break ok; b++; } hw = b; for (let q = 0; q < hw; q++) { for (let s = 0; s < ww; s++) used[(j + q) * nx + i + s] = 1; right[(j + q) * nx + i + ww - 1] = i + ww; } put.push([i, j, ww, hw]); }
  for (const [i, j, a, b] of put) { const c = [warp(i, j), warp(i + a, j), warp(i + a, j + b), warp(i, j + b)], mx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, my = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4, hx = Math.max(.02, (c[1][0] + c[2][0] - c[0][0] - c[3][0]) / 4 - gap / 2), hy = Math.max(.02, (c[2][1] + c[3][1] - c[0][1] - c[1][1]) / 4 - gap / 2), dz = R.r(-out, out);
    const quad = c.map((q, k) => [q[0] - mx - (k === 1 || k === 2 ? 1 : -1) * (hx + gap / 2), q[1] - my - (k > 1 ? 1 : -1) * (hy + gap / 2)]), d = D / 2 * R.r(.9, 1.1);
    g.at(mat(mx, my, dz - d - batter * my, R.r(-.02, .02), R.r(-.025, .025) + batter), () => stone(g, [hx, hy, d], stoneStyle(R, { moss: mossf ? mossf(mx, my) : moss, bright, warm, w }), { n, r: Math.min(.035, hy * R.r(.28, .5)), rough: Math.min(rough, hy * .16), chips: n > 0 ? 1 + R.i(3) : 0, seed: seed * 131 + i * 17 + j * 1009, quad, skip: skipBack ? '-z' : '', dark: .35, built: true })); }
  return put.length;
}

// ---------------------------------------------------------------- timber
// st.clean: only the four boards of the scan without rests of red paint. For scrubbed floors and furniture
// Plank: length along X, width along Z, thickness along Y, centred. Texture is one real board of the scan. All edges bevelled, ends weathered.
export function board(g, L, W, T, st, { ns = 0, bevel = .005, sag = 0, cup = 0, twist = 0, wob = .0015, seed = 1, rag = .004, band = -1, notch = null, taper = 0, wear = 0 } = {}) {
  const R = rng(seed + 5), b = Math.min(bevel, T * .4, W * .25), hw = W / 2, ht = T / 2, lod = st.lod ?? 0; ns = lod > 1 ? 1 : ns || Math.max(1, Math.round(L / (lod ? 1.2 : .45)));
  const nc = lod > 0 || (cup === 0 && wear === 0 && W < .2) ? 1 : 4, ring = []; const top = (s) => { for (let k = 0; k <= nc; k++) { const z = lerp(-hw + b, hw - b, k / nc) * s; ring.push([z, s * ht]); } };
  if (lod > 1) ring.push([-hw, ht], [hw, ht], [hw, -ht], [-hw, -ht]); else { top(1); ring.push([hw, ht - b], [hw, -ht + b]); top(-1); ring.push([-hw, -ht + b], [-hw, ht - b]); }
  const m = ring.length, p = [], uv = [], idx = [], pickb = R.i(12), bd = band >= 0 ? band : st.clean ? [1, 3, 4, 5][pickb % 4] : pickb, v0 = SEAMS[bd] + .008, v1 = SEAMS[bd + 1] - .008, u0 = 4 + R() * 2, uf = R() < .5 ? 1 : -1, sd = R() * 90; let per = 0; const cum = [0]; for (let k = 1; k <= m; k++) { per += Math.hypot(ring[k % m][0] - ring[k - 1][0], ring[k % m][1] - ring[k - 1][1]); cum.push(per); }
  const place = (x, z, y, e) => { const t = x / L, c = 1 - taper * (t + .5), wz = z * c, end = e * rag * noise3(z * 40 + sd, y * 60, x * 9); const tw = twist * t; let Y = y + sag * (1 - 4 * t * t) * -1 + cup * (wz * wz / (hw * hw) - .33) + wob * noise3(x * 2.2 + sd, z * 7, y * 9) * 2, Z = wz + wob * 2 * noise3(x * 1.7, sd, y * 3); if (wear && y > 0) Y -= wear * smooth(.75, 0, Math.abs(t) * 2) * smooth(1, .1, Math.abs(z / hw)); return [x + end * 2, Y + tw * Z, Z - tw * Y]; };
  for (let s = 0; s <= ns; s++) { const x = lerp(-L / 2, L / 2, s / ns), e = s === 0 ? -1 : s === ns ? 1 : 0; for (let k = 0; k <= m; k++) { const [z, y] = ring[k % m]; p.push(...place(x, z, y, e)); uv.push(u0 + uf * (x + L / 2) / 1.8, Math.abs(z) <= hw - b + 1e-6 || lod > 1 ? lerp(v0, v1, (z + hw) / W) : lerp(v0, v1, .5 + Math.sign(z) * .5 * (1 - 2 * b / W)) - Math.sign(z) * Math.min((v1 - v0) * .9, (ht - y) / 1.8)); } }
  for (let s = 0; s < ns; s++) for (let k = 0; k < m; k++) { const o = s * (m + 1) + k, d = o + m + 1; idx.push(o, o + 1, d, o + 1, d + 1, d); }
  g.emit(p, uv, idx, { crease: .35, ...st });
  const pe = [], ue = [], ie = []; for (const e of [-1, 1]) { const o = pe.length / 3, x = e * L / 2; pe.push(...place(x, 0, 0, e)); ue.push(u0, (v0 + v1) / 2); for (let k = 0; k < m; k++) { const [z, y] = ring[k]; pe.push(...place(x, z, y, e)); ue.push(u0 + y / .9, lerp(v0, v1, .5 + z / Math.max(W, .08) * .5)); } for (let k = 0; k < m; k++) { const a = o + 1 + k, c = o + 1 + (k + 1) % m; e < 0 ? ie.push(o, c, a) : ie.push(o, a, c); } }
  g.emit(pe, ue, ie, { crease: .35, ...st, sh: (v) => (v % (m + 1) ? .62 : .5) * (st.pt ? 1.35 : 1) });
}
// squared timber between two points, hewn: soft edges, slight waves
export const beam = (g, p, q, w, h, st, o = {}) => { const f = along(p, q, o.up); g.at(f.M, () => g.at(mat(f.l / 2, 0, 0), () => board(g, f.l, w, h, st, { bevel: .012, wob: .004, rag: .006, ...o }))); };
// round pole or log between two points with bark or bare wood, cut ends with rings
export function log(g, p, q, r0, r1, st, { seg = 12, ns = 6, wob = .06, seed = 1, cut = [.55, .42, .27], rings = true, ends = 3, bend = 0 } = {}) {
  const f = along(p, q), T = TILE[st.l ?? 0], P = [], U = [], I = [], c = r0 * TAU, rep = Math.max(1, Math.round(c / T * (st.l === PLANK ? 1 : 1.4))), sd = seed * 7.13, bandv = SEAMS[seed % 12] + .01;
  const at = (s, t) => { const a = t * TAU, r = lerp(r0, r1, s) * (1 + wob * (noise3(Math.cos(a) * 1.4 + sd, s * f.l * 1.6, Math.sin(a) * 1.4) + .5 * noise3(Math.cos(a) * 4, s * f.l * 5 + sd, Math.sin(a) * 4))); return [s * f.l, Math.cos(a) * r + bend * 4 * s * (1 - s), Math.sin(a) * r]; };
  for (let s = 0; s <= ns; s++) for (let a = 0; a <= seg; a++) { P.push(...at(s / ns, (a % seg) / seg)); if (st.l === PLANK) U.push(4 + s / ns * f.l / 1.8, bandv + (a / seg) * .9); else U.push(4 + a / seg * rep, 4 + s / ns * f.l / T); }
  for (let s = 0; s < ns; s++) for (let a = 0; a < seg; a++) { const o = s * (seg + 1) + a, d = o + seg + 1; I.push(o, o + 1, d, o + 1, d + 1, d); }
  g.at(f.M, () => { g.emit(P, U, I, { crease: -1, ...st });
    const R = rng(seed + 3); for (const e of [0, 1]) if (ends & (e + 1)) { const nr = rings ? 6 : 1, pe = [...at(e, 0)], ue = [4, 4], ie = [], br = [.8]; pe[1] = bend * 0; pe[2] = 0; for (let k = 1; k <= nr; k++) for (let a = 0; a < seg; a++) { const o = at(e, a / seg), s = k / nr; pe.push(o[0] + (rings ? .0015 * R.r(-1, 1) : 0), o[1] * s, o[2] * s); ue.push(4 + o[1] * s * .5, 4 + o[2] * s * .5); br.push(k === nr ? .45 : R.r(.78, 1.12) * (a % 3 === 1 ? .94 : 1)); }
      for (let a = 0; a < seg; a++) { const n = (a + 1) % seg; e ? ie.push(0, 1 + a, 1 + n) : ie.push(0, 1 + n, 1 + a); for (let k = 1; k < nr; k++) { const o = 1 + (k - 1) * seg, d = o + seg; e ? ie.push(o + a, d + a, o + n, o + n, d + a, d + n) : ie.push(o + a, o + n, d + a, o + n, d + n, d + a); } } g.emit(pe, ue, ie, { l: PLANK, t: cut, pt: .85, m: (st.m ?? 0) * .3, sh: (v) => br[v] }); } });
}
export const woodTint = (R, k = 1, grey = 0) => { const b = R.r(.8, 1.2) * k; return [lerp(1, .82, grey) * b, lerp(1, 1.02, grey) * b, lerp(1, 1.32, grey) * b]; };
// iron nail heads
export function nail(g, x, y, z, r = .006) { g.at(mat(x, y, z), () => lathe(g, [[r, 0], [r * .8, r * .5], [0, r * .6]], 6, { l: METAL, t: [.5, .5, .55] })); }
