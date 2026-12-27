// Tileable wave slopes, curvatures and foam cells, made at load from integer wave vectors. Every tile is a power of two metres, so patterns meet at the torus seam.
import { DataTexture, DataUtils, RGBAFormat, HalfFloatType, RepeatWrapping, NearestFilter } from 'three/webgpu';
const half = DataUtils.toHalfFloat, dress = (a, n, name) => { const h = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) h[i] = half(a[i]); const t = new DataTexture(h, n, n, RGBAFormat, HalfFloatType); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = t.magFilter = NearestFilter; t.generateMipmaps = true; t.name = name; t.needsUpdate = true; return t; };
/** slope = (dh/dx, dh/dz, h, |grad|^2)   curv = (hxx, hzz, hxz, 1). RMS slope 0.16 at tile 4 m, scaled by the shader. */
export function makeWaves({ N = 512, tile = 4, count = 52, kmin = 3, kmax = 46, rms = .16, seed = 7, aniso = .35 } = {}) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, W = []; let v = 0;
  while (W.length < count) { const k = kmin * (kmax / kmin) ** rnd(), a = rnd() * Math.PI * 2, x = Math.round(k * Math.cos(a)), z = Math.round(k * Math.sin(a)), q = Math.hypot(x, z); if (q < kmin) continue; const amp = q ** -1.9 * (1 - aniso + aniso * (x / q) ** 2) * (.6 + .8 * rnd()), K = 2 * Math.PI / tile; W.push([x, z, amp, rnd(), x * K, z * K]); v += (amp * q * K) ** 2 / 2; }
  const g = rms / Math.sqrt(v), S = new Float32Array(N * N * 4), C = new Float32Array(N * N * 4), M = N - 1, SN = new Float32Array(N), CS = new Float32Array(N); for (let i = 0; i < N; i++) { SN[i] = Math.sin(i / N * 2 * Math.PI); CS[i] = Math.cos(i / N * 2 * Math.PI); }
  for (const [x, z, A, p, kx, kz] of W) { const a = A * g, ax = a * kx, az = a * kz, bx = -a * kx * kx, bz = -a * kz * kz, bb = -a * kx * kz, ph = Math.round(p * N); for (let j = 0, o = 0; j < N; j++) { let t = (z * j + ph) & M; for (let i = 0; i < N; i++, o += 4) { const sn = SN[t], cs = CS[t]; S[o] += ax * cs; S[o + 1] += az * cs; S[o + 2] += a * sn; C[o] += bx * sn; C[o + 1] += bz * sn; C[o + 2] += bb * sn; t = (t + x) & M; } } }
  for (let o = 0; o < S.length; o += 4) { S[o + 3] = S[o] ** 2 + S[o + 1] ** 2; C[o + 3] = 1; }
  return { slope: dress(S, N, 'Wave slope'), curv: dress(C, N, 'Wave curvature') };
}
/** r fine web, g coarse web, b soft noise, all 0..1. */
export function makeFoam(n = 256, seed = 11) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, out = new Float32Array(n * n * 4);
  const web = (cells, ch, k) => { const P = Array.from({ length: cells * cells }, (_, i) => [((i % cells) + rnd()) / cells, ((i / cells | 0) + rnd()) / cells]); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = (i + .5) / n, w = (j + .5) / n, ci = u * cells | 0, cj = w * cells | 0; let a = 9, b = 9; for (let q = -1; q <= 1; q++) for (let r = -1; r <= 1; r++) { const c = P[((cj + q + cells) % cells) * cells + (ci + r + cells) % cells]; let dx = Math.abs(u - c[0]), dz = Math.abs(w - c[1]); dx = Math.min(dx, 1 - dx); dz = Math.min(dz, 1 - dz); const d = Math.sqrt(dx * dx + dz * dz) * cells; if (d < a) { b = a; a = d; } else if (d < b) b = d; } out[(j * n + i) * 4 + ch] = Math.max(0, 1 - (b - a) * k); } };
  web(20, 0, 2.6); web(8, 1, 2.2); const W = Array.from({ length: 24 }, () => [Math.round((rnd() - .5) * 14), Math.round((rnd() - .5) * 14), rnd() * 6.28]); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let v = 0; for (const [a, b, p] of W) v += Math.sin((a * i + b * j) / n * 6.2831853 + p); out[(j * n + i) * 4 + 2] = .5 + v / 14; out[(j * n + i) * 4 + 3] = 1; }
  return dress(out, n, 'Foam');
}
