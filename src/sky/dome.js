// Everything behind the last hill: sky gradient over the Hillaire LUT, high streaks, cumulus, distant ranges with valley mist, sun disc.
import { Mesh, SphereGeometry, MeshBasicNodeMaterial, BackSide } from 'three/webgpu';
import { Fn, wgsl, wgslFn, texture, positionWorld, screenUV, vec4, normalize, mrt, float, max } from 'three/tsl';
import { atmCommon } from './atmosphere.js';
import { u } from '../core/uniforms.js'; import { LIN, PANO } from './tex.js';
const lib = wgsl(`
// k 0, 1: the cloud maps, 2: the ranges ( half as high ). v never comes nearer than half a texel to the edge of its part, so they do not bleed
fn s_pan(t:texture_2d<f32>,s:sampler,uv:vec2f,k:f32)->vec4f{let h=select(1024.0,512.0,k>1.5);return textureSampleLevel(t,s,vec2f(uv.x,(k*1024.0+uv.y*h)/${PANO.h}.0),0.0);}
fn s_uv(d:vec3f,H:f32,doff:vec2f)->vec2f{let R=6360.0;let b=R*d.y;let t=-b+sqrt(b*b+2.0*R*H);var p=d*t;p=vec3f(p.x+doff.x,p.y,p.z+doff.y);let q=normalize(p);return vec2f(atan2(q.x,-q.z)/6.2831853,clamp(sqrt(asin(clamp(q.y,0.0,1.0))/1.5707963),0.0006,0.9994));}
`);
const skyBase = wgslFn(`fn skyBase(d:vec3f,tS:texture_2d<f32>,smp:sampler,sd:vec3f,top:vec3f,hor:vec3f,art:f32,gain:f32,pw:f32,halo:f32)->vec3f{
 let r=RG+0.3;let vh=sqrt(r*r-RG*RG);let beta=acos(vh/r);let zh=APi-beta;let a=acos(clamp(max(d.y,0.004),-1.0,1.0));var v=0.0;
 if(a<zh){v=(1.0-sqrt(max(0.0,1.0-a/zh)))*0.5;}else{v=sqrt((a-zh)/beta)*0.5+0.5;}
 let h=normalize(d.xz+vec2f(1e-5,0.0));let s=normalize(sd.xz+vec2f(1e-5,0.0));let uu=sqrt(clamp(0.5-0.5*dot(h,s),0.0,1.0));
 let L=textureSampleLevel(tS,smp,vec2f(a_u2s(uu,192.0),a_u2s(v,108.0)),0.0).rgb*gain;let c=max(dot(d,sd),0.0);
 let gr=mix(hor,top,pow(clamp(d.y,0.0,1.0),pw))*(1.0+halo*(0.6*pow(c,24.0)+0.35*pow(c,4.0)));return mix(L,gr,art);}`, [atmCommon]);
const skyFull = wgslFn(`fn skyFull(base:vec3f,d:vec3f,tP:texture_2d<f32>,sN:sampler,oA:vec2f,oB:vec2f,fade:f32,lay:f32,t2:texture_2d<f32>,sd:vec3f,hor:vec3f,cl:vec3f,cs:vec3f,streak:f32,drift:vec2f,air:vec3f,airD:f32,range:f32,rock:vec3f,snow:f32,sunE:vec3f,amb:vec3f,sea:f32,eyeY:f32,halo:f32,disc:f32)->vec3f{
 var o=base;let up=max(d.y,0.0);let c=dot(d,sd);var clear=1.0;
 if(d.y>0.0){
  if(streak>0.001){let R=6360.0;let H=7.5;let b=R*d.y;let t=-b+sqrt(b*b+2.0*R*H);let p=d.xz*t+drift*1.6;let q=vec2f(p.x*0.88-p.y*0.47,p.x*0.47+p.y*0.88)/46.0;let n=textureSampleLevel(t2,sN,q,0.0);let m=textureSampleLevel(t2,sN,q*0.37+0.31,0.0).b;let n2=textureSampleLevel(t2,sN,q*vec2f(2.6,3.1)+0.17,0.0).g;
   let a=clamp(smoothstep(0.50,0.86,n.g*0.72+n2*0.28+(m-0.5)*0.75)*streak*smoothstep(0.015,0.13,d.y),0.0,1.0);let g=0.55+0.9*pow(max(c,0.0),6.0);o=mix(o,cl*g+cs*0.25,a*0.75);clear*=1.0-a*0.5;}
  var k=vec4f(0.0,0.0,1.0,1.0);if(fade<=0.0){k=s_pan(tP,sN,s_uv(d,lay,oA),0.0);}else if(fade>=1.0){k=s_pan(tP,sN,s_uv(d,lay,oB),1.0);}else{k=mix(s_pan(tP,sN,s_uv(d,lay,oA),0.0),s_pan(tP,sN,s_uv(d,lay,oB),1.0),fade);}
  let cloud=cl*k.r*0.62+cs*k.g*1.05;let hz=mix(vec3f(1.0),k.bbb,0.85);o=o*k.a+mix(hor*(1.0+0.35*pow(max(c,0.0),4.0))*(1.0-k.a),cloud,hz);clear*=k.a*k.a;}
 // glare round the sun, so it burns through haze and never looks like a moon
 let cp=max(c,0.0);o+=sunE*halo*(0.055*pow(cp,90.0)+0.16*pow(cp,900.0)+0.8*pow(cp,9000.0))*mix(0.25,1.0,clear)*smoothstep(-0.02,0.06,sd.y);
 let ca=sqrt(max(0.0,2.0*(1.0-c)));let lim=1.0-pow(clamp(ca/0.0065,0.0,1.0),2.0);
 var m=0.0;let te=d.y/max(length(d.xz),1e-4);if(te<0.20){let az=atan2(d.x,-d.z)/6.2831853;var D=7.0;var s=vec4f(0.0);let ey=(eyeY-100.0)*0.001;let ds=array<vec2f,5>(vec2f(2.6,3.5),vec2f(4.2,5.6),vec2f(6.9,9.0),vec2f(11.0,13.0),vec2f(14.6,99.0));
  for(var i=0;i<5;i++){s=s_pan(tP,sN,vec2f(az,clamp((te+ey/ds[i].x+0.10)/0.30,0.002,0.998)),2.0);if(s.a>0.3&&s.r<ds[i].y){break;}}
  if(s.a>0.0){D=clamp(s.r,1.8,16.0);}
  if(s.a>0.0){m=s.a;let y=eyeY+D*1000.0*te+D*D*0.0785*1000.0*0.001;let ce=sqrt(max(0.0,1.0-sd.y*sd.y));let ny=sqrt(max(0.05,1.0-s.g*s.g))*0.86;let nl=max(s.g*ce+ny*sd.y,0.0);let vis=smoothstep(-0.03,0.05,sd.y/max(ce,0.05)-s.b);
   let tx=textureSampleLevel(t2,sN,vec2f(az*150.0,y*0.0021),0.0);let sn=snow*smoothstep(900.0,1500.0,y+(tx.b-0.5)*900.0)*smoothstep(0.62,0.80,ny+(tx.a-0.5)*0.3);
   let alb=mix(rock*(0.55+0.9*tx.a),vec3f(0.75,0.78,0.82),sn);var col=alb*0.3183*(sunE*nl*vis*1.15+amb*(0.6+0.4*ny));
   let T=exp(-D*1000.0*airD*range);let glow=1.0+0.35*pow(max(c,0.0),4.0)+0.6*pow(max(c,0.0),24.0);let hz=mix(air*glow,hor*glow,smoothstep(3.0,16.0,D)*0.75);
   let n=textureSampleLevel(t2,sN,vec2f(az*22.0+D*0.13,D*0.21),0.0);let mist=(1.0-exp(-D*0.16))*exp(-max(y-10.0-60.0*(n.b-0.3),0.0)/(55.0+D*9.0));col=mix(hz,col,T*(1.0-0.85*mist));
   if(sea>0.0){let low=exp(-max(y-150.0,0.0)/(60.0+D*16.0))*(1.0-exp(-max(D-2.0,0.0)*0.30));col=mix(col,mix(hz,cs*0.55+cl*0.30,0.6),low*0.62*sea);}
   o=mix(o,col,m);}}
 return o+disc*sunE*(1.0-m)*clear*smoothstep(0.0,0.35,lim)*300.0;}`, [lib]);

export function createDome({ atm, clouds, pano, noise, air, S }) {
  const T = (t) => texture(t), smp = LIN;
  /** Sky radiance toward a world direction (clouds and ranges included). For water reflections call with disc 0. */
  const skyAt = (dir, { disc = 0 } = {}) => { const d = normalize(dir).toVar(), base = skyBase({ d, tS: T(atm.tS), smp: smp(atm.tS), sd: u.sunDir, top: S.top, hor: S.hor, art: S.art, gain: S.lut, pw: S.pw, halo: S.halo });
    return skyFull({ base, d, tP: T(pano), sN: smp(), oA: S.offA, oB: S.offB, fade: clouds.fade, lay: clouds.layer, t2: T(noise.n2), sd: u.sunDir, hor: S.hor, cl: S.cloudL, cs: S.cloudS, streak: S.streak, drift: S.drift, air: S.air, airD: S.airD, range: S.range, rock: S.rock, snow: S.snow, sunE: u.sunColor, amb: u.skyAmbient, sea: S.sea, eyeY: u.eye.y, halo: S.halo, disc: float(disc) }); };
  const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
  m.outputNode = Fn(() => { const q = air.skyFog(screenUV).toVar(); return vec4(skyAt(positionWorld.sub(u.eye), { disc: 1 }).mul(q.a).add(q.rgb), 1); })();
  m.mrtNode = mrt({ normal: vec4(.5, .5, 1, 0) });
  const mesh = new Mesh(new SphereGeometry(9000, 48, 24), m); mesh.frustumCulled = false; mesh.renderOrder = 1000; mesh.name = 'Sky';
  return { mesh, skyAt };
}
