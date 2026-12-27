// Hillaire sky LUT chain (report 05, section 3). Transmittance and multiple scattering run once, sky view when the sun has moved.
import { StorageTexture, HalfFloatType, Vector3 } from 'three/webgpu';
import { Fn, wgsl, wgslFn, uniform, texture, globalId, textureStore } from 'three/tsl';
import { LIN, bare } from './tex.js';
export const atmCommon = wgsl(`
const RG=6360.0; const RT=6460.0; const APi=3.14159265;
fn a_ray()->vec3f{return vec3f(0.005802,0.013558,0.033100);}
fn a_oz()->vec3f{return vec3f(0.000650,0.001881,0.000085);}
fn a_dens(h:f32)->vec3f{return vec3f(exp(-h/8.0),exp(-h/1.2),clamp(1.0-abs(h-25.0)/15.0,0.0,1.0));}
fn a_ext(h:f32,mie:f32)->vec3f{let d=a_dens(h);return a_ray()*d.x+vec3f(0.00444*mie*d.y)+a_oz()*d.z;}
fn a_top(r:f32,mu:f32)->f32{return max(0.0,-r*mu+sqrt(max(0.0,r*r*(mu*mu-1.0)+RT*RT)));}
fn a_gnd(r:f32,mu:f32)->f32{let q=r*r*(mu*mu-1.0)+RG*RG; if(q<0.0||mu>=0.0){return -1.0;} return max(0.0,-r*mu-sqrt(q));}
fn a_tuv(r:f32,mu:f32)->vec2f{let H=sqrt(RT*RT-RG*RG);let rho=sqrt(max(0.0,r*r-RG*RG));let d=a_top(r,mu);let dn=RT-r;return clamp(vec2f((d-dn)/(rho+H-dn),rho/H),vec2f(0.002,0.008),vec2f(0.998,0.992));}
fn a_pr(c:f32)->f32{return 0.0596831*(1.0+c*c);}
fn a_pm(c:f32,g:f32)->f32{let k=0.1193662*(1.0-g*g)/(2.0+g*g);return k*(1.0+c*c)/pow(max(1e-4,1.0+g*g-2.0*g*c),1.5);}
fn a_s2u(u:f32,n:f32)->f32{return (u-0.5/n)*(n/(n-1.0));}
fn a_u2s(u:f32,n:f32)->f32{return (u+0.5/n)*(n/(n+1.0));}
`);
const fT = wgslFn(`fn atT(px:vec2f,mie:f32)->vec4f{let uv=(px+0.5)/vec2f(256.0,64.0);let H=sqrt(RT*RT-RG*RG);let rho=H*uv.y;let r=sqrt(rho*rho+RG*RG);let dn=RT-r;let d=dn+uv.x*(rho+H-dn);var mu=1.0;if(d>0.0){mu=clamp((H*H-rho*rho-d*d)/(2.0*r*d),-1.0,1.0);}
 let L=a_top(r,mu);var od=vec3f(0.0);let dt=L/40.0;for(var i=0;i<40;i++){let t=(f32(i)+0.5)*dt;let h=sqrt(r*r+t*t+2.0*r*mu*t)-RG;od+=a_ext(max(h,0.0),mie)*dt;}return vec4f(exp(-od),1.0);}`, [atmCommon]);
const fM = wgslFn(`fn atM(px:vec2f,tT:texture_2d<f32>,sT:sampler,mie:f32,alb:vec3f)->vec4f{let uv=(px+0.5)/32.0;let cs=clamp(a_s2u(uv.x,32.0),0.0,1.0)*2.0-1.0;let r=RG+clamp(a_s2u(uv.y,32.0)+0.0001,0.0,1.0)*(RT-RG-0.01);let sd=vec3f(sqrt(max(0.0,1.0-cs*cs)),cs,0.0);
 var Ls=vec3f(0.0);var fms=vec3f(0.0);
 for(var k=0;k<64;k++){let fk=f32(k);let th=6.2831853*fk*0.61803399;let y=1.0-2.0*(fk+0.5)/64.0;let s=sqrt(max(0.0,1.0-y*y));let d=vec3f(cos(th)*s,y,sin(th)*s);
  let tg=a_gnd(r,d.y);let L=select(a_top(r,d.y),tg,tg>0.0);let dt=L/20.0;var T=vec3f(1.0);
  for(var i=0;i<20;i++){let t=(f32(i)+0.3)*dt;let p=vec3f(0.0,r,0.0)+d*t;let pr=length(p);let h=max(0.0,pr-RG);let up=p/pr;let mu=dot(up,sd);let de=a_dens(h);let sR=a_ray()*de.x;let sMie=vec3f(0.003996*mie*de.y);let sc=sR+sMie;let ex=max(a_ext(h,mie),vec3f(1e-7));let st=exp(-ex*dt);
   let sh=select(1.0,0.0,a_gnd(pr,mu)>0.0);let Tsun=textureSampleLevel(tT,sT,a_tuv(pr,mu),0.0).rgb*sh;let S1=Tsun*sc*0.0795775;Ls+=T*(S1-S1*st)/ex;fms+=T*(sc-sc*st)/ex;T*=st;}
  if(tg>0.0){let p=vec3f(0.0,r,0.0)+d*tg;let mu=dot(normalize(p),sd);Ls+=T*textureSampleLevel(tT,sT,a_tuv(RG+0.001,mu),0.0).rgb*max(mu,0.0)*alb/APi;}}
 return vec4f((Ls/64.0)/(1.0-fms/64.0),1.0);}`, [atmCommon]);
const fS = wgslFn(`fn atS(px:vec2f,tT:texture_2d<f32>,tM:texture_2d<f32>,smp:sampler,mie:f32,g:f32,sunY:f32,hkm:f32,E:vec3f,ms:f32)->vec4f{var uv=(px+0.5)/vec2f(192.0,108.0);uv=clamp(vec2f(a_s2u(uv.x,192.0),a_s2u(uv.y,108.0)),vec2f(0.0),vec2f(1.0));
 let r=RG+max(hkm,0.002);let vh=sqrt(r*r-RG*RG);let beta=acos(vh/r);let zh=APi-beta;var cv=0.0;if(uv.y<0.5){let c=1.0-2.0*uv.y;cv=cos(zh*(1.0-c*c));}else{let c=uv.y*2.0-1.0;cv=cos(zh+beta*c*c);}
 let sv=sqrt(max(0.0,1.0-cv*cv));let cl=-(uv.x*uv.x*2.0-1.0);let d=vec3f(sv*cl,cv,sv*sqrt(max(0.0,1.0-cl*cl)));let sd=vec3f(sqrt(max(0.0,1.0-sunY*sunY)),sunY,0.0);
 let tg=a_gnd(r,d.y);let L=select(a_top(r,d.y),tg,tg>0.0);let c=dot(d,sd);let pR=a_pr(c);let pM=a_pm(c,g);var T=vec3f(1.0);var O=vec3f(0.0);
 for(var i=0;i<30;i++){let t0=f32(i)/30.0;let t1=f32(i+1)/30.0;let a=t0*t0*L;let dt=t1*t1*L-a;let t=a+dt*0.3;let p=vec3f(0.0,r,0.0)+d*t;let pr=length(p);let h=max(0.0,pr-RG);let mu=dot(p/pr,sd);let de=a_dens(h);let sR=a_ray()*de.x;let sMie=vec3f(0.003996*mie*de.y);let sc=sR+sMie;let ex=max(a_ext(h,mie),vec3f(1e-7));let st=exp(-ex*dt);
  let sh=select(1.0,0.0,a_gnd(pr,mu)>0.0);let Ts=textureSampleLevel(tT,smp,a_tuv(pr,mu),0.0).rgb*sh;let mv=textureSampleLevel(tM,smp,clamp(vec2f(a_u2s(mu*0.5+0.5,32.0),a_u2s(h/(RT-RG),32.0)),vec2f(0.016),vec2f(0.984)),0.0).rgb;let S1=E*(Ts*(sR*pR+sMie*pM)+mv*sc*ms);O+=T*(S1-S1*st)/ex;T*=st;}
 return vec4f(O,dot(T,vec3f(0.3333)));}`, [atmCommon]);
const lut = (w, h, name) => { const t = new StorageTexture(w, h); t.type = HalfFloatType; return bare(t, name); };
export function createAtmosphere() {
  const U = { mie: uniform(1), g: uniform(.8), sunY: uniform(.3), h: uniform(.3), E: uniform(new Vector3(10, 10, 10)), ms: uniform(1), alb: uniform(new Vector3(.3, .3, .3)) };
  const tT = lut(256, 64, 'sky.T'), tM = lut(32, 32, 'sky.M'), tS = lut(192, 108, 'sky.S'), px = globalId.xy.toVec2(), smp = LIN;
  const kT = Fn(() => { textureStore(tT, globalId.xy, fT({ px, mie: U.mie })).toWriteOnly(); })().compute([32, 8, 1], [8, 8]);
  const kM = Fn(() => { textureStore(tM, globalId.xy, fM({ px, tT: texture(tT), sT: smp(), mie: U.mie, alb: U.alb })).toWriteOnly(); })().compute([4, 4, 1], [8, 8]);
  const kS = Fn(() => { textureStore(tS, globalId.xy, fS({ px, tT: texture(tT), tM: texture(tM), smp: smp(), mie: U.mie, g: U.g, sunY: U.sunY, hkm: U.h, E: U.E, ms: U.ms })).toWriteOnly(); })().compute([24, 14, 1], [8, 8]);
  let last = 9, first = true;
  return { U, tT, tM, tS, update(renderer, sunY) {
    if (first) { renderer.compute(kT); renderer.compute(kM); first = false; }
    if (Math.abs(sunY - last) > 3.5e-4) { U.sunY.value = last = sunY; renderer.compute(kS); }
  } };
}
