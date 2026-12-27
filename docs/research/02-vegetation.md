# 02 Vegetation: grass, flowers, ferns, bushes, trees

Target: three 0.188 WebGPURenderer + TSL, Chrome 159, Mac mini M4 (10-core GPU), 1920x1080 @ 60.
Legend: **[M]** measured by me on the target M4. **[V]** verified in the real r188 source or in the cited source. **[I]** inferred or a design choice, tune it.

## 0. Decisions

1. **Grass = compute-placed bezier blades, 4 nested rings, no alpha test.** 283k visible blades, 0.45 ms compute + about 4.0 ms draw at 1080p [M]. Blades of an outer ring are an exact subset of the inner ring's blades, so nothing jumps or pops.
2. **Trees = our own generator (section 9, working code), with real leaf geometry, not alpha cards, near the camera.** On this GPU 864k triangles of opaque leaves cost 1.6-2.2 ms and 72k alpha-tested card triangles covering the same crowns cost 1.4 ms [M]. The mesh version has crisp edges, per-leaf light and real leaf shadows.
3. **Far trees = `ImpostorAtlas` baked at load, drawn instanced through our own culler.** The addon says instancing needs the meshlet pipeline. It does not: 6 lines of `overrideNodes` make it work in the standard pipeline [M].
4. **Do not use `TreeGenerator`** (branches only, no uv, no leaf frames) **or `ForestGenerator`** (12-vertex blobs) for anything the player can walk to.
5. **Do not use `MeshletDrawingPipeline` for our foliage** (reasons in 2.4). Keep it as plan B.
6. **One wind function, one foliage lighting model, one ground-tint function** shared by grass, flowers, ferns, trees and the terrain. That is what makes areas blend.
7. **Vegetation budget: 7 ms GPU in the worst view.** Grass 3.5, trees 2.2, impostors 0.6, flowers + ferns 0.7. A governor (section 11) holds it.

## 1. Measurements [M]

Method: built the prototypes in TSL in the live r188 build (threejs.org examples page, Chrome 156 engine, adapter `apple / metal-3`, machine reports `Apple M4`, 16 GB). Rendered to a 1920x1080 RGBA16F target, timed with `THREE.GPUTimer`, 18-40 frames, p10 / p50. Other work shared the GPU and Apple GPUs change clock with load, so treat every figure as +-20 %. Timestamps are quantised to 0.065 ms. No terrain shading, post, clouds or CSM in these numbers.

| Scene (1080p) | Triangles | Compute ms | Render ms (p10 / p50) |
|---|---|---|---|
| empty scene + plain ground | 80k | - | 0.33 / 0.33 |
| Grass A: 3 rings, 256/m2, 242k blades (42k x 13 tris, 88k x 5, 112k x 3) | 1.33M | 0.39 | 3.28 / 3.41 |
| Grass A, MSAA 4x | 1.33M | 0.46 | 4.59 / 5.18 |
| Grass A, vfov 75, 283k blades | 1.55M | 0.46 | 3.67 / 4.19 |
| Grass A, eye at 0.55 m (sitting) | | 0.39 | 3.08 / 3.34 |
| Grass A': 400/m2, 379k blades | 2.1M | 0.59 | 5.11 / 5.37 |
| **Grass B (recommended): 4 rings, 625/m2 near, 283k blades** | 1.11M | 0.46 | **3.80 / 4.52** |
| Grass B + 2048 shadow map, ring 0 casting, PCFSoft received | | 0.46 | 4.59 / 4.98 |
| Grass B, MSAA 4x | | 0.46 | 4.72 / 5.05 |
| Grass B single rings (incl. 0.5 base): r0 36k / r1 74k / r2 84k / r3 89k blades | | | 1.31 / 1.44 / 1.25 / 1.44 (p50) |
| 12 crowns, alpha-tested cards | 72k | | 1.31 / 1.38 |
| 12 crowns, cards, MSAA + alphaToCoverage | 72k | | 1.97 / 1.97 |
| 12 crowns, opaque 2-triangle leaves | 864k | | 1.57-2.16 / 1.64-2.23 |
| same, casting + receiving one 2048 shadow map | 2x864k | | 2.88 / 2.95 (+0.72) |
| Grove: 8 LOD0 + 28 LOD1 + 80 LOD2 trees from section 9 | 3.05M | | 6.49 / 7.21 |
| Grove + shadows (LOD0, LOD1 cast) | 5.4M | | 6.88 / 8.06 |
| 16,000 instanced `ImpostorAtlas` cards, dither blend, 12x4 views of 256x410 | 32k | | 1.57 / 1.77 |
| Official `webgpu_meshlets_impostors` (32k pines, 300 m grass, MSAA, 3 cascades) | 1.2M drawn | | holds 60 fps at 1080p |

What to take from it:
- Small opaque foliage triangles cost **about 2.2 ms per million** including vertex work, shading and overdraw.
- **Blades cost by the blade, not by the triangle.** 89k single-triangle blades cost as much as 36k eleven-triangle blades. Past ring 1, cut blades, not segments.
- Shadow passes are cheap (about 0.8 ms per million triangles per map).
- MSAA 4x adds 12-50 % to foliage passes (0.5-1.8 ms here). With `01-renderer.md`'s TAAU at 2/3 scale and `samples: 0` you save that and most of the fragment cost, and the vertex cost stays.
- Bare ground between near blades reads as grey patches unless the terrain under grass is nearly black there (seen in the prototype, see 6.4).

Published numbers for comparison: `inkwell-webgpu-flowers` 126k visible textured flowers 9.6-10.4 ms at 1440x900 on `metal-3`; `webgpu-biome` grass 7-13 ms at 2048x1536 on an Apple laptop, ground included. We are inside the same range.

## 2. What the r188 addons really give us [V]

### 2.1 `examples/jsm/generators/TreeGenerator.js` (371 lines)
- `new TreeGenerator(material?).setSeed(1).setLevels(4)....build()` returns one `Mesh`. Attributes: **position and normal only, no uv, no tangent, no wind weight, no level id**.
- Defaults: `levels 4, children [3,12,8], branchAngle [38,50,58], angleVariance 14, lengthRatio .62, trunkLength 9, trunkRadius .42, taper .55, taperCurve .7, rootFlare .6, flareFrac .18, radiusExponent 2.3, minRadius .05, minLength .6, droop .05, upPull .3, gnarl [.05,.16,.26,.32], radialSegments 6, sectionLength 1.3, childStart .12, trunkClear .25`. Default tree: 6,252 triangles, 17.7 m tall, 6 ms [M]. An oak-like setting: 19,080.
- Good ideas to copy: parallel-transport frames (tubes never twist), golden-angle roll, pipe-model radii, flared root.
- Limits: **branches only, "add foliage as a separate layer"**, and the skeleton is discarded, so there are no twig frames to hang leaves on. One `lengthRatio` and one `droop` for every level, so willow, birch and conifers are out of reach. `createTreeMaterial()` is 3-octave noise on a brown colour. Use: distant dead trees, driftwood. Otherwise no.

### 2.2 `ForestGenerator.js` (347 lines)
- One `InstancedMesh` (default count 500,000) of a distorted icosphere, `detail 0` = 20 triangles, 12 welded vertices, tapered teardrop, normals tilted up and out, baked `ao` 0..1, a distance dither cull `from 300 to 620`, clump noise bump inside about 280 m. `castShadow: false`. Needs a terrain with `sampleHeight, sampleSlope, minY, maxY, parameters.size`.
- It is a carpet seen from the air. From eye height it is green pebbles. Only use: forest on mountains beyond about 900 m, and there our impostors look better for 0.1 ms per 1,000.
- Worth copying: its comment that **`cameraPosition` is the light inside a shadow pass**, so distance logic must use your own eye uniform.

### 2.3 `objects/Impostor.js`, `utils/ImpostorAtlas.js`, `tsl/utils/ImpostorUtils.js`
- `new ImpostorAtlas(object)`, then `.azimuths 8, .elevations 3, .maxElevation .8 rad, .tileWidth 128, .samples 4, .outputs {}, .impostorBlendNode, .alphaTest .5, .screenRadius 24, .shadowScreenRadius 12`, `.bake(renderer)`, `.sample('albedo'|'normal'|custom)`, `.material`, `.textures`.
- It bakes `albedo + coverage` and object-space `normal` with MRT through the object's own materials, multisampled, then fills empty texels at radii 1, 2, 4, 8 and builds mipmaps. Custom outputs (`outputs.light = vec4(...)`) are baked too.
- It is **a latitude/longitude grid around the y axis, not octahedral**: the card turns about y and tilts with elevation. `impostorBlendLinear` reads 4 views, `impostorBlendDither` reads 2 and picks the row by noise (use this with TAAU).
- It handles shadow passes (faces the light, dithers by coverage only in the meshlet path), and writes `positionPrevious` so velocity is right.
- Limits: no depth and no parallax, so views ghost while blending up close; no view above `maxElevation`; default 128 px tiles are soft; slightly fuller than the mesh because it keeps `mix(coverage, max, .5)` [M]. Fix: `alphaTest .6`, 256 px tiles, and swap at a screen height under about 150 px.
- `Impostor` is one mesh per card. Instancing is documented only for meshlet pipelines. **Working alternative in the normal pipeline [M]:**

```js
// file: vegetation/impostors.js
import * as THREE from 'three/webgpu';
import { instanceIndex, varying, vec4, mat3, overrideNodes, modelWorldMatrix, modelWorldMatrixInverse, modelNormalMatrix, modelPosition, modelViewPosition, cameraViewMatrix, velocity } from 'three/tsl';
import { ImpostorAtlas } from 'three/addons/utils/ImpostorAtlas.js';
import { impostorBlendDither } from 'three/addons/tsl/utils/ImpostorUtils.js';
// tree: Group of meshes at the origin. mats: storage( StorageInstancedBufferAttribute, 'mat4', n ).toReadOnly()
export function instancedImpostor( renderer, tree, mats, capacity, indexNode = instanceIndex ) {
  const atlas = new ImpostorAtlas( tree );
  atlas.azimuths = 12; atlas.elevations = 4; atlas.maxElevation = 1.0; atlas.tileWidth = 256; atlas.alphaTest = 0.6;
  atlas.impostorBlendNode = impostorBlendDither;               // set before the first use
  atlas.bake( renderer );                                      // 30 ms CPU for a 58k triangle tree [M]
  const id = varying( indexNode, 'vImpInst' ), W = mats.element( id ), p = W.mul( vec4( 0, 0, 0, 1 ) ).xyz;
  const m = atlas.material; m.alphaToCoverage = false;
  m.contextNode = overrideNodes( [ [ modelWorldMatrix, W ], [ modelWorldMatrixInverse, W.inverse() ],
    [ modelNormalMatrix, mat3( W ).inverse().transpose() ], [ modelPosition, p ],
    [ modelViewPosition, cameraViewMatrix.mul( vec4( p, 1 ) ).xyz ], [ velocity.previousModelWorldMatrix, W ] ] );
  const g = new THREE.InstancedBufferGeometry();               // 6 vertices, the atlas positions them from vertexIndex
  for ( const [ n, s ] of [ [ 'position', 3 ], [ 'normal', 3 ], [ 'uv', 2 ] ] ) g.setAttribute( n, new THREE.BufferAttribute( new Float32Array( 6 * s ).fill( n === 'normal' ? 1 : 0 ), s ) );
  g.instanceCount = capacity;
  const mesh = new THREE.Mesh( g, m ); mesh.frustumCulled = false;
  return { mesh, atlas };
}
```

### 2.4 `pipelines/MeshletDrawingPipeline.js` (6,719 lines)
GPU culling, automatic LOD chain, crossfade, occlusion, impostors per instance, shadow passes. It runs the official 32k-tree forest at 60 fps on this machine [M]. Still not our default:
- A `positionNode` that reads **custom attributes or `vertexIndex`** cannot be bounded, and the source then **stops culling those objects**. Our wind needs `aWind`.
- Its simplifier uses `Prune`, which deletes small disconnected parts. Every leaf is one, so crowns go bald, and the source says open surfaces like foliage cards collapse without quadric error.
- It rejects `alphaToCoverage, vertexNode, fragmentNode, castShadowPositionNode, maskShadowNode`, storage-written instance matrices and any mesh with `geometry.indirect` (so our grass is ignored by it, harmless).
- Marked experimental. Plan B: turn it on for rocks, ruins and trunks only.

### 2.5 `MeshSSSNodeMaterial`
One Barre-Brisebois lobe on top of the full physical model. Fine, but the specular lobe on flat leaves flashes whole cards. The official forest sample replaces it with a diffuse-only model plus translucency. Section 6 does the same.

## 3. What the references do

**Ghost of Tsushima** (Wohllaib, GDC 2021; read through two write-ups and three re-implementations, not the slides):
- About 83,000 blades on screen, 2.5 ms on PS4. One instanced draw per tile, blades built by a compute shader per tile and read directly by the vertex shader.
- Cubic bezier blade from tilt + bend + facing. **15 vertices near, 7 far.** High LOD morphs toward the low shape before the swap.
- Far tiles are twice as large with the same blade count; **3 of 4 blades are dropped** on approach to the boundary.
- Short blades fold their 15 vertices into two blades.
- Voronoi clumps drive height, colour, facing and pull toward the clump centre. Pure randomness looked like a messy golf course.
- Edge-on blades are widened in view space. Normals tilt outward across the blade for a round look and drift to the terrain normal with distance. Gloss fades with distance.
- Wind: scrolling 2D Perlin noise plus a per-blade sine bob, phase from hash and position along the blade.
- Shadows: not real blade shadows. Terrain raised to grass height is dithered into the shadow map, screen-space shadows add the fine contact.
- Interaction: a displacement buffer sampled by the compute shader.

**Breath of the Wild**: I found **no authoritative breakdown**. Every result is a forum guess or fan recreation. What is safe to take is art direction visible in the game: broad simple blades, colour taken from the ground so grass and terrain never disagree, patches of light sweeping across the field with the wind, and grass that shades like the hill, not like cards.

**Open source, current, worth reading** (MIT unless noted):
| Repo | Take |
|---|---|
| `SamG-Coder/smartcore-webgpu` | three r18x + WGSL. Ribbon blades with roll and twist, dead-blade share 12 %, tussocks, sub-pixel blades widened with a coverage factor, sorted compaction. Also a **ray-marched hemi-octahedral impostor** (`addons/utils/OctahedralImpostorAtlas.js`, TSL, 12x12 views, 128 px, shell .12, 6-40 steps) and a small sky/sun visibility volume per tree used by every LOD |
| `jakobholmelund/webgpu-biome` | Species as data rows, 16 flowers in colonies, trample grid of 4 cm cells over 30 m (0.15 ms on M3 Max), PROSPECT leaf colours, gust field + figure-of-eight leaf motion |
| `AskAlice/threejs-worldgen` (Apache-2.0) | Space-colonisation trees for 60 species. Its issue 137 explains **why far alpha cards go bald in three**: A2C ramps from `alphaTest`, so blurred mips (alpha about .3) cover nothing, and all cards share one sample mask |
| Three.js Grassworks (paid) | Same conclusion on LOD: outer LODs must be subsets of inner ones, then dither. Moving height, wind and bend from vertex to compute gave about 10 % on an M1 |
| `webgpu_meshlets_impostors.html` (official, r188) | Foliage lighting model, crown normals 65 % dome / 35 % card, crown depth darkening, **centroid varyings under MSAA**, blades sink into the ground at the outer edge |
| `dgreenheck/ez-tree` | Recursion presets, rounded leaf normals, LOD by leaf stride with scale 1.25-1.3 |

## 4. Grass: layout and culling

### 4.1 Rings

One integer grid. Cell size doubles per ring. A cell of ring k picks one of its 4 children by hash, recursively down to ring 0, so a far blade **is** one particular near blade (same root, same hash, same clump).

| Ring | Range m | Cell m | Blades/m2 | Mesh | Visible (vfov 60) | Capacity |
|---|---|---|---|---|---|---|
| 0 | 0-8 | .04 | 625 | 6 seg, 13 v, 11 tris | 36k | 60k |
| 1 | 8-26 | .08 | 156 | 3 seg, 7 v, 5 tris | 74k | 120k |
| 2 | 26-60 | .16 | 39 | 2 seg, 5 v, 3 tris | 84k | 140k |
| 3 | 60-130 | .32 | 9.8 | 1 seg, 3 v, 1 tri | 89k | 160k |

- From `.62 r1` to `r1`, blades that are not survivors for the next ring shrink to zero height (jittered per blade). Survivors do nothing. Ring 3 shrinks everything into the terrain.
- Width grows with distance: `max( w0 * max(1, (d/7)^.6), 0.55 px )` per half blade. `px = 2 tan(vfov/2) / internalHeight`. **Use the internal height** (720 with TAAU 2/3).
- Short lawns (h < .18 m): ring 0-2 only, reach 60 m. Below that height the terrain texture wins.

### 4.2 Per frame
1. CPU: for each ring list tiles of 32x32 cells (1.28, 2.56, 5.12, 10.24 m) that touch the ring and the frustum. About 430 tiles, < 0.1 ms. Upload as `ivec4( tx, tz, level, ring )`.
2. `compute( reset )`: zero the 4 instance counts.
3. `compute( kernel, [ tiles * 16, 1, 1 ] )`: 1,024 candidates per tile, workgroup 64. Reject in order: ring range, frustum, density, thinning. Then clump, shape, wind, trample. `atomicAdd` into the ring's `instanceCount`, write the record.
4. Four `drawIndexedIndirect` with the same material. Ring offset comes from `firstInstance`; three requests `indirect-first-instance` automatically and `instanceIndex` includes it [V][M].

### 4.3 Record: 48 bytes, 3 x `uvec4`
```
A.xyz root position f32                   A.w  unorm4x8  sqrt(tip albedo rgb), gust strength
B.x   half2 T.xy    B.y half2 T.z,B.x     B.z  half2 B.yz          B.w half2 half-width, height
C.x   snorm2x16 blade side xz             C.y  half2 Tprev.xy      C.z half2 Tprev.z, distance
C.w   unorm4x8  terrain normal xz (.5+.5n), hash, ao height
```
`T` = tip offset, `B` = bow offset. 480k records = 23 MB. All bends are solved once per blade in compute, so the vertex shader only evaluates a curve.

### 4.4 Curve
Cubic bezier with `P1 = T/3 + .75 B`, `P2 = 2T/3 + 1.25 B` collapses to
```
pos(t) = t T + 3 t (1-t) mix(.75, 1.25, t) B
tan(t) = T + B * 3 [ (1-2t) mix(.75,1.25,t) + .5 t (1-t) ]
```
Lean is one horizontal vector in radians: `L = tilt*facing + clumpPull + windDir*gust + push`. `th = min(|L|, 1.35)`, `dir = L/|L|`:
```
T = h ( dir.x sin th, cos th, dir.y sin th )
B = h (.03 + .22 th) ( -dir.x cos th, sin th, -dir.y cos th )
```
Length is kept, blades never stretch in wind, never go under ground.

### 4.5 Working module
Placement, culling, indirect draw, wind, shape and lighting are the measured prototype [M]. Added afterwards and **not yet run on a GPU**: the `push`, `look` and density inputs, the previous-frame tip, far normal blend, the `limit` pass. The exact block below was built to WGSL in Node against a stub device (3 compute, 1 vertex, 1 fragment module, with an output + velocity MRT) without node errors.

```js
// file: vegetation/GrassField.js
import * as THREE from 'three/webgpu';
import {
  Fn, If, Return, storage, uniform, uniformArray, instancedArray, instanceIndex, attribute, atomicAdd, atomicStore, atomicMin,
  uint, int, uvec2, uvec4, ivec2, vec2, vec3, vec4, float, floor, mix, smoothstep, sin, cos, max, min, length, normalize, cross, dot, select, abs, sign,
  packHalf2x16, unpackHalf2x16, packUnorm4x8, unpackUnorm4x8, packSnorm2x16, unpackSnorm2x16, floatBitsToUint, uintBitsToFloat,
  varying, cameraViewMatrix, faceDirection, positionPrevious
} from 'three/tsl';
import { FoliageMaterial } from './FoliageMaterial.js';

export const RINGS = [ { r0: 0, r1: 8, seg: 6, cap: 60000 }, { r0: 8, r1: 26, seg: 3, cap: 120000 }, { r0: 26, r1: 60, seg: 2, cap: 140000 }, { r0: 60, r1: 130, seg: 1, cap: 160000 } ];
const CELL = 0.04, TILE = 32, MAX_TILES = 2048;

export const pcg2 = /*@__PURE__*/ Fn( ( [ v ] ) => {
  const s = uvec2( v ).toVar(), k = uint( 1664525 ), sh = uvec2( 16, 16 );
  s.assign( s.mul( k ).add( uint( 1013904223 ) ) );
  s.x.addAssign( s.y.mul( k ) ); s.y.addAssign( s.x.mul( k ) ); s.assign( s.bitXor( s.shiftRight( sh ) ) );
  s.x.addAssign( s.y.mul( k ) ); s.y.addAssign( s.x.mul( k ) ); s.assign( s.bitXor( s.shiftRight( sh ) ) );
  return s;
} );
export const u01 = ( u ) => float( u.shiftRight( uint( 8 ) ) ).mul( 1 / 16777216 );
export const cellU = ( c ) => uvec2( uint( c.x.add( int( 0x800000 ) ) ), uint( c.y.add( int( 0x800000 ) ) ) );
const child = ( c, level ) => { const h = pcg2( cellU( c ).add( uint( 1000 ).add( uint( level ).mul( uint( 977 ) ) ) ) ); return c.mul( 2 ).add( ivec2( int( h.x.bitAnd( uint( 1 ) ) ), int( h.y.bitAnd( uint( 1 ) ) ) ) ); };

export class GrassField {

  // ground( xz ) -> vec4( height, normal.x, normal.z, density 0..1 )   look( xz ) -> vec4( tip albedo rgb linear, height m )
  // wind( xz, t ) -> float gust 0..1   push( xz ) -> vec3( lean x, lean z, flatten )   windDir: uniform vec2
  constructor( { ground, look, wind, windDir, push } ) {

    this.time = uniform( 0 ); this.prevTime = uniform( 0 ); this.eye = uniform( new THREE.Vector3() ); this.px = uniform( 0.0016 );
    this.planes = uniformArray( [ 0, 1, 2, 3 ].map( () => new THREE.Vector4() ) );
    const args = new Uint32Array( RINGS.length * 5 ); let total = 0;
    RINGS.forEach( ( r, i ) => { args.set( [ ( 2 * r.seg - 1 ) * 3, 0, 0, 0, total ], i * 5 ); r.off = total; total += r.cap; } );
    const argAttr = new THREE.IndirectStorageBufferAttribute( args, 1 ), argS = storage( argAttr, 'uint', args.length ).toAtomic();
    const A = instancedArray( total, 'uvec4' ), B = instancedArray( total, 'uvec4' ), C = instancedArray( total, 'uvec4' );
    this.tileData = new Int32Array( MAX_TILES * 4 ); this.tileAttr = new THREE.StorageBufferAttribute( this.tileData, 4 ); this.tileCount = 0;
    const tiles = storage( this.tileAttr, 'ivec4', MAX_TILES ).toReadOnly();
    const ringU = uniformArray( RINGS.map( ( r ) => new THREE.Vector4( r.r0, r.r1, r.off, r.cap ) ) );
    const lastR = RINGS[ RINGS.length - 1 ].r1;

    this.reset = Fn( () => { atomicStore( argS.element( instanceIndex.mul( uint( 5 ) ).add( uint( 1 ) ) ), uint( 0 ) ); } )().compute( RINGS.length ).setName( 'Grass reset' );

    this.kernel = Fn( () => {

      const tile = tiles.element( instanceIndex.shiftRight( uint( 10 ) ) ).toVar(), ci = instanceIndex.bitAnd( uint( 1023 ) );
      const lvl = tile.z.toVar(), ring = ringU.element( tile.w ).toVar();
      const cell = ivec2( tile.xy ).mul( TILE ).add( ivec2( int( ci.bitAnd( uint( 31 ) ) ), int( ci.shiftRight( uint( 5 ) ) ) ) ).toVar();

      // walk down to the ring 0 blade this cell stands for
      const id = ivec2( cell ).toVar();
      for ( let l = RINGS.length - 1; l >= 1; l -- ) If( lvl.greaterThanEqual( l ), () => { id.assign( child( id, l - 1 ) ); } );
      const h1 = pcg2( cellU( id ) ).toVar(), r = vec2( u01( h1.x ), u01( h1.y ) ).toVar();
      const xz = vec2( id ).add( r ).mul( CELL ).toVar(), d = length( xz.sub( this.eye.xz ) ).toVar();
      If( d.lessThan( ring.x ).or( d.greaterThanEqual( ring.y ) ), () => { Return(); } );

      const g = ground( xz ).toVar(), root = vec3( xz.x, g.x, xz.y ).toVar();
      const side = ( i ) => { const p = this.planes.element( i ); return dot( p.xyz, root ).add( p.w ); };
      If( min( min( side( 0 ), side( 1 ) ), min( side( 2 ), side( 3 ) ) ).lessThan( - 0.9 ), () => { Return(); } );
      const h2 = pcg2( h1.add( uint( 91 ) ) ).toVar(), q = vec2( u01( h2.x ), u01( h2.y ) ).toVar(), q3 = u01( pcg2( h2 ).x ).toVar();
      If( q3.greaterThanEqual( g.w ), () => { Return(); } );                       // density map

      // blades which do not exist in the next ring shrink away before its border
      const kid = child( cell.shiftRight( uvec2( 1, 1 ) ), lvl ), survives = kid.x.equal( cell.x ).and( kid.y.equal( cell.y ) ).and( ring.y.lessThan( lastR - 1 ) );
      const edge = smoothstep( ring.y.mul( 0.62 ), ring.y, d.add( q.x.sub( 0.5 ).mul( ring.y ).mul( 0.25 ) ) );
      const keep = select( survives, float( 1 ), edge.oneMinus() ).mul( g.w.sub( q3 ).div( 0.15 ).clamp( 0.35, 1 ) ).toVar();
      If( keep.lessThan( 0.05 ), () => { Return(); } );

      // clump: nearest of 4 jittered points on a 0.55 m grid
      const CS = 0.55, best = float( 9 ).toVar(), cp = vec2( 0 ).toVar(), ch = vec2( 0 ).toVar(), base = ivec2( floor( xz.div( CS ).sub( 0.5 ) ) ).toVar();
      for ( let j = 0; j < 2; j ++ ) for ( let i = 0; i < 2; i ++ ) {
        const c = base.add( ivec2( i, j ) ), hh = pcg2( cellU( c ).add( uint( 555 ) ) ).toVar();
        const p = vec2( c ).add( vec2( u01( hh.x ), u01( hh.y ) ).mul( 0.6 ).add( 0.2 ) ).mul( CS ).toVar(), dd = length( p.sub( xz ) ).toVar();
        If( dd.lessThan( best ), () => { best.assign( dd ); cp.assign( p ); const h3 = pcg2( hh ); ch.assign( vec2( u01( h3.x ), u01( h3.y ) ) ); } );
      }

      const lk = look( xz ).toVar(), ps = push( xz ).toVar();
      const ang = mix( q.x, ch.x, 0.45 ).mul( 6.28318 ), face = vec2( cos( ang ), sin( ang ) ).toVar();
      const height = lk.w.mul( mix( 0.7, 1.3, ch.y ) ).mul( mix( 0.7, 1.15, q.y ) ).mul( keep ).mul( ps.z.mul( - 0.45 ).add( 1 ) ).toVar();
      const rest = face.mul( mix( 0.15, 0.55, r.x ) ).sub( cp.sub( xz ).mul( 0.5 ) ).add( ps.xy ).toVar(), phase = r.y.mul( 6.28318 ).toVar();
      const leanAt = ( t ) => { const w = wind( xz, t ).toVar(); return { w, L: rest.add( windDir.mul( w.mul( 0.85 ).add( sin( t.mul( 5.5 ).add( phase ) ).mul( 0.05 ).mul( w.add( 0.3 ) ) ) ) ) }; };
      const solve = ( L ) => {
        const len = length( L ).max( 1e-3 ).toVar(), th = min( len, 1.35 ).toVar(), dir = L.div( len ).toVar(), s = sin( th ).toVar(), c = cos( th ).toVar();
        return { T: vec3( dir.x.mul( s ), c, dir.y.mul( s ) ).mul( height ), B: vec3( dir.x.mul( c ).negate(), s, dir.y.mul( c ).negate() ).mul( height.mul( th.mul( 0.22 ).add( 0.03 ) ) ) };
      };
      const now = leanAt( this.time ), a = solve( now.L ), T = a.T.toVar(), Bo = a.B.toVar(), Tp = solve( leanAt( this.prevTime ).L ).T.toVar();

      const slot = atomicAdd( argS.element( uint( tile.w.mul( 5 ).add( 1 ) ) ), uint( 1 ) ).toVar();
      If( slot.greaterThanEqual( uint( ring.w ) ), () => { Return(); } );
      const o = slot.add( uint( ring.z ) ).toVar();
      const width = mix( 0.0028, 0.0055, r.x ).mul( max( float( 1 ), d.div( 7 ).pow( 0.6 ) ) );
      const dry = smoothstep( 0.95, 0.96, q.y ), tip = mix( lk.xyz.mul( mix( 0.85, 1.15, ch.x ) ), vec3( 0.32, 0.26, 0.11 ), dry.mul( 0.8 ) );
      A.element( o ).assign( uvec4( floatBitsToUint( root.x ), floatBitsToUint( root.y ), floatBitsToUint( root.z ), packUnorm4x8( vec4( tip.clamp( 0, 1 ).sqrt(), now.w ) ) ) );
      B.element( o ).assign( uvec4( packHalf2x16( T.xy ), packHalf2x16( vec2( T.z, Bo.x ) ), packHalf2x16( Bo.yz ), packHalf2x16( vec2( width, height ) ) ) );
      C.element( o ).assign( uvec4( packSnorm2x16( vec2( face.y.negate(), face.x ) ), packHalf2x16( Tp.xy ), packHalf2x16( vec2( Tp.z, d ) ), packUnorm4x8( vec4( g.yz.mul( 0.5 ).add( 0.5 ), q.y, keep ) ) ) );

    } )().computeKernel( [ 64 ] ).setName( 'Grass place' );

    // a full ring must not draw into the records of the next one
    const caps = uniformArray( RINGS.map( ( r ) => r.cap ), 'uint' );
    this.limit = Fn( () => { atomicMin( argS.element( instanceIndex.mul( uint( 5 ) ).add( uint( 1 ) ) ), caps.element( instanceIndex ) ); } )().compute( RINGS.length ).setName( 'Grass limit' );

    // ---------- draw
    const vN = varying( vec3( 0 ), 'gN' ), vS = varying( vec3( 0 ), 'gS' ), vG = varying( vec3( 0 ), 'gG' ), vC = varying( vec4( 0 ), 'gC' ), vD = varying( vec4( 0 ), 'gD' );
    const position = Fn( ( builder ) => {
      const a = A.element( instanceIndex ).toVar(), b = B.element( instanceIndex ).toVar(), c = C.element( instanceIndex ).toVar();
      const root = vec3( uintBitsToFloat( a.x ), uintBitsToFloat( a.y ), uintBitsToFloat( a.z ) ).toVar();
      const b0 = unpackHalf2x16( b.x ), b1 = unpackHalf2x16( b.y ).toVar(), b2 = unpackHalf2x16( b.z ), b3 = unpackHalf2x16( b.w ).toVar(), c2 = unpackHalf2x16( c.z ).toVar();
      const T = vec3( b0, b1.x ).toVar(), Bo = vec3( b1.y, b2 ).toVar(), Tp = vec3( unpackHalf2x16( c.y ), c2.x );
      const at = attribute( 'position', 'vec3' ), t = at.y, x = at.x, k = mix( 0.75, 1.25, t ), t1 = t.oneMinus();
      const bow = Bo.mul( t.mul( t1 ).mul( 3 ).mul( k ) ).toVar(), p = root.add( T.mul( t ) ).add( bow ).toVar();
      const tan = normalize( T.add( Bo.mul( t.mul( - 2 ).add( 1 ).mul( k ).add( t.mul( t1 ).mul( 0.5 ) ).mul( 3 ) ) ) ).toVar();
      const V = this.eye.sub( p ).toVar(), dist = length( V ).toVar(), Vn = V.div( dist ).toVar();     // own eye, not cameraPosition: that is the sun in a shadow pass
      const s2 = unpackSnorm2x16( c.x ), S0 = vec3( s2.x, 0, s2.y ), S1 = normalize( S0.sub( tan.mul( dot( S0, tan ) ) ) ).toVar();
      const right = normalize( cross( vec3( 0, 1, 0 ), Vn ) ).toVar(), on = smoothstep( 0.55, 1, abs( dot( S1, Vn ) ) );        // edge-on: turn to the camera
      const S = normalize( mix( S1, right.mul( sign( dot( S1, right ).add( 1e-4 ) ) ), on.mul( 0.75 ) ) ).toVar();
      const profile = t1.mul( t.mul( 1.6 ).add( 1 ) ).max( 0 ).pow( 0.75 );
      const hw = max( b3.x.mul( profile ), this.px.mul( dist ).mul( 0.55 ).mul( t1.mul( 0.75 ).add( 0.25 ) ) );
      const off = S.mul( x ).mul( hw ).toVar(), u = unpackUnorm4x8( a.w ), e = unpackUnorm4x8( c.w ), nx = e.xy.mul( 2 ).sub( 1 ).toVar();
      vN.assign( cross( S, tan ) ); vS.assign( S.mul( x ) ); vG.assign( vec3( nx.x, 1, nx.y ) ); vC.assign( vec4( u.xyz.mul( u.xyz ), u.w ) ); vD.assign( vec4( t, c2.y, e.z, b3.y ) );
      if ( builder.needsPreviousData() ) positionPrevious.assign( root.add( Tp.mul( t ) ).add( bow ).add( off ) );
      return p.add( off );
    } );

    const t = vD.x, far = smoothstep( 12, 70, vD.y );
    const m = this.material = new FoliageMaterial( { side: THREE.DoubleSide } );
    m.positionNode = position();
    const nBlade = normalize( vN ).mul( faceDirection ).add( vS.mul( 0.55 ) ).add( vec3( 0, 0.35, 0 ) );
    m.normalNode = normalize( cameraViewMatrix.mul( vec4( normalize( mix( normalize( nBlade ), normalize( vG ), far.mul( 0.8 ) ) ), 0 ) ).xyz );
    const rootShade = mix( mix( 0.22, 0.7, far ), 1, smoothstep( 0, 0.75, t ) );
    m.colorNode = vC.xyz.mul( mix( vec3( 0.55, 0.75, 0.55 ), vec3( 1 ), t ) ).mul( rootShade );
    m.aoNode = mix( mix( 0.25, 0.75, far ), 1, smoothstep( 0, 0.7, t ) );
    m.thicknessNode = t.mul( 0.8 ).add( 0.2 );                          // more light through the thin upper part
    m.glossNode = smoothstep( 8, 45, vD.y ).oneMinus().mul( t ).mul( 0.55 );

    this.object = new THREE.Group(); this.object.name = 'Grass';
    this.meshes = RINGS.map( ( r, i ) => {
      const pos = new Float32Array( ( 2 * r.seg + 1 ) * 3 ), ix = [];
      for ( let k = 0; k < r.seg; k ++ ) { const v = Math.pow( k / r.seg, 0.9 ); pos.set( [ - 1, v, 0, 1, v, 0 ], k * 6 ); }
      pos.set( [ 0, 1, 0 ], r.seg * 6 );
      for ( let k = 0; k < r.seg - 1; k ++ ) { const a = k * 2; ix.push( a, a + 1, a + 3, a, a + 3, a + 2 ); }
      ix.push( 2 * r.seg - 2, 2 * r.seg - 1, 2 * r.seg );
      const g = new THREE.BufferGeometry(); g.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ) ); g.setIndex( ix ); g.setIndirect( argAttr, i * 20 );
      const mesh = new THREE.Mesh( g, m ); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = i === 0; mesh.name = `Grass ${ i }`; this.object.add( mesh ); return mesh;
    } );
    this._vp = new THREE.Matrix4(); this._fr = new THREE.Frustum(); this._box = new THREE.Box3();
  }

  // call once per frame before rendering. internalHeight = height of the scene pass in pixels. yRange( x, z, size ) -> [ min, max ] of the terrain tile
  update( renderer, camera, time, dt, internalHeight, yRange ) {
    const c = camera.position, n = this.tileData, box = this._box; let k = 0;
    this.time.value = time; this.prevTime.value = time - dt; this.eye.value.copy( c ); this.px.value = 2 * Math.tan( camera.fov * Math.PI / 360 ) / internalHeight;
    camera.updateMatrixWorld(); this._vp.multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse );
    this._fr.setFromProjectionMatrix( this._vp, camera.coordinateSystem, camera.reversedDepth );
    for ( let i = 0; i < 4; i ++ ) { const p = this._fr.planes[ i ]; this.planes.array[ i ].set( p.normal.x, p.normal.y, p.normal.z, p.constant ); }
    RINGS.forEach( ( r, ri ) => {
      const s = CELL * ( 1 << ri ) * TILE, cx = Math.floor( c.x / s ), cz = Math.floor( c.z / s ), m = Math.ceil( r.r1 / s ) + 1;
      for ( let j = - m; j <= m; j ++ ) for ( let i = - m; i <= m; i ++ ) {
        const x = ( cx + i ) * s, z = ( cz + j ) * s, nx = Math.max( x - c.x, 0, c.x - x - s ), nz = Math.max( z - c.z, 0, c.z - z - s );
        if ( nx * nx + nz * nz > r.r1 * r.r1 ) continue;
        const fx = Math.max( Math.abs( x - c.x ), Math.abs( x + s - c.x ) ), fz = Math.max( Math.abs( z - c.z ), Math.abs( z + s - c.z ) );
        if ( fx * fx + fz * fz < r.r0 * r.r0 ) continue;
        const y = yRange( x, z, s ); box.min.set( x - 0.5, y[ 0 ] - 0.2, z - 0.5 ); box.max.set( x + s + 0.5, y[ 1 ] + 1.4, z + s + 0.5 );
        if ( this._fr.intersectsBox( box ) && k < MAX_TILES ) n.set( [ cx + i, cz + j, ri, ri ], 4 * k ++ );
      }
    } );
    this.tileCount = k; this.tileAttr.needsUpdate = true;
    renderer.compute( this.reset ); if ( k > 0 ) { renderer.compute( this.kernel, [ k * 16, 1, 1 ] ); renderer.compute( this.limit ); }
  }

}
```
Notes
- `renderer.compute( node, dispatchSize )` needs `computeKernel()`; a node made with `.compute( count )` throws [V].
- Shift counts on `uvec2` need `uvec2( 16, 16 )`, not a scalar [M].
- Blades taller than `eye - 0.4 m` within 0.5 m of the lens will slap the camera. Multiply `height` by `smoothstep( .3, .9, d )` in areas with tall grass.
- `ring 0` casting: the 14 m clipmap level is enough. Rings 1+ do not cast.
- Untested idea for ring 3: draw it non-instanced (`blade = vertexIndex / 3`, `atomicAdd( args.vertexCount, 3 )`) to dodge the small-instance cost. `geometry.attributes.position` still has to exist, see how `MeshletBatch.createPulledGeometry()` does it.

## 5. Wind and interaction

### 5.1 One wind field
```js
// file: vegetation/wind.js
import * as THREE from 'three/webgpu';
import { Fn, texture, uniform } from 'three/tsl';
export const windDir = uniform( new THREE.Vector2( 0.8, 0.6 ) );      // unit vector, turn it slowly (under 2 deg/s)
export const windStrength = uniform( 0.6 );
// noise: 256x256 tileable RGBA8, repeat, linear. R = 3-octave Perlin with 4 periods, G = Perlin with 12 periods
export const createWind = ( noise ) => Fn( ( [ xz, t ] ) => {
  const g1 = texture( noise, xz.div( 95 ).sub( windDir.mul( t.mul( 5 / 95 ) ) ) ).level( 0 ).r;        // 5 m/s gust fronts
  const g2 = texture( noise, xz.div( 23 ).sub( windDir.mul( t.mul( 3.2 / 23 ) ) ) ).level( 0 ).g;      // small eddies
  return g1.mul( g1 ).mul( 0.75 ).add( g2.mul( 0.25 ) ).mul( windStrength );                           // squared: calm is common, gusts are events
} );
```
- If the direction changes, accumulate the scroll offset on the CPU (`offset += dir * speed * dt`) instead of `dir * t`, or the whole pattern swings around the origin.
- Use `.level( 0 )` in compute and vertex stages.
- `strength` by area: misty forest .25, lake .35, meadow .6, golden hill .85, cliff ridge 1.0. Lerp over 6 s when the area changes. Feed the same number to the audio engine and the cloth, water and leaf particles.
- Grass bob `sin( 5.5 t + phase )`, amplitude `.05 (gust + .3)` rad. For a calmer look lower 5.5 to 3.8 before touching the amplitude.
- Brighten blades slightly by gust (`tint *= 1 + .12 gust`) and the light wave rolling over the field appears for free. The record already carries gust in `vC.w`.

### 5.2 Trees (vertex, per tree phase `f`, attributes from section 9) [I, the two-term version was measured]
```
trunk  : off.xz += dir * ( .010 H ) * ( y/H )^2 * ( gust(xzTree) * 1.4 + .25 sin( .9 t + f ) )
branch : off    += dir3 * aWind.y * ( .10 gust + .035 sin( 1.7 t + 6.28 aWind.x + f ) )     y also gets -.4 of it
leaf   : off    += normal * aWind.z * ( .012 + .03 gust ) * sin( 6.5 t + 6.28 aWind.w + 3 x )
```
Willow: multiply the branch term by 2.2 and use `.8 t`. Always write `positionPrevious` with `t - dt` when `builder.needsPreviousData()`, else TAAU smears crowns.

### 5.3 Grass bending round the walker
Two parts, both feed `push( xz ) -> vec3( leanX, leanZ, flatten )`.
1. **Body, no memory**: `v = xz - player`, `a = 1 - smoothstep( .12, .55, |v| )`, lean `v/|v| * a * 1.1`. While sitting use radius .8 and `flatten = a * .7`.
2. **Trail map**: 256 x 256 cells of 6 cm (15.4 m), toroidal storage buffer of `uvec2`. One pass per frame (65,536 cells, 1,024 workgroups, expect < .1 ms).
```
cell (i,j): c0 = floor(player/.06) - 128;  w = c0 + ((ij - c0) & 255)          world cell for this slot
tag = ((w >> 8) & 255) packed;  if tag != stored tag -> clear                 slot now belongs to new ground
lean *= exp( -dt / 2.2 );  flat *= exp( -dt / 6 )                             slow soft recovery reads as calm
per foot on the ground: a = 1 - smoothstep( .05, .16, |w*.06 - foot| )
  lean = mix( lean, normalize( w*.06 - foot ) * .9 + walkDir * .35, a );  flat = max( flat, a )
store x = packSnorm2x16( lean / 1.5 ),  y = tag | unorm8( flat ) << 16
```
Read it with 4 neighbours and bilinear weights. Flowers and ferns read the same map. The path behind the walker stays visible for about 5 s, which looks lovely on camera.

## 6. Shading

### 6.1 Foliage lighting model (used by the prototype for grass, leaves and petals) [M]
```js
// file: vegetation/FoliageMaterial.js
import * as THREE from 'three/webgpu';
import { float, vec3, normalView, positionViewDirection, diffuseColor, normalize, uniform } from 'three/tsl';

class FoliageLightingModel extends THREE.PhysicalLightingModel {
  constructor( o ) { super(); this.o = o; }
  direct( { lightDirection, lightColor, reflectedLight } ) {
    const { wrap, thick, gloss, through, tintThrough } = this.o, a = diffuseColor.rgb, ndl = normalView.dot( lightDirection );
    const diff = ndl.add( wrap ).div( ( 1 + wrap ) ** 2 ).clamp();                                    // energy-kept wrap
    const toward = positionViewDirection.negate().dot( lightDirection ).clamp();                      // looking into the sun
    const back = toward.pow( 5 ).mul( 0.9 ).add( ndl.negate().clamp().mul( 0.35 ) ).mul( thick );
    reflectedLight.directDiffuse.addAssign( lightColor.mul( a ).mul( diff.div( Math.PI ).add( tintThrough.mul( back ).mul( through ) ) ) );
    if ( gloss !== null ) {
      const H = normalize( lightDirection.add( positionViewDirection ) ), ndh = normalView.dot( H ).clamp(), p = 40;
      reflectedLight.directSpecular.addAssign( lightColor.mul( ndh.pow( p ) ).mul( gloss ).mul( 0.09 ).mul( ndl.clamp().add( 0.15 ) ) );
    }
  }
  indirectSpecular() {}                                                                                // the sky reflected in flat cards turns them pale
}

export class FoliageMaterial extends THREE.MeshStandardNodeMaterial {
  constructor( p ) { super( { roughness: 0.8, metalness: 0, ...p } ); this.wrap = 0.3; this.through = 0.6; this.tintThrough = vec3( 1.3, 1.25, 0.45 ); this.thicknessNode = null; this.glossNode = null; }
  setupLightingModel() { return new FoliageLightingModel( { wrap: this.wrap, through: this.through, tintThrough: this.tintThrough, thick: this.thicknessNode ?? float( 1 ), gloss: this.glossNode } ); }
}
```
`lightColor` already contains the shadow, so shaded leaves do not glow [V]. Presets: grass wrap .30 through .60; broad leaf .35 / .55; needles .25 / .20, tint (1.1,1.15,.6); petals .40 / .35, tint (1,1,1).

### 6.2 Normals
- Grass: `faceDirection * cross(side, tangent) + .55 * side * across + (0,.35,0)`, then toward the terrain normal: `mix( .., terrainN, .8 smoothstep(12, 70, d) )`. Without the far blend the field sparkles.
- Leaves: `mix( cardN, crownDomeN, dome )` with `dome` .35-.6 per species, same normal on both faces: `normalNode = normalViewGeometry` (three flips the default one on back faces, not a custom node) [V].

### 6.3 AO gradient
Direct light x `mix( .22, 1, smoothstep(0,.75,t) )`, sky light (`aoNode`) x `mix( .25, 1, smoothstep(0,.7,t) )`. Both relax to .7-.75 beyond 70 m. Keeping strong root AO at distance gives the known dark pepper band at 25-120 m (`threejs-worldgen` issue 01).

### 6.4 Colour and the ground under the grass
- One function `grassTint( xz )` returns linear tip albedo and is called by the grass kernel **and** by the terrain material. Terrain under grass: `mix( tint * .55, tint * .12, densityNear )`, `densityNear = density * ( 1 - smoothstep( 6, 30, d ) )`. Near feet it must be almost black, at 130 m equal to the mean blade colour (`tint * .55`).
- Variation, three scales: 60-90 m drift (+-8 % value, hue from green to straw), 7 m patches (+-10 %), clump (+-15 %). Then 4-5 % dry blades. 12 % (smartcore's figure) looked like brown litter in our denser field [M].

| Area | Tip albedo (linear) | Height m | Density | Dry | Notes |
|---|---|---|---|---|---|
| Bench hill (ref 1) | .115 .190 .035 | .28 | .95 | .03 | fresh, few daisies |
| Yellow field (3) | .100 .165 .040 | .45 | .55 | .03 | flowers do the work |
| Golden hillside (4, 5) | .330 .235 .085 | .62 | .80 | .55 | seed heads, wind .85, through .9 |
| Misty forest (6) | .060 .110 .040 | .22 | .35 | .05 | pink panicle grass .75 m in patches: .42 .20 .22 |
| Shade glade (7) | .050 .120 .035 | .12 | .90 | .02 | clover, rings 0-2 |
| Fog garden (8) | .085 .140 .075 | .30 | .60 | .04 | cool, desaturate 15 % |
| Rock garden (9) | .070 .130 .035 | .10 | .50 | .02 | moss cushions instead near stones |
| Lake shore (11, 12) | .075 .150 .045 | .55 | .70 | .04 | reeds 1.6 m at the edge |

### 6.5 Shadows on and in vegetation
- Ring 0 casts into the near clipmap (measured, adds within noise). Bias: `normalBias .01-.02`, `bias -.0006` for blades. Cards of impostors do not cast; beyond the mesh trees add a soft blob (below).
- Leaf meshes cast real dappled light. Use a caster geometry: LOD1 mesh for LOD0 trees in the second clipmap level.
- **Crown self-shadow without shadow maps** (keeps far trees round, same look at every LOD) [I, idea from smartcore]: at build time put leaves into a 16^3 occupancy grid, for each leaf march 26 directions, transmittance `exp( -k * leaves along ray )`, fit L1 spherical harmonics, store as `snorm8x4` attribute `aVis`. Shader: `sunVis = saturate( aVis.x + dot( aVis.yzw, sunDirLocal ) )`, multiply direct light by `mix( 1, sunVis, k )` with `k` 0 near (real shadow map) to 1 past the shadow range; `aVis.x` is also the leaf's sky AO. Bake it into the impostor with `atlas.outputs.vis`.
- **Tree blob on the ground** past the shadow range: when trees are scattered, splat an ellipse (radius = crown, offset toward the shadow side by `H / tan(sunElevation) * .5`, clamped) into a 1024 px, 4 km "canopy" texture. Terrain and grass multiply direct sun by `1 - .7 canopy`, sky by `1 - .35 canopy`. The same texture dims ambient under forests, thins grass and picks ferns.
- three also has `tsl/display/SSSNode.js` (screen-space contact shadows from depth, `maxDistance .1`). It is what Ghost of Tsushima leans on for grass detail. Half resolution, only if the budget allows.

## 7. Flowers

### 7.1 Placement: same machinery, second kernel
- Grid of .16 m cells, tiles 32x32, reach 60 m; one record per cell at most. Rings: near 0-9 m (full mesh), mid 9-32 m (low mesh), far 32-90 m (a "dot": 2 triangles facing the camera on a widened stem, head colour, 1.2 px minimum).
- Species choice per cell: 8 species max per area through a `uniformArray` table `( share, height, colonySize, minLight )`. `colony = smoothstep( .45, .62, noise( xz / size + seed_s ) )`. Take the species with the largest `colony * share * hash`. Flowers in colonies look natural, evenly mixed confetti does not.
- Buckets: `( species, lod )`, each an indirect record in one args buffer, one shared id buffer partitioned by capacity. Mesh count = species x 2 + 1 far draw. 10 species = 21 draws.
- Flowers are placed **on top** of the grass height: `h = max( species.h, grassHeight * 1.15 )`, else they vanish in the blades.
- Past 90 m add the flower colour to the terrain and grass tint: `mix( tint, headColour, .55 * colony * coverage )`. This is what makes the yellow field read as solid yellow at the horizon.

| Field | Flowers/m2 near | Visible near / mid / far | Triangles |
|---|---|---|---|
| Meadow accents | 3 | 0.2k / 2k / 9k | 150k |
| Yellow field (ref 3) | 24 | 1.5k / 16k / 45k (thinned) | 1.0M worst, use the mid mesh from 5 m |
| Lily garden (ref 8) | 8 | .5k / 5k / - | 260k |

### 7.2 Mesh generator [M: built and rendered, silhouettes readable, needs art tuning]
Triangles near / mid: daisy 158/32, poppy 114/36, buttercup 86/30, cosmos 120/34, lily 122/40, lavender 238/54, lupin 442/90, rapeseed 267/60, yarrow 384/76.

```js
// file: vegetation/flowers.js      aCol = rgb albedo, w: 0..1 position on stem, 2 = petal
import * as THREE from 'three/webgpu';
import { rng } from './plants.js';
export function flowerMesh( f, lod, seed ) {
  const R = rng( seed ), r = () => R() * 2 - 1, P = [], N = [], C = [], I = [], v = () => P.length / 3, TAU = 6.28318;
  const put = ( p, n, col, t ) => { P.push( ...p ); const l = Math.hypot( ...n ) || 1; N.push( n[ 0 ] / l, n[ 1 ] / l, n[ 2 ] / l ); C.push( ...col, t ); };
  const lx = ( a, b, t ) => a.map( ( x, i ) => x + ( b[ i ] - x ) * t ), H = f.h, bend = ( y ) => [ 0.10 * H * ( y / H ) ** 2 * ( f.nod || 1 ), y, 0 ];
  { // stem: 3-sided tube
    const S = lod ? 2 : 5, w = f.stem || 0.0016, b = v();
    for ( let s = 0; s <= S; s ++ ) { const y = H * s / S, c = bend( y ); for ( let k = 0; k < 3; k ++ ) { const a = k / 3 * TAU; put( [ c[ 0 ] + Math.cos( a ) * w, c[ 1 ], Math.sin( a ) * w ], [ Math.cos( a ), 0.2, Math.sin( a ) ], lx( [ .03, .07, .015 ], [ .09, .17, .04 ], s / S ), s / S ); } }
    for ( let s = 0; s < S; s ++ ) for ( let k = 0; k < 3; k ++ ) { const a = b + s * 3 + k, c = b + s * 3 + ( k + 1 ) % 3; I.push( a, c, c + 3, a, c + 3, a + 3 ); }
  }
  const nl = lod ? Math.ceil( ( f.leaves || 0 ) / 3 ) : f.leaves || 0;
  for ( let i = 0; i < nl; i ++ ) {
    const u = i / nl, y = H * ( .06 + .6 * u ), a = i * 2.4, L = f.leafL * ( 1 - .5 * u ), W = f.leafW, c = bend( y ), ca = Math.cos( a ), sa = Math.sin( a ), b = v();
    for ( const [ t, x ] of [ [ 0, 0 ], [ .45, 1 ], [ .45, - 1 ], [ 1, 0 ] ] ) put( [ c[ 0 ] + ca * L * t - sa * x * W * .5, c[ 1 ] + L * ( .55 * t - .75 * t * t ), c[ 2 ] + sa * L * t + ca * x * W * .5 ], [ - ca * .3, 1, - sa * .3 ], lx( [ .045, .10, .02 ], [ .10, .19, .045 ], t ), y / H );
    I.push( b, b + 1, b + 2, b + 1, b + 3, b + 2 );
  }
  const petal = ( o, tilt, az, L, W, lift, curl, c0, c1, hi ) => { // hi: 8 triangles, else 2
    const ca = Math.cos( az ), sa = Math.sin( az ), rows = hi ? [ [ 0, 0 ], [ .38, .82 ], [ .75, 1 ], [ 1, 0 ] ] : [ [ 0, 0 ], [ .6, 1 ], [ 1, 0 ] ], b = v();
    let px = 0, py = 0, pt = 0;
    for ( const [ t, w0 ] of rows ) {
      const e = lift - curl * t, d = ( t - pt ) * L, w = w0 * W * .5; px += Math.cos( e ) * d; py += Math.sin( e ) * d; pt = t;
      const at = ( y, s ) => { const X = ca * px - sa * s; return [ o[ 0 ] + X + tilt * y, o[ 1 ] + y - X * tilt, o[ 2 ] + sa * px + ca * s ]; };
      const n = [ - Math.sin( e ) * ca, Math.cos( e ), - Math.sin( e ) * sa ], col = lx( c0, c1, t );
      if ( w === 0 ) put( at( py, 0 ), n, col, 2 );
      else { put( at( py + w * .35, - w ), [ n[ 0 ] + sa * .35, n[ 1 ], n[ 2 ] - ca * .35 ], col, 2 ); if ( hi ) put( at( py, 0 ), n, col.map( ( q ) => q * .92 ), 2 ); put( at( py + w * .35, w ), [ n[ 0 ] - sa * .35, n[ 1 ], n[ 2 ] + ca * .35 ], col, 2 ); }
    }
    if ( hi ) I.push( b, b + 1, b + 2, b, b + 2, b + 3, b + 1, b + 4, b + 5, b + 1, b + 5, b + 2, b + 2, b + 5, b + 6, b + 2, b + 6, b + 3, b + 4, b + 7, b + 5, b + 5, b + 7, b + 6 ); else I.push( b, b + 1, b + 2, b + 1, b + 3, b + 2 );
  };
  const top = bend( H ), tilt = f.face ?? 0.25;
  if ( f.form === 'disc' ) {
    const n = lod ? Math.min( f.n, 6 ) : f.n, W = f.w * f.n / n;
    for ( let q = 0; q < ( f.rows || 1 ); q ++ ) for ( let i = 0; i < n; i ++ ) petal( [ top[ 0 ], top[ 1 ] + q * .002, 0 ], tilt, ( i + q * .5 ) / n * TAU + r() * .08, f.l * ( 1 - q * .22 ) * ( 1 + r() * .07 ), W, f.lift + q * .35 + r() * .1, f.curl, f.c0, f.c1, ! lod );
    const b = v(), m = lod ? 4 : 8; put( [ top[ 0 ], top[ 1 ] + f.ch, 0 ], [ 0, 1, 0 ], f.cc1, 2 );
    for ( let i = 0; i < m; i ++ ) { const a = i / m * TAU; put( [ top[ 0 ] + Math.cos( a ) * f.cr, top[ 1 ] + .001, Math.sin( a ) * f.cr ], [ Math.cos( a ), .5, Math.sin( a ) ], f.cc0, 2 ); }
    for ( let i = 0; i < m; i ++ ) I.push( b, b + 1 + i, b + 1 + ( i + 1 ) % m );
  } else {
    const n = lod ? Math.ceil( f.n * .35 ) : f.n, k = lod ? 1.7 : 1;
    for ( let i = 0; i < n; i ++ ) {
      const u = ( i + .5 ) / n, az = i * 2.4 + r() * .3;
      if ( f.form === 'spike' ) { const c = bend( H * ( 1 - f.span * ( 1 - u ) ) ), s = ( 1 - .55 * u ) * k; for ( let j = 0; j < ( lod ? 1 : f.pp ); j ++ ) petal( c, 0, az + j * .9 - .45, f.l * s, f.w * s, f.lift - j * .5, f.curl, f.c0, lx( f.c1, f.c0, u * .5 ), false ); }
      else { const q = f.rad * Math.sqrt( u ), o = [ top[ 0 ] + Math.cos( az ) * q, top[ 1 ] + f.dome * ( 1 - u ), Math.sin( az ) * q ], m = lod ? 2 : f.pn; for ( let j = 0; j < m; j ++ ) petal( o, 0, j / m * TAU + az, f.l * k, f.w * k, f.lift, f.curl, f.c0, f.c1, false ); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute( 'position', new THREE.Float32BufferAttribute( P, 3 ) ); g.setAttribute( 'normal', new THREE.Float32BufferAttribute( N, 3 ) ); g.setAttribute( 'aCol', new THREE.Float32BufferAttribute( C, 4 ) ); g.setIndex( I ); return g;
}
// h total height, n petals or florets, l/w petal length and width, lift angle from horizontal, curl bend outward, cr/ch centre radius and height (metres, radians)
export const FLOWERS = {
  daisy: { form: 'disc', h: .32, n: 14, l: .022, w: .009, lift: .12, curl: .25, c0: [ .72, .72, .68 ], c1: [ .88, .88, .86 ], cr: .0075, ch: .004, cc0: [ .62, .33, .01 ], cc1: [ .85, .58, .03 ], leaves: 4, leafL: .07, leafW: .014 },
  poppy: { form: 'disc', h: .48, n: 4, rows: 2, l: .042, w: .062, lift: .65, curl: .55, c0: [ .10, .004, .004 ], c1: [ .72, .035, .015 ], cr: .007, ch: .009, cc0: [ .02, .03, .015 ], cc1: [ .05, .07, .03 ], leaves: 6, leafL: .12, leafW: .02, nod: 1.6 },
  buttercup: { form: 'disc', h: .36, n: 5, l: .014, w: .0135, lift: .75, curl: .5, c0: [ .62, .42, .004 ], c1: [ .90, .70, .01 ], cr: .004, ch: .004, cc0: [ .5, .4, .02 ], cc1: [ .65, .55, .05 ], leaves: 4, leafL: .08, leafW: .03 },
  cosmos: { form: 'disc', h: .72, n: 8, l: .038, w: .027, lift: .18, curl: .3, c0: [ .42, .08, .22 ], c1: [ .78, .36, .56 ], cr: .006, ch: .004, cc0: [ .55, .3, .01 ], cc1: [ .8, .55, .03 ], leaves: 9, leafL: .12, leafW: .006 },
  lilyWhite: { form: 'disc', h: .70, n: 6, l: .095, w: .036, lift: 1.15, curl: 1.35, c0: [ .52, .62, .34 ], c1: [ .88, .87, .83 ], cr: .004, ch: .05, cc0: [ .45, .5, .2 ], cc1: [ .75, .42, .05 ], leaves: 18, leafL: .15, leafW: .016, stem: .004, face: .7 },
  lilyPurple: { form: 'disc', h: .62, n: 6, l: .085, w: .038, lift: 1.05, curl: 1.35, c0: [ .62, .48, .66 ], c1: [ .36, .12, .44 ], cr: .004, ch: .045, cc0: [ .45, .5, .2 ], cc1: [ .75, .42, .05 ], leaves: 16, leafL: .15, leafW: .016, stem: .004, face: .7 },
  lavender: { form: 'spike', h: .52, span: .32, n: 46, pp: 2, l: .022, w: .014, lift: .75, curl: .4, c0: [ .14, .09, .34 ], c1: [ .34, .24, .62 ], leaves: 12, leafL: .08, leafW: .005 },
  lupin: { form: 'spike', h: .85, span: .48, n: 96, pp: 2, l: .032, w: .022, lift: .7, curl: .9, c0: [ .24, .08, .42 ], c1: [ .62, .36, .72 ], leaves: 14, leafL: .13, leafW: .022, stem: .004 },
  rapeseed: { form: 'umbel', h: .95, n: 26, rad: .045, dome: .05, pn: 4, l: .012, w: .0105, lift: .35, curl: .5, c0: [ .66, .52, .01 ], c1: [ .92, .78, .02 ], leaves: 10, leafL: .16, leafW: .035, stem: .0032 },
  yarrow: { form: 'umbel', h: .55, n: 40, rad: .05, dome: .014, pn: 4, l: .0062, w: .0062, lift: .3, curl: .4, c0: [ .70, .68, .58 ], c1: [ .86, .85, .80 ], leaves: 10, leafL: .10, leafW: .014, stem: .0024 }
};
```
Spike floret sizes and stem widths above are already corrected from what I saw on screen (florets were too small, stems too thick). Per instance: yaw, scale .8-1.2, lean 0-.25 rad, hue +-4 %, petal value +-8 %. Wind: same lean solve as grass with stiffness .6, plus a nod of the head `.08 sin( 2.1 t + phase )`. Shade with `FoliageMaterial`, `normalNode = normalViewGeometry * faceDirection`.

## 8. Ferns, bushes, reeds, water plants

- **Fern** (ref 6): 9-11 fronds, golden angle, each a curve with the section 4.4 formula, `h .55-.9 m`, lean 55-75 deg. Near (< 9 m): geometry pinnae, 2 x 16 kites per frond, length `.30 L * sin( pi u^.7 )`, 2 triangles each, about 640 triangles. Mid (9-28 m): one 6-quad strip per frond with the peer's `fern_02` texture or a canvas drawing, 5-7 fronds, 70 triangles, `alphaTest`. Far: skip, the canopy tint covers it. At most 80 near ferns = 50k triangles.
- **Bush**: use the tree generator with `H .3`, 6-8 level-0 children from `a: 0`, two levels, 4-6k leaves. LODs as for trees, impostor from 40 m.
- **Golden and pink panicle grass**: grass ring 0-1 with a second record type "stalk": 1 of 14 blades becomes 1.35x taller, straight (`B` x .3), and carries a head: 5 extra segments widening to 9 mm at `t > .72`, colour from the area table. Costs no extra draw if ring 0 and 1 meshes get the widened profile driven by a flag in `C.w`.
- **Reeds**: grass records, height 1.3-1.9 m, half width 7 mm, tilt x .35, bend x .4, stiffness .5, density 60/m2 inside a `shore distance -.6..+.8 m` mask. 1 in 9 gets a 6-sided brown cattail.
- **Lily pads**: disc of 18 segments with a notch and 1.5 cm rim curl, radius .14-.32 m (jumpable ones .75 m), instanced flat, float by the water height, 3 % carry a lily head. Dark top `.03 .075 .03`, `gloss .5`.
- **Moss**: not geometry. Terrain normal and albedo blend by up-facing and moisture.

## 9. Trees

### 9.1 Generator [M: this exact code produced the six species, silhouettes checked on screen from 68 m and 15 m]
Deterministic, 5-20 ms per skeleton, 10-80 ms per mesh. Run it in a worker or behind the loading screen.

```js
// file: vegetation/plants.js
import * as THREE from 'three/webgpu';
const GOLD = 2.399963, V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z ), UP = V( 0, 1, 0 );
export function rng( s ) { return () => { s = ( s + 0x6D2B79F5 ) | 0; let t = Math.imul( s ^ ( s >>> 15 ), 1 | s ); t = ( t + Math.imul( t ^ ( t >>> 7 ), 61 | t ) ) ^ t; return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296; }; }

export function growPlant( sp, seed ) {
  const R = rng( seed ), r = () => R() * 2 - 1, tubes = [], leaves = [];
  const at = ( rings, t ) => { const f = Math.min( .9999, Math.max( 0, t ) ) * ( rings.length - 1 ), i = f | 0, k = f - i, a = rings[ i ], b = rings[ i + 1 ]; return { p: a.p.clone().lerp( b.p, k ), d: a.d.clone().lerp( b.d, k ).normalize(), n: a.n.clone().lerp( b.n, k ).normalize(), r: a.r + ( b.r - a.r ) * k }; };
  const grow = ( lv, p, d, len, rad, phase, flex ) => {
    const L = sp.levels[ lv ], S = Math.max( 2, Math.round( L.seg || len / L.step ) ), h = len / S, rings = [];
    p = p.clone(); d = d.clone().normalize();
    const n = V( 1, 0, 0 ).cross( d ); if ( n.lengthSq() < .05 ) n.set( 0, 0, 1 ).cross( d ); n.normalize();
    for ( let s = 0; s <= S; s ++ ) {
      const t = s / S; let q = rad * ( 1 - ( 1 - L.tip ) * t );
      if ( lv === 0 && sp.flare ) q *= 1 + sp.flare * Math.pow( Math.max( 0, 1 - t / .09 ), 3 );
      rings.push( { p: p.clone(), d: d.clone(), n: n.clone(), r: q } ); if ( s === S ) break;
      const e = d.clone(); e.x += r() * L.gn; e.y += r() * L.gn * .6; e.z += r() * L.gn;
      e.y += ( Array.isArray( L.trop ) ? L.trop[ 0 ] + ( L.trop[ 1 ] - L.trop[ 0 ] ) * t : L.trop ) * h; e.normalize();   // tropism per metre: + to the light, - hangs
      const ax = d.clone().cross( e ), sn = ax.length(); if ( sn > 1e-6 ) n.applyAxisAngle( ax.divideScalar( sn ), Math.atan2( sn, d.dot( e ) ) );   // parallel transport
      p.addScaledVector( e, h ); d = e;
    }
    if ( rad > sp.minTube ) tubes.push( { rings, sides: L.sides, lv, phase, flex, len } );
    if ( L.leaf ) {
      const lf = sp.leaf, N = Math.max( 1, Math.round( len * ( 1 - L.leaf.from ) * lf.perM ) );
      for ( let i = 0; i < N; i ++ ) {
        const t = L.leaf.from + ( 1 - L.leaf.from ) * ( i + R() ) / N, g = at( rings, t ), rd = g.n.clone().applyAxisAngle( g.d, i * GOLD + r() * .5 );
        const dir = g.d.clone().multiplyScalar( lf.fwd ).addScaledVector( rd, lf.out ).add( V( r() * .25, - lf.hang + r() * .2, r() * .25 ) ).normalize();
        leaves.push( { p: g.p.clone().addScaledVector( rd, g.r ), d: dir, s: lf.size * ( 1 + r() * lf.sv ), phase, flex: flex + ( L.flex || .2 ) * t, k: R(), roll: r() * lf.roll } );
      }
    }
    const C = L.kids; if ( ! C ) return;
    const N = Math.round( C.n * ( C.perLen ? len : 1 ) );
    for ( let i = 0; i < N; i ++ ) {
      let t, az;
      if ( C.whorl ) { const w = ( i / C.whorl ) | 0, W = Math.ceil( N / C.whorl ); t = C.a + ( C.b - C.a ) * ( w + .5 + r() * .18 ) / W; az = ( i % C.whorl ) / C.whorl * 6.2832 + w * 1.1 + r() * .25; }
      else { t = C.a + ( C.b - C.a ) * ( i + .5 + r() * .4 ) / N; az = i * GOLD + r() * .45; }
      const g = at( rings, t ), u = ( t - C.a ) / ( C.b - C.a ), an = ( C.ang[ 0 ] + ( C.ang[ 1 ] - C.ang[ 0 ] ) * u + r() * C.av ) * Math.PI / 180;
      const cd = g.d.clone().applyAxisAngle( g.n, an ).applyAxisAngle( g.d, az ); if ( C.flat ) cd.y *= 1 - C.flat; if ( C.up ) cd.lerp( UP, C.up );
      const env = C.env( u ), cl = len * C.len * env * ( 1 + r() * C.lv ); if ( cl < .05 ) continue;
      grow( lv + 1, g.p, cd, cl, Math.max( Math.min( g.r * .8, rad * C.rr * Math.sqrt( env ) ), sp.rmin ), R(), flex + ( L.flex || 0 ) * t );
    }
  };
  grow( 0, V( 0, - .15, 0 ), V( r() * sp.lean, 1, r() * sp.lean ), sp.H, sp.R, 0, 0 );
  return { tubes, leaves };
}

export const TREE_LODS = [ { maxLv: 9, sides: 1, ring: 1, leaf: 1, leafScale: 1 }, { maxLv: 2, sides: .6, ring: 2, leaf: .28, leafScale: 1.7 }, { maxLv: 1, sides: .45, ring: 3, leaf: .07, leafScale: 3.1 } ];

// aCol: x along the leaf, y random, z crown depth 0..1 (sky occlusion), w 1 = leaf 0 = bark.   aWind: branch phase, branch flex, leaf flutter, leaf phase
export function meshPlant( sp, sk, lod ) {
  const P = [], N = [], C = [], W = [], I = [], bx = new THREE.Box3(); sk.leaves.forEach( ( l ) => bx.expandByPoint( l.p ) );
  const cc = bx.getCenter( V() ), cs = bx.getSize( V() ).multiplyScalar( .5 ).addScalar( .05 ), bn = V(), q = V(), sd = V(), nn = V(), dm = V();
  for ( const T of sk.tubes ) {
    if ( T.lv > lod.maxLv ) continue;
    const ns = Math.max( 3, Math.round( T.sides * lod.sides ) ), rs = T.rings.filter( ( _, i ) => i % lod.ring === 0 || i === T.rings.length - 1 ), b0 = P.length / 3;
    for ( const g of rs ) { bn.crossVectors( g.d, g.n ); for ( let j = 0; j < ns; j ++ ) { const a = j / ns * 6.28318, c = Math.cos( a ), s = Math.sin( a ), x = c * g.n.x + s * bn.x, y = c * g.n.y + s * bn.y, z = c * g.n.z + s * bn.z; P.push( g.p.x + x * g.r, g.p.y + y * g.r, g.p.z + z * g.r ); N.push( x, y, z ); C.push( 0, 0, 1, 0 ); W.push( T.phase, T.flex, 0, 0 ); } }
    for ( let k = 0; k < rs.length - 1; k ++ ) for ( let j = 0; j < ns; j ++ ) { const a = b0 + k * ns + j, b = b0 + k * ns + ( j + 1 ) % ns; I.push( a, b, b + ns, a, b + ns, a + ns ); }
  }
  const lf = sp.leaf, sc = lod.leafScale;
  for ( const l of sk.leaves ) {
    if ( l.k > lod.leaf ) continue;
    dm.copy( l.p ).sub( cc ).divide( cs ); const depth = .35 + .65 * Math.min( 1, dm.length() ) ** 2; dm.divide( cs ).normalize();
    sd.crossVectors( l.d, UP ); if ( sd.lengthSq() < 1e-3 ) sd.set( 1, 0, 0 ); sd.normalize().applyAxisAngle( l.d, l.roll ); nn.crossVectors( sd, l.d ); if ( nn.dot( dm ) < 0 ) nn.negate();
    const n = nn.clone().multiplyScalar( 1 - lf.dome ).addScaledVector( dm, lf.dome ).normalize(), s = l.s * sc, b = P.length / 3;
    const put = ( v, t ) => { P.push( v.x, v.y, v.z ); N.push( n.x, n.y, n.z ); C.push( t, l.k, depth, 1 ); W.push( l.phase, l.flex, t, l.k ); };
    if ( lf.type === 'needles' ) for ( let k = 0; k < lf.n; k ++ ) {                          // a tuft: n single triangles
      const a = k * GOLD, d = l.d.clone().addScaledVector( sd, Math.cos( a ) * lf.spread ).addScaledVector( nn, Math.sin( a ) * lf.spread ).normalize(), S = V().crossVectors( d, nn ).normalize(), e = P.length / 3;
      for ( const [ t, x ] of [ [ 0, - 1 ], [ 0, 1 ], [ 1, 0 ] ] ) put( q.copy( l.p ).addScaledVector( d, t * s ).addScaledVector( S, x * lf.w * sc ), t ); I.push( e, e + 1, e + 2 );
    } else {                                                                                  // a leaf: folded kite, 2 triangles
      const w = s * lf.wr * ( sc > 1 ? 1.15 : 1 );
      for ( const [ t, x, f ] of [ [ 0, 0, 0 ], [ .45, 1, .12 ], [ 1, 0, 0 ], [ .45, - 1, .12 ] ] ) put( q.copy( l.p ).addScaledVector( l.d, t * s ).addScaledVector( sd, x * w ).addScaledVector( nn, - f * w ), t );
      I.push( b, b + 1, b + 2, b, b + 2, b + 3 );
    }
  }
  const g = new THREE.BufferGeometry();
  for ( const [ k, a, s ] of [ [ 'position', P, 3 ], [ 'normal', N, 3 ], [ 'aCol', C, 4 ], [ 'aWind', W, 4 ] ] ) g.setAttribute( k, new THREE.Float32BufferAttribute( a, s ) );
  g.setIndex( I ); g.computeBoundingSphere(); return g;
}

// level: step or seg, sides, tip radius ratio, gn wobble, trop tropism per metre (or [base,tip]), flex wind
// kids: n (x length if perLen), a..b span on the parent, ang [at a, at b] degrees, av jitter, len ratio, rr radius ratio, env(u) crown profile, lv length jitter
// leaf: perM per metre of twig, size m, wr half-width ratio, fwd/out/hang direction, dome share of the crown normal
export const SPECIES = {
  oak: { H: 9, R: .5, lean: .05, flare: .7, rmin: .006, minTube: .007, levels: [
    { step: .6, sides: 12, tip: .35, gn: .1, trop: .02, flex: 0, kids: { n: 9, a: .28, b: .98, ang: [ 74, 34 ], av: 10, len: .82, rr: .55, env: ( u ) => 1 - .35 * u * u, lv: .18 } },
    { step: .45, sides: 8, tip: .2, gn: .2, trop: .05, flex: .35, kids: { n: 10, a: .22, b: 1, ang: [ 58, 38 ], av: 14, len: .46, rr: .5, env: ( u ) => 1 - .45 * u, lv: .25 } },
    { step: .3, sides: 5, tip: .25, gn: .26, trop: .06, flex: .4, leaf: { from: .35 }, kids: { n: 11, a: .15, b: 1, ang: [ 55, 40 ], av: 16, len: .42, rr: .5, env: ( u ) => 1 - .4 * u, lv: .3 } },
    { seg: 4, sides: 3, tip: .4, gn: .25, trop: .05, flex: .4, leaf: { from: .05 } } ],
    leaf: { type: 'leaf', perM: 62, size: .21, sv: .35, wr: .34, fwd: .55, out: .9, hang: .05, roll: .9, dome: .55 }, col: [ [ .05, .115, .018 ], [ .125, .2, .035 ] ], bark: [ .085, .065, .048 ] },
  birch: { H: 15, R: .17, lean: .06, flare: .35, rmin: .004, minTube: .0045, levels: [
    { step: .7, sides: 10, tip: .12, gn: .055, trop: .03, flex: 0, kids: { n: 42, a: .26, b: .99, ang: [ 48, 30 ], av: 8, len: .27, rr: .34, env: ( u ) => ( 1 - .72 * u ) * ( .55 + .45 * Math.min( 1, u * 4 ) ), lv: .2 } },
    { step: .4, sides: 5, tip: .2, gn: .12, trop: [ .12, - .42 ], flex: .5, leaf: { from: .25 }, kids: { n: 13, a: .2, b: 1, ang: [ 45, 38 ], av: 10, len: .42, rr: .42, env: ( u ) => 1 - .3 * u, lv: .25 } },
    { seg: 6, sides: 3, tip: .4, gn: .08, trop: - .95, flex: .6, leaf: { from: .05 } } ],
    leaf: { type: 'leaf', perM: 62, size: .125, sv: .3, wr: .42, fwd: .35, out: .7, hang: .55, roll: 1.2, dome: .4 }, col: [ [ .075, .135, .022 ], [ .2, .26, .05 ] ], bark: [ .62, .6, .55 ] },
  willow: { H: 5.8, R: .42, lean: .16, flare: .6, rmin: .0035, minTube: .0045, levels: [
    { step: .45, sides: 12, tip: .45, gn: .14, trop: .02, flex: 0, kids: { n: 9, a: .38, b: 1, ang: [ 52, 16 ], av: 10, len: .95, rr: .55, env: ( u ) => .8 + .2 * u, lv: .15 } },
    { step: .4, sides: 7, tip: .2, gn: .13, trop: [ .1, - .26 ], flex: .35, kids: { n: 13, a: .25, b: 1, ang: [ 50, 45 ], av: 14, len: .44, rr: .42, env: ( u ) => 1 - .25 * u, lv: .25 } },
    { step: .35, sides: 4, tip: .3, gn: .14, trop: - .35, flex: .45, kids: { n: 9, a: .15, b: 1, ang: [ 50, 60 ], av: 15, len: 1.75, rr: .4, env: ( u ) => .7 + .3 * u, lv: .3 } },
    { seg: 9, sides: 3, tip: .5, gn: .05, trop: - 1.7, flex: 1, leaf: { from: .04 } } ],
    leaf: { type: 'leaf', perM: 27, size: .17, sv: .25, wr: .12, fwd: .75, out: .45, hang: .35, roll: .6, dome: .35 }, col: [ [ .12, .19, .03 ], [ .3, .36, .08 ] ], bark: [ .1, .08, .06 ] },
  pine: { H: 16, R: .33, lean: .07, flare: .4, rmin: .006, minTube: .007, levels: [
    { step: .7, sides: 11, tip: .22, gn: .075, trop: .02, flex: 0, kids: { n: 30, a: .52, b: .995, ang: [ 84, 42 ], av: 10, len: .25, rr: .36, env: ( u ) => .55 + .45 * Math.sin( Math.PI * Math.min( 1, .25 + u * .8 ) ), lv: .25 } },
    { step: .35, sides: 6, tip: .2, gn: .17, trop: [ - .05, .3 ], flex: .3, kids: { n: 11, a: .35, b: 1, ang: [ 52, 35 ], av: 12, len: .36, rr: .45, env: ( u ) => 1 - .35 * u, lv: .25, up: .12 } },
    { seg: 3, sides: 3, tip: .5, gn: .18, trop: .45, flex: .4, leaf: { from: .3 }, kids: { n: 4, a: .3, b: 1, ang: [ 45, 30 ], av: 10, len: .4, rr: .6, env: () => 1, lv: .2, up: .15 } },
    { seg: 2, sides: 3, tip: .6, gn: .1, trop: .4, flex: .4, leaf: { from: .1 } } ],
    leaf: { type: 'needles', n: 8, spread: .85, w: .011, perM: 34, size: .2, sv: .2, fwd: 1, out: .55, hang: - .15, roll: 3, dome: .6 }, col: [ [ .035, .08, .03 ], [ .09, .15, .05 ] ], bark: [ .23, .115, .06 ] },
  spruce: { H: 19, R: .3, lean: .02, flare: .4, rmin: .005, minTube: .007, levels: [
    { step: .9, sides: 10, tip: .05, gn: .015, trop: .05, flex: 0, kids: { n: 125, whorl: 5, a: .07, b: .995, ang: [ 104, 55 ], av: 5, len: .215, rr: .2, env: ( u ) => Math.pow( 1 - u, .85 ) + .03, lv: .14 } },
    { step: .45, sides: 4, tip: .2, gn: .05, trop: [ - .1, .22 ], flex: .4, leaf: { from: .12 }, kids: { n: 6, perLen: 1, a: .12, b: 1, ang: [ 62, 50 ], av: 6, len: .33, rr: .45, env: ( u ) => 1 - .72 * u, lv: .15, flat: .55 } },
    { seg: 2, sides: 3, tip: .5, gn: .05, trop: - .35, flex: .4, leaf: { from: .02 } } ],
    leaf: { type: 'leaf', perM: 56, size: .15, sv: .25, wr: .14, fwd: 1, out: .8, hang: .12, roll: .8, dome: .45 }, col: [ [ .02, .052, .027 ], [ .06, .11, .05 ] ], bark: [ .12, .08, .06 ] },
  blossom: { H: 3.4, R: .24, lean: .12, flare: .5, rmin: .004, minTube: .0045, levels: [
    { step: .4, sides: 10, tip: .55, gn: .16, trop: .02, flex: 0, kids: { n: 7, a: .5, b: 1, ang: [ 52, 22 ], av: 10, len: 1.15, rr: .62, env: ( u ) => .85 + .15 * u, lv: .18 } },
    { step: .35, sides: 7, tip: .2, gn: .17, trop: .04, flex: .35, kids: { n: 11, a: .2, b: 1, ang: [ 52, 40 ], av: 14, len: .45, rr: .45, env: ( u ) => 1 - .4 * u, lv: .25 } },
    { step: .25, sides: 4, tip: .3, gn: .2, trop: .05, flex: .4, kids: { n: 9, a: .1, b: 1, ang: [ 52, 42 ], av: 14, len: .42, rr: .5, env: ( u ) => 1 - .35 * u, lv: .3 } },
    { seg: 3, sides: 3, tip: .5, gn: .18, trop: .05, flex: .4, leaf: { from: 0 } } ],
    leaf: { type: 'leaf', perM: 110, size: .075, sv: .3, wr: .52, fwd: .25, out: .9, hang: 0, roll: 3, dome: .45 }, col: [ [ .52, .27, .33 ], [ .88, .66, .7 ] ], bark: [ .075, .05, .045 ] }
};
```

Result with seed 11 [M]:
| Species | Leaves | LOD0 / 1 / 2 triangles | Height | Silhouette |
|---|---|---|---|---|
| oak | 52k | 138k / 32k / 7.7k | 13.7 | wide, heavy low limbs, cloudy crown |
| birch | 32k | 85k / 28k / 5.1k | 16 | white slim trunk, hanging tips |
| willow | 75k | 213k / 45k / 11k | 11 | curtains almost to the ground |
| Scots pine | 24k tufts | 218k / 59k / 14k | 18.5 | bare orange trunk, flat dark pads |
| spruce | 74k | 175k / 54k / 12k | 19 | tiered cone |
| blossom | 33k | 83k / 20k / 4.9k | 8 | low pink cloud, for a surprise clearing |

Useful extras: **leaning willow** of ref 1: `lean .35` with a fixed direction, seed-picked. **Autumn birch**: `col [[.30,.17,.02],[.62,.38,.03]]`. **Dead tree**: skip leaves, `gn x 1.5`. **The giant tree** (landmark): oak with `H 24, R 2.6, flare 1.4`, leaf `size .34`, `perM 34`, 8 root tubes along the ground with `trop -.4`, own LODs, about 350k triangles, visible from 1.5 km through its own 512 px impostor.

Asset textures from `08-assets.md`: use the barks, `fern_02` and `Foliage003`. Its leaf atlases are only needed for mid ferns, ivy and hero twigs within 3 m, since crowns here are geometry.

Make 3 seeds per species (18 geometries x 3 LODs). Memory: 14 floats per vertex in this version, 56 bytes, LOD0 oak about 13 MB. **Pack before shipping**: position `float32x3`, normal `snorm8x4`, aCol `unorm8x4`, aWind `unorm8x4` = 24 bytes. Six species x 3 seeds x 3 LODs is then about 170 MB of vertices and 45 MB of indices. Pine is the hog (24 vertices per tuft): make 2 seeds, or 5 needles per tuft.

### 9.2 Material
Bark and leaves in one draw: `colorNode = mix( bark, leaf, aCol.w )`, leaf `= mix( col0, col1, aCol.y ) * mix( .75, 1.1, aCol.x ) * treeTint`, `aoNode = aCol.z`, `thicknessNode = aCol.w * aCol.z`, `through .55`.
Bark detail needs uv: add `u = j/ns * round( 6.28 r / .9 )` (duplicate the seam vertex) and `v = length along / .9`, then the peer's `pine_bark`, `bark_willow_02`. Birch: procedural, dark lenticels = `smoothstep` of stretched noise `( u*3, v*22 )`, black collar below 1 m. Split bark into its own draw for LOD0 so leaves never pay for texture reads. Below 2.2 m blend moss on the north side in the forest.

### 9.3 LOD and swap
| Level | Distance (tree of 14 m) | Screen height at 1080p | Max visible |
|---|---|---|---|
| LOD0 | < 18 m | > 700 px | 4 (500k tris) |
| LOD1 | 18-55 m | 700-230 | 14 (500k) |
| LOD2 | 55-110 m | 230-115 | 25 (230k) |
| Impostor | > 110 m | < 115 | 8,000 (0.8 ms) |

Scale distances by `treeHeight / 14` and by the governor. **Crossfade**: over 10 % of the distance draw both levels with `lodDither()`-style complementary noise. Keep two materials: the normal one has **no** `maskNode`, a clone with the mask is used only for the fading bucket. A `discard` anywhere in the shader makes hidden-surface removal useless for the whole draw on a tile-based GPU (Apple's advice: draw opaque first, discard second).

### 9.4 If you do use alpha cards (ferns mid, ivy, leaf litter)
- Coverage instead of cutoff, from `threejs-worldgen` issue 137: `alpha = saturate( ( a - cut ) / fwidth( a ) + .5 )`; where the texture is minified `cut` moves from `.45` to a per-card random value. Shadow: `maskShadowNode = alpha > .5`.
- Fill transparent texels with the mean leaf colour or mipmaps go dark at the edges.
- In three `alphaToCoverage` with `alphaTest > 0` ramps up from the threshold [V, `NodeMaterial.setupDiffuseColor`], so distant cards vanish.

### 9.5 Octahedral impostor: when
Only for the giant tree or groves seen from above. Port `OctahedralImpostorAtlas.js` (MIT, TSL): 12 x 12 hemi-octahedral orthographic views, depth atlas, 6-40 step march per pixel, picks one of three views by noise so TAA blends them, writes real depth. Too expensive for thousands of trees, unnecessary for a walker at eye height.

## 10. Culling instanced plants

One kernel for all trees, bushes, ferns and rocks. 60k instances is 940 workgroups, far below 0.2 ms [I].
```
in   : inst[i] = vec4( pos, scale ), meta[i] = uvec4( kind | seed<<8, yaw unorm16 | lean, tint rgba8, - )
kind : uniformArray vec4( radius, height, lod1 dist, lod2 dist ), vec4( impostor dist, max dist, first bucket, - )
do   : sphere test on 4 planes (radius + 2 m) -> distance d * bias -> level L and fade f in the 10 % band
       bucket = first + L * 2 + ( fading ? 1 : 0 );  slot = atomicAdd( args[ bucket ].instanceCount, 1 )
       if slot < cap:  ids[ base[ bucket ] + slot ] = i | uint( f * 255 ) << 24
       fading instances are written to both levels, with f and 1 - f
draw : one Mesh per bucket, geometry.setIndirect( args, bucket * 20 ), vertex shader reads ids[ instanceIndex ] then inst and meta
shadow: second run with the clipmap level's box, LOD + 1, into a second set of buckets, only when that level is redrawn
```
Differences from the grass kernel are bookkeeping only. `StorageInstancedBufferAttribute` matrices also work but cost 64 bytes instead of 32.
Limits [M, adapter]: 10 storage buffers per stage (8 guaranteed), 8 vertex buffers. Three gets the default 8 unless `requiredLimits` asks for more, so pack attributes.

Scatter on the CPU at load, seeded: Poisson-ish jittered grid of 3 m, accept by biome weight x canopy noise x slope < 32 deg x not on path x not in water x not in a sight corridor from `03-terrain-world`. Trees within 1.2 m of a path are removed, trees 2-5 m from a path get +20 % chance so paths feel like tunnels.

## 11. Budget and governor

| Part | Visible | Triangles | GPU ms (1080p, no MSAA) |
|---|---|---|---|
| Grass compute | 430 tiles, 440k candidates | - | .45 |
| Grass draw | 240-283k blades | 1.1M | 3.0-4.0 |
| Trees LOD0-2 | 43 | 1.2M | 2.2-2.8 |
| Impostors | 8k | 16k | .6-.9 |
| Flowers | 3-60k | .15-1.0M | .3-1.8 |
| Ferns, bushes, reeds | 300 | .15M | .3 |
| Casting into clipmaps | - | 1.5M | .6-1.0 |

Grass-heavy and tree-heavy views rarely coincide: under a closed canopy grass density is .35 and reach 60 m, on open hills there are few trees. Sum the worst real view and keep it **under 7 ms, plus 1 ms of shadows**.

Governor, driven by the smoothed GPU time (`THREE.GPUTimer`), one step per 0.5 s, 10 % hysteresis, never while the player stands still (visible change):
1. tree LOD bias 1 -> .7   2. ring 3 reach 130 -> 95 m   3. ring 0 radius 8 -> 6 m   4. flower mid radius 32 -> 22 m   5. grass density x .8.

Warm up: compile everything behind the loading screen with `renderer.compileAsync( scene, camera )` and `renderer.compileComputeAsync()`, else the first turn of the head stutters.

## 12. Pitfalls

1. `cameraPosition` is the light in shadow passes. Use your own eye uniform for LOD, widening and fading.
2. Never put `discard`, `maskNode`, `alphaTest` or `alphaToCoverage` on the main grass or leaf material.
3. Forgetting `positionPrevious` on compute-driven geometry gives zero object motion and TAAU ghosts in wind. Write it only if `builder.needsPreviousData()`.
4. Pixel size must be the internal resolution, and TAAU jitter hides about half a pixel, so `.55 px` half width is the floor.
5. With MSAA use centroid varyings: `varying( n ).setInterpolation( InterpolationSamplingType.PERSPECTIVE, InterpolationSamplingMode.CENTROID )`, or thin blades sparkle.
6. `mesh.frustumCulled = false` on every indirect mesh.
7. Overflow: a clamped `slot` is dropped, but `instanceCount` keeps counting past the capacity and the draw would read the next ring's records. Hence the `limit` pass in the module, plus 1.5x capacities.
8. `resolve`-style timestamp calls are gone in r188: use `new THREE.GPUTimer( renderer )`, `begin()`, `await end()`. It resolves only from `renderer.setAnimationLoop()` frames [V, `Animation.js`]; elsewhere call `renderer.backend.resolveTimestamps()`.
9. `Uint32BufferAttribute` index is needed over 65,535 vertices: `setIndex( array )` picks it for you, hand-made `Uint16Array` (ez-tree) does not.
10. Height read by the grass must be the height the terrain mesh draws, same filter, or blades float on LOD seams. Sink roots 2 cm.
11. Never scale leaves up more than 3x for LOD2: they read as balloons under 60 m.
12. Do not match grass and ground by eye. Share the tint function.

## 13. Risks
- **GPU time of everything together.** Numbers here are isolated. Terrain, clouds, volumetrics and post run in the same 16.6 ms. Build the governor early.
- **Load time**: 18 trees x 3 LODs is about 3 s of single-thread JS plus impostor bakes. Use a worker and cache nothing until it hurts.
- **TAAU on dense moving blades** is not tested here. If it smears, raise the internal scale to .77 before lowering density.
- **r188 internals** (`contextNode` override for impostors, `computeKernel` dispatch) are young APIs. Pin the exact version.

## 14. Sources
- three r188 source, local: `examples/jsm/generators/{TreeGenerator,ForestGenerator}.js`, `objects/Impostor.js`, `utils/{ImpostorAtlas,MeshletGeometryUtils}.js`, `tsl/utils/ImpostorUtils.js`, `pipelines/MeshletDrawingPipeline.js`, `src/materials/nodes/{NodeMaterial,MeshSSSNodeMaterial}.js`, `src/renderers/webgpu/WebGPUBackend.js`, `src/renderers/common/{Renderer,RenderObject,GPUTimer}.js`
- https://github.com/mrdoob/three.js/blob/r188/examples/webgpu_meshlets_impostors.html , https://github.com/mrdoob/three.js/blob/r188/examples/webgpu_struct_drawindirect.html
- GDC talk page https://gdcvault.com/play/1027214 , video https://www.youtube.com/watch?v=Ibe1JBF5i5Y (not watched)
- https://tigerabrodi.blog/what-we-can-learn-from-grass-in-ghost-of-tsushima-renders , https://tigerabrodi.blog/grass-in-ghost-of-tsushima
- https://github.com/2Retr0/GodotGrass , https://cainrademan.github.io/Unity-Grass/ , https://hexaquo.at/pages/grass-rendering-series-part-1-theory/
- https://github.com/SamG-Coder/smartcore-webgpu , https://github.com/jakobholmelund/webgpu-biome , https://github.com/AskAlice/threejs-worldgen , https://github.com/siliconjungle/inkwell-webgpu-flowers , https://github.com/maxliebscher/WeedsJS
- https://discourse.threejs.org/t/high-performance-grass-rendering-in-three-js-webgpu/94175
- https://github.com/dgreenheck/ez-tree , https://github.com/friggog/tree-gen (Weber-Penn parameters, used as a sanity check for willow and birch habits)
- https://developer.apple.com/videos/play/wwdc2020/10632 (draw order and hidden surface removal)
