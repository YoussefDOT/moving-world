// The air: one froxel volume, 0 m to 4 km, that holds fog, drifting mist, light shafts and aerial perspective, so a surface pays one texture read for all of it.
// Fog colour, density, floor height, noise and mist come from a periodic world map, so another area's air is visible before you walk into it.
// Three things keep the cells invisible while turning: the volume is a little wider than the screen, every fresh cell averages four sun samples
// (eight when it has no history), and the integration reads a small tent of neighbours. Slices take turns: half of them are lit anew each frame,
// the others are carried over from where they were, which costs a single read.
import { Storage3DTexture, HalfFloatType, RGBAFormat, RepeatWrapping, DataTexture, DataUtils, Vector3, Vector4, Matrix4 } from 'three/webgpu';
import { Fn, If, Loop, wgsl, wgslFn, uniform, texture, texture3D, storageTexture3D, textureStore, globalId, uvec3, vec2, vec3, vec4, float, int, exp, log, max, mix, pow, dot, output, positionView, screenUV } from 'three/tsl';
import { MOODS, EMBER } from './moods.js';
import { L } from '../core/config.js'; import { bare, tap3 } from './tex.js';
// Slices follow z = A (e^(C w) - 1): thin at the feet (0.3 m), 2.6 m at 20 m, 11 m at 100 m. The last slice is the fog in front of the sky.
export const GRID = { nx: 144, ny: 80, nz: 64, turns: 2, hist: .86 };
const FAR = 4000, A = 3, C = Math.log(1 + FAR / A), WIDE = 1.07;
const HALTON = Array.from({ length: 16 }, (_, k) => [2, 3, 5].map((b) => { let f = 1, r = 0, i = k + 1; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - .5; }));
const f1 = (x) => { const s = String(+x.toFixed(7)); return s.includes('.') ? s : s + '.0'; };

const lib = wgsl(`
fn i_z(w:f32)->f32{return ${f1(A)}*(exp(w*${f1(C)})-1.0);}
fn i_w(z:f32)->f32{return log(1.0+max(z,0.0)/${f1(A)})/${f1(C)};}
// four sun samples spread through one cell. x, y, z: half the cell along each axis in shadow space (the maps are orthographic, so offsets just add)
fn i_sh(t:texture_depth_2d,m:mat4x4f,p:vec3f,x:vec3f,y:vec3f,z:vec3f)->vec2f{
 let c=(m*vec4f(p,1.0)).xyz;let q=vec2f(c.x,1.0-c.y);if(any(q<vec2f(0.015))||any(q>vec2f(0.985))||c.z<=0.0||c.z>=1.0){return vec2f(1.0,0.0);}
 let d=vec2f(textureDimensions(t));let a=(m*vec4f(x,0.0)).xyz;let b=(m*vec4f(y,0.0)).xyz;let e=(m*vec4f(z,0.0)).xyz;var s=0.0;
 var o=c+a*0.25+b*0.75-e*0.75;s+=select(0.0,0.25,o.z>=textureLoad(t,vec2i(vec2f(o.x,1.0-o.y)*d),0)-0.0007);
 o=c-a*0.75+b*0.25-e*0.25;s+=select(0.0,0.25,o.z>=textureLoad(t,vec2i(vec2f(o.x,1.0-o.y)*d),0)-0.0007);
 o=c+a*0.75-b*0.25+e*0.25;s+=select(0.0,0.25,o.z>=textureLoad(t,vec2i(vec2f(o.x,1.0-o.y)*d),0)-0.0007);
 o=c-a*0.25-b*0.75+e*0.75;s+=select(0.0,0.25,o.z>=textureLoad(t,vec2i(vec2f(o.x,1.0-o.y)*d),0)-0.0007);return vec2f(s,1.0);}
fn i_sun(s0:texture_depth_2d,s1:texture_depth_2d,s2:texture_depth_2d,m0:mat4x4f,m1:mat4x4f,m2:mat4x4f,p:vec3f,x:vec3f,y:vec3f,z:vec3f)->f32{
 let a=i_sh(s0,m0,p,x,y,z);if(a.y>0.5){return a.x;}let b=i_sh(s1,m1,p,x,y,z);if(b.y>0.5){return b.x;}return i_sh(s2,m2,p,x,y,z).x;}
`);
const args = `id:vec3u,s0:texture_depth_2d,s1:texture_depth_2d,s2:texture_depth_2d,m0:mat4x4f,m1:mat4x4f,m2:mat4x4f,tN:texture_3d<f32>,sN:sampler,t2:texture_2d<f32>,tA:texture_2d<f32>,tB:texture_2d<f32>,tC:texture_2d<f32>,tH:texture_3d<f32>,cp:vec3f,rt:vec3f,up:vec3f,fw:vec3f,pvp:mat4x4f,sd:vec3f,sunE:vec3f,jit:vec4f,med:vec4f,wy:f32,g:f32,drift:vec4f,roll:vec4f,cloud:vec4f,sea:vec4f,ind:vec4f,turn:u32`;
// Every world pitch divides 4096 m, so nothing jumps when the walker crosses the seam of the torus.
export const inject = (withMaps, { nx: NX, ny: NY, nz: NZ, turns } = GRID) => wgslFn(`fn airInject(${args}${withMaps ? ',tZ:texture_2d<f32>,tK:texture_2d<f32>' : ''})->vec4f{
 let dim=vec3f(${NX}.0,${NY}.0,${NZ}.0);let uv0=(vec3f(id)+0.5)/dim;let uvw=uv0+jit.xyz/dim;
 // where this cell was a frame ago
 let n0=vec2f(uv0.x*2.0-1.0,1.0-uv0.y*2.0);let h=pvp*vec4f(cp+(fw+rt*n0.x+up*n0.y)*max(i_z(uv0.z),0.05),1.0);let hu=vec3f(h.xy/h.w*vec2f(${f1(.5 / WIDE)},${f1(-.5 / WIDE)})+0.5,i_w(h.w));
 let old=jit.w>0.0&&h.w>0.0&&all(hu>=vec3f(0.0))&&all(hu<=vec3f(1.0));
 let lo=0.5/dim;var past=vec4f(0.0);if(old){past=textureSampleLevel(tH,sN,clamp(hu,lo,1.0-lo),0.0);if((id.z+turn)%${turns}u!=0u){return past;}}
 let n=vec2f(uvw.x*2.0-1.0,1.0-uvw.y*2.0);let zv=max(i_z(uvw.z),0.05);let dir=fw+rt*n.x+up*n.y;let p=cp+dir*zv;let vd=normalize(dir);
 let wuv=p.xz/4096.0;let A=textureSampleLevel(tA,sN,wuv+0.5,0.0);let B=textureSampleLevel(tB,sN,wuv+0.5,0.0);let Cm=textureSampleLevel(tC,sN,wuv+0.5,0.0);
 let fadeN=B.z*exp(-zv*0.0035);let dz=abs(p.z-sea.x-4096.0*round((p.z-sea.x)/4096.0));let sm=(1.0-smoothstep(sea.y*0.72,sea.y,dz))*sea.w;var nn=0.5;var big=0.5;
 if(fadeN>0.03||sm>0.0){nn=textureSampleLevel(tN,sN,vec3f(wuv.x*58.0,p.y*0.034,wuv.y*58.0)+vec3f(drift.x,0.0,drift.y),0.0).r*0.62+textureSampleLevel(tN,sN,vec3f(wuv.x*250.0,p.y*0.10,wuv.y*250.0)+vec3f(drift.x*2.3,-drift.z,drift.y*2.3),0.0).r*0.38;big=textureSampleLevel(t2,sN,wuv*5.0+drift.xy*0.4,0.0).b;}
 let mod1=mix(1.0,clamp((nn-0.33)*3.0,0.0,2.2)*(0.45+1.1*big),fadeN);
 var sF=A.a*exp(-max(p.y-B.x,0.0)*B.y)*mod1;var col=A.rgb;
 if(sm>0.0){let top=sea.z-34.0+(nn-0.5)*96.0+(big-0.5)*70.0;let s=sm*smoothstep(top+30.0,top-22.0,p.y)*mix(0.004,0.030,smoothstep(sea.z-110.0,sea.z-50.0,p.y))*mix(1.0,0.10,smoothstep(350.0,1300.0,zv));let k=s/max(s+sF,1e-6);col=mix(col,ind.yzw*mix(0.50,1.18,smoothstep(top-75.0,top+18.0,p.y)),k);sF+=s;}
 // half a cell along the three axes, for the sun samples; a cell without a past takes four more
 let hx=rt*(zv/dim.x);let hy=up*(zv/dim.y);let hz3=dir*((zv+${f1(A)})*${f1(C * .5)}/dim.z);var sh=i_sun(s0,s1,s2,m0,m1,m2,p,hx,hy,hz3);if(!old){sh=0.5*(sh+i_sun(s0,s1,s2,m0,m1,m2,p,-hx,hy,hz3));}
 ${withMaps ? `let hz=textureSampleLevel(tZ,sN,wuv+0.5,0.0);let hg=max(p.y-hz.b,0.0);sF*=smoothstep(-2.0,0.0,p.y-hz.b);sh*=smoothstep(-0.02,0.035,sd.y/sqrt(max(1.0-sd.y*sd.y,0.02))-hz.r+hg/max(hz.g,20.0));
 if(zv>150.0){let cn=textureSampleLevel(tK,sN,wuv+0.5,0.0).a;sh*=1.0-0.75*cn*smoothstep(24.0,8.0,hg)*smoothstep(150.0,230.0,zv);}` : 'let hg=max(p.y-B.x,0.0);'}
 // under the crowns the air gets little sky light, so the shafts stand out
 col*=1.0-0.62*smoothstep(0.15,0.75,Cm.g)*(1.0-smoothstep(4.0,18.0,hg));
 // drifting mist: soft banks a few metres deep that lie on the land and the water and roll slowly with the wind. They part round the walker, so the
 // picture never goes blank
 let ws=Cm.r*roll.w*(1.0-smoothstep(260.0,700.0,zv))*smoothstep(3.0,45.0,zv);
 if(ws>0.004&&hg<22.0){let m1=textureSampleLevel(t2,sN,wuv*17.0+roll.xy,0.0).b;let m2=textureSampleLevel(t2,sN,vec2f(wuv.y,-wuv.x)*41.0+roll.yx*vec2f(-1.7,1.7)+0.37,0.0).b;
  let bank=smoothstep(0.42,0.80,m1*0.62+m2*0.38+(nn-0.5)*0.42);let deep=1.6+7.0*bank*m1+zv*0.012;let q=hg/deep;sF+=ws*bank*exp(-q*q)*0.030;}
 let cs=textureSampleLevel(t2,sN,(p.xz-sd.xz*(hg/max(sd.y,0.12)))/1024.0+cloud.xy,0.0).r;sh*=mix(1.0,smoothstep(0.24,0.34,cs),cloud.z);
 let ct=dot(vd,sd);let g2=g*g;let ph=mix((1.0-g2)/pow(max(1e-3,1.0+g2-2.0*g*ct),1.5),1.0,0.25)*0.0795775;
 col*=ind.x;var S1=sF*(col*0.80+sunE*(sh*ph*B.w));var st=sF;
 if(med.a>0.0){let uw=med.a*smoothstep(0.15,-0.15,p.y-wy);let dep=max(wy-p.y,0.0);st=mix(st,uw,step(1e-5,uw));S1=mix(S1,uw*med.rgb*(exp(-dep*0.16)*0.6+sunE*sh*ph*1.6*exp(-dep*0.10)),step(1e-5,uw));}
 var o=vec4f(S1,st);if(old){o=mix(o,past,jit.w);}
 return o;}`, [lib]);

const vol = (n, { nx, ny, nz }) => { const t = new Storage3DTexture(nx, ny, nz); t.type = HalfFloatType; t.format = RGBAFormat; return bare(t, n); };

/** Air properties over the whole torus, 256 x 256, periodic. A: fog colour, density. B: floor height, falloff, noise, shaft gain. C: drifting mist, tree cover, coarse ground height. */
function airMaps(field, forced) {
  const N = 256, a = new Uint16Array(N * N * 4), b = new Uint16Array(N * N * 4), c3 = new Uint16Array(N * N * 4), h = new Float32Array(N * N), w = new Float32Array(12), H = DataUtils.toHalfFloat, ln = Math.log, st = L / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) * st - L / 2, z = (j + .5) * st - L / 2; h[j * N + i] = Math.max(field.height(x, z), field.water(x, z)?.y ?? -1e9); }
  const pass = (src, r, dx, dz, f) => { const o = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let v = f ? 1e9 : 0; for (let k = -r; k <= r; k++) { const s = src[((j + k * dz) & 255) * N + ((i + k * dx) & 255)]; v = f ? Math.min(v, s) : v + s; } o[j * N + i] = f ? v : v / (2 * r + 1); } return o; };
  let f = h; for (const [r, m] of [[2, 1], [2, 0], [2, 0]]) { f = pass(f, r, 1, 0, m); f = pass(f, r, 0, 1, m); }
  const g0 = new Float32Array(N * N); let cv = new Float32Array(N * N); // ground and crowns, both averaged over a cell; the crowns once more over their neighbours
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let g = 0, c = 0; for (let q = 0; q < 4; q++) { const x = (i + .25 + .5 * (q & 1)) * st - L / 2, z = (j + .25 + .5 * (q >> 1)) * st - L / 2; g += field.height(x, z) / 4; c += (field.canopy?.(x, z) ?? 0) / 4; } g0[j * N + i] = g; cv[j * N + i] = c; }
  cv = pass(pass(cv, 1, 1, 0, 0), 1, 0, 1, 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + .5) * st - L / 2, z = (j + .5) * st - L / 2, o = (j * N + i) * 4; field.biomes(x, z, w); let s = 0; for (let q = 0; q < 12; q++) s += w[q] = Math.pow(w[q], 5 / 11);
    const e = Math.max(0, 1 - Math.hypot(x - EMBER.x, z - EMBER.z) / EMBER.r), em = forced >= 0 ? +(forced === 12) : e * e * (3 - 2 * e); let r = 0, g = 0, l = 0, d = 0, y = 0, k = 0, nz = 0, sh = 0, mi = 0;
    for (let t = 0; t < 13; t++) { const q = t < 12 ? w[t] / s * (1 - em) : em; if (q < 1e-4) continue; const m = MOODS[t]; r += q * ln(m.fog[0]); g += q * ln(m.fog[1]); l += q * ln(m.fog[2]); d += q * ln(m.dens); k += q * ln(m.k); y += q * m.y0; nz += q * m.nz; sh += q * m.shaft; mi += q * m.mist; }
    a[o] = H(Math.exp(r)); a[o + 1] = H(Math.exp(g)); a[o + 2] = H(Math.exp(l)); a[o + 3] = H(Math.exp(d)); b[o] = H(f[j * N + i] + y); b[o + 1] = H(Math.exp(k)); b[o + 2] = H(nz); b[o + 3] = H(sh); c3[o] = H(mi); c3[o + 1] = H(cv[j * N + i]); c3[o + 2] = H(g0[j * N + i]);
  }
  const tex = (d, n) => { const t = new DataTexture(d, N, N, RGBAFormat, HalfFloatType); t.wrapS = t.wrapT = RepeatWrapping; bare(t, n); t.needsUpdate = true; return t; };
  return [tex(a, 'air.A'), tex(b, 'air.B'), tex(c3, 'air.C')];
}

export function createAir(ctx, noise, S, forced = -1, hz = null, grid = GRID) {
  const { nx: NX, ny: NY, nz: NZ, turns, hist: HIST } = grid, { u } = ctx, hist = [vol('air.0', grid), vol('air.1', grid)], integ = vol('air.L', grid), [tA, tB, tC] = airMaps(ctx.field, forced);
  const F = { rt: uniform(new Vector3()), up: uniform(new Vector3()), fw: uniform(new Vector3()), pvp: uniform(new Matrix4()), vpNow: uniform(new Matrix4()), vpOld: uniform(new Matrix4()), jit: uniform(new Vector4()), m: [0, 1, 2].map(() => uniform(new Matrix4())), ready: uniform(0), drift: uniform(new Vector4()),
    roll: uniform(new Vector4(0, 0, 0, 1)), med: uniform(new Vector4(.17, .26, .27, 0)), wy: uniform(0), turn: uniform(0, 'uint') };
  const maps = ctx.maps, withMaps = !!(hz && maps?.mask), f = inject(withMaps, grid); let kernels = null, integrate = null, n = 0, cut = true;
  /** Aerial perspective: colour the air takes toward a world direction, and its transmittance over d metres. */
  const airColor = (dir) => { const c = max(dot(dir, u.sunDir), 0).toVar(); return S.air.mul(pow(c, 4).mul(.35).add(pow(c, 24).mul(.6)).mul(S.halo).add(1)); };
  const aerial = (dir, d) => { const T = exp(d.mul(S.airD).negate()); return vec4(airColor(dir).mul(T.oneMinus()), T); };
  function build() {
    const d = ctx.shadow.lights.map((l) => l.shadow.map?.depthTexture); if (d.some((t) => !t)) return false;
    kernels = [0, 1].map((k) => Fn(() => { const src = hist[1 - k];
      textureStore(storageTexture3D(hist[k]), globalId, f({ id: globalId, s0: texture(d[0]), s1: texture(d[1]), s2: texture(d[2]), m0: F.m[0], m1: F.m[1], m2: F.m[2], tN: texture3D(noise.n3), sN: noise.smp3(), t2: texture(noise.n2), tA: texture(tA), tB: texture(tB), tC: texture(tC), tH: texture3D(src),
        cp: u.eye, rt: F.rt, up: F.up, fw: F.fw, pvp: F.pvp, sd: u.sunDir, sunE: u.sunColor, jit: F.jit, med: F.med, wy: F.wy, g: S.g, drift: F.drift, roll: F.roll, cloud: S.cloudShadow, sea: S.seaBox, ind: S.indoor, turn: F.turn, ...(withMaps ? { tZ: texture(hz.map), tK: texture(maps.mask) } : {}) })).toWriteOnly(); })().compute([Math.ceil(NX / 8), Math.ceil(NY / 8), NZ], [8, 8, 1]));
    integrate = [0, 1].map((k) => Fn(() => {
      const Li = vec3(0).toVar(), Tr = float(1).toVar(), zp = float(0).toVar(), px = globalId.xy.toVec2().add(.5).toVar(), uv = px.div(vec2(NX, NY)).toVar(), ray = F.fw.add(F.rt.mul(uv.x.mul(2).sub(1))).add(F.up.mul(uv.y.mul(-2).add(1))).toVar(), len = ray.length().toVar(), ac = airColor(ray.div(len)).toVar();
      const h = .5, lo = vec2(.5 / NX, .5 / NY), a = uv.add(vec2(h / NX, h / NY)).clamp(lo, lo.oneMinus()).toVar(), b = uv.sub(vec2(h / NX, h / NY)).clamp(lo, lo.oneMinus()).toVar(); // each read averages four cells
      Loop({ start: int(0), end: int(NZ), type: 'int' }, ({ i }) => { const w = float(i).add(.5).div(NZ), zf = exp(float(i).add(1).div(NZ).mul(C)).sub(1).mul(A).toVar(), dz = zf.sub(zp).mul(len).toVar(); zp.assign(zf);
        const s = tap3(hist[k], vec3(a, w)).add(tap3(hist[k], vec3(b, w))).mul(.5).toVar(), st = max(s.a, 1e-7).toVar(), tr = exp(st.mul(dz).negate()).toVar();
        Li.addAssign(s.rgb.mul(tr.oneMinus()).div(st).mul(Tr)); Tr.mulAssign(tr);
        const o = vec4(Li, Tr).toVar(); If(i.lessThan(NZ - 1), () => { const Ta = exp(max(zf.mul(len).sub(12), 0).mul(S.airD).negate()).toVar(); o.assign(vec4(ac.mul(Ta.oneMinus()).mul(Tr).add(Li), Ta.mul(Tr))); });
        textureStore(storageTexture3D(integ), uvec3(globalId.xy, i), o).toWriteOnly(); }); })().compute([Math.ceil(NX / 8), Math.ceil(NY / 8), 1], [8, 8]));
    return true;
  }
  const at = (suv, w) => mix(vec4(0, 0, 0, 1), tap3(integ, vec3(suv.sub(.5).div(WIDE).add(.5).clamp(vec2(.5 / NX, .5 / NY), vec2(1 - .5 / NX, 1 - .5 / NY)), w)), F.ready);
  /** All the air between the eye and a point: light + transmittance at a screen position and view depth (fog, shafts and aerial perspective). */
  const volumeAt = (suv, z) => at(suv, log(max(z, 0).div(A).add(1)).div(C).sub(.5 / NZ).clamp(.5 / NZ, (NZ - 1.5) / NZ));
  /** The fog in front of the sky, without aerial perspective. */
  const skyFog = (suv) => at(suv, float((NZ - .5) / NZ));
  const reach = A * (Math.exp((NZ - 1) / NZ * C) - 1);                    // view depth where volumeAt stops growing
  const fogNode = Fn(() => { const q = volumeAt(screenUV, positionView.z.negate()).toVar(); return vec4(output.rgb.mul(q.a).add(q.rgb), output.a); })();
  const VP = new Matrix4(), e0 = new Vector3(1e9, 0, 0), pf = new Vector3(), v = new Vector3(), fr = (x) => x - Math.floor(x); let t = 0;
  return { F, tA, tB, tC, volumeAt, skyFog, reach, aerial, airColor, fogNode, reset() { cut = true; }, get built() { return !!kernels; }, get kernels() { return { inject: kernels, integrate }; },
    update(dt, freeze) {
      const cam = ctx.camera, th = Math.tan(cam.fov * Math.PI / 360) * WIDE, e = cam.matrixWorld.elements;
      F.rt.value.set(e[0], e[1], e[2]).multiplyScalar(th * cam.aspect); F.up.value.set(e[4], e[5], e[6]).multiplyScalar(th); F.fw.value.set(-e[8], -e[9], -e[10]);
      if (!freeze) { t += dt; const W = S.windAir, q = F.drift.value, r = F.roll.value; q.set(fr(q.x - W.x * dt * 58 / L), fr(q.y - W.z * dt * 58 / L), fr(t * .012), 0); r.x = fr(r.x - W.x * dt * .55 * 17 / L); r.y = fr(r.y - W.z * dt * .55 * 17 / L); }
      F.vpOld.value.copy(F.vpNow.value); F.vpNow.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      if (!kernels && !build()) return;
      if (e0.distanceTo(u.eye.value) > 6 || v.copy(F.fw.value).dot(pf) < .2) cut = true; e0.copy(u.eye.value); pf.copy(F.fw.value);
      F.pvp.value.copy(VP); const h = HALTON[Math.floor(n / turns) & 15]; F.jit.value.set(h[0], h[1], h[2], cut ? 0 : HIST); F.turn.value = n % turns; cut = false;
      ctx.shadow.lights.forEach((l, i) => F.m[i].value.copy(l.shadow.matrix));
      ctx.renderer.compute([kernels[n & 1], integrate[n & 1]]); n++; F.ready.value = 1; VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    } };
}
