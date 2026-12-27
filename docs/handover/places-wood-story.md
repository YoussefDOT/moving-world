PLACES, WOOD AND STORY: every place on the state list is built, plus the story, and stands in the real map. Checked in the game at the real coordinates. The last full-module loads (spawn hill and Ember Court) gave `failed: []` and no console errors or warnings. An isolated production bundle of the code also built; I did not run the full `npm run build`.

## What now exists
- **Hero bench:** on the brow at (-8, 211), willow to the right, matching reference 1.
- **Other seats:**
  - lawn bench, painted green (reference 7), and hearth bench (reference 5)
  - pines (dry-stone seat), traverse turn, amber, honey, lily log, shaft log, fountain, Elder root
  - two folding chairs over the cloud (reference 2)
  - Seats settle on level, dry ground at load, so a re-bake cannot leave them hanging.
- **Oak swing:** finds its limb by regrowing the same tree from its seed. It moves in the wind, when pushed, and when you sit on it (live seat).
- **Wren's kite:** hangs in the tallest tree near its stone. There is no larch on the map.
- **Birch Dock (reference 11):** boards give and creak. The unfinished bench, plane and shavings stand beside it. I cleared the reeds that blocked the view.
- **North jetty:** 25 m, with a bench, ladder and lamp.
- **Ember Court (reference 10):**
  - walls, a gate with a carved lintel, fire with flames, embers and smoke
  - stepping stones, log seats, plank bench, woodpile, lanterns, broad-leaved plants
- **Lantern Way:** a post lamp about every 27 m along P10.
- **House, repaired:**
  - black patches in the floor, the slit beside the door and sun leaking through the roof and corners are gone
  - the door uses `ctx.addDoor`
  - height marks are on the door frame
  - all four letters are in place; E picks one up and lays it back (tested on one letter)
- **Lampstone Mine:**
  - stone and timber mouth, bend, hall with pale seam and still pool
  - Children's Wall with 27 drawings beside their signs
  - rails, cart, lamps, and an exit to the east
- **The Swimmer:** nine pairs of ribs, vertebrae, jaw and rope fence.
- **30 carved stones:** real cut letters. `src/story/index.js` reveals the words in the ring script first, then in English, after 1.5 s of standing still. They fade when you walk off. C is wired in the UI module; I did not press it in a test.

## Tested by walking (script in the real game)
- House door opens, you go in and out, and the house zone switches.
- Ember gate, dock and jetty: feet exactly on the boards.
- E sits you on the hero bench; the swing carries the sitter.
- The whole mine from mouth to exit: floor error 0, and the mine zone turns on and off.

## Cost
Measured at scale 0.75 with all wooden things shown, then hidden, at 9 spots. The noise is about ±0.5 ms.

| Spot | Added cost |
|---|---|
| House front | 0.54 ms (was 0.84) |
| Mine mouth | +0.76 in the last run, -0.24 in the one before |
| Mine hall | +0.28 |
| Ember, dock, jetty, ribs, inside the House | within noise |

- That is under the 0.8 ms budget, but the mine mouth is not settled.
- Whole frames at these spots were 5 to 14 ms while others used the GPU. At Ember and the House front the frame is still above your 11 ms target, and most of it is not mine.
- CPU for all places is 0.08 to 0.10 ms.
- The three point lights that every lit pixel paid for are replaced by one light that is skipped when no lamp is near (`src/places/wood-lamps.js`).

## Motion
I captured the ember walls, dock, jetty, lantern way, mine mouth, House and first stone while walking and turning 18 degrees per second. The wooden parts stay sharp. Lantern bars, ropes and far ribs are thickened or dropped so they do not fall under a pixel. The only noise I saw was in tree leaves beside a near stone edge. I did not run `?view=velerr`.

## Screenshots: shots/wood_final_*.jpg
hero, ember, dock, jetty, house_inside, letter, lintel, mine_walking, childrens_wall, ribs, swing, lantern_way_walking. Some predate the last small fixes.

## Requests to the lead
1. **Move the spawn.** From (-10, 296) the hero bench is about 20 pixels wide, so it is not really the first thing seen. x -12, z 236, heading 20 gives exactly `wood_final_hero.jpg`. It is set in `SPAWN` in `src/main.js` and in `WORLD.spawn`.
2. **After any map re-bake** run `node tools/places/wood-bake.mjs` (about 70 s). Seats and stones adapt by themselves; house, court, dock, jetty, ribs and mine are modelled on the ground. The mine prints a console line if its tunnel moved.
3. **Fire sound** plays at the centre of Ember Court; the fire is 2 m north. The exact spot is in `ctx.fires`.
4. **Shared data I change at load:** real bench positions are written into `ctx.field.world.benches`, and grass density and path distance into the baked mask, so plants and trees keep seats and views open.
5. **Download size:** my files in `public/world/places` are about 42 MB; the House and Ember Court are the largest.

## Weak or unverified
- Sounds were never listened to.
- Not looked at closely: the kite (small and dark), the traverse-turn and amber seats, and most of the 30 stones (about seven seen up close; S03, S05, S22 and S23 stand free because the walls belong to the stone builder).
- The mine is deliberately dark between lamps.
- The ladders are models only; I did not test climbing out of the water.
- Not built: the player's own blank stone (optional in report 09) and heat haze.
