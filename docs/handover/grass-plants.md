GRASS AND PLANTS: FINISHED, with two costs over budget. Checked in the real game with all modules on, at its real places. No console errors or warnings.

## Fix list
1. **Calm rings while walking.**
   - Blades have a fixed rank against a slowly moving threshold, so they grow and sink instead of blinking.
   - The minimum drawn width is about 1 internal pixel at the feet and 1.4 far off, with blunt tips.
   - Colour, normal and shade settle into the ground colour from 12 to 46 m. No random dither anywhere.
   - I see no ring borders.
   - Shimmer left after removing camera motion, walking, old code against new on the same core: spawn middle distance 10 to 20 % lower, amber hill 5 to 35 % lower, Hearth Hill 5 to 8 % lower. Measured before the last small trims.
   - Motion vectors of blades and plants are right; only silhouettes show an error.
2. **Paths and views clear.**
   - The first pond moved away in the new bake.
   - Reeds now stand only in still water at least 20 to 40 cm deep close by.
   - Tall plants keep 2 to 3 m from paths. Every bench has an open view window, so the dock looks out over the lake again.
3. **Density at the feet.** Grass closes right up to the path edge, on both sides of the spawn path.
4. **Sparkle against water and sky.** Tips, stems, petals and far flower heads also have a minimum pixel width.
5. **`ctx.plants.at(x, z)`** returns `{ d, h, height, kind }`: one reused object, about 1 microsecond, no allocations. `height` equals `h`, because the sound module reads that name. `'bush'` here means heather only; real shrubs come from `ctx.trees.foliageAt`.
6. **The brief, all areas.** New or redone:
   - closed canola sea with a sharp field edge
   - lily beds round the fountain
   - moss cushions and fallen leaves
   - gust waves of light over far fields
   - a pressed trail that stays some seconds
   - far ground lit like the grass on it, so the grass no longer ends in a line at golden hour

## Cost
`tools/profile.mjs`, scale 0.75, everything on. My draw figures leave out the compute passes, about 0.3 to 0.5 ms more.

| Place | Whole frame | Grass | Small plants |
|---|---|---|---|
| Spawn (slope facing you, worst case) | 10.8 ms | 3.3 ms incl. shadows | 0.8 ms |
| Amber bench | 10.0 ms | 0.9 ms far blades; near blades not listed | 1.2 ms |
| Canola | 11.35 ms, over your 11 ms | about 1.4 ms | 2.3 ms |

- **Over budget:** grass at spawn (3.3 plus compute against 3) and small plants in the canola and on the amber hill. More cuts would be visible.
- The canola and amber rows predate or postdate one small near-blade trim, so compare them loosely. Single readings vary by about 0.3 ms.
- All plants are now 2 to 12 draw objects, about 34 before at spawn.

## Pictures (`/Volumes/Sigma Drive/Vibe Coding/Moving world/shots/`)
- Taken while walking and turning: `grass_final_spawn_walk.jpg`, `grass_final_amber_walk.jpg`, `grass_final_lake_walk.jpg`
- `grass/before_after_walking.jpg` (old left, new right)
- In `grass/`: `final_dock_bench.jpg`, `final_grey_garden.jpg`, `final_canola_inside.jpg`, `final_hollow_pink_grass_walk.jpg`, `final_hearth_walk.jpg`, `final_spawn_path_walk.jpg`, `final_closeup.jpg`

## Files
- Mine: `src/flora/` GrassField, PlantField, grass, plants, env, tint, trail, flowers, species.
- **One edit outside my files:** `src/world/terrain.js` builds its material as `tintMod?.GroundMaterial ?? MeshStandardNodeMaterial`. Please keep it; without it far meadows turn pale and the grass edge shows.
- New tool: `dev/grass-tour.html` with `dev/grass.vite.config.js` takes many pictures from one page load. My server on 5185 is stopped.

## Weak or unverified
- Flowers switch to a simpler mesh at 3 to 7 m. Heads no longer jump, but I did not film the switch.
- The Stone Stair meadow is the plainest area.
- Moss up close is only decent.
- Brushing sounds and resistance: I checked the numbers, not the sound or the feel.
- I never captured the wide open Lily Hollow pond or the shores of Farwater Mere.

## Requests to the lead
1. **Water:** `src/water/parts/shore.js` plants its own reeds within 62 m. It should respect the same bench windows (`clearAt` in `src/flora/env.js`), or leave tall reeds to me.
2. **Sky:** dust and pollen show as small clusters of white pixels over dark grass, for example at spawn. This may be the user's "dust particle gone wrong".
3. **`tools/shot.mjs`:** full-size PNG captures kept failing with "did not answer in 12s", while JPGs worked. I suspect a message size limit, not proven. Use `.jpg`.
4. **Performance:** the canola frame is over 11 ms. There the profile lists "Tree leaf shadow 0" at 3.3 ms and life at 2.1 ms.