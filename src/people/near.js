// near.js - where people and their shadows are in the picture. The upscaler ( src/render/TAAUNode.js ) is quicker to forget there, so that nobody leaves speckles behind; everywhere else it keeps its patience.
import { Vector3 } from 'three/webgpu'; import { u } from '../core/uniforms.js'; import { PEOPLE } from '../core/crowd.js';
const V = new Vector3(), PAD = .02, FAR = 90;
export function tellUpscaler(ctx, figures) {
  const T = ctx.pipeline?.taa; if (!T?.near) return; const cam = ctx.camera, L = u.sunDir.value, eye = cam.position, long = Math.min(9, 1.9 / Math.max(.12, L.y)); let n = 0;
  for (let i = 1; i < figures.length && n < PEOPLE; i++) { const f = figures[i]; if (!f.on || !f.subject) continue; const p = f.subject.p; if (Math.hypot(p.x - eye.x, p.z - eye.z) > FAR) continue; let x0 = 9, x1 = -9, y0 = 9, y1 = -9, front = 0;
    // a box round the body, and the end of its shadow
    for (let k = 0; k < 9; k++) { if (k < 8) V.set(p.x + (k & 1 ? .75 : -.75), p.y + (k & 2 ? 2.05 : -.15), p.z + (k & 4 ? .75 : -.75)); else V.set(p.x - L.x * long, p.y, p.z - L.z * long); V.applyMatrix4(cam.matrixWorldInverse); if (V.z > -.15) V.z = -.15; else front++; V.applyMatrix4(cam.projectionMatrix); const x = .5 + V.x * .5, y = .5 - V.y * .5; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (!front || x1 < 0 || x0 > 1 || y1 < 0 || y0 > 1) continue; x0 = Math.max(-1, x0); y0 = Math.max(-1, y0); x1 = Math.min(2, x1); y1 = Math.min(2, y1); T.near.array[n++].set((x0 + x1) / 2, (y0 + y1) / 2, 1 / ((x1 - x0) * .72 + PAD), 1 / ((y1 - y0) * .72 + PAD)); }
  T.nearCount.value = n; for (let i = n; i < PEOPLE; i++) T.near.array[i].set(0, 0, 0, 0);
}
