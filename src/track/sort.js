// sort.js - is this really a hand? The detector is eager: a turned head, an ear, a bare shoulder can look like one for a moment. Three questions keep them out of the world:
//   cover()  the head is painted over before the hand detector looks, except where a hand we already know is in front of it. While the head is still and faces the screen, a few pictures now and then go through uncovered, so a hand held right before the face is found too
//   real()   a hand has a palm of 7 to 13 cm and is not behind your face
//   Trust    a new hand has to be itself a few pictures long before it is shown. One that begins on the head, or as if pressed against the camera, never is; once known, a hand may go there
import { placeHand } from './solve.js';
const { hypot, min, max } = Math;
/** face box -> the whole head with hair and ears, as [ x0, y0, x1, y1 ] in 0..1 */
export const inHead = (b, more = 0) => { const w = b[2] - b[0], h = b[3] - b[1]; return [b[0] - w * (.20 + more), b[1] - h * (.42 + more), b[2] + w * (.20 + more), b[3] + h * (.22 + more)]; };
export function cover(im, b, round, keep) {
  const { data: d, width: W, height: H } = im, x0 = max(0, b[0] * W | 0), x1 = min(W, Math.ceil(b[2] * W)), y0 = max(0, b[1] * H | 0), y1 = min(H, Math.ceil(b[3] * H)), cx = (b[0] + b[2]) / 2 * W, cy = (b[1] + b[3]) / 2 * H, rx = (b[2] - b[0]) / 2 * W, ry = (b[3] - b[1]) / 2 * H, K = keep.map((q) => [q[0] * W, q[1] * H, q[2] * W, q[3] * H]);
  for (let y = y0; y < y1; y++) { const v = (y - cy) / ry, half = round ? rx * Math.sqrt(max(0, 1 - v * v)) : 1e9, a = max(x0, Math.ceil(cx - half)), e = min(x1, Math.ceil(cx + half)); row: for (let x = a; x < e; x++) { for (const q of K) if (x >= q[0] && x < q[2] && y >= q[1] && y < q[3]) { x = min(e, Math.ceil(q[2])) - 1; continue row; } const i = (y * W + x) * 4; d[i] = 92; d[i + 1] = 100; d[i + 2] = 112; } }
}
export const inside = (p, b, round) => { let n = 0; const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, rx = (b[2] - b[0]) / 2, ry = (b[3] - b[1]) / 2; for (let i = 0; i < 21; i++) { const x = (p[i * 3] - cx) / rx, y = (p[i * 3 + 1] - cy) / ry; if (round ? x * x + y * y < 1 : Math.abs(x) < 1 && Math.abs(y) < 1) n++; } return n / 21; };
const O = { x: 0, y: 0, z: 0 };
/** 0 no hand, 1 a hand. head: { z, box } or null */
export function real(h, aspect, head, known = true) {
  const w = h.world, palm = hypot(w[27] - w[0], w[28] - w[1], w[29] - w[2]); if (!(palm > .066 && palm < .135) || !placeHand(h.img, w, aspect, O)) return 0; if (!(O.z > .12) || head && O.z > head.z + .16 || !known && O.z < (head ? Math.min(.27, head.z * .46) : .25)) return 0;
  let out = 0; for (let i = 0; i < 21; i++) { const x = h.img[i * 3], y = h.img[i * 3 + 1]; if (x < -.02 || x > 1.02 || y < -.02 || y > 1.02) out++; } if (out > 12) return 0; return (palm < .078 || palm > .122 ? .5 : 1) * (out > 6 ? .5 : 1) * min(1, max(0, (h.score - .45) / .35));
}
export class Trust {
  constructor() { this.reset(); }
  reset() { this.v = 0; this.sure = false; this.came = false; }
  /** r from real(), on = share of the points on the head, clear = beyond doubt a hand in front of a still face. Returns true when this reading may be used */
  add(r, on, dt, clear = false) { const k = min(2, dt * 30); if (on < .40 && r > .05) this.came = true; else if (this.v <= 0 && !this.sure) this.came = false; if (r <= .05) { this.v -= .30 * k; } else if (!this.sure) this.v += on > .55 && !this.came ? clear ? .21 : -.2 : (.20 + .16 * r) * min(1, k); else this.v += on > .8 && r < .7 ? -.10 * k : .3 * k; this.v = min(1, max(0, this.v)); if (this.v >= .98) this.sure = true; else if (this.v <= 0) this.sure = false; return r > .05; }
}
