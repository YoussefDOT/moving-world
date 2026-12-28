// sheet.js - one worn parchment, kept in pleats like a concertina and pulled open between two hands. Its cross section is worked out here on the processor, sixty-one points from edge to edge; the graphics card looks them
// up and adds what is soft about it: the curl of top and bottom, and the wind ( page.js ). Metres. x to the right, y up the sheet, z towards the reader; 0,0,0 = its middle.
import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three/webgpu';
export const SIZE = .32, PLEATS = 5, M = PLEATS * 12 + 1, DOWN = 32;                        // an odd number of pleats: no fold runs through the middle of the map
const { PI, sin, cos, tanh, min } = Math, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
export class Shape {
  constructor() { this.now = new Float32Array(M * 4); this.old = new Float32Array(M * 4); this.open = 0; this.first = true; }
  /** open: 0 pushed together .. 1 pulled flat. bow: how far the middle hangs back between the hands */
  set(open, bow = .11) {
    this.old.set(this.now); this.open = open; const o = this.now, a = lerp(1.43, .055, open), crisp = lerp(9, 2.2, open), d = SIZE / (M - 1), angle = (t) => a * tanh(crisp * sin(PLEATS * PI * t)) / tanh(crisp) + open * bow * (t - .5) * 2; let x = 0, z = 0, a0 = angle(0);
    for (let i = 0, q = 0; i < M; i++, q += 4) { const e = angle(i / (M - 1)); if (i) { const m = (e + a0) / 2; x += cos(m) * d; z += sin(m) * d; } a0 = e; o[q] = x; o[q + 1] = z; o[q + 2] = -sin(e); o[q + 3] = cos(e); }
    const c = (M >> 1) * 4, e = (M - 1) * 4, mx = (o[0] + o[e]) / 2, mz = ((o[1] + o[e + 1]) / 2 + o[c + 1]) / 2; for (let q = 0; q < M * 4; q += 4) { o[q] -= mx; o[q + 1] -= mz; } if (this.first) { this.old.set(o); this.first = false; }
  }
  /** a point t 0..1 from the left edge. out: x, z, normal x, normal z */
  at(t, out) { const f = clamp(t) * (M - 1), i = min(M - 2, f | 0), k = f - i, q = i * 4, o = this.now; for (let e = 0; e < 4; e++) out[e] = lerp(o[q + e], o[q + 4 + e], k); return out; }
}
/** front with the map, back with nothing: spotAt = point of the cross section, side */
export function build() {
  const pos = [], spot = [], uv = [], idx = []; for (const s of [1, -1]) { const base = spot.length / 2; for (let j = 0; j <= DOWN; j++) for (let i = 0; i < M; i++) { pos.push(0, (.5 - j / DOWN) * SIZE, 0); spot.push(i, s); uv.push(i / (M - 1), j / DOWN); } for (let j = 0; j < DOWN; j++) for (let i = 0; i < M - 1; i++) { const a = base + j * M + i, b = a + 1, d = a + M, e = d + 1; if (s > 0) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('spotAt', new BufferAttribute(new Float32Array(spot), 2)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.boundingSphere = new Sphere(new Vector3(), .5); return g;
}
/** the same sheet as a stiff little thing, for the hands of friends and for your own shadow */
export function still() { const s = new Shape(), q = [0, 0, 0, 0], g = build(), n = g.attributes.position.count, p = g.attributes.position.array, w = g.attributes.spotAt.array, nor = new Float32Array(n * 3); s.set(.93, .22); for (let i = 0; i < n; i++) { s.at(w[i * 2] / (M - 1), q); const e = w[i * 2 + 1], k = p[i * 3 + 1] / SIZE * 2; p[i * 3] = q[0]; p[i * 3 + 2] = q[1] + .010 * k * k + e * .0004; nor[i * 3] = q[2] * e; nor[i * 3 + 1] = -.12 * k * e; nor[i * 3 + 2] = q[3] * e; } g.setAttribute('normal', new BufferAttribute(nor, 3)); return g; }
