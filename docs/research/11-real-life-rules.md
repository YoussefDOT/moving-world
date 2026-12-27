# 11 - Real-life rules: no edge, no walls, no traps, a body

Date 2026-12-26. Extends `04-camera-movement.md` (walking and camera) and `03-terrain-world.md` (map). Water, wading and swimming belong to the water report: only hand-off points are given here.

Tags:
- **[V]** I opened the source page or read the installed three 0.188 source.
- **[S]** seen only in a search-result excerpt, page not opened. Weaker.
- **[M]** measured: I ran it in Node on this Mac against the real height function in `03-terrain-world.proto.mjs`.
- **[I]** inferred or chosen by me. Tune by eye.

Nothing here has been seen on a GPU. The movement, wrap and trap numbers are measured on the bare terrain plus test props, without the real plants.

---

## 1. Decisions

1. **The world has no edge.** It is a seamless loop: 4096 m, walk out on one side and you come home from the other. The 1,096 m band around the hand-made 3 x 3 km becomes real, walkable back country. A lap takes 40 minutes at 1.70 m/s.
2. **Nothing solid is drawn past 2,040 m.** That is half the loop, so no landmark can ever be seen twice. At 2,048 m: 0 % of 4,000 test points saw a landmark twice. At 2,400 m: 17 %. At 3,400 m: 74 % **[M]**. Beyond that sits a camera-attached far vista.
3. **Delete the invisible wall in report 03 section 4.8** (speed cut to 30 % past 1,440 m) and the "38 degree slope limit does most of the work" idea. They are exactly what the user forbade.
4. **Slopes never become walls.** Walk, then scramble on hands and boot edges, then slip back. Report 04's 50 degree wall is replaced by a scramble limit per ground type (45 to 58 degrees).
5. **Ground and props are two kinds of data only:** *floors* you can stand on and *walls* that push you. Boulders are floors with steep sides, so you climb them or slide round them, and never stick.
6. **Auto-climb up to 1.30 m** by walking into it, up to 2.0 m if you keep pushing 0.9 s. No key, no prompt.
7. **Falls hurt nobody.** Knees bend up to 3 m, a crouch to 5 m, above that you end up lying in the grass looking at the sky, then stand up. No black screen.
8. **Trap-proof by construction:** an offline pass removes every pit the walker cannot climb out of. The current map has 5,621 trapped 2 m cells (2.2 ha, nearly all in the high rock). Seven local smoothing passes bring that to **0** **[M]**.
9. **You have a shadow.** A 13-capsule walking hiker with a day pack, drawn only for the shadow and water-reflection cameras. It costs 1 to 2 microseconds of CPU **[M]**. Must-have.
10. **No hands. Boots when you look down**, but only if they look as good as the ground.
11. **Collision cost: 0.8 microseconds per step** with 40,000 trees, 6,000 boulders, 8,000 bushes, a tower, a house and a mine **[M]**. The budget was 300.

---

## 2. No world edge

### 2.1 The three options

| | (a) Loop, 4096 m | (b) Endless generated land outside | (c) Natural soft barriers |
|---|---|---|---|
| Breaks "nothing I expect should not happen"? | No | No | **Yes.** A sea you may not swim, a cliff you may not climb, or a slow-down is still a wall |
| Quality out there | Same as inside: one fixed map, baked once | Lower. No solved rivers, paths, sightlines or story. 1.16 us per height sample (report 03) is 0.3 s per 512 m tile at 1 m, on top of plants, water and maps, forever | Same as inside |
| Can you get lost and still get home? | Yes. Any direction leads back | You can walk away from everything for ever. Needs a "go home" button | You cannot get lost, you hit the frame |
| Extra work | Seam in the height map, `wrap()` in every system, 1,096 m of simple back country | Streaming, unbounded coordinates, save of generated land, second art pass | None |
| Extra run time | About zero | Worker + upload hitches | None |
| Main weakness | Same landmark twice if drawn too far. Compass logic is odd | Boring land, precision, hitches | The user said no |

**Recommendation: (a).** Keep the *shape* of (c), ridges and passes, but as relief you can cross. Add a pinch of (b): the lap counter seeds small things (birds, clouds, flowers, which cairn has a new stone), so lap two is not a replay.

Why it feels right: people do not hold a straight line. Without sun or landmarks they walk in circles, blindfolded in circles under 20 m across **[S, Souman 2009]**. Coming home after a long walk is what real walks do. Physics simulations use the same trick and the same limit: the cut-off must stay under half the box, or two images of one thing fall inside it **[V, GROMACS manual]**.

### 2.2 What a walker would notice, judged

| Effect | Noticeable? | What to do |
|---|---|---|
| The same mountain north and south at once | **Yes, instantly.** The one real danger | Hard rule: solid things end at 2,040 m |
| A mountain dissolving at 1.65 to 2.04 km | Hardly. 390 m of walking is 230 s. Slow changes go unseen: about 15 % of observers spot a gradual change **[S, Simons 2000 line of work]** | Fade by haze first, see 2.6 |
| Far ranges that never get closer | No. A range 30 km off grows 15 % over a 4 km walk | Tiny periodic parallax, 2.6 |
| Arriving at the start from the wrong side after 40 min | Yes, and it is a gift. "The path led me home" | Lean on it: the back side of every ridge looks different, so the known valley appears as a reveal |
| Sun always at azimuth 290 while you walked "round the world" | Only by someone doing geometry | Nothing |
| Walking straight for 4 km without meeting a cliff | 15 of 72 headings manage it. The other 57 meet a steep face at 1.0 to 4.0 km, median 2.3 km **[M]** | Real life too, but every ridge needs a pass you can see. Test T7 |

### 2.3 The maths

```
L = 4096, H = L/2
wrap(v)    = v - L * floor(v/L + 0.5)          result in [-H, H)
near(p, c) = c + wrap(p - c)                    the image of p closest to c, per axis
dist(a, b) = hypot(wrap(ax-bx), wrap(az-bz))    the only distance function allowed in the project
idx(i, n)  = ((i mod n) + n) mod n              every grid lookup. With n = 2^k: i & (n-1)
```

**Height map.** Report 03 already stores 4096 texels at integer metres -2048..2047. That *is* the periodic layout: texel 4096 would be texel 0. Use `RepeatWrapping` on height, normal, control, field and horizon, keep `uv = (p + 2048.5) / 4096`, and wrap indices in the CPU bilinear sampler. No other change.

**Making the authored land periodic.** As it stands the two sides do not meet: west and east differ by 27.6 m on average (59 m worst), north and south by 15.0 m (40.5 m worst) **[M]**. Do these in order, inside the bake:

1. *Noise:* give each octave a whole number of cells per lap. `n_i = round(L f_i)`, `f_i' = n_i / L`, and hash `idx(ix, n_i), idx(iz, n_i)`. Constant offsets are fine. The frequency shift is under 1 % above 50 cells and under 10 % for the 780 m octave (5 cells).
2. *Erosion filter:* 1/(150 x 0.7) m gives 39.01 cells. Use 39 (`scale = 4096/39/0.7 = 150.04`), lacunarity 2, and wrap the jitter hash with 39, 78, 156, 312, 624.
3. *Ridges, hills, pads, lakes, rivers, paths:* evaluate every one at `near(p, featureCentre)`. A feature may cross the seam: store its points *unwrapped* (z = 2151 is allowed) and sample with the matching image.
4. *Terms in x or z alone* (the regional tilt, the drops at z < -1500 and x < -1640) must rise **and** fall within one lap, or leave them and let step 5 heal them.
5. *Heal what is left* on the 8 m macro grid, before rivers, paths and erosion. This moves the mismatch into a band and keeps all detail. For one row with values h(0..N), band B:

```
e = h(N) - h(0)                                  height jump
m = h'(N) - h'(0)                                slope jump, one-sided 3-point differences
w(t) = 1 - t^2 (3 - 2t)      w(0)=1  w(1)=0  w'(0)=w'(1)=0
v(t) = t (1 - t)^2           v(0)=0  v'(0)=1  v(1)=v'(1)=0
t = distance to the seam / B, for t < 1:
  left  side:  h += + e/2 w(t) + m/2 B v(t)
  right side:  h += - e/2 w(t) + m/2 B v(t)
```
   Run all rows, then all columns. After the row pass the two edge columns are equal, so the column pass keeps them equal: corners are right for free.

Result with B = 520 m, full bake with erosion, rivers and paths: height step across the seam **0.000 m** on both axes. Slope jump 0.008 to 0.010 on average, below the 0.109 between ordinary neighbours inside the map **[M]**. Added slope at most `1.5 |e| / (2B)` = 0.085 for the worst 59 m jump. Code: appendix C.

**Water on a loop.** A river cannot flow round for ever, so the outflow needs an end. Extend it past the south seam to a closed lake straddling it: outflow points `(0,2047,y1) (30,2096,y0.8) (0,2136,y0.6)`, lake circles `(0,2151,r75) (-120,2141,r60) (130,2146,r58)`, level 0.6, depth 6, which is z about -1945 seen from the north **[M: carved, seam clean]**. A lake with no way out is normal in nature.

### 2.4 Crossing the seam

Keep the player inside the box, with slack so that strolling along the seam does not flip back and forth:

```
if |x| > H + 64:  J.x = -L sign(x);  x += J.x        same for z.  J is zero on every other frame
```

On that one frame add `J` to: body position, breadcrumbs, camera position springs, shadow light targets, trample-buffer centre, particle positions, audio listener, froxel and TAA history cameras. Everything else follows from `near()`.

| System | Rule |
|---|---|
| Terrain (CDLOD) | Quadtree nodes are generated around the camera in the camera's own frame and may run past +/-2048. The sampler repeats. Shadow pass: same nodes |
| Trees, rocks, grass records | In the cull compute: `p = cam + wrap(inst - cam)`. Chunks stay in canonical coordinates |
| Buildings, benches, props | Per frame, only when it changes: `object.position = near(home, cam)` |
| Rivers, lakes, paths | Mesh chunks up to 128 m, each with a centre. Chunk offset = `near(centre, cam) - centre`. Never wrap single vertices: a triangle would span the map |
| Shadows | Report 01's clipmap follows the camera, so it needs nothing except a refresh of all three levels on the jump frame |
| Fog, froxels, clouds | Rays start at the camera, so they are fine. World-space *lookups* (air map, noise) must repeat. See the pitch rule |
| Biome weights, sun hour | `wrap(x - biome.x)` inside the distance. With the current table the far corners belong to several biomes at once: add one or two "back country" biomes |
| Horizon-shadow map, AO | Bake with rays that wrap |
| Audio | Place each source at `listener + wrap(src - listener)`. Nothing is audible at 2 km, so the swap of image is silent |
| Collision | Grid cell 8 m, 512 x 512, `& 511`. Report 04's key `(i+4096)*8192 + (j+4096)` must become `(j&511)*512 + (i&511)` |
| Saved position | `{ v:1, x, z (canonical), y, layer, yaw, pitch, lapX, lapZ, seat }`. `layer` is -1 outside or the tunnel id. On load, drop to the nearest floor within 1 m of `y` in that layer, else the last breadcrumb, else spawn |

**Pitch rule.** Every pattern laid out in world space needs a pitch that divides 4096, or it jumps under your feet on the jump frame: `pitch' = 4096 / round(4096 / pitch)`.

| Pattern | Now | Use |
|---|---|---|
| Ground hex tiles | 2.4 m, 3.1 m | 2.39953, 3.10068. Hash the wrapped cell index; hex rows need an *even* count per lap |
| Trample buffer cell | 0.06 m | 0.0625 (65,536 cells, a multiple of the 256 ring) |
| Fog noise | 1/0.021 = 47.6 m | 47.628 |
| Cloud-sea tile | 2,400 m | 2,048 |
| Grass and flower cells | any | hash of the wrapped index |

If one pattern is missed, the damage is a one-frame shift of that pattern, 2 km from the start. Not a disaster.

**Velocity for TAA.** three's `VelocityNode` stores last frame's camera and object matrices itself, so plain meshes moved by 4096 together with the camera stay correct **[V, source]**. Custom `positionNode`s must set `positionPrevious.assign(p - uJump)`.

### 2.5 Precision

- float32 spacing is 0.12 mm at 1,024 to 2,048 m and 0.24 mm at 2,048 to 4,096 m. Rotating coordinates that large on the GPU gives roughly 0.3 to 0.5 mm of noise. One pixel at 1.7 m is 1.7 mm (56 degrees, 1080p). Safe **[I, computed]**.
- Staying inside the box is what keeps it safe. An unwrapped camera after ten laps would jitter by about 1 cm.
- Do not lean on `renderer.highPrecision`: its own comment says it does not work with `InstancedMesh` or `SkinnedMesh` **[V, Renderer.js]**.
- Do player maths in JS doubles. Only final positions go to float32.

### 2.6 Drawing the distance

```
d < 1650 m          normal
1650 .. 1900        haze: fogT *= 1 - 0.95 smoothstep(1650, 1900, d), toward the sky colour at that azimuth
1900 .. 2040        dithered fade to nothing (TAA hides the dither)
> 2040              no terrain, no trees, no buildings
```
Haze first, dither second. A dither alone would show the far vista *through* a mountain, a ghost.

**The far vista** in report 03 (rings at 2 to 14 km) is fixed to the world. On a loop it must be fixed to the camera. Give it a trace of life with a parallax that is itself periodic:
```
vistaOffset = -k * (L / 2pi) * sin(2pi * cam / L)        k = 0.12, at most 78 m
```
Start the vista at 2.1 km. Keep it low and pale. If it looks climbable, someone will try to reach it: that is a broken promise.

**Check the sunset.** With the loop, the East Wall now stands west of the canola field. Terrain horizon toward azimuth 290: Honey Bench 1.8 degrees, Hearth Bench 1.8, Birch Dock 2.3, Canola middle 5.7, West Lip 6.2 **[M]**. All are under the 15 to 22 degree sun in report 05.

**The cloud sea** north of the Spine is the best seam cover in the game: from the ridge you see only cloud tops, you walk down into white, and come out below it in new country. Keep its top above 150 m so it also hides the south wall's far side.

### 2.7 The back country, 1,096 m wide

It must be plain but real: long grass, scattered trees, scree foot, one lake, two old tracks that link the ends of the paths across the seam, five or six waystones. Budget one day. Existing gaps to use as passes: between the ends of the Spine across the east seam (796 m wide), the outflow gorge in the south wall, the low West Lip (62 to 96 m).

---

## 3. Expectation audit

What a real person would try, and what should happen. **M** must, **S** should, **N** nice. "Done in" points at the report that already owns it. All priorities are **[I]**.

### Ground and slopes

| # | You do or expect | Result | Cheapest convincing way | P |
|---|---|---|---|---|
| 1 | Walk any direction for ever | You can. You come home | Loop, section 2 | M |
| 2 | Walk uphill | Slower, breath deeper, view tips to the ground ahead | Speed curve 4.1, exert value to camera and audio | M |
| 3 | Go up a steep bank | Scramble, slow, hands implied | 4.2, add 4 cm heavier bob, grit sounds | M |
| 4 | Climb a cliff face | Slip back, or walk along it | Climb limit per surface, no wall | M |
| 5 | Step on wet moss or mud | A small slip now and then | 4.3: 3 cm sideways camera slip and a scuff sound, at most one per 6 s | S |
| 6 | Run down scree | You slide with the stones, still steering | Slide state, stone particles, loose-gravel loop | S |
| 7 | Walk off a ledge | You drop. No invisible lip | 4.5 | M |
| 8 | Stand on the very edge | View leans out a little, you do not hover | Footprint test, centre must be supported. Slide off at 0.6 m/s | S |
| 9 | Jump from the tower | Long fall, soft end, you lie in the grass | 4.5 | M |
| 10 | Leave a trail in long grass | Flattened line behind you | Trample buffer, done in 02 | M |
| 11 | Leave footprints in mud, sand, frost | Prints that stay a while | Ring buffer of 64 decals written into the same trample map: normal dent plus darker, 90 s fade | S |
| 12 | Kick a loose stone | It clicks and rolls 30 cm | 12 pooled pebbles near the path, one impulse, no physics engine | N |
| 13 | Path looks and sounds different from grass | It does | Surface id drives steps, done in 06 | M |
| 14 | Fall into a hole | You can always get out | Trap removal 4.8 | M |

### Trees and plants

| # | You do or expect | Result | Cheapest convincing way | P |
|---|---|---|---|---|
| 15 | Walk into a trunk | You go round it, no stop | Skirt rule 4.6 | M |
| 16 | Push through bushes | Slower, leaves brush the lens, rustle | SOFT collider, push field, 3 rustle layers by speed | M |
| 17 | Reeds, canola, tall grass | Part around you, close behind | Same push field, radius 0.55 m | M |
| 18 | Low branch at head height | View ducks | Branch box on marked trees only, clearance rule 4.7 | S |
| 19 | Twigs and leaves at head height | Pass through, one leaf brushes past | No collider. Fade leaf cards under 0.35 m | M |
| 20 | Step over a root or a fallen log | Small rise and fall | Log = BOX or DOME floor under 0.42 m | M |
| 21 | Climb on a big log | Climb, walk along it | Mantle, box floor | M |
| 22 | Everything moves with one wind | Gust crosses the field, then the trees, then the sound | One wind field, done in 02. Clouds, water, smoke, dust and sound read the same vector | M |
| 23 | Shake a branch, dew or petals fall | 6 to 10 fall | On SOFT contact above 1 m/s, one burst per bush per 60 s | N |
| 24 | Look up inside a wood | Moving light patches | Shadow clipmap, done in 01 | M |

### Rocks

| # | You do or expect | Result | Cheapest convincing way | P |
|---|---|---|---|---|
| 25 | Step onto a low rock | Just walk up | DOME floor | M |
| 26 | Climb a waist-high boulder | One smooth heave | Mantle 4.4 | M |
| 27 | Walk at a 2.6 m boulder | You go round, or over its low shoulder | Skirt, mantle | M |
| 28 | Squeeze between two boulders | You turn sideways and slip through gaps of 0.5 m | 4.7 | S |
| 29 | Stand on top | Full view, no sliding off | Slope on props clamped for grip | M |
| 30 | Wet rock is slippery | Earlier slip | Surface table, wetness map | N |

### Buildings, doors, the mine

| # | You do or expect | Result | Cheapest convincing way | P |
|---|---|---|---|---|
| 31 | Walk to a door | It opens under your hand, away from you | When you walk at it within 0.9 m: hinge spring, rate 6 1/s, damping 0.8, to 95 degrees. Its BOX collider turns with it | M |
| 32 | Doors stay as you left them | They do, for the session | Store angle | S |
| 33 | Garden gate | Same, lighter, one creak | Same code, rate 8 | M |
| 34 | Climb over the wall instead | You can, up to 2 m | Mantle | M |
| 35 | Stairs, ramps, ladders | Climb them | RAMP, HELIX. Ladder = 70 degree ramp at 0.35 m/s | M |
| 36 | Broken stairs | Gaps you step, jump or climb | Leave steps out of the HELIX range, mantle the rest | S |
| 37 | Look out of a window | Real outside, brighter | Real opening, nothing faked | M |
| 38 | Inside is quieter, darker, no rain | Yes | One "inside" weight per room volume drives sound filter, exposure, particles off | M |
| 39 | Smoke from the chimney follows the wind | Yes | Particles read the wind vector | S |
| 40 | Enter the mine | Walk in, no loading, no seam | Portal plane 6.3 | M |
| 41 | Eyes adapt in the dark | Dark first, detail after 2 to 3 s, white glare on leaving | 05 has it: x2.6, 2.5 s in, 1.2 s out. Real eyes take 5 to 8 minutes for the second stage **[V]**. We are a camera, so seconds are honest | M |
| 42 | Low tunnel | You duck | 4.7 | S |
| 43 | Sound bounces | Longer tail in the mine, a late echo by a cliff | Spaces in 06. Echo only when a wall is 17 m or more away: under about 50 ms it fuses with the source **[S]** | S |
| 44 | Fall off the tower stair | Yes, land on the floor below | HELIX picks the turn below your feet | M |

### Water edges (hand-off only)

| # | You do or expect | Result | Cheapest convincing way | P |
|---|---|---|---|---|
| 45 | Walk into the lake | Of course you can. Wade, float, swim | Water report owns it. `body.depth` > 1.25 m switches to swim | M |
| 46 | Get out anywhere | You can | Mantle works from the water surface up to 1.3 m. Test T9 | M |
| 47 | Cross a brook | Splash, cold sound, slower | Water report | M |
| 48 | Splash in puddles | Ring, splash, reflection of sky | Puddles = wetness map over 0.85 in path dips. Ring from the foot event | S |
| 49 | Leave wet prints on dock and stone | Dry in 40 s | In 09 as `wetprints` | S |
| 50 | See yourself in still water | A dark hiker's reflection | Reflection camera sees layer 1, section 5 | S |
| 51 | Float with the river | Drift at river speed | `flow` vector added to velocity | S |

### Animals

| # | You do or expect | Result | Cheapest convincing way | P |
|---|---|---|---|---|
| 52 | Deer notices you | Heads up, looks, bolts if you keep coming | In 09: 38 m look, 22 m bolt. Off-trail walkers always put red deer to flight in one park study **[S]**. Scale by speed: x1.4 when jogging, x0.6 when you stand 10 s | S |
| 53 | Birds flush from the field | 5 to 9 birds burst up, wing sound first | Trigger at 20 m x size factor 0.6 to 1.5. European mean: 20.0 m in the country, 9.7 m in towns **[S]** | M |
| 54 | Birds stop singing near you | Local hush, returns 25 s after you stand still | Mute emitters inside 14 m with a 4 s fade | S |
| 55 | Sit still and nature comes back | Robin lands, deer graze on | `stillness` timer, halve all distances after 30 s | S |
| 56 | Fish, frogs, dragonflies at the edge | Plop and ring as you arrive | Event at 3 m from the shore | S |
| 57 | Butterflies avoid you | They swerve | Add a push term within 1.2 m | N |
| 58 | Insects round the lens at dusk | A few soft dots | Particles in 05 | N |

### Light and weather

| # | You do or expect | Result | Cheapest convincing way | P |
|---|---|---|---|---|
| 59 | Look at the sun | Glare, view washes out a little, stays usable | `veil = 0.35 * visibility * pow(max(dot(view, sun), 0), 40)` added as sun colour, visibility from 9 depth taps, plus bloom | M |
| 60 | Hide the sun behind a trunk | Glare dies at once, rim light appears | Same visibility value | M |
| 61 | See your shadow | Walks with you, in step | Section 5 | **M** |
| 62 | A cloud passes over | Shade slides across land, cooler, then back | Cloud shadows, done in 05 | S |
| 63 | Fire is warm | Flickering light on ground and faces of stone, sparks, crackle, air shimmers | One point light, 2-octave flicker at 4 and 11 Hz, +/-18 %. Heat haze: offset the picture by at most 1.5 px in a cone above the flames | S (light M) |
| 64 | Fog swallows distance | Yes, and near things appear out of it | Froxels, done in 05 | M |
| 65 | Rain, if there is any | Lens drops, wet ground, louder under leaves | Not planned. If added, everything on this line must come together | N |
| 66 | Lamp in the dark mine | Lamps light what they are near, including your shadow | 2 nearest lamps cast shadows, rest do not | S |

### Body and camera

| # | You do or expect | Result | Cheapest convincing way | P |
|---|---|---|---|---|
| 67 | Look down | You have boots | Section 5.3 | S |
| 68 | Sit anywhere | You sit on the ground | In 04 and 09 | M |
| 69 | Lie back | View to the sky, breath slows | Hold sit 0.8 s on the ground. Same pose as a hard landing | N |
| 70 | Hear yourself | Steps, cloth, pack creak | 5.4 | M |
| 71 | Out of breath after a climb | Heard faintly for 20 to 40 s | 5.4. Off in the Footage preset | S |
| 72 | Stop at a view | Camera settles by itself | Done in 04 | M |
| 73 | Turn quickly | No lag, no smear | Done in 04 | M |

### Objects and memory

| # | You do or expect | Result | Cheapest convincing way | P |
|---|---|---|---|---|
| 74 | Step up on a bench or table | You can | BOX floor. 0.45 m seat is a mantle of 0.55 s | M |
| 75 | Sit on the bench properly | Sit, look round | In 04 | M |
| 76 | Hanging things sway when touched | Lantern, swing, reeds | One pendulum spring per object, kick from body speed within 0.5 m | S |
| 77 | Planks and lily pads give | Dip 1 to 4 cm, creak or ring | Spring on the foot event, hook in 04 | M |
| 78 | Pick things up | You cannot, and nothing suggests it | No glint, no outline. Do not leave loose, inviting objects on tables | M |
| 79 | Come back later, world remembers | Doors, cairn, flattened seat | Local save, partly in 09 | S |
| 80 | Close the page and return | Same spot, same view | Save every 5 s, 2.4 | M |

---

## 4. Movement without walls

Report 04's velocity spring, camera and gait stay as they are. This section replaces three things in it: `slopeFactor` above about 15 degrees, the 50 degree wall, and the collider store.

### 4.1 Speed by grade

Tobler: `W = 6 exp(-3.5 |S + 0.05|)` km/h, times 0.6 off path **[V]**. It has an unnatural sharp peak, and falls to 13 % of flat speed at 30 degrees up. A 2023 fit to about 88,000 km of GPS hikes is smooth and also knows cross-slopes **[V, Wood et al., coefficients read from the paper]**:

```
v = exp(a + b*phi + c*theta + d*theta^2)  km/h        theta = slope along travel, phi = hill slope across, degrees
off-road, light growth:  a 1.580  b -0.00731  c -0.00965  d -0.00187
unpaved path:            a 1.580  b -0.00389  c -0.00965  d -0.00248
growth over 10 cm:       a 1.443
```

Fit walkers above that hold a steady *climbing rate* instead. Trained mountain runners walked at about 0.30 m/s vertical on 9 to 39 degree treadmills, and could not keep their balance above 40 **[V, University of Colorado]**. I use 0.30 m/s as the floor under the curve:

```
f(theta, phi) = exp(-0.00965 theta - 0.00187 theta^2 - 0.00731 phi)
uphill:    speed = v0 * max( f, min(1, 0.30 * smoothstep(8, 24, theta) / (v0 * sin(theta))) )
downhill:  speed = v0 * max( f, 0.42 )
```

Measured speed along the slope with v0 = 1.70 m/s, dry turf **[M]**:

| Degrees | -45 | -30 | -20 | -10 | 0 | 10 | 15 | 20 | 25 | 30 | 40 | 45 | 49 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| m/s | 0.71 | 0.71 | 0.98 | 1.55 | 1.70 | 1.28 | 0.97 | 0.74 | 0.71 | 0.60 | 0.47 | 0.42 | 0.40 |

Report 04 has 0.98 at 20 and 0.71 at 30, then a wall. Mine is a touch slower and has no wall. Jogging multiplies the walking part and the 0.30 by the same pace.

### 4.2 Ground types

`slip` = first small slips. `slide` = feet let go if you stand still or go down. `climb` = steepest you can go up or across, using hands. Degrees. All **[I]**, anchored on: loose rock comes to rest near 35 degrees **[S]**; the best winter boots hold 17.5 degrees on wet ice **[S]**; 0.5 friction is the usual line between slippery and safe floors, which is 27 degrees **[S]**.

| Surface | slip | slide | climb | | Surface | slip | slide | climb |
|---|---|---|---|---|---|---|---|---|
| turf, dry | 32 | 45 | 50 | | scree | 24 | 34 | 45 |
| turf, wet | 25 | 40 | 47 | | sand | 26 | 34 | 45 |
| soil | 30 | 42 | 47 | | rock, dry | 38 | 52 | 58 |
| leaf litter, needles | 27 | 40 | 46 | | rock, wet or mossy | 28 | 42 | 52 |
| mud | 16 | 34 | 46 | | wood | 32 | 48 | 58 |
| gravel | 26 | 38 | 46 | | frost, snow | 20 | 36 | 46 |

Two rules make this safe:
- **No surface climbs less than 45 degrees.** The trap test in 4.8 depends on it.
- **If the ground is steeper than `climb - 2`, treat it as dry rock.** Loose ground cannot lie that steep, so what is underfoot is bedrock. Without this rule my walkers got stuck where the material map flickered between gravel and rock **[M]**.

### 4.3 Slipping and sliding

```
sliding when  slope > (moving up or across ? max(slide, climb) : slide)
mk = tan(slide - 5 deg)                              kinetic friction
a  = g (sin s - mk cos s) cos s                      downhill, horizontal part
v += ( downhill * a  -  1.4 v  +  1.2 wish ) dt      1.4 1/s drag, you still steer
back to grip when slope < slide, over 0.35 s
```
Settled speed standing still on scree: 0 at 34 degrees, 0.8 m/s at 36, 1.2 m/s at 40 **[M]**. Gentle by design.

Small slips: when `slope > slip`, on a foot event, chance `0.12 (slope - slip) / 10`, at most one per 6 s: 3 cm downhill over 0.12 s, scuff sound, 0.4 degrees roll.

### 4.4 Steps, climbing, drops

| Height | What happens | Time |
|---|---|---|
| up to 0.42 m | Step, camera smoothed by 04 | none |
| 0.42 to 1.30 m | Mantle after 0.25 s of pushing within about 55 degrees of straight on | 0.35 + 0.45 h below 0.9 m, else 0.2 + 0.85 h |
| 1.30 to 2.0 m | Same, after 0.9 s of pushing | 1.3 to 1.9 s |
| above 2.0 m | Not climbable. You slide along or go round it | - |

Conditions: top found 0.62 m ahead, at least 1.0 m of headroom there, nothing solid in the landing spot, and the thing you push against is not taller than 2.1 m. Path: height eases over the first 70 % of the time, forward over the last 65 %, both smoothstep. Input during a mantle is ignored, look is free. Verified for walls of 0.3 to 2.0 m; 2.2 m blocks **[M]**.

Stepping down: up to 0.45 m you stay grounded. Moving from a plank, step or tunnel onto terrain gets the full step height too. Forgetting that gave me a real invisible wall at the mine mouth, 19 cm high **[M]**.

### 4.5 Falling, never dying

Gravity 9.81 for drops (04's 12.5 is for the jump only). Impact speed `sqrt(2 g h)`.

| Drop | Speed | Landing |
|---|---|---|
| 0.45 to 1 m | 3 to 4.4 m/s | Knees: dip `h / 3`. Down in 0.20 s, up in 0.45 s |
| 1 to 3 m | to 7.7 m/s | Same rule up to 0.95 m dip, one hand-to-ground thud, up in 0.8 to 1.3 s, speed back over 1 s |
| 3 to 5 m | to 9.9 m/s | Deep crouch, 6 degrees of roll, 1.6 s |
| over 5 m (tower: 46 m, 3.1 s, 30 m/s) | - | **Lie in the grass.** 0.25 s to 0.25 m above the ground, view rolls up to the sky, wind and birds only, holds until you press a key (at least 1.5 s), then 04's 2.3 s stand-up |

`dip = h/3` is not arbitrary: it is a steady 3 g stop. Lab landings reach the deepest knee bend after about 0.23 s and peak near 1.7 to 3.6 body weights **[S]**. No black frame, no red, no pain sound, one breath out. Hits on water go to the water report with impact speed.

At an edge with more than 1.2 m of drop ahead, slow to 60 % for the last 0.5 m and tip the view 3 degrees down for up to 0.35 s. Then you go over. It is a hesitation, not a stop **[I, should]**.

### 4.6 Nothing sticky

1. Body is an upright capsule, radius 0.32, height 1.78. Substeps of at most 9 cm, push out up to 4 times, remove only the into-wall part of the speed. Plain 2D push-out has no hidden edges to catch on.
2. **Skirt.** If you push nearly straight at something narrower than 2.4 m that you cannot climb, the feet steer 57 degrees to the nearer side for 0.7 s. The view does not turn. After 1.6 s without progress it widens to 97 degrees, after 2.5 s it tries the other side. Long walls never do this: walking into a house wall simply stops you.
3. Boulder normals come from the ellipse formula, not from height samples. If the slide still fails, nudge out 2 cm. Before this fix, 1 of 72 straight walks hung for ever on a boulder lying on a slope **[M]**.
4. Slope is read from the *land* when you stand on land. Reading it from land plus boulder tops made a small rock look like a 50 degree hill **[M]**.
5. Keep 04's soft approach (skin 0.30 m): the skirt still works, because it reacts to wish, not to speed.

### 4.7 Soft plants, tight gaps, low roofs

- **Plants:** `speed *= 1 - 0.65 * density * min(1, 2.5 * depth)`. Never below 35 %. Density: fern 0.15, tall grass 0.12, canola 0.3, reeds 0.45, bush 0.7, bramble or hedge 1.0. Bend radius 0.55 m, rustle level from speed x density.
- **Squeeze:** when pushed from two opposite sides, radius shrinks 0.32 to 0.17 and speed to 45 %. Gaps of 0.5 m pass, 0.4 m do not **[M]**. Do not leave gaps of 0.35 to 0.5 m that look open.
- **Duck:** clearance under 1.78 m lowers the eyes to `clearance - 0.10` at 10 1/s, speed scales with height, floor 30 %. Test the ceiling 0.35 and 0.75 m ahead, so you duck before you bump. Beams down to 1.0 m are ducked, lower ones are climbed over **[M]**.

### 4.8 Never trapped

**Before shipping (does nearly all the work).** Build a graph on the 2 m grid. You may go from A to B if the rise is under 45 degrees **and** A itself is under 54 degrees, or if it is downhill by more than 27 degrees. Flood backwards from the spawn. Any cell not reached is a trap: you can get in, not out.

| Rule | Trapped cells of 4.19 million |
|---|---|
| Rise limit only | 564 |
| With the 54 degree stand limit | **5,621** |
| After 7 local smoothing passes on those cells and their neighbours | **0** |

The smoothing is `h = 0.4 h + 0.15 (N + S + E + W)`. It touched 0.34 % of the map, 74,000 m3 of rock, at most 14.9 m on one cliff cell. 1.0 second **[M]**. Look at the result once on screen. Code: appendix C. Run it after erosion, before normals. Lakes count as ground at water level, since you can swim.

**At run time (safety net).** Acts only if at least 3 of 8 directions were tried within 1.2 m:
- after 5 s: climb limit rises by up to 30 degrees over 2 s;
- after 14 s: move to the last good spot (kept every 4 m, 64 of them), played as a 1 s scramble, never as a cut;
- any time: 0.3 m under the terrain and not in a tunnel means put back on top.

Random walkers flung anywhere on the map, cliffs included, for 50 hours: 56 rescues. In a second sample of 33 rescues, 32 were on ground steeper than 54 degrees and one between 45 and 54. **0** falls through the terrain, **0** penetrations over 1 cm **[M]**.

---

## 5. Body presence

### 5.1 Shadow figure, must-have

At 18 degrees of sun your shadow is 5.5 m long. In golden-hour footage it is often the largest moving thing in frame. A missing one is noticed at once, and Unreal's own first-person guide keeps a hidden world-space body for exactly this **[S]**.

- 13 tapered capsules: pelvis to chest, neck and head, day pack, 2 x (thigh, shin, foot), 2 x (upper arm, forearm). The pack gives a readable outline.
- Proportions: thigh 0.245, shin 0.246, hip 0.530, shoulder 0.818, upper arm 0.186 of body height (standard Winter figures, from memory, not verified).
- Driven by 04's `gait.phase` and foot index, so shadow, sound and bob agree. Planted feet are fixed on the ground: drift 0 to 5 mm at walking speed. Knee range 8 to 66 degrees, against about 60 in gait tables **[S]**. 1 to 2 microseconds per pose **[M]**. I drew it as a silhouette and it reads as a hiker with a pack.
- States: walk, jog, stand, sit, crouch. Mantle and fall reuse crouch.

**Shadow-only in three 0.188 [V, source].** `ShadowNode.updateShadow` keeps the shadow camera's own layers if any layer above 0 is on. `LightShadow.clone()` copies the camera with its layers. So:

```js
sun.shadow.camera.layers.enable( 1 );            // BEFORE ClipmapShadowNode clones the shadow. Keep layer 0 on as well
figure.layers.set( 1 ); figure.castShadow = true; figure.frustumCulled = false;
reflectionCamera.layers.enable( 1 );             // main camera stays on layer 0 only
```
The shadow pass uses the material's own `positionNode` **[V]**, so one unit sphere, 13 instances and two `vec4` attributes (end A + radius, end B + radius) draw everything. Not run on the GPU yet:

```js
const A = attribute( 'segA', 'vec4' ), B = attribute( 'segB', 'vec4' ), s = positionGeometry;
const ax = B.xyz.sub( A.xyz ).normalize(), up = select( ax.y.abs().lessThan( 0.95 ), vec3( 0, 1, 0 ), vec3( 1, 0, 0 ) ), tx = cross( up, ax ).normalize(), bz = cross( tx, ax );
const e = select( s.y.greaterThan( 0 ), B, A );
material.positionNode = e.xyz.add( tx.mul( s.x ).add( ax.mul( s.y ) ).add( bz.mul( s.z ) ).mul( e.w ) );
```
The nearest shadow level (14 m radius, 1.4 cm texels) must update every frame. It does in report 01.

### 5.2 Reflection, should
Over still water you expect to see someone. Layer 1 in the reflection camera, dark jacket colour, one roughness. If the water report uses screen-space reflection only, skip this: the figure is not on screen, so it cannot be reflected.

### 5.3 Hands and feet
- **No hands.** A head strap sees where you look and hardly your arms; a chest mount catches arms easily **[S]**. We copy the head strap. Badly animated hands ruin footage faster than missing ones.
- **Boots and shins, should.** Shown only when looking down more than 35 degrees, from the same pose data, so the planted boot is truly planted. Needs one good boot model, and none is in `08-assets.json`. Rule: if the boot looks worse than the ground beside it, ship without.
- Never: a torso, a visible camera strap, a floating chin.

### 5.4 Breath and cloth
| Sound | When | Level against footsteps |
|---|---|---|
| Jacket swish | Every arm swing, louder jogging | -14 dB |
| Pack creak | Mantle, sit, landing over 1 m, 1 step in 9 | -12 dB |
| Breath | Only after 20 s above 15 degrees or 10 s of jogging, fades in 20 to 40 s | -16 dB |

This will sit under someone talking. Give breath its own switch, **off in the Footage preset**.

---

## 6. Collision data

### 6.1 Seven shapes, twelve floats

| Shape | Floats | Used for | Floor | Wall |
|---|---|---|---|---|
| POST | x z y0 y1 r | trunks, poles | | yes |
| BOX | x z y0 y1 hx hz cos sin | walls, doors, benches, logs, dock, tables | top | yes |
| RAMP | + steps, thickness | stairs, planks, ladder, fallen slab | sloped or stepped top | yes |
| DOME | + rx rz, power | boulders, stepping stones, lily pads | `y0 + H (1 - |u/rx|^p - |v/rz|^p)^(1/p)` | by steepness |
| HELIX | rIn rOut pitch phase steps | tower stair | picks the turn under your feet | |
| SOFT | r, density | bushes, reeds, hedges | | slows only |
| TUBE | two ends, half width, headroom | mine | along the axis | inside out |

The whole trick: **a thing whose top is within step height is a floor, otherwise it is a wall.** One rule covers logs, benches, stairs, docks and boulders.

- Grid: 512 x 512 cells of 8 m, wrapped, as two flat arrays (start, items). No objects, no Map.
- 54,048 colliders, 88,845 grid entries, **4.0 MB [M]**.
- Average **0.76 to 0.83 microseconds** for a full walker step: about 7 floor queries, wall push-out, slope, ceiling, recovery. Worst sampled step 0.45 ms, which includes start-up compile and garbage collection **[M]**.
- Do not ship tree colliders. Derive them from the same scatter function that places the trees, so they cannot disagree.
- Boulder fit: rx, rz from the scan's footprint, `p` by least squares on a 16 x 16 grid of top heights. If the error exceeds 6 cm, use 2 or 3 domes. Not tested on the real scans.

### 6.2 Where 04 plugs in
Keep 04's `World` interface. `support()` becomes `floor()` plus `grad()`, `collide()` becomes `resolve()`. Take `skirt`, `tryMantle`, `squeeze`, `recover` and the face-slide as extra steps in `Body.sub`. Keep 04's exact velocity spring instead of my simple `1 - exp(-dt/0.12)`.

### 6.3 A tunnel under a height field

Physics: a portal is a plane with a direction into the hill. Crossing it swaps the floor source. Outside, the terrain is a floor and tubes do not exist. Inside, tubes are the floor and terrain does not exist. The union of tubes gives smooth junctions for free. In and out, a side drift with 1.5 m headroom and the hall all pass **[M]**.

Picture: report 03 uses a painted hole mask with `discard`, as Unreal does **[V]**. At 1 m texels the edge is rough. Better: test a small oriented box per mouth, 0.3 m wider than the opening, 4 m deep, 3 m high:

```
discard where all( abs( R * (worldPos - portalCentre) ) < halfSize )
```
It removes only the slab of hillside standing in the doorway and leaves the hill above whole. Cover the cut with the timber or stone frame.

Build rules: portal on a flat pad, frame overlapping the cut by 0.25 m, **at least 1.5 m of rock above the tunnel roof**. My test tunnel went in at BoneHead and had -5.3 m of cover in its first 34 m **[M]**: the hill is lower than it looks there. Drop the floor faster (10 to 12 %) or raise the hill.

---

## 7. Test list

Run in Node after every map or prop change. No browser needed. "Now" is the state of my prototype.

| # | Test | Pass when | Now |
|---|---|---|---|
| T1 | Seam: height and slope on x = +/-2048 and z = +/-2048 | step < 1 mm, slope jump < the interior mean | pass |
| T2 | Trap graph (4.8) on the final map plus all props over 0.42 m | 0 trapped cells | pass, terrain only |
| T3 | Hold forward on 72 headings for one lap | Every stall over 6 s has a visible cause: slope over 44 degrees, or a wall wider than 2.4 m | pass, 0 unexplained |
| T4 | 50 random starts to each place, following a slope map | All arrive | 341 of 350. 4 misses stand at the house's back wall because the route map has no buildings. 4 hang beside faces of 64 to 79 degrees. 1 near (1166,-1420) is unexplained |
| T5 | 300 random walkers, 10 min each | 0 below ground, 0 overlaps over 1 cm, 0 NaN, no rescue under 45 degrees | pass |
| T6 | No landmark seen twice at draw distance 2,048 m, 4,000 points | 0 | pass |
| T7 | Every ridge has a pass: route under 25 degrees between each neighbouring pair of regions, including across all four seams | exists | to write |
| T8 | Routes: tower stair up and down, house and loft, mine in, side drift, out, dock, bench | arrive, 0 rescues | pass |
| T9 | From any deep-water cell, a way out within 60 m | rise under 1.3 m | to write |
| T10 | Drops of 0.4, 1, 2.2, 5, 20 m | lands, control returns within 5 s | pass for landing |
| T11 | Obstacle set: walls 0.3 to 2.2 m, gaps 0.3 to 0.8 m, beams 0.9 to 1.7 m, trunk and boulder dead ahead | as in section 4 | pass |
| T12 | Save anywhere, load, compare | under 5 cm, same floor | to write |
| T13 | Cross each seam 100 times, zigzag | position, crumbs, audio and shadow jump by exactly J; no flicker | to write, needs browser for the picture |
| T14 | Seven door tests: stand in the swing, open, close, squeeze | never pinned | to write |
| T15 | Tunnel cover over every tube metre | 1.5 m or more | **fails** on my test tunnel |
| T16 | Forbidden words in the code: raw `x - other.x` between world positions, position clamps, speed multipliers by position | none | to write as a lint |
| T17 | Collision time with final data | mean < 0.02 ms, p99 < 0.3 ms | mean 0.0008 ms |
| T18 | Person test: ten minutes trying to break out | cannot find an edge, a wall or a trap | needs a person |

---

## 8. Changes this asks of other reports

| Report | Change |
|---|---|
| 03 section 4.8 | Remove the outward slow-down at 1,440 to 1,500 m. Remove the 38 degree limit. Add the seam steps of 2.3, the back country, the terminal lake |
| 03 far vista | Attach to the camera, start at 2.1 km |
| 03 bake | Run trap removal after erosion. Bake horizon and AO with wrapped rays |
| 04 `body.js` | No wall at 50 degrees. New slope curve. Skirt, mantle, squeeze, recover |
| 04 `colliders.js` | Wrapped integer grid. Step height applies when leaving a prop |
| 01 | Layer 1 on the shadow camera before cloning. `uJump` in every custom `positionNode` |
| 02 | Cull with `wrap()`. Trample cell 0.0625 m. Bush density list for SOFT |
| 05 | World-space lookups repeat. Cloud-sea tile 2,048 m. Haze and dither end of 2.6 |
| 06 | Emitter position by nearest image. Cloth, pack and breath voices |
| 09 | Mine needs more cover. Two old tracks and a few stones across the seam |

## 9. Risks, largest first

1. **One system forgets `wrap()`.** Symptom: something vanishes or stretches at the seam. T13 and the lint T16. Dev key: teleport to all four seams.
2. **2,040 m may feel small from the high ridge.** If so, use L = 6144 (3 x 2048, still clean for powers of two up to 2,048) with the same rules: draw distance becomes 3,060 m, height data 2.25 times larger, back country 3 km wide. Decide **before** dressing the world.
3. **The 1.65 to 2.04 km fade looks fake** on the big Spine against a clear sky. Test this first on screen. More haze is the fix.
4. **Real plants change the result.** Hedges, dense trunks and scanned rocks were not in the tests. Rerun T2 to T5 with final scatter.
5. **Auto-climb surprises people**, for example onto the table while reading a letter. Inside marked rooms raise the push time from 0.25 to 0.8 s.
6. **Lying down after a fall** could read as death. Birds keep singing, the view keeps breathing, no fade.
7. **Shadow figure on screen** shows any foot slide. Drive it only from the real gait phase.
8. **Boots without a good model.** Leave them out.

## 10. Sources

Opened and read **[V]**:
- Wood et al., "Improved prediction of hiking speeds using a data driven approach" (2023), equation 1, table 2, 88,000 km of tracks: https://ar5iv.labs.arxiv.org/html/2303.16065
- Tobler's hiking function, off-path factor 3/5: https://en.wikipedia.org/wiki/Tobler%27s_hiking_function
- University of Colorado on the Giovanelli/Kram treadmill study (9 to 39 degrees, just over 1 foot per second, no balance above 40): https://www.colorado.edu/asmagazine-archive/node/1962
- GROMACS manual, periodic boundaries, cut-off under half the box: https://manual.gromacs.org/2023/reference-manual/algorithms/periodic-boundary-conditions.html
- Rapier character controller (gap, autostep, snap to ground): https://rapier.rs/docs/user_guides/javascript/character_controller/
- Unity character controller (step 0.1 to 0.4 m, skin at least 10 % of radius): https://docs.unity.com/en-us/engine/current/manual/physics-section/physics-overview/character-control-section/class-character-controller
- Unreal character movement properties (perch radius, ledges): https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/CharacterMovementComponent?application_version=5.5
- Unreal landscape holes: https://dev.epicgames.com/documentation/en-us/unreal-engine/landscape-visibility-tool-in-unreal-engine
- Linahan 2012, abstract only, why swept-sphere sliding jitters: https://arxiv.org/abs/1211.0059
- Webvision, dark adaptation: https://www.webvision.pitt.edu/?p=163
- Scree profiles: https://en.wikipedia.org/wiki/Scree
- three 0.188 installed source: `ShadowNode.js` (layers, shadow material), `LightShadow.js` (`copy`), `Object3D.js` (layers copied), `VelocityNode.js`, `Renderer.js` (`highPrecision`, shadow `positionNode`)

Seen only as search excerpts **[S]**:
- Souman et al. 2009, walking in circles: https://pubmed.ncbi.nlm.nih.gov/19699093/ and https://www.mpg.de/596269/pressRelease200908171
- Gradual change blindness, Simons, Franconeri, Reimer 2000: https://visualcognition.psych.northwestern.edu/publications/Simons_etal_gradual.pdf ; the 15 % figure is from a follow-up: https://orbi.uliege.be/bitstream/2268/18653/1/David%20et%20al.pdf (attribution inferred from the excerpt)
- Wrapped worlds in practice: https://gamedev.net/forums/topic/629281-cycled-infinite-maps/4967660/ ; tiling noise by lattice wrap: https://gamedev.net/forums/topic/439778-procedural-texture-generation/
- Invisible walls criticised: https://www.gamedeveloper.com/design/invisible-walls-and-player-limits , https://gamespot.com/articles/you-shall-not-pass-finding-the-end-in-open-world-games/1100-6417832/
- Talus near 35 degrees: https://horizon.documentation.ird.fr/exl-doc/pleins_textes/divers19-08/010048761.pdf
- Winter boots on tilted ice, 17.5 degrees: https://pubmed.ncbi.nlm.nih.gov/26555738/ ; 0.5 friction line: https://deepblue.lib.umich.edu/bitstream/2027.42/25373/1/0000822.pdf
- Landing, time to deepest knee bend: https://chs.uky.edu/sites/default/files/2023-12/1062-6050-52.11.25.pdf
- Gait joint angles: https://medicine.missouri.edu/sites/default/files/pm-r/Normal_Gait.pdf
- Bird flight distances, 20.0 m rural and 9.7 m urban: https://digibug.ugr.es/bitstream/10481/69725/1/s41598-021-92273-1.pdf (the matching page on nature.com did not load)
- Red deer and off-trail hikers: https://bioone.org/journals/Wildlife-Biology/volume-2018/issue-1/wlb.00403/Stay-on-trails--effects-of-human-recreation-on-the/10.2981/wlb.00403.full
- Echo threshold: https://en.wikipedia.org/wiki/Precedence_effect
- Unreal first-person body and shadow: https://dev.epicgames.com/documentation/en-us/unreal-engine/first-person-rendering
- Head strap versus chest mount: https://digitalcameraworld.com/reviews/gopro-chesty-review

Not found: measured slip angles for boots on grass, mud, moss or scree; a mean flight distance for roe deer near hikers; auto-climb heights with a published basis. Those numbers are mine.

---

## Appendix A. `ground.js` - colliders and walker, as tested

Units metres and seconds. World object: `{ height(x,z), surface(x,z) -> index into SURF, mouths: [ { x, z, y, dx, dz, w } ] }`. `height` and `surface` must accept any image of a point. Lines are long on purpose, it is a reference. Port the pieces into 04's `Body`.

```js
// Real-life ground rules: collider store + walker. No engine, no three.js. Metres, seconds, y up.
export const L = 4096, H2 = L / 2, CELL = 8, NC = L / CELL;
export const wrap = v => v - L * Math.floor(v / L + .5);                 // -> [-2048, 2048)
export const near = (v, c) => c + wrap(v - c);                           // image of v closest to c
const mod = i => i & (NC - 1), clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const POST = 0, BOX = 1, RAMP = 2, DOME = 3, HELIX = 4, SOFT = 5, TUBE = 6;
const F = 12;                                                            // floats per collider
// POST  x z y0 y1 r
// BOX   x z y0 y1 hx hz cos sin
// RAMP  x z y0 y1 hx hz cos sin steps thick      top runs from y0 at -hx to y1 at +hx
// DOME  x z y0 y1 rx rz cos sin p                boulder: top = y0 + (y1-y0)*(1-e^p)^(1/p)
// HELIX x z y0 y1 rIn rOut pitch phase stepsPerTurn
// SOFT  x z y0 y1 r density
// TUBE  x0 z0 y0 x1 z1 y1 halfWidth headroom     mine segment, floor y0 -> y1
export class Colliders {
  constructor(max) { this.f = new Float32Array(max * F); this.t = new Uint8Array(max); this.m = new Uint8Array(max); this.n = 0; this.tubes = []; }
  add(type, mat, ...v) { const i = this.n++; this.t[i] = type; this.m[i] = mat; this.f.set(v, i * F); if (type === TUBE) this.tubes.push(i); return i; }
  build() {                                                              // CSR grid, periodic
    const cnt = new Uint32Array(NC * NC + 1), each = (i, fn) => { const o = i * F, f = this.f, t = this.t[i]; if (t === TUBE) return;
      const r = t === POST || t === SOFT ? f[o + 4] : t === HELIX ? f[o + 5] : Math.hypot(f[o + 4], f[o + 5]) , x = f[o], z = f[o + 1], pad = .6;
      const a = Math.floor((x - r - pad + H2) / CELL), b = Math.floor((x + r + pad + H2) / CELL), c = Math.floor((z - r - pad + H2) / CELL), d = Math.floor((z + r + pad + H2) / CELL);
      for (let j = c; j <= d; j++) for (let k = a; k <= b; k++) fn(mod(j) * NC + mod(k)); };
    for (let i = 0; i < this.n; i++) each(i, c => cnt[c + 1]++);
    for (let c = 0; c < NC * NC; c++) cnt[c + 1] += cnt[c];
    this.start = cnt; this.items = new Uint32Array(cnt[NC * NC]); const w = cnt.slice();
    for (let i = 0; i < this.n; i++) each(i, c => { this.items[w[c]++] = i; });
    return this; }
}
// slip = first small slips, slide = feet no longer hold, climb = steepest slope one can go up. degrees. mk = kinetic friction while sliding
export const SURF = [ // name, slip, slide, climb
  ['turf', 32, 45, 50], ['turfWet', 25, 40, 47], ['soil', 30, 42, 47], ['litter', 27, 40, 46], ['mud', 16, 34, 46], ['gravel', 26, 38, 46],
  ['scree', 24, 34, 45], ['sand', 26, 34, 45], ['rock', 38, 52, 58], ['rockWet', 28, 42, 52], ['wood', 32, 48, 58], ['snow', 20, 36, 46] ];
const D2R = Math.PI / 180, G = 9.81;
export const K = { r: .32, rMin: .17, h: 1.78, crouch: 1.0, stepUp: .42, stepDown: .45, vault: 1.30, pull: 2.0, v0: 1.70, climbRate: .30, skin: .01, sub: .09 };

export class Walker {
  constructor(world, col) { Object.assign(this, { w: world, c: col, x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, grounded: true, tube: -1, surf: 0, slope: 0, push: 0, act: null, soft: 0, head: 9, squeeze: 0, skirt: 0, side: 1, stuckT: 0, tried: 0, assist: 0, fallFrom: 0, land: 0, crumbs: [], cx: 0, cz: 0 }); this.g = [0, 0]; this.n = [0, 0]; }
  place(x, z) { this.x = x; this.z = z; this.y = 1e4; this.y = this.floor(x, z, 1e4); this.cx = x; this.cz = z; }
  // --- highest floor whose top is <= reach. Sets this.fm (material), this.fk (kind: -1 terrain)
  floor(x, z, reach) {
    let best = -1e9; this.fm = 0; this.fk = -1;
    if (this.tube >= 0) { const q = this.inTube(x, z, reach); if (q.i >= 0) { best = q.y; this.fm = 8; this.fk = TUBE; } }
    else { best = this.w.height(x, z); this.fm = this.w.surface(x, z); }   // terrain is always a floor, even when it is above reach: that is a slope, not a wall
    const { f, t, m, start, items } = this.c, cell = mod(Math.floor((z + H2) / CELL)) * NC + mod(Math.floor((x + H2) / CELL));
    for (let k = start[cell], e = start[cell + 1]; k < e; k++) { const i = items[k], ty = t[i]; if (ty === POST || ty === SOFT) continue; const o = i * F;
      const dx = wrap(x - f[o]), dz = wrap(z - f[o + 1]); let y = -1e9;
      if (ty === HELIX) { const r = Math.hypot(dx, dz); if (r < f[o + 4] || r > f[o + 5]) continue; const n = f[o + 8], P = f[o + 6]; let u = (Math.atan2(dz, dx) / 6.283185307 + 1 - f[o + 7]) % 1; if (n) u = Math.floor(u * n) / n;
        y = f[o + 2] + P * u; if (y > reach) continue; y += P * Math.floor((Math.min(reach, f[o + 3]) - y) / P); if (y < f[o + 2]) continue; }
      else { const u = dx * f[o + 6] + dz * f[o + 7], v = -dx * f[o + 7] + dz * f[o + 6], a = f[o + 4], b = f[o + 5];
        if (ty === DOME) { const p = f[o + 8], q = Math.pow(Math.abs(u / a), p) + Math.pow(Math.abs(v / b), p); if (q >= 1) continue; y = f[o + 2] + (f[o + 3] - f[o + 2]) * Math.pow(1 - q, 1 / p); }
        else { if (Math.abs(u) > a || Math.abs(v) > b) continue; if (ty === BOX) y = f[o + 3]; else { let s = (u / a + 1) * .5; const n = f[o + 8]; if (n) s = Math.min(n, Math.floor(s * n) + 1) / n; y = f[o + 2] + (f[o + 3] - f[o + 2]) * s; } }
        if (y > reach && ty !== DOME) continue; }
      if (y > best) { best = y; this.fm = m[i]; this.fk = ty; this.fi = i; } }
    return best; }
  inTube(x, z, reach) { const f = this.c.f; let bi = -1, bd = 1e9, by = 0; for (const i of this.c.tubes) { const o = i * F, ax = f[o + 3] - f[o], az = f[o + 4] - f[o + 1], dx = wrap(x - f[o]), dz = wrap(z - f[o + 1]), t = clamp((dx * ax + dz * az) / (ax * ax + az * az), 0, 1), d = Math.hypot(dx - ax * t, dz - az * t) - f[o + 6]; if (d < bd) { const y = f[o + 2] + (f[o + 5] - f[o + 2]) * t; bd = d; bi = i; by = y; this.tx = dx - ax * t; this.tz = dz - az * t; } } return { i: bi, d: bd, y: by }; }
  // --- push the body circle out of every wall that overlaps [y0, y1]. Returns the number of contacts
  resolve(r, keep = false) { const { f, t, start, items } = this.c, y0 = this.y + K.stepUp + .001, y1 = this.y + (this.head < K.h ? Math.max(K.crouch, this.head) : K.h); let hits = 0; if (!keep) { this.soft = 0; this.wall = 0; this.thin = 0; this.wallTop = -1e9; this.opp = 1; } let nx0 = 0, nz0 = 0;
    for (let it = 0; it < 4; it++) { let moved = 0;
      const c0 = Math.floor((this.x - .5 + H2) / CELL), c1 = Math.floor((this.x + .5 + H2) / CELL), r0 = Math.floor((this.z - .5 + H2) / CELL), r1 = Math.floor((this.z + .5 + H2) / CELL);
      for (let j = r0; j <= r1; j++) for (let q = c0; q <= c1; q++) { const cell = mod(j) * NC + mod(q);
        for (let k = start[cell], e = start[cell + 1]; k < e; k++) { const i = items[k], ty = t[i], o = i * F; if (ty === DOME || ty === HELIX) continue;
          const dx = wrap(this.x - f[o]), dz = wrap(this.z - f[o + 1]);
          if (ty === SOFT) { if (it === 0) { const d = 1 - Math.hypot(dx, dz) / f[o + 4]; if (d > 0 && this.y < f[o + 3] && y1 > f[o + 2]) this.soft = Math.max(this.soft, f[o + 5] * Math.min(1, d * 2.5)); } continue; }
          let bot = f[o + 2], top = f[o + 3], nx, nz, pen;
          if (ty === POST) { if (top < y0 || bot > y1) continue; const d = Math.hypot(dx, dz); pen = r + f[o + 4] - d; if (pen <= 0) continue; if (d < 1e-6) { nx = 1; nz = 0; } else { nx = dx / d; nz = dz / d; } }
          else { const cs = f[o + 6], sn = f[o + 7], a = f[o + 4], b = f[o + 5], u = dx * cs + dz * sn, v = -dx * sn + dz * cs; if (Math.abs(u) > a + r || Math.abs(v) > b + r) continue;
            if (ty === RAMP) { const y = bot + (top - bot) * clamp((u / a + 1) * .5, 0, 1); bot = y - f[o + 9]; top = y; }
            if (top < y0 || bot > y1) continue; const cu = clamp(u, -a, a), cv = clamp(v, -b, b); let eu = u - cu, ev = v - cv, d = Math.hypot(eu, ev);
            if (d > 1e-6) { pen = r - d; if (pen <= 0) continue; eu /= d; ev /= d; } else { const pu = a - Math.abs(u), pv = b - Math.abs(v); if (pu < pv) { eu = Math.sign(u) || 1; ev = 0; pen = pu + r; } else { eu = 0; ev = Math.sign(v) || 1; pen = pv + r; } }
            nx = eu * cs - ev * sn; nz = eu * sn + ev * cs; }
          if (ty === POST || (ty === BOX && Math.max(f[o + 4], f[o + 5]) < 1.2)) this.thin = 1; this.x += nx * (pen + 1e-4); this.z += nz * (pen + 1e-4); moved = 1; hits++; this.opp = Math.min(this.opp, nx * nx0 + nz * nz0); nx0 = nx; nz0 = nz;
          const vn = this.vx * nx + this.vz * nz; if (vn < 0) { this.vx -= vn * nx; this.vz -= vn * nz; } this.wall = 1; this.wallTop = Math.max(this.wallTop, top); this.n[0] = nx; this.n[1] = nz; } }
      if (this.tube >= 0) { const q = this.inTube(this.x, this.z), over = q.d + r; if (over > 0 && !this.mouth()) { const d = Math.hypot(this.tx, this.tz) || 1, nx = -this.tx / d, nz = -this.tz / d; this.x += nx * over; this.z += nz * over; const vn = this.vx * nx + this.vz * nz; if (vn < 0) { this.vx -= vn * nx; this.vz -= vn * nz; } moved = 1; hits++; } }
      if (!moved) break; }
    return hits; }
  // portals: { x, z, y, dx, dz, w } with (dx,dz) pointing INTO the hill. Crossing the plane swaps terrain floor for tunnel floor
  gate() { for (const m of this.w.mouths || []) { const ax = wrap(this.x - m.x), az = wrap(this.z - m.z), s = ax * m.dx + az * m.dz; if (Math.abs(s) < 2 && Math.abs(az * m.dx - ax * m.dz) < m.w + .3 && Math.abs(this.y - m.y) < 1.5) return s; } return 9; }
  mouth() { return this.gate() < 0; }
  portal() { const s = this.gate(); if (s === 9) return; if (this.tube < 0) { if (s >= 0) this.tube = 0; } else if (s < 0) this.tube = -1; }
  ceiling(x, z) { if (this.tube >= 0) { const q = this.inTube(x, z); return q.y + this.c.f[q.i * F + 7]; } const { f, t, start, items } = this.c, cell = mod(Math.floor((z + H2) / CELL)) * NC + mod(Math.floor((x + H2) / CELL)); let lo = 1e9;
    for (let k = start[cell], e = start[cell + 1]; k < e; k++) { const i = items[k], ty = t[i], o = i * F; if (ty !== BOX && ty !== RAMP) continue; if (f[o + 2] < this.y + .9) continue; const dx = wrap(x - f[o]), dz = wrap(z - f[o + 1]), u = dx * f[o + 6] + dz * f[o + 7], v = -dx * f[o + 7] + dz * f[o + 6]; if (Math.abs(u) < f[o + 4] && Math.abs(v) < f[o + 5] && f[o + 2] < lo) lo = f[o + 2]; } return lo; }
  grad(x, z, natural = false) { const e = .35, y = this.y + K.stepUp; if (natural) { const h = this.w.height; this.g[0] = (h(x + e, z) - h(x - e, z)) / (2 * e); this.g[1] = (h(x, z + e) - h(x, z - e)) / (2 * e); return -1; } const a = this.floor(x + e, z, y), b = this.floor(x - e, z, y), c = this.floor(x, z + e, y), d = this.floor(x, z - e, y), k = this.fk; this.g[0] = (a - b) / (2 * e); this.g[1] = (c - d) / (2 * e); return k; }

  step(dt, ix, iz, pace = 1) {                                            // ix, iz = wished direction on the ground, length 0..1
    this.land = 0; if (this.act) return this.mantle(dt); const was = this.fk;
    const S = SURF[this.fk < 0 && this.slope > SURF[this.surf][3] - 2 ? 8 : this.surf], il = Math.min(1, Math.hypot(ix, iz)); const ax0 = ix, az0 = iz;   // steeper than loose ground can lie = bedrock underfoot
    // feet find the way round a trunk or a boulder
    if (this.skirt > 0 && il > .3) { this.skirt -= dt; const a = this.side * (this.stuckT > 1.6 ? 1.7 : 1.0), c = Math.cos(a), q = Math.sin(a); [ix, iz] = [ix * c - iz * q, ix * q + iz * c]; }
    let climb = S[3] + this.assist * 30, wx = 0, wz = 0;
    // 1. wished speed from grade
    let sx = this.g[0], sz = this.g[1]; if (this.fk >= 0) { const l = Math.hypot(sx, sz), m = this.fk === DOME && Math.hypot(ix, iz) < .1 ? 9 : .7; if (l > m) { sx *= m / l; sz *= m / l; } }
    const steep = Math.hypot(sx, sz), th = Math.atan(steep) / D2R; this.slope = th; let up = 0;
    if (il > 1e-3) { const ux = ix / il, uz = iz / il, along = Math.atan(sx * ux + sz * uz) / D2R, cross = Math.max(0, th - Math.abs(along));
      up = along > -8 ? 1 : 0; let v = K.v0 * pace * gradeSpeed(along, cross); if (along > climb) v = 0; v *= 1 - .65 * this.soft; if (this.squeeze) v *= .45; if (this.head < K.h) v *= clamp((this.head - .7) / (K.h - .7), .3, 1);
      wx = ux * v * il; wz = uz * v * il; }
    // 2. velocity: grip or slide
    if (this.grounded) { const slide = this.fk < 0 || this.fk === DOME ? (up ? Math.max(S[2], climb) : S[2]) : 90;   // hands and boot edges hold while you climb or cross
      if (th > slide) { const mk = Math.tan((S[2] - 5) * D2R), a = G * (Math.sin(th * D2R) - mk * Math.cos(th * D2R)) * Math.cos(th * D2R), drag = 1.4; this.vx += (-sx / steep * a - this.vx * drag + wx * 1.2) * dt; this.vz += (-sz / steep * a - this.vz * drag + wz * 1.2) * dt; this.sliding = 1; }
      else { const k = 1 - Math.exp(-dt / (this.sliding ? .35 : .12)); this.vx += (wx - this.vx) * k; this.vz += (wz - this.vz) * k; if (Math.hypot(this.vx, this.vz) < 2) this.sliding = 0; } }
    else { this.vx += (wx - this.vx) * dt * .6; this.vz += (wz - this.vz) * dt * .6; }
    // 3. move in substeps, slide along walls, follow the floor
    let dist = Math.hypot(this.vx, this.vz) * dt * Math.cos(Math.min(th, 60) * D2R); const slow = Math.cos(Math.min(th, 60) * D2R), n = Math.max(1, Math.ceil(dist / K.sub)), r = this.squeeze ? K.rMin : K.r;
    for (let s = 0; s < n; s++) { const px = this.x, pz = this.z; this.x += this.vx * slow * dt / n; this.z += this.vz * slow * dt / n; this.resolve(r);
      let fl = this.floor(this.x, this.z, this.y + K.stepUp); const run = Math.hypot(this.x - px, this.z - pz);
      let lim = K.stepUp; if (this.fk < 0) lim = was < 0 ? .02 : K.stepUp; else if (this.fk === DOME && fl - this.y > .02 && run > 1e-5) { const kx = (this.x - px) / run * .35, kz = (this.z - pz) / run * .35; if (this.floor(this.x + kx, this.z + kz, this.y + 9) - this.y > .55) lim = .02; this.fk = DOME; }
      if (this.grounded && fl - this.y > Math.max(run * Math.tan(clamp(climb, 0, 85) * D2R), lim)) { // a face too steep to walk up: stay, keep the sideways part
        const hit = this.fk, rise = fl - this.y, o = this.fi * F, f = this.c.f; let nx, nz;
        if (hit === DOME) { const dx = wrap(px - f[o]), dz = wrap(pz - f[o + 1]), c = f[o + 6], q = f[o + 7], u = dx * c + dz * q, v = -dx * q + dz * c, p = f[o + 8] - 1, gu = Math.sign(u) * Math.pow(Math.abs(u / f[o + 4]), p) / f[o + 4], gv = Math.sign(v) * Math.pow(Math.abs(v / f[o + 5]), p) / f[o + 5], l = Math.hypot(gu, gv) || 1; nx = (gu * c - gv * q) / l; nz = (gu * q + gv * c) / l; }
        else { this.grad(px, pz, true); const l = Math.hypot(this.g[0], this.g[1]) || 1; nx = -this.g[0] / l; nz = -this.g[1] / l; }
        const vn = this.vx * nx + this.vz * nz; if (vn < 0) { this.vx -= vn * nx; this.vz -= vn * nz; }
        if (hit === DOME || rise > .3) { this.wall = 1; this.thin = 1; this.n[0] = nx; this.n[1] = nz; this.wallTop = Math.max(this.wallTop, this.floor(px - nx * .55, pz - nz * .55, this.y + K.pull)); }
        this.x = px + this.vx * slow * dt / n; this.z = pz + this.vz * slow * dt / n; this.resolve(r, true); fl = this.floor(this.x, this.z, this.y + K.stepUp);   // slide along the face
        if (fl - this.y > Math.max(.02, Math.hypot(this.x - px, this.z - pz) * 1.2)) { this.x = px + nx * .02; this.z = pz + nz * .02; fl = this.floor(this.x, this.z, this.y + K.stepUp); if (fl - this.y > .05) { this.x = px; this.z = pz; fl = this.y; } } }
      if (this.grounded) { if (fl >= this.y - Math.max(K.stepDown, run * 1.8)) this.y = fl; else { this.grounded = false; this.vy = 0; this.fallFrom = this.y; } } }
    if (!this.grounded) { this.vy -= G * dt; this.y += this.vy * dt; const fl = this.floor(this.x, this.z, this.y + K.stepUp); if (this.y <= fl) { this.y = fl; this.grounded = true; this.land = this.fallFrom - fl; this.vy = 0; } }
    this.surf = 0; this.floor(this.x, this.z, this.y + K.stepUp); this.surf = this.fm; const k = this.fk; this.grad(this.x, this.z, k < 0); this.fk = k; this.portal();
    let cl = this.ceiling(this.x, this.z); if (il > .1 && this.tube < 0) for (const q of [.35, .75]) cl = Math.min(cl, this.ceiling(this.x + ax0 / il * q, this.z + az0 / il * q)); cl -= this.y + .04;                                    // look ahead, so you duck before you bump
    this.head += (Math.min(cl, 9) - this.head) * Math.min(1, dt * 10); if (cl < this.head) this.head = cl;
    // 4. squeeze, climb, unstick
    const into = ax0 * this.n[0] + az0 * this.n[1], pushing = il > .3 && this.wall && into < -.55;
    if (pushing && this.thin && (this.wallTop - this.y > K.vault || this.push > .6)) { if (this.skirt <= 0) this.side = ax0 * this.n[1] - az0 * this.n[0] > 0 ? 1 : -1; else if (this.stuckT > 2.5 && this.stuckT % 2.5 < dt) this.side *= -1; this.skirt = .7; }
    if (this.opp < -.4 && il > .3) this.squeeze = .5; else this.squeeze = Math.max(0, this.squeeze - dt); if (this.squeeze && this.squeeze < .1) { const x = this.x, z = this.z, a = this.vx, b = this.vz; if (this.resolve(K.r)) this.squeeze = .3; this.x = x; this.z = z; this.vx = a; this.vz = b; }
    this.push = pushing ? this.push + dt : 0; if (this.push > .25) this.tryMantle(ax0 / il, az0 / il);
    this.recover(dt, il, ax0, az0); }
  tryMantle(ux, uz) { const top = this.floor(this.x + ux * .62, this.z + uz * .62, this.y + K.pull); const rise = top - this.y; if (this.wallTop - this.y > K.pull + .1 || rise < .3 || rise > K.pull || (rise > K.vault && this.push < .9)) return; const y = this.y; this.y = top; const cl = this.ceiling(this.x + ux * .62, this.z + uz * .62) - top; const x = this.x, z = this.z, vx = this.vx, vz = this.vz; this.x += ux * .62; this.z += uz * .62; const hit = this.resolve(K.rMin); this.x = x; this.z = z; this.vx = vx; this.vz = vz; this.y = y; if (cl < K.crouch || hit) return;
    this.act = { t: 0, T: rise < .9 ? .35 + .45 * rise : .2 + .85 * rise, x: this.x, z: this.z, y, tx: this.x + ux * .62, tz: this.z + uz * .62, ty: top }; this.push = 0; }
  mantle(dt) { const a = this.act; a.t += dt; const u = clamp(a.t / a.T, 0, 1), s = q => q * q * (3 - 2 * q), v = s(clamp(u / .7, 0, 1)), h = s(clamp((u - .35) / .65, 0, 1)); this.x = a.x + (a.tx - a.x) * h; this.z = a.z + (a.tz - a.z) * h; this.y = a.y + (a.ty - a.y) * v; if (u >= 1) { this.act = null; this.grounded = true; this.vx = this.vz = 0; this.resolve(K.r); this.y = this.floor(this.x, this.z, this.y + K.stepUp); } }
  recover(dt, il, ix, iz) {                                               // never trapped: only acts when several directions were tried and none worked
    if (il > .3) { this.stuckT += dt; this.tried |= 1 << ((Math.atan2(iz, ix) / 6.2832 * 8 + 8.5) & 7);
      if (Math.hypot(this.x - this.cx, this.z - this.cz) > 1.2) { this.cx = this.x; this.cz = this.z; this.stuckT = 0; this.tried = 0; this.assist = Math.max(0, this.assist - .25); const c = this.crumbs, q = c[c.length - 1]; if (this.grounded && this.slope < 30 && (!q || Math.hypot(this.x - q[0], this.z - q[1]) > 4)) { c.push([this.x, this.z, this.y, this.tube]); if (c.length > 64) c.shift(); } } }
    let b = this.tried, n = 0; while (b) { n += b & 1; b >>= 1; }
    if (n >= 3 && this.stuckT > 5) this.assist = Math.min(1, this.assist + dt * .5);                                  // steeper holds, 80 deg at most
    if (n >= 3 && this.stuckT > 14 && this.crumbs.length) { const c = this.crumbs.pop(); this.x = c[0]; this.z = c[1]; this.y = c[2]; this.tube = c[3]; this.vx = this.vz = 0; this.cx = this.x; this.cz = this.z; this.stuckT = 0; this.tried = 0; this.rescued = (this.rescued || 0) + 1; }
    if (this.tube < 0) { const h = this.w.height(this.x, this.z); if (this.y < h - .3) { this.y = h; this.vy = 0; this.grounded = true; this.under = (this.under || 0) + 1; } } }
}
// Wood et al. 2023 off-road model, degrees, normalised to 1 on the flat, with a floor on the climbing rate
export function gradeSpeed(along, cross) { const w = Math.exp(-.00965 * along - .00187 * along * along - .00731 * cross); if (along > 0) { const t = clamp((along - 8) / 16, 0, 1); return Math.max(w, Math.min(1, K.climbRate * t * t * (3 - 2 * t) / K.v0 / Math.sin(Math.max(along, .1) * D2R))); } return Math.max(w, .42); }
```

## Appendix B. `shadowBody.js` - the walking figure, as tested

`pose()` writes 13 capsules (8 floats each: end A, radius, end B, radius). `phase` and `foot` come from 04's `gait`. `ground(x,z)` is optional.

```js
// shadowBody.js - a walking figure made of tapered capsules. Drawn only by shadow and reflection cameras.
// phase: one unit per step, from gait.js. 0 = heel strike. foot: which foot has just landed (0 left, 1 right)
const S3 = Math.sqrt, sm = t => t * t * (3 - 2 * t), clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const FIG = { H: 1.78, thigh: .245, shank: .246, ankle: .039, hipY: .530, hipX: .055, shY: .818, shX: .115, uarm: .186, farm: .170, headY: .936 };   // fractions of height
const R = { pelvis: .15, chest: .17, neck: .06, head: .105, thigh: .085, knee: .06, ankle: .045, toe: .04, sh: .055, elbow: .045, wrist: .04, pack: .14 };
export const COUNT = 13;                                                  // capsules written to out: 8 floats each = ax ay az ar bx by bz br
const STANCE = .62;
export function pose(out, { x, y, z, yaw, phase, foot, speed, crouch = 0, sit = 0, lean = 0, ground }) {
  const H = FIG.H, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);          // forward and right for a three.js yaw
  const walk = clamp(speed / .5, 0, 1), step = speed > .05 ? speed / (1.758 * Math.pow(speed, .446)) : .55, run = clamp((speed - 2.1) / 1.2, 0, 1);
  const bobY = -.018 * Math.cos(6.2832 * phase) * walk, hipY = (FIG.hipY * H - .008 - .024 * walk - .05 * run + bobY) * (1 - .45 * crouch) * (1 - .52 * sit), tl = (.04 + .10 * run + .35 * crouch + lean);
  const W = (f, u, r) => [x + fx * f + rx * r, y + u, z + fz * f + rz * r]; let n = 0; const cap = (a, ra, b, rb) => { out.set(a, n); out[n + 3] = ra; out.set(b, n + 4); out[n + 7] = rb; n += 8; };
  const chestF = Math.sin(tl) * .5, chestU = hipY + Math.cos(tl) * .48; cap(W(0, hipY, 0), R.pelvis, W(chestF * .85, chestU - .06, 0), R.chest); cap(W(chestF + .02, chestU + .12, 0), R.neck, W(chestF + .05, hipY + (FIG.headY - FIG.hipY) * H * Math.cos(tl), 0), R.head);
  cap(W(chestF * .3 - .19, hipY + .12, 0), R.pack * .9, W(chestF * .9 - .20, chestU - .02, 0), R.pack);          // small day pack: gives the shadow a readable walker silhouette
  for (let s = 0; s < 2; s++) { const side = s ? 1 : -1, c = ((foot === s ? phase : phase + 1) % 2) / 2;             // c = 0..1 through this leg's stride, 0 = its heel strike
    let ff, up, pitch; if (c < STANCE) { const t = c / STANCE; ff = step * STANCE * (1 - 2 * t); up = 0; pitch = t > .72 ? (t - .72) / .28 * .9 : t < .12 ? -(1 - t / .12) * .35 : 0; }
    else { const t = (c - STANCE) / (1 - STANCE); ff = step * STANCE * (2 * sm(t) - 1); up = (.06 + .16 * run) * Math.sin(Math.PI * Math.pow(t, .8)); pitch = .9 * (1 - t * 1.4); }
    ff = ff * walk; up *= walk; pitch *= walk; if (sit) { ff = .42; up = 0; pitch = 0; } const hx = FIG.hipX * H * side, gx = x + fx * ff + rx * hx * .8, gz = z + fz * ff + rz * hx * .8, gy = (ground ? ground(gx, gz) : y) - y;
    const heel = Math.max(0, pitch) * .16, hip = [0, hipY, hx], ank = [ff - heel * .35, clamp(gy, -.45, .6) + up + FIG.ankle * H + .01 + heel, hx * .8];
    // two-bone leg in the plane forward/up, knee always forward
    const a = FIG.thigh * H, b = FIG.shank * H; let dF = ank[0] - hip[0], dU = ank[1] - hip[1], d = Math.hypot(dF, dU); const m = Math.min(d, (a + b) * .998); if (d > m) { ank[0] = hip[0] + dF * m / d; ank[1] = hip[1] + dU * m / d; dF = ank[0]; dU = ank[1] - hip[1]; d = m; }
    const q = (a * a - b * b + d * d) / (2 * d), h = S3(Math.max(0, a * a - q * q)), kF = dF * q / d - dU * h / d, kU = hipY + dU * q / d + dF * h / d, knee = W(kF, kU, hx * .92), an = W(ank[0], ank[1], ank[2]);
    cap(W(0, hipY - .02, hx), R.thigh, knee, R.knee); cap(knee, R.knee, an, R.ankle); cap(W(ank[0] - .05, ank[1] - .05 + heel * .1, ank[2]), R.ankle, W(ank[0] + .17, Math.max(ank[1] - .06 - Math.max(0, pitch) * .13, clamp(gy, -.45, .6) + .04), ank[2]), R.toe);
    // arms swing opposite to the leg on the same side
    const sw = -Math.sin(6.2832 * (c + .19)) * (.34 + .45 * run) * walk, el = sw + .30 + 1.1 * run + .5 * crouch, sx = FIG.shX * H * side, sU = chestU + .02, A = FIG.uarm * H, B = FIG.farm * H;
    const eb = W(chestF + Math.sin(sw) * A, sU - Math.cos(sw) * A, sx * 1.2); cap(W(chestF, sU, sx), R.sh, eb, R.elbow); cap(eb, R.elbow, W(chestF + Math.sin(sw) * A + Math.sin(el) * B, sU - Math.cos(sw) * A - Math.cos(el) * B, sx * 1.15), R.wrist); }
  return n / 8; }
```

## Appendix C. `bakeFixes.js` - seam and trap passes, as tested

```js
// bakeFixes.js - two passes for tools/bake-world.mjs
// 1. Make a grid periodic. d: (N+1)^2 samples, column N and row N are the same place as column 0 and row 0. c = metres per cell, B = band in metres.
export function periodicise( d, N, c, B ) {
  const n = N + 1, K = Math.round( B / c ), w = t => 1 - t * t * ( 3 - 2 * t ), v = t => t * ( 1 - t ) * ( 1 - t );
  for ( let pass = 0; pass < 2; pass ++ ) for ( let k = 0; k < n; k ++ ) {
    const at = i => pass ? i * n + k : k * n + i;                         // rows first, then columns
    const e = d[ at( N ) ] - d[ at( 0 ) ];
    const m = ( 3 * d[ at( N ) ] - 4 * d[ at( N - 1 ) ] + d[ at( N - 2 ) ] ) / ( 2 * c ) - ( - 3 * d[ at( 0 ) ] + 4 * d[ at( 1 ) ] - d[ at( 2 ) ] ) / ( 2 * c );
    for ( let i = 0; i <= K; i ++ ) { const t = i / K, s = .5 * m * B * v( t ), j = .5 * e * w( t ); d[ at( i ) ] += j + s; d[ at( N - i ) ] += s - j; }
  }
}
// 2. Remove every pit the walker can enter but not leave. h: N x N heights, periodic, water surface where it is deep. Returns the trap count before each pass.
export function removeTraps( h, N, res, startIndex, { climb = 45, stand = 54, maxPass = 40 } = {} ) {
  const T = Math.tan( climb * Math.PI / 180 ), S = Math.tan( stand * Math.PI / 180 ) * res, DX = [ 1, - 1, 0, 0, 1, 1, - 1, - 1 ], DZ = [ 0, 0, 1, - 1, 1, - 1, 1, - 1 ];
  const nb = ( o, k ) => { const i = o % N, j = ( o / N ) | 0; return ( ( j + DZ[ k ] + N ) % N ) * N + ( i + DX[ k ] + N ) % N; }, len = k => k < 4 ? res : res * Math.SQRT2;
  const stands = o => { const a = Math.min( Math.abs( h[ nb( o, 0 ) ] - h[ o ] ), Math.abs( h[ o ] - h[ nb( o, 1 ) ] ) ), b = Math.min( Math.abs( h[ nb( o, 2 ) ] - h[ o ] ), Math.abs( h[ o ] - h[ nb( o, 3 ) ] ) ); return a * a + b * b <= S * S; };
  const q = new Int32Array( N * N ), log = [];
  for ( let pass = 0; pass < maxPass; pass ++ ) {
    const seen = new Uint8Array( N * N ); let a = 0, b = 0; q[ b ++ ] = startIndex; seen[ startIndex ] = 1;
    while ( a < b ) { const o = q[ a ++ ]; for ( let k = 0; k < 8; k ++ ) { const u = nb( o, k ); if ( seen[ u ] ) continue; const rise = h[ o ] - h[ u ], l = len( k ); if ( rise < - .5 * l || ( rise <= T * l && stands( u ) ) ) { seen[ u ] = 1; q[ b ++ ] = u; } } }   // can u step to o?
    const cells = new Set(); let traps = 0; for ( let o = 0; o < N * N; o ++ ) if ( ! seen[ o ] ) { traps ++; cells.add( o ); for ( let k = 0; k < 8; k ++ ) cells.add( nb( o, k ) ); }
    log.push( traps ); if ( ! traps ) break;
    const list = [ ...cells ], nh = list.map( o => .4 * h[ o ] + .15 * ( h[ nb( o, 0 ) ] + h[ nb( o, 1 ) ] + h[ nb( o, 2 ) ] + h[ nb( o, 3 ) ] ) ); list.forEach( ( o, i ) => { h[ o ] = nh[ i ]; } );
  }
  return log;
}
```
