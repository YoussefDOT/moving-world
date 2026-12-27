# places-stone: built and checked in the real game. The 0.8 ms GPU budget is NOT confirmed (see Cost).

## What now exists
Eight parts in `src/places/parts/`, all sharing `kit-stone.js` and `stone-geo.js`:
- **stone-tower**: finished. Walls out of view are no longer drawn, the inside is lighter, light leaks closed.
- **stone-boulders**: detail no longer smears on big rocks. Boulders now stand in groups along both stairs, as in reference 9.
- **stone-ways**: slab steps for the Stone Stair (P4) and the stair under the clouds (P22), 9 stretches of field wall (through-stones, hare gaps, fallen spots), and milestones showing the distance to Farwater Bridge.
- **stone-crossings**: Farwater Bridge with its 131 notches, timber bridge, plank bridge, clapper slabs, log, 4 sets of stepping stones, all ford stones.
- **stone-town**: 40 roofless houses, the dry channel, the Parting.
- **stone-mill**: Lily Mill with its turning wheel, and the Cool Room behind a sheet of falling water.
- **stone-lake**: Drowned Road, lamps, Orchard Island.
- **stone-garden**: gate, steps, paving, basin, hoop frames, walls. It also steers the lilies along the paths.

## Checked
- **Walking:** `tools/places/stone-walk.mjs` runs the real player body on the CPU. All 55 walks pass: both stairs, the tower up to the ledge, the bridges, three of the four sets of stepping stones, the Drowned Road, and in and out of all 40 houses. The P23 stones, the log and the fords were not walked. Boulders are not in this test.
- **Closed rooms:** `stone-leaks.mjs` finds no sky through the Cool Room or the tower, apart from doors, slot and open top. The Cool Room did leak before; the same test catches that when I remove the fix.
- **Motion:** pictures taken while walking and turning looked as sharp as the still ones. The wheel's motion vectors look right.
- **Errors:** the last 10 full-game captures with trees had no errors or warnings.

## Cost
- **GPU cost is unknown.** My tool switched stone on and off and read about 0 ms. But hiding the terrain, my control, also read about 0 at most spots, so those rows prove nothing. `stone-cost.mjs` now warns about this.
- **Weaker evidence:** in `profile.mjs` at Stair Town, `places` (stone and wood) went from 1.41 to 0.55 ms. The terrain row also moved, 1.45 to 0.90. Boulders are not in that figure.
- **Load time:** building the stone adds roughly 0.8 s of CPU at load.

## Most important for the lead
**`DynamicDrawUsage` makes three upload an attribute again on every use, changed or not** (`three/src/renderers/common/Attributes.js`, line 162). At the bridge, my boulders alone cost several ms of CPU per frame. After I removed the flag, that cost no longer showed.

The flag is also used in `world/terrain.js`, `flora/treegpu.js`, `flora/impostors.js`, `life/herd.js`, `life/glow.js`, `life/props.js` and `water/parts/` (leaves, stones, lilies, shore, fish, splash). I did not measure those. For buffers that do not change every frame, `needsUpdate` alone is enough. This could be a real part of "it is heavy".

## Worth viewing (`shots/`)
- **Stair:** `fg_s2`, and `fg_s2m` (moving)
- **Water places:** `fg_l1`, `fg_l2`, `fg_m1`, `st_b1`, `st_b2`, `st_p1`, `st_x4`
- **Garden:** `fg_g1`, `fg_g3`
- **Inside:** `st_m3` (mill), `st_t3` (tower), `st_c2` (Cool Room)
- **Wall:** `st_w1`

## Weak or unverified
- The falling water at the Cool Room looks like icicles in a still; I have not judged it in motion.
- The stepping stones above the falls (P18) still look a little like drums.
- The Cool Room is very dark.
- The garden bench stands in the middle of the path.
- P22, P23 and the tower window frames were not looked at closely on the GPU.
- Real skins appear at 22 m. I saw no jump in the pictures, but did not watch it live.

## Requests
1. **Water:** `parts/shore.js` should skip clumps near `DROWNED_ROAD`; its reeds may still stand on the road.
2. **Trees:** low bushes still grow inside some houses (`field.corridor` is 1 there). A quince could stand at `ctx.stoneSlots.quince`; apple trees are missing on the island.
3. **Story:** `ctx.stoneSlots` gives wall positions for S07, S22 and S23. S23 moved because the room follows the real slope.
4. **World:** the water level floats about 0.9 m above the stair at -154, -942.
5. **All builders:** a Vite server whose config ignores `public/` does not serve files added after it started. Restart it if assets are "missing (200)".

I edit the cover maps in memory at load (grass, path distance, ground under stairs and beds), so nothing baked changed. My server on 5186 is stopped.
