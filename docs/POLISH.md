# Polish round (2026-12-27): how to work
The whole game runs without errors, at 60 fps, often at full 1080p. This round is about art direction and the last flaws. Contact sheets of the current state: shots/tour_s0.jpg (views 1 to 15), tour_s2.jpg, tour_s3.jpg, tour_w1.jpg, tour_w2.jpg (taken walking), tour_b.jpg. LOOK AT THEM FIRST.
- **Photo tours:** `node tools/shot.mjs --port P --urls file.json` with `[{"url":"/?dev&trees","tour":[{"at":[x,z,heading,pitch],"out":"shots/x.jpg","move":["KeyW",18],"wait":1.2}, ...]}]` takes many places from ONE page load in about 2 s each. Always prefer it. `move` captures while walking and turning.
- Heading: 0 north (-z), 90 east (+x). From A to B: `atan2(bx - ax, -(bz - az))`. Check the sign, it is easy to point the wrong way.
- Judge at full size too, not only on sheets. Compare with the reference photo of the area.
- Never edit files while your own tour runs (the page reloads). Restart your Vite after new files appear in public/.
- Do not make anything slower: measure with `--bench` before and after. Whole frame at most 11 ms at scale 0.75 at full clock.
- Keep what is beautiful. Change with a light hand, verify, stop when it is right.
- Handover reports of the previous builders: docs/handover/*.md.

## State after the first half of the round
- Newer pictures: shots/mood_r2.jpg (24 areas with the new light; the water was missing in that one because of a slip, it is back), shots/mood_z.jpg (9 places, latest). docs/STATUS.md lists what is open.
- The first builders were cut off in the middle of edits. **Begin by reviewing every file you own**: half-written functions, unused variables, features started but not connected, code swallowed by a `//` comment in the middle of a line (three such slips were found: all water had vanished, fish crashed, plants grew inside the mill). Run `node tools/qa/swallowed.mjs` after every edit session; it must report 0. A copy of the project as it was at the start of this session is in /private/tmp/claude-501/s/450820836142/scratchpad/base (read only for you).
- Never write a `//` comment in the middle of a long line. Put comments on their own line.
- The land changed at nine patches (docs/STATUS.md); heights come from the samplers, so re-check things you placed near them.
- Light and moods (src/sky/moods.js), terrain.js and src/render are the lead's.
