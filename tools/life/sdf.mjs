// Small solid modeller for living things: tapered capsules and ellipsoids, smooth-joined, tied to bones, meshed with surface nets.
// Units metres, +Y up, +Z forward, +X the animal's left. Everything is built at rest pose; the runtime moves the bones.
import { MeshoptSimplifier } from '../../node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js';
import { writeFileSync, mkdirSync } from 'node:fs'; import { dirname } from 'node:path';
await MeshoptSimplifier.ready;
export const V = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: (a) => Math.hypot(a[0], a[1], a[2]), norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], mir: (a) => [-a[0], a[1], a[2]] };
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 / 3 | 0); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
export function noise(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), g = (a, b, c) => hash(i + a, j + b, k + c); return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w) * 2 - 1; }

export class Solid {
  constructor(bones) { this.parts = []; this.bones = bones; this.index = Object.fromEntries(bones.map((b, i) => [b.name, i])); }
  push(d, o) { if (!(o.bone in this.index)) throw new Error('no bone ' + o.bone); this.parts.push({ d, k: o.k ?? .02, bone: this.index[o.bone], cut: !!o.cut, c: o.c, r: o.r, tag: o.tag }); return this; }
  // tapered capsule a->b with radii ra, rb. flat: [sx] squash across x
  cone(a, b, ra, rb, o) { const ba = V.sub(b, a), l2 = V.dot(ba, ba), rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2, m = V.mix(a, b, .5), R = V.len(ba) / 2 + Math.max(ra, rb);
    return this.push((x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = px * ba[0] + py * ba[1] + pz * ba[2], zz = t - l2, qx = px * l2 - ba[0] * t, qy = py * l2 - ba[1] * t, qz = pz * l2 - ba[2] * t, x2 = qx * qx + qy * qy + qz * qz, y2 = t * t * l2, z2 = zz * zz * l2, k = Math.sign(rr) * rr * rr * x2; if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb; if (Math.sign(t) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra; return (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - ra; }, { ...o, c: m, r: R }); }
  // ellipsoid at c with radii r, axes: local z towards dir, local x sideways
  ell(c, r, o = {}) { const f = V.norm(o.dir ?? [0, 0, 1]), up = o.up ?? (Math.abs(f[1]) > .95 ? [0, 0, -1] : [0, 1, 0]), s = V.norm(V.cross(up, f)), t = V.cross(f, s);
    return this.push((x, y, z) => { const px = x - c[0], py = y - c[1], pz = z - c[2], a = (px * s[0] + py * s[1] + pz * s[2]) / r[0], b = (px * t[0] + py * t[1] + pz * t[2]) / r[1], e = (px * f[0] + py * f[1] + pz * f[2]) / r[2], k0 = Math.sqrt(a * a + b * b + e * e), k1 = Math.sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (e / r[2]) ** 2); return k1 < 1e-9 ? -Math.min(...r) : k0 * (k0 - 1) / k1; }, { ...o, c, r: Math.max(...r) }); }
  // both sides at once: fn( side, mirror ) with mirror = p => p or x-mirrored p, bone suffix L / R
  both(fn) { fn('L', (p) => p); fn('R', V.mir); return this; }
  dist(x, y, z, only) { let d = 1e9; for (const p of this.parts) { if (only != null && p.bone !== only) continue; const q = p.d(x, y, z); if (p.cut) { const h = Math.max(p.k - Math.abs(d + q), 0) / (p.k || 1); d = Math.max(d, -q) + h * h * p.k * .25; } else { const h = Math.max(p.k - Math.abs(d - q), 0) / (p.k || 1); d = Math.min(d, q) - h * h * p.k * .25; } } return d; }
  grad(x, y, z, e) { const d = this.dist.bind(this); return V.norm([d(x + e, y, z) - d(x - e, y, z), d(x, y + e, z) - d(x, y - e, z), d(x, y, z + e) - d(x, y, z - e)]); }

  // -> { pos, nor, col, bi, bw, idx }. h = cell, tris = target, soft = how far weights bleed, paint( p, n, info ) -> [r,g,b, rough] in sRGB 0..1
  mesh({ h = .008, tris = 4000, soft = .012, paint = () => [.5, .5, .5, .8], bump = null, err = 1 }) {
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of this.parts) if (!p.cut) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.c[a] - p.r); hi[a] = Math.max(hi[a], p.c[a] + p.r); } lo = lo.map((x) => x - 2.5 * h); hi = hi.map((x) => x + 2.5 * h);
    const n = lo.map((x, a) => Math.ceil((hi[a] - x) / h) + 1), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k), B = 6;
    const D = bump ? (x, y, z) => this.dist(x, y, z) + bump(x, y, z) : (x, y, z) => this.dist(x, y, z);
    for (let k0 = 0; k0 < nz; k0 += B) for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = 0; i0 < nx; i0 += B) { const c = D(lo[0] + (i0 + B / 2) * h, lo[1] + (j0 + B / 2) * h, lo[2] + (k0 + B / 2) * h), far = Math.abs(c) > B * h * 1.35;      // skip empty blocks
      for (let k = k0; k < Math.min(nz, k0 + B); k++) for (let j = j0; j < Math.min(ny, j0 + B); j++) for (let i = i0; i < Math.min(nx, i0 + B); i++) F[at(i, j, k)] = far ? c : D(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h); }
    const id = new Int32Array(nx * ny * nz).fill(-1), P = []; // surface nets: one vertex per crossed cell
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { let m = 0; const f = []; for (let c = 0; c < 8; c++) { const v = F[at(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))]; f.push(v); if (v < 0) m |= 1 << c; } if (m === 0 || m === 255) continue;
      let x = 0, y = 0, z = 0, q = 0; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) { const e = a ^ b; if (e < a) continue; if ((f[a] < 0) === (f[e] < 0)) continue; const t = f[a] / (f[a] - f[e]); x += (a & 1) + (b === 1 ? t : 0); y += (a >> 1 & 1) + (b === 2 ? t : 0); z += (a >> 2) + (b === 4 ? t : 0); q++; }
      id[at(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / q) * h, lo[1] + (j + y / q) * h, lo[2] + (k + z / q) * h); }
    const I = [], quad = (a, b, c, d, flip) => { if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = F[at(i, j, k)] < 0;
      if (s !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
      if (s !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
      if (s !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s); }
    const pos = new Float32Array(P); for (let it = 0; it < 3; it++) for (let v = 0; v < pos.length; v += 3) { const d = D(pos[v], pos[v + 1], pos[v + 2]); if (Math.abs(d) < 1e-5 || Math.abs(d) > h) continue; const g = this.grad(pos[v], pos[v + 1], pos[v + 2], h * .4); pos[v] -= g[0] * d; pos[v + 1] -= g[1] * d; pos[v + 2] -= g[2] * d; }
    const raw = I.length / 3, [idx, e] = MeshoptSimplifier.simplify(new Uint32Array(I), pos, 3, Math.min(I.length, tris * 3), err), m = finish(this, pos, idx, { soft, paint, h }); m.info = `${raw} -> ${idx.length / 3} tris, error ${(e * 100).toFixed(2)}%`; return m; }
}
function finish(S, pos, idx, { soft, paint, h }) {
  const map = new Map(), out = [], ix = new Uint32Array(idx.length); for (let i = 0; i < idx.length; i++) { let v = map.get(idx[i]); if (v === undefined) { v = map.size; map.set(idx[i], v); out.push(idx[i]); } ix[i] = v; }
  const N = out.length, m = { pos: new Float32Array(N * 3), nor: new Float32Array(N * 3), col: new Float32Array(N * 4), ao: new Float32Array(N), bi: new Uint8Array(N * 4), bw: new Float32Array(N * 4), idx: ix };
  const nb = S.bones.length, W = new Float64Array(nb);
  out.forEach((v, i) => { const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], n = S.grad(...p, h * .5); m.pos.set(p, i * 3); m.nor.set(n, i * 3);
    W.fill(0); let best = 1e9; const ds = S.parts.map((q) => q.cut ? 1e9 : Math.max(0, q.d(...p))); for (const d of ds) best = Math.min(best, d); S.parts.forEach((q, a) => { if (!q.cut) W[q.bone] = Math.max(W[q.bone], Math.exp(-(ds[a] - best) / soft)); });
    const top = [...W.keys()].sort((a, b) => W[b] - W[a]).slice(0, 4), sum = top.reduce((s, b) => s + W[b], 0); top.forEach((b, a) => { m.bi[i * 4 + a] = b; m.bw[i * 4 + a] = W[b] / sum; });
    let o = 0; for (const [a, s] of [[2, .5], [5, .3], [10, .2]]) { const q = a * Math.max(h, .004), d = S.dist(p[0] + n[0] * q, p[1] + n[1] * q, p[2] + n[2] * q); o += s * clamp(1 - d / q); } m.ao[i] = 1 - .85 * clamp(o);
    m.col.set(paint(p, n, { bone: S.bones[top[0]].name, w: (name) => W[S.index[name]] / sum, ao: m.ao[i], part: S.parts[ds.indexOf(best)]?.tag }), i * 4); });
  return m;
}
// hand-made sheets (wings, feathers, fins, ears, sails): rows of points -> triangles, both faces share one normal set (material is double sided)
export class Sheet { constructor(bones) { this.index = Object.fromEntries(bones.map((b, i) => [b.name, i])); this.v = []; this.i = []; }
  vert(p, col, rough, w) { const e = Array.isArray(w) ? w : [[w, 1]]; this.v.push({ p, col, rough, w: e.map(([n, x]) => { if (!(n in this.index)) throw new Error('no bone ' + n); return [this.index[n], x]; }) }); return this.v.length - 1; }
  strip(a, b) { for (let i = 0; i < a.length - 1; i++) this.i.push(a[i], b[i], a[i + 1], a[i + 1], b[i], b[i + 1]); }
  fan(c, r) { for (let i = 0; i < r.length - 1; i++) this.i.push(c, r[i], r[i + 1]); }
  done() { const N = this.v.length, m = { pos: new Float32Array(N * 3), nor: new Float32Array(N * 3), col: new Float32Array(N * 4), ao: new Float32Array(N).fill(1), bi: new Uint8Array(N * 4), bw: new Float32Array(N * 4), idx: new Uint32Array(this.i) }; this.v.forEach((v, i) => { m.pos.set(v.p, i * 3); m.col.set([...v.col, v.rough], i * 4); const s = v.w.reduce((a, x) => a + x[1], 0); v.w.slice(0, 4).forEach(([b, x], a) => { m.bi[i * 4 + a] = b; m.bw[i * 4 + a] = x / s; }); });
    for (let t = 0; t < this.i.length; t += 3) { const [a, b, c] = [this.i[t], this.i[t + 1], this.i[t + 2]], P = (k) => this.v[k].p, n = V.cross(V.sub(P(b), P(a)), V.sub(P(c), P(a))); for (const k of [a, b, c]) for (let q = 0; q < 3; q++) m.nor[k * 3 + q] += n[q]; } for (let k = 0; k < N; k++) { const l = Math.hypot(m.nor[k * 3], m.nor[k * 3 + 1], m.nor[k * 3 + 2]) || 1; for (let q = 0; q < 3; q++) m.nor[k * 3 + q] /= l; } return m; } }
export function merge(list) { const N = list.reduce((s, m) => s + m.pos.length / 3, 0), T = list.reduce((s, m) => s + m.idx.length, 0), o = { pos: new Float32Array(N * 3), nor: new Float32Array(N * 3), col: new Float32Array(N * 4), ao: new Float32Array(N), bi: new Uint8Array(N * 4), bw: new Float32Array(N * 4), idx: new Uint32Array(T) }; let v = 0, t = 0; for (const m of list) { for (const [k, s] of [['pos', 3], ['nor', 3], ['col', 4], ['ao', 1], ['bi', 4], ['bw', 4]]) o[k].set(m[k], v * s); for (let i = 0; i < m.idx.length; i++) o.idx[t + i] = m.idx[i] + v; v += m.pos.length / 3; t += m.idx.length; } return o; }
const s2l = (c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
// file: u32 json length, json, then pos f32x3 | nor i8x4 (w = ao) | col u8x4 (linear, square-root coded, a = roughness) | bi u8x4 | bw u8x4 | idx u16
export function save(file, m, bones, extra = {}) { const N = m.pos.length / 3, nor = new Int8Array(N * 4), col = new Uint8Array(N * 4), bw = new Uint8Array(N * 4); if (N > 65535) throw new Error('too many vertices');
  for (let i = 0; i < N; i++) { for (let a = 0; a < 3; a++) { nor[i * 4 + a] = Math.round(clamp(m.nor[i * 3 + a], -1, 1) * 127); col[i * 4 + a] = Math.round(Math.sqrt(s2l(clamp(m.col[i * 4 + a]))) * 255); } nor[i * 4 + 3] = Math.round(m.ao[i] * 127); col[i * 4 + 3] = Math.round(clamp(m.col[i * 4 + 3]) * 255); let s = 0; for (let a = 1; a < 4; a++) s += bw[i * 4 + a] = Math.round(m.bw[i * 4 + a] * 255); bw[i * 4] = 255 - s; }
  let js = JSON.stringify({ v: N, i: m.idx.length, bones: bones.map((b) => ({ name: b.name, parent: b.parent ?? null, p: b.p })), ...extra }); while ((js.length + 4) % 4) js += ' '; const h = Buffer.alloc(4); h.writeUInt32LE(js.length); const u16 = new Uint16Array(m.idx), pad = Buffer.alloc((4 - u16.byteLength % 4) % 4);
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.concat([h, Buffer.from(js), ...[m.pos, nor, col, m.bi, bw, u16].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)), pad])); return `${file.split('/').pop()}: ${N} verts, ${m.idx.length / 3} tris, ${bones.length} bones`; }
