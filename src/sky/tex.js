// WebGPU allows 16 samplers per shader stage and three binds one per linear texture. So every sky texture is marked nearest (no sampler
// of its own) and is read in WGSL through this one linear, repeating sampler. A material pays one sampler for sky, fog, clouds and shadow.
import { DataTexture, LinearFilter, NearestFilter, RepeatWrapping } from 'three/webgpu';
import { sampler, texture, texture3D, wgslFn } from 'three/tsl';
const lin = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); lin.minFilter = lin.magFilter = LinearFilter; lin.wrapS = lin.wrapT = lin.wrapR = RepeatWrapping; lin.name = 'sky.linear'; lin.needsUpdate = true;
export const LIN = () => sampler(texture(lin));
export const bare = (t, name) => { t.minFilter = t.magFilter = NearestFilter; t.generateMipmaps = false; if (name) t.name = name; return t; };
const f2 = wgslFn('fn sky_tap2(t:texture_2d<f32>,s:sampler,uv:vec2f)->vec4f{return textureSampleLevel(t,s,uv,0.0);}');
const f3 = wgslFn('fn sky_tap3(t:texture_3d<f32>,s:sampler,uv:vec3f)->vec4f{return textureSampleLevel(t,s,uv,0.0);}');
export const tap2 = (t, uv) => f2({ t: texture(t), s: LIN(), uv });
export const tap3 = (t, uv) => f3({ t: texture3D(t), s: LIN(), uv });
