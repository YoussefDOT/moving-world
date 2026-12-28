// portraits.js - the four outfits as small pictures in the colours one has chosen: the same photographs the map uses ( tools/map/icons.mjs ), mixed here for a button. Light of each cloth apart, so any dye fits.
import { openSheet } from '../map/page.js'; import { skinAt } from '../track/view.js'; import { Color } from 'three/webgpu';
const S = 256, TONE = Uint8ClampedArray.from({ length: 1025 }, (_, i) => { const x = i / 1024; return 255 * (x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055); });
export async function loadPortraits(assets) {
  const P = openSheet(await assets.bin('/world/chart/people.bin')), W = P.h.w, [A, B] = await Promise.all([0, 1].map(async (k) => { const p = await P.part(k), n = p.length / 4, o = new Uint8Array(p.length); for (let c = 0; c < 4; c++) for (let i = 0, v = 0; i < n; i++) o[i * 4 + c] = v = v + p[c * n + i] & 255; return o; })), C = new Color(), lit = Float32Array.from({ length: 256 }, (_, i) => (i / 180) ** 2);
  return (canvas, outfit, colours, skin) => {
    canvas.width = canvas.height = S; const g = canvas.getContext('2d'), out = g.createImageData(S, S), d = out.data, dye = [...colours.slice(0, 4).map((h) => { C.set(h); return [C.r, C.g, C.b]; })]; skinAt(skin, C); const sk = [C.r, C.g, C.b], warm = [1, .78, .56];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = (y * W + outfit * S + x) * 4, o = (y * S + x) * 4, far = (B[q + 3] - 128) / 4.4, a = Math.min(1, Math.max(0, far + .5)); if (a <= 0) continue; const pen = 1 - Math.max(B[q + 2] / 255 * .5, Math.max(0, 1 - Math.abs(far) / 2.2) * .8); for (let c = 0; c < 3; c++) { let v = sk[c] * lit[B[q]] + warm[c] * lit[B[q + 1]]; for (let k = 0; k < 4; k++) v += dye[k][c] * lit[A[q + k]]; d[o + c] = TONE[Math.min(1024, (v * .95 + .012) * pen * 1024 | 0)]; } d[o + 3] = a * 255; }
    g.putImageData(out, 0, 0);
  };
}
