// Sea of clouds: a tiling height and light bake, relief-marched as one soft surface with real depth, so ridges and trees cut into it.
import { StorageTexture, HalfFloatType, RepeatWrapping, Mesh, SphereGeometry, MeshBasicNodeMaterial, BackSide, Vector2 } from 'three/webgpu';
import { Fn, wgsl, wgslFn, uniform, texture, texture3D, globalId, textureStore, positionWorld, screenUV, vec4, float, mrt, normalize, property, cameraProjectionMatrix, cameraViewMatrix, min } from 'three/tsl';
import { u } from '../core/uniforms.js'; import { LIN, bare } from './tex.js';
export const TILE = 2400, BOT = 40;                                      // slab from top - 130 to top
const N = 1024;
const seaH = wgslFn(`fn seaH(px:vec2f,tN:texture_3d<f32>,sN:sampler)->vec4f{let u=(px+0.5)/1024.0;let w=textureSampleLevel(tN,sN,vec3f(u.x,0.62,u.y),0.0).rg-0.5;let q=u+w*0.05;
 let a=textureSampleLevel(tN,sN,vec3f(q.x,0.13,q.y),0.0);let b=textureSampleLevel(tN,sN,vec3f(q.x*2.0,0.37,q.y*2.0),0.0);let c=textureSampleLevel(tN,sN,vec3f(q.x*4.0,0.11,q.y*4.0),0.0);let e=textureSampleLevel(tN,sN,vec3f(q.x*10.0,0.71,q.y*10.0),0.0);let f=textureSampleLevel(tN,sN,vec3f(q.x*24.0,0.23,q.y*24.0),0.0);
 let big=smoothstep(0.30,0.78,a.r*0.50+a.g*0.25+b.g*0.40);let puff=smoothstep(0.16,0.92,b.b*0.35+c.g*0.70);let mid=smoothstep(0.15,0.85,c.b*0.45+e.g*0.55);let fine=clamp((f.g-0.2)*1.5,0.0,1.0);
 let H=0.05+0.34*big+puff*(0.14+0.30*big)+mid*(0.05+0.13*puff)+fine*0.045*(0.3+puff);return vec4f(clamp(H,0.0,1.0),0.0,0.0,1.0);}`);
// R height, G sun visibility x wrapped lambert, B ambient access, A soft sun
const seaL = wgslFn(`fn seaL(px:vec2f,tH:texture_2d<f32>,sH:sampler,sd:vec3f,thick:f32,tile:f32)->vec4f{let u=(px+0.5)/1024.0;let H=textureSampleLevel(tH,sH,u,0.0).r;var od=0.0;var s=3.0;var t=0.0;let sl=normalize(vec3f(sd.x,max(sd.y,0.2),sd.z));for(var i=0;i<14;i++){t+=s;let h=textureSampleLevel(tH,sH,u+sl.xz*t/tile,0.0).r;od+=clamp((h-H)*thick-sl.y*t,0.0,30.0)/30.0*s;s*=1.3;}
 var m=0.0;for(var k=0;k<16;k++){let a=f32(k)*2.39996;let r=5.0+f32(k)*6.0;m+=textureSampleLevel(tH,sH,u+vec2f(cos(a),sin(a))*r/tile,0.0).r;}m/=16.0;
 let e=2.0/1024.0;let gx=textureSampleLevel(tH,sH,u+vec2f(e,0.0),0.0).r-textureSampleLevel(tH,sH,u-vec2f(e,0.0),0.0).r;let gz=textureSampleLevel(tH,sH,u+vec2f(0.0,e),0.0).r-textureSampleLevel(tH,sH,u-vec2f(0.0,e),0.0).r;let n=normalize(vec3f(-gx*thick/(2.0*e*tile),1.0,-gz*thick/(2.0*e*tile)));let wrap=clamp(dot(n,sl)*0.75+0.25,0.0,1.0);
 return vec4f(H,exp(-od*0.05)*wrap,clamp(0.58+(H-m)*4.2,0.10,1.0),exp(-od*0.012));}`);
const HEAPS = 170;                                                        // m, height of the far heaps
const lib = wgsl(`
const HEAP:f32=${HEAPS}.0;
// x: height over the floor of the slab in m, y sun, z sky, w soft sun. Near: rolling fog tops. From 1.2 km on, large heaps rise behind them and stand up against the far ranges.
fn z_m(p:vec2f,t:f32,o1:vec2f,o2:vec2f,tH:texture_2d<f32>,sH:sampler)->vec4f{let a=textureSampleLevel(tH,sH,(p+o1)/2400.0,0.0);let b=textureSampleLevel(tH,sH,(vec2f(p.y,-p.x)*0.83+o2)/2400.0+0.37,0.0);let k=smoothstep(-0.10,0.10,b.r*0.96-a.r);var m=mix(a,b,k);m.x*=150.0;
 let far=smoothstep(1200.0,4200.0,t);if(far>0.0){let c=textureSampleLevel(tH,sH,(p*0.94+vec2f(p.y,-p.x)*0.34+o1)/9000.0+0.21,0.0);let x=clamp((c.r-0.14)/0.60,0.0,1.0);let up=far*x*(2.0-x)*HEAP;let h=up+m.x*mix(1.0,0.55,far);m=vec4f(h,mix(m.yzw,m.yzw*0.35+c.yzw*0.75,far*0.85));}return m;}
`);
const args = 'cp:vec3f,wp:vec3f,y1:f32,zr:f32,o1:vec2f,o2:vec2f,tH:texture_2d<f32>,sH:sampler,sd:vec3f';
export const march = (maps) => wgslFn(`fn cloudSea(${args}${maps ? ',tG:texture_2d<f32>' : ''})->vec4f{
 let d=normalize(wp-cp);let y0=y1-150.0;let yT=y1+${(HEAPS * 1.05).toFixed(1)};var a=0.0;var b=13000.0;if(abs(d.y)<1e-4){if(cp.y>yT){return vec4f(0.0);}}else{let t0=(y0-cp.y)/d.y;let t1=(yT-cp.y)/d.y;a=max(0.0,min(t0,t1));b=min(b,max(t0,t1));}if(d.y>0.0&&cp.y>y1){a=max(a,1200.0);}if(b<=a){return vec4f(0.0);}
 var T=1.0;var L=vec2f(0.0);var dw=0.0;let c=dot(d,sd);let ph=mix(0.8,min(3.0,0.64/pow(1.36-1.2*c,1.5)),0.4);let iy=1.0/max(abs(d.y),0.03);var t=a+1.0;
 for(var i=0;i<56;i++){if(t>=b){break;}let p=cp+d*t;let m=z_m(p.xz,t,o1,o2,tH,sH);let south=smoothstep(-120.0,120.0,p.z-zr);let top=y0+mix(m.x,min(m.x,100.0),south)-south*90.0;let gap=p.y-top;let soft=5.0+t*0.010;var dt=clamp(gap*0.62*iy,max(2.5+t*0.006,soft*0.16*iy),90.0+t*0.16);dt=min(dt,b-t+0.01);
  var D=clamp((soft*0.5-gap)/soft,0.0,1.0);if(D>0.0){${maps ? 'let gy=textureLoad(tG,vec2i(fract(p.xz/4096.0+0.5)*vec2f(textureDimensions(tG))),0).b;D*=smoothstep(-4.0,34.0,p.y-gy);' : ''}dt=min(dt,max(soft*0.9,soft*0.30*iy));let dep=exp(-max(0.0,-gap)*0.05);let sun=m.g*ph*1.35+0.30*m.a;let S=vec2f(0.66*sun*mix(0.55,1.0,m.b),1.02*m.b*mix(0.75,1.0,m.b))*mix(0.55,1.0,dep);let st=exp(-D*0.12*dt);let w=T*(1.0-st);L+=S*w;dw+=t*w;T*=st;if(T<0.03){break;}}
  t+=dt;}
 let A=1.0-T;if(A>0.0){L/=max(A,1e-3);}return vec4f(L,dw/max(A,1e-3),smoothstep(0.0,0.97,A));}`, [lib]);

export function createSea({ renderer, noise, S, air, hz, SEA }) {
  const make = (n) => { const t = new StorageTexture(N, N); t.type = HalfFloatType; t.wrapS = t.wrapT = RepeatWrapping; return bare(t, n); };
  const tH = make('sea.h'), tL = make('sea.l'), px = globalId.xy.toVec2(), sd = uniform(u.sunDir.value.clone()), smp = LIN; let baked = -9;
  renderer.compute(Fn(() => { textureStore(tH, globalId.xy, seaH({ px, tN: texture3D(noise.n3), sN: noise.smp3() })).toWriteOnly(); })().compute([N / 8, N / 8, 1], [8, 8]));
  const kL = Fn(() => { textureStore(tL, globalId.xy, seaL({ px, tH: texture(tH), sH: smp(tH), sd, thick: float(150), tile: float(TILE) })).toWriteOnly(); })().compute([N / 8, N / 8, 1], [8, 8]);
  const U = { y1: uniform(SEA.top + 14), zr: uniform(-1330), o1: uniform(new Vector2()), o2: uniform(new Vector2()), amount: uniform(0) }, hasMaps = !!hz, f = march(hasMaps);
  const m = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, depthWrite: true, fog: false });
  const vel = property('vec2', 'seaVel'), col = property('vec4', 'seaCol');
  m.depthNode = Fn(() => {                                               // runs before the output: one march gives colour, depth and velocity
    const dir = normalize(positionWorld.sub(u.eye)).toVar();
    const c = f({ cp: u.eye, wp: positionWorld, y1: U.y1, zr: U.zr, o1: U.o1, o2: U.o2, tH: texture(tL), sH: smp(tL), sd: u.sunDir, ...(hasMaps ? { tG: texture(hz.map) } : {}) }).toVar(), alpha = c.a.mul(U.amount).toVar(); alpha.lessThan(.015).discard();
    const p = vec4(u.eye.add(dir.mul(c.z)), 1).toVar(), clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(p).toVar(), q = air.volumeAt(screenUV, clip.w).toVar(), a = air.aerial(dir, c.z.mul(1.15).sub(min(clip.w, air.reach)).max(0)).toVar();   // the volume already holds the air up to its reach
    const now = air.F.vpNow.mul(p).toVar(), old = air.F.vpOld.mul(p).toVar(); vel.assign(now.xy.div(now.w).sub(old.xy.div(old.w)));
    col.assign(vec4(S.cloudL.mul(c.x).add(S.cloudS.mul(c.y)).mul(a.a).add(a.rgb).mul(q.a).add(q.rgb), alpha)); return clip.z.div(clip.w).clamp(1e-6, 1);
  })();
  m.outputNode = col; m.mrtNode = mrt({ velocity: vel, normal: vec4(.5, .5, 1, 0) });
  const last = u.eye.value.clone();
  const mesh = new Mesh(new SphereGeometry(8900, 48, 24), m); mesh.frustumCulled = false; mesh.renderOrder = 1100; mesh.name = 'CloudSea';
  return { mesh, U, update(dt, amount, wind) {
    const e = u.eye.value, jx = e.x - last.x, jz = e.z - last.z; last.copy(e); if (Math.abs(jx) > 2000 || Math.abs(jz) > 2000) { U.o1.value.x -= jx; U.o1.value.y -= jz; U.o2.value.x -= jz * .83; U.o2.value.y += jx * .83; } // the walker crossed the seam: the sea stays where it was
    U.zr.value = -1330 + 4096 * Math.round((e.z + 1330) / 4096); U.amount.value = amount * Math.min(1, Math.max(0, (e.y - (SEA.top + 2)) / 16)); mesh.visible = U.amount.value > .01;
    U.o1.value.x -= wind.x * dt * .30; U.o1.value.y -= wind.z * dt * .30; U.o2.value.x += wind.z * dt * .12; U.o2.value.y -= wind.x * dt * .16;
    if (mesh.visible || baked < -8) { mesh.position.copy(e); mesh.updateMatrixWorld(); if (Math.abs(u.sunDir.value.y - baked) > .008) { baked = u.sunDir.value.y; sd.value.copy(u.sunDir.value); renderer.compute(kL); } }
  } };
}
