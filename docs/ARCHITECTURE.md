# Moving World: architecture contract

Read this before writing any module. Research with tested code lives in `docs/research/NN-*.md`; this file wins where they differ.

## Rules from the user (never break)
1. Movement and camera feel come first, then beauty, then size of the world. Never trade beauty for speed without measuring.
2. **Real life.** Whatever a person expects to happen, happens. No invisible walls, no "you cannot go there". Water can be waded, swum and dived. Steep ground slows, slides or is climbed; it never blocks like a wall. Falls land with weight and never kill.
3. No music. No obstructive UI. No temples, shrines, altars, idols, statues of living beings, magic, spells, occult marks, stone circles that read as ritual, alcohol.
4. Every still frame should read as a painting: dark simple foreground, one bright idea, depth by value.

## World
- `L = 4096` m, a **seamless torus**. +X east, +Z south, Y up, metres. Base domain is [-2048, 2048). Walk far enough east and you arrive from the west. There is no edge anywhere.
- The player's x,z are unwrapped floats. Every sampler (`field.*`, `maps.*`) accepts any coordinate. Static things are drawn at the image nearest the camera: `p + L * round((cam - p) / L)`.
- Placement tables, ids, coordinates: `src/world/data.js` (ported from `03-terrain-world.proto.mjs`, the source of truth).
- Sun azimuth is fixed at 290 deg (WNW). Heading h: `dir = (sin h, 0, -cos h)`, `camera.rotation.y = -h`.

- Decisions from report 11: jump the player by 4096 only past +/-2112 (then reset TAAU history); every world-space pattern pitch divides 4096; landmarks and plants fade out by dither between 1900 and 2040 m of per-axis distance; bare terrain may continue to about 3.4 km inside the haze; distant ranges are fixed to the camera.
- Water: report 10 is final. `ctx.water = { levelAt, depthAt, flowAt, disturb, submerged }`, `ctx.maps.hydroAt(xz)`. Beauty alpha is a reactive mask for TAAU: opaque things write 1, moving water less.

## Stack
Three 0.188.0 `three/webgpu` + `three/tsl`, Vite, plain ES modules, no TypeScript, no other runtime dependency. The drive is exFAT: no symlinks, ignore `._*` files. Run Vite with `node node_modules/vite/bin/vite.js`.

## Module shape
```js
export async function create(ctx) { ...; return { name, update(dt, ctx) {}, dispose() {}, debug: {} }; }
```
Modules are registered in `src/game.js` in order. `update` runs once per frame, after the player and before rendering. Never allocate per frame. Never render outside the pipeline.

## ctx
| Field | What |
|---|---|
| `renderer, scene, camera` | WebGPURenderer (reversed depth, no MSAA), root scene, main camera |
| `u` | shared uniforms from `src/core/uniforms.js`: `time, timePrev, eye, eyePrev, sunDir, sunColor, skyAmbient, groundAmbient, wetness, walker (xyz + speed), exposure, resolution` |
| `field` | CPU world (`src/world/field.js`): `height(x,z)`, `normal(x,z,out)`, `water(x,z) -> {y, depth, vx, vz, body} or null`, `surface(x,z) -> {name, rough, hard, wet}`, `biomes(x,z,out Float32Array 12)`, `pathDist(x,z)`, `corridor(x,z)`, `hole(x,z)` |
| `maps` | GPU textures (`src/world/maps.js`): `height` (R32F 4096, 1 m), `normal` (RGBA8 4096 + mips: nx, nz, ridge, AO), `control` (RGBA8 2048 nearest: layerA, layerB, blend, tint), `mask` (RGBA8 2048 + mips: path distance/16 m, wet, grass density, canopy), `horizon` (R8 2048, angle/45 deg). All repeat-wrapped. TSL helpers: `heightAt(xz)`, `normalAt(xz)`, `maskAt(xz)` |
| `wind` | `src/world/wind.js`: one gust field for shader **and** audio: TSL `windAt(xz, time)`, JS `wind.sample(x, z, t) -> {u, dx, dz}` |
| `mood` | current blended light, air and grade values (`src/sky/moods.js`) |
| `shadow` | `ClipmapShadowNode` on the sun |
| `colliders` | `src/player/colliders.js` world: `addCircle, addBox, addHull, addSeat, addSurface` |
| `player` | `{ body, gait, rig, pos, yaw, speed, submerged, seated }` |
| `audio` | engine: `footstep, oneShot(name, pos, gain), emitter(name, pos, opts)` |
| `assets` | `tex(name) -> Promise<Texture>` for `public/world/tex/<name>.mwt`; `array(names) -> Promise<ArrayTexture>`; `bin(url)`; `json(url)` |
| `events` | `on(name, fn)`, `emit(name, data)`: `step, land, splash, enterWater, leaveWater, sit, stand, discover, biome` |
| `quality` | `{ scale, grass, trees, shadows, volumetrics }`, moved by the governor |

## Rendering rules
- MRT: `output` (HDR, fog already applied by `scene.fogNode`), `velocity` (RG16F), `normal` (RGBA8, a = AO weight). One geometry pass, then GTAO, composite, TAAU to output size, bloom, lens + grade.
- **Velocity:** any `positionNode` that moves or places geometry must also write `positionPrevious` using `u.timePrev`, or it will smear.
- `cameraPosition` is the light in shadow passes. Use `u.eye` for LOD and fades.
- Opaque or `alphaTest` only. No blended surfaces except small additive particles (`fog = false`).
- Units: sun and sky as in report 05 (`E0 = 10`). Exposure and grade live only in the final pass.
- Foliage uses `FoliageMaterial` from `src/flora/foliage.js`. Shared ground colour under plants comes from `grassTint(xz)`.
- At most about 250 render objects in the scene pass. Use arrays, instancing and indirect draws.
- Textures: `<name>_a.mwt` BC7 sRGB albedo (a = height or cut-out), `<name>_n.mwt` BC5 normal xy, `<name>_r.mwt` BC5 roughness, AO at half size. Built by `tools/textures/build.mjs`. Normal maps are OpenGL (+Y up in the image), so with unflipped V negate green in custom mapping.
- Under TAAU add mip bias `log2(scale)` to detail maps, never to cut-out masks.

## Dev harness
- `tools/shot.mjs` drives a private headless Chrome on the real GPU: `node tools/shot.mjs --url "/?dev&at=-10,296,8" --out shots/x.jpg [--wait 3] [--gpu] [--eval "js"]`. It takes a machine-wide GPU lock, so only one capture runs at a time. Always capture through it.
- Captures skip the trees unless the url has `&trees` (tree generation used all cores at every load). Once `public/world/trees/library.bin` exists (baked library, owned by the trees builder) they are included again.
- Load the machine lightly: about ten builders share 10 cores. Bakes use at most 5 workers.
- True cost: add `--bench` (unthrottled, full GPU clock) and `&scale=0.6667`. The `gpu` value of a normal 60 Hz capture reads up to 2x too high because the GPU idles down. Baseline 2026-12-26: sky + post 2.96 ms, plus terrain 6.38 ms.
- Fragment shaders have at most **16 samplers** including 3 shadow maps and the air volume. Move slow fields to the vertex stage or use `textureLoad`.
- URL flags: `dev` (skip the install page), `at=x,z,heading[,pitch[,eyeHeight]]`, `only=a,b` / `no=a,b` (modules), `scale=0.75`, `freeze` (no wind, no drift), `hour`, `mood=<biome id>`, `stats`.
- Each builder runs its own Vite port and never stops a server it did not start.

## Budget (M4, 1080p60)
GPU 12.5 ms at the 95th percentile, CPU 6 ms. Terrain 1.5, grass 3.5, trees 2.2, impostors 0.6, small plants 0.7, water 1.0, shadows 1.2, air + sky 1.0, post 2.5.

## Machine etiquette (many builders, one Mac)
- Never render in software (SwiftShader) to get round the GPU queue: it takes six cores and slows everyone. The queue moves in 10 to 15 s steps; do code work meanwhile and put several views into one `--urls` run.
- Prefix long CPU jobs with `nice -n 15`.
- `--bench` numbers are only comparable within one run while others work: always include `?dev&only=player,sky` as the last url and scale by `2.96 / its frameMs`.

## The map (src/map, src/ui/found.js), added 2026-12-28
- `places.js` is pure data and shared by the game, the drawing and the tests: the cut of the sheet, 24 places, 14 areas. The number of a name on the drawing is its place in `NAMES` + 1.
- `public/world/chart/ink.bin` holds six planes, deflated: lines always there, lines only on explored land, names with their small drawings, when each bit of a name is written (0..1), which name a spot belongs to, figures and the question mark. `wash.webp` is the water colour, `paper.webp` the parchment, `people.bin` the travellers (light of each cloth apart, so any dye can be mixed in the shader).
- `chart.js` knows no pictures: a grid of 256 x 256 squares of 16 m. `data` is the live texture: colour, wetness of the ink, rain.
- `page.js` works out its own motion vectors in the space of the eye. With the ordinary ones every letter trembles two kilometres from the middle of the world.
- Thin lines need the mip levels from `inkMips` (root mean square instead of average), else they turn to mist when the map is small on the screen.
- `ctx.map = { open, on, want, toggle, chart }`. Events: `place`, `survey`, `map-open`, `map-shut`. `ctx.net.me.hold = 'map'` tells friends and your own figure.
- `W.spare` in src/people is the place in the shared storage buffer for the two arms that hold the map.

## The coin hunt (src/quest), added 2026-12-28
docs/QUEST.md is the contract. `ctx.quest = { Q, hasMap, travel(), crosses, ring, line(), keeper, still, hud }`, loaded after `map`. What always stands in the land is built by src/places/parts/quest-grounds.js ( before the trees, so that nothing grows there ) and lies in `ctx.questPlaces`. All props share the stone material of src/places/kit-stone.js. State is kept in `walk.quest`, `walk.coins`.

## Walks, menus, journeys (src/core/walks.js, src/core/journey.js, src/ui), added 2026-12-28
- `ctx.walks`: all save states; `.now` is null while visiting a friend, so nothing of one's own is written then. `ctx.journey`: `open(id)`, `begin()`, `visit()`, `home()`, `travel(benchId)`, `put(spot)`. Going anywhere by jump goes through `journey.put`.
- `ctx.snap()` gives a small picture of the current frame. `ctx.bench` is the id of the named bench one sits on. Events: `bench`, `bench-over`, `travelled`, `walk`, `no-walk`, `net-visit`, `net-arrived`, `net-found`.
- `input.grab( dx, dy, press )`: while set, what would turn the head goes there instead.
- `ctx.quality` is set by src/render/quality.js from the settings; the governor still moves the resolution below that.

## Walking together (src/net, src/people, src/audio/voice.js, server), added 2026-12-27
See docs/MULTIPLAYER.md. Up to 8 people, host sets the pace, voices and movement go directly between browsers.
- `ctx.people` draws every person, your own figure too (shadow, reflection, and the right arm while you do something with it). `src/life/walker.js` is only a stand-in when it is missing.
- `src/people/near.js` tells the upscaler where people are: only there it forgets old colours at once. Doing that everywhere doubles the flicker of still views (measured with tools/qa/still-flash.mjs).
- Restart a dev server after adding a module file: the list of modules is read when it starts, an old server goes on without the new part and says so only in the console.

## Camera play (src/track, src/ui/camera.js), added 2026-12-27
**Switched off since the same day.** The module loads only when the dev password was typed into the pause menu ("Unfinished things", src/ui/dev.js). Tests in tools/track open that door themselves (`b.hands()`).
The webcam becomes two hands with every finger, and a head that moves the view. Runs in the browser on Windows and macOS (Chrome, Edge). Nothing is recorded or sent.
- `tracker.js` opens the camera and hires three copies of `worker.js`: one MediaPipe worker per hand (about 18 ms each, side by side) and one for the face (about 10 ms), all on the processor, so the graphics card stays with the world. Each hand worker paints over what the other one follows. If a hand takes over 40 ms it tries the graphics card once and keeps the faster way (`mw.track.speed2`).
- `motion.js` turns 30 uneven readings a second into movement without steps: `take(z, t)` for a reading, `show(now, dt)` for every drawn frame, continuous in place and speed. It learns the camera's own flicker. Where a hand is in the picture and how far away it is are smoothed apart, because the distance flickers. Do not add another smoothing behind it: that only makes the hands late.
- `sort.js` keeps things that are not hands out: the head is painted over, a palm must measure 7 to 13 cm, a new hand must prove itself for three pictures and may not begin on a turning head. A worker that holds on to something wrong is made to let go (`drop` in tracker.js). Broken numbers from the detector are refused in `placeHand`.
- `light.js` repairs the picture before detection: meters face and hands, lifts shadows, averages grain over time where little squares of the picture do not move. Never remove colour: the detector knows hands by skin colour. With nobody found it tries three exposures in turn (a window behind you).
- `solve.js` turns points into joint angles inside human limits. `pose.js` is the only thing the rest of the game sees: 81 bytes with `pack` / `unpack`, meant for other players later. `view.js` draws hands from a Pose and knows no camera, so one `HandsView` per remote player is enough.
- `look.js`: head to `player.look`, added to the camera after everything else. Straight ahead is where the head spends most of its time (a histogram), never one moment. Held clearly to one side the body turns slowly. A face lost while turned away holds the view. `player.sense` runs first in the frame.
- Directions: some programs hand over a mirrored picture. The test asks for the right hand and for a look to the right, and turns things round by itself (`settings.mirrored` per camera, `headFlipX`, `headFlipY`).
- `tools/track/hand.mjs` bakes the hands from the CC0 MakeHuman body: shape (`hand.bin`) and skin (`world/tex/hand_*.mwt`: colour as a share of the chosen tone, relief, roughness; roughness below a quarter means nail).
- `gestures.js`: words such as clap, close, open, palms, frame. Signs that change the walk need both hands held still for a second, because people talk with their hands. `touch.js`: water, plants, stones, butterfly, photo.
- The camera picture is on the page only during setup and while "Show my camera" is pressed. Keep it that way: the game is used for screen recordings.
- `ctx.track.source = (pose) => {}` replaces the camera (tests, replays, remote players).
- Checks: `node tools/track/test.mjs` (numbers, 1 s). With `node node_modules/vite/bin/vite.js --config dev/track.vite.config.js`: `truth.mjs` + `judge.mjs` show the tracker a body whose movements are known exactly (dev/track-truth.html) and measure direction, delay, smoothness and false hands; `appear.mjs` how fast a lifted hand is shown; `tour.mjs [mirror]` that body does the whole guided test in the real game; `look.mjs` which way the view goes; `see.mjs` pictures; `guest.mjs` butterfly, clap, stone, photo. Run them one at a time: together they slow each other and the numbers mean nothing.
