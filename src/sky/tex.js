// WebGPU allows 16 samplers per shader stage and three binds one per linear texture. So every sky texture is marked nearest (no sampler
// of its own) and is read in WGSL through one linear, repeating sampler. A material pays one sampler for sky, fog, clouds and shadow.
// It also allows only 16 textures per stage on some computers ( Linux ), and three binds the texture a sampler belongs to. So the sampler is that of
// noise2, which every lit material reads anyway. Test: node tools/render/limits.mjs
import { DataTexture, HalfFloatType, LinearFilter, NearestFilter, RepeatWrapping, StorageTexture } from 'three/webgpu';
import { sampler, texture, texture3D, wgslFn } from 'three/tsl';
const lin = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); lin.minFilter = lin.magFilter = LinearFilter; lin.wrapS = lin.wrapT = lin.wrapR = RepeatWrapping; lin.name = 'sky.linear'; lin.needsUpdate = true;
let host = lin;                                                            // until the noise exists, and in the labs without a sky
export const hostSampler = (t) => { t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.generateMipmaps = false; host = t; };
export const LIN = () => sampler(texture(host));
export const bare = (t, name) => { t.minFilter = t.magFilter = NearestFilter; t.generateMipmaps = false; if (name) t.name = name; return t; };
const f2 = wgslFn('fn sky_tap2(t:texture_2d<f32>,s:sampler,uv:vec2f)->vec4f{return textureSampleLevel(t,s,uv,0.0);}');
const f3 = wgslFn('fn sky_tap3(t:texture_3d<f32>,s:sampler,uv:vec3f)->vec4f{return textureSampleLevel(t,s,uv,0.0);}');
// Both cloud maps and the far ranges lie in one picture, one above the other, read texel for texel as if they were three
export const PANO = { w: 4096, h: 2560, cloud: 1024, ranges: 2048 };
export const panorama = () => { const t = new StorageTexture(PANO.w, PANO.h); t.type = HalfFloatType; t.wrapS = RepeatWrapping; return bare(t, 'sky.panorama'); };
export const tap2 = (t, uv) => f2({ t: texture(t), s: LIN(), uv });
export const tap3 = (t, uv) => f3({ t: texture3D(t), s: LIN(), uv });
