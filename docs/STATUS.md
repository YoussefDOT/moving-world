# Where Moving World stands (2027-01-02)

## Twelve people in one walk (2027-01-02)
It was eight. `PEOPLE` in src/core/crowd.js makes room for figures, voices, the map, tea and the upscaler, `MAX` in server/worker.js does so for the room: change both, server first.
On the way: a newcomer calls eleven others at once, so the server lets through 240 messages a second and person instead of 60; friends who arrive at the same moment each have a place of their own ( `ROUND` in src/net/index.js ); ball, jar and rope ask for the hands of six at most ( `hands` in src/quest/ground.js ), else twelve people of whom half look on could not solve them.
Test: `nice -n 15 node tools/net/twelve.mjs` ( 20 s, light on the computer: one real game and eleven walkers without a picture ). Twelve real games at once are too much for 16 GB.
Not checked: twelve real people in twelve homes ( each one sends their voice eleven times, about 0.5 to 1 Mbit/s up ), how the three puzzles feel with many people, speed with twelve in the full world at Full graphics.

## The ground was missing on a friend's Linux computer, and version numbers (2026-12-30)
A friend on Fedora saw grass, flowers and trees, but sky where the ground should be. WebGPU guarantees only 16 textures per shader stage; this Mac offers 48, some Linux drivers no more than the 16. The ground used 18, the water 23, the paper of the map 17: such a material is refused and simply not drawn. Made to happen here by offering the browser only the guaranteed limits: same picture. Waiting for the friend to say it is gone.
Now all three use 16, everything else less, and it looks as before: samplers belong to textures that are read anyway ( src/sky/tex.js, src/water/tex.js ), both cloud maps and the far ranges lie in one picture, waves and foam are layers of one texture. **These three are full: a new texture there means taking one out.**
Test: `node tools/render/limits.mjs` ( 50 s ). Any other test on such a computer: `LEAST=1 node tools/...`.
**Version**: at the top right of the title page. It is the number of commits, so it grows with every push ( vite.config.js ). An ordinary refresh brings a new version; tools/pwa/update-check.mjs presses it.
**Own shadow a late blob** ( reported the same day ): the shadow maps lay round whichever camera a material was last prepared for, and beside still water that was the mirror of the lake. Now always round the walker's eyes ( `camera` in ClipmapShadowNode.js ). Found by reading; NOT yet looked at in the running game, the user was playing: walk to a lake, away again, and look at your shadow.

## The coin hunt: the game loop (2026-12-28, night)
Find a map in the box at any landmark, follow four red crosses, solve what stands there, carry the coin home, set it into the Coin Stone, turn the stone for four new ones. 12 of the 24 places have a ground for it, 12 kinds of puzzle in 4 layouts each = 48 coins = 100 %. Alone or together: everything follows how many people stand there. All about it, with the edge cases and how to test: docs/QUEST.md.
Everything is made of wood, stone, rope, water and weight. New in the land: a flag mast, a map box and a coin drum at the twelve grounds; at the start the Coin Stone, a finger post and a line that gets a pennant for every finished round.
Also new, from the user's list of that evening: the right mouse button turns the open map round, with a mouse picture that says so; a red pointer dot when choosing a bench; "E" is shown at once and every time at benches and everything one can use; the coin on the back of its carrier, with gold light and dust; walking pace 4.5 by default ( an old setting of exactly 2.4 is lifted once ); from the water one climbs back onto the Drowned Road ( src/player/swim.js ).
**Sound of the puzzles** ( 2026-12-29 ): every right part is a dry knock, higher each time, until the drum springs open. See "How it sounds" in docs/QUEST.md.
**Photographs**: 8 takes one ( src/ui/photos.js ): shutter, a print that slides into the corner, a file in the folder for downloads, an album in the menu and on the title page. P looks at the last one.
**Travelling** between benches, "Go to them" and "Go to the first bench" need a map in everybody's hands and no coin on its way.
My choices, ask whether they suit: number 9 hands the coin over, walking is a little quicker while a coin is on its way home, "First walk" saves from before start without a map.
Not checked: how the 21 new sounds sound to a person, more than two real people, a real gamepad ( left trigger shows the map ), a weak computer.

## Menus, save states, travelling between benches, graphics (2026-12-28, evening)
**Save states** ("walks", src/core/walks.js): as many as one likes, in IndexedDB of this browser; the one under way also goes to localStorage every 5 s ( `mw.live` ), because that still works while a page closes. Each has a picture (taken when the menu opens, on a bench, at a new place), its name, last place, share of the map, places found, time walked, date. Copy, rename, throw away. The old single save becomes "First walk" by itself.
**Title page** (src/ui/title.js) over the living world; a click on a photograph lets it grow until one stands in it (src/ui/veil.js). The old gate page only installs and loads now. `?dev&title` shows it while developing.
**The menu** is a sheet of the parchment of the map with six tabs: Walk, Friends, Clothes, Graphics, Sound, Controls. Keys 1 to 6 and arrows turn them, Esc closes.
**Host and join**: Host writes a code of six signs with a pen (src/ui/quill.js, skeleton letters and a broad nib, no font) and copies it. Join takes the six signs, joins by itself at the last one, says so when nobody is there. Both buttons always work. The room server was not changed: the code is the end of a longer room name (src/net/words.js). Links, old ones too, still work.
**One walk, one map**: guests get the map and benches of the host and add to them; it is stored only on the computer of the host. A guest's own walk is put away and comes back afterwards (src/core/journey.js).
**Benches**: 19 new ones beside the paths (src/places/benches.js, found with tools/player/bench-find.mjs), 40 with a name in all. Whoever has rested on one has it on the map. On a bench: hold M or press it shortly, move the pen, click: a while later one sits there. Choosing: src/map/pick.js.
**Clothes** (src/ui/clothes.js): the view turns to a clear spot by itself and back afterwards, one stands there, dragging turns the traveller, outfits go over into each other point by point ( `gone` in src/people ), colours run into the cloth, portraits of the four outfits in the chosen dyes (src/ui/portraits.js), "Surprise me" mixes colours. Test: `node tools/ui/clothes.mjs`.
**Graphics**: Low, Medium, High, Full (= as before, and the default), or each thing by itself (src/render/quality.js).
Tests: `node tools/ui/menu.mjs solo` and `pair` (30 s each, need dev/net.vite.config.js and the room server).
Not checked: how much quicker each level is on a weak computer (only that they switch without errors), a real gamepad and a tablet for choosing benches, how it sounds.
My choices, ask whether they suit: finds of guests are kept in the host's walk; "A while later" as the way to travel; the names of the tabs.

## The map (2026-12-28, second piece of work that day)
Hold M or Tab (View on a gamepad, a button on tablets): the eyes go down and both hands pull a worn parchment open. One can walk with it, look up from it, sit with it. The wheel brings it nearer. Mute moved from M to N.
The loop: walk, and the land comes onto the paper in colour, along your own way, the next time you open it (drops of ink that run out, wet first, then dry). 24 places stand as question marks until one has been there: then a small drawing and the name are written. 14 areas get their names. A height shows more than a hollow, a rest on a bench shows a wide piece at once. All 24 found: the rose of the winds and the title are gilded.
You and your friends stand on it as you are dressed (photographs of the real outfits, one cloth at a time, mixed with the chosen dyes and skin), with an arrow at the feet. Friends see each other read. What one has explored is one's own, in `localStorage` `mw.chart`.
The sheet bends in the wind of the world and of one's own walking, most at the upper corners, hardly in the middle. Rain, spray and wet sleeves leave dark spots that dry; the ink under them runs a little.
The user's words on the way: first a notebook, then "scrap the book, lets make it a paper, same texture". No book.
Code: src/map (index, places, chart, sheet, page, rain, hands), src/ui/found.js. Numbers to turn: `READ` in index.js (how it is held), `LOOK` in chart.js (how far one sees), `HOLD` in hands.js, `weather()` in index.js (wind).
Drawn by `node tools/map/draw.mjs` (5 s, needs Chrome; look at shots/map/full.png), the travellers by `node tools/map/icons.mjs` (needs dev/people.vite.config.js). After a change of the land, the paths or src/map/places.js: draw again. After a change of the outfits: icons again.
Tests: `node tools/map/test.mjs` (1 s), `tools/map/play.mjs` (real keys, 45 s), `tools/net/map.mjs` (two browsers, 20 s; both need dev/net.vite.config.js, the second also the room server).
Cost with the map open: 1 to 3 ms per picture at 1080p, measured while another program used the graphics card.
Not checked: how the four new sounds sound (paper opening and closing, quill, drop on paper), a real gamepad, a real tablet.

## Big things seen from far away (same day)
The user said the tower looks bad from afar. It turned into a bare smooth shell at 150 m. Now real stones to 340 m, then a shell with the same ledge, courses, windows, broken rim and weathering. Two courses that stand out of the wall are new, near and far.
All stone buildings: broad patches and runs of rain in the shader itself (`broad` in dressStone, src/places/kit-stone.js), the same from every distance. Before, the only shading was per stone, and that fades out far away on purpose.
The Elder Tree showed leaves as large as doors at about 300 m when many other trees were near: one of two code paths ignored its limit (`PX` in src/flora/trees.js). Its leaves no longer count against those of the woods.
Mill (520 m before) and the lantern house on the island (460 m before) stay visible to 1300 and 1200 m in a simpler form.
Hands: the wrap of the Scout ends in a clean line, bare wrists run into the sleeves (tools/people/bake.mjs).

## Slopes and sliding (2026-12-28)
The user said walking on slopes was too slow both ways. Up: 86 % of the flat pace at 10 degrees, 69 % at 20, 55 % at 30, 44 % at 40 (was 75, 44, 35, 27). Down: never under 68 % (was 42). One line in `gradeSpeed`, src/player/move.js.
Q (B on a gamepad): a tap is a quick sit, on a slope too. Held on a slope, while falling or while lying after a fall: slide (src/player/slide.js; every number is in `SLIDE` and `RUB` at the top). A and D steer, S brakes, W is a little quicker, Space hops, letting go runs it out. Goes round trunks by itself. From a seat on a slope, holding Q slides on.
Others see it (`slide` was already a state of the 38 bytes, nothing changed in the packets), hear it, see the pressed track in the grass and what flies up (src/people/bits.js). The figure sits when the eye is low (`ride` in pose.js); slipping on ground that is too steep looks as before.
Fixed on the way: the knee of a runner folded backwards on steep ground downhill; the Traveller and the Maghrebi had no legs above the knee under their robes.
Tests: `node tools/player/test.mjs T21`, `node tools/people/check.mjs glide,glidein,glideout,quicksit`, `node tools/net/walk.mjs slide`. The test list runs quicker in parts side by side (T4 and T5 are the long ones).
Not checked: how the slide sounds (nobody listened), a real gamepad.

## Phase 3: walking together (built and put online 2026-12-27)
Rooms, invite links, movement, collisions, proximity voice, four outfits with live cloth, five things to do together. How it works, how to go online and how to test: docs/MULTIPLAYER.md. The camera hands are locked behind a dev password.
Voices: levelled, cleaned and given presence before they are sent (`booth` in src/audio/voice.js), 64 kbit/s, again evened out at the listener. Made-up microphones from -57 to -9 dB arrive within half a dB. Mute with T, note at the bottom, names of who speaks at the lower left, the wrap over the mouth moves with the voice, microphone test in the menu (src/ui/mic.js) plays back what friends hear.
Title page: a filmed loop (tools/icons/film.mjs -> gate.webm, first picture gate.avif), one percentage over download and building, changing words (src/pwa/waiting.js). The files of the camera hands (36 MB) are only fetched when unlocked.
Checked in real browsers on this Mac: two to five people, reload, server gone, no direct line, the built version from link to standing beside each other. Seven people in the full world: about 2 ms more per picture.
Not checked: two different homes, a real microphone, how voices and the new sounds sound, Windows, more than five real browsers.
Tablets: browsers there cannot capture the mouse, so the view follows the pointer itself, goes on turning at the edge of the screen, and a dragged finger looks around (`free` in src/player/input.js, tools/player/tablet.mjs). Tried in Chrome without mouse capture, not on a real iPad.
Known weak spots: legs come up to 4 cm short on stairs and in tight curves (mostly hidden by the robes); a few threads overstretch while swimming, sliding or sitting on a bench; an arm lifted under a closed cloak shows through it for a moment; the hands of a cloaked person pass the cloth without touching it.

## Phase 2: camera play (built 2026-12-27, second round the same day after the user's first try)
Title page "Walk with your hands", or Esc, "Use your camera". Overview in docs/ARCHITECTURE.md, last section.
The user said: a solid base, but the head is too fast and inverted, the hands are late and snappy, the head is sometimes taken for a hand, the hands need a more realistic skin.
Measured with a known body, before -> after: jumps of speed 500-700 -> 95-115 mm/s per frame (true 35-50); delay without the webcam's own 36-56 -> 24-40 ms; a false hand while turning the head 16 % -> 0 % of the frames; view per head degree 1.55 -> about 0.9; turning 44 -> 26 deg/s and only from 13 degrees on.
"Inverted" could not be reproduced as such: tracker and view go the right way. Two real faults that feel like it were fixed (straight ahead taken from one moment, then endless turning; view swinging back when the face was lost). A mirrored camera is now noticed by the test. Two switches in the menu turn the directions round. ASK the user whether it is right now.
Not checked: a real webcam, Windows, glasses or a microphone in front of the face, how the sounds sound.
Tuning knobs: the slider "Hand smoothing" and `Slot` in `src/track/tracker.js` (slow, fast, hi, AHEAD), `GAIN` in `look.js`, `s.goal.set` in `src/track/index.js` (where hands sit in the view), veins and folds in `tools/track/hand.mjs`.
Ideas not built: other players (the Pose is ready for it), hands that swim, scooping water.

## Phase 1, as it was left the same day ("enough for now")
Playable from end to end. Run `npm run dev`, then http://localhost:5173/?dev (skips the install page). Last check: 9 places, no failed module, no error (shots/final_check.jpg).
To resume, read this, then docs/ARCHITECTURE.md, docs/POLISH.md, docs/BUGS.md. The user is careful with usage: work alone, small steps, ask before starting several builders again.

## Finished
Light, cloud shade, weather moments (src/sky/weather.js), paths, land, water (glare, bridge, puddles, tidal flats), stone places, body with saving on every floor, pause menu, memory leak in kit-stone.js.

## In the code but NOT re-tested (builders were stopped before their last check and wrote no report)
- src/flora: clear views, lawn that blends into the distance, needles on conifers, salt plants, bugs 1, 3, 9, 10, 13, 18 of docs/BUGS.md (some may be missing).
- src/places wood parts, src/life, src/audio, src/story: house interior, chairs, bugs 4, 8, 11, 14, 15.
- src/water: bugs 5, 6, 17 and the streaky river at the stepping stones (shots/s5/f_step3.jpg): probably only started.
Quick way to test: `node tools/qa/explore.mjs giants seamcut sit water wild audit` with a server from dev/player.vite.config.js on port 5190.

## Left to do
1. Re-test the list above.
2. Full photo tour (`tools/qa/tour.sh`) and fix what still looks wrong. The Elder Tree as a far landmark was not judged.
3. Speed pass: 60 fps held, but the picture runs at 2/3 to 3/4 resolution at 1080p. A few views cost more (stair -60,-690).
4. Long walk test (`tools/qa/longwalk.mjs`), never run.
5. Production build, install test in a visible window, new pictures for the install page (public/icons/gate.avif, shot-1.webp are old frames).
6. Nobody has listened to the sound: docs/MORNING.md has the list.

## Flashing in the Birch Lake forest (user report and video, 2026-12-27)
Cause, read from the user's video: tree pictures within 50 m asked the shadow map at one single point per height whether the sun reaches them. That map is redrawn every third frame with leaves that had moved, so the answer flipped and a whole tree flashed.
Fix: `SunShade.soft` averages 32 looks over the crown (6 for real leaves), src/flora/treegpu.js, impostors.js; leaves hold almost still in the two outer shadow maps (`calm` in trees.js castTree); `ClipmapShadowNode.advance()` places the maps before the frame, so matrices and maps belong together; the texel grid hangs on a point close by, so a creeping sun does not make it slide.
Measured on about 90 real trees: hard flashes 0.3 to 0.6 per frame before, 0 after; worst jump of sunlight 0.91 before, 0.13 after. Waiting for the user's eyes.
Fixed on the way: raw frame at each change of the picture scale (TAAUNode.js), dust with a hard yes/no sun test (particles.js `glow`).
Tools: tools/qa/still-flash.mjs (standing still, block jumps per frame), flash-live.mjs, flicker.mjs.

## New versions appear by themselves (2026-12-29)
Before, the stored version stayed until every window was closed or the page was hard refreshed. Now the page itself comes from the network first ( stored one after 3 s or offline ), a new worker never waits, and the version before stays stored so that a running walk keeps its files. A page left open looks every ten minutes and renews itself before the walk or on the title page, never in a walk, in company or while somebody types ( `free` in src/main.js ). Test: `node tools/pwa/update-check.mjs <old build> <this build> <later build>`.

## Online (2026-12-27)
Repo: https://github.com/YoussefDOT/moving-world. Every push to `main` builds and publishes https://youssefdot.github.io/moving-world/ (.github/workflows/pages.yml).
The site sits in a folder there, so paths start from `BASE` (src/core/paths.js); at home it is still `/`. `shots/` and `assets-src/` are not in the repo.
