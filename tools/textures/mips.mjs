// pure functions on RGBA8 buffers (Uint8Array, w*h*4). No deps.
const S2L = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const L2S = x => Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055));
const clamp8 = x => Math.max(0, Math.min(255, Math.round(x)));

// box-average footprint of texel (x,y) of a dw*dh level inside base sw*sh
function* footprint(x, y, dw, dh, sw, sh) {
  const x0 = Math.floor(x * sw / dw), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sw / dw));
  const y0 = Math.floor(y * sh / dh), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sh / dh));
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) yield (j * sw + i) * 4;
}
const levels = (w, h) => 1 + Math.floor(Math.log2(Math.max(w, h)));

// A map: sRGB albedo + linear height or alpha. weightByAlpha=true for foliage.
export function mipsAlbedo(src, w, h, weightByAlpha = false) {
  const out = [{ w, h, data: src }];
  for (let l = 1; l < levels(w, h); l++) {
    const p = out[l - 1], dw = Math.max(1, w >> l), dh = Math.max(1, h >> l), d = new Uint8Array(dw * dh * 4);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0, W = 0, n = 0;
      for (const o of footprint(x, y, dw, dh, p.w, p.h)) {
        const q = weightByAlpha ? p.data[o + 3] + 1e-3 : 1;
        r += S2L[p.data[o]] * q; g += S2L[p.data[o + 1]] * q; b += S2L[p.data[o + 2]] * q; a += p.data[o + 3]; W += q; n++;
      }
      const o = (y * dw + x) * 4;
      d[o] = L2S(r / W); d[o + 1] = L2S(g / W); d[o + 2] = L2S(b / W); d[o + 3] = clamp8(a / n);
    }
    out.push({ w: dw, h: dh, data: d });
  }
  return out;
}

// B map: R,G = normal xy, B = perceptual roughness, A = AO. Always averages from the base level
// so the shortened mean normal turns into extra roughness (kills specular sparkle while walking).
export function mipsNRA(src, w, h) {
  const out = [{ w, h, data: src }];
  for (let l = 1; l < levels(w, h); l++) {
    const dw = Math.max(1, w >> l), dh = Math.max(1, h >> l), d = new Uint8Array(dw * dh * 4);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let X = 0, Y = 0, Z = 0, a2 = 0, ao = 0, n = 0;
      for (const o of footprint(x, y, dw, dh, w, h)) {
        const nx = src[o] / 127.5 - 1, ny = src[o + 1] / 127.5 - 1;
        X += nx; Y += ny; Z += Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const al = (src[o + 2] / 255) ** 2; a2 += al * al; ao += src[o + 3]; n++;
      }
      X /= n; Y /= n; Z /= n; a2 /= n;
      const r = Math.min(0.99999, Math.hypot(X, Y, Z)), kappa = (3 * r - r ** 3) / (1 - r * r);
      const alpha = Math.sqrt(Math.min(1, a2 + 1 / kappa)), o = (y * dw + x) * 4;
      d[o] = clamp8((X / r + 1) * 127.5); d[o + 1] = clamp8((Y / r + 1) * 127.5);
      d[o + 2] = clamp8(Math.sqrt(alpha) * 255); d[o + 3] = clamp8(ao / n);
    }
    out.push({ w: dw, h: dh, data: d });
  }
  return out;
}

// keep the alpha-tested area constant over the mip chain (leaves do not vanish at distance)
export function preserveCoverage(mips, cutoff = 0.5) {
  const cov = (d, s) => { let c = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * s > cutoff * 255) c++; return c / (d.length / 4); };
  const target = cov(mips[0].data, 1);
  for (const m of mips.slice(1)) {
    let lo = 0, hi = 8; for (let k = 0; k < 14; k++) { const s = (lo + hi) / 2; cov(m.data, s) < target ? lo = s : hi = s; }
    for (let i = 3; i < m.data.length; i += 4) m.data[i] = clamp8(m.data[i] * hi);
  }
  return mips;
}

// fill RGB of transparent texels from the first coarser level that has opaque neighbours (removes black fringes)
export function bleed(src, w, h, threshold = 128) {
  const pyr = [{ w, h, c: new Float32Array(w * h * 4) }];
  for (let i = 0; i < w * h; i++) if (src[i * 4 + 3] >= threshold) { for (let k = 0; k < 3; k++) pyr[0].c[i * 4 + k] = src[i * 4 + k]; pyr[0].c[i * 4 + 3] = 1; }
  while (pyr.at(-1).w > 1 || pyr.at(-1).h > 1) {
    const p = pyr.at(-1), dw = Math.max(1, p.w >> 1), dh = Math.max(1, p.h >> 1), c = new Float32Array(dw * dh * 4);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) for (const o of footprint(x, y, dw, dh, p.w, p.h)) for (let k = 0; k < 4; k++) c[(y * dw + x) * 4 + k] += p.c[o + k];
    pyr.push({ w: dw, h: dh, c });
  }
  const out = Uint8Array.from(src);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; if (src[o + 3] >= threshold) continue;
    for (let l = 1; l < pyr.length; l++) {
      const p = pyr[l], q = (Math.min(p.h - 1, Math.floor(y * p.h / h)) * p.w + Math.min(p.w - 1, Math.floor(x * p.w / w))) * 4;
      if (p.c[q + 3] > 0) { for (let k = 0; k < 3; k++) out[o + k] = clamp8(p.c[q + k] / p.c[q + 3]); break; }
    }
  }
  return out;
}

