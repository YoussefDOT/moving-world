TREES: finished and checked in the full game with every module on. No console errors or warnings in the last full run. One target is missed: the densest wood costs about 4.5 ms, not 2.8.

## Fix list
1. **Spawn willow:** the square of dots is gone. The tree is a new model, an old white willow like reference 1, leaning towards the bench.
2. **Far tree pictures:** rewritten in `impostors.js` with no noise per frame or per pixel.
   - Each card shows one baked view, bent by the rounding of the crown. Views, and the change from tree to card, swap leaf-sized clumps that are fixed to the tree.
   - 12 views around instead of 8, sharper pictures, real depth on the nearest cards.
   - `velerr` is black for trees and cards while walking.
3. **Placement:** 0 trees in water and 0 on paths on the current map. There is a shore margin per species, and room is kept beside every path, wall and boulder. Hand-set trees move to the nearest dry spot or are dropped; the blossom near 873,-260 is dropped.
4. **Hollow of Light:** a wood you walk through, best at 962,-149 heading 296. The shaft bench at 905,-196 still looks over a pond, because the map puts one there.
5. **Birch Lake (470,980):** clean in the walking captures. An old bug went with it: all bark was drawn inside out.
6. **Load:** trees now read in about 0.5 s; my test pages (some modules off) were ready in about 3 s instead of 12. Models are baked in `public/world/trees/library.bin` (46 MB). A new map needs no new tree bake.
7. **`ctx.trees`:** `foliageAt(x,z,y)` (y = world height) returns `{ d, density, kind }` in about 1.4 µs, plus `canopyAt` (also `canopy`), `perch`, `trunksNear` and `around`. None allocate, and the usage is in the head of `trees.js`. Trunks, logs and hedges are colliders through `addProvider`. The walker went round a slim trunk; pushed dead-centre into a thick linden he had not got past it after 2.6 s. That slide belongs to the body builder. I did not hear the rustling.
8. **Rest of the brief:**
   - All species are in, with thinner twigs and new birch and pine bark.
   - The Elder Tree has roots that follow the ground and an arch, and a gold-green crown. It is good at 1 m and at 717 m.

## Measured cost
Trees with shadows, including the terrain's share of the shadow redraw. Scaled by the sky reference (2.96 / 2.66 ms); expect ±0.4 ms.

| View | Scale 0.667 | Scale 0.75 |
|---|---|---|
| Birch Lake 470,980 | 3.1 ms | 3.6 ms |
| Hollow walk | 3.2 ms | not measured |
| Dense wood 760,-60 (worst) | 4.5 ms | 4.7 ms |

- Before my work the lake view measured about 9.6 ms for the same parts, unscaled.
- CPU is about 0.4 to 0.7 ms per frame.
- GPU memory: 369 MB for the cards and 116 MB for the models.

## Pictures worth viewing (in `/Volumes/Sigma Drive/Vibe Coding/Moving world/shots/`)
- `trees_b0_lakemv.jpg` (before) against `trees_final_lake.jpg` (after), both taken walking and turning
- `trees_final_sheet.jpg`
- `trees_final_hollow.jpg`
- `trees_q_bark.jpg`
- `trees_n_lily.jpg`
- `trees_g_elder12.jpg`
- `trees_m_spruce.jpg`
- `trees_s_town.jpg`
- `trees_ve2_wood.jpg`

## Weak or unverified
- **Elder Tree at 1.2 km:** not confirmed. From the stair pines (1.3 km) I could not make it out against the forested hill behind it. I cut a gap in the woods for that view, for the tower ledge and for one spot in the Hollow; from the tower the gap looks slightly artificial.
- **Motion:** judged from single captures while walking, not from video.
- **Far cards** do not sway.
- **Not tested:** crossing the world seam, and the baked library in a real install. The production bundle does build.
- **SwiftShader:** I ran one compile check on it before I saw the new rule against it, and none since.

## Requests to the lead
1. **Shadows:** try `every = [1, 3, 8]`, and refresh the inner map every second frame while the walker stands still. Shadows are the largest remaining cost in woods.
2. **`colliders.js`:** `addProvider` should clear the `tiles` flags. Tiles looked at before a provider is added are never asked again. I work round it in `trees.js`.
3. **Captures:** `library.bin` now exists, so captures on every port include the trees again.
4. **After changing tree shapes** in `treegen.js`: raise `GEN`, then run `nice -n 15 node tools/trees/bake.mjs` (12 to 25 s). `node tools/trees/map.mjs` checks placement after a new map.

My server on port 5184 is stopped.