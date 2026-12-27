// One 128^3 tiling noise for clouds, fog and mist, and one 1024^2 tiling 2D set for cloud shadows and high streaks.
import { Storage3DTexture, StorageTexture, RepeatWrapping, UnsignedByteType, RGBAFormat } from 'three/webgpu';
import { Fn, wgsl, wgslFn, globalId, textureStore, storageTexture3D, vec3 } from 'three/tsl';
import { LIN, bare } from './tex.js';
const lib = wgsl(`
fn n_h3(p:vec3f)->vec3f{var q=fract(p*vec3f(0.1031,0.1030,0.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yxx)*q.zyx);}
fn n_g(p:vec3f,per:f32)->f32{let i=floor(p);let f=fract(p);let u=f*f*f*(f*(f*6.0-15.0)+10.0);var r=0.0;for(var k=0;k<8;k++){let o=vec3f(f32(k&1),f32((k>>1)&1),f32(k>>2));let g=n_h3(((i+o)%per+per)%per+0.5)*2.0-1.0;let w=mix(1.0-u,u,o);r+=dot(g,f-o)*w.x*w.y*w.z;}return r;}
fn n_w(p:vec3f,per:f32)->f32{let i=floor(p);let f=fract(p);var d=1.0;for(var x=-1;x<=1;x++){for(var y=-1;y<=1;y++){for(var z=-1;z<=1;z++){let o=vec3f(f32(x),f32(y),f32(z));let h=n_h3(((i+o)%per+per)%per+7.5);let v=o+h-f;d=min(d,dot(v,v));}}}return 1.0-sqrt(d);}
fn n_g2(p:vec2f,per:vec2f,z:f32)->f32{let i=floor(p);let f=fract(p);let u=f*f*f*(f*(f*6.0-15.0)+10.0);var r=0.0;for(var k=0;k<4;k++){let o=vec2f(f32(k&1),f32(k>>1));let g=n_h3(vec3f(((i+o)%per+per)%per+0.5,z*7.31)).xy*2.0-1.0;let w=mix(1.0-u,u,o);r+=dot(g,f-o)*w.x*w.y;}return r*1.4;}
`);
const bakeN = wgslFn(`fn bakeN(px:vec3f)->vec4f{let p=(px+0.5)/128.0;let per=n_g(p*4.0,4.0)+0.5*n_g(p*8.0,8.0)+0.25*n_g(p*16.0,16.0);let w4=n_w(p*4.0,4.0)*0.625+n_w(p*8.0,8.0)*0.25+n_w(p*16.0,16.0)*0.125;let w8=n_w(p*8.0,8.0)*0.625+n_w(p*16.0,16.0)*0.25+n_w(p*32.0,32.0)*0.125;return vec4f(clamp(per*0.75+0.5,0.0,1.0),w4,w8,clamp(n_g(p*16.0,16.0)*0.9+0.5,0.0,1.0));}`, [lib]);
// R: cloud shadow field (0..1, about 25 % under cloud), G: long high streaks along x, B: soft fBm, A: fine fBm
const bake2 = wgslFn(`fn bake2(px:vec2f)->vec4f{let p=(px+0.5)/1024.0;
 let q=vec2f(n_g2(p*4.0,vec2f(4.0),1.0),n_g2(p*4.0,vec2f(4.0),2.0))*0.10;let a=p+q;
 let m=n_w(vec3f(a*5.0,0.5),5.0)*0.62+n_w(vec3f(a*11.0,1.5),11.0)*0.25+n_w(vec3f(a*23.0,2.5),23.0)*0.13;let l=n_g2(p*2.0,vec2f(2.0),3.0)*0.5+n_g2(p*4.0,vec2f(4.0),4.0)*0.3;
 let s=p+vec2f(n_g2(p*3.0,vec2f(3.0),5.0)*0.05,n_g2(p*3.0,vec2f(3.0),6.0)*0.06+n_g2(p*8.0,vec2f(8.0),7.0)*0.012);
 let st=n_g2(s*vec2f(2.0,9.0),vec2f(2.0,9.0),8.0)*0.6+n_g2(s*vec2f(5.0,27.0),vec2f(5.0,27.0),9.0)*0.34+n_g2(s*vec2f(14.0,64.0),vec2f(14.0,64.0),10.0)*0.18+n_g2(s*vec2f(48.0,150.0),vec2f(48.0,150.0),11.0)*0.10;
 let b=n_g2(p*4.0,vec2f(4.0),12.0)+0.5*n_g2(p*8.0,vec2f(8.0),13.0)+0.25*n_g2(p*16.0,vec2f(16.0),14.0)+0.12*n_g2(p*32.0,vec2f(32.0),15.0);
 let f=n_g2(p*32.0,vec2f(32.0),16.0)+0.5*n_g2(p*64.0,vec2f(64.0),17.0)+0.3*n_g2(p*128.0,vec2f(128.0),18.0);
 return vec4f(clamp(m+l,0.0,1.0),clamp(st*1.1+0.5,0.0,1.0),clamp(b*0.75+0.5,0.0,1.0),clamp(f*0.75+0.5,0.0,1.0));}`, [lib]);
export function createNoise(renderer) {
  const n3 = new Storage3DTexture(128, 128, 128); n3.format = RGBAFormat; n3.type = UnsignedByteType; n3.wrapS = n3.wrapT = n3.wrapR = RepeatWrapping; bare(n3, 'sky.noise3');
  const n2 = new StorageTexture(1024, 1024); n2.type = UnsignedByteType; n2.wrapS = n2.wrapT = RepeatWrapping; bare(n2, 'sky.noise2');
  renderer.compute(Fn(() => { textureStore(storageTexture3D(n3), globalId, bakeN({ px: vec3(globalId) })).toWriteOnly(); })().compute([32, 32, 32], [4, 4, 4]));
  renderer.compute(Fn(() => { textureStore(n2, globalId.xy, bake2({ px: globalId.xy.toVec2() })).toWriteOnly(); })().compute([128, 128, 1], [8, 8]));
  return { n3, n2, smp3: LIN };
}
