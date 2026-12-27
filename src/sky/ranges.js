// Distant mountain ranges, baked once: a camera-centred polar height field (five eroded ridge rings, tallest to the north, open to the
// west where the sun sits) and a first-hit panorama of it. Nobody ever reaches them, so the panorama never needs a new bake.
import { StorageTexture, HalfFloatType, RepeatWrapping } from 'three/webgpu';
import { Fn, wgsl, wgslFn, texture, globalId, textureStore } from 'three/tsl';
import { bare } from './tex.js';
export const RW = 4096, RH = 512, EYE0 = 100;
const lib = wgsl(`
const PNA:f32=4096.0;const PNR:f32=384.0;const PR0:f32=1.7;const PRL:f32=2.2407;const TLO:f32=-0.10;const THI:f32=0.20;
fn r_h(p:vec2f)->vec2f{var q=fract(vec3f(p.xyx)*vec3f(0.1031,0.1030,0.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy)*2.0-1.0;}
fn r_n(p:vec2f)->vec3f{let i=floor(p);let f=fract(p);let u=f*f*f*(f*(f*6.0-15.0)+10.0);let du=30.0*f*f*(f*(f-2.0)+1.0);
 let ga=r_h(i);let gb=r_h(i+vec2f(1.0,0.0));let gc=r_h(i+vec2f(0.0,1.0));let gd=r_h(i+vec2f(1.0,1.0));let va=dot(ga,f);let vb=dot(gb,f-vec2f(1.0,0.0));let vc=dot(gc,f-vec2f(0.0,1.0));let vd=dot(gd,f-vec2f(1.0,1.0));
 return vec3f(va+u.x*(vb-va)+u.y*(vc-va)+u.x*u.y*(va-vb-vc+vd),ga+u.x*(gb-ga)+u.y*(gc-ga)+u.x*u.y*(ga-gb-gc+gd)+du*(u.yx*(va-vb-vc+vd)+vec2f(vb,vc)-va));}
fn r_ridge(p0:vec2f,oct:i32)->f32{var p=p0+r_n(p0*0.45+7.7).yz*0.14;var a=0.0;var b=0.52;var d=vec2f(0.0);var w=1.0;
 for(var i=0;i<oct;i++){let n=r_n(p);let sa=sqrt(n.x*n.x+0.0035);let s=n.x/sa;let v=max(1.0-sa*1.75,0.0);d+=-s*n.yz*b*1.3;a+=b*v*v*w/(1.0+0.9*dot(d,d));w=clamp(v*1.25,0.22,1.0);b*=0.43;p=mat2x2f(1.6,1.2,-1.2,1.6)*p+3.1;}return a;}
fn r_g(r:f32,c:f32,w:f32)->f32{let x=(r-c)/w;return exp(-x*x);}
fn r_height(az:f32,r:f32)->f32{let dir=vec2f(sin(az),-cos(az));let p=dir*r;let north=smoothstep(-0.25,0.92,cos(az+0.10));let west=smoothstep(0.55,0.97,cos(az-5.03));let ea=smoothstep(0.2,1.0,cos(az-1.75));
 let k=(1.0-0.82*west);let w=r_n(dir*2.3+11.0).x;let w2=r_n(dir*4.1+31.0).x;var h=10.0+34.0*r_ridge(p*0.55+3.0,5);
 let f1=r_ridge(p*0.62+vec2f(17.0,3.0),9);h=max(h,(70.0+210.0*north+110.0*ea)*k*r_g(r,2.75+0.35*w,0.50)*(0.25+1.15*f1));
 let f2=r_ridge(p*0.50+vec2f(5.0,41.0),9);h=max(h,(110.0+430.0*north+120.0*ea)*k*r_g(r,4.3+0.5*w2,0.85)*(0.22+1.18*f2));
 let f3=r_ridge(p*0.34+vec2f(53.0,9.0),9);h=max(h,(150.0+800.0*north+150.0*ea)*k*r_g(r,7.0-0.7*w,1.35)*(0.20+1.2*f3));
 let f4=r_ridge(p*0.23+vec2f(23.0,71.0),9);h=max(h,(230.0+1480.0*north+120.0*ea)*(1.0-0.7*west)*r_g(r,11.0+0.9*w2,1.9)*(0.18+1.22*f4));
 let f5=r_ridge(p*0.17+vec2f(83.0,29.0),9);h=max(h,(300.0+2050.0*north)*(1.0-0.6*west)*r_g(r,14.8,1.7)*(0.2+1.15*f5));return h;}
fn r_rad(j:f32)->f32{return PR0*exp(j/PNR*PRL);}
`);
const polar = wgslFn(`fn r_polar(px:vec2f)->vec4f{let az=(px.x+0.5)/PNA*6.2831853;let r=r_rad(px.y);let h=r_height(az,r);let e=0.004+r*0.0016;let hr=r_height(az,r+e);let ha=r_height(az+e/r,r);
 let sr=(hr-h)/(e*1000.0);let sa=(ha-h)/(e*1000.0);let o=vec2f(sin(az),-cos(az));let t=vec2f(cos(az),sin(az));let g=o*sr+t*sa;let n=normalize(vec3f(-g.x,1.0,-g.y));let s=vec2f(-0.9396926,-0.3420201);return vec4f(h,dot(n.xz,s),n.y,0.0);}`, [lib]);
// B: tangent of the elevation at which the sun clears the terrain in front of it
const horizon = wgslFn(`fn r_hor(px:vec2f,tP:texture_2d<f32>)->vec4f{let c=textureLoad(tP,vec2i(px),0);let az=(px.x+0.5)/PNA*6.2831853;let r=r_rad(px.y);let o=vec2f(sin(az),-cos(az))*r;let s=vec2f(-0.9396926,-0.3420201);var m=-1.0;var t=0.05;
 for(var i=0;i<22;i++){let q=o+s*t;let rr=length(q);var a=atan2(q.x,-q.y);if(a<0.0){a+=6.2831853;}let j=log(rr/PR0)/PRL*PNR;if(j>=0.0&&j<PNR-1.0){let h=textureLoad(tP,vec2i(i32(a/6.2831853*PNA)%i32(PNA),i32(j)),0).r;m=max(m,(h-c.r)/(t*1000.0));}t*=1.22;}return vec4f(c.r,c.g,m,c.b);}`, [lib]);
// first hit. R km, G n.sunAz, B horizon tangent, A coverage
const pano = wgslFn(`fn r_pano(px:vec2f,tH:texture_2d<f32>)->vec4f{let te=mix(TLO,THI,(px.y+0.5)/512.0);let x=i32(px.x);var pe=-9.0;var ph=vec4f(0.0);var best=-9.0;
 for(var j=0;j<i32(PNR);j++){let r=r_rad(f32(j));let c=textureLoad(tH,vec2i(x,j),0);let e=(c.r-100.0)/(r*1000.0)-r*0.0000785;
  if(e>=te&&j>0){let f=clamp((te-pe)/max(e-pe,1e-6),0.0,1.0);let q=mix(ph,c,f);return vec4f(mix(r_rad(f32(j)-1.0),r,f),q.g,q.b,1.0);}best=max(best,e);pe=e;ph=c;}
 return vec4f(15.0,0.0,0.0,clamp((best-te)/((THI-TLO)/512.0)+1.0,0.0,1.0));}`, [lib]);
export function createRanges(renderer) {
  const make = (w, h, n) => { const t = new StorageTexture(w, h); t.type = HalfFloatType; t.wrapS = RepeatWrapping; return bare(t, n); };
  const a = make(4096, 384, 'sky.polar'), b = make(4096, 384, 'sky.polar2'), map = make(RW, RH, 'sky.ranges'), px = globalId.xy.toVec2();
  renderer.compute(Fn(() => { textureStore(a, globalId.xy, polar({ px })).toWriteOnly(); })().compute([512, 48, 1], [8, 8]));
  renderer.compute(Fn(() => { textureStore(b, globalId.xy, horizon({ px, tP: texture(a) })).toWriteOnly(); })().compute([512, 48, 1], [8, 8]));
  renderer.compute(Fn(() => { textureStore(map, globalId.xy, pano({ px, tH: texture(b) })).toWriteOnly(); })().compute([512, 64, 1], [8, 8]));
  return { map, free() { a.dispose(); b.dispose(); } };
}
