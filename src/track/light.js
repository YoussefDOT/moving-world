// light.js - makes any camera picture readable: dark rooms, a bright window behind you, a washed-out webcam, a noisy one.
// Meters like a camera does ( your face and hands count most ), bends the tones so that skin lands in the middle, and averages the noise away where nothing moves.
// Works on the ImageData in place. Runs in the worker. A well lit picture is left alone.
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export class Light {
  constructor() { this.hist = new Float32Array(64); this.near = new Float32Array(64); this.guess = 0; this.lut = new Uint8ClampedArray(256); this.b = 0; this.w = 1; this.g = 1; this.first = true; this.prev = null; this.gain = 1; this.level = .5; this.skin = .5; this.noise = 0; this.busy = false; }
  // boxes: [ x0, y0, x1, y1 ] in 0..1, where face and hands were last seen
  meter(d, W, H, boxes) {
    const h = this.hist.fill(0), f = this.near.fill(0); let n = 0, all = 0, allN = 0, skinN = 0; const s = Math.max(4, Math.round(W / 80));
    for (let y = s >> 1; y < H; y += s) for (let x = s >> 1; x < W; x += s) { const i = (y * W + x) * 4, l = (d[i] * .30 + d[i + 1] * .59 + d[i + 2] * .11) / 255; let k = 1; const u = x / W, v = y / H; for (let b = 0; b < boxes.length; b++) { const q = boxes[b]; if (u > q[0] && u < q[2] && v > q[1] && v < q[3]) { k = 9; f[Math.min(63, l * 64 | 0)]++; skinN++; break; } } if (k === 1 && !boxes.length && u > .2 && u < .8) k = 2; h[Math.min(63, l * 64 | 0)] += k; n += k; all += l; allN++; }
    const at = (p, q = h, m = n) => { let c = 0; const goal = p * m; for (let i = 0; i < 64; i++) { if (c + q[i] >= goal) return (i + (goal - c) / (q[i] || 1)) / 64; c += q[i]; } return 1; };
    // nobody found yet: try the picture as it is, then as if you were the darker quarter of it, then the darkest tenth ( a window behind you )
    this.level = all / allN; const mid = skinN > 6 ? at(.45, f, skinN) : at([.5, .25, .1][this.guess]); this.skin = skinN > 6 ? mid : this.level; return [at(.04), mid, at(.97)];
  }
  process(im, boxes = []) {
    const d = im.data, W = im.width, H = im.height, [lo, mid, hi] = this.meter(d, W, H, boxes);
    const b = clamp(Math.min(lo * .85, mid * .4), 0, .35), w = clamp(Math.max(hi * 1.05, b + .10), .1, 1), m = clamp((mid - b) / (w - b), .02, .98), g = clamp(Math.log(.46) / Math.log(m), .38, 1.5), k = this.first || !boxes.length && this.guess ? 1 : .12;
    this.b += (b - this.b) * k; this.w += (w - this.w) * k; this.g += (g - this.g) * k; this.first = false;
    const span = this.w - this.b, y = (v) => Math.pow(clamp((v - this.b) / span, 0, 1), this.g), slope = (y(mid + .02) - y(mid - .02)) / .04; this.gain = clamp(slope, .2, 40);
    this.busy = Math.abs(this.b) > .03 || this.w < .9 || Math.abs(this.g - 1) > .12;
    // before lifting the shadows, calm them: where nothing moves, pictures are averaged and the grain goes. Movement is judged on little squares: inside one the grain cancels itself out, a moving hand does not. So a hand never drags a ghost behind it
    if (this.gain > 1.9) {
      const B = 8, bw = Math.ceil(W / B), bh = Math.ceil(H / B), fresh = this.prev?.length !== d.length; if (fresh) { this.prev = new Float32Array(d.length); for (let i = 0; i < d.length; i++) this.prev[i] = d[i]; this.sq = new Float32Array(bw * bh); this.mv = new Uint8Array(bw * bh); }
      const p = this.prev, sq = this.sq.fill(0), mv = this.mv.fill(0); let rough = 0, n = 0; for (let y = 0; y < H; y++) { const r = (y / B | 0) * bw; for (let x = 0, i = y * W * 4; x < W; x++, i += 4) sq[r + (x >> 3)] += d[i] - p[i] + 2 * (d[i + 1] - p[i + 1]) + d[i + 2] - p[i + 2]; if ((y & 7) === 3) for (let x = 3; x < W; x += 8) { const i = (y * W + x) * 4; rough += Math.abs(d[i + 1] - p[i + 1]); n++; } }
      rough /= n || 1; const T = (.55 + rough * .30) * 4 * B * B; for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (Math.abs(sq[y * bw + x]) > T) for (let v = Math.max(0, y - 1); v <= Math.min(bh - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(bw - 1, x + 1); u++) mv[v * bw + u] = 1;
      const K = this.gain > 4 ? .24 : .36; for (let y = 0; y < H; y++) { const r = (y / B | 0) * bw; for (let x = 0, i = y * W * 4; x < W; x++, i += 4) { const k = mv[r + (x >> 3)] ? .8 : K; d[i] = p[i] += (d[i] - p[i]) * k; d[i + 1] = p[i + 1] += (d[i + 1] - p[i + 1]) * k; d[i + 2] = p[i + 2] += (d[i + 2] - p[i + 2]) * k; } }
      this.noise += (rough - this.noise) * .1;
    } else { this.prev = null; this.noise *= .9; }
    if (!this.busy) return im;
    const L = this.lut; for (let i = 0; i < 256; i++) L[i] = y(i / 255) * 255 + .5;
    // the detector knows hands by the colour of skin, and lifting a dark picture washes colour out: give it back
    const S = this.sat ?? clamp(1 + (this.gain - 1.6) * .10, 1, 1.3); if (S > 1.02) { for (let i = 0; i < d.length; i += 4) { const r = L[d[i]], q = L[d[i + 1]], b = L[d[i + 2]], m = r * .30 + q * .59 + b * .11; d[i] = m + (r - m) * S; d[i + 1] = m + (q - m) * S; d[i + 2] = m + (b - m) * S; } return im; }
    for (let i = 0; i < d.length; i += 4) { d[i] = L[d[i]]; d[i + 1] = L[d[i + 1]]; d[i + 2] = L[d[i + 2]]; } return im;
  }
  // one word for the setup screen
  get word() { return this.level < .035 ? 'black' : this.skin < .14 && this.level > .28 ? 'behind' : this.level < .10 ? 'dark' : 'fine'; }
}
