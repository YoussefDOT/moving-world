// BC4 / BC5: independent 8-bit channels, 8 interpolated levels each. Used for normals (xy) and roughness + AO.
function bc4(v, out, off) {
  let lo = 255, hi = 0; for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; }
  let best = Infinity, B = null;
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { // small inset search
    const e0 = Math.round(hi - (hi - lo) * a / 32), e1 = Math.round(lo + (hi - lo) * b / 32); if (e0 <= e1 && hi !== lo) continue;
    const pal = [e0, e1]; for (let i = 1; i < 7; i++) pal.push(((7 - i) * e0 + i * e1) / 7);
    let err = 0; const id = []; for (const x of v) { let be = 1e9, k = 0; for (let j = 0; j < 8; j++) { const d = (x - pal[j]) ** 2; if (d < be) { be = d; k = j; } } err += be; id.push(k); }
    if (err < best) { best = err; B = { e0, e1, id }; } if (hi === lo) break;
  }
  out[off] = B.e0; out[off + 1] = B.e1; let bits = 0n; B.id.forEach((k, i) => { bits |= BigInt(k) << BigInt(3 * i); });
  for (let i = 0; i < 6; i++) out[off + 2 + i] = Number(bits >> BigInt(8 * i) & 255n); return best;
}
export function encodeBC5(rgba, w, h, c0 = 0, c1 = 1) {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), out = new Uint8Array(bw * bh * 16), v = new Float64Array(16); let err = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) for (let k = 0; k < 2; k++) {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) v[y * 4 + x] = rgba[(Math.min(h - 1, by * 4 + y) * w + Math.min(w - 1, bx * 4 + x)) * 4 + (k ? c1 : c0)];
    err += bc4(v, out, (by * bw + bx) * 16 + k * 8);
  }
  return { data: out, rms: Math.sqrt(err / (w * h * 2)) };
}
