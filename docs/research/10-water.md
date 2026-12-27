# 10 Water

Rivers, ponds, puddles, sheets under the feet, swimming, diving, and everything that reacts.

Tags: **[SRC]** read in three 0.188.0 source. **[GPU]** ran on this Mac (Apple M4, 16 GB, Chrome 159.0.8154.113, headless, WebGPU). **[CPU]** ran in Node against `03-terrain-world.proto.mjs`. **[WEB]** cited source. **[INF]** my design or reasoning, not tested.
The test scene had plain cones and a pebble floor, not real vegetation. Other jobs were running on the machine (load about 5), so timings are taken from the quietest of four runs and are still rough.

---

## 1. Decisions

1. **Three tiers of water, one look.** Tier S: surface mesh for anything deeper than about 6 cm. Tier C: a small channel mesh (bed + water) for rills 0.4 to 3 m wide, because the 1 to 1.7 m heightfield cannot hold them. Tier F: a **film drawn by the ground material itself** for sheets, puddles and wet flushes under 6 cm. Tier F has no geometry, so it cannot z-fight or show an edge.
2. **Water never blocks.** One force model runs from ankle to 9 m deep: drag slows you, buoyancy lifts you, the toes find the bed again. There is no swim "mode" to notice. Tested **[CPU]**, code in 14.6. It replaces `maxWade` (treading at 1.25 m) in report 04.
3. **Do not use three's `WaterMesh`, `Water2Mesh` or `reflector()`.** They have no depth, no foam, no velocity handling, and the reflector ignores reversed depth **[SRC]**. Use the materials in section 14, which compile and render in Chrome 159 **[GPU]**.
4. **Copy colour + depth once per frame** from the first water mesh's `onBeforeRender`, then read plain `texture()` nodes. Cost 0.45 ms **[GPU]**.
5. **Reflections:** one planar mirror at 640x360 for the nearest still body, 16-step screen trace for running water, sky plus tree-line probe for film and puddles.
6. **Patch TAAU with a reactive mask** in the beauty alpha. Stock `TAAUNode` smears foam and glitter into blobs; a patch of two lines fixes it. Compared side by side **[GPU]**.
7. **Footstep ripples:** 512 x 512 cells of 1/64 m (8 m window), toroidal, 120 Hz, two dispatches per frame, about 0.1 to 0.16 ms **[GPU]**.
8. **The land already wants water.** Drainage and basin analysis of the real heightfield found 20 natural hollows that hold still water and 8 brook lines. With 131 small spots, a walker at 1.70 m/s meets water every **49 s (median), 69 s (90th percentile), 80 s (worst)** over all 16.0 km of paths **[CPU]**.
9. **Every pattern repeats in a power of two metres** so it works in a wrapping 4096 m world and in an endless one.

---

## 2. What the three source says

| Finding | Consequence |
|---|---|
| `viewportSharedTexture()` / `viewportDepthTexture()` copy the framebuffer in `updateBefore`. Each separate node can copy again: my first version made **4 copies per frame** **[GPU]** | One manual copy, section 14.3. Measured 2 copies (colour, depth) even with two water meshes |
| `copyFramebufferToTexture` ends the render pass, copies, and starts a new pass with `loadOp: load` **[SRC]** | All water must draw together, last among opaque things. `transparent = true`, `blending = NoBlending`, `depthWrite = true`, same `renderOrder` |
| The default viewport depth texture is `depth24plus`, a reversed-depth pass uses `depth32float`. The copy fails with "formats do not match" **[GPU]** | Own `DepthTexture( 1, 1, FloatType )` |
| It copies `textures[ 0 ]` only **[SRC]** | `output` must stay the first MRT target |
| `ReflectorNode` builds a standard-Z oblique plane and has no reversed-depth branch **[SRC]** | Own mirror pass with a reversed-Z oblique matrix, 14.4, correct on screen **[GPU]** |
| `TAAUNode` locks history (no clamping) where depth is stable and luma differs 20 % from its neighbours **[SRC]**. That is exactly what glitter, foam and ripples look like | Reactive patch, 14.5 |
| MRT targets other than `output` use `NoBlending` **[SRC]** | Water fully overwrites normal and velocity, which is right |
| `NodeMaterial` forces alpha 1 on opaque materials **[SRC]** | Beauty alpha is free: 1 = normal, lower = reactive. **`lit` in report 01 must return `src.a` instead of 1** |
| `safeHalfFloat()` clamps negatives to 0 **[SRC]** | Never pack signed data in the beauty alpha |
| `SSRNode` marches opaque depth for the whole screen | Not for us. `traceLinear` from the same package works inside the water shader **[GPU]** |
| `mrtNode` on a material merges over the pass MRT **[SRC]** | Water writes `normal.a = 0` (no AO) |

---

## 3. Geometry

### 3.1 Data

Bake these with the terrain, all from the same splines and pond levels:

| Data | Format | Content |
|---|---|---|
| `hydroA` | 2048², RG16F, 2 m | R = water level minus baked ground (signed, extended 8 m past the shore), G = turbulence 0 to 1 |
| `hydroB` | 2048², RG8 snorm x 2.5 m/s | flow x, z |
| `film` | near-path tiles, R8, 0.25 m | film level above smooth ground, -5 to +6 cm |
| CPU copies | same arrays | `waterY( x, z )`, `flow( x, z )`, `depth( x, z )` for body, audio, particles |

Store **depth**, not world height: half float steps are 12 cm at y = 170 m but under 1 mm near zero.

### 3.2 Rivers (3 m and wider): ribbon

- Resample the solved river line to 2 to 4 m, 7 vertices across at -1, -.72, -.36, 0, .36, .72, 1.
- **Edges are found, not guessed.** Walk outward in 25 cm steps until the ground is 4 cm above the water, then bury the edge 35 cm further. Tested on all four rivers: no floating edge outside the river mouths, 0 flipped triangles of 5,988 **[CPU]**.
- Half-width is capped at 0.9 x the bend radius on the inside of a bend, so triangles never fold.
- Flow and turbulence are vertex attributes in **world space**. No spline uv, so no stretching in bends and no seam where two waters meet.

```text
ribbon y        = waterY - 0.02 * max( 0, |d| / halfWidth - 1 )
flow speed(d)   = U * sqrt( 1 - (d / halfWidth)^2 )                 // slow at the banks
bed(d)          = waterY - D(s) * ( 1 - |d/hw|^2.5 )                // D from 3.4
bank            = waterY + 0.35 within 2.2 m, then 10 % grade        // as in the prototype
```

### 3.3 Rills (0.4 to 3 m): channel kit

A 1.5 m heightfield needs about 3 cells for a valid notch, so anything under 4.5 m wide becomes a zipper. Therefore:

1. Notch the baked terrain 0.5 m deep, at least 3 texels wide, along the rill.
2. Lay a **bed mesh** over it: 11 vertices across, every 0.3 m along. Profile `y = waterY - D (1 - |t|^2.2) + noise(4 cm)`, lips rise to the original ground and tuck 5 cm under it. Same ground material, so the join is invisible under grass and stones.
3. Water ribbon on top, as 3.2, with `bury = 0.15`.
4. `support( x, z )` returns the bed mesh height analytically (nearest spline point + profile). Feet, plants and stones use that function.
5. Scatter: no grass where |t| < 1. Moss and small stones at 0.8 < |t| < 1.4. A stone every 0.6 to 1.5 m that breaks the surface is worth more than any shader.

### 3.4 Depth, width, speed, slope

Hydraulics per point **[INF, standard formulas]**:

```text
D  = 0.25 + 0.165 * halfWidth                       // mean depth from the prototype, rivers
D  = 0.05 + 0.18  * halfWidth                       // rills
R  = 0.6 * D
n  = max( 0.04, 0.32 * S^0.38 * R^-0.16 )           // Jarrett roughness, from memory
U  = min( 2.2, R^(2/3) * sqrt( S ) / n )            // Manning
Fr = U / sqrt( 9.81 * D )
standing wave length = 2 * PI * U^2 / 9.81          // 0.9 m/s gives 0.52 m, 0.5 m/s gives 0.16 m
```

**Riffles and pools.** Real streams alternate every 5 to 7 channel widths [WEB: USFS GTR-323 and others]. Phase `q = s / (6 * width)` plus noise. Pool: depth x 1.6, speed x 0.6, slope near 0. Riffle: depth x 0.45, speed x 1.5, slope x 3, turbulence +0.35. Put riffles where paths cross: that is where people ford.

`turb = sat( 1.4 * (Fr - 0.35) + 2.5 * max( 0, S - 0.03 ) + 0.8 * |curvature| * halfWidth * (outer side) + rocks )`

### 3.5 Joins and edges

- **River into lake:** let the ribbon run 1.5 widths past the shore at lake level, fade `flow` to 0 and `turb` to 0 over 8 m. Draw the river 5 mm lower. Both read the same world-space waves, so no line shows.
- **Two rivers:** the smaller ribbon ends inside the larger one, 5 mm lower.
- **Still ponds:** a grid over the bounding box, clipped to cells where `depth > -0.4 m`, at exact level. The depth buffer cuts the shoreline per pixel.
- **No alpha at the edge.** As depth goes to 0 the shader returns the wet ground colour itself: `wet = smoothstep( 0, 0.012, d )`.
- **No z-fighting:** the surface never lies within 2 cm of parallel ground. Thinner water is Tier F.
- **Wet margin:** ground darkens from 10 cm above the water down to it, plus noise. For a beach use 35 cm.

---

## 4. Shading

### 4.1 Colour of the water

Absorption in 1/m at 650, 550, 450 nm. Pure water from Pope and Fry 1997 (0.340, 0.0565, 0.0092) [WEB], plus dissolved plant matter `a440 * exp( -0.014 (l - 440) )`. Finnish Lapland lakes average a440 = 0.4 on bare tundra and 1.4 in shrub tundra and birch forest [WEB: Forsstrom 2015], so 0.6 for Birch Lake is realistic. The slope 0.014 and the other a440 values are **[INF]**.

| Body | a440 | R | G | B | deep colour (R, G, B reflectance) | fog density b |
|---|---|---|---|---|---|---|
| spring | 0.1 | .345 | .078 | .096 | .004 .018 .022 | .05 |
| stream (Hush, Thread) | 0.35 | .36 | .13 | .31 | .008 .017 .010 | .15 |
| Birch Lake | 0.6 | .37 | .19 | .53 | .010 .022 .012 | .30 |
| peat (Lily Pond, Drowned Ferns) | 6 | .66 | 1.34 | 5.2 | .0040 .0030 .0008 | .25 |
| stirred mud, added | | +1.2 | +1.6 | +2.4 | +.050 +.040 +.022 | +6 |

```text
cosT   = sqrt( 1 - ( 1 - NoV^2 ) / 1.777 )          // refracted view angle
path   = depth / cosT
ext    = a + 0.35 b
T      = exp( -ext * ( path + 1.1 * depth ) )       // light goes down AND comes back up
colour = bed * caustics * T + deep / PI * light * ( 1 - exp( -2 ext path ) )
```

My first version used too much scattering and the lake looked like paint. Keep the deep colour at or below 0.022: dark water is what makes images 11 and 12 beautiful.

### 4.2 Refraction

Bed shift = `0.25 * depth * slope` (1 - 1/1.333), projected to screen, depth clamped to 1.5 m. If the shifted sample is in front of the water, use the unshifted one.

### 4.3 Waves

One 512² slope texture made at load from 56 integer wave vectors (14.2), 4 m tile, RMS slope 0.16. Channels: slope x, slope z, height, squared slope. The mip chain then gives the lost variance for free: `var = mean( |s|^2 ) - |mean( s )|^2`. That variance feeds the sun lobe, so distant water sparkles in a band instead of aliasing (LEAN idea [WEB]).

- **Still water:** two layers (4 m tile moving 0.31, 0.12 m/s; 2 m tile, axes swapped) x wind x gust. `wind` 0.06 mirror, 0.12 calm pond, 0.35 lake, 0.6 breezy.
- **Gusts:** a 128 m noise moving 0.95 m/s multiplies the chop from 0.15 to 1. This gives the rippled and glassy lanes in image 11. Cheap and very important.
- **Rivers, two-phase flow** (Vlachos, Portal 2 [WEB]): advect two copies half a period apart, weight `1 - |2p - 1|`, period 1.5 s, tile 2 m, per-pixel phase noise against pulsing, jumps of 0.24, 0.2083 per cycle (Catlike Coding [WEB]). Strength follows speed: `clamp( 0.9 U + 1.6 turb, 0, 2.2 )`.
- **My change:** divide the blend by `sqrt( w0^2 + w1^2 )`. The plain blend loses 29 % of the contrast in mid-cycle, which is the breathing people notice.
- **Standing waves** on riffles: sines across the flow with the length from 3.4, amplitude `0.012 * Fr`, moving upstream at 0.05 U. **[INF]**

### 4.4 Reflection

| Body | Method | Cost |
|---|---|---|
| Birch Lake, Elder Mirror, Sky Flat, Gold Water, Morning Water, Lily Pond, all named ponds | **Planar**, only the nearest visible level within 120 m, 640x360, layers: terrain low LOD, trees low LOD, landmarks, sky. No grass, no shadow refresh | mirror pass 0.12 ms on the toy scene **[GPU]**; expect 0.6 to 1.2 ms with real trees **[INF]** |
| Hush, Thread, Outflow, all brooks | **Screen trace** 16 steps + 8 bisections, 40 m, IGN jitter, fallback to probe | +0.5 to 0.9 ms at about half the screen **[GPU]** |
| Film, puddles, cups | **Probe**: 128² octahedral sky + tree-line capture per biome, refreshed when the biome changes | about 0 |

- The trace is skipped where Fresnel < 0.035 (looking down). It is already in the code, and the picture was unchanged by eye **[GPU]**.
- Cross-fade planar to probe over 1 s when the active level changes. Never run two mirrors.
- Fog: the composite fogs only camera to water. Multiply the reflected colour by the fog of the extra distance `hitT`, or mirrored hills look nearer than the real ones.
- Fresnel: Schlick, F0 = 0.0201, divided by `1 + 6 var`. Rough water never becomes a full mirror.

### 4.5 Sun glitter

Beckmann lobe on slopes, variance = 0.0006 + filtered-out waves, clamped at 400 and multiplied by one shadow lookup. Wind reference: Cox and Munk give total slope variance 0.003 + 0.00512 U [WEB]; at 2 m/s that is 0.013.

### 4.6 Foam

Mask = threshold of (cellular noise x 0.55 + wave height x 0.6) carried by the same two-phase flow. Threshold falls with `turb`. Albedo 0.8, diffuse only. Never a uniform web: my first test looked like a fishing net until wave height broke it up.

### 4.7 Caustics without a pass

Light focuses where the surface curves. For a surface with height h and bed depth d the area ratio is a small determinant:

```
I = 1 / ( | det( 1 - 0.25 d * Hessian( h ) ) | + 0.16 ) , max 5
```

Store hxx, hzz, hxz in a second texture. One tap per layer replaces Evan Wallace's caustic mesh [WEB for the area idea, formula derived here]. It also works on the ripple field, so **your own footsteps throw bright rings onto the pebbles**. Shift the lookup by 0.7 x sun direction x depth. Fade with `exp( -0.5 d )` and the sun shadow.

### 4.8 TAAU

- Reactive value per pixel: `clamp( 0.06 + 0.9 |slope| + 0.2 foam + 0.1 U, 0, 0.35 )`. AMD recommends never going near 1, cap 0.9 [WEB]. 0.35 is about a 3-frame history, enough to hide jitter.
- Velocity stays the surface velocity. Mirror images then lag a little on fast turns. Writing the velocity of the mirrored point would be sharper, but the different depth trips the disocclusion test. Try only if smearing is visible. **[INF]**
- Test: with stock TAAU, foam strands and glints merged into pale patches. With the patch they matched the un-accumulated image **[GPU]**.

---

## 5. Water under the feet

### 5.1 Tier F: film in the ground material

Compiled and rendered: pebbles stand out of a puddle, the sun glints between them **[GPU]**. Needs the ground texture's height channel.

```text
d     = filmLevel( xz ) - microHeight            // metres, per pixel
wet   = max( smoothstep( -0.022, -0.002, d ), touch.r )      // capillary fringe 2 cm + wet footprints
cover = smoothstep( 0, 0.004, d )
albedo    *= mix( 1, mix( 1, 0.2, porosity ), wet )           // Lagarde [WEB]. porosity .7 soil, .5 stone, .8 moss, .35 wood
roughness  = mix( mix( rough, 0.07, 0.5 * wet ), 0.03, cover )
normal     = mix( N, waterNormal, cover )
specular  += probe( R ) * fresnel + sun lobe ( variance 0.0035 )
```

**Moving sheets** (3 to 8 mm over rock and moss) form roll waves: steep fronts, long backs. Sawtooth along the flow, length 0.34 m, speed 1.5 U, front slope 0.32, only above 0.15 to 0.4 m/s. This one detail makes a wet rock read as *running* water.

### 5.2 Recipes

| Situation | Build | Numbers |
|---|---|---|
| Ankle-deep ford | Tier S/C, gravel bed raised to 15 to 20 cm below water over 4 m of path, riffle | U 0.7 to 1.0, turb 0.25, caustics on |
| Sheet over slab or stair | Tier F on tilted slabs, small falls at each lip | 3 to 8 mm, U 0.4 to 0.7, lips drip |
| Trickle across the path | Tier C 0.25 to 0.5 m wide, 1 to 3 cm, 3 step stones | you can step over it |
| Flooded meadow | Tier S, wind 0.06, planar mirror. Grass keeps growing where depth < 0.30 m, density x 0.35, blades clipped below water by depth | a dark contact ring and one 2 cm ripple ring per clump sell it |
| Stepping stones | Flat rocks, tops 6 to 10 cm above water, 0.9 to 1.1 m centre to centre, 0.45 m across | wake V behind each, wet to 6 cm |
| Puddle | Tier F, r 0.6 to 2.5 m, 2 to 6 cm | place in real low points, 5.4 |
| Rock cup | Tier F on stone, r 0.2 to 0.5 m | sky and one leaf |

### 5.3 Ripple simulation

| | |
|---|---|
| Grid | 512 x 512, dx = 1/64 m, 8.0 m window centred on the walker. When swimming switch dx to 1/32 (16 m) |
| Step | fixed 1/120 s, always an even number, so the result is always in texture A |
| Equation | `h' = h + (h - hPrev)(1 - 0.9 dt) + C2 * lap9(h)`, `C2 = 9.81 * clamp( depth, 0, 0.05 ) * dt^2 / dx^2` (real shallow-water speed, max 0.70 m/s) |
| Stability | 9-point Laplacian needs C <= 0.866. We run 0.37. 0.86 held for 3000 steps, 0.90 blew up **[CPU]** |
| Damping | 0.9 per second in open water, 3 in grass, 6 in film. A step ring has a radius of 0.67 m after 1 s and 1.4 m after 2 s, and fades by 3 to 4 s **[CPU]** |
| Edges | absorbing rim over 12 % of the window |
| Banks | dry cells copy the mean of their neighbours, so rings reflect from banks and stones |
| Scroll | cell index = world cell mod 512. Moving the window only zeroes new cells. No copy, no smear |

**Footstep event** at heel strike, if depth > 0:

```js
ripples.drop( x, z, 0.075, 0.05 * sat( power ) * ss( 0.005, 0.06, depth ) );   // zero-sum hat: the mean level never drifts
if ( depth > 0.08 ) ripples.push( x, z, dirX, dirZ, 0.11, 0.012 * legSpeed );   // while the leg swings: bow wave ahead, dip behind
```

Physical slopes are too faint on video, so the shader multiplies ripple slope by **1.8** and ripple caustics by **3**. With that, rings show clearly across a mirrored tree line **[GPU]**.

### 5.4 Splash, prints, mud

- **Droplets:** ring buffer of 1024 quads. Per step: 5 cm deep 6 to 10 drops, 20 cm 14 to 22, 45 cm 5 to 8 (the leg pushes, it does not slap). Speed 0.6 to 1.6 m/s, 25 to 65 deg up, forward biased, size 1.5 to 5 mm, life 0.35 to 0.6 s. Three of them drop a tiny ring (r 0.03, amp 0.004).
- **Wet prints:** `TouchMap` stamp 0.30 x 0.12 m, wetness `0.9 * exp( -n / 9 )` for the n-th step out of the water, about 16 visible prints. Dries in 60 s in sun, 180 s in shade. Use dx = 1/64; at 1/32 prints were soft blobs **[GPU]**.
- **Mud:** on silt (lake, lily, furrows) each step stamps G = 0.5, r 0.12. It spreads, rides the current and settles with a 9 s time constant. Water adds `mud` x the row in 4.1.

### 5.5 Wading at 5, 20, 45 cm (walk 1.70 m/s)

| | 5 cm | 20 cm | 45 cm |
|---|---|---|---|
| speed | 1.68 | 1.48 | 1.15 m/s |
| jog 3.6 becomes | 3.48 | 2.68 | 1.92 m/s |
| step rate | x 1.0 | x 0.94 | x 0.80 |
| camera heave | x 1.0 | x 1.2 (knees lift) | x 0.8 (leg drags through) |
| side sway | x 1.0 | x 1.2 | x 1.6 |
| roll | +0 | +0.2 deg | +0.5 deg |
| gaze drift | -1 deg | -3 deg | -2 deg |
| foot sound | slap + small splash | plunge + pour-off | slosh, no slap |
| visual | drops, thin rings | crown splash, foam 0.4 s | V-wake from both legs, mud |

---

## 6. Every depth, like real life

### 6.1 The body in water

Walking speed comes from drag, not from a table: a person can push with about 80 N for long, so

```
v_drag = sqrt( 80 / ( 500 * A(depth) ) )        A = immersed frontal area: .24 m wide legs, .295 hips, .38 chest
v      = ( v0^-4 + v_drag^-4 )^(-1/4)
```

| Depth at the feet | What happens | Speed from 1.70 | Eye above water |
|---|---|---|---|
| 0 to 2 cm | film, wet soles | 1.70 | 1.67 |
| 2 to 12 cm, ankle | splash steps | 1.68 to 1.6 | 1.6 |
| 12 to 50 cm, shin to knee | legs push, wake | 1.6 to 1.1 | 1.4 |
| 0.5 to 0.95 m, thigh to waist | hands trail, slow sway, current tugs | 1.05 to 0.79 | 0.9 |
| 0.95 to 1.25 m, chest | bounce-walk, weight falls to about 20 % | 0.79 to 0.66 | 0.5 |
| 1.25 to 1.55 m, neck | toes touch between strokes, blend walk to swim | about 0.65 | 0.3 to 0.13 |
| over 1.55 m | afloat | cruise 0.62, brisk 0.95 | 0.12 |

Walking in hip-deep water is slower with shorter steps than on land [WEB: PMC4723164, Barela 2006]; I could not get their exact speeds, so the 80 N is **[INF]**.

**Float.** In fresh water with full lungs everybody floats; with half-empty lungs only 7 % do [WEB: Donoghue 1977]. So: buoyancy 1.07 g at the surface, falling with depth as the lungs shrink (Boyle), neutral a few metres down. The bob has a natural rate of 2.5 rad/s and damping 0.35. It follows lake waves by itself.

**Tested [CPU]:** walk down a 13 % beach: eye sinks smoothly 1.02, 0.59, 0.23, 0.12 m, afloat at 1.5 m, feet down again on the way back at 1.37 m. Jump from a 0.6 m dock: in at 4.0 m/s, eye 0.59 m under, back up in about 2 s. Jump from 3 m: 0.94 m under. Look down and swim for 9 s: 2.6 m deep, let go, surface after 3.6 s.

### 6.2 Current

- Afloat, the river carries you at its own speed. Upstream at cruise 0.62 you lose to the Hush (0.9): swim across, not against.
- Wading, it tugs when depth x speed passes 0.35 m²/s, full at 1.25. Flood research puts loss of footing at 0.6 to 1.7 m²/s [WEB]. So 0.7 m of water at 0.8 m/s drifts you 0.5 m during a 5 s crossing **[CPU]**. Real, never dangerous.
- Falls: you go over the 2 m lip with the water, plunge, surface in the pool. No damage, no fade.
- **Exit rule for level design:** every body needs a bank flatter than 40 deg or a ledge at 0.12 to 0.95 m within 25 m of any point.

### 6.3 Strokes

Relaxed breaststroke, 2.1 s per cycle, brisk 1.5 s. Breaststroke speed swings 45 to 50 % inside a cycle [WEB]; we use a softer 38 %, peak just after the kick.

| Phase | Camera | Sound |
|---|---|---|
| 0.00 to 0.25 kick and surge | +3 cm, pitch +1.2 deg | whoosh 180 to 500 Hz |
| 0.25 to 0.60 glide | sinks 4 cm, level | water past the ears |
| 0.60 to 1.00 pull and breathe | +5 cm, pitch +2 deg | hands, soft breath in |

Roll +/- 0.8 deg at half rate. About every fourth stroke the lens dips for 0.3 s. No visible hands: two mirrored `push` ripples per stroke at +/- 0.55 m, 0.35 m ahead, radius 0.16, amp 0.02, plus a body wake.

### 6.4 Diving and climbing out

- **Dive:** look more than 30 deg down while swimming forward, or hold crouch. You swim where you look at 0.80 m/s. Space goes up. Let go and you rise.
- **Air:** no meter and no death. After 40 s under water a gentle upward pull begins, full at 60 s.
- **Out over a bank:** nothing special happens. The bed rises, toes touch, you walk.
- **Out onto a dock, slab or steep bank:** push towards a ledge 0.12 to 0.95 m above the water. 1.05 s + 0.6 x height: press up first, then the knee comes over. Then 6 s of dripping.
- Jump is allowed at any depth under 0.6 m; its height scales `1 - 0.7 * depth / 0.6`.

---

## 7. The lens at the waterline, and below

### 7.1 Split view

Per pixel, in the `lit` composite: take the point 0.12 m along the ray (the front of an action-camera case) and compare its height with the water there, including waves. Below: water medium. Above: air. Works on screen **[GPU]**.

- **Meniscus:** water climbs glass by about its capillary length, 2.7 mm. At 0.12 m that is a band about 1.3 deg high. Dark core, thin bright upper edge. Keep it subtle: `exp( -((s - 2.5 mm) / 3.2 mm)^2 ) * 0.8`.
- Add a slow lens sheet: when the waterline moves up the lens, leave a film that drains in 0.3 s.
- Hysteresis for sound only: under at -4 cm, out at +2 cm.

### 7.2 Under water

```
T(L)      = exp( -ext * L )                                                  L = distance through water, max 60 m
light(z)  = I0 * exp( -1.1 ext * depth )
inscatter = 2 * 2.2 * deep * ext / PI * I0 * exp( -Kd * depthCam ) * ( 1 - exp( -k L ) ) / k ,   k = max( ext - Kd * dir.y, .02 )
```

- **Visibility:** Birch Lake about 6 to 8 m, springs 20 m, Lily Pond 1.5 m and amber. Dark but not black: exposure adapts +0.7 EV over 1.2 s.
- **Window from below:** all of the sky squeezed into a 97 deg cone (critical angle 48.6 deg [WEB]); outside it the surface is a mirror of the dark lake. Exact Fresnel in 14.3, rendered correctly **[GPU]**. Waves make its rim break and flicker. This is the single best underwater image.
- **God rays:** reuse the 20-step shaft march. Multiply sun visibility by `caustic( p.xz + sunRefracted * (level - p.y), 0.8 )`, phase g = 0.85, extinction = ext. One more texture tap per step. **[INF]**
- **Caustics on the bed** as 4.7, strongest from 0.3 to 1.5 m, gone by 4 m.
- **Specks:** 400 drifting motes within 3 m, 1 to 3 mm, moved by flow + 2 cm/s noise. More near the bed.
- **Weeds:** ribbon weed 0.4 to 1.6 m from 0.8 to 3.5 m depth, bent by flow x 0.6 + slow sway 0.25 Hz. Milfoil in the peat pond. Bed: gravel to 0.5 m, sand and silt to 3 m, silt with sunken logs below. A few mussels, a drowned lamp post of the old road.
- Turn off depth of field, grass and far shadows below the surface: that pays for the rest.
- Draw the under-surface mesh only when the eye is below +0.3 m.

### 7.3 Coming out

`LensWater` (14.7): a sheet runs off in 0.28 s time constant, then 14 beads: 4 large (4.5 to 8 % of screen height), 10 small. Each dries in 2 to 8 s, big ones may slide. They sit out of focus on the glass, so they are **soft smudges, never sharp drops**. My first version with bright rims looked like stickers. The offset is limited to 45 % of the bead radius so the image never folds.
For background footage: beads appear only after the eye was under water, or 1 to 2 tiny ones after a hard splash. Option "clean lens" switches them off. Keep the centre 25 % free.

---

## 8. What reacts

| Trigger | Response |
|---|---|
| Entry at speed v | ripple r 0.25, amp `min( 0.09, 0.02 v )`; 14 crown jets; drops `120 + 60 v` (max 512); foam stamp r `0.35 + 0.08 v`; camera kick `0.25 v` deg; sound by v: < 1 slip, 1 to 3 splash, > 3 plunge |
| Submerged entry | 80 to 250 bubbles from your body, 1 to 6 mm, rising 0.25 m/s, widening, for 1.2 s; then 4 to 8 every 6 s with the breath |
| Leaving | 6 s of drops at the feet (1 dark dot in `TouchMap` each), wet prints 5.4, heavier steps for 20 s |
| Reeds, tall grass in water | `TouchMap.a` bends them up to 55 deg away from you, back in 1.6 s; swish sound |
| Lily pads | push radius 0.6 m, spring rate 7 rad/s, damping 0.25, tethered 0.35 m |
| Floating leaves and petals | 300 instances. Velocity = flow + 0.6 x ripple slope x (-1) + push from you. Collect behind stones and in eddies |
| Mud | 5.4, thicker when you swim close to the bed |
| Fish | 3 shoals of 12 (minnows, 5 to 9 cm) in the shallows, one shy perch pair by the dock. Flee inside 1.6 m + 0.8 x your speed, burst 1.2 m/s for 0.6 s, regroup in 8 s. Stand still for 15 s and they come back to your feet |
| Dragonflies | 6 to 10 near reeds, hover 1 to 4 s, dart 3 m, land on reeds. Sun only |
| Frogs | plop from a bank at 3 m, ring, silence of nearby frogs for 20 s |
| Skipping stone, dropped twig | both already in report 09; use `drop( r 0.05, amp 0.03 )` per skip |

---

## 9. Falls, pads, reeds, drips

**Falls.** Hush drops 2.0 m at 744,402 and 2.4 m at 740,419 into Lily Pond. HushLow has a 10 m cascade near 480,745. **Thread falls about 11 m into the lake near -339,839** and nobody has named it yet: call it *Thread Falls*.

- Curtain mesh follows a real throw: `x = U t`, `y = -4.9 t^2`, U = 1.1. The texture coordinate is **time of fall** `tau = sqrt( 2 drop / 9.81 )`: pattern `( u, tau - time )`. The streaks then stretch and speed up correctly on their own.
- The sheet tears: opacity threshold rises with tau, solid for the first 0.5 m, strands after 1.2 m, mist after 3 m.
- 3 to 5 separate strands between stones, never one wide curtain (image 12).
- Pool: foam ring r = 0.35 x drop + 0.4, turb 1, ripple source `drop( jitter, 0.12, 0.012 )` 6 times a second when within 8 m.
- **Mist: no large soft cards** (they overwrite velocity, report 01). Add up to 3 ellipsoids of density to the shaft march: density 0.12/m, size 2.5 x 1.5 x 2.5 m, drifting with the wind. A faint bow at 42 deg from the antisolar point, 6 % strength.
- Rocks within 1.5 m: film cover 1, moss, fern tips that twitch at 3 Hz.

**Pads you can stand on.** A rigid pad of radius r under 75 kg sinks `75 / (1000 * PI * r^2)`: 3.7 cm at 0.8 m. So the 4 cm dip already planned is physically right. Under 0.5 m radius it would sink 10 cm: those **give way** and you get wet, as you would expect. Dip spring 7 rad/s, tilt up to 4 deg towards your foot, landing speed adds `0.02 v` m. Each contact sends `drop( r 0.9 pad, amp 0.02 )`.

**Reeds and shore.** Reeds from 5 cm above to 40 cm below water, clumped, thinning at paths and docks. Wet band, a line of small debris at the highest wave, roots hanging at cut banks.

**Drips.** Dock planks, roots, mine, spring pools: one drop every 2.5 to 9 s, ring r 0.03, amp 0.006, sound at the same instant.

---

## 10. Water map

Convention of `03-terrain-world.proto.mjs`: +x east, +z south, y up, metres, origin at the map centre. All numbers below were computed on its baked heightfield at 4 m **[CPU]**. The proto is still changing. **Rerun the analysis after each map edit**: a pond is a seed point plus a level, found by flood fill, so refitting is quick. Sky Flat is the touchiest: 33.35 holds, 33.38 spills over the plain.

### 10.1 Rivers

| River | Course (short) | Width | Mean depth | Speed | Mood and reveal |
|---|---|---|---|---|---|
| **Hush** | 250,-1010 y164 · 470,-790 · 640,-700 · 720,-520 · 830,-150 y41 · 815,60 · 785,220 · 752,340 · falls 744,402 · 740,419 y26 | 2.0 to 9 m | 0.42 to 0.84, pools 1.4 | 0.7 to 1.0, steep reaches 1.1 to 1.8 | Snow-cold spring thread that becomes the forest's voice. Leads to the Elder Tree and Lily Hollow |
| **HushLow** | 722,515 y26 · 660,600 · 560,680 · 450,770 · 350,850 y14 | 6 to 9 m | 0.74 to 0.96 | 0.9, cascade 1.6 | Dark wooded ravine, heard 150 m early, opens onto the lake |
| **Thread** | -700,-720 y170 · -790,-560 · -830,-330 · -780,-60 · -690,180 · -590,400 · -505,600 · -400,790 y26 · -300,860 y14 | 1.4 to 5 m | 0.37 to 0.63 | 0.6 to 0.9 | Bright brook in the evening country, ends in Thread Falls |
| **Outflow** | 10,1170 y14 · -10,1280 · -15,1420 · -10,1700 · then section 11 | 10 to 13 m | 1.1 to 1.4 | now 1.1 to 1.4, **ask for slope 0.0015: 0.7** | Slow, wide, the way out. A swimmer can drift under Farwater Bridge |

### 10.2 Brooks to add

Same format as `RIVERS`: `[ x, z, waterY or null, halfWidth ]`. Solved with the rule `min( previous - 0.002 step, land - 0.12 )`: always downhill. Deepest cut 3.2 m.

```js
export const BROOKS = [
  {n:'Stair Rill',  p:[[-158,-925,null,.25],[-157,-905,null,.3],[-156,-888,null,.35],[-188,-844,null,.4],[-164,-760,null,.45],[-100,-696,null,.55],[-52,-690,null,.6],[36,-612,null,.7],[60,-540,null,.7],[110,-470,null,.75],[200,-330,null,.8],[180,-215,null,.8],[250,-130,null,.85],[342,-93,null,.9],[318,-20,35.8,1.0]]},
  {n:'Linden Spring',p:[[290,470,34.9,.5],[240,505,null,.6],[156,564,null,.8],[172,648,null,.95],[200,705,null,1.1],[215,742,14,1.6]]},
  {n:'Little Lee',  p:[[-92,470,null,.25],[-30,500,null,.3],[30,560,null,.4],[20,640,null,.45],[-15,690,null,.55],[-40,735,null,.6],[-24,776,14,1.0]]},
  {n:'Furrow Brook',p:[[-952,272,33.0,.6],[-860,276,null,.7],[-820,334,null,.8],[-760,337,null,.8],[-672,424,null,.9],[-635,500,null,1.0],[-588,570,null,1.1],[-535,610,null,1.2],[-487,637,30.6,1.3]]},
  {n:'Amber Rill',  p:[[-1056,-860,null,.25],[-1092,-760,null,.4],[-1190,-715,null,.5],[-1144,-650,null,.5],[-1212,-540,null,.6],[-1184,-392,null,.7],[-1090,-260,null,.8],[-1040,-140,33.1,1.0]]},
  {n:'Bone Seep',   p:[[935,960,33.32,.4],[880,960,null,.5],[832,1006,null,.6],[776,964,null,.7],[745,940,25.0,.9],[676,1056,null,1.0],[624,1064,null,1.0],[596,1092,null,1.1],[525,1075,null,1.2],[469,983,null,1.2],[420,955,null,1.3],[380,960,14,2.0]]},
  {n:'Fern Trickle',p:[[1240,412,null,.25],[1148,408,null,.35],[1040,470,null,.45],[937,531,36.9,.6],[850,560,36.9,.6],[812,545,null,.6],[782,520,26,1.0]]},
  {n:'Grey Rill',   p:[[1120,-1010,null,.25],[1095,-940,null,.35],[996,-848,null,.5],[985,-780,63.5,.8]]},
];
```

| Brook | m | Crosses | Idea |
|---|---|---|---|
| Stair Rill | 1182 | P4 three times, P2, P15 twice | Runs over the stone steps. Keep the carved gift channel at -215,-764 **dry**: the story needs it. The rill stays about 50 m east of it |
| Linden Spring | 356 | P12 | The lawn has no outlet: water sinks at Sunken Mirror and comes out here under a mossy rock. True karst behaviour |
| Little Lee | 395 | P11, P10 | Step across it twice on the way to the lake |
| Furrow Brook | 642 | near P9 | Drains Gold Water, joins Thread at -487,637, 60 m from Ember Court |
| Amber Rill | 877 | - | Ends in Amber Eye |
| Bone Seep | 755 | P12 | Pale limestone water |
| Fern Trickle | 511 | P18 | Into Lily Pond from the east |
| Grey Rill | 281 | P17 | Cold, over slate, 25 % grade: a chain of tiny falls |

### 10.3 Ponds and still water (20)

| Name | Centre x, z | Level | Area m² | Max / mean depth | Share under 30 cm | Path contact | Mood and reveal |
|---|---|---|---|---|---|---|---|
| **Sky Flat** | 1004, 933 | 33.32 | 13,392 | 0.14 / 0.05 | 100 % | P13 and P18, 116 m at most 14 cm | White stone under 5 cm of still water. You walk on the sky, the ribs stand double |
| **Elder Mirror** | 1047, -44 | 40.6 | 23,136 | 2.2 / 0.55 | 37 % | P14, 164 m | The giant tree, doubled. See note |
| **Morning Water** | 873, -260 | 42.5 | 11,292 | 2.0 / 0.78 | 24 % | P16, 42 m at most 8 cm | Light shafts land on water |
| **Drowned Ferns** | 708, 117 | 38.5 | 10,384 | 1.6 / 0.39 | 51 % | P14, 100 m at most 32 cm | Peat-dark flooded wood, trunks standing in mirrors |
| **Sunken Mirror** | 272, 69 | 35.8 | 10,524 | 2.2 / 0.70 | 20 % | off path, 130 m from P1 | Round pool below the lawn with no way out |
| **Gold Water** | -1029, 271 | 33.0 | 4,920 | 0.86 / 0.25 | 69 % | P7, 30 m at most 16 cm | Canola standing in sunset |
| **Amber Eye** | -1006, -92 | 33.1 | 3,440 | 0.93 / 0.30 | 59 % | P6, 14 m at most 10 cm | Orange slope in a small eye |
| **Bone Mirror** | 1275, 830 | 31.5 | 7,004 | 2.4 / 0.57 | 31 % | P18 edge | Shelving white shore, good first swim |
| **Grey Water** | 1248, -676 | 64.0 | 8,280 | 4.1 / 1.73 | 11 % | view from P16 | Deep, still, slate |
| **Grey Sink** | 1032, -710 | 63.5 | 7,760 | 2.8 / 0.57 | 41 % | 3 m from P16 | Yews upside down |
| **Fern Pond** | 885, 551 | 36.9 | 4,360 | 1.2 / 0.52 | 28 % | 2 m from P18 | Dragonflies |
| **First Water** | -52, 326 | 45.6 | 1,404 | 1.5 / 0.47 | 38 % | 40 m from spawn, down the bank | The first thing you hear. Rewards turning around |
| Thread Meadow | -635, 501 | 33.5 | 4,628 | 1.1 / 0.44 | 38 % | off path | Brook widens, cattail |
| Hush Backwater | 542, -697 | 53.6 | 3,576 | 1.0 / 0.45 | 31 % | 60 m from P17 | Still arm beside fast river |
| Stair Pool | 312, -661 | 56.1 | 3,040 | 0.9 / 0.42 | 38 % | off path | Fallen pine |
| Reed Meadow | -417, 995 | 28.9 | 2,492 | 0.6 / 0.18 | 81 % | off path | Grass blades in mirror water |
| Spring Pool | 293, 477 | 35.0 | 1,968 | 0.4 / 0.20 | 83 % | off path | Sand boils on the bed where the spring rises |
| Rowan Tarn | -1088, -546 | 46.3 | 1,728 | 0.9 / 0.36 | 48 % | off path | One rowan |
| East Tarn | 738, 938 | 25.0 | 5,856 | 2.7 / 1.06 | 19 % | off path | Rock slab to jump from |
| Cloud Cup | -598, -1084 | 193.5 | 216 | 2.7 / 1.16 | 15 % | 7 m from P5 | Cold pocket at the ridge, cloud inside it |

**Elder Mirror note.** At level 40.6 the present P14 dips 1.86 m under water between s = 940 and 1104 m. Ask the terrain owner to lift that stretch into a low grassy spit with its crest at 40.55 to 40.65, so thin water slides over it in places and lies mirror-still on both sides. Without the lift use level 39.0: 1,136 m², path at most 26 cm deep.
Birch Lake keeps 14.0, Lily Pond 26.0, the fountain 85.6. The **Drowned Road** of report 09 (top at 13.90, 2.2 m wide) is the lake's own under-foot moment: 10 cm of clear water for 191 m.

### 10.4 Walkable water, hero spots (25)

s = metres along the path.

| # | Where | x, z | Kind, depth | Mood, and what it reveals |
|---|---|---|---|---|
| 1 | P12/09 Drowned Road | 111,764 to 102,955 | paved, 10 cm, 191 m | Walking into a lake that does not stop you. Orchard Island |
| 2 | P13 s583 Sky Flat | 1012,878 to 1050,930 | 1 to 14 cm, 116 m | The Ribs, doubled |
| 3 | P14 s940 Elder Mirror spit | 935,10 to 995,-120 | 0 to 5 cm on grass | Elder Tree 180 m ahead, mirrored |
| 4 | P14 s661 Drowned Ferns | 742,140 | calf-deep, 100 m | Quiet, then the first shaft of light |
| 5 | P16 s54 Morning Water | 862,-167 | 1 to 8 cm, 42 m | Shafts at 291 deg |
| 6 | P7 s268 Gold Water | -1057,266 | 5 to 16 cm, 30 m | Sun at 6 deg in the water |
| 7 | P4 s240 lower step fall | -61,-694 | sheet 3 to 8 mm over 4 steps | First view of the pine terrace |
| 8 | P4 s350 middle | -158,-749 | sheet, 3 m wide | Stair Town |
| 9 | P4 s600 upper | -167,-876 | thread 0.7 m, 3 cm | Tower through pines |
| 10 | P8 s800 Thread | -738,64 | ford 15 cm beside the plank bridge | Canola opens |
| 11 | P9 s675 slab | -460,691 | 2 cm sheet over one 6 m stone | Ember Court smoke |
| 12 | P10 s430 Little Lee | -14,689 | 1.1 m rill, step over | Lake between birches |
| 13 | P11 s660 Little Lee | 20,640 | 0.9 m rill, 3 stones | Smell of the lake, first lapping |
| 14 | P12 s85 Linden Spring | 192,692 | gravel ford 18 cm, 2.1 m | Clearest water in the world |
| 15 | P12 s365 HushLow | 455,760 | timber bridge, path down to a wade pool 40 cm | Rapids upstream |
| 16 | P12 s590 Bone Seep | 469,983 | 5 stepping stones, 25 cm | Lake light through the gap |
| 17 | P12 s1190 Farwater Bridge | -10,1290 | slipway both sides, swim under the arch | Kites |
| 18 | P14 s360 Lily log and pads | 678,488 | 26 pads, 72 m | The falls from water level |
| 19 | P14 s830 | 812,53 | stepping stones, 8 m, 60 cm between | Back to the forest side |
| 20 | P16 s32 Hush ford | 828,-152 | stepping stones, 8 m | Hollow of Light |
| 21 | P17 s140 Grey Rill | 992,-842 | slate steps, 2 cm | Garden Gate behind you |
| 22 | P17 s770 the Parting | 409,-826 | log 5 m, or wade 45 cm | The raised gate |
| 23 | P18 s240 Bone Mirror | 1229,784 | shore, 0 to 4 cm | Cliffs in the water |
| 24 | P18 s658 Fern Trickle | 937,531 | flush 3 m wide over moss, 5 mm | Fern Pond |
| 25 | P18 s938 above the falls | 757,338 | stepping stones, 9 m, 50 cm fast water | Lily Hollow from above |

### 10.5 Small spots (131)

Between the named waters. Each sits on a real drainage line or a real low point of its path. s = trickle (0.15 to 0.4 m, 1 to 3 cm), p = puddle, d = dripping bank or mossy rock with a wet foot, c = rock cup, f = sheet over rock.

```js
export const SMALL_WATER = // path: [ [ x, z, kind ], ... ]
  {P1:[[-12,287,'d'],[28,177,'d'],[58,125,'s'],[70,38,'s'],[103,-57,'s'],[124,-154,'p']],
  P2:[[129,-205,'s'],[120,-283,'s'],[228,-520,'p'],[289,-553,'p'],[380,-541,'p'],[433,-497,'p'],[423,-373,'p'],[367,-386,'d']],
  P3:[[127,-204,'s'],[68,-290,'p'],[-6,-366,'p'],[-70,-441,'p'],[-122,-525,'s']],
  P4:[[-182,-576,'c'],[-161,-616,'c'],[-251,-790,'c'],[-156,-945,'c']],
  P5:[[-182,-962,'s'],[-283,-980,'c'],[-270,-1050,'c'],[-360,-1080,'c'],[-413,-1061,'s'],[-385,-1124,'c'],[-430,-1200,'c'],[-536,-1182,'c']],
  P6:[[-665,-1029,'c'],[-684,-916,'s'],[-663,-837,'d'],[-725,-737,'f'],[-796,-684,'d'],[-829,-647,'d'],[-874,-571,'d'],[-900,-471,'p'],[-884,-344,'d'],[-921,-273,'d'],[-945,-149,'s']],
  P7:[[-980,0,'p'],[-1001,82,'s'],[-1053,203,'s'],[-1051,380,'s'],[-1132,483,'p'],[-1179,538,'d'],[-1174,630,'s'],[-1095,703,'d'],[-1023,753,'s']],
  P8:[[51,69,'s'],[-52,61,'s'],[-179,71,'s'],[-257,55,'s'],[-362,37,'p'],[-426,44,'p'],[-559,44,'p'],[-614,52,'s'],[-860,52,'p'],[-927,24,'s']],
  P9:[[-1011,761,'s'],[-926,856,'d'],[-818,893,'s'],[-774,886,'d'],[-710,859,'d'],[-610,770,'p'],[-558,724,'s']],
  P10:[[-419,694,'s'],[-319,731,'s'],[-251,738,'s'],[-147,705,'p'],[85,697,'p']],
  P11:[[-60,220,'p'],[-135,268,'p'],[-180,312,'p'],[-202,441,'p'],[-132,529,'p'],[-44,597,'s'],[106,697,'p']],
  P12:[[110,700,'p'],[306,697,'p'],[370,715,'s'],[480,863,'s'],[410,1088,'p'],[335,1168,'d'],[299,1196,'p'],[230,1238,'s'],[111,1279,'d']],
  P13:[[485,860,'p'],[629,848,'p'],[695,831,'s'],[778,803,'d'],[883,765,'d'],[952,808,'p'],[1121,1038,'p'],[1135,1061,'p']],
  P14:[[501,679,'s'],[596,574,'p'],[692,353,'p'],[711,276,'p']],
  P15:[[443,-31,'p'],[549,-16,'p'],[637,-47,'d'],[685,-71,'s'],[763,-116,'s']],
  P16:[[962,-296,'d'],[958,-362,'s'],[1003,-416,'d'],[1076,-490,'c'],[1072,-573,'c']],
  P17:[[1086,-787,'c'],[930,-853,'s'],[812,-837,'s'],[758,-815,'c'],[629,-766,'s'],[228,-858,'s'],[125,-865,'s'],[17,-881,'s'],[-39,-904,'f'],[-150,-953,'p']],
  P19:[[-1020,760,'s'],[-1128,814,'p'],[-1200,846,'p']],
  P20:[[475,868,'s']],
  P18:[[1146,884,'p'],[1187,697,'d'],[1059,657,'p'],[985,593,'d'],[857,426,'p'],[805,402,'p']]};
```

Dry ridges get cups, dew and one snow-melt thread, not brooks. Vary each: one in six has a leaf boat, one in ten a frog.

**Order to build:** the grand loop first: 7, 8, 9, 10, 6, 11, 1, 14, 15, 2, 25, 18, 4, 3, 5.

---

## 11. No edge

Works for both candidates: a wrapping world of 4096 m, or an endless one.

**Rules**
1. Every texture tile is a power of two metres (0.5, 1, 2, 4, 64, 128). 4096 divides by all of them, so patterns meet at the seam.
2. Shader waves read `xz` relative to an origin snapped to 128 m: `xzTile = positionRelative + mod( origin, 128 )`. Same picture, no precision loss far out.
3. Ripple and touch maps use integer world cells and `& (N - 1)`. 4096 m = 262,144 cells = 512 x 512, so the seam falls on a window boundary and nothing shows. On a wrap, add or subtract 4096 / dx to **both** `origin` and `prev`, or call it a teleport (the field clears itself).
4. River lines, ponds and sounds are found with wrapped distance `d -= 4096 * round( d / 4096 )`.
5. Lake waves for bobbing and the lens line are sines with integer counts per 4096 m: n = (740, 351), (-1165, 797), (1890, -1494) give 5.0, 2.9 and 1.7 m. Amplitudes 12, 7, 4 mm x wind / 0.35, `omega = sqrt( 9.81 k )`. Same function on CPU and GPU.

**Wrapping world.** Water cannot flow downhill all the way around a loop. So each river must start in a spring and end in still water, and **the seam should be crossed by a lake, never by a slope**. Outflow should end in a reedy lake, *Farwater Mere*, centred at 0, 2048, level 10.4, radius about 150 m, lying across the north-south seam. Flat water has the same height on both sides, so the join is trivial. No outlet: it seeps away through the reeds, like many real lakes. The northern bank then belongs to the lowlands behind the Spine. Kites of report 09 at 60, 2260 fit on its far shore.

**Endless world.** Continue Outflow as a meander: `x = 90 sin( 2 PI s / 700 ) + 40 sin( 2 PI s / 1130 )`, width 12 to 16 m, slope 0.0008, with a lake every 1.5 to 2.5 km. Generated land takes its height from the river level plus `0.02 x distance`, so the river is always the lowest line and never needs a wall.

---

## 12. Sound hooks

### 12.1 Emitters

For each river sample: `Q = 0.7 * U * width * D`, stream power `W = 9810 * Q * S` (watts per metre).

| Send | Meaning | Use |
|---|---|---|
| `power` | W | level: `L = -30 + 6 log10( W / 50 )` LUFS at 3 m, clamp -40 to -20 |
| `U`, `depth`, `width` | | bed: Q < 0.02 trickle, < 0.4 brook, else stream; S > 0.25 fall |
| `turb` | 0 to 1 | brightness: lowpass 2.5 to 9 kHz |
| `dist`, `p` | nearest point | p 0.5 for rivers and shores, 1 for falls and drips |
| `wind` | 0 to 1 | lapping rate and level on lakes |
| `rocks` | per metre | bubble density |

Example: Hush in the forest, U 0.86, w 6.2, D 0.76, S 0.004 gives Q 2.8 and W 110, about -28 LUFS. **[INF]** Report 06 values are the anchor.

### 12.2 Body

| Event | Fields |
|---|---|
| `step` | depth, surface under water, speed, foot, `wetSoles` 0 to 1 for 20 s after leaving |
| `leg` | depth, leg speed (slosh noise, band 200 to 900 Hz) |
| `enter` | speed, depth |
| `submerge`, `surface` | speed |
| `stroke` | power, under or above |
| `climb`, `out` | height, then drip level falling over 6 s |
| `ripple` | for nearby reeds: swish |

### 12.3 Under water

`u = smoothstep( 0.02, -0.04, eyeAboveWater )`. All **[INF]** except the facts marked.

| Parameter | Value at u = 1 | Time |
|---|---|---|
| lowpass on `world` | 650 Hz, Q 0.5 (`f = 20000 * (650/20000)^u`) | down 60 ms, up 140 ms |
| `world` gain | -14 dB | same |
| falls and rivers within 40 m | only -4 dB, lowpass 1.2 kHz | they radiate into the water |
| stereo width | x 0.25, HRTF off | sound is 4.3 times faster in water, so time cues nearly vanish; people locate badly under water [WEB] |
| `under` bed | brown noise 60 to 300 Hz, -34 LUFS, rises with depth +1.5 dB per m to 4 m | 300 ms |
| bubbles | r 1 to 4 mm at f = 3 / r, so 750 to 3000 Hz | on `submerge` 1.2 s, then every 6 s |
| stroke | noise 120 to 500 Hz, 0.5 s, -30 LUFS | per stroke |
| birds, insects, wind | off (they do not carry) | |
| reverb | off, or IR `lake` 0.25 s, dull | |
| surfacing | lowpass opens, soft gasp, 1.2 s run-off at both ears, then 6 kHz to 20 kHz over 1.5 s ("water in the ears") | |

---

## 13. Budget and build order

Internal 1280 x 720. Water covered roughly half the screen.

| Part | ms | Source |
|---|---|---|
| copy colour + depth | 0.45 | **[GPU]** |
| surface shader without trace | 0.6 to 0.8 | **[GPU]** |
| screen trace, 16 steps | +0.5 to 0.9 | **[GPU]** |
| screen trace, 28 steps | another +0.3 | **[GPU]**, not worth it |
| mirror pass 640 x 360 | 0.6 to 1.2 | **[INF]**, toy scene 0.12 |
| ripples, 2 x 512² | 0.10 to 0.16 | **[GPU]** |
| touch map 512², 2 steps at 10 Hz | about 0.08 on those frames | **[GPU]** 0.04 per step, noisy |
| film in the ground shader | 0.2 to 0.4 where present | **[INF]**, my test view could not isolate it |
| lens beads | 0.05, only while wet | **[INF]** |
| fish, leaves, drops, pads (CPU) | 0.3 CPU | **[INF]** |
| **running water in view** | **about 2.1** | |
| **mirror pond in view** | **about 2.4** | |

Report 01 leaves about 2.2 ms before its 12.5 ms target. Water hides some grass and terrain, so it should just fit. If not, in this order: trace 16 to 10 steps; mirror 480 x 270; ripples off when no water within 6 m (do this anyway); second chop layer off; mirror every second frame only when standing still.

**Fallbacks that stay beautiful:** probe instead of mirror (loses exact trees, keeps the light); static caustics; ripples 256² at 1/32 m (0.03 to 0.05 ms). Never drop: absorption, dark deep colour, gust lanes, wet margins.

**Build order**
1. `waterY`, `flow`, `depth` on the CPU. Body with `swim.js`. Walk into the lake: it must feel right with flat blue water.
2. Copy, `WaterTop` with absorption and refraction, still waves, probe reflection. Lake and one pond.
3. TAAU patch, then glitter and gusts.
4. Ribbons, flow, foam. Hush and Thread.
5. Ripples and drops. Step sounds.
6. Mirror pass.
7. Film, puddles, wet prints. Stair Rill and Sky Flat.
8. Underside, split lens, medium, beads, underwater sound.
9. Falls, mist, lilies, leaves, reeds.
10. Brooks and small spots over the whole map, fish, dragonflies.

---

## 14. Code

Files 14.1 to 14.5 and 14.7 compiled and ran in Chrome 159 **[GPU]**, 14.6 and 14.8 in Node **[CPU]**. They expect `u` uniforms: `sunDir, sunColor, skyAmbient, wind, gustGain 30, phaseNoise 20, causticGain 1, microVar 0.0006, rippleGain 1.8, rippleCaustic 3, foamTex` (texture node, height in blue, -1 to 1). `sky( dir )` is the probe, `sunVis( p )` one clipmap shadow lookup.

### 14.1 `water/RippleField.js`

```js
// Camera-centred, toroidally addressed height-field ripples. One dispatch = one 1/120 s step. Always run an even number.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, uniform, uniformArray, instanceIndex, vec2, vec4, ivec2, uvec2, float, int, exp, clamp, max, min, dot, textureLoad, textureStore, texture } from 'three/tsl';
export class RippleField {
  constructor( { N = 512, dx = 1 / 64, depthAt, maxEvents = 8 } ) {
    this.N = N; this.dx = dx; this.dt = 1 / 120; this.acc = 0; this.queue = []; this.maxEvents = maxEvents;
    this.origin = uniform( new THREE.Vector2(), 'ivec2' ); this.prev = uniform( new THREE.Vector2( 1e6, 1e6 ), 'ivec2' );
    this.count = uniform( 0, 'int' ); this.gamma = uniform( 0.9 );
    this.ev = uniformArray( Array.from( { length: maxEvents * 2 }, () => new THREE.Vector4() ) );   // [x, z, radius, amp] [dirX, dirZ, kind, 0]
    const mk = ( n ) => { const t = new THREE.StorageTexture( N, N ); t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.name = n; return t; };
    this.A = mk( 'Ripple A' ); this.B = mk( 'Ripple B' );
    const kernel = ( src, dst ) => Fn( () => {
      const m = int( N - 1 ), c = ivec2( int( instanceIndex ).bitAnd( m ), int( instanceIndex ).shiftRight( Math.log2( N ) ) ).toVar();
      const w = this.origin.add( c.sub( this.origin ).bitAnd( ivec2( m ) ) ).toVar();              // integer world texel owned by this cell
      const q = w.sub( this.prev ), fresh = q.x.lessThan( 0 ).or( q.y.lessThan( 0 ) ).or( q.x.greaterThanEqual( N ) ).or( q.y.greaterThanEqual( N ) );
      const L = ( x, y ) => textureLoad( src, c.add( ivec2( x, y ) ).bitAnd( ivec2( m ) ) );
      const s = L( 0, 0 ).toVar(), l = L( - 1, 0 ).x.toVar(), r = L( 1, 0 ).x.toVar(), u = L( 0, - 1 ).x.toVar(), d = L( 0, 1 ).x.toVar();
      const s4 = l.add( r ).add( u ).add( d ).toVar(), s8 = L( - 1, - 1 ).x.add( L( 1, - 1 ).x ).add( L( - 1, 1 ).x ).add( L( 1, 1 ).x );
      const p = vec2( w ).add( 0.5 ).mul( dx ).toVar(), depth = depthAt( p ).toVar();
      const lap = s4.mul( 4 ).add( s8 ).sub( s.x.mul( 20 ) ).div( 6 ).toVar();                      // isotropic 9-point, stable while C^2 <= 0.75
      const C2 = clamp( depth, 0, 0.05 ).mul( 9.81 * this.dt * this.dt / ( dx * dx ) );
      const h = s.x.add( s.x.sub( s.y ).mul( float( 1 ).sub( this.gamma.mul( this.dt ) ) ) ).add( lap.mul( C2.add( 0.005 ) ) ).toVar();
      const h0 = s.x.toVar();
      Loop( this.count, ( { i } ) => {
        const a = this.ev.element( i.mul( 2 ) ), b = this.ev.element( i.mul( 2 ).add( 1 ) ), e = p.sub( a.xy ).div( a.z ).toVar(), k = dot( e, e ).toVar();
        const g = exp( k.negate() ).mul( a.w ).toVar();
        const dh = b.z.lessThan( 0.5 ).select( g.mul( float( 1 ).sub( k ) ), g.mul( dot( e, b.xy ) ) ).toVar();   // zero-sum hat | dipole push
        h.addAssign( dh ); h0.addAssign( dh );                                                    // displace both levels: result does not depend on dt
      } );
      const edge = min( w.sub( this.origin ), ivec2( m ).sub( w.sub( this.origin ) ) ), rim = clamp( float( min( edge.x, edge.y ) ).div( N * 0.12 ), 0, 1 ).oneMinus();
      h.mulAssign( exp( rim.mul( rim ).mul( - 30 * this.dt ) ) );
      h.assign( max( h, depth.mul( - 0.8 ) ) );
      If( depth.lessThanEqual( 0 ), () => { h.assign( s4.mul( 0.25 ) ); h0.assign( h ); } );      // dry cell mirrors its neighbours: the bank reflects
      const out = vec4( h, h0, r.sub( l ).mul( 0.5 / dx ), d.sub( u ).mul( 0.5 / dx ) );            // h, hPrev, dh/dx, dh/dz
      textureStore( dst, uvec2( c ), fresh.select( vec4( 0 ), out ) ).toWriteOnly();
    } )().compute( N * N, [ 64 ] );
    this.ab = kernel( this.A, this.B ).setName( 'Ripple a>b' ); this.ba = kernel( this.B, this.A ).setName( 'Ripple b>a' );
    this.tex = texture( this.A );
  }
  drop( x, z, radius = 0.09, amp = 0.014 ) { this.queue.push( [ x, z, radius, amp, 0, 0, 0 ] ); }
  push( x, z, dirX, dirZ, radius, amp ) { this.queue.push( [ x, z, radius, amp, dirX, dirZ, 1 ] ); }
  sample( xz ) { return this.tex.sample( xz.div( this.N * this.dx ) ); }                              // toroidal: repeat wrap does the rest
  update( renderer, dtFrame, camX, camZ ) {
    if ( ! this.ready ) { this.origin.value.set( Math.floor( camX / this.dx ) - this.N / 2, Math.floor( camZ / this.dx ) - this.N / 2 ); this.prev.value.set( 1e6, 1e6 ); renderer.compute( this.ab ); renderer.compute( this.ba ); this.ready = true; }   // clear, so the first footstep is not lost
    this.acc = Math.min( this.acc + dtFrame, 4 / 120 ); let pairs = Math.floor( this.acc * 60 + 1e-3 ); this.acc -= pairs / 60;
    for ( let k = 0; k < pairs; k ++ ) {
      const o = this.origin.value, H = this.N / 2, fresh = k === 0;
      if ( fresh ) { this.prev.value.copy( o ); o.set( Math.floor( camX / this.dx ) - H, Math.floor( camZ / this.dx ) - H ); } else this.prev.value.copy( o );
      const n = fresh ? Math.min( this.queue.length, this.maxEvents ) : 0;
      for ( let i = 0; i < n; i ++ ) { const e = this.queue[ i ]; this.ev.array[ i * 2 ].set( e[ 0 ], e[ 1 ], e[ 2 ], e[ 3 ] ); this.ev.array[ i * 2 + 1 ].set( e[ 4 ], e[ 5 ], e[ 6 ], 0 ); }
      if ( fresh ) this.queue.splice( 0, n );
      this.count.value = n; renderer.compute( this.ab );
      this.count.value = 0; this.prev.value.copy( o ); renderer.compute( this.ba );
    }
  }
}
```

### 14.2 `water/waves.js`

```js
// Tileable wave slopes and curvatures from integer wave vectors. No asset needed. tile = metres per repeat (power of two).
import * as THREE from 'three/webgpu';
export function makeWaves( { N = 512, tile = 4, count = 56, kmin = 3, kmax = 46, slopeRMS = 0.12, seed = 7, aniso = 0.35 } = {} ) {
  let s = seed; const rnd = () => ( s = ( s * 16807 ) % 2147483647 ) / 2147483647;
  const W = []; let v = 0;
  while ( W.length < count ) { const k = kmin * ( kmax / kmin ) ** rnd(), a = rnd() * Math.PI * 2, x = Math.round( k * Math.cos( a ) ), z = Math.round( k * Math.sin( a ) ); const q = Math.hypot( x, z ); if ( q < kmin ) continue;
    const amp = q ** - 1.9 * ( 1 - aniso + aniso * ( x / q ) ** 2 ) * ( 0.6 + 0.8 * rnd() ), K = 2 * Math.PI / tile; W.push( [ x, z, amp, rnd() * 6.2831853, x * K, z * K ] ); v += ( amp * q * K ) ** 2 / 2; }
  const g = slopeRMS / Math.sqrt( v ), S = new Float32Array( N * N * 4 ), C = new Float32Array( N * N * 4 ), TAB = Float32Array.from( { length: N }, ( _, i ) => Math.sin( i / N * 2 * Math.PI ) );
  for ( const [ x, z, A, p, kx, kz ] of W ) { const ph = Math.round( p / 6.2831853 * N ), a = A * g;
    for ( let j = 0; j < N; j ++ ) for ( let i = 0; i < N; i ++ ) { const t = ( ( x * i + z * j + ph ) % N + N ) % N, sn = TAB[ t ], cs = TAB[ ( t + N / 4 ) % N ], o = ( j * N + i ) * 4;
      S[ o ] += a * kx * cs; S[ o + 1 ] += a * kz * cs; S[ o + 2 ] += a * sn; C[ o ] -= a * kx * kx * sn; C[ o + 1 ] -= a * kz * kz * sn; C[ o + 2 ] -= a * kx * kz * sn; } }
  for ( let o = 0; o < S.length; o += 4 ) { S[ o + 3 ] = S[ o ] ** 2 + S[ o + 1 ] ** 2; C[ o + 3 ] = 1; }
  const tex = ( a ) => { const h = Uint16Array.from( a, THREE.DataUtils.toHalfFloat ), t = new THREE.DataTexture( h, N, N, THREE.RGBAFormat, THREE.HalfFloatType );
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  return { slope: tex( S ), curv: tex( C ), tile };      // slope = (dh/dx, dh/dz, h, |grad|^2)   curv = (hxx, hzz, hxz, 1)
}
```

### 14.3 `water/material.js`

`flow( xz )` and `turb( xz )` become vertex attributes on ribbons and constants on ponds.

```js
import * as THREE from 'three/webgpu';
import { Fn, If, abs, float, vec2, vec3, vec4, max, min, mix, clamp, dot, exp, pow, sqrt, fract, floor, smoothstep, normalize, reflect, refract, length, time, select, bool,
  cameraPosition, cameraViewMatrix, cameraProjectionMatrix, cameraNear, cameraFar, positionWorld, positionView, screenUV, screenCoordinate, frameId, uniform, mrt, packNormalToRGB,
  perspectiveDepthToViewZ, getScreenPositionAndDepth, getScreenPosition, interleavedGradientNoise, velocity, attribute, texture } from 'three/tsl';
import { traceLinear } from 'three/addons/tsl/utils/traceLinear.js';

const N_W = 1.333, F0 = 0.0201;
// One copy per frame, issued from the first water mesh's onBeforeRender. Everything else reads plain texture() nodes.
export const colorCopy = new THREE.FramebufferTexture( 1, 1 ); colorCopy.type = THREE.HalfFloatType; colorCopy.minFilter = colorCopy.magFilter = THREE.LinearFilter; colorCopy.generateMipmaps = false;
export const depthCopy = new THREE.DepthTexture( 1, 1, THREE.FloatType );           // depth32float, must match the reversed-depth pass
export const sceneColor = texture( colorCopy ), sceneDepth = texture( depthCopy );
export function copySceneOnce( renderer ) {
  const rt = renderer.getRenderTarget(), f = renderer.info.frame; if ( copySceneOnce.f === f && copySceneOnce.rt === rt ) return; copySceneOnce.f = f; copySceneOnce.rt = rt;
  for ( const t of [ colorCopy, depthCopy ] ) { if ( t.image.width !== rt.width || t.image.height !== rt.height ) { t.image.width = rt.width; t.image.height = rt.height; t.needsUpdate = true; } renderer.copyFramebufferToTexture( t ); }
}
export const WATER = { // absorption a (1/m) at R 650, G 550, B 450 nm; deep = irradiance reflectance of an infinitely deep column; b = fog density when the lens is under water
  spring: { a: [ 0.345, 0.078, 0.096 ], deep: [ 0.004, 0.018, 0.022 ], b: 0.05 }, stream: { a: [ 0.36, 0.13, 0.31 ], deep: [ 0.008, 0.017, 0.010 ], b: 0.15 },
  lake: { a: [ 0.37, 0.19, 0.53 ], deep: [ 0.010, 0.022, 0.012 ], b: 0.30 }, peat: { a: [ 0.66, 1.34, 5.2 ], deep: [ 0.0040, 0.0030, 0.0008 ], b: 0.25 }, film: { a: [ 0.345, 0.078, 0.096 ], deep: [ 0, 0, 0 ], b: 0 } };

export function waterKit( { waves, ripples, u, sky, sunVis } ) {
  const slopeT = ( uv ) => waves.slope.sample( uv ), curvT = ( uv ) => waves.curv.sample( uv );
  // two-phase flow advection in WORLD space (no spline uv, so no stretch in bends and no seam at junctions). Returns slope.xy, h, |grad|^2
  const flowSample = ( tex, xz, U, tile, T ) => {
    const n = waves.slope.sample( xz.div( 64 ) ).z.mul( u.phaseNoise ), t = time.div( T ).add( n ).toVar();
    const p0 = fract( t ).toVar(), p1 = fract( t.add( 0.5 ) ).toVar(), w0 = p0.mul( 2 ).sub( 1 ).abs().oneMinus().toVar(), w1 = w0.oneMinus().toVar();
    const jump = vec2( 0.24, 0.2083333 );
    const a = tex( xz.sub( U.mul( p0.sub( 0.5 ).mul( T ) ) ).div( tile ).add( jump.mul( floor( t ) ) ) );
    const b = tex( xz.sub( U.mul( p1.sub( 0.5 ).mul( T ) ) ).div( tile ).add( 0.5 ).add( jump.mul( floor( t.add( 0.5 ) ) ) ) );
    return a.mul( w0 ).add( b.mul( w1 ) ).div( sqrt( w0.mul( w0 ).add( w1.mul( w1 ) ) ) );           // keep the variance constant: no contrast pulsing
  };
  // total surface slope (world dh/dx, dh/dz) and the variance lost to filtering
  const surface = ( xz, U, turb ) => {
    const spd = length( U ).toVar();
    const gust = smoothstep( - 0.6, 0.9, slopeT( xz.sub( vec2( 0.9, 0.35 ).mul( time ) ).div( 128 ) ).z.mul( u.gustGain ) );
    const c1 = slopeT( xz.sub( vec2( 0.31, 0.12 ).mul( time ) ).div( 4 ) ), c2 = slopeT( xz.yx.sub( vec2( - 0.14, 0.23 ).mul( time ) ).div( 2 ) );
    const chop = u.wind.mul( gust.mul( 0.85 ).add( 0.15 ) ).toVar();
    const f = flowSample( slopeT, xz, U, 2, 1.5 ), fa = clamp( spd.mul( 0.9 ).add( turb.mul( 1.6 ) ), 0, 2.2 ).toVar();     // Vlachos: strength follows speed
    const s = c1.xy.mul( chop ).add( c2.xy.mul( chop.mul( 0.5 ) ) ).add( f.xy.mul( fa ) ).toVar();
    const v = max( c1.w.sub( dot( c1.xy, c1.xy ) ), 0 ).mul( chop.mul( chop ) ).add( max( c2.w.sub( dot( c2.xy, c2.xy ) ), 0 ).mul( chop.mul( chop ).mul( 0.25 ) ) ).add( max( f.w.sub( dot( f.xy, f.xy ) ), 0 ).mul( fa.mul( fa ) ) );
    const rp = ripples ? ripples.sample( xz ) : vec4( 0 );
    const inWin = ripples ? smoothstep( 0.42, 0.5, max( abs( xz.x.sub( cameraPosition.x ) ), abs( xz.y.sub( cameraPosition.z ) ) ).div( ripples.N * ripples.dx ) ).oneMinus() : float( 0 );
    s.addAssign( rp.zw.mul( inWin ).mul( u.rippleGain ) );
    return vec4( s, v, f.z );
  };
  // caustics from the wave Jacobian: 1/|det(I - 0.25 d Hess h)|, one curvature tap per layer, no extra pass
  const caustic = ( xz, d, U, turb ) => {
    const q = xz.add( u.sunDir.xz.div( u.sunDir.y ).mul( d ).mul( 0.7 ) ).toVar(), k = min( d, 1.6 ).mul( 0.25 ).toVar();
    const cu = curvT( q.sub( vec2( 0.31, 0.12 ).mul( time ) ).div( 4 ) ).xyz.mul( u.wind ).add( flowSample( curvT, q, U, 2, 1.5 ).xyz.mul( clamp( length( U ).mul( 0.9 ).add( turb.mul( 1.6 ) ), 0, 2.2 ) ) ).toVar();
    if ( ripples ) { const e = 1.5 / 64, g0 = ripples.sample( q ).zw, gx = ripples.sample( q.add( vec2( e, 0 ) ) ).zw, gz = ripples.sample( q.add( vec2( 0, e ) ) ).zw; cu.addAssign( vec3( gx.x.sub( g0.x ), gz.y.sub( g0.y ), gx.y.sub( g0.y ) ).div( e ).mul( u.rippleCaustic ) ); }  // footsteps focus light too
    const J = float( 1 ).sub( k.mul( cu.x ) ).mul( float( 1 ).sub( k.mul( cu.y ) ) ).sub( k.mul( cu.z ).pow2() );
    return min( float( 1 ).div( abs( J ).add( 0.16 ) ), 5 ).mul( 0.86 );
  };
  return { flowSample, surface, caustic };
}

export function makeWaterTop( { kit, body, flow, turb, sky, sunVis, u, ssr = 16, mirror = null, copies = 2 } ) {
  const m = new THREE.MeshBasicNodeMaterial(); m.name = 'WaterTop'; m.transparent = true; m.blending = THREE.NoBlending; m.depthWrite = true; m.side = THREE.FrontSide;   // transparent = drawn after opaque
  const a = vec3( ...body.a ), deepR = vec3( ...body.deep ), b = float( body.b );
  const hitT = float( 0 ).toVar( 'wHitT' ), nView = vec3( 0, 0, 1 ).toVar( 'wN' );
  const shade = Fn( () => {
    const xz = positionWorld.xz.toVar(), toCam = cameraPosition.sub( positionWorld ).toVar(), dist = length( toCam ).toVar(), V = toCam.div( dist ).toVar();
    const U = flow( xz ).toVar(), tb = turb( xz ).toVar();
    const S = kit.surface( xz, U, tb ).toVar(), N = normalize( vec3( S.x.negate(), 1, S.y.negate() ) ).toVar();
    const NoV = max( dot( N, V ), 0.02 ).toVar(), zW = positionView.z.negate().toVar();
    nView.assign( cameraViewMatrix.mul( vec4( N, 0 ) ).xyz );
    // --- bed behind the surface
    const zAt = ( uv ) => perspectiveDepthToViewZ( sceneDepth.sample( uv ).r, cameraNear, cameraFar ).negate();
    const z0 = zAt( screenUV ).toVar(), d0 = max( z0.sub( zW ), 0 ).mul( dist.div( zW ) ).mul( V.y ).toVar();                                  // vertical depth, unrefracted
    const vs = cameraViewMatrix.mul( vec4( S.x, 0, S.y, 0 ) ).xy.toVar();
    const off = vec2( vs.x, vs.y.negate() ).mul( vec2( cameraProjectionMatrix[ 0 ].x, cameraProjectionMatrix[ 1 ].y ) ).mul( min( d0, 1.5 ).mul( 0.125 ) ).div( zW ).toVar(); // 0.25 d slope, * 0.5 NDC->uv
    const uvR = clamp( screenUV.add( off ), 0.001, 0.999 ).toVar(), z1 = zAt( uvR ).toVar();
    const bad = z1.lessThan( zW ); uvR.assign( bad.select( screenUV, uvR ) ); const zB = bad.select( z0, z1 ).toVar();
    const t = max( zB.sub( zW ), 0 ).mul( dist.div( zW ) ).toVar(), d = t.mul( V.y ).toVar();
    const cosT = sqrt( float( 1 ).sub( float( 1 ).sub( NoV.mul( NoV ) ).div( N_W * N_W ) ) ).toVar();
    const path = d.div( cosT ).toVar(), ext = a.add( b.mul( 0.35 ) ).toVar();
    const vis = sunVis( positionWorld ).toVar();
    const bedXZ = xz.sub( V.xz.mul( t ) );
    const caus = kit.caustic( bedXZ, d, U, tb );
    const bedLit = sceneColor.sample( uvR ).rgb.mul( mix( float( 1 ), caus, vis.mul( smoothstep( 0.01, 0.12, d ) ).mul( exp( d.mul( - 0.5 ) ) ).mul( u.causticGain ) ) );
    const Tr = exp( ext.mul( path.add( d.mul( 1.1 ) ) ).negate() ).toVar();                                                               // view path + down-welling path
    const inLight = u.sunColor.mul( vis ).mul( max( u.sunDir.y, 0 ) ).add( u.skyAmbient ).toVar();
    const under = bedLit.mul( Tr ).add( deepR.div( Math.PI ).mul( inLight ).mul( exp( ext.mul( path.mul( 2 ) ).negate() ).oneMinus() ) ).toVar();
    // --- reflection
    const Fr = float( F0 ).add( float( 1 - F0 ).mul( pow( NoV.oneMinus(), 5 ) ) ).div( S.z.mul( 6 ).add( 1 ) ).toVar();                                 // rough water never reaches F = 1
    const R = reflect( V.negate(), N ).toVar(); R.y.assign( abs( R.y ) ); const refl = sky( R ).toVar(); hitT.assign( 400 );
    if ( mirror !== null ) { const mv = mirror.tex.sample( clamp( vec2( screenUV.x, screenUV.y.oneMinus() ).add( vec2( vs.x, vs.y ).mul( vec2( 0.18, 0.42 ) ) ), 0.001, 0.999 ) ); refl.assign( mv.rgb ); hitT.assign( 40 ); }
    else if ( ssr > 0 ) If( Fr.greaterThan( 0.035 ), () => {
      const Rv = cameraViewMatrix.mul( vec4( R, 0 ) ).xyz.toVar(), Pv = positionView.toVar();
      const L = min( float( 40 ), Rv.z.greaterThan( 0 ).select( zW.sub( cameraNear.mul( 1.5 ) ).div( max( Rv.z, 1e-4 ) ), 40 ) ).toVar();
      const o = getScreenPositionAndDepth( Pv, cameraProjectionMatrix ).toVar(), e = getScreenPositionAndDepth( Pv.add( Rv.mul( L ) ), cameraProjectionMatrix ).toVar();
      const jit = interleavedGradientNoise( screenCoordinate.xy.add( float( frameId.mod( 64 ) ).mul( 5.588238 ) ) );
      const rz = ( s ) => perspectiveDepthToViewZ( mix( o.z, e.z, s ), cameraNear, cameraFar ).negate(), dz = ( raw ) => perspectiveDepthToViewZ( raw, cameraNear, cameraFar ).negate();
      const h = traceLinear( sceneDepth, o, e, { steps: ssr, parameter: ( i ) => i.add( jit ).add( 0.5 ).div( ssr ).pow( 1.5 ), near: cameraNear, far: cameraFar,
        acceptHit: ( uv, s, raw, last ) => { const zr = rz( s ); return zr.sub( dz( raw ) ).lessThan( max( float( 0.35 ), zr.sub( rz( last ?? s ) ).abs().mul( 1.5 ).add( zr.mul( 0.03 ) ) ) ).and( dz( raw ).lessThan( 3000 ) ); }, refine: true } );
      If( h.hit, () => { const g = min( min( h.uv.x, h.uv.x.oneMinus() ), h.uv.y ), f = smoothstep( 0, 0.12, g ).toVar(); refl.assign( mix( refl, sceneColor.sample( h.uv ).rgb, f ) ); hitT.assign( mix( float( 400 ), rz( h.parameter ).sub( zW ).abs().add( 0.2 ), f ) ); } );
    } );
    // --- sun glitter: Beckmann slope distribution, variance = micro + filtered-out waves
    const H = normalize( V.add( u.sunDir ) ).toVar(), hs = H.xz.div( H.y ).add( S.xy ).toVar(), s2 = S.z.add( u.microVar ).toVar();
    const D = exp( dot( hs, hs ).div( s2 ).negate() ).div( s2.mul( Math.PI ).mul( pow( H.y, 4 ) ) );
    const glit = min( D.mul( F0 + 0.02 ).div( NoV.mul( 4 ) ), 400 ).mul( u.sunColor ).mul( vis ).mul( u.sunDir.y.greaterThan( 0 ).select( 1, 0 ) );
    // --- foam
    const fn = kit.flowSample( ( q ) => kitFoam( q ), xz, U, 1, 1.5 );
    const fz = fn.z.mul( 0.5 ).add( 0.5 ).mul( 0.55 ).add( S.w.mul( 9 ).add( 0.5 ).clamp( 0, 1 ).mul( 0.6 ) );
    const foam = smoothstep( float( 1.02 ).sub( tb.mul( 0.75 ) ), float( 1.25 ).sub( tb.mul( 0.45 ) ), fz ).mul( smoothstep( 0.02, 0.2, tb ) ).mul( smoothstep( 0, 0.03, d ) ).toVar();
    const wet = smoothstep( 0, 0.012, d ).toVar();                                                                                           // contact fade: colour becomes the wet ground, no alpha, no seam
    const col = mix( under, refl, Fr.mul( wet ) ).add( glit.mul( wet ) ).toVar();
    col.assign( mix( col, inLight.mul( 0.8 / Math.PI ), foam.mul( 0.85 ) ) );
    const reactive = clamp( length( S.xy ).mul( 0.9 ).add( foam.mul( 0.2 ) ).add( length( U ).mul( 0.1 ) ).add( 0.06 ), 0, 0.35 );
    return vec4( min( col, 600 ), reactive.oneMinus() );                                                                                    // alpha 1 = normal history, lower = reactive
  } );
  const kitFoam = ( q ) => u.foamTex.sample( q );
  m.outputNode = shade();
  m.mrtNode = mrt( { normal: vec4( packNormalToRGB( nView ), 0 ), velocity } );                                                             // AO weight 0
  return m;
}

export function makeWaterUnder( { kit, body, flow, turb, sky, u } ) { // seen from below; the medium itself is applied in the composite
  const m = new THREE.MeshBasicNodeMaterial(); m.name = 'WaterUnder'; m.transparent = true; m.blending = THREE.NoBlending; m.depthWrite = true; m.side = THREE.BackSide;
  const a = vec3( ...body.a ), deepR = vec3( ...body.deep ), b = float( body.b );
  m.outputNode = Fn( () => {
    const xz = positionWorld.xz, I = positionWorld.sub( cameraPosition ).normalize().toVar(), S = kit.surface( xz, flow( xz ), turb( xz ) ).toVar(), N = normalize( vec3( S.x.negate(), 1, S.y.negate() ) ).toVar();
    const c = max( dot( I, N ), 0.001 ).toVar(), s2 = float( N_W * N_W ).mul( float( 1 ).sub( c.mul( c ) ) ).toVar();                          // sin^2 of the air angle; > 1 means total internal reflection
    const ct = sqrt( max( float( 1 ).sub( s2 ), 0 ) ).toVar(), rs = c.mul( N_W ).sub( ct ).div( c.mul( N_W ).add( ct ) ), rp = c.sub( ct.mul( N_W ) ).div( c.add( ct.mul( N_W ) ) );
    const F = s2.greaterThanEqual( 1 ).select( float( 1 ), rs.mul( rs ).add( rp.mul( rp ) ).mul( 0.5 ) ).toVar();
    const T = refract( I, N.negate(), N_W ).toVar(), uvT = getScreenPosition( cameraViewMatrix.mul( vec4( positionWorld.add( T.mul( 14 ) ), 1 ) ).xyz, cameraProjectionMatrix ).toVar();
    const inside = smoothstep( 0, 0.08, min( min( uvT.x, uvT.x.oneMinus() ), min( uvT.y, uvT.y.oneMinus() ) ) );
    const air = mix( sky( T ), sceneColor.sample( clamp( uvT, 0.001, 0.999 ) ).rgb, inside );
    const deep = deepR.mul( 1.3 / Math.PI ).mul( u.sunColor.mul( max( u.sunDir.y, 0 ) ).add( u.skyAmbient ) );
    return vec4( min( mix( air, deep, F ), 600 ), 0.8 );
  } )();
  return m;
}
```

Hook: `mesh.onBeforeRender = ( r ) => copySceneOnce( r )` on every water mesh.

### 14.4 Mirror pass, reversed Z

Call before `pipeline.render()`, so the camera is not yet jittered. Sample with `y` flipped. The oblique matrix was checked numerically: depth 1 on the plane, 0 at the far corner **[CPU]**. Precompile once with the mirror target bound, because it has no MRT and therefore its own pipelines.

```js
const mirRT = new THREE.RenderTarget( 640, 360, { type: THREE.HalfFloatType } ), mirCam = camera.clone(); mirCam.matrixAutoUpdate = false;   // water, wUnder = the water meshes to hide
export function renderMirror( level ) { const c = mirCam; c.matrixWorld.copy( camera.matrixWorld ); const M = new THREE.Matrix4().set( 1, 0, 0, 0, 0, - 1, 0, 2 * level, 0, 0, 1, 0, 0, 0, 0, 1 ), F = new THREE.Matrix4().makeScale( 1, - 1, 1 ); c.matrixWorld.premultiply( M ).multiply( F );   // mirror the camera, flip its up axis so winding stays right-handed
  c.matrixWorldInverse.copy( c.matrixWorld ).invert(); c.matrixWorldAutoUpdate = false; c.projectionMatrix.copy( camera.projectionMatrix ); const e = c.projectionMatrix.elements, p = new THREE.Plane( new THREE.Vector3( 0, 1, 0 ), - ( level - .02 ) ).applyMatrix4( c.matrixWorldInverse ), C = new THREE.Vector4( p.normal.x, p.normal.y, p.normal.z, p.constant );
  const Q = new THREE.Vector4( ( Math.sign( C.x ) + e[ 8 ] ) / e[ 0 ], ( Math.sign( C.y ) + e[ 9 ] ) / e[ 5 ], - 1, 1 / c.far ), k = 1 / C.dot( Q ); e[ 2 ] = e[ 3 ] - k * C.x; e[ 6 ] = e[ 7 ] - k * C.y; e[ 10 ] = e[ 11 ] - k * C.z; e[ 14 ] = e[ 15 ] - k * C.w; c.projectionMatrixInverse.copy( c.projectionMatrix ).invert();
  water.visible = false; wUnder.visible = false; const t = renderer.getRenderTarget(), mr = renderer.getMRT(); renderer.setMRT( null ); renderer.setRenderTarget( mirRT ); renderer.render( scene, c ); renderer.setRenderTarget( t ); renderer.setMRT( mr ); water.visible = true; wUnder.visible = true; }
```

### 14.5 TAAU patch

Copy `examples/jsm/tsl/display/TAAUNode.js` (MIT), import `max` from `three/tsl`, change two lines:

```js
const reactive = centerColor.a.oneMinus().saturate().toConst();   // beauty alpha: 1 = normal, lower = animated surface
const lock = canLock.select( thinFeature, float( 0 ) ).mul( reactive.mul( 8 ).saturate().oneMinus() );
// ...
currentWeight.assign( hasValidHistory.select( max( currentWeight.add( motionFactor ), reactive ).saturate(), 1 ) );
```

and make the composite before it return `vec4( colour, tColor.a )`.

### 14.6 `player/swim.js`

In `Body.sub()` call `swim.sub_( h, wish, gait, look, up, down )` instead of the ground step while the feet are more than 5 cm under water, and remove the `maxWade` floor in `World.support()`. `swim.events` feeds audio, ripples and particles.

```js
// swim.js - water for body.js (report 04). One force model from ankle to 9 m deep, so there is no mode switch to feel.
// Feet are body.p, eye = p.y + 1.68 (standing) and stays continuous. All units SI.
const sat = ( t ) => t < 0 ? 0 : t > 1 ? 1 : t, ss = ( a, b, t ) => { t = sat( ( t - a ) / ( b - a ) ); return t * t * ( 3 - 2 * t ); }, mix = ( a, b, t ) => a + ( b - a ) * t;
export const SWIM = { eye: 1.68, height: 1.78, density: 0.94, lift: 1.07, quad: 1.0, lin: 1.75, kick: 1.9, push: 80, cruise: 0.62, brisk: 0.95, under: 0.80, stroke: 2.1, glide: 0.38 };
// Walking speed limit from drag: v = sqrt( F / (0.5 rho Cd A) ), blended with the dry speed. A = immersed frontal area.
export const wadeArea = ( d ) => d <= 0 ? 0 : 0.24 * Math.min( d, 0.5 ) + ( d > 0.5 ? 0.295 * Math.min( d - 0.5, 0.45 ) : 0 ) + ( d > 0.95 ? 0.38 * ( d - 0.95 ) : 0 );
export function wadeSpeed( v0, d ) { if ( d < 0.01 ) return v0; const vd = Math.sqrt( ( v0 > 2.4 ? 2.6 : 1 ) * SWIM.push / ( 500 * wadeArea( d ) ) ); return ( v0 ** - 4 + vd ** - 4 ) ** - 0.25; }
export class Swim {
  constructor( body, world ) { Object.assign( this, { body, world, phase: 0, sigma: 0, sub: 0, depth: 0, eyeOver: 9, air: 0, dive: 0, mantle: null, events: [], wasUnder: false, wasIn: false, vx: 0, vz: 0 } ); }
  // Call from Body.sub() INSTEAD of the ground step whenever sub > 0.05. wish = world-space xz 0..1, look = unit view vector.
  sub_( h, wish, gait, look, up, down ) {
    const b = this.body, p = b.p, W = this.world, lvl = W.waterY( p.x, p.z ), g = W.support( p.x, p.z, p.y + 0.42 ), S = SWIM;
    if ( this.mantle ) return this.stepMantle( h );
    this.depth = lvl - g.y; this.sub = lvl - p.y; const f = sat( this.sub / S.height ), eye = p.y + S.eye - lvl; this.eyeOver = eye;
    const sigma = this.sigma = ss( 1.15, 1.5, this.sub ) * ss( 1.25, 1.55, this.depth ), wl = Math.min( 1, Math.hypot( wish.x, wish.z ) ), under = eye < - 0.05;
    // --- dive intent: look down and swim forward, or hold crouch
    const want = sigma > 0.6 && ( down || ( wl > 0.3 && look.y < ( under ? - 0.12 : - 0.5 ) ) ); this.dive += ( ( want ? 1 : 0 ) - this.dive ) * ( 1 - Math.exp( - h / 0.25 ) );
    // --- horizontal: wade speed near the ground, stroke-pulsed swim speed when afloat
    const T = S.stroke * ( gait > 2.4 ? 0.72 : 1 ); if ( wl > 0.05 && sigma > 0.3 ) { const a = this.phase; this.phase = ( this.phase + h / T ) % 1; if ( this.phase < a ) this.events.push( { type: 'stroke', power: wl } ); }
    const pulse = 1 + S.glide * ( Math.exp( - 3.2 * this.phase ) * 1.9 - 0.57 );                                   // mean 1, peak right after the kick
    const vSwim = ( gait > 2.4 ? S.brisk : S.cruise ) * pulse * mix( 1, S.under / S.cruise, this.dive ), vWade = wadeSpeed( gait, Math.min( this.depth, this.sub ) );
    const sp = mix( vWade, vSwim, sigma ) * wl, U = W.flow ? W.flow( p.x, p.z ) : { x: 0, z: 0 }, dV = Math.hypot( U.x, U.z ) * Math.max( this.depth, 0 ), drift = Math.max( sigma, 0.55 * sat( ( dV - 0.35 ) / 0.9 ) );   // wading: tugged above 0.35 m2/s
    const hz = Math.sqrt( Math.max( 0, 1 - look.y * look.y * this.dive ) ), w = mix( 6, 1.9, sigma ), k = 1 - Math.exp( - w * h );
    b.v.x += ( wish.x / Math.max( wl, 1e-6 ) * sp * hz + U.x * drift - b.v.x ) * k; b.v.z += ( wish.z / Math.max( wl, 1e-6 ) * sp * hz + U.z * drift - b.v.z ) * k; p.x += b.v.x * h; p.z += b.v.z * h;
    // --- vertical: gravity, buoyancy with lungs that shrink with depth, quadratic drag, a kick that brings you up
    const G = 9.81, boyle = 1 - 0.075 * ( 1 - 1 / ( 1 + Math.max( 0, - eye ) / 10.2 ) ), B = G * S.lift * boyle * Math.min( 1, f / S.density ), v = b.vy;
    let a = - G + B - S.quad * f * v * Math.abs( v ) - S.lin * f * v * ( Math.abs( v ) < 1.2 ? 1 : 0.3 );
    if ( eye < 0.05 && v > - 1.2 && this.dive < 0.4 ) a += S.kick * Math.min( 1, ( 0.05 - eye ) / 0.35 ) * ( 1 - this.dive );
    if ( this.dive > 0.05 ) a += this.dive * ( ( wl * look.y * S.under * pulse + ( down ? - 0.6 : 0 ) - v ) * 2.6 - ( B - G ) );
    if ( up && sigma > 0.5 ) a += ( 0.9 - v ) * 2.6 * ( eye < 0 ? 1 : 0 );
    if ( under ) { this.air += h; if ( this.air > 40 ) a += 0.5 * ss( 40, 60, this.air ); } else this.air = 0;      // never a death timer, only a gentle rise
    b.vy += a * h; p.y += b.vy * h; b.grounded = false;
    if ( p.y <= g.y ) { p.y = g.y; if ( b.vy < 0 ) b.vy = 0; b.grounded = true; }                                    // toes on the bed again: this IS the way out over a bank
    // --- events for camera, audio, particles
    const inW = this.sub > 0.05; if ( inW && ! this.wasIn ) this.events.push( { type: 'enter', speed: - v } ); if ( under !== this.wasUnder && Math.abs( eye ) > 0.03 ) { this.events.push( { type: under ? 'submerge' : 'surface', speed: Math.abs( b.vy ) } ); this.wasUnder = under; } this.wasIn = inW;
    // --- climb onto docks, slabs, steep banks: 12 to 95 cm above the water, pushing towards it
    if ( wl > 0.3 && this.sub > 0.7 && eye > - 0.25 ) { const dx = wish.x / wl, dz = wish.z / wl, t = W.support( p.x + dx * 0.62, p.z + dz * 0.62, lvl + 1.0 ), up_ = t.y - lvl; if ( up_ > 0.12 && up_ < 0.95 && t.y - p.y > 0.45 && t.ny > 0.7 ) { this.mantle = { t: 0, T: 1.05 + 0.6 * up_, x0: p.x, y0: p.y, z0: p.z, x1: p.x + dx * 0.72, y1: t.y, z1: p.z + dz * 0.72 }; this.events.push( { type: 'climb', height: up_ } ); } }
  }
  stepMantle( h ) { const m = this.mantle, b = this.body; m.t += h / m.T; const t = sat( m.t ), uy = 0.62 * ss( 0, 0.45, t ) + 0.38 * ss( 0.4, 1, t ), ux = ss( 0.3, 1, t );   // press up first, then the knee comes over
    b.p.x = mix( m.x0, m.x1, ux ); b.p.y = mix( m.y0, m.y1, uy ); b.p.z = mix( m.z0, m.z1, ux ); b.v.x = b.v.z = b.vy = 0; if ( t >= 1 ) { this.mantle = null; b.grounded = true; this.events.push( { type: 'out' } ); } }
}
```

### 14.7 `water/TouchMap.js` and `water/LensWater.js`

```js
// What bodies leave behind: R wetness, G stirred mud, B foam, A pressed plants. Toroidal like RippleField, stepped at 20 Hz.
import * as THREE from 'three/webgpu';
import { Fn, Loop, uniform, uniformArray, instanceIndex, vec2, vec4, ivec2, uvec2, int, exp, clamp, max, smoothstep, length, textureLoad, textureStore, texture } from 'three/tsl';
export class TouchMap {
  constructor( { N = 512, dx = 1 / 32, flowAt, maxEvents = 8 } ) {
    this.N = N; this.dx = dx; this.acc = 0; this.queue = []; this.dry = uniform( 60 ); this.step = 1 / 20; this.flip = false;
    this.origin = uniform( new THREE.Vector2(), 'ivec2' ); this.prev = uniform( new THREE.Vector2( 1e6, 1e6 ), 'ivec2' ); this.count = uniform( 0, 'int' );
    this.ev = uniformArray( Array.from( { length: maxEvents * 3 }, () => new THREE.Vector4() ) );   // [x, z, halfLen, halfWid] [cos, sin, 0, 0] [wet, mud, foam, press]
    const mk = ( n ) => { const t = new THREE.StorageTexture( N, N ); t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.name = n; return t; }; this.A = mk( 'Touch A' ); this.B = mk( 'Touch B' );
    const kernel = ( src, dst ) => Fn( () => {
      const m = ivec2( N - 1 ), c = ivec2( int( instanceIndex ).bitAnd( N - 1 ), int( instanceIndex ).shiftRight( Math.log2( N ) ) ).toVar(), w = this.origin.add( c.sub( this.origin ).bitAnd( m ) ).toVar(), q = w.sub( this.prev );
      const out = q.x.lessThan( 0 ).or( q.y.lessThan( 0 ) ).or( q.x.greaterThanEqual( N ) ).or( q.y.greaterThanEqual( N ) ), p = vec2( w ).add( 0.5 ).mul( dx ).toVar();
      const back = ivec2( flowAt( p ).mul( - this.step / dx ).add( vec2( 0.5 ) ).floor() ), adv = textureLoad( src, c.add( back ).bitAnd( m ) ), here = textureLoad( src, c );   // mud and foam ride the current
      const n4 = textureLoad( src, c.add( ivec2( 1, 0 ) ).bitAnd( m ) ).y.add( textureLoad( src, c.add( ivec2( - 1, 0 ) ).bitAnd( m ) ).y ).add( textureLoad( src, c.add( ivec2( 0, 1 ) ).bitAnd( m ) ).y ).add( textureLoad( src, c.add( ivec2( 0, - 1 ) ).bitAnd( m ) ).y ).mul( 0.25 );
      const v = vec4( here.x.sub( this.dry.reciprocal().mul( this.step ) ), adv.y.mul( 0.9 ).add( n4.mul( 0.1 ) ).mul( exp( - this.step / 9 ) ), adv.z.mul( exp( - this.step / 2.5 ) ), here.w.mul( exp( - this.step / 1.6 ) ) ).max( 0 ).toVar();
      v.assign( out.select( vec4( 0 ), v ) );
      Loop( this.count, ( { i } ) => { const a = this.ev.element( i.mul( 3 ) ), r = this.ev.element( i.mul( 3 ).add( 1 ) ), g = this.ev.element( i.mul( 3 ).add( 2 ) ), d = p.sub( a.xy ).toVar(), e = vec2( d.x.mul( r.x ).add( d.y.mul( r.y ) ).div( a.z ), d.y.mul( r.x ).sub( d.x.mul( r.y ) ).div( a.w ) );
        v.assign( max( v, g.mul( smoothstep( 1.15, 0.75, length( e ) ) ) ) ); } );
      textureStore( dst, uvec2( c ), v ).toWriteOnly();
    } )().compute( N * N, [ 64 ] );
    this.ab = kernel( this.A, this.B ); this.ba = kernel( this.B, this.A ); this.tex = texture( this.A ); this.tex.mergeable = false;
  }
  stamp( x, z, yaw, halfLen, halfWid, wet, mud, foam, press ) { this.queue.push( [ x, z, halfLen, halfWid, Math.cos( yaw ), Math.sin( yaw ), wet, mud, foam, press ] ); }
  sample( xz ) { return this.tex.sample( xz.div( this.N * this.dx ) ); }
  update( renderer, dt, camX, camZ ) { this.acc += dt; if ( this.acc < this.step * 2 ) return; this.acc %= this.step * 2;
    this.prev.value.copy( this.ready ? this.origin.value : { x: 1e6, y: 1e6 } ); this.ready = true; this.origin.value.set( Math.floor( camX / this.dx ) - this.N / 2, Math.floor( camZ / this.dx ) - this.N / 2 );
    const n = Math.min( this.queue.length, this.ev.array.length / 3 ); for ( let i = 0; i < n; i ++ ) { const e = this.queue[ i ]; this.ev.array[ i * 3 ].set( e[ 0 ], e[ 1 ], e[ 2 ], e[ 3 ] ); this.ev.array[ i * 3 + 1 ].set( e[ 4 ], e[ 5 ], 0, 0 ); this.ev.array[ i * 3 + 2 ].set( e[ 6 ], e[ 7 ], e[ 8 ], e[ 9 ] ); } this.queue.splice( 0, n ); this.count.value = n;
    renderer.compute( this.ab ); this.count.value = 0; this.prev.value.copy( this.origin.value ); renderer.compute( this.ba );   // two half steps: readers always see A
  }
}
```

```js
// Water on the action-camera lens: a sheet that runs off in under a second, then a few soft beads that dry one by one.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, uniform, uniformArray, vec2, vec3, float, length, max, smoothstep, sin } from 'three/tsl';
export class LensWater {
  constructor( n = 14 ) { this.n = n; this.sheet = uniform( 0 ); this.t = uniform( 0 ); this.on = uniform( 0 ); this.beads = uniformArray( Array.from( { length: n }, () => new THREE.Vector4( 0, 0, 0.001, 0 ) ) ); this.s = this.beads.array.map( () => ( { vy: 0, life: 0, max: 1, r: 0 } ) ); }
  surface( depth = 1 ) { this.sheet.value = Math.min( 1, 0.6 + depth ); this.beads.array.forEach( ( b, i ) => { const big = i < 4, a = Math.random() * 6.283, q = 0.28 + 0.24 * Math.sqrt( Math.random() ); b.set( 0.5 + Math.cos( a ) * q, 0.5 + Math.sin( a ) * q * 0.95, 0, 0 ); this.s[ i ] = { vy: 0, life: 0, max: 2.2 + Math.random() * 5.5, r: big ? 0.045 + Math.random() * 0.035 : 0.014 + Math.random() * 0.014, slide: big && Math.random() < 0.6 }; } ); }
  splash( k ) { const i = ( Math.random() * this.n ) | 0; if ( Math.random() < k ) { this.beads.array[ i ].set( Math.random(), 0.55 + Math.random() * 0.45, 0, 0 ); this.s[ i ] = { vy: 0, life: 0, max: 1.5 + Math.random() * 2.5, r: 0.012 + Math.random() * 0.012, slide: false }; } }
  update( dt ) { this.t.value += dt; this.sheet.value *= Math.exp( - dt / 0.28 ); let any = this.sheet.value > 0.01;
    this.beads.array.forEach( ( b, i ) => { const s = this.s[ i ]; s.life += dt; const k = s.life / s.max; if ( k >= 1 || s.r === 0 ) { b.w = 0; return; } any = true; if ( s.slide && s.life > 0.5 ) s.vy = Math.min( s.vy + dt * 0.35, 0.16 ) * ( 0.75 + 0.25 * Math.sin( s.life * 9 + i ) ); b.y += s.vy * dt; b.z = s.r * ( 1 - 0.35 * k ); b.w = Math.min( 1, s.life * 6 ) * ( 1 - k * k * k ); } ); this.on.value = any ? 1 : 0; }
  offset( uv, aspect ) { return Fn( () => { const o = vec3( 0 ).toVar();                                          // xy = uv offset (never folds: slope < 1), z = how much blurred image to mix in
    If( this.on.greaterThan( 0.5 ), () => {
      const f = vec2( sin( uv.x.mul( 23 ).add( sin( uv.y.mul( 7 ).sub( this.t.mul( 9 ) ) ) ) ), sin( uv.y.mul( 9 ).sub( this.t.mul( 14 ) ).add( uv.x.mul( 11 ) ) ) );
      o.xy.addAssign( f.mul( this.sheet ).mul( smoothstep( 0, 0.5, uv.y.add( this.sheet ).sub( 0.35 ) ) ).mul( 0.018 ) );
      Loop( this.n, ( { i } ) => { const b = this.beads.element( i ), d = uv.sub( b.xy ).mul( vec2( aspect, 0.86 ) ).div( max( b.z, 1e-4 ) ).toVar(), r = length( d ).toVar();
        If( r.lessThan( 1 ).and( b.w.greaterThan( 0.01 ) ), () => { const k = float( 1 ).sub( r.mul( r ) ), e = k.mul( k ).mul( b.w ).toVar(); o.xy.subAssign( d.mul( b.z ).mul( e ).mul( 0.45 ) ); o.z.assign( max( o.z, e ) ); } ); } );
    } ); return o; } )(); }
}
```

### 14.8 `water/ribbon.js`

```js
// Ribbon builder: world-space mesh, 7 verts across, adaptive step along, edges buried under the bank.
export function buildRibbon( L, { across = [ - 1, - .72, - .36, 0, .36, .72, 1 ], ground, limit = ( hw ) => 2.2 * hw + 4, bury = .35, speedAt, turbAt } ) {   // L: [x, z, waterY, halfWidth] about every 2..4 m
  const P = [], F = [], T = [], I = [], n = L.length, m = across.length; let s = 0, dry = 0;
  for ( let i = 0; i < n; i ++ ) { const a = L[ Math.max( 0, i - 1 ) ], b = L[ Math.min( n - 1, i + 1 ) ], c = L[ i ], l = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ) || 1, tx = ( b[ 0 ] - a[ 0 ] ) / l, tz = ( b[ 1 ] - a[ 1 ] ) / l; if ( i ) s += Math.hypot( c[ 0 ] - L[ i - 1 ][ 0 ], c[ 1 ] - L[ i - 1 ][ 1 ] );
    const a0 = Math.atan2( c[ 1 ] - a[ 1 ], c[ 0 ] - a[ 0 ] ), a1 = Math.atan2( b[ 1 ] - c[ 1 ], b[ 0 ] - c[ 0 ] ); let k = i && i < n - 1 ? Math.atan2( Math.sin( a1 - a0 ), Math.cos( a1 - a0 ) ) / ( l / 2 ) : 0;
    const side = ( q ) => { const lim = Math.min( limit( c[ 3 ] ), Math.sign( k ) === q ? .9 / Math.max( Math.abs( k ), 1e-3 ) : 1e9 ); for ( let d = .25; d < lim; d += .25 ) if ( ground( c[ 0 ] - tz * d * q, c[ 1 ] + tx * d * q ) > c[ 2 ] + .04 ) return d + bury; dry ++; return lim; };   // walk out until the bank is found
    const ML = side( - 1 ), MR = side( 1 ), slope = ( a[ 2 ] - b[ 2 ] ) / l, U = speedAt( s, slope, c[ 3 ] );      // never wider than the bend radius: no folded triangles
    for ( const t of across ) { const d = t * ( t < 0 ? ML : MR ), e = Math.abs( d ) / c[ 3 ], prof = Math.max( 0, 1 - e * e ) ** .5;                                       // faster in the middle, still at the edge
      P.push( c[ 0 ] - tz * d, c[ 2 ] - .02 * Math.max( 0, e - 1 ), c[ 1 ] + tx * d ); F.push( tx * U * prof, tz * U * prof ); T.push( turbAt( s, slope, k, t ) ); }
    if ( i ) for ( let j = 0; j < m - 1; j ++ ) { const o = i * m + j, p = o - m; I.push( p, p + 1, o, o, p + 1, o + 1 ); } }
  return { position: new Float32Array( P ), flow: new Float32Array( F ), turb: new Float32Array( T ), index: new Uint32Array( I ), length: s, openEdges: dry };   // openEdges > 0: the terrain needs a levee there, or the reach becomes a cascade
}
```

### 14.9 Ground film and the underwater composite

```js
// filmH( xz ) = metres of water above the smooth ground (the film texture). micro = ground height detail in metres. wt.slope = wave texture. Ng = ground normal.
export const film = ( { xz, U, micro, V, Ng } ) => { // Tier F: water thinner than 6 cm, drawn by the ground material itself
  const d = filmH( xz ).sub( micro ).toVar(), wet = max( smoothstep( - .022, - .002, d ), touch.sample( xz ).x ).clamp( 0, 1 ).toVar(), cover = smoothstep( 0, .004, d ).toVar(), spd = length( U );
  const s = kit.flowSample( ( uv ) => wt.slope.sample( uv ), xz, U, .5, .8 ).xy.mul( spd.mul( 1.1 ).min( .5 ) ).toVar();
  const along = dot( xz, U.div( spd.max( 1e-3 ) ) ), across = dot( xz, vec2( U.y.negate(), U.x ).div( spd.max( 1e-3 ) ) ), ph = fract( along.sub( time.mul( spd.mul( 1.5 ) ) ).div( .34 ).add( wt.slope.sample( xz.div( 4 ) ).z.mul( 9 ) ).add( sin( across.mul( 9 ) ).mul( .12 ) ) );
  s.addAssign( U.div( spd.max( 1e-3 ) ).mul( smoothstep( .86, 1, ph ).mul( .32 ).sub( ph.mul( .05 ) ) ).mul( smoothstep( .15, .4, spd ) ) );   // roll waves: steep fronts, long backs
  s.addAssign( ripples.sample( xz ).zw.mul( u.rippleGain ) );
  const N = normalize( mix( Ng, vec3( s.x.negate(), 1, s.y.negate() ), cover ) ).toVar(), NoV = max( dot( N, V ), .02 ), F = float( .02 ).add( pow( NoV.oneMinus(), 5 ).mul( .98 ) );
  const R = V.negate().add( N.mul( NoV.mul( 2 ) ) ).toVar(), H = normalize( V.add( u.sunDir ) ), nh = max( dot( N, H ), 1e-3 ), s2 = .0035, D = exp( nh.mul( nh ).oneMinus().div( nh.mul( nh ).mul( s2 ) ).negate() ).div( float( Math.PI * s2 ).mul( pow( nh, 4 ) ) );
  return { wet, cover, N, spec: sky( vec3( R.x, abs( R.y ), R.z ) ).mul( F ).add( D.mul( .02 ).div( NoV.mul( 4 ) ).min( 300 ).mul( u.sunColor ).mul( sunVis( positionWorld ) ) ).mul( cover.mul( .9 ).add( wet.mul( .1 ) ) ) }; };
```

```js
// LA, LB, LD = body.a, body.b, body.deep of the water the eye is in. uLv = its level. uUW = 1 while the eye is within 0.3 m of it or below.
// tC, tD = scene colour and depth, cw = camera world matrix, pi = inverse projection, cp = camera position, W / H = 16 / 9.
const comp = Fn( () => {
  const raw = tD.sample( screenUV ).r, ray = cw.mul( vec4( getViewPosition( screenUV, max( raw, 1e-6 ), pi ), 1 ) ).xyz.sub( cp ).toVar(), dist = length( ray ).toVar(), dir = ray.div( dist ).toVar();
  const lw = lens.offset( screenUV, W / H ).toVar(); const col = tC.sample( clamp( screenUV.add( lw.xy ), .001, .999 ) ).rgb.toVar(); { const b = float( .012 ), q = clamp( screenUV.add( lw.xy ), .02, .98 ); const bl = tC.sample( q.add( vec2( b, 0 ) ) ).rgb.add( tC.sample( q.sub( vec2( b, 0 ) ) ).rgb ).add( tC.sample( q.add( vec2( 0, b ) ) ).rgb ).add( tC.sample( q.sub( vec2( 0, b ) ) ).rgb ).mul( .25 ); col.assign( mix( col, bl, lw.z.mul( .8 ) ) ); }
  // lens plane 0.12 m ahead: which side of the surface is this pixel on?
  const lp = cp.add( dir.mul( float( .12 ).div( max( dot( dir, cw.mul( vec4( 0, 0, - 1, 0 ) ).xyz ), .2 ) ) ) ).toVar(), wl = uLv.add( wt.slope.sample( lp.xz.sub( vec2( .31, .12 ).mul( time ) ).div( 4 ) ).z.mul( u.wind ).mul( .6 ) ), s = lp.y.sub( wl ).toVar();
  const inW = smoothstep( .0008, - .0008, s ).mul( uUW ).toVar();
  const ext = LA.add( LB.mul( .35 ) ), depthCam = max( uLv.sub( cp.y ), 0 ), Lp = min( dist, 60 );
  const I0 = u.sunColor.mul( u.sunDir.y ).add( u.skyAmbient ), Kd = ext.mul( 1.1 );
  const kk = ext.add( Kd.mul( dir.y.negate() ) ).max( .02 ), ins = LD.mul( ext ).mul( 2.2 / Math.PI ).mul( 2 ).mul( I0 ).mul( exp( Kd.mul( depthCam ).negate() ) ).mul( float( 1 ).sub( exp( kk.mul( Lp ).negate() ) ) ).div( kk );   // light falls off with depth along the ray
  const uw = col.mul( exp( ext.mul( Lp ).negate() ) ).add( ins );
  const men = exp( pow( s.sub( .0025 ).div( .0032 ), 2 ).negate() ).mul( uUW );                         // 2.7 mm capillary meniscus at 0.12 m
  return vec4( mix( mix( col, uw, inW ), uw.mul( .35 ).add( vec3( .02 ) ), men.mul( .8 ) ), tC.sample( screenUV ).a );
} )();
```

---

## 15. Risks and open points

1. **Shared budget.** 2.1 to 2.4 ms with water filling half the screen, measured without real vegetation. Mirror cost with real trees is a guess.
2. **`lit` must pass alpha through**, or the TAAU patch does nothing and nobody will notice why the water looks soft.
3. **Material variants.** The mirror pass has no MRT, so every material in it compiles a second pipeline. Warm it up behind the loading screen.
4. **Terrain needs changes:** P14 spit at Elder Mirror, ford riffles at crossings, notches for 8 brooks, flatter Outflow, the 1:1 rerun of levels after edits.
5. **Rig conflict:** report 04 clamps depth at 1.25 m and slows by a different curve. Replace both, or there will be a step at chest depth.
6. **Water that hides the way.** 100 m of calf-deep walking at Drowned Ferns takes 75 s. Lovely once. Add a dry log line beside it.
7. Beads and split lens can annoy in background footage. Ship "clean lens".
8. Not tested: god rays through caustics, falls, mist, standing waves, fish, `hydro` textures, film on real scanned ground, a full swim in the real scene.
9. Jarrett's roughness formula, the 80 N push, the audio cutoffs and all a440 values except the lake range are from memory or taste.

## 16. Sources

- three 0.188.0: `WaterMesh.js`, `Water2Mesh.js`, `SSRNode.js`, `TAAUNode.js`, `traceLinear.js`, `Reprojection.js`, `ViewportTextureNode.js`, `ReflectorNode.js`, `VelocityNode.js`, `MRTNode.js`, `WebGPUBackend.js`, `GPUTimer.js`
- Vlachos, Water Flow in Portal 2: https://www.advances.realtimerendering.com/s2010/Vlachos-Waterflow(SIGGRAPH%202010%20Advanced%20RealTime%20Rendering%20Course).pdf
- Catlike Coding, Texture Distortion: https://catlikecoding.com/unity/tutorials/flow/texture-distortion/
- Pope and Fry 1997 data: https://omlc.org/spectra/water/data/pope97.txt
- Forsstrom et al. 2015, 18 lakes in Finnish Lapland, a440: https://researchportal.helsinki.fi/en/publications/dissolved-organic-matter-concentration-optical-parameters-and-att/
- FSR2 reactive mask: https://github.com/GPUOpen-Effects/FidelityFX-FSR2
- Lagarde, wet surfaces: https://seblagarde.wordpress.com/2013/04/14/water-drop-3b-physically-based-wet-surfaces/
- Genin, screen space planar reflections (0.3 to 0.4 ms at quarter resolution on consoles, a possible third way): https://remi-genin.github.io/posts/screen-space-planar-reflections-in-ghost-recon-wildlands
- Wallace, caustics: https://medium.com/@evanwallace/rendering-realtime-caustics-in-webgl-2a99a29a0b2c
- Chentanez and Mueller, height field water (damping region, clamping): https://matthias-research.github.io/pages/publications/hfFluid.pdf
- three compute water example: https://github.com/mrdoob/three.js/blob/r180/examples/webgpu_compute_water.html
- Planet Coaster 2 split-shot waterline: https://gamedeveloper.com/programming/deep-dive-crafting-detailed-and-dynamic-water-in-planet-coaster-2
- Crest underwater and meniscus: https://crest.readthedocs.io/en/4.23.0/user/underwater.html
- Snell's window: https://www.wikipedia.org/wiki/Snell%27s_window
- Cox and Munk slopes: https://oceanopticsbook.info/view/surfaces/cox-munk-sea-surface-slope-statistics
- Human buoyancy, Donoghue 1977: https://pubmed.ncbi.nlm.nih.gov/617991/
- Walking in water: https://pmc.ncbi.nlm.nih.gov/articles/PMC4723164 , Barela 2006 https://repositorio.usp.br/item/001593892
- Breaststroke speed variation: https://pubmed.ncbi.nlm.nih.gov/522640
- Stability in flowing water: https://hess.copernicus.org/articles/21/515/2017/hess-21-515-2017.html
- Pools and riffles: https://www.fs.usda.gov/rm/pubs/rmrs_gtr323.pdf
- Hearing under water: https://researchconnect.buffalo.edu/en/publications/modeling-the-utility-of-binaural-cues-for-underwater-sound-locali/

Several web facts (Lapland a440, breaststroke variation, flood stability, riffle spacing, underwater hearing, Donoghue percentages) come from search summaries of these pages, not from reading the full papers.
