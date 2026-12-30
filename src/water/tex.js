// WebGPU allows 16 samplers per shader stage and three binds one per filtered texture. Water textures are therefore marked nearest (no sampler of their own)
// and read in WGSL through a shared one that repeats. Only screen-sized pictures bring their own, because they are clamped.
// Some computers ( Linux ) also allow no more than 16 textures per stage, and a shared sampler costs the texture it belongs to: so it belongs to one
// that is read anyway. Test: node tools/render/limits.mjs
import { DataArrayTexture, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, ClampToEdgeWrapping } from 'three/webgpu';
import { int, sampler, texture, wgslFn } from 'three/tsl'; import { LIN } from '../sky/tex.js';
const smooth = (t, name) => { t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.wrapS = t.wrapT = RepeatWrapping; t.name = name; t.needsUpdate = true; return t; };
const REP = smooth(new DataTexture(new Uint8Array(16).fill(255), 2, 2), 'water.repeat');
const fA = wgslFn('fn wTap(t: texture_2d<f32>, s: sampler, uv: vec2f) -> vec4f { return textureSample(t, s, uv); }'), f0 = wgslFn('fn wTap0(t: texture_2d<f32>, s: sampler, uv: vec2f) -> vec4f { return textureSampleLevel(t, s, uv, 0.0); }');
export const bare = (t) => { t.minFilter = t.magFilter = NearestFilter; return t; };
/** { sample(uv) } with mips, { at(uv) } at the finest level (any stage). by: a map from layers() in the same shader that lends its sampler */
export const tiling = (tex, by = null) => { const t = tex.isNode ? tex : texture(tex); return { sample: (uv) => fA({ t, s: sampler(by?.T ?? texture(REP)), uv }), at: (uv) => f0({ t, s: LIN(), uv }) }; };
/** The same for several tiling maps that are read together: layers of one texture. A map of half the size lies there two by two. */
const fL = wgslFn('fn wTapL(t: texture_2d_array<f32>, s: sampler, uv: vec2f, l: i32) -> vec4f { return textureSample(t, s, uv, l); }'), fL0 = wgslFn('fn wTapL0(t: texture_2d_array<f32>, s: sampler, uv: vec2f, l: i32) -> vec4f { return textureSampleLevel(t, s, uv, l, 0.0); }');
export const layers = (maps, name) => {
  const n = Math.max(...maps.map((m) => m.image.width)), d = new Uint16Array(n * n * 4 * maps.length);
  maps.forEach((m, l) => { const w = m.image.width, a = m.image.data; for (let j = 0; j < n; j++) for (let i = 0; i < n; i += w) d.set(a.subarray((j % w) * w * 4, (j % w + 1) * w * 4), ((l * n + j) * n + i) * 4); });
  const t = new DataArrayTexture(d, n, n, maps.length); t.type = HalfFloatType; smooth(t, name); const T = texture(t);
  return maps.map((m, l) => { const k = m.image.width / n, at = (uv) => (k === 1 ? uv : uv.mul(k)); return { T, sample: (uv) => fL({ t: T, s: sampler(T), uv: at(uv), l: int(l) }), at: (uv) => fL0({ t: T, s: sampler(T), uv: at(uv), l: int(l) }) }; });
};
export const picture = (tex) => { const t = tex.isNode ? tex : texture(tex), v = t.value; v.minFilter = v.magFilter = LinearFilter; v.wrapS = v.wrapT = ClampToEdgeWrapping; return { sample: (uv) => f0({ t, s: sampler(t), uv }) }; };
