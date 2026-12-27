SKY AND ATMOSPHERE: all five fix-list items are done, except three checks that could not be completed: the mine, the cost of the cloud sea, and real video of motion. The last full-game runs (all modules except story and audio, trees on) showed no console errors or warnings.

**Method:** "in motion" below means stills caught while walking and turning at 18 deg/s (some at 40 and 60). Nobody has watched real video of it.

## Fix list
1. **Birch Lake mist.**
   - The wisp cards are deleted. The mist is now density inside the air volume: soft banks that lie on land and water, drift slowly and thin out around the walker.
   - It comes from the world map, so you can see another area's mist from far away.
   - The earlier hotfix had also commented out `ctx.scene.add(...)`, so no particle at all was being drawn. That is restored.
2. **Particles.**
   - Dust, dandelion seeds and fireflies now draw in their own small half-size pass, added after the upscaler. Inside TAAU they left dotted boxes and trails; at the places I checked they are now clean round specks.
   - Leaves stay in the scene and fall only where there are trees.
3. **Cloud edges.** The dither is gone. It came from noise finer than one pixel plus coarse ray steps. Clouds now have clean edges and real shading.
4. **Air volume.** I saw no slices or blocks while turning, even with contrast pushed.
5. **Moods.**
   - All 13 were tuned at their real places against the reference photos, by eye and by brightness percentiles. Cloudsea Ridge, Canola Sea and the forest interior match best.
   - Under trees the sky light is now dimmed, so woods are dark and glades bright.
   - The cloud sea has real heaps, and the sun has a glare.

**Interiors:** the `zone` event works in the house. Exposure goes from 0.55 to 1.02 in about 4 s and back in under 3 s. Colour also calms indoors.

**Teleport:** a jump of more than 40 m now snaps the mood at once.

## Cost (Birch Lake dock, full GPU clock, scale 0.75)
| Part | ms |
|---|---|
| Air volume | 0.93 + 0.13 |
| Clouds | 0.18 average, about 0.37 peak (worked out from per-row timings) |
| Sky dome | 0.35 |
| **Whole module switched off and on** | **1.37** |

- The parts add up to about 1.6 ms.
- My first version of the air volume cost 2.2 ms. Now half the slices are refreshed each frame.
- I took these timings before the last small mood and indoor edits.

## Screenshots worth viewing
All are in `/Volumes/Sigma Drive/Vibe Coding/Moving world/shots/`:
- `f1_s1.jpg`, `f1_s2.jpg`: all moods, except that Hearth Hill, Grey Garden and Ember were retuned afterwards (see `g1_s.jpg`)
- `m5_s1.jpg`: forest interior and motion
- `i3_s.jpg`: house, plus full game in motion
- `m4_-1000_-1400_60_0_mv.jpg`: ridge over the cloud sea
- `skb0_sheet.jpg`: before

## Weak or unverified
- **Mine:** eye adaptation is not tested there. My teleport put the walker on top of the hill.
- **Cloud sea:** its cost is not measured, because that run was limited by the CPU.
- **Seam:** patterns in the air and cloud sea are built to cross the 4096 m seam without a jump. I did not walk across it.
- **Ember Court:** seen without its lanterns, so it still looks dark.

## Requests to the lead
1. **`src/render/TAAUNode.js`:** the reconstruction kernel is sized for output pixels even when motion or the reactive mask forces a high current weight. Pixels without a sample then show a speckled grid.
   - Blending `kernelScale` toward 1 by `max(reactive*4, motionFactor*16)` gave slightly cleaner thin branches. I tested it only through a temporary server and did not edit your file.
   - Compare `x1_user_x0.jpg` (now) with `x1_user_x1.jpg` (changed). It may be part of "the rest artifacts weirdly".
2. **Wrong motion vectors:** `?view=velerr&freeze` is black for sky, ranges and cloud sea. Nearby reeds, pink panicle grass and the willow's strands show errors of a pixel or more while turning (`v1_s.jpg`).
3. **Underwater:** the water module already does this per pixel, so I left `u.underwater` at 0 as an unused hook. Its lake colour is a very saturated green (`f1_s2.jpg`, bottom left).
4. **Missing places in other builders' captures:** a Vite config that ignores `public/world/**` does not see newly baked files, so places report "missing asset". Restarting that server fixes it.

## For other builders
- `sky.addRoom` is removed (nothing used it).
- `air.volumeAt` now already includes the aerial haze.
- Around 23:55 `src/sky/index.js` was broken for up to about two minutes. Captures from then that say "module sky failed" can be ignored.

My servers on 5183 and 5177 are stopped, and I left 5173 alone.
