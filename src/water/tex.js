// WebGPU allows 16 samplers per shader stage and three binds one per filtered texture. Water textures are therefore marked nearest (no sampler of their own)
// and read in WGSL through two shared ones: a repeating trilinear sampler for tiling maps and a clamped one for screen-sized pictures.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, ClampToEdgeWrapping } from 'three/webgpu';
import { sampler, texture, wgslFn } from 'three/tsl';
const host = (wrap, mip, name) => { const t = new DataTexture(new Uint8Array(4 * (mip ? 4 : 1)).fill(255), mip ? 2 : 1, mip ? 2 : 1); t.magFilter = LinearFilter; t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter; t.generateMipmaps = mip; if (mip) t.anisotropy = 4; t.wrapS = t.wrapT = wrap; t.name = name; t.needsUpdate = true; return t; };
const REP = host(RepeatWrapping, true, 'water.repeat'), CLA = host(ClampToEdgeWrapping, false, 'water.clamp');
const fA = wgslFn('fn wTap(t: texture_2d<f32>, s: sampler, uv: vec2f) -> vec4f { return textureSample(t, s, uv); }'), f0 = wgslFn('fn wTap0(t: texture_2d<f32>, s: sampler, uv: vec2f) -> vec4f { return textureSampleLevel(t, s, uv, 0.0); }');
export const bare = (t) => { t.minFilter = t.magFilter = NearestFilter; return t; };
/** { sample(uv) } with mips, { at(uv) } at the finest level (any stage) */
export const tiling = (tex) => { const t = tex.isNode ? tex : texture(tex); return { sample: (uv) => fA({ t, s: sampler(texture(REP)), uv }), at: (uv) => f0({ t, s: sampler(texture(REP)), uv }) }; };
export const picture = (tex) => { const t = tex.isNode ? tex : texture(tex); return { sample: (uv) => f0({ t, s: sampler(texture(CLA)), uv }) }; };
