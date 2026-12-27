import { CompressedTexture, CompressedArrayTexture, RGBA_BPTC_Format, RED_GREEN_RGTC2_Format, UnsignedByteType, SRGBColorSpace, NoColorSpace, RepeatWrapping, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter } from 'three/webgpu';
import { asset } from './paths.js';
const FMT = { bc7: RGBA_BPTC_Format, bc5: RED_GREEN_RGTC2_Format }, dec = new TextDecoder();
async function buf(url) { const r = await fetch(asset(url)); if (!r.ok || (r.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error(`missing asset ${url} (${r.status})`); return r.arrayBuffer(); }
async function mwt(name) {
  const b = await buf(`/world/tex/${name}.mwt`), v = new DataView(b), n = v.getUint32(4, true), h = JSON.parse(dec.decode(new Uint8Array(b, 8, n)));
  return { ...h, mips: h.mips.map((m) => ({ width: m.w, height: m.h, data: new Uint8Array(b, 8 + n + m.off, m.len) })) };
}
const dress = (t, h, wrap) => { t.colorSpace = h.srgb ? SRGBColorSpace : NoColorSpace; t.wrapS = t.wrapT = wrap ? RepeatWrapping : ClampToEdgeWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 8; t.generateMipmaps = false; t.needsUpdate = true;
  t.onUpdate = () => { t.onUpdate = null; for (const m of t.mipmaps) m.data = null; };                    // it lives on the graphics card now: 200 MB less in memory
  return t; };
const cache = new Map(), once = (k, fn) => { if (!cache.has(k)) cache.set(k, fn()); return cache.get(k); };
export const assets = {
  tex: (name, { wrap = true } = {}) => once('t' + name + wrap, async () => { const h = await mwt(name); const t = dress(new CompressedTexture(h.mips, h.w, h.h, FMT[h.fmt], UnsignedByteType), h, wrap); t.name = name; return t; }),
  array: (names) => once('a' + names.join(), async () => {
    const hs = await Promise.all(names.map(mwt)), a = hs[0];
    for (const [i, h] of hs.entries()) if (h.w !== a.w || h.fmt !== a.fmt || h.mips.length !== a.mips.length) throw new Error(`array layer ${names[i]} does not match ${names[0]}`);
    const mips = a.mips.map((m, i) => { const len = m.data.byteLength, d = new Uint8Array(len * hs.length); hs.forEach((h, l) => d.set(h.mips[i].data, len * l)); return { width: m.width, height: m.height, data: d }; });
    const t = dress(new CompressedArrayTexture(mips, a.w, a.h, hs.length, FMT[a.fmt], UnsignedByteType), a, true); t.name = names[0] + '+' + (names.length - 1); return t;
  }),
  bin: (url) => once(url, () => buf(url).finally(() => cache.delete(url))),                             // shared while loading, then its reader owns it
  json: (url) => once(url, async () => JSON.parse(dec.decode(await buf(url)))),
};
