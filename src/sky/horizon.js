// Terrain-only horizon toward the fixed sun azimuth, 4 m texels over the whole torus. R: tangent of the skyline, G: distance to what
// makes it, B: height of the ground or of the water on it, A: skyline tangent with tree canopy.
// With the distance, the shadow of a mountain is right at any height above the ground: treetops and mist catch the sun before the grass does.
import { StorageTexture, HalfFloatType, RepeatWrapping } from 'three/webgpu';
import { Fn, wgslFn, texture, globalId, textureStore, uniform, float, max, mix, smoothstep, sqrt } from 'three/tsl';
import { u } from '../core/uniforms.js'; import { L } from '../core/config.js'; import { tap2, bare } from './tex.js';
const N = 1024;
const march = wgslFn(`fn hz_bake(px:vec2f,tG:texture_2d<f32>,tC:texture_2d<f32>,tW:texture_2d<f32>,sd:vec2f)->vec4f{let p=(px+0.5)*4.0;let n=vec2i(textureDimensions(tG));let k=f32(n.x)/4096.0;let h0=textureLoad(tG,vec2i(p*k)%n,0).r;var m=-1.0;var dd=1.0;var t=18.0;
 for(var i=0;i<64;i++){let q=p+sd*t;let w=q-4096.0*floor(q/4096.0);let h=textureLoad(tG,vec2i(w*k)%n,0).r;let e=(h-h0-0.4)/t;if(e>m){m=e;dd=t;}t=t*1.068+1.0;}let nc=textureDimensions(tC);let cn=textureLoad(tC,vec2i(p*f32(nc.x)/4096.0)%vec2i(nc),0).b*0.7853982;let wn=textureDimensions(tW);let deep=max(textureLoad(tW,vec2i(p*f32(wn.x)/4096.0)%vec2i(wn),0).r,0.0);return vec4f(m,dd,h0+deep,tan(cn));}`);
export function createHorizon(ctx) {
  const { maps, renderer } = ctx; if (!maps?.height || !maps.geo || !maps.hydro) return null;
  const t = new StorageTexture(N, N); t.type = HalfFloatType; t.wrapS = t.wrapT = RepeatWrapping; bare(t, 'sky.horizon');
  const a = 290 * Math.PI / 180, sd = uniform(ctx.u.sunDir.value.clone().set(Math.sin(a), -Math.cos(a), 0));
  renderer.compute(Fn(() => { textureStore(t, globalId.xy, march({ px: globalId.xy.toVec2(), tG: texture(maps.height), tC: texture(maps.geo), tW: texture(maps.hydro), sd: sd.xy })).toWriteOnly(); })().compute([N / 8, N / 8, 1], [8, 8]));
  // near: the real shadow maps handle trees, this adds the mountains. far (150 m +): the baked skyline that also knows the forests.
  const sunOverTerrain = (p, dist) => { const h = tap2(t, p.xz.div(L).add(.5)).toVar(), up = max(p.y.sub(h.b), 0), s = u.sunDir.y.div(sqrt(max(float(1).sub(u.sunDir.y.mul(u.sunDir.y)), .02))).toVar();
    return smoothstep(-.012, .030, s.sub(h.r.sub(up.div(max(h.g, 20))))).mul(mix(1, smoothstep(-.05, .06, s.sub(h.a.sub(up.div(40)))), smoothstep(150, 200, dist).mul(.8))); };
  return { map: t, sunOverTerrain };
}
