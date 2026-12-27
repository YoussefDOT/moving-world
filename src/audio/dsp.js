// dsp.js - pure DSP, no Web Audio. Runs in the bake workers and in Node.
export const SR = 48000, TAU = Math.PI * 2;
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const dB = x => 10 ** (x / 20);
export const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };   // mulberry32
export const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());
export const pick = (r, a) => a[(r() * a.length) | 0];
export const range = (r, a, b) => a + r() * (b - a);
export const jit = (r, x, j) => x * (1 + (r() * 2 - 1) * j);
// cheap white noise, variance 1/3: good enough wherever a filter follows
export const white = r => r() * 2 - 1;

export class SVF {                                   // TPT state variable filter, bp has 0 dB peak gain
  constructor(f, Q) { this.a = 0; this.b = 0; this.lp = this.bp = this.hp = 0; this.set(f, Q); }
  set(f, Q) { const g = Math.tan(Math.PI * clamp(f, 10, SR * .45) / SR), k = 1 / Q; this.k = k;
    this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  run(x) { const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3;
    this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.lp = v2; this.bp = v1 * this.k; this.hp = x - this.k * v1 - v2; return this.bp; }
}
// smooth random curve in about -1..1 that wanders at `hz`
export function wander(r, hz) { let a = 0, b = 0, p = 1; const st = hz / SR;
  return () => { p += st; if (p >= 1) { p -= 1; a = b; b = r() * 2 - 1; } const u = p * p * (3 - 2 * p); return a + (b - a) * u; }; }

export function fft(re, im) {                        // in-place radix-2 (forward sign; for noise the sign is irrelevant)
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const h = len >> 1, wr = Math.cos(TAU / len), wi = -Math.sin(TAU / len);
    for (let i = 0; i < n; i += len) { let c = 1, s = 0;
      for (let k = i; k < i + h; k++) { const m = k + h, xr = re[m] * c - im[m] * s, xi = re[m] * s + im[m] * c;
        re[m] = re[k] - xr; im[m] = im[k] - xi; re[k] += xr; im[k] += xi; const t = c * wr - s * wi; s = c * wi + s * wr; c = t; } } }
}

export function scaleRMS(o, v) { let e = 0; for (const x of o) e += x * x; const g = v / Math.sqrt(e / o.length + 1e-20);
  for (let i = 0; i < o.length; i++) o[i] *= g; return o; }
export const mixIn = (a, b, g = 1, at = 0) => { for (let i = 0, n = Math.min(b.length, a.length - at); i < n; i++) a[i + at] += b[i] * g; return a; };

// Stationary noise with an arbitrary power spectrum psd(f). Random-phase IFFT, so it loops with NO seam and NO crossfade.
export function shapedLoop(N, psd, r) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let k = 1; k < N / 2; k++) { const a = Math.sqrt(psd(k * SR / N)), x = gauss(r) * a, y = gauss(r) * a;
    re[k] = x; im[k] = y; re[N - k] = x; im[N - k] = -y; }
  fft(re, im); return scaleRMS(Float32Array.from(re), .1);
}

// Slow circular modulation curve, mean 1, integer cycles per loop so it loops too.
export function slowMod(T, r, depth = .35, fmin = .1, fmax = 2.5, n = 9) {
  const c = []; let e = 0; for (let i = 0; i < n; i++) { const m = Math.max(1, Math.round(T * fmin * (fmax / fmin) ** (i / (n - 1)))), a = m ** -.5; c.push([m, a, r() * TAU]); e += a * a / 2; }
  const g = depth / Math.sqrt(e); return t => { let s = 1; for (const [m, a, p] of c) s += g * a * Math.sin(TAU * m * t / T + p); return Math.max(.05, s); };
}
// the same curve as a table with one value per 64 samples (N must be a multiple of 64), read with tab()
export function modTable(N, r, depth, fmin, fmax, n = 10, pow = 1) { const T = N / SR, f = slowMod(T, r, depth, fmin, fmax, n), M = N >> 6, o = new Float32Array(M + 1); for (let i = 0; i <= M; i++) o[i] = f((i % M) * 64 / SR) ** pow; return o; }
// log-normal version: swells and lulls of equal size in dB, never a hole of silence. depth 1 is about +-6 dB
export function swellTable(N, r, depth, fmin, fmax, n = 10) { const T = N / SR, f = slowMod(T, r, .25, fmin, fmax, n), M = N >> 6, o = new Float32Array(M + 1); for (let i = 0; i <= M; i++) o[i] = Math.exp((f((i % M) * 64 / SR) - 1) * 4 * .7 * depth); return o; }
export const tab = (o, i) => { const j = i >> 6, u = (i & 63) / 64; return o[j] + (o[j + 1] - o[j]) * u; };

// Living noise: one spectrum cut into bands that each swell on their own clock. Plain shaped noise sounds like
// a detuned radio; leaves, grass and water sound alive because their highs and mids never move together.
export function livingLoop(N, psd, r, { edges = [700, 2200, 5200], depth = .4, fmin = .12, fmax = 3 } = {}) {
  const B = edges.length + 1, o = new Float32Array(N), re = new Float64Array(N), im = new Float64Array(N), H = N / 2, X = new Float64Array(H), Y = new Float64Array(H);
  for (let k = 1; k < H; k++) { const a = Math.sqrt(psd(k * SR / N)); X[k] = gauss(r) * a; Y[k] = gauss(r) * a; }
  const w = (b, f) => { let v = 1; if (b > 0) v *= smooth(-.35, .35, Math.log2(f / edges[b - 1])); if (b < B - 1) v *= 1 - smooth(-.35, .35, Math.log2(f / edges[b])); return Math.sqrt(v); };
  for (let b = 0; b < B; b += 2) {                   // two real bands per complex transform
    re.fill(0); im.fill(0);
    for (let k = 1; k < H; k++) { const f = k * SR / N, p = w(b, f), q = b + 1 < B ? w(b + 1, f) : 0; if (p + q < 1e-4) continue; const x = X[k], y = Y[k], u = Y[k] * q, v = X[k] * q;   // band b+1 gets swapped coefficients, so it is independent
      re[k] = x * p - v; im[k] = y * p + u; re[N - k] = x * p + v; im[N - k] = -y * p + u; }
    fft(re, im);
    const m0 = swellTable(N, r, depth * (.6 + .25 * b), fmin * (1 + .5 * b), fmax * (1 + .35 * b)), m1 = swellTable(N, r, depth * (.6 + .25 * (b + 1)), fmin * (1.5 + .5 * b), fmax * (1.35 + .35 * b));
    for (let i = 0; i < N; i++) o[i] += re[i] * tab(m0, i) + (b + 1 < B ? im[i] * tab(m1, i) : 0);
  }
  return scaleRMS(o, .1);
}

// Damped sine amp*sin(2*pi*f*(t + xi*d*t^2/2))*exp(-d*t), written circularly (wrap) or one-shot.
export function ring(o, at, f, d, amp, xi = 0, wrap = true) {
  if (f > SR * .45 || f < 15 || at < 0) return; const N = o.length, len = Math.min(N, (6.9 / d * SR) | 0); let i = at | 0;
  if (xi) { for (let k = 0; k < len; k++) { const t = k / SR; const j = i + k; if (j >= N && !wrap) break;
    o[j % N] += amp * Math.sin(TAU * f * (t + xi * d * t * t * .5)) * Math.exp(-d * t); } return; }
  const w = TAU * f / SR, e = Math.exp(-d / SR), c = Math.cos(w) * e, s = Math.sin(w) * e; let a = amp, b = 0;
  for (let k = 0; k < len; k++) { const t = a * c - b * s; b = a * s + b * c; a = t; if (i >= N) { if (!wrap) break; i = 0; } o[i++] += b; }
}
// One air bubble of radius R metres (van den Doel 2005): Minnaert frequency, radiative + thermal damping.
export const bubbleF = R => 3 / R, bubbleD = R => .13 / R + .0072 * R ** -1.5;
export const bubble = (o, t, R, amp, xi = .1, wrap = false, damp = 1) => ring(o, t * SR, bubbleF(R), bubbleD(R) * damp, amp, xi, wrap);

// van den Doel 2005 bubble cloud. r in metres. rate = bubbles/s.
export function bubbles(o, p, r) {
  const { rate, rmin = .0003, rmax = .006, gamma = 1, alpha = 1.3, beta = 4, xi = .1, rise = .9, gain = 1, flow, wrap = true, from = 0, dur = o.length / SR } = p;
  const n = rate * dur | 0, A = rmin ** -gamma, B = rmax ** -gamma;
  for (let i = 0; i < n; i++) { const t = from + r() * dur; const m = flow ? flow(t) : 1; if (flow && r() * 2.2 > m) continue;
    const R = gamma ? (A + r() * (B - A)) ** (-1 / gamma) : rmin * (rmax / rmin) ** r(), D = r() ** beta;
    ring(o, t * SR, 3 / R, bubbleD(R), gain * D * (R / rmax) ** alpha, D > rise ? xi : 0, wrap); }
  return o;
}

// PhISEM-style particle cloud: Poisson micro-impacts, each a low-Q damped ring. env(t) in 0..1 scales rate and level.
export function grains(o, { rate, f0, f1, Q = 3, pow = 3, gain = 1, env = null, from = 0, dur = o.length / SR, wrap = true }, r) {
  const n = rate * dur | 0;
  for (let i = 0; i < n; i++) { const t = from + r() * dur, e = env ? env(t) : 1; if (env && r() > e) continue;
    const f = f0 * (f1 / f0) ** r(), d = Math.PI * f / Q; ring(o, t * SR, f, d, gain * (env ? e : 1) * r() ** pow * (r() < .5 ? -1 : 1), 0, wrap); }
  return o;
}
// Crackle in clusters: a leaf or a stone does not tick once, it gives way in a short stumble of ticks.
export function crunch(o, { events, size = 5, spread = .012, f0, f1, Q = 3, pow = 2, gain = 1, env, from = 0, dur, wrap = false }, r) {
  for (let i = 0; i < events; i++) { let t = from + r() * dur; const e = env ? env(t) : 1; if (r() > e) continue;
    const a = gain * e * r() ** pow, c = f0 * (f1 / f0) ** r(), n = 1 + (-Math.log(1 - r()) * size | 0);
    for (let k = 0; k < n; k++) { const f = clamp(c * 2 ** ((r() - .5) * 1.6), 80, 15000); ring(o, t * SR, f, Math.PI * f / Q, a * (.35 + .65 * r()) * (r() < .5 ? -1 : 1) * .86 ** k, 0, wrap); t += -Math.log(1 - r()) * spread * (.4 + k * .12); } }
  return o;
}
// Short brush strokes: each one a filtered noise puff with its own pitch, length and attack. Blades, cloth, twigs.
export function strokes(o, { count, f0, f1, Q = 1, len = [.008, .04], gain = 1, pow = 1.4, tilt = .5, env, from = 0, dur, wrap = false }, r) {
  const N = o.length; for (let i = 0; i < count; i++) { const t = from + r() * dur, e = env ? env(t) : 1; if (r() > e) continue;
    const f = f0 * (f1 / f0) ** r(), L = range(r, len[0], len[1]), n = L * SR | 0, q = new SVF(f, Q * (.8 + .5 * r())), z = new SVF(f * 1.8, .6), a = gain * (.3 + .7 * e) * r() ** pow * (f / f0) ** -tilt, at = .08 + .3 * r(), g = 1 + (r() - .5) * .5, s = t * SR | 0;
    for (let k = 0; k < n; k++) { const x = k / n, v = x < at ? x / at : (1 - (x - at) / (1 - at)) ** 1.6; if (!(k & 63)) q.set(f * (1 + (g - 1) * x), Q); let j = s + k; if (j >= N) { if (!wrap) break; j %= N; } z.run(q.run(white(r))); o[j] += z.lp * v * a; } }
  return o;
}
// a single filtered noise swell; f(x), env(x) over x = 0..1. A second lowpass at `top` times f gives -18 dB/octave above:
// without it every gesture carries radio hiss up to 20 kHz, which no foot, wave or wing does.
export function swell(o, t0, len, { f, Q = 1, env, gain = 1, top = 1.8, wrap = false }, r) {
  const n = len * SR | 0, q = new SVF(f(0), Q), z = new SVF(f(0) * top, .6), N = o.length, s = t0 * SR | 0;
  for (let k = 0; k < n; k++) { const x = k / n; if (!(k & 31)) { const F = f(x); q.set(F, Q); z.set(F * top, .6); } z.run(q.run(white(r))); let j = s + k; if (j < 0) continue; if (j >= N) { if (!wrap) break; j %= N; } o[j] += z.lp * env(x) * gain; }
  return o;
}
// Stick-slip: wood on wood, rope on wood, a dry hinge. Slips fire at an uneven, slowly drifting rate and
// knock a few damped body modes. rate(x) is slips per second along the gesture; it is irregular, so it never hums a note.
export function stickSlip(o, t0, len, { rate, modes, gain = 1, env, rough = .35, wrap = false }, r) {
  let t = 0; while (t < len) { const x = t / len, a = gain * env(x) * (.4 + .6 * r()), s = (t0 + t) * SR; for (const [f, tau, g] of modes) ring(o, s, f * (1 + (r() - .5) * .03), 1 / tau, a * g * (.7 + .6 * r()), 0, wrap); t += (1 + (r() * 2 - 1) * rough) / Math.max(1, rate(x)); }
  return o;
}
// Sound among trunks: a handful of dull late copies. Takes the laboratory dryness off whistled notes.
// run a loop through a lowpass (order 2 per pass) without breaking its seam
export function loopLP(o, f, passes = 2) { for (let p = 0; p < passes; p++) { const q = new SVF(f, .6), N = o.length; for (let i = N - 9600; i < N; i++) q.run(o[i]); for (let i = 0; i < N; i++) { q.run(o[i]); o[i] = q.lp; } } return o; }
export function multipath(o, r, { n = 7, t0 = .006, t1 = .075, gain = .24, lp = 4200 } = {}) {
  const src = o.slice(), k = 1 - Math.exp(-TAU * lp / SR); let y = 0; for (let i = 0; i < src.length; i++) { y += (src[i] - y) * k; src[i] = y; }
  for (let i = 0; i < n; i++) { const u = r(), d = (t0 * (t1 / t0) ** u) * SR | 0, g = gain * (1 - .75 * u) * (r() < .5 ? -1 : 1); for (let j = d; j < o.length; j++) o[j] += src[j - d] * g; }
  return o;
}
export function fade(o, a = 48, b = 480) { const n = o.length; a = Math.min(a, n >> 1); b = Math.min(b, n >> 1); for (let i = 0; i < a; i++) o[i] *= i / a; for (let i = 0; i < b; i++) o[n - 1 - i] *= i / b; return o; }

// ITU-R BS.1770 K-weighted loudness (ungated) of a mono buffer, in LUFS. Also max 100 ms momentary.
export function loud(o) {
  const f = (b, a) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return x => { const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
  const s1 = f([1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, .73248077421585]), s2 = f([1, -2, 1], [-1.99004745483398, .99007225036621]);
  let e = 0, w = 0, m = 0, pk = 0; const W = 4800, q = new Float32Array(o.length);
  for (let i = 0; i < o.length; i++) { const y = s2(s1(o[i])), p = y * y; q[i] = p; e += p; w += p - (i >= W ? q[i - W] : 0); if (w > m) m = w; pk = Math.max(pk, Math.abs(o[i])); }
  return { I: -.691 + 10 * Math.log10(e / o.length + 1e-12), M: -.691 + 10 * Math.log10(m / W + 1e-12), pk: 20 * Math.log10(pk + 1e-9) };
}
const fit = (o, g, c) => { for (let i = 0; i < o.length; i++) o[i] = c * Math.tanh(o[i] * g / c); return o; };   // tanh ceiling c tames the rare freak bubble or grain
// loops: integrated loudness L, peaks < -8 dBFS. The ceiling eats a little level from spiky beds, so it is measured again and made up once.
export const normLoop = (o, L = -23) => { const g = dB(L - loud(o).I), q = fit(o.slice(), g, .4), d = Math.min(2, L - loud(q).I); return d > .25 ? fit(o, g * dB(d * 1.15), .4) : q; };
export const normHit = (o, L = -23) => fit(o, dB(L - loud(o).M), .5);           // one-shots: loudest 100 ms = L, peaks < -6 dBFS
