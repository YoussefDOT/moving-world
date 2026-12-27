LIFE-DELIGHTS: finished in src/life, tools/life and dev/life*. The last two full-game captures (Ember Court, the House) showed no console errors or warnings. My Vite on port 5188 is stopped.

WHAT NOW EXISTS
- **Seen working on screen:**
  - Land and air: roe deer, hare (new gallop and sitting pose), hedgehog, chaffinches, red kite, a V of geese, swallows (tiny at that distance).
  - Water: ducks with ducklings and reflections, dragonflies, trout, paper boats.
  - Small things: butterflies, fireflies, dew webs, deer prints.
  - The five paper kites.
- **Walker's shadow, rewritten:**
  - The head sits at the camera, the feet follow the step clock, and planted feet do not slide (0 mm offline at 1.7 to 4.5 m/s).
  - It reads the body builder's `ctx.player.shadowPose.state` and is now a hiker with a small pack.
- **Smears and dots:**
  - The dithered insect wings are gone, and fine fur noise fades out before it gets smaller than a pixel.
  - Butterflies and fireflies left colour trails while the camera stood still. The upscaler keeps old pixels for about a second there. I clear the old picture just behind them, and only at rest, because doing it while walking made dotted patches.
- **One shared material and buffer set** for all animals. The module now loads in about 25 ms, and its pipelines are built behind the loading screen.
- **World seam:** animals keep their place when the walker crosses the 4096 m loop. This is covered by the simulation only.
- **Test tools:**
  - `node tools/life/sim.mjs` runs the whole module on the real map without a screen. It reports NaN, visible pops and CPU time. The last run over all 13 places had one complaint, a trout popping at Lily. I fixed that and re-ran Lily and Lake clean, not all 13.
  - `tools/life/walk.mjs` draws the shadow poses, and `tools/life/stage.js` places an animal for a picture.

COST
- **CPU:** 0.08 ms in the game, against a budget of 0.5.
- **GPU:** life was not among the 18 costliest items in the profile at Linden Lawn, so it costs under 0.24 ms, against a budget of 0.6. On/off frame-time differences were 0.03 ms (Hollow) and 0.13 ms (Lawn). Those runs were limited by the CPU of the busy machine, so they are not a clean GPU figure. All of this was measured before the last small changes.

WORTH VIEWING (in shots/)
- Deer: life_deer3.jpg, life_m2_0.jpg (while turning)
- Ducks: life_m5_1.jpg, life_m4_1.jpg
- Shadow: life_w3.jpg (walking), life_w4.jpg (sitting), life_p1.jpg (golden slope)
- Hare: life_m6_1.jpg (older paw pose; the sky module was broken in that capture)
- Web: life_m3_4.jpg
- Fireflies: life_n1.jpg
- Red kite: life_n3.jpg
- Paper kites: life_m9_2.jpg
- Butterflies: life_p4.jpg

WEAK OR UNVERIFIED
- **Heron:** never seen standing, because reeds or a tree hid it each time. I saw it only in flight, in haze. I tightened where it may stand but did not photograph that.
- **Not seen on screen:** kingfisher, snail, a bird on a branch, bees, swifts, and the spider thread. Falling leaves, the seed puff, and the leaf or butterfly that lands on your knee ran, but I never picked them out in a picture. Moths circle the real lamps by their coordinates, but I did not check them up close.
- **Shadow poses:** jumping, swimming, climbing and sliding were checked only in offline drawings. Lying down was not drawn at all.
- **Walker's reflection:** switched on, but I could not see it in the one lake test.
- **Small animals in tall grass** cannot be seen, so they now choose paths, leaves, stone or short lawn.
- **Sounds** are triggered but nobody has listened to them.

REQUESTS TO THE LEAD
1. **TAAU:** please cancel the still-camera history lock for a few frames where something has just moved away. That would fix these trails for every moving thing, and my workaround could go.
2. **Trees:** `trees.perch()` returned nothing at the two lawn spots I tried, possibly because the baked library lacks the perch points. Birds need them to sit in trees.
3. **Water:** the stream near 472,756 showed strong red and green glare in the distance.
4. **Sky:** `cloudshadow`, `sunshower`, `wisp` and `gust` are scheduled but nobody answers them. Use `ctx.life.on(id, fn)`.
5. **Story:** set `ctx.life.reading = true` while text is on screen, so nothing new starts then.
6. **Dev servers:** configs that ignore `public/world` do not see newly baked files until restarted. That caused the "missing asset .wdp" errors on my port.