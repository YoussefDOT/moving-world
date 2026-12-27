# 05 - Atmosphere, light, fog, colour, cinematic look

Target: three 0.188 WebGPURenderer + TSL, base M4 (10-core GPU), 1920x1080 @ 60.

Status tags used below:
- **[GPU]** compiled and ran on this Mac mini M4 inside real three 0.188 (the CDN bundle is SHA-1 identical to `lab/node_modules/three/build/three.webgpu.js`), looked at in a screenshot and/or timed.
- **[SRC]** read in the installed three source.
- **[CPU]** computed numerically in node.
- **[INF]** my inference or design judgement. Not tested.

---

## 0. Decisions in one screen

| Topic | Decision |
|---|---|
| Sky | Own Hillaire LUT chain in TSL compute (transmittance 256x64, multiscatter 32x32, sky-view 192x108) mixed with an art gradient per mood. Not `SkyMesh`. |
| Clouds | One raymarched panorama, 2048x512, refreshed one 256x64 tile per frame. It stores lighting *scalars*, so colours change instantly with mood. |
| Sea of clouds | Baked 1024x1024 tiling height + light map, relief-marched at half res. |
| Fog, aerial perspective, light shafts | **One** 160x90x64 froxel volume, 0.5 m to 4 km, applied through `scene.fogNode`. Not `GodraysNode`, not `THREE.Fog`. |
| Per-biome air | Fog tint and density are read from a world-space map *inside* the froxel pass, so a forest looks blue from the golden field before you reach it. |
| Tone map | AgX (three's constants) with power and saturation inside the AgX domain, then lift/gain in display space. No LUT texture, no auto exposure. |
| Bloom / halation | Stock `BloomNode`, tinted per mip for halation, threshold divided by exposure. |
| DoF | Off while walking. Eases in only when seated. |
| Grain | Custom, inside the grade function. Not `film()`. |
| Time of day | Sun azimuth is global. Elevation drifts under a shadow-tip-speed cap. Mood comes from colour, haze and exposure, not from swinging the sun. |

Measured total for shadows + forest + froxels + sky + bloom + grade + 6000 particles: **3.65 ms** on placeholder geometry **[GPU]**. The whole atmosphere budget is about 2.5 ms, which leaves about 11 ms for grass, trees, water and AA.

---

## 1. Findings in the three 0.188 source that change the plan

1. **`texture(depth).compare()` does not work in compute shaders.** `WGSLNodeBuilder.generateTextureCompare` logs an error for any stage except `fragment` **[SRC]**. Froxel and particle code must use `textureLoad` on the shadow depth texture and compare by hand **[GPU, works]**. The same applies to vertex shaders.
   - `ShadowNode` sets `compareFunction` to `GreaterEqual` when `renderer.reversedDepthBuffer` is true. If the project uses reversed depth, flip my manual compare to `c.z >= q - bias`.
2. **`trackTimestamp` was removed in r188.** `Backend.js` warns "Use GPUTimer instead". API: `const t = new THREE.GPUTimer(renderer); t.begin(); ...render...; const r = t.end();` **[SRC]**. I did not run it.
3. **`GodraysNode`** marches one shadow map only (`light.shadow.map.depthTexture`), always to the edge of the shadow frustum, and gives a single grey amount **[SRC]**. `CSMShadowNode` puts its maps on internal lights (`csm.lights[i].shadow`), so the main light has no map to march **[SRC, consequence INF]**. It also fogs nothing. Rejected.
4. **`depthAwareBlend`** does `mix(base, blendColor, amount)` **[SRC]**. It replaces HDR colour instead of adding light. Do not use it for shafts.
5. **`SkyMesh`** (r188) is Preetham plus a neat 4-step 2.5D cloud slab with baked noise **[SRC]**. It costs 0.64 ms full screen with clouds, against 0.19 ms for our dome **[GPU]**. It has no aerial perspective and no art control. `turbidity` is deprecated. Keep it as an emergency fallback only.
6. **`exponentialHeightFogFactor(density, height)`** is not a physical integral: it squares `(height - y) * viewZ` **[SRC]**. Skip it.
7. **`film()`** computes `base + base * clamp(noise + 0.1)` **[SRC]**, so it can only brighten the image. Skip it.
8. **`BloomNode`** default `smoothWidth` is 0.01 **[SRC]**, a near-hard threshold that will flicker on leaves. `bloomTintColors` is a public array of five `Vector3`, which gives free halation. `setResolutionScale()` exists.
9. **`DepthOfFieldNode`** gets its CoC only from `viewZNode`, `focusDistance`, `focalLength` **[SRC]**. Feeding a *remapped* viewZ gives full control of near and far blur without forking it (section 9).
10. **`Lut3DNode`** clamps nothing, needs a display-referred input, and blends one LUT with an intensity **[SRC]**. Blending 12 moods would need 12 volumes or a re-bake. An analytic grade is simpler and has no banding.
11. **`softParticles({ opacity, distance = 1, contrast = 2, viewportDepth })`** returns an opacity node for `material.opacityNode` **[SRC]**. Good for mist cards.
12. **`light.colorNode`** replaces `color * intensity` for the light **[SRC]**. This is the clean hook for cloud shadows **[GPU, works]**.
13. **`scene.fogNode`** is applied to every material with `fog = true`, after lighting, with the shaded colour in `output` **[SRC][GPU]**. Changing uniforms never recompiles.
14. **`VolumeNodeMaterial`** loops all lights per step (default 25 steps) **[SRC]**. Fine for one small hero volume, wrong for the whole world.
15. **TSL is lazy.** `const dz = zf.sub(zp)` followed by `zp.assign(zf)` gave `dz = 0` for every slice, and the fog silently vanished. **Put `.toVar()` on every value read after a later `.assign()`** **[GPU, hit this bug]**.
16. In `wgslFn`, do not reuse a parameter name for a local (`sM` sampler against `sM` Mie). It fails only at pipeline creation **[GPU, hit this bug]**.
17. Pass nodes update once per node frame. If you render outside `setAnimationLoop`, they do not re-run **[GPU]**.

---

## 2. Measured palettes from the 12 references

Linear averages of regions, re-encoded to sRGB. `p1` / `p99` are luminance percentiles as 8-bit codes.

| # | Image | p1 | p50 | p99 | Shadow tint | Key colours |
|---|---|---|---|---|---|---|
| 1 | Bench, blue sky | 30 | 158 | 222 | `#1a211c` | sky low `#a6bfcd`, cloud lit `#d7d4da`, cloud shade `#a8b3c5`, grass lit `#56652e`, grass shade `#1b221d`, tree `#35433b` |
| 2 | Cloud sea | 50 | 174 | 215 | `#2c3b30` | sky `#d4cfc5`, far ridge `#a9b0b0`, mid ridge `#9da7a8`, clouds `#c7c7c0`, dry grass `#6f5731`, near grass `#2f3e32` |
| 3 | Yellow field dusk | 42 | 167 | 194 | `#4c3a10` | top `#b7acab`, pink `#d5b5ad`, mid `#deb5a6`, horizon `#c38f6f`, flowers `#70511c` |
| 4 | Golden hillside | 25 | 57 | 113 | `#1c1e1a` | far hill `#2c3b34`, shadow ridge `#1c201b`, lit grass `#6f5533`, warm grass `#68502e` |
| 5 | Honey valley | 15 | 218 | 254 | `#221704` | sky `#fef9d7`, cloud shade `#f2d9a3`, horizon `#fde6ab`, haze `#c1a86a`, grass `#6a4a07` |
| 6 | Misty forest shaft | 8 | 79 | 188 | `#030e12` | canopy `#3b4851`, shaft `#c7b897`, mist `#939288`, pink grass `#8d7964`, sunny grass `#8d7142`, near dark `#051217` |
| 7 | Deep tree shade | 30 | 35 | 130 | `#14211c` | shade `#14221e`, lit grass `#626d3d`, lit leaf `#4e573b` |
| 8 | Grey garden | 23 | 85 | 226 | `#1b1b1b` | sky `#d9dbdc`, far tree `#9fa4a8`, mid tree `#74797e`, hedge `#50555a`; mean saturation 0.09 |
| 9 | Rock garden | 19 | 95 | 251 | `#17201a` | sky `#dce9ea`, rock lit `#878d8f`, rock shade `#4e6572`, grass `#697946` |
| 10 | Fire pit path | 13 | 76 | 188 | `#15150e` | trees `#34382e`, gravel `#78685a`, stone `#9a8f86`, lantern `#dbb188` |
| 11 | Birch lake | 11 | 95 | 242 | `#1d1f0c` | sky `#d8d7d6`, sun leaves `#9a8b63`, bright water `#c2b39c`, dark water `#584b1f`, dock `#776655` |
| 12 | Lily pond | 2 | 51 | 190 | `#070906` | trees `#1f201d`, water `#292b28`, lilies `#5c6056`, leaf lit `#7b7e69` |

What they share, and what we copy:
- **Blacks are lifted and tinted.** 1, 2, 3, 4, 7, 8 sit at code 23-50. The tint is green-teal in day scenes, warm brown at dusk.
- **Whites stop early.** Most p99 values are 188-226, not 255.
- **Shade is cool, light is warm.** Rock garden: lit `#878d8f` against shade `#4e6572`.
- **Two or three value masses.** Most have one dark mass (30-60 % of frame), one mid, one light.
- **Depth is value, not detail.** In image 2 each ridge step is only about 8-12 codes apart.

---

## 3. Light units and the sky

### 3.1 Units
`E0 = 10` is sun illuminance at the top of the atmosphere, in three light units. three's Lambert is `albedo / PI * E`, and the sky LUT with the same `E0` gives radiance in the same units, so sun, sky and fog agree with no fudge factors.

```
DirectionalLight irradiance = 10 * Tsun(elevation) * sunScale
```

Sun transmittance at 300 m altitude, read back from the GPU LUT **[GPU]**:

| Elevation | 2 | 5 | 8 | 12 | 18 | 25 | 35 | 50 | 70 |
|---|---|---|---|---|---|---|---|---|---|
| R | .352 | .563 | .677 | .763 | .831 | .872 | .905 | .928 | .940 |
| G | .094 | .264 | .404 | .531 | .647 | .725 | .791 | .840 | .865 |
| B | .008 | .072 | .171 | .296 | .436 | .541 | .639 | .717 | .759 |

Physical sky radiance at `E0 = 10`: zenith (.028,.051,.105) at 8 deg, (.052,.111,.260) at 35 deg, (.066,.141,.326) at 50 deg. Horizon facing the sun at 5 deg: (5.55,1.97,.38). Horizon away from the sun at 35 deg: (.86,.99,1.00).

The reference skies are 2-3x brighter than this relative to the ground. Use `gain = 2.6` on the LUT for clear moods.

### 3.2 LUT chain **[GPU]**
Atmosphere constants are Hillaire's: ground radius 6360 km, top 6460 km, Rayleigh `(.005802,.013558,.033100)/km` with 8 km scale height, Mie scattering `.003996`, extinction `.004440` with 1.2 km, ozone absorption `(.000650,.001881,.000085)` as a tent at 25 km +/- 15 km, Mie g = 0.8.

Cost: transmittance 0.05 ms, multiscatter 0.19 ms, sky-view 0.05 ms. Run the first two only when haze changes. Run sky-view when the sun moved more than 0.02 deg.

```js
import { Fn, wgsl, wgslFn, uniform, texture, sampler, globalId, textureStore } from 'three/tsl';

export const atmCommon = wgsl(`
const RG=6360.0; const RT=6460.0; const APi=3.14159265;
fn a_ray()->vec3f{return vec3f(0.005802,0.013558,0.033100);}
fn a_oz()->vec3f{return vec3f(0.000650,0.001881,0.000085);}
fn a_dens(h:f32)->vec3f{return vec3f(exp(-h/8.0),exp(-h/1.2),clamp(1.0-abs(h-25.0)/15.0,0.0,1.0));}
fn a_ext(h:f32,mie:f32)->vec3f{let d=a_dens(h);return a_ray()*d.x+vec3f(0.00444*mie*d.y)+a_oz()*d.z;}
fn a_top(r:f32,mu:f32)->f32{return max(0.0,-r*mu+sqrt(max(0.0,r*r*(mu*mu-1.0)+RT*RT)));}
fn a_gnd(r:f32,mu:f32)->f32{let q=r*r*(mu*mu-1.0)+RG*RG; if(q<0.0||mu>=0.0){return -1.0;} return max(0.0,-r*mu-sqrt(q));}
fn a_tuv(r:f32,mu:f32)->vec2f{let H=sqrt(RT*RT-RG*RG);let rho=sqrt(max(0.0,r*r-RG*RG));let d=a_top(r,mu);let dn=RT-r;return vec2f((d-dn)/(rho+H-dn),rho/H);}
fn a_pr(c:f32)->f32{return 0.0596831*(1.0+c*c);}
fn a_pm(c:f32,g:f32)->f32{let k=0.1193662*(1.0-g*g)/(2.0+g*g);return k*(1.0+c*c)/pow(max(1e-4,1.0+g*g-2.0*g*c),1.5);}
fn a_s2u(u:f32,n:f32)->f32{return (u-0.5/n)*(n/(n-1.0));}
fn a_u2s(u:f32,n:f32)->f32{return (u+0.5/n)*(n/(n+1.0));}
`);

const lut = ( w, h ) => { const t = new THREE.StorageTexture( w, h ); t.type = THREE.HalfFloatType;
  t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; return t; };
const tT = lut( 256, 64 ), tM = lut( 32, 32 ), tS = lut( 192, 108 );

// 1. transmittance
const fT = wgslFn( `fn atT(px:vec2f,mie:f32)->vec4f{let uv=(px+0.5)/vec2f(256.0,64.0);let H=sqrt(RT*RT-RG*RG);let rho=H*uv.y;let r=sqrt(rho*rho+RG*RG);let dn=RT-r;let d=dn+uv.x*(rho+H-dn);var mu=1.0;if(d>0.0){mu=clamp((H*H-rho*rho-d*d)/(2.0*r*d),-1.0,1.0);}
 let L=a_top(r,mu);var od=vec3f(0.0);let dt=L/40.0;for(var i=0;i<40;i++){let t=(f32(i)+0.5)*dt;let h=sqrt(r*r+t*t+2.0*r*mu*t)-RG;od+=a_ext(max(h,0.0),mie)*dt;}return vec4f(exp(-od),1.0);}`, [ atmCommon ] );

// 2. multiple scattering: 64 directions x 20 steps, L / (1 - f)
const fM = wgslFn( `fn atM(px:vec2f,tT:texture_2d<f32>,sT:sampler,mie:f32,alb:vec3f)->vec4f{let uv=(px+0.5)/32.0;let cs=clamp(a_s2u(uv.x,32.0),0.0,1.0)*2.0-1.0;let r=RG+clamp(a_s2u(uv.y,32.0)+0.0001,0.0,1.0)*(RT-RG-0.01);let sd=vec3f(sqrt(max(0.0,1.0-cs*cs)),cs,0.0);
 var Ls=vec3f(0.0);var fms=vec3f(0.0);
 for(var k=0;k<64;k++){let fk=f32(k);let th=6.2831853*fk*0.61803399;let y=1.0-2.0*(fk+0.5)/64.0;let s=sqrt(max(0.0,1.0-y*y));let d=vec3f(cos(th)*s,y,sin(th)*s);
  let tg=a_gnd(r,d.y);let L=select(a_top(r,d.y),tg,tg>0.0);let dt=L/20.0;var T=vec3f(1.0);
  for(var i=0;i<20;i++){let t=(f32(i)+0.3)*dt;let p=vec3f(0.0,r,0.0)+d*t;let pr=length(p);let h=max(0.0,pr-RG);let up=p/pr;let mu=dot(up,sd);let de=a_dens(h);let sR=a_ray()*de.x;let sMie=vec3f(0.003996*mie*de.y);let sc=sR+sMie;let ex=max(a_ext(h,mie),vec3f(1e-7));let st=exp(-ex*dt);
   let sh=select(1.0,0.0,a_gnd(pr,mu)>0.0);let Tsun=textureSampleLevel(tT,sT,a_tuv(pr,mu),0.0).rgb*sh;let S1=Tsun*sc*0.0795775;Ls+=T*(S1-S1*st)/ex;fms+=T*(sc-sc*st)/ex;T*=st;}
  if(tg>0.0){let p=vec3f(0.0,r,0.0)+d*tg;let mu=dot(normalize(p),sd);Ls+=T*textureSampleLevel(tT,sT,a_tuv(RG+0.001,mu),0.0).rgb*max(mu,0.0)*alb/APi;}}
 return vec4f((Ls/64.0)/(1.0-fms/64.0),1.0);}`, [ atmCommon ] );

// 3. sky view: 30 steps, quadratic spacing. u = sqrt(0.5-0.5*cos(azimuth to sun)), so u=0 faces the sun
const fS = wgslFn( `fn atS(px:vec2f,tT:texture_2d<f32>,tM:texture_2d<f32>,smp:sampler,mie:f32,g:f32,sunY:f32,hkm:f32,E:vec3f,ms:f32)->vec4f{var uv=(px+0.5)/vec2f(192.0,108.0);uv=clamp(vec2f(a_s2u(uv.x,192.0),a_s2u(uv.y,108.0)),vec2f(0.0),vec2f(1.0));
 let r=RG+max(hkm,0.002);let vh=sqrt(r*r-RG*RG);let beta=acos(vh/r);let zh=APi-beta;var cv=0.0;if(uv.y<0.5){let c=1.0-2.0*uv.y;cv=cos(zh*(1.0-c*c));}else{let c=uv.y*2.0-1.0;cv=cos(zh+beta*c*c);}
 let sv=sqrt(max(0.0,1.0-cv*cv));let cl=-(uv.x*uv.x*2.0-1.0);let d=vec3f(sv*cl,cv,sv*sqrt(max(0.0,1.0-cl*cl)));let sd=vec3f(sqrt(max(0.0,1.0-sunY*sunY)),sunY,0.0);
 let tg=a_gnd(r,d.y);let L=select(a_top(r,d.y),tg,tg>0.0);let c=dot(d,sd);let pR=a_pr(c);let pM=a_pm(c,g);var T=vec3f(1.0);var O=vec3f(0.0);
 for(var i=0;i<30;i++){let t0=f32(i)/30.0;let t1=f32(i+1)/30.0;let a=t0*t0*L;let dt=t1*t1*L-a;let t=a+dt*0.3;let p=vec3f(0.0,r,0.0)+d*t;let pr=length(p);let h=max(0.0,pr-RG);let mu=dot(p/pr,sd);let de=a_dens(h);let sR=a_ray()*de.x;let sMie=vec3f(0.003996*mie*de.y);let sc=sR+sMie;let ex=max(a_ext(h,mie),vec3f(1e-7));let st=exp(-ex*dt);
  let sh=select(1.0,0.0,a_gnd(pr,mu)>0.0);let Ts=textureSampleLevel(tT,smp,a_tuv(pr,mu),0.0).rgb*sh;let mv=textureSampleLevel(tM,smp,vec2f(a_u2s(mu*0.5+0.5,32.0),a_u2s(h/(RT-RG),32.0)),0.0).rgb;let S1=E*(Ts*(sR*pR+sMie*pM)+mv*sc*ms);O+=T*(S1-S1*st)/ex;T*=st;}
 return vec4f(O,dot(T,vec3f(0.3333)));}`, [ atmCommon ] );

// E is a constant (10,10,10): Tsun is applied inside. Same pattern for the other two kernels.
const cS = Fn( () => { textureStore( tS, globalId.xy, fS( { px: globalId.xy.toVec2(), tT: texture( tT ), tM: texture( tM ),
  smp: sampler( texture( tT ) ), mie: U.mie, g: U.g, sunY: U.sunY, hkm: U.h, E: U.E, ms: U.ms } ) ).toWriteOnly(); } )()
  .compute( [ 24, 14, 1 ], [ 8, 8 ] );      // dT: [32,8,1]  dM: [4,4,1]
```

### 3.3 Sky lookup with the art gradient **[GPU]**

```
L_phys   = skyViewLUT(dir) * gain
L_grad   = mix(hor, top, pow(saturate(dir.y), pw)) * (1 + 0.60*max(c,0)^24 + 0.35*max(c,0)^4)     c = dot(dir, sun)
L        = mix(L_phys, L_grad, art) + sunDisc
```

`top` and `hor` come from the mood table (section 7), already in scene-linear units. `art` sets how much the painting overrides physics. Even at `art = 0.9` the sun side still glows.

```wgsl
fn skyRad(d0:vec3f,tS:texture_2d<f32>,smp:sampler,tT:texture_2d<f32>,sd:vec3f,top:vec3f,hor:vec3f,art:f32,gain:f32,pw:f32,disc:f32)->vec3f{
 let d=normalize(d0);let r=RG+0.3;let vh=sqrt(r*r-RG*RG);let beta=acos(vh/r);let zh=APi-beta;let a=acos(clamp(d.y,-1.0,1.0));var v=0.0;
 if(a<zh){v=(1.0-sqrt(max(0.0,1.0-a/zh)))*0.5;}else{v=sqrt((a-zh)/beta)*0.5+0.5;}
 let h=normalize(d.xz+vec2f(1e-5,0.0));let s=normalize(sd.xz+vec2f(1e-5,0.0));let u=sqrt(clamp(0.5-0.5*dot(h,s),0.0,1.0));
 let L=textureSampleLevel(tS,smp,vec2f(a_u2s(u,192.0),a_u2s(v,108.0)),0.0).rgb*gain;
 let gr=mix(hor,top,pow(clamp(d.y,0.0,1.0),pw));let c=dot(d,sd);
 var o=mix(L,gr*(1.0+0.6*pow(max(c,0.0),24.0)+0.35*pow(max(c,0.0),4.0)),art);
 let ca=sqrt(max(0.0,2.0*(1.0-c)));let lim=1.0-pow(clamp(ca/0.0065,0.0,1.0),2.0);          // disc radius .0065 rad, ~1.4x real
 let Ts=textureSampleLevel(tT,smp,a_tuv(r,sd.y),0.0).rgb;o+=disc*Ts*smoothstep(0.0,0.35,lim)*900.0;return o;}
```

Draw it on a `SphereGeometry(9000,32,16)`, `BackSide`, `depthWrite:false`, `fog:false`, `renderOrder` after opaque so occluded sky is skipped. Centre it on the camera. Read the froxel volume at the last slice and composite `sky * T + L`, so fog covers the sky too.

---

## 4. Clouds

### 4.1 Panorama raymarch **[GPU]**
The walker moves about 1.45 m/s and the cloud base is 1.4 km away, so parallax is tiny and the sky can be refreshed slowly.

- Texture 2048x512 `rgba16f`. `u = azimuth / 2PI`, `v = sqrt(elevation / 90deg)`, which spends texels near the horizon.
- Channels: `R` = sun scatter amount, `G` = ambient amount, `B` = haze transmittance, `A` = transmittance. Colour is applied in the sky shader, so mood changes need no re-bake.
- 56 view steps, 5 sun steps (first 60 m, x1.75), 3-octave multiple-scatter approximation, powder term, two-lobe HG.
- Cost: whole panorama 13.6-14.2 ms. A **256x64 tile is 0.40 ms** at the horizon, less higher up. 64 tiles = 1.07 s per full refresh. Scattering the 1/64 pixels in an 8x8 pattern cost *more* (0.56 ms), so use contiguous tiles.
- **Double-buffer** [INF]: write map B tile by tile while showing A. When B is complete, crossfade A to B during the next cycle. Drift is under 2 texels per cycle at 8 m/s wind.

Baked noise, 64^3 `rgba8`, one dispatch at load: `R` Perlin fBm (4,8,16), `G` inverted Worley fBm (4,8,16), `B` inverted Worley fBm (8,16,32), `A` Perlin 16. Fog, clouds, cloud sea and cloud shadows all read this one texture.

```wgsl
fn n_h3(p:vec3f)->vec3f{var q=fract(p*vec3f(0.1031,0.1030,0.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yxx)*q.zyx);}
fn n_g(p:vec3f,per:f32)->f32{let i=floor(p);let f=fract(p);let u=f*f*f*(f*(f*6.0-15.0)+10.0);var r=0.0;for(var k=0;k<8;k++){let o=vec3f(f32(k&1),f32((k>>1)&1),f32(k>>2));let g=n_h3(((i+o)%per+per)%per+0.5)*2.0-1.0;let w=mix(1.0-u,u,o);r+=dot(g,f-o)*w.x*w.y*w.z;}return r;}
fn n_w(p:vec3f,per:f32)->f32{let i=floor(p);let f=fract(p);var d=1.0;for(var x=-1;x<=1;x++){for(var y=-1;y<=1;y++){for(var z=-1;z<=1;z++){let o=vec3f(f32(x),f32(y),f32(z));let h=n_h3(((i+o)%per+per)%per+7.5);let v=o+h-f;d=min(d,dot(v,v));}}}return 1.0-sqrt(d);}
fn bakeN(px:vec3f)->vec4f{let p=(px+0.5)/64.0;let per=n_g(p*4.0,4.0)+0.5*n_g(p*8.0,8.0)+0.25*n_g(p*16.0,16.0);let w4=n_w(p*4.0,4.0)*0.625+n_w(p*8.0,8.0)*0.25+n_w(p*16.0,16.0)*0.125;let w8=n_w(p*8.0,8.0)*0.625+n_w(p*16.0,16.0)*0.25+n_w(p*32.0,32.0)*0.125;return vec4f(clamp(per*0.75+0.5,0.0,1.0),w4,w8,clamp(n_g(p*16.0,16.0)*0.9+0.5,0.0,1.0));}
```

Density and march (km units):

```wgsl
fn c_rm(v:f32,a:f32,b:f32)->f32{return clamp((v-a)/(b-a),0.0,1.0);}
fn c_den(p:vec3f,h:f32,tN:texture_3d<f32>,sN:sampler,cov:f32,off:vec3f,hq:bool)->f32{
 let w=textureSampleLevel(tN,sN,vec3f(p.x+off.x,3.0,p.z+off.z)*0.021,0.0).r;let w2=textureSampleLevel(tN,sN,vec3f(p.x+off.x,9.0,p.z+off.z)*0.073,0.0).r;
 let c=clamp(cov+(w-0.5)*1.5+(w2-0.5)*0.7,0.0,1.0);if(c<=0.02){return 0.0;}
 let n=textureSampleLevel(tN,sN,(p+off)*vec3f(0.23,0.30,0.23),0.0);var b=c_rm(n.r*0.45+n.g*0.62,0.0,1.0);
 let g=smoothstep(0.0,0.10,h)*(1.0-smoothstep(0.35+0.6*c*c,1.0,h));b=c_rm(b*g,1.0-c,1.0);if(b<=0.0){return 0.0;}
 if(hq){let e=textureSampleLevel(tN,sN,(p+off*1.3)*1.15+vec3f(n.a*0.10),0.0);let e2=textureSampleLevel(tN,sN,(p+off*1.6)*3.7,0.0);let er=mix(e.g*0.55+e2.b*0.45,1.0-(e.g*0.55+e2.b*0.45),clamp(h*4.0,0.0,1.0));b=c_rm(b,er*0.42*(1.0-b*0.6),1.0);}
 return b;}
fn cloudPx(px:vec2f,tN:texture_3d<f32>,sN:sampler,sd:vec3f,cov:f32,dens:f32,bs:f32,tp:f32,off:vec3f)->vec4f{
 let uv=(px+0.5)/vec2f(2048.0,512.0);let el=uv.y*uv.y*1.5707963;let az=uv.x*6.2831853;let d=vec3f(cos(el)*sin(az),sin(el),-cos(el)*cos(az));
 let R0=6360.0;let bq=R0*d.y;let tb=-bq+sqrt(bq*bq+(R0+bs)*(R0+bs)-R0*R0);let tt=-bq+sqrt(bq*bq+(R0+tp)*(R0+tp)-R0*R0);if(tb>90.0){return vec4f(0.0,0.0,1.0,1.0);}
 let N=56.0;let dt=min(tt-tb,9.0)/N;let j=fract(52.9829189*fract(dot(px,vec2f(0.06711056,0.00583715))));var T=1.0;var Ld=0.0;var La=0.0;var dw=0.0;var ww=0.0;
 let c=dot(d,sd);let h1=(1.0-0.64)/pow(1.64-1.6*c,1.5);let h2=(1.0-0.09)/pow(1.09+0.6*c,1.5);let ph=mix(h2,min(h1,6.0),0.45);let sds=vec3f(sd.x,max(sd.y,0.06),sd.z);
 for(var i=0.0;i<N;i+=1.0){let t=tb+(i+j)*dt;let p=d*t;let r=length(p+vec3f(0.0,R0,0.0))-R0;let h=clamp((r-bs)/(tp-bs),0.0,1.0);let D=c_den(p,h,tN,sN,cov,off,true);
  if(D>0.0){var od=0.0;var s=0.06;var lt=0.0;for(var k=0;k<5;k++){lt+=s;let q=p+sds*lt;let hq=(length(q+vec3f(0.0,R0,0.0))-R0-bs)/(tp-bs);if(hq<1.0){od+=c_den(q,hq,tN,sN,cov,off,k<2)*s;}s*=1.75;}
   let tau=od*dens;let ms=exp(-tau)*ph+0.5*exp(-tau*0.35)*mix(1.0,ph,0.35)+0.25*exp(-tau*0.11);let pw=1.0-0.75*exp(-D*dens*0.35);
   let ex=D*dens;let st=exp(-ex*dt);let w=T*(1.0-st);Ld+=w*ms*mix(pw,1.0,clamp(c*0.5+0.5,0.0,1.0));La+=w*(0.35+0.65*h)*mix(1.0,0.55,D);dw+=w*t;ww+=w;T*=st;if(T<0.01){break;}}}
 return vec4f(Ld,La,exp(-(dw/max(ww,1e-4))*0.045),T);}
```

Composite in the sky shader, with atan2 seam handling left to `RepeatWrapping` on S:

```
uv    = ( atan2(d.x, -d.z) / 2PI , sqrt( asin(d.y) / (PI/2) ) )
cloud = c.R * sunE * 0.0796 * 3.5  +  c.G * cloudAmb          // I tested 2.2 and it reads a little grey. Start at 3.5 [INF]
sky'  = sky * c.A + mix( hor * (1 - c.A), cloud, c.B )
```

| Cloud type | cov | dens | base-top km | Tested |
|---|---|---|---|---|
| Fair cumulus (moods 1, 9) | .52-.56 | 18-26 | 1.4-3.0 | yes, matches image 1 |
| Thin dusk streaks (3) | .44 | 9 | 2.6-3.5 | yes, matches image 3 |
| Honey towers (5) | .66 | 22 | 1.2-4.0 | no |
| Overcast (2, 8) | 0, with `art` .9 | - | - | yes for 2 |

Optional painterly touch [INF]: before the lookup, offset `uv` by `(noise.rg - .5) * vec2(.004,.010)` at a low frequency, and soft-posterise `R` with `mix(R, (floor(R*5)+smoothstep(.35,.65,fract(R*5)))/5, .3)`. Keep it under 0.3.

### 4.2 Cloud shadows on the land **[GPU]**
A large compositional win: light patches drift over the hills. It is a colour node on the sun, so it costs two texture reads.

```js
sun.colorNode = Fn( () => {                                   // must include intensity
  const p = positionWorld.xz.add( cloudWind ).div( 620 );
  const n = texture3D( noise, vec3( p.x, .37, p.y ) ).level( 0 ).r.mul( .7 )
       .add( texture3D( noise, vec3( p.x.mul( 3.1 ), .77, p.y.mul( 3.1 ) ) ).level( 0 ).r.mul( .3 ) );
  return sunE.mul( mix( float( 1 ), smoothstep( .44, .56, n ), amount ) );   // amount .85
} )();
```

Set `colorNode` before the first render of that light. Multiply the same term into the froxel sun, so fog dims with the ground. `cloudWind` moves 5-8 m/s. Raise the lower smoothstep edge for more sun.

### 4.3 Sea of clouds below ridges **[GPU]**
A true 3D march looked superb but cost 11 ms at 1080p, 4.2 ms at half res. Baking height and light into a tiling 2D map gives the same feeling at **0.6-0.75 ms full res, about 0.15-0.2 ms half res**.

- Tile 2400 m, 1024x1024 `rgba16f`. Bake height 0.13 ms, bake light 0.57 ms. Re-bake over 16 frames in strips while `ev` (evolution) advances slowly. Drift is just `off`.
- Slab y0 = valley floor + 20, y1 = y0 + 130 worked for hills 150-300 m tall. The camera ridge should sit 15-40 m above y1.

```wgsl
fn seaH(px:vec2f,tN:texture_3d<f32>,sN:sampler,ev:f32)->vec4f{let u=(px+0.5)/1024.0;let a=textureSampleLevel(tN,sN,vec3f(u.x,ev*0.13,u.y),0.0);let b=textureSampleLevel(tN,sN,vec3f(u.x*2.0,0.37+ev*0.31,u.y*2.0),0.0);let c=textureSampleLevel(tN,sN,vec3f(u.x*6.0,0.11+ev*0.7,u.y*6.0),0.0);let e=textureSampleLevel(tN,sN,vec3f(u.x*19.0,0.71+ev*1.1,u.y*19.0),0.0);
 let big=smoothstep(0.30,0.85,a.r*0.55+b.g*0.65);let puff=clamp((c.g-0.25)*1.7,0.0,1.0);let fine=clamp((e.g-0.25)*1.7,0.0,1.0);let H=0.08+big*0.52+puff*(0.14+0.20*big)+fine*(0.03+0.07*big);return vec4f(clamp(H,0.0,1.0),0.0,0.0,1.0);}
// R height, G sun visibility * wrapped lambert, B ambient access, A soft sun
fn seaL(px:vec2f,tH:texture_2d<f32>,sH:sampler,sd:vec3f,thick:f32,tile:f32)->vec4f{let u=(px+0.5)/1024.0;let H=textureSampleLevel(tH,sH,u,0.0).r;var od=0.0;var s=3.0;var t=0.0;let sl=normalize(vec3f(sd.x,max(sd.y,0.2),sd.z));for(var i=0;i<14;i++){t+=s;let h=textureSampleLevel(tH,sH,u+sl.xz*t/tile,0.0).r;od+=clamp((h-H)*thick-sl.y*t,0.0,30.0)/30.0*s;s*=1.3;}
 var m=0.0;for(var k=0;k<16;k++){let a=f32(k)*2.39996;let r=5.0+f32(k)*6.0;m+=textureSampleLevel(tH,sH,u+vec2f(cos(a),sin(a))*r/tile,0.0).r;}m/=16.0;
 let e=2.0/1024.0;let gx=textureSampleLevel(tH,sH,u+vec2f(e,0.0),0.0).r-textureSampleLevel(tH,sH,u-vec2f(e,0.0),0.0).r;let gz=textureSampleLevel(tH,sH,u+vec2f(0.0,e),0.0).r-textureSampleLevel(tH,sH,u-vec2f(0.0,e),0.0).r;let n=normalize(vec3f(-gx*thick/(2.0*e*tile),1.0,-gz*thick/(2.0*e*tile)));let wrap=clamp(dot(n,sl)*0.75+0.25,0.0,1.0);
 return vec4f(H,exp(-od*0.05)*wrap,clamp(0.55+(H-m)*3.0,0.12,1.0),exp(-od*0.012));}
fn cloudSea(cp:vec3f,wp:vec3f,sceneT:f32,px:vec2f,y0:f32,y1:f32,dens:f32,off:vec2f,tH:texture_2d<f32>,sH:sampler,sd:vec3f,sunE:vec3f,amb:vec3f,hor:vec3f,airD:f32,tile:f32)->vec4f{
 let d=normalize(wp-cp);var a=0.0;var b=min(sceneT,14000.0);if(abs(d.y)<1e-4){if(cp.y>y1||cp.y<y0){return vec4f(0.0);}}else{let t0=(y0-cp.y)/d.y;let t1=(y1-cp.y)/d.y;a=max(0.0,min(t0,t1));b=min(b,max(t0,t1));}if(b<=a){return vec4f(0.0);}
 let j=fract(52.9829189*fract(dot(px,vec2f(0.06711056,0.00583715))));var T=1.0;var L=vec3f(0.0);var dw=0.0;let c=dot(d,sd);let ph=mix(0.8,min(3.0,0.64/pow(1.36-1.2*c,1.5)),0.4);let iy=1.0/max(abs(d.y),0.03);var t=a+j*2.0;
 for(var i=0;i<28;i++){if(t>=b){break;}let p=cp+d*t;let m=textureSampleLevel(tH,sH,(p.xz+off)/tile,0.0);let top=y0+(y1-y0)*m.r;let gap=p.y-top;let soft=5.0+t*0.006;var dt=clamp(gap*0.55*iy,2.5+t*0.006,60.0+t*0.12);dt=min(dt,b-t+0.01);
  let D=clamp((soft*0.5-gap)/soft,0.0,1.0);if(D>0.0){dt=min(dt,soft*0.9);let dep=exp(-max(0.0,-gap)*0.05);let sun=m.g*ph*1.35+0.30*m.a;let S=(sunE*0.0795775*4.2*sun+amb*m.b)*mix(0.6,1.0,dep);let st=exp(-D*dens*dt);let w=T*(1.0-st);L+=S*w;dw+=t*w;T*=st;if(T<0.03){break;}}
  t+=dt;}
 let A=1.0-T;if(A>0.0){L/=max(A,1e-3);}let A2=smoothstep(0.0,0.97,A);let fz=exp(-(dw/max(A,1e-3))*airD*2.2);return vec4f(mix(hor,L,fz)*A2,A2);}
```

Tested values: `dens .12`, `amb (1.9,2.05,2.2)`, `airD 9e-5`. Draw as a transparent back-side sphere, `depthTest:false`, premultiplied (`OneFactor / OneMinusSrcAlpha`), scene distance from `viewportDepthTexture()`.

Known flaw: the line where cloud meets mountain is too crisp. Fix **[INF]**: multiply `D` by `smoothstep(0.0, 40.0, sceneT - t)`.

Skip the mesh when the camera is under `y0`. When the walker descends *into* the slab, fade the mesh out over 30 m and raise froxel fog density to `.05` over the same distance, so you walk into the cloud.

---

## 5. The air volume: fog, aerial perspective and light shafts in one

### 5.1 Layout
- 160 x 90 x 64, `rgba16f`, two history volumes + one integrated volume = 22 MB.
- Depth: `z(w) = 0.5 * exp(w * 8.9872)`, so 0.5 m to 4 km. Slice thickness: 0.8 m at 5 m, 3 m at 20 m, 6 m at 40 m, 15 m at 100 m. Past 4 km the last slice is reused.
- Sucker Punch used 128x64x64 with exponential slices from 10 cm to 100 km, about 0.5 ms on PS4 (Patry, SIGGRAPH 2021). Same idea, and our numbers land close.

### 5.2 Density

```
sigma_fog(p) = dens * biome.a * exp( -max(p.y - y0, 0) * k ) * noiseMod(p)
noiseMod     = mix( 1, clamp((n - .34) * 3.2, 0, 2.2), nz * exp(-dist * .004) )
n            = .65 * N.r(p * (.021,.045,.021) + wind) + .35 * N.r(p * (.077,.12,.077) - drift)
sigma_air    = airD * exp( -max(p.y,0) / 1200 )
```

For valleys that hold a flat fog lake, swap the exponential for Sucker Punch's sigmoid: `d(h) = mix(d0, d1, 0.5*h*|h|/(h*h + ks*ks) + 0.5)`, `ks` 4-10 m, `h = p.y - layerHeight`. I added the sign via `h*|h|`; the published form uses `h*h` [INF].

### 5.3 Lighting in fog

```
phase = mix( HG(g), 1, .25 ) / 4PI                g = .55 (open) to .60 (forest)
S     = tint * sigma_fog * ( sunE * shadow * phase + fogAmb * .35 )
      + airTint * sigma_air * ( sunE * 3/(16PI) * (1 + cos^2) + fogAmb )
```

Per slice, energy conserving: `L += T * S * (1 - exp(-sigma*dz)) / sigma`, then `T *= exp(-sigma*dz)`.

### 5.4 Inject pass **[GPU]** 0.49 ms

```wgsl
fn airInject(id:vec3u,tSh:texture_depth_2d,tN:texture_3d<f32>,sN:sampler,tA:texture_2d<f32>,sA:sampler,tH:texture_3d<f32>,sH:sampler,cp:vec3f,rt:vec3f,up:vec3f,fw:vec3f,pvp:mat4x4f,sm:mat4x4f,sd:vec3f,sunE:vec3f,amb:vec3f,jit:vec4f,dens:f32,k:f32,y0:f32,air:vec3f,airD:f32,g:f32,nz:f32,time:f32,hist:f32)->vec4f{
 let dim=vec3f(160.0,90.0,64.0);let NN=0.5;let LF=8.9872;
 let uvw=(vec3f(id)+0.5+jit.xyz)/dim;let uv0=(vec3f(id)+0.5)/dim;
 let n=vec2f(uvw.x*2.0-1.0,1.0-uvw.y*2.0);let zv=NN*exp(uvw.z*LF);let dir=fw+rt*n.x+up*n.y;let p=cp+dir*zv;let vd=normalize(dir);
 let A=textureSampleLevel(tA,sA,p.xz/2048.0+0.5,0.0);                               // biome air map: rgb tint, a density
 let nn=textureSampleLevel(tN,sN,p*vec3f(0.021,0.045,0.021)+vec3f(time*0.012,0.0,time*0.007),0.0).r*0.65+textureSampleLevel(tN,sN,p*vec3f(0.077,0.12,0.077)-vec3f(0.0,time*0.01,0.0),0.0).r*0.35;
 let fadeN=nz*exp(-zv*0.004);let mod1=mix(1.0,clamp((nn-0.34)*3.2,0.0,2.2),fadeN);
 let hf=exp(-max(p.y-y0,0.0)*k);let sF=dens*A.a*hf*mod1;let sAir=airD*exp(-max(p.y,0.0)/1200.0);let st=sF+sAir;
 var sh=1.0;let sc=sm*vec4f(p,1.0);let c=sc.xyz/sc.w;let suv=vec2f(c.x,1.0-c.y);        // sm = light.shadow.matrix, y flips
 if(all(suv>vec2f(0.0))&&all(suv<vec2f(1.0))&&c.z<1.0){let q=textureLoad(tSh,vec2i(suv*2048.0),0);sh=select(0.0,1.0,c.z<=q+0.0008);}
 let ct=dot(vd,sd);let g2=g*g;let ph=mix((1.0-g2)/pow(max(1e-3,1.0+g2-2.0*g*ct),1.5),1.0,0.25)*0.0795775;
 let S1=A.rgb*sF*(sunE*sh*ph+amb*0.35)+air*sAir*(sunE*0.0597*(1.0+ct*ct)+amb);
 var o=vec4f(S1,st);
 if(hist>0.0){let zc=NN*exp(uv0.z*LF);let n0=vec2f(uv0.x*2.0-1.0,1.0-uv0.y*2.0);let pc=cp+(fw+rt*n0.x+up*n0.y)*zc;let h=pvp*vec4f(pc,1.0);let hu=vec3f(h.x/h.w*0.5+0.5,0.5-h.y/h.w*0.5,log(max(h.w,NN)/NN)/LF);
  if(all(hu>=vec3f(0.0))&&all(hu<=vec3f(1.0))){o=mix(o,textureSampleLevel(tH,sH,hu,0.0),hist);}}
 return o;}
```

Integrate pass 0.18 ms **[GPU]**. The `.toVar()` calls are load-bearing:

```js
const mkIntegrate = src => Fn( () => {
  const L = vec3( 0 ).toVar(), Tr = float( 1 ).toVar(), zp = float( 0 ).toVar();
  const uv = globalId.xy.toVec2().add( .5 ).div( vec2( 160, 90 ) ).toVar();
  const n = vec2( uv.x.mul( 2 ).sub( 1 ), uv.y.mul( - 2 ).add( 1 ) ).toVar();
  const len = F.fw.add( F.rt.mul( n.x ) ).add( F.up.mul( n.y ) ).length().toVar();
  Loop( { start: int( 0 ), end: int( 64 ), type: 'int' }, ( { i } ) => {
    const zf = exp( float( i ).add( 1 ).div( 64 ).mul( 8.9872 ) ).mul( .5 ).toVar();
    const dz = zf.sub( zp ).mul( len ).toVar();                // <- without toVar() this is always 0
    zp.assign( zf );
    const s = texture3DLoad( src, uvec3( globalId.xy, i ) ).toVar();
    const st = max( s.a, 1e-7 ).toVar(), tr = exp( st.mul( dz ).negate() ).toVar();
    L.addAssign( s.rgb.mul( tr.oneMinus() ).div( st ).mul( Tr ) ); Tr.mulAssign( tr );
    textureStore( airInt, uvec3( globalId.xy, i ), vec4( L, Tr ) ).toWriteOnly();
  } );
} )().compute( [ 20, 12, 1 ], [ 8, 8, 1 ] );
```

Hook-up:

```js
const airAt = ( suv, viewZpos ) => texture3D( airInt, vec3( suv, log( max( viewZpos, .5 ).div( .5 ) ).div( 8.9872 ).sub( .5 / 64 ) ) ).level( 0 );
scene.fogNode = Fn( () => { const a = airAt( screenUV, positionView.z.negate() ).toVar();
  return vec4( output.rgb.mul( a.a ).add( a.rgb ), output.a ); } )();
```

Per frame: basis vectors `rt = right * tan(fov/2) * aspect`, `up = up * tan(fov/2)`, `fw = forward`. Jitter = Halton(2,3,5) - .5 over 16 frames. `hist = .9`, 0 on the first frame and after a teleport. Build **two** inject kernels (B to A, A to B) and alternate; the integrate pass reads whichever was just written.

Notes:
- The volume texture is created with `new THREE.Storage3DTexture(160,90,64)`, `HalfFloatType`, `RGBAFormat`, linear filters, `generateMipmaps = false`. Import `storageTexture3D`/`texture3D`/`texture3DLoad` from `three/tsl`.
- Inject runs before the shadow map of the *current* frame, so it reads last frame's shadow. Invisible at walking speed.
- **Cascades** [INF]: pass all three `csm.lights[i].shadow.map.depthTexture` and matrices, loop from the tightest, take the first whose uv is inside `[.02,.98]`. Maps exist only after the first shadow render, so build the kernels after one warm-up frame.
- **Additive materials** must not use `fogNode`. Set `material.fog = false` and multiply their colour by `a.a` only.
- **Local fog volumes**: do them in the air map first. For hero spots add up to 8 ellipsoids in a `uniformArray(vec4 centreRadius)`: `sF += d_i * smoothstep(1., .4, length((p - c_i) / r_i)) * mod1`. Estimated +0.1 ms **[INF]**.
- **Shaft strength** is contrast between lit and shadowed fog. If shafts look weak, *lower* `fogAmb` before you raise density.

### 5.5 What the shaft needs from the world
Image 6 works because of a gap in the canopy, a dark mass behind the beam, and the sun 15-40 deg off the view axis. Place clearings so the path approaches with the sun at 15-60 deg to the side, elevation 18-26 deg. In my test scene (420 trees, sun 20 deg up, 14 deg off axis) shafts read instantly.

---

## 6. Tone mapping and grade

### 6.1 Why AgX **[CPU]**
Same scene values through three's three operators, exposure 1:

| Input | AgX | ACES | Neutral |
|---|---|---|---|
| grey .02 | `#252525` | `#151515` | `#080808` |
| grey .18 | `#808080` | `#7f7f7f` | `#696969` |
| grey 1.0 | `#cacaca` | `#e2e2e2` | `#f0f0f0` |
| grey 4.0 | `#efefef` | `#fafafa` | `#fdfdfd` |
| low sun glow (5.55,1.97,.38) | `#f9e1c3` | `#fff3d5` | `#feccb0` |
| sunny haze (3.79,2.10,.90) | `#f0e1ce` | `#faf3e5` | `#fdd6b2` |
| yellow flower (1.1,.75,.05) | `#d0bd7d` | `#e9d971` | `#f3cd35` |

ACES bleaches a low sun and crushes shade. Neutral clips clouds early and leaves blacks hard. AgX keeps five stops of cloud detail and gives the open shadows seen in the references. Its weakness is flat, pale midtones, which `pow 1.1-1.35` and `sat 1.05-1.22` fix. For comparison, Filament's "Punchy" is power 1.35, sat 1.4 and "Golden" is slope (1,.9,.5), power .8, sat 1.3.

### 6.2 The grade function **[GPU]** (under 0.15 ms)
Set `renderPipeline.outputColorTransform = false`. This function does exposure, vignette, AgX, look, sRGB encode, lift/gain and grain.

```wgsl
fn filmGrade(hdr:vec3f,ev:f32,lift:vec3f,gain:vec3f,pw:f32,sat:f32,uv:vec2f,px:vec2f,vig:f32,grain:f32,seed:f32)->vec3f{
 let S2R=mat3x3f(vec3f(0.6274,0.0691,0.0164),vec3f(0.3293,0.9195,0.0880),vec3f(0.0433,0.0113,0.8956));
 let R2S=mat3x3f(vec3f(1.6605,-0.1246,-0.0182),vec3f(-0.5876,1.1329,-0.1006),vec3f(-0.0728,-0.0083,1.1187));
 let IN=mat3x3f(vec3f(0.856627153,0.137318973,0.111898213),vec3f(0.095121241,0.761241991,0.076799419),vec3f(0.048251606,0.101439036,0.811302368));
 let OU=mat3x3f(vec3f(1.127100582,-0.141329763,-0.141329763),vec3f(-0.110606643,1.157823702,-0.110606643),vec3f(-0.016493939,-0.016493939,1.251936407));
 let q=(uv-0.5)*vec2f(1.7778,1.0);let vg=1.0/pow(1.0+dot(q,q)*vig,2.0);                        // natural falloff, before the curve
 var v=IN*(S2R*(max(hdr,vec3f(0.0))*ev*vg));v=clamp((log2(max(v,vec3f(1e-10)))+12.47393)/16.5,vec3f(0.0),vec3f(1.0));
 let x2=v*v;let x4=x2*x2;v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+0.4298*x2+0.1191*v-0.00232;
 v=pow(max(v,vec3f(0.0)),vec3f(pw));let l=dot(v,vec3f(0.2126,0.7152,0.0722));v=vec3f(l)+sat*(v-l);  // gamma = 1/pw
 v=pow(max(OU*v,vec3f(0.0)),vec3f(2.2));v=clamp(R2S*v,vec3f(0.0),vec3f(1.0));
 v=select(1.055*pow(v,vec3f(0.4166667))-0.055,12.92*v,v<=vec3f(0.0031308));
 v=lift+v*(gain-lift);                                                                        // black = lift, white = gain, exactly
 var h=fract(vec3f(px.xyx)*vec3f(0.1031,0.1030,0.0973)+seed);h+=dot(h,h.yzx+33.33);
 let n=fract((h.x+h.y)*h.z)+fract((h.y+h.z)*h.x)-1.0;let lu=dot(v,vec3f(0.2126,0.7152,0.0722));       // triangular noise
 return clamp(v+n*grain*(0.35+0.65*4.0*lu*(1.0-lu)),vec3f(0.0),vec3f(1.0));}
```

Usage: `rp.outputNode = vec4( filmGrade( { hdr: sceneTex.rgb.add( bloomNode.rgb ), ... , px: screenCoordinate.xy, seed } ), 1 )`.

- `vig .22`: corner falloff about 30 %. `grain .012-.022`: also dithers 8-bit gradients, so never go under .006.
- Grain eats bitrate in screen recordings. Ship `.014` as default and a "clean" toggle.
- If a TAA or upscale pass is used, this runs **after** it, at output resolution.

**Lesson from fitting:** putting the warm cast in `gain` forces absurd complementary skies (a blue of 23 to get a cream sky). Colour belongs in sun, sky and fog. `lift` tints shade; `gain` stays within about .83-1.0.

### 6.3 Bloom and halation **[SRC, cost GPU]**

```js
const bl = bloom( sceneTex, .12, .6, 1 );       // strength, radius, threshold
bl.smoothWidth.value = .8 / ev;  bl.threshold.value = 1.1 / ev;   // threshold is on un-exposed radiance: rescale when ev moves
[ [1,1,1], [1,.92,.85], [1,.80,.62], [1,.62,.40], [1,.50,.28] ].forEach( ( c, i ) => bl.bloomTintColors[ i ].set( ...c ) );
```

Wide mips tinted orange-red give film halation around the sun and lit leaf edges for free. The tints are [INF].

---

## 7. Mood table

All colours are **scene-linear, before exposure**, with `E0 = 10`. They were solved by numerically inverting section 6.2 against the measured palettes. Sky and fog targets round-trip to 0 code error **[CPU]**. Lit and shaded ground with plausible albedos land within about 25 codes per channel, usually under 12. The fitted sun intensity came out at 0.75-1.4x the physical value for 9 of 12 moods (2, 8 and 11 are the exceptions), a good sign that the set is coherent.

`Az` = sun azimuth relative to the main view of that area, since the world azimuth is fixed: 0 is into the sun, 90 is side light.

### 7.1 Light and sky

| Mood (ref) | Elev | Az | sunE RGB | Fill E, colour | Sky top | Sky horizon | art / gain / pw |
|---|---|---|---|---|---|---|---|
| **1 Bench Hill** (1) * | 34 | 60 | 9.0, 7.8, 6.3 | 1.4 (.75,.95,1.20) | .133 .513 1.497 | 1.10 2.00 2.68 | .75 / 2.6 / .45 |
| **2 Cloud Sea** (2) * | 14 | 70 | 3.4, 2.5, 1.5 | 3.2 (.95,1,1.05) | 4.22 3.76 3.45 | 2.61 2.73 2.79 | .90 / 1.5 / .60 |
| **3 Flower Dusk** (3) * | 6 | 25 | 6.4, 3.2, 1.15 | 1.3 (1.10,.95,.95) | 1.51 1.53 1.81 | 4.41 1.90 1.51 | .85 / 2.0 / .42 |
| **4 Golden Hillside** (4) | 11 | 100 | 7.6, 5.1, 2.7 | 1.5 (.95,1,.95) | .632 .645 .554 | 1.11 .904 .583 | .70 / 1.5 / .50 |
| **5 Honey Valley** (5) | 10 | 15 | 10.1, 6.6, 3.3 | 2.6 (1.10,1,.70) | 13.6 7.30 3.50 | 8.76 4.73 1.38 | .85 / 2.5 / .55 |
| **6 Misty Forest** (6) * | 20 | 14 | 8.4, 6.7, 4.6 | 1.4 (.80,1,1.25) | .126 .150 .186 | .399 .393 .346 | .80 / 1.0 / .55 |
| **7 Deep Shade** (7) | 42 | 120 | 10.3, 9.1, 7.6 | 1.8 (.80,1.05,1) | .294 .572 1.02 | .923 1.35 1.55 | .60 / 2.0 / .50 |
| **8 Grey Garden** (8) | 38 | 90 | 2.0, 1.75, 1.45 | 3.2 (.98,1,1.03) | 2.42 2.56 2.52 | 1.52 1.77 1.84 | .95 / 1.0 / .60 |
| **9 Rock Garden** (9) | 46 | 110 | 11.7, 10.5, 8.9 | 5.1 (.85,1,1.12) | .386 1.23 2.80 | 3.21 5.44 6.35 | .65 / 2.6 / .45 |
| **10 Ember Path** (10) | 1.5 | 180 | 2.4, .55, .05 | .64 (.95,1,1.10) | .026 .032 .051 | .079 .083 .091 | .90 / 1.0 / .60 |
| **11 Birch Lake** (11) | 13 | 25 | 8.0, 5.7, 3.3 | 2.2 (1.05,1,.80) | 2.55 2.86 3.69 | 4.81 4.25 2.60 | .75 / 2.2 / .50 |
| **12 Lily Pond** (12) | 40 | 135 | 6.8, 6.0, 5.0 | 2.0 (.95,1,1.05) | .260 .342 .442 | .506 .649 .626 | .70 / 1.5 / .55 |

\* = rendered on the M4 and compared with the reference by eye. Moods 1, 2, 3 and 6 all read as the right picture. Mood 2 fitted a sun of 1.85; 3.4 looked better.

Mood 11 fitted a sun of 23 because the photo is all backlit leaves. Keep 8 and get the glow from leaf translucency instead.

Fill is irradiance on open ground. As a `HemisphereLight`, use this as intensity x colour, with a ground colour of about .35-.45x. Forest and Lily floors get further occlusion from AO.

### 7.2 Air

| Mood | Fog colour (target) | dens /m | y0 | k /m | nz | airD /m | air tint | g |
|---|---|---|---|---|---|---|---|---|
| 1 * | 1.10 2.00 2.68 | .0004 | ground | .030 | .5 | 5e-5 | .35 .60 1.0 | .55 |
| 2 * | 1.31 1.55 1.92 | .0002 | slab top | .020 | .4 | 2.2e-4 | .75 .85 1.0 | .55 |
| 3 * | 1.91 .936 .650 | .0004 | ground | .030 | .5 | 1.2e-4 | 1.0 .60 .50 | .60 |
| 4 | .048 .078 .075 | .0010 | valley | .025 | .5 | 1.5e-4 | .50 .70 .65 | .60 |
| 5 | 1.51 1.13 .461 | .0012 | valley | .015 | .4 | 2.0e-4 | 1.0 .72 .32 | .70 |
| 6 * | .260 .305 .392 | .0300 | ground+3 | .090 | .7 | 1.2e-4 | .35 .50 .80 | .60 |
| 7 | .131 .176 .168 | .0020 | ground | .080 | .5 | 6e-5 | .45 .70 .65 | .55 |
| 8 | .597 .703 .767 | .0140 | ground+2 | .040 | .6 | 2.0e-4 | .90 .97 1.0 | .40 |
| 9 | 2.00 3.36 4.04 | .0003 | ground | .040 | .3 | 6e-5 | .40 .65 1.0 | .55 |
| 10 | .019 .023 .020 | .0060 | ground+1 | .150 | .7 | 6e-5 | .60 .70 .85 | .65 |
| 11 | 1.22 1.11 .691 | .0040 | water | .180 | .8 | 1.0e-4 | 1.0 .85 .55 | .70 |
| 12 | .068 .077 .094 | .0050 | water | .250 | .8 | 4e-5 | .60 .75 .85 | .55 |

Set `fogAmb` to the fog colour and tune from there. Rows without a star are [INF] starting points. `y0` must follow the terrain, so store it in the air map instead of a global.

### 7.3 Grade

| Mood | ev | lift RGB | gain RGB | pow (gamma) | sat | bloom | exposure note |
|---|---|---|---|---|---|---|---|
| 1 | .50 | .085 .110 .095 | .955 .950 .965 | 1.22 (.82) | 1.22 | .10 | |
| 2 | .42 | .140 .180 .150 | .945 .930 .900 | 1.25 (.80) | 1.10 | .14 | |
| 3 | .55 | .150 .110 .060 | .930 .880 .860 | 1.18 (.85) | 1.18 | .16 | |
| 4 | .55 | .085 .095 .080 | .950 .905 .830 | 1.25 (.80) | 1.12 | .12 | |
| 5 | .55 | .075 .045 .005 | 1.00 .975 .840 | 1.22 (.82) | 1.22 | .22 | near-white sky is intended |
| 6 | 1.10 | .012 .045 .060 | .970 .950 .910 | 1.28 (.78) | 1.16 | .18 | |
| 7 | .60 | .065 .110 .095 | .930 .940 .880 | 1.25 (.80) | 1.08 | .08 | |
| 8 | .70 | .090 .092 .095 | .970 .975 .985 | 1.22 (.82) | .60 | .10 | let purple lilies keep full albedo |
| 9 | .42 | .060 .085 .070 | 1.00 1.00 1.00 | 1.18 (.85) | 1.15 | .08 | |
| 10 | 2.20 | .050 .048 .032 | .950 .900 .850 | 1.22 (.82) | 1.08 | .25 | lantern light: emissive 6-10, 2000 K |
| 11 | .55 | .045 .045 .020 | 1.00 .970 .930 | 1.22 (.82) | 1.18 | .18 | |
| 12 | .85 | .010 .014 .010 | .960 .960 .920 | 1.35 (.74) | 1.00 | .08 | |

---

## 8. Blending between biomes

Two layers. This split is what makes it seamless.

**A. Spatial, lives in the world.** A 512x512 `rgba16f` pair over the whole map, linear filtered:
- `air0` = fog tint rgb, density
- `air1` = y0, k, noise amount, ambient scale

The froxel pass samples these at each cell's world position, so you *see* the next biome's air from far away and walk into it. No timer, no pop. This is the detail players will not expect.

**B. Camera-global.** Sun colour, sky, fill, cloud coverage, exposure, grade. Weights come from a CPU copy of the biome map sampled at the walker.

```js
// 1. raw weights: bilinear biome weights at the walker + a 25 m lead in the walking direction
// 2. shape:       w = smoothstep over a 90-160 m border, then normalise. At 1.45 m/s that is 60-110 s
// 3. time filter: critically damped, frame-rate independent
w_i += ( target_i - w_i ) * ( 1 - Math.exp( - dt / tau ) );     // tau 5 s

// 4. mix. Everything multiplicative is mixed in log space
const logMix = key => Math.exp( sum( w_i * Math.log( Math.max( mood[ i ][ key ], 1e-4 ) ) ) );
//   log:    ev, sunE.rgb, top.rgb, hor.rgb, fog.rgb, fill, dens, airD, k
//   linear: lift, gain, pow, sat, art, gain, pw, bloom, cov, nz, g
```

Why log: displayed exposure is `log2(ev * radiance)`. With both in log space, the displayed level is exactly linear in the weight, so there is **no bright or dark bump halfway**, even from ev .55 to 1.10. Linear mixing gives a visible hump.

**Exposure** is authored and never metered, so it cannot pump when you look at the sky. Add one occlusion term for the mine and dense canopy: `ev *= mix(1, 2.6, enclosure)`, with `tau` 1.2 s getting brighter outside and 2.5 s adapting to dark. `enclosure` comes from trigger volumes.

**Sun direction**
- Azimuth is fixed for the whole world, at one value per session. Biomes are placed so their paths meet it at the `Az` in 7.1.
- Elevation blends towards the biome value, but capped by how fast shadow tips crawl: `v = h * omega / sin^2(e)`. With 3 cm/s for a 10 m tree **[CPU]**:

| Elevation | 6 | 10 | 15 | 20 | 30 | 40 |
|---|---|---|---|---|---|---|
| max deg/min | .11 | .31 | .69 | 1.2 | 2.6 | 4.3 |

- So the sun cannot reach mood 3's 6 deg from noon in a normal walk. That is fine: **colour and sky follow the biome at once, the shadow angle lags**. Mood 3 at 15 deg elevation with its own colours still reads as dusk.
- Start each session at 16-22 deg, which suits most moods. A menu "time" slider may move freely, because the player asked for it.
- On teleport or "start from spawn", set everything instantly under a fade.

**Do not recompile.** All of the above are uniforms. Never toggle nodes, `outputNode`, light count or `castShadow` when crossing a border.

---

## 9. Depth of field that never annoys

Rules [INF]:
1. Off while walking. Real GoPros have near-infinite focus, and wrong focus is the most common DoF complaint.
2. Eases in over 2.5 s after 1.5 s seated. Eases out in 0.4 s on any move key.
3. Blur the far field gently (at most 4 px at 1080p) and only things nearer than 0.6 m strongly.
4. Focus distance uses a smoothed terrain raycast, `tau` 0.8 s, never a raw centre-pixel depth.

The stock node costs 1.6 ms even when nothing is blurred **[GPU]**. Compile a second `RenderPipeline` with DoF at load and switch to it when `bokehScale` is still 0, so the switch is invisible. Drive the CoC with a remapped viewZ:

```js
// stock CoC = smoothstep(0, focalLength, |(-viewZ) - focus|). With focus = 1, focalLength = 1 the remap IS the CoC input.
const d = viewZ.negate();
const nearC = smoothstep( .6, .25, d ).negate();                        // -1..0
const farC  = smoothstep( focus.mul( 1.6 ), focus.mul( 8 ), d ).mul( .55 ); // 0...55
const out   = dof( sceneTex, nearC.add( farC ).add( 1 ).negate(), 1, 1, bokeh );  // bokeh 0..4
```
[INF: formula follows from the source, not run]

---

## 10. Particles

One vertex-only system: position is a pure function of index and time, wrapped in a box around the camera. No compute, no buffers, no CPU. **6000 sprites cost nothing measurable** (1.515 against 1.525 ms) **[GPU]**.

```wgsl
fn ptPos(i:u32,cp:vec3f,box:vec3f,wind:vec3f,t:f32,sm:mat4x4f,tSh:texture_depth_2d)->vec4f{
 let k=f32(i);let s=fract(vec3f(k*0.75487766,k*0.56984029,k*0.41421356)+0.5);let s2=fract(s.yzx*17.31);
 var p=s*box+wind*t*(0.6+0.8*s2.x);p+=vec3f(sin(t*(0.31+s2.y*0.4)+s.x*40.0),0.7*sin(t*(0.23+s2.z*0.3)+s.y*40.0),cos(t*(0.27+s2.x*0.4)+s.z*40.0))*(0.25+0.35*s2.y);
 p=(fract((p-cp)/box+0.5)-0.5)*box+cp;
 let c=sm*vec4f(p,1.0);let q=vec2f(c.x,1.0-c.y);var lit=1.0;
 if(all(q>vec2f(0.0))&&all(q<vec2f(1.0))){lit=select(0.0,1.0,c.z<=textureLoad(tSh,vec2i(q*2048.0),0)+0.0008);}
 return vec4f(p,lit);}
```

`SpriteNodeMaterial` with `positionNode`, `scaleNode`; `sprite.count = N`; `frustumCulled = false`; additive; `fog = false`. The `lit` term makes dust **sparkle only inside light shafts**, which sells the beam.

Anti-flicker rule: never draw under 1.6 px. `size' = max(size, dist * 1.6/1080)`, brightness `*= (size/size')^2`. Fade in from .6 to 1.6 m and out from 8 to 12 m, so nothing hits the lens and nothing pops at the box edge. In the test these were subtle to the point of near-invisible at size 11 mm; start at 14 mm and 2x brightness.

| Type | Count | Box m | Size | Motion | Where |
|---|---|---|---|---|---|
| Pollen / dust | 4000 | 24x10x24 | 14 mm | wind .6 m/s, sway .3 m | all; x2 in 6; warm |
| Dandelion seeds | 180 | 40x14x40 | 40 mm, textured | wind 1.1 m/s, slow bob, tumbling | 1, 3, 9 |
| Falling leaves | 120 | 36x16x36 | 60 mm, lit cards | fall .7 m/s, spiral r = .5 m, 2 axis flip | 4, 6, 11 |
| Fireflies | 160 | 30x5x30 | 18 mm, emissive 4-8 | wander, pulse `pow(.5+.5*sin(t*w+ph),6)`, w = 1.2-2.4 | 10, 12 |
| Mist wisps | 24 | 60x4x60 | 6-14 m cards | .2 m/s, alpha max .10, `softParticles({distance:1.5})` | 6, 8, 11, 12 |
| Water glints | from water shader | | | | 11 |

Vertex time must be wrapped or precision dies after an hour: keep `wind * t` as a CPU-side accumulator modulo the box size [INF].

---

## 11. Cost on this M4 (1920x1080)

Method: batches of 6-200 passes, wall clock to `queue.onSubmittedWorkDone()`, best of 4-6, in the app's built-in Chromium 156. Placeholder scene: 420 trees, 10 920 leaf blobs, 180 k-triangle ground, one 2048 shadow map.

Caveats: batches keep the GPU at full clock. At a paced 60 Hz macOS lowers clocks, so a live timer may show 1.5-2x these numbers while still having headroom [INF]. Other jobs may have shared the GPU, so treat these as upper bounds.

| Pass | ms | Notes |
|---|---|---|
| Transmittance LUT 256x64 | .048 | only when haze changes |
| Multiscatter LUT 32x32 | .185 | only when haze changes |
| Sky-view LUT 192x108 | .049 | when the sun moves |
| Froxel inject 160x90x64 | .49 | |
| Froxel integrate | .18 | |
| Cloud tile 256x64 | .40 | horizon row, worst case |
| Sky dome full screen | .19 | less when occluded |
| Cloud sea, half res | .15-.20 | .6-.75 at full res; only on ridges |
| Cloud sea re-bake | .70 | spread over 16 frames = .04 |
| Bloom, half res | .41 | quarter-res start: .38, not worth it |
| Grade, grain, vignette | under .15 | by subtraction |
| 6000 dust sprites | under .02 | |
| **Always-on atmosphere** | **about 1.9** | |
| Stock DoF (seated only) | 1.63 | |
| Stock godrays 24 / 60 steps | .35 / 1.06 | rejected, reference only |
| Stock SkyMesh with / without clouds | .64 / .21 | rejected, reference only |
| Whole forest test frame | 3.65 | shadows, geometry, all of the above |
| Whole hills test frame | 2.25-2.6 | |

Memory: froxels 22 MB, two cloud maps 17 MB, sea 17 MB, noise 1 MB.

If budget runs out, in this order: froxel 128x72x64 (-35 %), cloud tile 128x64, bloom off the first mip, cloud sea at a third res. Never cut the grade, the cloud shadows or the particles.

---

## 12. Build order

1. `filmGrade` + `RenderPipeline` with `outputColorTransform = false`. Show a grey ramp; check black = lift, white = gain.
2. Mood table, log mixing, one debug key to jump between moods.
3. LUT chain + sky dome.
4. Noise bake, cloud panorama, cloud shadows.
5. Froxel volume + `fogNode`. Check with a lone tree and a low sun.
6. Bloom, particles, cloud sea, seated DoF.

Pitfalls checklist:
- [ ] `.toVar()` before any later `.assign()`
- [ ] Reversed depth flips the manual shadow compare
- [ ] Bloom threshold divided by `ev`
- [ ] Froxel history zeroed on teleport
- [ ] Additive materials: `fog = false`
- [ ] `light.colorNode` includes intensity
- [ ] Shadow depth textures exist only after a warm-up render
- [ ] Two inject kernels, not one with swapped textures
- [ ] Grade runs last, at output resolution

---

## 13. Sources

Verified by reading or running:
- three 0.188 source: `examples/jsm/objects/SkyMesh.js`, `examples/jsm/tsl/display/{GodraysNode,BloomNode,DepthOfFieldNode,FilmNode,Lut3DNode,lensDirt,depthAwareBlend}.js`, `examples/jsm/tsl/utils/{Raymarching,SoftParticles}.js`, `examples/jsm/csm/CSMShadowNode.js`, `src/nodes/display/{ToneMappingFunctions,ColorAdjustment}.js`, `src/nodes/fog/Fog.js`, `src/nodes/functions/VolumetricLightingModel.js`, `src/renderers/webgpu/nodes/WGSLNodeBuilder.js`, `src/renderers/common/{RenderPipeline,GPUTimer,Backend}.js`
- Hillaire reference shaders (MIT): https://github.com/sebh/UnrealEngineSkyAtmosphere
- WGSL port of the same (MIT), used for constants and LUT mappings: https://github.com/JolifantoBambla/webgpu-sky-atmosphere
- Hillaire SIGGRAPH 2020 slides (720p sky and atmosphere .14 ms, .31 ms total on PC; the 1.03 ms LUT figure is on the mobile side of the slide as I read it): https://blog.selfshadow.com/publications/s2020-shading-course/hillaire/s2020_pbs_hillaire_slides.pdf
- Filament AgX looks: https://github.com/google/filament/blob/main/filament/src/ToneMapper.cpp

Read through a summariser, so treat details as second-hand:
- Patry, "Real-Time Samurai Cinema", SIGGRAPH 2021 (froxel layout, sigmoid haze, illuminance-based exposure): https://advances.realtimerendering.com/s2021/jpatry_advances2021/index.html

Background, not opened in detail:
- Hillaire 2020 paper: https://sebh.github.io/publications/egsr2020.pdf
- Wronski, volumetric fog: https://bartwronski.com/publications/
- Schneider, Nubis (under 2 ms on PS4 per search summary): https://www.guerrilla-games.com/read/nubis-authoring-real-time-volumetric-cloudscapes-with-the-decima-engine
- Firewatch-style distance fog ramps, a third-party reconstruction: https://grrava.blogspot.com/2018/08

Libraries considered and not used:
- `@takram/three-atmosphere` 0.19.1 has a `/webgpu` entry, but is built for globe scale and ships 37 MB unpacked. https://github.com/takram-design-engineering/three-geospatial
- `@takram/three-clouds` 0.7.6 exports no WebGPU entry.
- `webgpu-sky-atmosphere` 1.2.0 is raw WebGPU, so it would need texture interop with three.
