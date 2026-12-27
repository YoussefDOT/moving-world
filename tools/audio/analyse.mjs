// Measuring helpers for the audio tests: octave bands, spectral centroid, distance between two sounds.
import { SR, fft } from '../../src/audio/dsp.js';
export const OCT = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
// average power spectrum, Hann windows of 2048
export function spectrum(o, n = 2048) {
  const P = new Float64Array(n / 2); let c = 0; const re = new Float64Array(n), im = new Float64Array(n);
  for (let s = 0; s === 0 || s + n <= o.length; s += n / 2) { im.fill(0); for (let i = 0; i < n; i++) re[i] = (o[s + i] || 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / n)); fft(re, im); for (let k = 0; k < n / 2; k++) P[k] += re[k] * re[k] + im[k] * im[k]; c++; }
  for (let k = 0; k < P.length; k++) P[k] /= c; return P;
}
export function octaves(o) { const P = spectrum(o), n = P.length * 2, b = OCT.map(() => 0); let t = 1e-30; for (let k = 1; k < P.length; k++) { const f = k * SR / n, i = Math.round(Math.log2(f / 1000)) + 4; t += P[k]; if (i >= 0 && i < b.length) b[i] += P[k]; } return b.map(x => 10 * Math.log10(x / t + 1e-9)); }
export function centroid(o) { const P = spectrum(o); let a = 0, b = 1e-30; for (let k = 1; k < P.length; k++) { a += P[k] * k * SR / (P.length * 2); b += P[k]; } return a / b; }
// 8 log bands x 6 time slices of a step: a fingerprint of colour and gesture, in dB, level-independent
export function fingerprint(o, len = .55) { const F = [], n = len * SR | 0, w = n / 6 | 0; for (let s = 0; s < 6; s++) { const P = spectrum(o.slice(s * w, s * w + w + 1024), 1024), b = new Array(8).fill(1e-12); for (let k = 1; k < P.length; k++) { const f = k * SR / 1024, i = Math.floor((Math.log2(f) - 5.8) * 1.0); if (i >= 0 && i < 8) b[i] += P[k]; } F.push(...b); } const m = Math.max(...F); return F.map(x => Math.max(-45, 10 * Math.log10(x / m))); }
export const distance = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length);
