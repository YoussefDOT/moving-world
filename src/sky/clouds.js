// Raymarched cloud panorama. One tile per frame goes into the hidden map; when it is complete the two maps cross-fade.
// Channels are lighting scalars (R sun, G ambient, B haze, A transmittance), so the colour follows the mood at once.
// Each map remembers the drift it was baked with and is reprojected onto the moving cloud layer, so the motion is continuous.
import { StorageTexture, HalfFloatType, RepeatWrapping, Vector2, Vector3, Vector4 } from 'three/webgpu';
import { Fn, wgsl, wgslFn, uniform, texture3D, globalId, textureStore } from 'three/tsl';
import { bare } from './tex.js';
export const CW = 4096, CH = 1024, TH = 64;
const cloudLib = wgsl(`
fn c_rm(v:f32,a:f32,b:f32)->f32{return clamp((v-a)/(b-a),0.0,1.0);}
fn c_cov(q:vec3f,tN:texture_3d<f32>,sN:sampler,cov:f32)->f32{let w=textureSampleLevel(tN,sN,vec3f(q.x,3.0,q.z)*0.0213,0.0).r;let w2=textureSampleLevel(tN,sN,vec3f(q.x+q.z*0.31,9.0,q.z-q.x*0.31)*0.071,0.0).r;return clamp(cov+(w-0.5)*1.4+(w2-0.5)*1.0,0.0,1.0);}
// fp: width of one texel of the panorama at this distance, km. Puffs smaller than about two texels fade to their mean, so nothing aliases into a dither.
fn c_den(q:vec3f,off:vec3f,h:f32,c:f32,fp:f32,tN:texture_3d<f32>,sN:sampler)->f32{
 if(c<=0.02||h<=0.0||h>=1.0){return 0.0;}
 let wp=textureSampleLevel(tN,sN,q*vec3f(0.31,0.40,0.31)+0.4,0.0).rga-0.5;let s=q+wp*vec3f(0.55,0.25,0.55);
 let n=textureSampleLevel(tN,sN,s*vec3f(0.27,0.36,0.27),0.0);var b=c_rm(n.r*0.40+n.g*0.50+n.b*0.20,0.0,1.0);
 let g=smoothstep(0.0,0.07,h)*(1.0-smoothstep(0.26+0.66*c*c,1.0,h));b=c_rm(b*g,1.0-c,1.0);if(b<=0.0){return 0.0;}
 let k1=1.0-smoothstep(0.016,0.045,fp);let k0=1.0-smoothstep(0.035,0.090,fp);let k2=1.0-smoothstep(0.0055,0.016,fp);
 let e=textureSampleLevel(tN,sN,s*1.31+off*0.12,0.0);var er=mix(0.45,e.g,k0)*0.58+mix(0.45,e.b,k1)*0.42;
 if(k2>0.0){let e2=textureSampleLevel(tN,sN,(s+wp*0.2)*3.7+off*0.4,0.0).g;er+=(e2-0.45)*0.30*k2;}
 er=mix(er,1.0-er,clamp(h*6.0,0.0,1.0));return c_rm(b,er*0.72*(1.0-b*0.6),1.0);}
`);
const cloudPx = wgslFn(`fn cloudPx(px:vec2f,tN:texture_3d<f32>,sN:sampler,sd:vec3f,cov:f32,dens:f32,bs:f32,tp:f32,off:vec3f,dim:vec2f)->vec4f{
 let uv=(px+0.5)/dim;let el=uv.y*uv.y*1.5707963;let az=uv.x*6.2831853;let d=vec3f(cos(el)*sin(az),sin(el),-cos(el)*cos(az));
 let R0=6360.0;let bq=R0*d.y;let tb=-bq+sqrt(bq*bq+(R0+bs)*(R0+bs)-R0*R0);let tt=-bq+sqrt(bq*bq+(R0+tp)*(R0+tp)-R0*R0);if(tb>90.0||cov<=0.0){return vec4f(0.0,0.0,1.0,1.0);}
 let len=min(tt-tb,14.0);let dc=len/40.0;let df=max(dc*0.13,0.006+tb*0.0020);var T=1.0;var Ld=0.0;var La=0.0;var dw=0.0;var ww=0.0;
 let c=dot(d,sd);let h1=(1.0-0.64)/pow(1.64-1.6*c,1.5);let h2=(1.0-0.09)/pow(1.09+0.6*c,1.5);let ph=mix(h2,min(h1,5.0),0.42);let sds=normalize(vec3f(sd.x,max(sd.y,0.10),sd.z));
 // big steps through clear air, small ones inside a cloud, longer again where little light comes back. The density is integrated between samples
 // (trapezoid), so the front of a cloud has no slices and needs no dither.
 var t=tb+dc*0.25;var fine=0;var dt=df;var D0=0.0;var ms=0.0;var lit=0;
 for(var i=0;i<150;i++){if(t>tb+len){break;}let p=d*t;let r=length(p+vec3f(0.0,R0,0.0))-R0;let h=clamp((r-bs)/(tp-bs),0.0,1.0);let q=p+off;let fp=t*0.00125;let cv=c_cov(q,tN,sN,cov);let D=c_den(q,off,h,cv,fp,tN,sN);
  if(D>0.0&&fine==0){fine=7;D0=0.0;lit=0;t=max(tb,t-dc+df);dt=df;continue;}
  let Dm=0.5*(D+D0);D0=D;
  if(Dm>0.0){fine=7;
   if(lit==0){lit=2;var od=0.0;var s=0.034;var lt=0.0;for(var k=0;k<4;k++){lt+=s;let l=sds*lt;let hq=(length(p+l+vec3f(0.0,R0,0.0))-R0-bs)/(tp-bs);if(hq<1.0){let ql=q+l;var cl=cv;if(k==3){cl=c_cov(ql,tN,sN,cov);}od+=c_den(ql,off,hq,cl,select(1.0,fp,k<2),tN,sN)*s;}s*=2.5;}
    let tau=od*dens;ms=exp(-tau)*ph+0.5*exp(-tau*0.35)*mix(1.0,ph,0.35)+0.22*exp(-tau*0.11);}
   lit-=1;let pw=1.0-0.7*exp(-D*dens*0.30);
   let ex=Dm*dens;let st=exp(-ex*dt);let w=T*(1.0-st);Ld+=w*ms*mix(pw,1.0,clamp(c*0.5+0.5,0.0,1.0));La+=w*(0.45+0.55*h)*mix(1.0,0.62,D);dw+=w*t;ww+=w;T*=st;if(T<0.012){T=0.0;break;}}
  if(fine>0){fine-=1;dt=df*(1.0+2.2*(1.0-T));t+=dt;}else{t+=dc;}}
 return vec4f(Ld,La,exp(-(dw/max(ww,1e-4))*0.040),T);}`, [cloudLib]);

// One tile a frame. Rows near the horizon look through the longest paths and cost ten times as much as the rows overhead, so their tiles are narrower.
const WIDTHS = Array.from({ length: CH / TH }, (_, r) => (r >= 2 && r <= 4 ? 64 : r >= 1 && r <= 7 ? 128 : 256));
const TILES = WIDTHS.flatMap((w, r) => Array.from({ length: CW / w }, (_, k) => [k * w, r * TH, w])), N = TILES.length, STEP = 173; // STEP shares no factor with N: the tiles are visited in a scattered order
export function createClouds(noise) {
  const make = (n) => { const t = new StorageTexture(CW, CH); t.type = HalfFloatType; t.wrapS = RepeatWrapping; return bare(t, 'sky.cloud' + n); };
  const maps = [make('A'), make('B')], off = [uniform(new Vector2()), uniform(new Vector2())], fade = uniform(0), layer = uniform(2.1); // fade 0 = map 0, 1 = map 1
  const P = { org: uniform(new Vector2()), sd: uniform(new Vector3(0, 1, 0)), shape: uniform(new Vector4(.5, 20, 1.4, 3)), off: uniform(new Vector3()) };
  const dim = uniform(new Vector2(CW, CH));
  const kernel = (map, groups) => Fn(() => { const px = globalId.xy.toVec2().add(P.org).toVar();
    textureStore(map, px.toUVec2(), cloudPx({ px, tN: texture3D(noise.n3), sN: noise.smp3(), sd: P.sd, cov: P.shape.x, dens: P.shape.y, bs: P.shape.z, tp: P.shape.w, off: P.off, dim })).toWriteOnly(); })().compute(groups, [8, 8]);
  const tile = maps.map((m) => ({ 64: kernel(m, [8, TH / 8, 1]), 128: kernel(m, [16, TH / 8, 1]), 256: kernel(m, [32, TH / 8, 1]) })), strip = maps.map((m) => kernel(m, [CW / 8, TH / 8, 1]));
  const drift = new Vector2(); let shown = 0, state = 'fade', i = 0, t = 0;
  const latch = (m, b) => { layer.value = m.cbase + (m.ctop - m.cbase) * .4; P.sd.value.copy(m.sd); P.shape.value.set(m.cov, m.cden, m.cbase, m.ctop); P.off.value.set(drift.x, 0, drift.y); off[b].value.copy(drift); };
  return { maps, off, fade, layer, drift, N, tile, P,
    /** Bake a whole map now (load, teleport, forced mood). */
    fill(renderer, m) { const b = 1 - shown; latch(m, b); for (let y = 0; y < CH; y += TH) { P.org.value.set(0, y); renderer.compute(strip[b]); } shown = b; fade.value = b; state = 'wait'; t = 0; i = 0; },
    update(renderer, dt, m, wind) {
      drift.x += wind.x * dt * .001; drift.y += wind.z * dt * .001; const b = 1 - shown;
      if (state === 'wait') { if ((t += dt) > 1) { state = 'bake'; i = 0; latch(m, b); } }
      else if (state === 'bake') { const [x, y, w] = TILES[(i * STEP) % N]; P.org.value.set(x, y); renderer.compute(tile[b][w]); if (++i >= N) { state = 'fade'; t = 0; } }
      else { t += dt; const a = Math.min(1, t / 2.5), s = a * a * (3 - 2 * a); fade.value = b ? s : 1 - s; if (a >= 1) { shown = b; state = 'wait'; t = 0; } }
    } };
}
