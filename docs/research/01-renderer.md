# 01 - three.js 0.188 WebGPU renderer + post pipeline

Target: Chrome 159, base Mac mini M4 (10-core GPU, 16 GB), 1920x1080 @ 60 Hz. Source read: `three@0.188.0` (released 2026-12-21).

**Evidence labels.** `[SRC]` read in the installed 0.188 source. `[RUN]` executed: the code blocks marked `// file:` were extracted from this document and run in Node against a stub `GPUDevice` (appendix A). That proves the node graph builds, the WGSL text contains what is claimed, and the passes are submitted in the stated order and size. It does **not** prove the WGSL passes Tint, how it looks, or how fast it is: no real GPU was used. `[WEB]` cited page. `[EST]` my estimate.

---

## 1. Decisions

1. **WebGPURenderer, `antialias:false`, `reversedDepthBuffer:true`, no MSAA anywhere.** TAAU is the only anti-aliasing.
2. **Render the scene at S = 2/3 (1280x720) and reconstruct 1920x1080 with `taau()`.** Fallback tiers 0.58 and 0.5, high tier 0.75.
3. **One geometry pass, no pre-pass**, MRT = HDR colour + velocity (RG16F) + view normal (RGBA8). Fog, AO and sun shafts are applied afterwards in one full-screen composite *before* TAAU, so foliage overdraw never pays for fog and TAAU denoises AO and shafts for free.
4. **Every animated material writes `positionPrevious`.** This is the rule that decides whether grass ghosts (section 5).
5. **Own camera-centred shadow clipmap (3 x 2048), not `CSMShadowNode`.** Outer levels refresh every 2nd / 8th frame. Neither stock CSM nor `SunLight` can feed `GodraysNode`; the clipmap feeds our own shaft pass.
6. **Grass: compute-culled, compacted, one indexed indirect draw per LOD.** Trees, rocks, ruins: `InstancedMesh` drawn by the new **`MeshletDrawingPipeline` + `ImpostorAtlas`** (new in r187/r188), behind a flag because both are marked experimental.
7. **No SSGI, no SSR, no VXGI, no stock GodraysNode, no stock DepthOfFieldNode, no VolumeNodeMaterial.** They cost 7 to 30 ms on this GPU class.
8. **Pin `"three": "0.188.0"` exactly.** 0.189 already changes the `compileAsync` signature `[WEB migration guide]`.

---

## 2. What changed: names that will bite if written from memory

| Topic | 0.188 truth |
|---|---|
| Post class | `RenderPipeline`. `PostProcessing` is a deprecated wrapper that warns `[SRC]` |
| GPU timing | **`trackTimestamp` is removed** (warns, does nothing). Use `new THREE.GPUTimer( renderer )`: `begin()`, then `await end()` gives `{ start, end, delta }` in ms, or `null` `[SRC]` |
| Resolution | `pass.setResolutionScale( s )`; `setResolution` deprecated |
| Normal packing | `packNormalToRGB()` / `unpackRGBToNormal()` (were `directionToColor` / `colorToDirection`) |
| Soft shadows | `PCFSoftShadowMap` removed; `PCFShadowMap` is now 5-tap Vogel PCF rotated by IGN |
| Custom light nodes | `MyLight.registerNode( MyLightNode )`, not `renderer.library.addLight` |
| Struct storage | `storage( buf, Struct )` is always an array: `.element( 0 ).get( 'x' )`. `storageStruct()` keeps `.get()` |
| GTAO | `distanceExponent` / `distanceFallOff` do nothing since r186. Standard materials now use multi-bounce AO, so raise `scale` to compensate |
| Ambient lights | `HemisphereLight` / `AmbientLight` now add specular; lower intensity when `scene.environment` is also set |
| Tiled lights | `TiledLighting` removed, use `ClusteredLighting` |
| Velocity units | `velocity` is an **NDC delta, Y up**, not a UV offset. Convert with `.mul( vec2( 0.5, - 0.5 ) )` `[SRC doc comment]` |
| `compileAsync` | `renderer.compileAsync( scene, camera, targetScene, onProgress )`; `onProgress` moves into an options object in 0.189 |

New and useful in 0.187 / 0.188 addons (relevant to other reports too): `pipelines/MeshletDrawingPipeline`, `pipelines/VisibilityBufferDrawingPipeline`, `utils/ImpostorAtlas`, `objects/Impostor`, `lights/SunLight`, `generators/TerrainGenerator`, `ForestGenerator`, `TreeGenerator`, `inspector/Inspector` (per-pass GPU timeline, overdraw view, colour-grading extension). The official example **`webgpu_meshlets_impostors`** is nearly our game: 32,000 trees, triangle grass in a 300 m radius, valley mist, walking, CSM. Read it before writing vegetation: https://github.com/mrdoob/three.js/blob/r188/examples/webgpu_meshlets_impostors.html

---

## 3. Frame graph (submission order confirmed by `[RUN]`)

| # | Pass | Size | Format | Needs | Source |
|---|---|---|---|---|---|
| 0 | Compute: instance reset + cull, particles, interaction map | - | storage | unjittered camera | own |
| 1 | Shadow clip 0 every frame, clip 1 on odd ticks, clip 2 every 8th | 2048² each | depth24plus | - | own node |
| 2 | **Scene** (opaque front-to-back, alpha-tested, sky dome last, small transparents) | 1280x720 | RGBA16F + RG16F velocity + RGBA8 normal, D32F | jitter applied by TAAU | `pass()` |
| 3 | GTAO, 12 samples, temporal | 960x540 | R8 | depth, normal | `GTAONode` |
| 4 | Sun shafts, 20 steps | 640x360 | RGBA16F | depth, shadow maps | `rtt()` |
| 5 | **Lit composite**: AO + height fog + shafts | 1280x720 | RGBA16F | 2, 3, 4 | `rtt()` |
| 6 | **TAAU** + depth copy | 1920x1080 | RGBA16F | 5, depth, velocity | `TAAUNode` |
| 7 | Bloom, 5 levels, 12 draws | 960x540 down to 60x33 | RGBA16F | 6 | `BloomNode` |
| 8 | **Lens + grade**: motion blur and DoF gather *or* RCAS sharpen, bloom, exposure, vignette, AgX, sRGB, LUT, grain, dither | 1920x1080 canvas | BGRA8 | 6, 7, velocity, depth | `RenderPipeline.outputNode` |

Why this order:
- AO, fog and shafts are noisy or low resolution, so they go **before** TAAU. Bloom, DoF and motion blur go **after**: before it, sub-pixel highlights flicker (compare issue #35518) and blur would be reprojected.
- Motion blur before bloom is physically nicer but needs another full-res target. Skipped.
- Sharpening: `SharpenNode` (RCAS) assumes [0,1] input. On HDR its limiter term `(1 - max)/(4*min - 4)` turns sharpening off wherever a neighbour exceeds 1 `[SRC]`, and it costs a pass. The composite inlines RCAS in a reversible tone-mapped space instead.
- LUT runs after tone mapping in display space; its input must be [0,1].

---

## 4. Code

### 4.1 Renderer and loop

```js
const adapter = await navigator.gpu.requestAdapter( { powerPreference: 'high-performance' } );
const { maxBufferSize, maxStorageBufferBindingSize, maxStorageBuffersPerShaderStage } = adapter.limits;

const renderer = new THREE.WebGPURenderer( {
  canvas, antialias: false, alpha: false, reversedDepthBuffer: true, powerPreference: 'high-performance',
  requiredLimits: { maxBufferSize, maxStorageBufferBindingSize, maxStorageBuffersPerShaderStage } // otherwise you get the WebGPU defaults (128 MB bindings, 8 storage buffers)
} );
await renderer.init();
if ( renderer.backend.isWebGPUBackend !== true ) showUnsupported();      // it silently falls back to WebGL 2, which cannot run this pipeline
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;                            // enables the linear compare sampler
const MAX_ROWS = 1080;                                                   // a 4K monitor "looks like 1080p" has devicePixelRatio 2
const resize = () => { renderer.setPixelRatio( Math.min( devicePixelRatio, MAX_ROWS / innerHeight ) ); renderer.setSize( innerWidth, innerHeight ); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };

const camera = new THREE.PerspectiveCamera( 70, 16 / 9, 0.15, 8000 );
const sun = new THREE.DirectionalLight( 0xfff0d8, 3 ); sun.castShadow = true;
scene.add( sun, sun.target );
const clipmap = new ClipmapShadowNode( sun ); sun.shadow.shadowNode = clipmap;
const world = createWorldPipeline( { renderer, scene, camera, clipmap, lutTexture } );
export const uTime = uniform( 0 ), uTimePrev = uniform( 0 );             // do not use TSL `time` for vertex animation: it has no previous value

renderer.setAnimationLoop( () => {
  timer.update();
  uTimePrev.value = uTime.value;
  uTime.value += Math.min( timer.getDelta(), 1 / 20 );
  player.update();                                                       // moves the camera; FOV changes call camera.updateProjectionMatrix() HERE, never inside a render callback
  camera.updateMatrixWorld();
  skyDome.position.copy( camera.position );
  grass.update( renderer, camera );                                      // compute, while the projection is unjittered
  world.u.sunDir.value.copy( sun.position ).normalize();
  world.render();
} );
```

- Keep the `depth` option at its default `true`. With `depth:false`, `compileAsync()` builds scene pipelines without a depth format and all of them are rebuilt synchronously on the first frame `[RUN]`. The default costs one unused D32F attachment on the canvas pass.
- **Teleport or camera cut:** set `u.shutter = 0` and `uTimePrev = uTime` for that frame, otherwise one frame of garbage motion blur.
- `camera` must be the same object everywhere: `uniform( camera.matrixWorld )` keeps a live reference.

### 4.2 Shadow clipmap

```js
// file: shadows/ClipmapShadowNode.js
import * as THREE from 'three/webgpu';
import { Fn, If, abs, float, max, smoothstep, vec2, vec4, uv, frameId, interleavedGradientNoise, screenCoordinate, vogelDiskSample, reference, texture, normalWorld, shadow, shadowPositionWorld, lightShadowMatrix } from 'three/tsl';

// PCF with a per-frame rotation, resolved by TAAU. Same signature as the built-in filters.
export const temporalPCF = ( taps = 5 ) => Fn( ( { depthTexture, shadowCoord, shadow: s } ) => {
  const texel = float( 1 ).div( reference( 'mapSize', 'vec2', s ) ).mul( reference( 'radius', 'float', s ) );
  const phi = interleavedGradientNoise( screenCoordinate.xy.add( float( frameId.mod( 64 ) ).mul( 5.588238 ) ) ).mul( 6.2831853 );
  let sum = float( 0 );
  for ( let i = 0; i < taps; i ++ ) sum = sum.add( texture( depthTexture, shadowCoord.xy.add( vogelDiskSample( i, taps, phi ).mul( texel ) ) ).compare( shadowCoord.z ) );
  return sum.div( taps );
} );

// Camera-centred shadow clipmap: rotation invariant, so outer levels can be refreshed every N frames,
// and the levels also cover the space the volumetric shafts march through.
export class ClipmapShadowNode extends THREE.ShadowBaseNode {

  static get type() { return 'ClipmapShadowNode'; }

  constructor( light, { radii = [ 14, 50, 200 ], every = [ 1, 2, 8 ], mapSizes = [ 2048, 2048, 2048 ], reach = 300 } = {} ) {
    super( light );
    this.radii = radii; this.every = every; this.reach = reach;
    this.viewCamera = null; this._frameId = - 1; this._tick = 0;
    this.lights = radii.map( ( r, i ) => {
      const l = new THREE.Object3D(); l.name = `Clip ${ i }`; l.castShadow = true; l.target = new THREE.Object3D();
      const s = l.shadow = light.shadow.clone();
      const texel = 2 * r / mapSizes[ i ];
      s.mapSize.setScalar( mapSizes[ i ] );
      Object.assign( s.camera, { left: - r, right: r, top: r, bottom: - r, near: 1, far: reach * 2 } );
      s.camera.updateProjectionMatrix();
      s.normalBias = texel * 1.5; s.bias = - 0.0002; s.radius = [ 2.5, 1.75, 1.25 ][ i ] ?? 1;
      s.filterNode = temporalPCF( 5 );
      s.autoUpdate = false; s.needsUpdate = true;
      return l;
    } );
    this._nodes = this.lights.map( ( l ) => shadow( l, l.shadow ) );
    this._m = new THREE.Matrix4(); this._mi = new THREE.Matrix4(); this._c = new THREE.Vector3(); this._d = new THREE.Vector3();
  }

  build( builder ) { builder.addSequentialNode( this ); return super.build( builder ); } // our updateBefore() must run before the child shadow nodes

  setup( builder ) {
    this.viewCamera = builder.camera;
    return Fn( ( b ) => {
      this.setupShadowPosition( b );
      normalWorld.toVar();                                   // evaluate outside the If blocks, see three.js #35805
      const p = vec4( shadowPositionWorld, 1 ).toVar();
      const lit = float( 0 ).toVar(), rest = float( 1 ).toVar();
      this.lights.forEach( ( l, i ) => {
        const q = lightShadowMatrix( l ).mul( p ).xy.sub( 0.5 ).abs().mul( 2 );
        const a = smoothstep( 0.86, 0.97, max( q.x, q.y ) ).oneMinus().mul( rest ).toVar();
        If( a.greaterThan( 0 ), () => { lit.addAssign( this._nodes[ i ].mul( a ) ); rest.subAssign( a ); } );
      } );
      return lit.add( rest );                                // beyond the last level: lit, multiply a baked terrain shadow here
    } )();
  }

  updateBefore( frame ) {
    if ( frame.renderer._precompilationState !== null || this._frameId === frame.frameId || this.viewCamera === null ) return;
    this._frameId = frame.frameId; this._tick ++;
    const { light } = this;
    this._d.setFromMatrixPosition( light.matrixWorld ).sub( this._c.setFromMatrixPosition( light.target.matrixWorld ) ).normalize(); // towards the sun
    this.lights.forEach( ( l, i ) => {
      const s = l.shadow, first = l.parent === null;
      if ( first ) light.parent.add( l, l.target );
      if ( ! first && ( this._tick + i ) % this.every[ i ] !== 0 ) return;   // keep the old matrix together with the old map
      const texel = 2 * this.radii[ i ] / s.mapSize.width;
      this._m.lookAt( this._d, this._c.set( 0, 0, 0 ), THREE.Object3D.DEFAULT_UP ); this._mi.copy( this._m ).invert();
      this._c.setFromMatrixPosition( this.viewCamera.matrixWorld ).applyMatrix4( this._mi );
      this._c.x = Math.round( this._c.x / texel ) * texel; this._c.y = Math.round( this._c.y / texel ) * texel;
      this._c.applyMatrix4( this._m );
      l.target.position.copy( this._c ); l.position.copy( this._c ).addScaledVector( this._d, this.reach );
      l.updateMatrixWorld(); l.target.updateMatrixWorld();
      s.needsUpdate = true;
    } );
  }

  dispose() { for ( const l of this.lights ) { l.removeFromParent(); l.target.removeFromParent(); } this._nodes.forEach( ( n ) => n.dispose() ); super.dispose(); }

}
```

`[RUN]` Shadow maps rendered on ten consecutive frames: `3 1 2 1 2 2 2 1 2 1`. Levels 1 and 2 never land on the same frame. Texel sizes: 1.4 cm, 4.9 cm, 19.5 cm. Beyond 200 m multiply in a baked terrain shadow and use impostor or blob shadows. Move the sun slowly: each level picks up the new direction at its own next refresh.

### 4.3 The pipeline

```js
// file: render/createWorldPipeline.js
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, abs, bool, clamp, dot, exp, exp2, float, ivec2, max, min, mix, pow, select, smoothstep, vec2, vec3, vec4,
  pass, mrt, output, velocity, rtt, sample, texture, texture3D, uniform, renderOutput, luminance,
  screenUV, screenCoordinate, frameId, interleavedGradientNoise, vogelDiskSample, rand,
  normalView, packNormalToRGB, unpackRGBToNormal, getViewPosition, lightShadowMatrix
} from 'three/tsl';
import { taau } from 'three/addons/tsl/display/TAAUNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { lut3D } from 'three/addons/tsl/display/Lut3DNode.js';

export function createWorldPipeline( { renderer, scene, camera, clipmap, lutTexture, scale: S = 2 / 3 } ) {

  const u = {
    camWorld: uniform( camera.matrixWorld ), projInv: uniform( camera.projectionMatrixInverse ), camPos: uniform( new THREE.Vector3() ), // live references
    sunDir: uniform( new THREE.Vector3( 0, 1, 0 ) ), sunColor: uniform( new THREE.Color( 1, 0.85, 0.65 ) ),
    fogColor: uniform( new THREE.Color( 0.55, 0.66, 0.8 ) ), fogDensity: uniform( 0.0012 ), fogFalloff: uniform( 0.02 ), fogBase: uniform( 0 ),
    shaftDensity: uniform( 0.012 ), shaftGain: uniform( 1 ), aoStrength: uniform( 1 ),
    focus: uniform( 8 ), aperture: uniform( 0 ), shutter: uniform( 0.5 ), sharpness: uniform( 0.6 ),
    exposure: uniform( 1 ), grain: uniform( 0.02 ), vignette: uniform( 0.25 ), lutAmount: uniform( 1 )
  };

  // 1. scene @ S: HDR colour WITHOUT fog + velocity (RG16F) + view normal (RGBA8, alpha = AO weight per material)
  const scenePass = pass( scene, camera, { samples: 0 } );
  scenePass.name = 'Scene';
  scenePass.setResolutionScale( S );
  scenePass.setMRT( mrt( { output, normal: vec4( packNormalToRGB( normalView ), 1 ), velocity } ) );
  const tColor = scenePass.getTextureNode( 'output' ), tDepth = scenePass.getTextureNode( 'depth' );
  const tVel = scenePass.getTextureNode( 'velocity' ), tNormal = scenePass.getTextureNode( 'normal' );
  scenePass.getTexture( 'normal' ).type = THREE.UnsignedByteType;      // before the first render
  scenePass.getTexture( 'velocity' ).format = THREE.RGFormat;

  // 2. GTAO @ 0.5 of the OUTPUT size (the node sizes itself from the drawing buffer, not from its inputs)
  const gtao = ao( tDepth, sample( ( uv ) => unpackRGBToNormal( tNormal.sample( uv ).rgb ) ), camera );
  gtao.resolutionScale = 0.5; gtao.useTemporalFiltering = true;
  gtao.samples.value = 12; gtao.radius.value = 0.6; gtao.thickness.value = 1; gtao.scale.value = 1.3;

  // 3. sun shafts @ S / 2, raymarched through the shadow clipmap
  const ign = interleavedGradientNoise( screenCoordinate.xy.add( float( frameId.mod( 64 ) ).mul( 5.588238 ) ) );
  const worldRay = ( uv ) => u.camWorld.mul( vec4( getViewPosition( uv, tDepth.sample( uv ).r, u.projInv ), 1 ) ).xyz.sub( u.camPos );
  const sunVisibility = ( p ) => {
    const vis = float( 1 ).toVar(), done = bool( false ).toVar();
    for ( const light of clipmap.lights ) {
      const sc = lightShadowMatrix( light ).mul( vec4( p, 1 ) ).xyz.toVar();
      const inside = sc.greaterThan( 0.002 ).all().and( sc.lessThan( 0.998 ).all() );
      If( done.not().and( inside ), () => {
        vis.assign( texture( light.shadow.map.depthTexture, vec2( sc.x, sc.y.oneMinus() ) ).compare( sc.z ) );
        done.assign( true );
      } );
    }
    return vis;
  };
  const STEPS = 20, MAX_T = 140;
  const shafts = rtt( Fn( () => {
    const ray = worldRay( screenUV ).toVar(), dist = ray.length().toVar(), dir = ray.div( dist ).toVar();
    const dt = min( dist, MAX_T ).div( STEPS ).toVar();
    const L = float( 0 ).toVar(), T = float( 1 ).toVar();
    Loop( STEPS, ( { i } ) => {
      const p = u.camPos.add( dir.mul( float( i ).add( ign ).mul( dt ) ) ).toVar();
      const tau = u.shaftDensity.mul( exp( max( p.y.sub( u.fogBase ), 0 ).mul( u.fogFalloff ).negate() ) ).mul( dt ).toVar();
      L.addAssign( sunVisibility( p ).mul( T ).mul( tau ) );
      T.mulAssign( exp( tau.negate() ) );
    } );
    const g = 0.65, mu = dot( dir, u.sunDir );                                       // Henyey-Greenstein
    const phase = float( ( 1 - g * g ) / ( 4 * Math.PI ) ).div( pow( float( 1 + g * g ).sub( mu.mul( 2 * g ) ), 1.5 ) );
    return vec4( u.sunColor.mul( L ).mul( phase ).mul( u.shaftGain ), T );
  } )(), null, null, { resolutionScale: S / 2, depthBuffer: false } );
  shafts.name = 'Shafts';

  // 4. pre-TAA composite @ S: AO on the dim (ambient) part + analytic height fog + shafts
  const lit = rtt( Fn( () => {
    const src = tColor.sample( screenUV ).toVar();
    const isSky = tDepth.sample( screenUV ).r.lessThanEqual( 0 );                     // reversed depth: far == 0
    const ray = worldRay( screenUV ).toVar(), dist = ray.length().toVar();
    const aoW = smoothstep( 35, 70, dist ).oneMinus().mul( u.aoStrength ).mul( mix( 1, 0.35, smoothstep( 0.25, 1.2, luminance( src.rgb ) ) ) ).mul( tNormal.sample( screenUV ).a );
    const occ = mix( 1, gtao.getTextureNode().sample( screenUV ).r, aoW );
    const k = u.fogFalloff, h0 = u.camPos.y.sub( u.fogBase ), x = k.mul( ray.y ).toVar();
    const meanD = select( abs( x ).greaterThan( 1e-3 ), exp( x.negate() ).oneMinus().div( x ), float( 1 ) );
    const fogT = exp( u.fogDensity.mul( exp( k.mul( h0 ).negate() ) ).mul( meanD ).mul( dist ).negate() );
    const fogC = mix( u.fogColor, u.sunColor, pow( max( dot( ray.div( dist ), u.sunDir ), 0 ), 8 ).mul( 0.6 ) );
    const surface = select( isSky, src.rgb, mix( fogC, src.rgb.mul( occ ), fogT ) );  // the sky dome bakes its own haze
    const sh = shafts.sample( screenUV );
    return vec4( surface.mul( mix( 1, sh.a, 0.5 ) ).add( sh.rgb ), 1 );
  } )(), null, null, { resolutionScale: S, depthBuffer: false } );                    // same S as the pass: TAAU loads depth/velocity with beauty texels
  lit.name = 'Lit';

  // 5. TAAU -> output size. These three are baked into the shader: set them before the first build
  const taa = taau( lit, tDepth, tVel, camera );
  taa.currentFrameWeight = 0.04; taa.depthThreshold = 0.0005; taa.edgeDepthDiff = 0.001;
  const tHDR = taa.getTextureNode();

  // 6. bloom, first level at half output size, 5 levels
  const bloomNode = bloom( tHDR, 0.18, 0.7, 1.0 );

  // 7. lens + grade, straight into the canvas
  const TAPS = 10;
  const lens = Fn( () => {
    const uv = screenUV, px = vec2( 1 ).div( vec2( tHDR.size() ) ).toVar();
    const viewZ = max( scenePass.getViewZNode().negate(), 0.1 );
    const coc = clamp( abs( float( 1 ).div( viewZ ).sub( float( 1 ).div( u.focus ) ) ).mul( u.aperture ), 0, 14 ).toVar(); // pixels
    const motion = tVel.sample( uv ).xy.mul( vec2( 0.5, - 0.5 ) ).mul( u.shutter ).toVar();                                   // NDC (y up) -> uv (y down)
    const mPix = motion.div( px ).length().toVar();
    motion.mulAssign( min( 1, float( 32 ).div( max( mPix, 1e-3 ) ) ) );
    const col = vec3( 0 ).toVar();
    If( max( coc, mPix ).greaterThan( 0.75 ), () => {
      const phi = ign.mul( 6.2831853 );
      Loop( TAPS, ( { i } ) => {
        const o = vogelDiskSample( i, TAPS, phi ).mul( coc ).mul( px ).add( motion.mul( float( i ).add( ign ).div( TAPS ).sub( 0.5 ) ) );
        col.addAssign( tHDR.sample( uv.add( o ) ).level( 0 ).rgb );
      } );
      col.divAssign( TAPS );
    } ).Else( () => {                                                                   // RCAS in a reversible tone-mapped space
      const p = ivec2( screenCoordinate.xy ), hi = ivec2( tHDR.size() ).sub( 1 );
      const tm = ( x, y ) => { const c = tHDR.load( p.add( ivec2( x, y ) ).clamp( ivec2( 0 ), hi ) ).rgb.toVar(); return c.div( max( c.r, c.g, c.b ).add( 1 ) ).toVar(); };
      const e = tm( 0, 0 ), b = tm( 0, - 1 ), d = tm( - 1, 0 ), f = tm( 1, 0 ), h = tm( 0, 1 );
      const mn = min( b, d, f, h ).toVar(), mx = max( b, d, f, h ).toVar();
      const l3 = max( min( mn, e ).div( mx.mul( 4 ).max( 1e-4 ) ).negate(), max( mx, e ).oneMinus().div( mn.mul( 4 ).sub( 4 ).min( - 1e-4 ) ) ).toVar();
      const lobe = clamp( max( l3.r, l3.g, l3.b ), - 0.1875, 0 ).mul( exp2( u.sharpness.negate() ) ).mul( smoothstep( 0.75, 0.25, max( coc, mPix ) ) ).toVar(); // fades out before the blur branch starts
      const r = b.add( d ).add( f ).add( h ).mul( lobe ).add( e ).div( lobe.mul( 4 ).add( 1 ) ).clamp( 0, 0.999 ).toVar();
      col.assign( r.div( max( r.r, r.g, r.b ).oneMinus().max( 1e-3 ) ) );
    } );
    col.addAssign( bloomNode.rgb );
    const q = uv.sub( 0.5 );
    return vec4( col.mul( u.exposure ).mul( dot( q, q ).mul( u.vignette ).mul( 2 ).oneMinus() ), 1 );
  } )();

  const graded = lut3D( renderOutput( lens, THREE.AgXToneMapping, THREE.SRGBColorSpace ), texture3D( lutTexture ), lutTexture.image.width, u.lutAmount );

  const pipeline = new THREE.RenderPipeline( renderer );
  pipeline.outputColorTransform = false;                                                // renderOutput() above does tone mapping + sRGB
  pipeline.outputNode = Fn( () => {
    const c = graded.rgb.toVar();
    const n = rand( screenUV.add( float( frameId.mod( 1024 ) ).mul( 0.00131 ) ) ).sub( 0.5 );
    return vec4( c.add( n.mul( u.grain ).mul( luminance( c ).oneMinus().mul( 0.7 ).add( 0.3 ) ) ).add( n.div( 255 ) ), 1 );
  } )();

  return {
    pipeline, scenePass, gtao, taa, bloomNode, shafts, lit, u,
    render() { u.camPos.value.setFromMatrixPosition( camera.matrixWorld ); pipeline.render(); }
  };

}
```

### 4.4 GPU-culled instances

```js
// file: world/GpuInstances.js
import * as THREE from 'three/webgpu';
import { Fn, If, float, uint, vec4, hash, instancedArray, instanceIndex, storage, uniform, uniformArray, atomicStore, atomicAdd, smoothstep } from 'three/tsl';

// Persistent per-instance data + per-frame compacted index list + one indexed indirect draw.
// The vertex shader derives BOTH the current and the previous position from the persistent record,
// so re-compacting the list every frame never corrupts the motion vectors.
export class GpuInstances {

  constructor( { geometry, count, radius = 0.8, fadeStart = 40, fadeEnd = 110 } ) {
    this.count = count;
    this.records = instancedArray( count, 'vec4' );                    // xyz = root position, w = packed seed / scale
    this.visible = instancedArray( count, 'uint' );
    this.args = new THREE.IndirectStorageBufferAttribute( new Uint32Array( [ geometry.index.count, 0, 0, 0, 0 ] ), 1 ); // indexCount, instanceCount, firstIndex, baseVertex, firstInstance
    geometry.setIndirect( this.args );
    const args = storage( this.args, 'uint', 5 ).toAtomic();
    this.planes = uniformArray( Array.from( { length: 6 }, () => new THREE.Vector4() ), 'vec4' );   // own uniforms: camera nodes are unreliable in compute (#27570)
    this.eye = uniform( new THREE.Vector3() );
    this.id = this.visible.element( instanceIndex );                   // use in the material: records.element( id )

    this.reset = Fn( () => { atomicStore( args.element( 1 ), uint( 0 ) ); } )().compute( 1 ).setName( 'Instances / Reset' );
    this.cull = Fn( () => {
      const r = this.records.element( instanceIndex ).toVar();
      const p = vec4( r.xyz, 1 );
      let inside = float( 1 );
      for ( let i = 0; i < 6; i ++ ) inside = inside.mul( this.planes.element( i ).dot( p ).greaterThan( - radius ).select( 1, 0 ) );
      const keep = smoothstep( fadeEnd, fadeStart, r.xyz.distance( this.eye ) );                       // stochastic thinning, widen the survivors in the vertex shader
      If( inside.greaterThan( 0 ).and( hash( instanceIndex ).lessThan( keep ) ), () => {
        this.visible.element( atomicAdd( args.element( 1 ), uint( 1 ) ) ).assign( instanceIndex );
      } );
    } )().compute( count ).setName( 'Instances / Cull' );
    this._frustum = new THREE.Frustum(); this._m = new THREE.Matrix4();
  }

  update( renderer, camera ) {                                          // before the pipeline renders, while the projection is NOT jittered
    this._frustum.setFromProjectionMatrix( this._m.multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse ), camera.coordinateSystem, camera.reversedDepth );
    this._frustum.planes.forEach( ( pl, i ) => this.planes.array[ i ].set( pl.normal.x, pl.normal.y, pl.normal.z, pl.constant ) );
    this.eye.value.setFromMatrixPosition( camera.matrixWorld );
    renderer.compute( [ this.reset, this.cull ] );
  }

}
```

Use in a grass material `[RUN]`:

```js
const blade = ( rec, t ) => positionGeometry.add( rec.xyz ).add( windOffset( rec, positionGeometry.y, t ) );  // one function, two times
material.positionNode = Fn( ( builder ) => {
  const rec = grass.records.element( grass.id ).toVar();
  if ( builder.needsPreviousData() ) positionPrevious.assign( blade( rec, uTimePrev ) );
  return blade( rec, uTime );
} )();
material.mrtNode = mrt( { normal: vec4( packNormalToRGB( normalView ), 0.4 ) } );   // merges over the pass MRT: 40 % screen-space AO on grass
mesh.frustumCulled = false;                                                        // the CPU bounding sphere is meaningless here
```

Always build the reset + cull pair into one `renderer.compute( [ ... ] )` call. Bake blade AO into the root colour: GTAO on a grass field is mostly noise.

---

## 5. Velocity: how grass and foliage avoid ghosting

`VelocityNode` computes `currentProj * modelView * positionLocal - previousProj * previousView * previousModel * positionPrevious` `[SRC]`. three tracks the camera and `object.matrixWorld`. **It knows nothing about motion inside your `positionNode`.** `positionPrevious` starts as the raw geometry position.

| Case | Without action | What to write |
|---|---|---|
| Plain mesh, moves by matrix | correct | nothing |
| Custom storage placement in `positionNode` | **garbage**: WGSL has `positionPrevious = position`, i.e. the blade at the origin `[RUN]` | `positionPrevious.assign( samePosition( prevTime ) )` |
| `InstancedMesh` / `BatchedMesh` / skinned / morph | instance part correct, wind missing | `positionPrevious.addAssign( offset( uTimePrev ) )`, then return `positionLocal.add( offset( uTime ) )` `[RUN]`; works identically in the meshlet pipeline `[RUN]` |
| Displaced static terrain | garbage | `positionPrevious.assign( samePosition )` |
| Player trampling, falling leaves, flocking | missing | keep the previous value too: a second uniform or a ping-pong buffer |
| Custom `vertexNode` | wrong, velocity ignores it | use `positionNode` |
| Water with animated normals only | geometry velocity is right, reflections smear slightly | accept; keep wave displacement in `positionPrevious` |
| `scene.background` / `backgroundNode` | **wrong**: drawn with w = 0, but velocity uses w = 1, so it is the motion of a unit sphere at the world origin `[RUN]` | use your own sky dome (below) |

Guard with `builder.needsPreviousData()`: true only when the pass MRT contains a key named exactly `velocity` `[SRC]`, so shadow passes skip the extra work.

Why it matters more in 0.188: `TAAUNode` has a **thin-feature lock** that bypasses history clamping where depth is stable and a pixel differs from its 3x3 mean; it reaches full strength at 20 % luminance contrast `[SRC]`. Grass is all thin features. Correct vectors give crisp blades; wrong vectors give long smears that nothing clamps. Moving light on static geometry (cloud shadows, caustics) also lags slightly, so keep those soft and slow.

**Sky dome** (opaque, drawn last, shades only visible sky, correct rotational velocity):

```js
const sky = new THREE.Mesh( new THREE.SphereGeometry( 3000, 48, 24 ), skyMaterial );  // radius < camera.far
Object.assign( skyMaterial, { side: THREE.BackSide, depthWrite: false, fog: false } );  // depth stays at the clear value, so the composite detects the sky
sky.frustumCulled = false; sky.renderOrder = 1000;                                      // position.copy( camera.position ) every frame, before rendering
```

**Transparent particles.** Non-colour MRT targets are written with `NoBlending` `[SRC]`, so a 5 % alpha sprite fully overwrites velocity and normal under it. Small motes (up to about 6 px) are harmless if they write a correct `positionPrevious`. Do **not** put large soft mist cards in the scene pass: put that density into the shaft pass. Do not switch the velocity target to alpha blending: RG16F has no alpha.

**Alpha.** `alphaToCoverage` needs MSAA and is off here (`sampleCount > 1` check) `[SRC]`. Use `alphaTest`; the `discard` precedes all MRT writes `[RUN]`. Prefer real geometry over cut-outs for near grass: discard defeats Apple's hidden surface removal, and Apple advises drawing opaque first, then alpha-tested `[WEB]`. Use `renderOrder` for this, since three sorts opaque and alpha-tested together by depth.

---

## 6. Node notes

- **TAAUNode** `taau( beauty, depth, velocity, camera )`. Applies a 32-sample Halton jitter in pipeline callbacks and restores the camera afterwards `[RUN]`. Beauty, depth and velocity must have identical size, because it loads depth and velocity with beauty texel coordinates. Beauty must be a `pass()` texture or `rtt()`: it reads `.passNode` or `.renderTarget`. **If you pass a plain expression, `convertToTexture()` makes a full-resolution RTT and jitter and depth lookups are silently wrong.** Hence the explicit `rtt( ..., { resolutionScale: S } )`. Defaults: `currentFrameWeight` 0.025, `depthThreshold` 0.0005, `edgeDepthDiff` 0.001, `maxVelocityLength` 128. They are JS numbers baked at build time.
- `depthThreshold` works on non-linear perspective depth. With near = 0.15, 0.0005 equals about 0.33 m at 10 m, 2 m at 25 m, 10 m at 50 m, and beyond about 300 m no disocclusion can ever be detected. Do not lower `near` below 0.1; 0.15 to 0.2 is the useful range.
- **No automatic texture LOD bias at reduced scale** (PR #35987 still open). Add it yourself on detail albedo and normal maps: `texture( map, uv ).bias( Math.log2( S ) )`, which is -0.585. Leave alpha masks unbiased.
- **TRAANode**: native-resolution sibling. Use only if S = 1. `FSR1Node`: spatial only, shimmers on grass; no.
- **GTAONode** sizes itself from the *drawing buffer*, not its inputs `[SRC, #34797]`, so 0.5 means 960x540. `samples.value` is baked into the shader: changing it recompiles. 12 samples gives 3 slices x 4 steps x 2 sides.
- AO multiplied in post also darkens sunlight, hence the luminance ramp in the composite. The exact way is `scenePass.contextNode = builtinAOContext( aoNode )`, but it needs a depth/normal pre-pass, which doubles vegetation geometry.
- **GodraysNode** supports only `isPointLight` / `isDirectionalLight` with a real `light.shadow.map`. With a custom `shadow.shadowNode` the main light never gets a map, and CSM's internal lights are plain `Object3D`s, so it throws `Unsupported light type` `[SRC]`. Also about 60 compares per pixel, one shadow map, no height density.
- **BloomNode** `bloom( node, strength, radius, threshold )`. `setResolutionScale( 0.5 )` is the default. Keep the threshold near 1.0 in scene-linear and strength at or below 0.25.
- **DepthOfFieldNode**: 2 x 64 + 2 x 16 HDR taps at half resolution plus two full-res passes. The inline gather covers a subtle look. Set `u.aperture` to about 25 when seated and 0 when walking (GoPro lenses are deep focus). Animate uniforms; swapping `outputNode` recompiles and hitches.
- **MotionBlur.js** adds the vector straight to UV. The official example passes raw NDC velocity, which mirrors diagonal blur. Convert it.
- **FilmNode** brightens (`base + base * noise`). The composite uses zero-mean grain.
- **LensflareNode**: 1/4-res ghosts, 4 samples. Cheap, but add it only for sun-facing shots at very low strength.
- **SSGINode / SSRNode**: see costs in section 8. Not for this target.
- **CSMShadowNode**: works, supports reversed depth and `fade`. But cascades fit the view frustum, so they cannot be refreshed lazily while the camera turns, they miss casters behind the camera that shafts need, all cascades share one map size, and any FOV change needs `updateFrustums()`, which resizes texels and shimmers.
- **SunLight / SunShadowNode**: only 2 cascades. It fits them from `projectionMatrixInverse` every frame, which TAAU jitters, so cascade radius wobbles `[SRC, effect inferred]`.
- **TileShadowNode**: splits one static box into tiles. Not a fit for a walking camera.
- **ClusteredLighting**: `renderer.lighting = new ClusteredLighting()`. Only worth it above roughly 10 local lights in view.
- **Fog**: `fog( color, factor )`, `rangeFogFactor`, `densityFogFactor`, `exponentialHeightFogFactor` run per fragment, including overdraw. Set `scene.fogNode = null` and fog in the composite. Transparent surfaces then take the fog of what is behind them, so fog large water inside its own material.
- **Compute**: `StorageTexture` writes may appear stale when read directly by a `RenderPipeline` output (#33795 open); wrap with `convertToTexture()`. Camera nodes are broken in compute (#27570 open); pass uniforms.

---

## 7. Geometry submission

| Method | Culling | Velocity | Use for |
|---|---|---|---|
| Indirect + compaction (4.4) | GPU, per instance | yours | grass, flowers, pebbles, ferns |
| `MeshletDrawingPipeline` + `InstancedMesh` | GPU per instance and per 64-triangle cluster, automatic LOD, impostors, shadow LOD | automatic, previous matrices live on the GPU | trees, bushes, rocks, ruins, terrain chunks |
| Plain `InstancedMesh` | CPU, whole mesh | automatic, but copies **all** matrices on the CPU every frame (2 MB for 32k) `[SRC]` | up to a few hundred instances |
| `BatchedMesh` | CPU per instance | automatic | many different small props with one material |
| `BundleGroup` | none inside | - | little gain here, see next paragraph |

**CPU warning.** While the MRT contains `velocity`, `NodeMaterialObserver.needsRefresh()` returns FULL for every render object `[SRC]`. `object.static` and static bundles therefore stop saving CPU in the main pass. Keep the scene pass under about 250 render objects and each clip level under about 80. Instancing is not optional.

**Meshlet setup and limits** `[SRC]`

```js
import { MeshletDrawingPipeline } from 'three/addons/pipelines/MeshletDrawingPipeline.js';
import { ImpostorAtlas } from 'three/addons/utils/ImpostorAtlas.js';
const gpu = new MeshletDrawingPipeline( { lodThreshold: 2, lodTransition: 0.3, shadowLodThreshold: 4, impostorTransition: 0.3, occlusionCulling: false } );
if ( ! new URLSearchParams( location.search ).has( 'standard' ) ) renderer.drawingPipeline = gpu;   // escape hatch
const atlas = new ImpostorAtlas( new THREE.Mesh( tree.geometry, tree.materials ) ); atlas.tileWidth = 128; atlas.screenRadius = 100;
gpu.setImpostor( forestInstancedMesh, atlas );
```

- `[RUN]` InstancedMesh + alphaTest + wind + our 3-target MRT + clipmap shadows build and draw indirectly through this pipeline together with the post chain.
- Silently falls back to the normal path for: `transparent`, `alphaToCoverage`, `alphaHash`, `vertexColors`, `BackSide`, geometry with its own `indirect`, storage instance matrices, negative scale, and materials that set `vertexNode`, `outputNode`, `depthNode`, `contextNode`, `alphaTestNode`, `maskShadowNode`, `castShadowNode` or `castShadowPositionNode`. `maskNode`, `positionNode` and `mrtNode` are allowed.
- Clusters are built at load on the main thread; the example's comments give about 20 s for an 8 M triangle terrain. Keep sources light and show progress.
- `VisibilityBufferDrawingPipeline` uses the hardware path for MRT and for reversed depth, so it gains nothing here.

---

## 8. GPU budget, 1920x1080 output, S = 2/3

Hardware: 10-core M4 GPU, about 4.3 TFLOPS FP32 (third-party estimate), 120 GB/s `[WEB]`. AnandTech describes it as the same architecture as M3, so M3 numbers transfer roughly 1:1, slightly pessimistic.

**Measured by others, whole-frame GPU time, Apple M3, 1920x1080 unless noted** `[WEB, three.js PRs]`

| Example | ms | PR |
|---|---|---|
| TAAU 50 % + sharpen + Littlest Tokyo | 1.42 to 1.70 | #35988, #35989 |
| TRAA native | 1.13 | #35985 |
| Pre-pass + half-res GTAO + scene + TRAA | 3.08 (joint bilateral upsample +0.42) | #35602 |
| Directional shadow, PCF, whole demo | 0.49 (PCSS +0.24) | #35798 |
| Street scene, 4 x 2048² cascades, PCF | 4.1 to 4.6 | #36080 |
| SSGI | 7.7 to 29, by settings and version | #35430, #35781, #35789 |
| SSR | 3.3 to 15.6 | #35430, #35766 |
| VolumeNodeMaterial, 12 steps, full res | 20.4 | #35985 |
| **M4**, 1280x720, meshlets, 20 M source triangles | 3.6 to 4.0 | #36017, #36018 |

One full-scene reference: a three.js r187 forest walk (about 500 trees plus a compute grass system) runs at **27 to 35 fps on a base M1 at 1080p** `[WEB]`. Scaling by FP32 throughput (2.6 to 4.3) suggests 45 to 58 fps on M4 at native 1080p `[EST]`. That is why S = 1 is not the default.

**Our budget** `[EST]`, to be replaced by measurements:

| Pass | ms | Basis |
|---|---|---|
| Compute (300k blade cull, particles) | 0.5 | about 100 ALU ops x 300k, plus dispatch overhead |
| Shadows, average | 1.6 | clip 0 1.0 + clip 1 0.8/2 + clip 2 1.4/8; worst frame about 2.5 |
| Scene @ 720p, 3 targets | 4.8 | 0.92 Mpx x 2.5 average overdraw, PBR + 5-tap shadow |
| Sky and clouds | 0.5 | only visible sky |
| GTAO 540p, 12 samples | 0.5 | about 24 depth taps x 0.52 Mpx |
| Shafts 360p, 20 steps | 0.35 | 0.23 Mpx x 20, one compare each |
| Lit composite 720p | 0.2 | |
| TAAU + depth copy | 0.8 | from the M3 TAAU row |
| Bloom | 0.45 | about 28 HDR taps per 540p pixel over all levels, plus 12 pass switches |
| Lens + grade 1080p | 0.6 still, 0.9 moving | 5 loads or 10 bilinear taps + LUT |
| **Total** | **10.3 typical, about 11.5 worst frame** | |

Target 12.5 ms GPU at the 95th percentile. The remaining 4 ms cover the compositor, water and screen capture (the encoder is separate hardware, but the captured copy costs bandwidth). CPU target below 6 ms.

**If over budget, cut in this order:** S 0.667 to 0.58 (about -1.4 ms); clip 1 every 3rd frame; grass radius and blade count; shaft steps 20 to 14; GTAO off beyond 35 m; bloom scale 0.25. Change S only on settings change or a slow governor (over budget for 3 s, with hysteresis): each change reallocates targets and resets TAAU history.

**Measuring.** Dev only: `renderer.inspector = new Inspector()` from `three/addons/inspector/Inspector.js` shows every named pass. Chrome quantises timestamps to 100 µs unless `chrome://flags/#enable-webgpu-developer-features` is on `[WEB]`. On a tile-based GPU passes overlap, so trust A/B toggling over single-pass numbers.

---

## 9. Warm-up, without first-look hitches

`compileAsync()` in 0.188 `[RUN]`: skips objects **outside the camera frustum**, does **not** compile shadow pipelines (#35086 open), and does not compile full-screen passes (#36123 open).

1. `await renderer.init()`, build all materials of all biomes.
2. Set `frustumCulled = false` on everything, `await world.scenePass.compileAsync( renderer )`, then restore. Call it on the pass, not on the renderer, so the MRT and render target match.
3. Behind the loading screen render about 10 real frames with every material in view, so shadow and quad pipelines compile there. Ten frames also cover all clip levels. In the harness, with one compute-culled grass mesh, a ground plane and a sky dome, the pipelines still created synchronously after `compileAsync` were 16 on frame 1, 3 on frame 2 and 0 from frame 3 on `[RUN]`.
4. Expect jitter to be missing on the first two frames: the callbacks register while nested materials build `[RUN]`. Never reveal before frame 10.
5. Reuse few materials: one uber-material per category with per-instance data beats one material per plant.

---

## 10. Gotchas, by damage

1. Missing `positionPrevious`: smeared grass and wild motion blur. Debug view first: `pipeline.outputNode = vec4( tVel.xy.abs().mul( 20 ), 0, 1 )`; a still camera must show only swaying foliage.
2. Beauty not an `rtt()` at S: soft, shaking image with no error.
3. `camera.updateProjectionMatrix()` during the pipeline (for example in `onBeforeRender`) wipes the jitter.
4. NaN: `TAAUNode` and `BloomNode` sanitise with `safeHalfFloat()`, but the lens pass does not. Guard divisions and `pow` of negatives.
5. HalfFloat maximum is 65504: clamp the sun disc to about 200 or bloom explodes.
6. Shadow cut-outs come from `map.a` or `colorNode.a`, and only if `alphaTest > 0`, `alphaHash` or `transparent`. `alphaTestNode` alone and `opacityNode` are ignored in shadows `[SRC]`: put alpha in `colorNode.a`.
7. Shadow side is flipped: `FrontSide` materials cast with `BackSide` `[SRC]`. Thin single-sided leaves need `shadowSide: THREE.DoubleSide`.
8. Shader values first used inside `If()` may be undefined outside it (#35805). Call `.toVar()` before the branch, as the clipmap does with `normalWorld`.
9. `renderer.setClearColor` or `scene.background` only affects target 0; the other targets clear to (0,0,0,1) `[SRC]`, which is right for velocity.
10. `isSky` in the composite relies on reversed depth (`<= 0`). If reversed depth is ever turned off, change it to `>= 1`.
11. Effects do not dispose the hidden `RTTNode` of `convertToTexture()` (#35592 open). Build the pipeline once.
12. Default device limits apply unless requested (#34344): a large grass buffer fails without 4.1.

---

## 11. Not verified, in the order I would test

1. The WGSL compiles in Chrome 159 and the picture is right. Open it with a cube, a plane and 10k blades first.
2. The scene pass cost with real vegetation. It is half the budget and the least certain number.
3. `MeshletDrawingPipeline` stability with our alpha-tested double-sided leaves over a long session. It is experimental; keep `?standard`.
4. Visible seams when clip 2 refreshes only every 8th frame while trees sway. If seen, use 4 or freeze wind in the far shadow with `castShadowPositionNode` (which forces the standard pipeline for that material).
5. Bilinear upsampling of 360p shafts around trunks. If it leaks, use a 4-tap depth-weighted upsample, about +0.1 ms.
6. TAAU in 0.188 uses bilinear history (Catmull-Rom is open PR #36058), so it softens while walking. Compensate with `u.sharpness` (lower is sharper, 0.3 to 0.8) and the LOD bias.

---

## 12. Sources

Source files, all under `three@0.188.0`: `src/renderers/common/{Renderer,RenderPipeline,GPUTimer}.js`, `src/nodes/utils/RTTNode.js`, `src/renderers/webgpu/{WebGPURenderer,WebGPUBackend}.js`, `src/renderers/webgpu/utils/WebGPUPipelineUtils.js`, `src/nodes/display/PassNode.js`, `src/nodes/core/MRTNode.js`, `src/nodes/accessors/{VelocityNode,Position,Instance,Batch}.js`, `src/nodes/lighting/{ShadowNode,ShadowBaseNode,ShadowFilterNode}.js`, `src/materials/nodes/{NodeMaterial.js,manager/NodeMaterialObserver.js}`, `examples/jsm/tsl/display/*`, `examples/jsm/{csm,lights,pipelines,utils}/*`.

- Migration guide: https://github.com/mrdoob/three.js/wiki/Migration-Guide
- Examples at r188: https://github.com/mrdoob/three.js/tree/r188/examples (`webgpu_upscaling_taau`, `webgpu_postprocessing_ao`, `webgpu_postprocessing_godrays`, `webgpu_meshlets_impostors`, `webgpu_struct_drawindirect`)
- Pull requests and issues: https://github.com/mrdoob/three.js/pull/35987 , 35988, 35989, 35985, 36058, 35602, 35798, 36080, 36017, 36018, 35430, 35766, 35781, 35789 ; https://github.com/mrdoob/three.js/issues/35086 , 36123, 34797, 33795, 27570, 35592, 35805, 34344, 35518
- Forest benchmark on M1: https://discourse.threejs.org/t/forest-environment-built-with-three-js-and-webgpu/96126
- M4 specs: https://www.cpu-monkey.com/en/igpu-apple_m4_10_core , https://www.anandtech.com/show/21387 , https://www.tomshardware.com/pc-components/cpus/apple-silion-m4-processor-family-all-we-know-specs-benchmarks-pricing-release-date
- Apple GPU draw order and discard: https://developer.apple.com/videos/play/wwdc2020/10632
- Chrome timestamp quantisation: https://developer.chrome.com/docs/web-platform/webgpu/developer-features

---

## Appendix A. Headless WGSL harness

Import this before `three/webgpu` in Node 26 to build any TSL graph without a GPU: `shaders` holds the WGSL, `order` the submitted passes with formats and load/store ops, `pipelines` every pipeline and whether it was created synchronously. Useful as a unit test for velocity: assert that each animated material's vertex WGSL assigns `positionPrevious` more than once.

```js
// file: tools/headless-wgsl.mjs
export const shaders = [], order = [], pipelines = [];
const G = globalThis;
Object.assign( G, {
  GPUBufferUsage: { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 },
  GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
  GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }, GPUMapMode: { READ: 1, WRITE: 2 },
  GPURenderBundleEncoder: class {}, GPUTexture: class {}, GPUExternalTexture: class {},
  self: G, requestAnimationFrame: ( f ) => setTimeout( () => f( performance.now() ), 1 ), cancelAnimationFrame: clearTimeout
} );
const stub = ( over ) => new Proxy( over, { get: ( t, k ) => k in t ? t[ k ] : k === 'then' ? undefined : () => {}, set: ( t, k, v ) => ( t[ k ] = v, true ) } );
const tex = ( d ) => { const [ width, height ] = Array.isArray( d.size ) ? d.size : [ d.size.width, d.size.height ]; const t = { width, height, format: d.format, mipLevelCount: d.mipLevelCount || 1, depthOrArrayLayers: 1, destroy() {} }; t.createView = () => ( { t } ); return t; };
const name = ( a, d = '' ) => `${ a.view.t.format }@${ a.view.t.width }x${ a.view.t.height }[${ a[ d ? 'depthLoadOp' : 'loadOp' ] }/${ a[ d ? 'depthStoreOp' : 'storeOp' ] }]`;
const pass_ = ( p ) => new Proxy( {}, { get: ( _, k ) => k === 'then' ? undefined : /^draw|^dispatch/.test( String( k ) ) ? () => { p.calls.push( String( k ) ); } : () => {} } );
const encoder = () => { const mine = []; return stub( {
  beginRenderPass: ( d ) => { const p = { label: d.label || '', att: [ ...d.colorAttachments ].filter( Boolean ).map( ( a ) => name( a ) ).join( ' + ' ) + ( d.depthStencilAttachment ? ' | ' + name( d.depthStencilAttachment, 'd' ) : '' ), calls: [] }; mine.push( p ); return pass_( p ); },
  beginComputePass: () => { const p = { label: 'compute', att: '', calls: [] }; mine.push( p ); return pass_( p ); },
  copyTextureToTexture: ( a ) => mine.push( { label: 'copy', att: `${ a.texture.format }@${ a.texture.width }`, calls: [] } ), finish: () => ( { mine } ) } ); };
const pipe = ( d, sync ) => { pipelines.push( { label: d.label, depth: d.depthStencil?.format, sync } ); return { getBindGroupLayout() {} }; };
const features = new Set( [ 'core-features-and-limits', 'timestamp-query', 'rg11b10ufloat-renderable', 'float32-filterable', 'indirect-first-instance' ] );
const limits = new Proxy( {}, { get: ( _, k ) => k === 'maxUniformBufferBindingSize' ? 65536 : String( k ).startsWith( 'min' ) ? 256 : /Buffers|Bindings|Textures/.test( String( k ) ) ? 16 : 1 << 27 } );
const device = stub( {
  features, limits, lost: new Promise( () => {} ),
  queue: stub( { submit: ( list ) => { for ( const c of list ) if ( c?.mine ) order.push( ...c.mine ); } } ),
  createShaderModule: ( d ) => { shaders.push( { label: d.label, code: d.code } ); return { getCompilationInfo: async () => ( { messages: [] } ) }; },
  createTexture: tex, createCommandEncoder: encoder, popErrorScope: async () => null,
  createBuffer: ( d ) => ( { size: d.size, getMappedRange: () => new ArrayBuffer( d.size ), unmap() {}, destroy() {}, mapAsync: async () => {} } ),
  createRenderPipeline: ( d ) => pipe( d, true ), createComputePipeline: ( d ) => pipe( d, true ),
  createRenderPipelineAsync: async ( d ) => pipe( d, false ), createComputePipelineAsync: async ( d ) => pipe( d, false )
} );
Object.defineProperty( G, 'navigator', { configurable: true, value: { userAgent: 'Chrome', gpu: { getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => ( { features, limits, requestDevice: async () => device } ) } } } );
export const canvas = { width: 1920, height: 1080, style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: () => ( { configure() {}, getCurrentTexture: () => tex( { size: [ 1920, 1080 ], format: 'bgra8unorm' } ) } ) };
```
