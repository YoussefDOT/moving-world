// foliage.js - are there leaves here? Reads the tree module's own table (position, scale, turn, crown box), so what you hear brushing past is what is drawn.
// Used only until the body reports `brush` events or ctx.trees.foliageAt exists.
const smooth = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const HANGS = /willow|hedge|yew/i;                                         // these reach the ground at full width, the others are round
export class Foliage {
  constructor(points = 4) { this.n = points; this.x = new Float64Array(points); this.y = new Float64Array(points); this.z = new Float64Array(points); this.d = new Float32Array(points); this.kind = new Array(points).fill('leaf'); this.T = null; this.minH = 0;
    this.visit = (i, X, Z) => { const T = this.T, t = T.trees, o = i * 8, v = T.lib.variants[t[o + 5]], m = v?.meta; if (!m?.leafMin || !v.count) return; const s = t[o + 3]; if (m.height * s < this.minH) return; const c = Math.cos(t[o + 4]), q = Math.sin(t[o + 4]), a = m.leafMin, e = m.leafExt;
      for (let k = 0; k < this.n; k++) { const dx = (this.x[k] - X) / s, dz = (this.z[k] - Z) / s, ly = (this.y[k] - t[o + 1]) / s; if (ly < a[1] || ly > a[1] + e[1]) continue; const lx = dx * c - dz * q, lz = dx * q + dz * c, ux = 2 * (lx - a[0]) / e[0] - 1, uy = 2 * (ly - a[1]) / e[1] - 1, uz = 2 * (lz - a[2]) / e[2] - 1, r = Math.sqrt(ux * ux + uy * uy * (HANGS.test(v.key) ? 0 : .8) + uz * uz); if (r > 1.05) continue;
        const d = (m.height * s > 3.5 ? .30 + .70 * r * r : .75 + .25 * r) * (1 - smooth(.86, 1.05, r)); if (d > this.d[k]) { this.d[k] = d; this.kind[k] = v.key; } } }; }       // big crowns are leafy at the skin and bare inside, bushes are full
  // fill x, y, z, then scan. Returns the largest density
  scan(T, reach = 13) { this.d.fill(0); if (!T?.around || !T.trees || !T.lib?.variants) return 0; this.T = T; T.around(this.x[0], this.z[0], reach, this.visit); let m = 0; for (let k = 0; k < this.n; k++) m = Math.max(m, this.d[k]); return m; }
}
