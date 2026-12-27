# 03 - Terrain and world design

Date 2026-12-26. Target: three 0.188 WebGPURenderer + TSL, Chrome 159, base Mac mini M4, 1920x1080 @ 60.

Tags: **[GPU]** ran on this M4 in real three 0.188 / Chrome 159. **[CPU]** computed in Node from the actual world function. **[SRC]** read in installed three source or the cited source code. **[WEB]** stated by a cited page. **[INF]** my design judgement, untested.

## 0. Files next to this report

| File | What it is |
|---|---|
| `03-terrain-world.proto.mjs` | The whole world as data + pure functions: ridges, hills, bowls, pads, lakes, rivers, paths, corridors, biomes, height, water, erosion, path solver, CDLOD select. Copy it into the game. **It is the source of truth if a number here differs.** |
| `03-terrain-world.tsl.mjs` | Terrain geometry, CDLOD vertex morph, hex tiling, height blend, cliff projection, wetness, as one three material **[GPU]** |
| `03-terrain-world.check.mjs` | Tests: visibility matrix, path grades, lake containment, river direction, crossings, LOD cracks, sun clearance. `node 03-terrain-world.check.mjs --stats --res=4`, plus `--map`, `--views`, `--bench`. Rerun after **every** map edit |
| `03-terrain-world.map.png` | Labelled relief map, rendered from the real height function |
| `03-terrain-world.views.png` | 14 framed views raymarched from the real heights (grey-box, no plants). Order: WillowCrest, TowerLedge / EveningGap, CanolaMid / CloudBench, HoneyBench / HearthBench, FernGap / LakeDock, Spawn / BoneFlat, HollowMid / ShaftWalk, AmberMid |
| `03-terrain-world.gpu.jpg` | Screenshot of the TSL terrain running on the M4 |

## 1. Decisions in one screen

| Topic | Decision |
|---|---|
| World | 4096 x 4096 m heightfield, walkable about 3 x 3 km, hand-authored. 12 biomes + 1 pocket. 16.0 km of paths, a 10.7 km grand loop (112 min at 1.6 m/s) **[CPU]** |
| Generate where | **At build time in Node**, shipped as compressed tiles. The map is fixed, so nobody should wait for a bake. The same module runs in a worker for live editing at 8 m (0.9 s) |
| Resolution | Height 1 m, 4096². Paths, shores and wetness as **distance fields** at 2 m, which stay sharp because distance interpolates linearly |
| Erosion | Rune Skovbo Johansen's point-evaluated erosion filter (2026), not a simulation |
| Mesh | CDLOD quadtree: 16 m leaf, 32x32 quads, 7 levels, one instanced draw. 0.5 m triangles near the feet |
| Shading | Hex-tiled ground + side-plane cliffs + height blend + 3-scale macro noise. Past 110 m use the layer's mean colour, never a tiled texture |
| Cost | **1.95 to 2.41 ms** full 1920x1080, terrain material alone, no shadows, no detail normals **[GPU]**. About 1 ms at the 1280x720 scene size of report 01 **[INF, scaled]** |
| Sun | **One fixed azimuth, 290 deg (WNW)**. Agrees with report 05. Every authored viewpoint is sunlit at its target elevation **[CPU]** |
| Biome borders | Weights at the camera drive light and grade, weights at the *fragment* drive ground, plants and air |
| Far terrain shadow | One R8 horizon-angle map. Works for every sun height because the azimuth never changes |

## 2. What the references ask for

All 12 viewed. Hex values are k-means centres measured from the files (top / middle / bottom third) **[CPU]**.

| # | Image | Composition to copy | Measured colours | World place |
|---|---|---|---|---|
| 1 | Bench on a crest, willow right | Eye low, slope in shade, bench on the skyline, 70 % sky | sky `#76a0be`, cloud `#d2cfd9`, lit grass `#626c40`, shade `#1e251f` | Willow Down, the spawn |
| 2 | Two chairs above cloud | Flat amber foreground, cloud band, 3 grey ridges that barely differ | ridges `#99a2a5` `#acb3b3`, sky `#dad4c9`, turf `#7d6037` `#334133` | Cloudsea Ridge |
| 3 | Yellow field, pink dusk | Horizon at 70 %, flowers up to waist, blurred foreground | sky `#b7acad` `#d9b2a0`, flowers `#855e21` `#a58264` | Canola Sea |
| 4 | Golden hillside, motion blur | Diagonal slope, dark valley behind, low key | grass `#6c5534` `#6d5434`, dark `#222a24`, median luminance only 0.043 | Amber Slopes |
| 5 | Bench over a valley, house | Bench left, tree + house right, near-white sky | sky `#fefbd7` `#f5dda5`, ground `#503b05` `#7b520f` | Hearth Hill |
| 6 | Misty forest, one shaft | Dark frame trees, one warm pool, cool distance, pink grass | warm `#beaf91` `#938c7a`, cool `#4a4f54`, dark `#081216` | Hollow of Light |
| 7 | Bench from above | Two huge shadow masses, one lit gap | shade `#17241f`, lawn `#636e40`, leaf `#73784f` | Linden Lawn from the tower |
| 8 | Foggy formal garden | Path leads to a fountain, dark vine frame, hedges fade | fog `#9a9fa4` `#dadcdd`, dark `#2b2b2e`, saturation 0.08 | Grey Garden |
| 9 | Stone steps, pines | Steps zigzag up, boulders both sides, pines on the skyline | stone `#c8c8bf` `#869183`, green `#586259` `#2e3b2e` | Stone Stair |
| 10 | Gravel, lanterns, fire | Stepping stones pull the eye to the fire | gravel `#837469` `#b5a291`, dark `#312921` | Ember Court (pocket) |
| 11 | Dock, birches | Dock from the lower corner, sun through left leaves | water `#4b4730`, leaves `#82784c` `#9e8b53`, sky `#dfdcd7` | Birch Lake, east dock |
| 12 | Lily pond, falls | Pads fill the lower half, two-step falls in the dark back | dark `#10110f` `#25251e`, pads `#72755e` `#9e9f83` | Lily Hollow |

Shared trait: **8 of 12 have a median linear luminance under 0.13**. Dark, simple foreground masses with one bright idea. Do not light everything.

## 3. Design research, turned into rules

**Breath of the Wild, CEDEC 2017**
- Triangles give a choice (over or around) and reveal slowly. People look at the tip, so put rewards there or mislead with it. Rectangles hide completely. Trapezoids block the view and suggest something on their flat top **[WEB: gist, Famitsu]**.
- Large = landmark. Medium = blocks the view behind it. Small = keeps the hands busy **[WEB: gist, Famitsu]**.
- First attempt: towers as points, paths as lines. Players felt led and stuck to roads. Fix: many structures ranked by visibility that pull in different directions ("gravity"). Pull depends on size, distance, player taste and time of day **[WEB: gist, Famitsu, Game Watch]**.
- Mountains were cones so big and small triangles show together from any route. Designers *walked* the map at real speed instead of flying **[WEB: Game Watch]**. Real Kyoto was the ruler for distance and density.
- The articles give **no** triangle sizes or spacing in metres. All metre values below are mine.

**Others**
- *The Witness* (Fletcher Studio): geology first, then soil and plants. **Let one or two dominant species cross each border.** Pick viewpoints at thresholds and symbolic moments, frame the subject, screen the rest. A single odd plant or stone pulls people. Several past civilisations layered in the land. Invisible walls at water and cliffs **[WEB]**.
- *Firewatch*: 23 tree models, about 4,600 placements. Trees fill half the screen. Shapes get simpler with distance **[WEB: PC Gamer]**. Bold colours in separate bands build depth, fog helps **[WEB, search summary]**.
- *Journey*: the mountain is always in view and seems never to get closer. The palette follows an authored emotional curve **[WEB, search summary]**.
- *Shadow of the Colossus*: design by subtraction. Long empty travel is the pause, not a flaw **[WEB, search summary]**.
- *Dear Esther*: the environment is a main character **[WEB: PCWorld]**. *Rapture*: no markers or HUD, guidance the player does not notice **[WEB, search summary]**.
- *Ghost of Tsushima*: huge fields of a single flower, few species per biome **[WEB, search summary]**.
- *Witcher 3*: something worth noticing about every 40 s **[WEB, second hand]**.

**Our rules [INF]**
1. **Beat spacing at 1.7 m/s.** Small (odd stone, stream, fallen log, bird): every 60-90 m. Medium (bench, rune, bridge, framed gap): every 200-350 m. Large reveal: every 600-900 m. Between them, let it be empty.
2. From every viewpoint 2 to 5 named landmarks at most, never all. The Hearth bench is the one exception: it shows the whole walk.
3. Every crest hides the next thing until the last 10 m.
4. Each biome: 1 dominant colour, 1 dominant plant, 1 accent under 5 % of pixels.
5. Every landmark is seen first small, then **lost**, then found big.

## 4. The map

+X = east, +Z = south (so -Z is north), Y up, metres, origin = map centre. Compass headings: 0 N, 90 E. Conversion: `dir = ( sin h, 0, -cos h )`, camera `rotation.y = -h`.

### 4.1 Biomes

`radius` normalises distance. Weights: `softmax( -11 * d_i / r_i )` on a position warped by 300 m x fbm (480 m wavelength, 5 octaves).

| id | Name | Centre x,z | r | Ground y | Sun elev target | Mood in report 05 | Area ha **[CPU]** |
|---|---|---|---|---|---|---|---|
| down | Willow Down | 0, 250 | 330 | 63 | 34 | 1 | 42 |
| lawn | Linden Lawn | 130, -230 | 330 | 46 | 42 | 7 | 43 |
| stair | Stone Stair | -190, -720 | 310 | 65 | 46 | 9 | 50 |
| cloud | Cloudsea Ridge | -430, -1190 | 360 | 206 | 14 | 2 | 87 |
| amber | Amber Slopes | -870, -560 | 360 | 92 | 11 | 4 | 83 |
| canola | Canola Sea | -1040, 110 | 400 | 40 | 6 | 3 | 82 |
| hearth | Hearth Hill | -1050, 830 | 380 | 124 | 10 | 5 | 89 |
| lake | Birch Lake | 80, 920 | 460 | water 14 | 13 | 11 | 123 |
| bone | Whalebone Flats | 1090, 1010 | 400 | 34 | 24 | 13 (new, 6.3) | 91 |
| lily | Lily Hollow | 740, 420 | 260 | water 26 | 40 | 12 | 31 |
| hollow | Hollow of Light | 860, -170 | 360 | 42 | 20 | 6 | 79 |
| grey | Grey Garden | 1110, -830 | 340 | 85 | 38 | 8 | 106 |
| *pocket* | Ember Court | -430, 690 | 110 | 27 | sun x 0.25 | 10 | overlay on lake / hearth |

Loop order: down > lawn > stair > cloud > amber > canola > hearth > ember > lake > bone > lily > hollow > grey > stair. Bright, then cool, gold, dark, pale, dark, white. Neighbours always differ in both lightness and hue.

### 4.2 Ridges, the hide-and-reveal machinery

Profile `t = d/w`: `mix( (1-t²)², (1-t)^1.7, s )`, joined by smooth max with `k = 16 * saturate( 5 * profile )`. **k must reach 0 at the foot**, or every ridge leaves a visible step (I hit this). Two half-widths make one flank long and the other steep. Points are `x,z,crest y`.

| Ridge | Half-width + / - side | s | Points |
|---|---|---|---|
| Spine | 640 / 430 | 0.45 | -1650,-1230,235 · -1080,-1400,268 · -720,-1330,232 · -430,-1240,212 · -140,-1330,258 · 180,-1360,322 · 560,-1420,356 · 900,-1430,332 · 1280,-1370,285 · 1650,-1180,250 |
| EastWall | 300 / 300 | 0.45 | 1650,-1180,250 · 1560,-650,205 · 1590,-60,182 · 1530,520,150 · 1600,1100,128 · 1540,1600,112 |
| SouthWall | 300 / 300 | 0.35 | -1700,1500,128 · -1000,1560,126 · -560,1500,112 · -340,1540,92 |
| SouthWallE | 300 / 300 | 0.35 | 320,1540,92 · 640,1560,122 · 1100,1600,116 · 1540,1600,112 |
| WestLip | 220 / 260 | 0.10 | -1500,-900,96 · -1560,-300,70 · -1520,300,62 · -1560,800,84 |
| EveningDivide | 560 / 250 | 0.30 | -600,-1080,214 · -560,-760,196 · -520,-470,160 · -470,-220,112 |
| EveningLow | 260 / 220 | 0.25 | -470,-220,112 · -420,-60,82 · -395,45,58 · -375,180,80 · -360,330,84 · -320,480,62 |
| FernRise | 210 / 190 | 0.25 | 550,-500,98 · 530,-340,102 · 514,-150,84 · 505,-12,58 · 500,150,84 · 480,340,70 |
| WillowDown | 160 / 165 | 0.10 | -260,300,58 · -120,222,68 · 0,206,73 · 130,232,68 · 260,310,58 |
| GardenScreen | 210 / 190 | 0.30 | 860,-560,96 · 970,-520,120 · 1085,-510,112 · 1300,-480,136 |
| GullRidge | 190 / 190 | 0.30 | 660,745,46 · 760,710,66 · 900,760,72 · 1040,650,58 · 1180,600,84 · 1300,600,96 |

The low points are the point: **Evening Gap** (-395, 45) and **Fern Gap** (505, -12) are the two doors out of the centre.

Hills: HearthHill -1080,850 r430x360 y124; TowerHill 330,-430 r270x215 y84; TowerCrag 304,-404 r74x60 y101 (steep, power 5); LakeScreen -20,398 r170x72 y66 (hides the lake behind the spawn); OakKnoll -1190,60 y52; BoneHead 1180,1130 y58; Lookout -160,640 y40; EastKnoll 1180,180 y78; SouthKnoll -640,1180 y66; BrimKnoll 760,1180 y52.
Bowl: CloudBowl -430,-1590 r380x340 down to y60. It cuts the land away 60 m north of the cloud bench. Without it the plateau hides the cloud sea (I hit this too).

### 4.3 Water

| Lake | Level | Max depth | Shape |
|---|---|---|---|
| Birch Lake | 14.0 | 9 m | 6 merged circles, 25.8 ha, contained by its shores **[CPU]**, island at 95,985 |
| Lily Pond | 26.0 | 2.2 m | 4 circles, 1.27 ha, contained **[CPU]**, islet at 752,478 |
| Grey Basin | 85.6 | 0.6 m | circle r 4.2 at 1110,-830, fountain |

Rivers: water height is **solved downstream** as `min( previous - 0.004 * step, land - 0.5 )`, pinned at pools and falls. Result: never uphill, never above its banks **[CPU]**. `y` is water height, `w` is width.

| River | Course |
|---|---|
| Hush | 250,-1010 y164.7 w2 · 330,-880 y88.9 · 470,-790 y56.9 w3.2 · 640,-700 y52.5 · 720,-520 y51.7 · 760,-330 y42.2 w5.6 · 830,-150 y41.5 · 815,60 y39.3 w6.8 · 785,220 y37.0 · 752,340 y31.4 · 745,398 y30.6 w9.2 · **falls** 744,402 y28.6 · 741,415 y28.4 · **falls** 740,419 y26.0 w12 |
| HushLow | 722,515 y26 w6 · 660,600 y25.6 · 560,680 y25.1 · 450,770 y14.6 w8.8 · 350,850 y14. A 10 m drop in the last wooded ravine: rapids, a loud sound beacon |
| Thread | -700,-720 y170.2 w1.4 · -790,-560 y111.5 · -830,-330 y79 · -780,-60 y58.8 · -690,180 y38.4 · -590,400 y34.3 · -505,600 y33.4 · -400,790 y26.1 w5 · -300,860 y14 |
| Outflow | 10,1170 y14 w12 · -10,1280 y13.2 · -15,1420 y12.6 · -10,1700 y11.5 · 0,2047 y1 |

Crossings to build **[CPU]**: plank bridge -738,64 (span 5 m); stone slab -462,691 (6 m); timber bridge 455,760 (11 m); arched bridge -7,1290 (13 m); stepping stones 812,53 (8 m) and 828,-152 (8 m); log 409,-826 (5 m); stepping stones above the falls 757,338 (9 m).

### 4.4 Paths

way = 1.8 m beaten earth, track = 1.0 m, gravel = 1.8 m + stones, stair = 2.8 m. Heights are smoothed, then clamped to a maximum grade with junctions shared: way 19 %, track 25 %, gravel 12 %, stair 42 %. Measured worst grades 21 / 27 / 12 / 42 % **[CPU]**.

| Path | Kind | m | y | Climb | Nodes x,z |
|---|---|---|---|---|---|
| P1 First Rise | way | 528 | 54>46 | +24 -32 | -10,296 · -16,266 · -4,232 · 8,204 · 34,168 · 64,110 · 60,70 · 95,-30 · 118,-120 · 130,-200 |
| P2 Tower Wind | track | 832 | 46>96 | +52 -2 | 130,-200 · 120,-290 · 150,-400 · 205,-500 · 300,-555 · 400,-530 · 455,-450 · 420,-370 · 370,-385 · 322,-404 |
| P3 To the Stair | way | 430 | 46>50 | +11 -7 | 130,-200 · 60,-300 · -30,-390 · -90,-470 · -130,-540 |
| P4 Stone Stair | stair | 730 | 50>139 | +90 -1 | -130,-540 · -190,-590 · -120,-640 · -60,-690 · -120,-740 · -210,-760 · -260,-810 · -200,-860 · -130,-900 · -170,-960 |
| P5 Ridge Traverse | track | 860 | 139>212 | +92 -20 | -170,-960 · -250,-972 · -330,-1000 · -270,-1050 · -350,-1080 · -420,-1062 · -385,-1130 · -430,-1200 · -525,-1190 · -590,-1115 · -650,-1050 |
| P6 Amber Fall | track | 1178 | 212>37 | +15 -190 | -650,-1050 · -700,-960 · -660,-860 · -700,-760 · -790,-690 · -860,-600 · -900,-480 · -880,-360 · -930,-250 · -950,-120 · -980,0 |
| P7 Canola Furrow | way | 905 | 37>112 | +83 -7 | -980,0 · -1010,110 · -1060,230 · -1040,350 · -1100,450 · -1180,540 · -1170,640 · -1100,700 · -1015,758 |
| P8 Evening Gap | way | 1065 | 41>37 | +30 -34 | 60,70 · -80,60 · -210,70 · -320,30 · -395,45 · -520,40 · -680,60 · -830,60 · -980,0 |
| P9 Hearth Lane | way | 708 | 112>27 | +4 -90 | -1015,758 · -965,800 · -900,880 · -790,890 · -680,840 · -600,760 · -520,700 · -430,690 |
| P10 Lantern Way | gravel | 556 | 27>28 | +10 -10 | -430,690 · -350,720 · -270,740 · -180,715 · -90,690 · 10,690 · 110,700 |
| P11 Lee Descent | way | 772 | 72>28 | +1 -45 | 8,204 · -70,225 · -170,300 · -215,395 · -170,490 · -80,570 · 20,640 · 110,700 |
| P12 Birch Shore | way | 1195 | 28>14 | +21 -35 | 110,700 · 250,690 · 370,715 · 455,760 · 480,860 · 470,980 · 400,1100 · 280,1210 · 130,1275 · -10,1290 |
| P13 Gull Pass | track | 843 | 22>40 | +45 -28 | 480,860 · 620,850 · 760,810 · 890,765 · 980,840 · 1050,930 · 1110,1020 · 1150,1085 |
| P14 Hush Walk | track | 1239 | 18>42 | +46 -22 | 455,760 · 520,650 · 600,570 · 665,510 · 672,430 · 690,360 · 715,260 · 742,140 · 780,70 · 850,40 · 935,10 · 1000,-50 · 995,-120 · 900,-190 |
| P15 Fern Gap | way | 749 | 46>43 | +20 -23 | 130,-200 · 260,-150 · 390,-60 · 505,-12 · 620,-40 · 720,-90 · 800,-140 |
| P16 Mist Climb | track | 776 | 43>82 | +88 -49 | 800,-140 · 900,-190 · 960,-270 · 960,-370 · 1030,-440 · 1085,-510 · 1070,-600 · 1110,-690 · 1110,-770 |
| P17 Gate Loop | track | 1354 | 82>139 | +90 -33 | 1110,-770 · 1000,-840 · 860,-850 · 720,-800 · 590,-760 · 470,-800 · 340,-850 · 180,-860 · 20,-880 · -90,-930 · -170,-960 |
| P18 Rib Return | track | 1020 | 33>42 | +45 -36 | 1050,930 · 1180,860 · 1230,760 · 1150,670 · 1040,650 · 960,560 · 900,480 · 840,410 · 790,390 · 715,260 |
| P19 Honey Spur | track | 205 | 112>120 | +11 -3 | -1015,758 · -1085,790 · -1150,826 · -1200,846 |
| P20 Dock Spur | track | 59 | 22>16 | -6 | 480,860 · 462,886 · 440,902 |

P5 and P6 cut up to 15 m and 11 m into steep flanks. Dress those two spots (-298,-1026 and -660,-863) with cut rock, or bend the path.

### 4.5 Landmarks

| Landmark | x, z | Ground y | Size | Notes |
|---|---|---|---|---|
| **Broken Tower** | 300, -400 | 98.5 | 46 m tall, 12 m wide | The wayfinders' lookout. Open spiral stair to a ledge at +19 m |
| **Elder Tree** | 1010, -300 | 42.4 | 96 m tall, crown 80 m, trunk 9 m | A real tree species scale (redwoods pass 110 m). Walk under a root arch |
| **The House** | -1018, 735 | 112.2 | 9 m ridge | Smoke and one warm window. Enterable |
| **Whale ribs** | 1050, 950 | 33.3 | 9 rib pairs, 13 m tall, 42 m long | Axis heading **358**: walking inside, the ribs frame the Elder Tree |
| Notch / Spine | -140..560, -1400 | 258-356 | skyline | Always the north wall |
| Lone oak | -1190, 60 | 52 | 14 m | Only tree in the canola |
| East dock | 424, 908 | 14.5 | 12 m deck, heading 282 | Shore is 4 m further west. Sun is 8 deg off axis |
| North jetty | about 105, 768 | shore | rowing-size, broken end | Island lantern view. 46 m of bank below the path |
| Island lantern | 95, 985 | 16 | 7 m post | Lit in the evening |
| Lily falls | 741, 415 | 25.5 | two steps, 2.0 + 2.4 m | |
| Garden gate / fountain / yews | 1110, -770 / -830 / -880 | 82-85 | 3 / 2.2 / 16 m | One axis, heading 0 |
| Mine mouth | 1150, 1085 | 39.6 | 2.6 m portal | Under BoneHead |

### 4.6 Sightlines, computed

`check.mjs` casts every ray against the real terrain, plus 16 m canopy in the two dense forests. Everything the plan needs passes: **0 contradictions [CPU]**. Fog is not included, so distant items may still fade.

| Standing at | You can see | Hidden on purpose |
|---|---|---|
| Spawn -10,296 | bench, willow, sky. The House far behind you | tower, mountains (crest 10.9 deg beats the Spine's 9.4), lake |
| Willow crest 8,204 | **Tower**, Elder Tree crown through the Fern Gap, House, stair pines, a sliver of the lake's east shore | island, Ember Court, canola, garden, ribs |
| Linden Lawn 130,-200 | Tower | Elder Tree is **lost** here, also House, canola, garden |
| Tower ledge 296,-392 +19 | Elder Tree, House, lake dock, island, pines, the lawn bench straight below, garden yews in fog | ribs, garden gate, falls |
| Fern Gap 505,-12 | Elder Tree, found again, framed by dark forest | everything else |
| Stair top -170,-960 | Tower from above, Elder Tree, House, bench hill | cloud sea, canola, lake |
| Cloud bench -430,-1218 | cloud sea between two flanks | the whole south |
| Traverse end -672,-985 / Amber mid | House, lone oak | everything you came from |
| Evening Gap -478,42 | canola oak, House; Tower and Elder behind | lake, Ember |
| Canola mid | House, oak | |
| Hearth bench -950,800 | **13 landmarks**: the whole walk laid out | ridge, garden, falls |
| Ember Court | House | |
| East dock 436,904 | island, House, Tower tip, Ember lanterns | ribs, Elder Tree |
| North jetty 110,700 | island, House, Tower, **ribs on the skyline**: "what is that?" | |
| Gull Pass 890,765 | ribs, mine | |
| Whalebone 1060,930 | Elder Tree through the ribs, House 2 km away | lake |
| Lily pond | falls only | everything |
| Mist crest 1085,-510 | garden yews ahead, Elder Tree behind | |
| Garden gate | yews; tower tip if the fog thins | |

Triangles that carry the loop: Willow crest > Tower > Elder Tree. Tower > House > island. Jetty > ribs > Elder Tree. Hearth bench > lanterns > lake.

**View corridors** are a real mechanism, not a wish: inside `corridor(x,z) > 0.5` nothing taller than 3 m may grow. Eleven wedges are in `CORRIDORS`. Without the Fern Window wedge the Elder Tree is blocked by 10 m of canopy **[CPU]**. The vegetation scatter in report 02 already expects this input.

### 4.7 Sun

Report 05 fixes the azimuth because moving shadows are distracting. I tested values against this map and chose **290 deg**.

| View | Heading | Sun relative | Wanted in 05 |
|---|---|---|---|
| Spawn / Willow crest | 8 | -78, side | 60 |
| Cloud bench | 0 | -70 | 70 |
| Amber mid, down the slope | 205 | 85 | 100 |
| Canola, west | 262 | 28 | 25 |
| Honey bench | 285 | 5 | 15 |
| East dock | 282 | 8 | 25 |
| Shaft Walk (P14 last 130 m) | 290 | 0 | 14 |

- An eastern azimuth (60) loses the amber slopes: they face west and would sit in shade.
- The Hollow's hero direction is therefore **westward**. P14 loops east of the river so its last 130 m walk straight into the shafts. From the west (P15) the Elder Tree is front-lit instead.
- Terrain horizon toward the sun is under 10 deg at most viewpoints. Exceptions: stair foot 20.4, lily pond 19.5, stair top 18.5, Gull Pass 14.5, south bridge 13.1 **[CPU]**. Report 05 starts at 16-22 deg, so let elevation rise to **24+ before the player reaches the stair**, or its foot sits in shade.
- 12 % of the walkable map is in terrain shadow at 18 deg **[CPU]**.

### 4.8 Edges of the world

Nobody should meet a wall. North: 40+ deg slopes into cloud. East: steep misty forest. South: wooded wall with the outflow gorge as a view. West: the land falls away past the West Lip into haze. Beyond 1440 m scale walk speed `x (1 - 0.7 * smoothstep(1440, 1500, max(|x|,|z|)))` outward only, and add fog there. Slope limit 38 deg does most of the work.

**Far vista [INF]**: polar mesh 256 x 72 (about 37k triangles), radius 2 to 14 km, height sampled from a separate 1024² map at 28 m/texel, same ridge + erosion functions at `scale: 900`. Blend to the core edge over 900 m and keep it 2 m lower where they overlap.
- North, above a cloud deck at y 172 +/- 22: three ridge layers at 3.5 / 6.5 / 11 km with tops at 420 / 800 / 1520 m. From the bench (eye 208) that is 3.5 / 5.2 / 6.8 deg, so each layer peeks over the last, as in image 2.
- West: haze plain y 0-20, low hills 60-140 m at 5-9 km. East and south: forest ridges 180-300 m at 2.5-5 km.

## 5. Beats, story, surprises

### 5.1 First five minutes
0:00 Spawn in the shaded lee, bench on the skyline, only sky behind it (image 1). 1:00 crest: the land opens, tower right of centre, mountains, a giant tree crown in a gap. 3:30 down through seed heads, the tree is gone, the tower grows. 5:30 Linden Lawn, cool shade: tower right, stair left, Fern Gap ahead.

### 5.2 Benches (sit prompt only within 1.8 m)

| x, z | Faces | View |
|---|---|---|
| -2, 211 | 8 | image 1, then the whole valley |
| 262, -338 | 205 | the lawn. Also the subject of image 7 from the ledge |
| 296, -392 (+19 m) | 210 | stone ledge, looks down on that bench |
| -200, -868 | 120 | pine terrace over the tower |
| -430, -1236 (two folding chairs) | 0 | image 2 |
| -862, -598 | 215 | image 4 |
| -1186, 68 | 262 | under the oak, image 3 |
| -945, 802 | 78 | the whole walk |
| -1200, 846 | 285 | image 5, into the sun |
| -436, 684 | 40 | fire ring, image 10 |
| 424, 908 | 282 | dock edge, legs over the water |
| 676, 490 | 40 | lily falls |
| 905, -196 | 291 | shaft glade, image 6 |
| 1110, -812 | 0 | fountain |
| 1046, 968 | 358 | inside the ribs |

### 5.3 Story: the Waykeepers [INF]
A people who planted trees they would never sit under and marked the kindest route between them. No rulers, no worship, no figures. **Keep out**: temples, altars, idols, statues of people or animals, spell language, stone circles that read as ritual. The tower is a lookout for walkers. The user asked for this directly.

27 waystones, single slabs, knee to chest high, never in rings. Place by path and distance so they always sit on land, 2.5 m off the path: P1 at 60 and 330 m; P2 700; P3 250; P4 120, 420, 700; P5 480; P6 300, 820; P7 260, 640; P8 420, 700; P9 380; P11 350; P12 620, 1150; P13 380; P14 300, 900; P15 390; P16 420; P17 600; P18 460. One on the lily islet, one at the mine's far end.
- Invented 18-stroke script, about 2 cm deep, moss in the cuts. Stand still within 3 m for 2 s and the strokes warm slowly over 4 s, then translated words appear **carved in the light on the stone**, not in a HUD.
- Tone: "We planted this for the ones who come later." / "Rest is part of the road." / "The river was here first. Go around." / "Count the hills you have crossed, not the ones left." / "Leave the gate as you found it."

### 5.4 Places to enter
- **Mineshaft** (1150, 1085): 260 m of tunnel under BoneHead. Mouth, bend that kills daylight in 25 m, hall with a pale seam and dripping pool at about 1215,1120, three branches (dead end with a waystone, loop, exit at about 1290,1165 facing east). Lanterns every 18 m, some out.
- **House**: one room, lamp, open west window.
- **Tower**: stair to the ledge.
- Terrain holes: discard with `material.maskNode` where `hole > 0.5` in a small mask, cover the seam with the portal frame, and add `hole(x,z)` to collision (report 04 has the hook).

### 5.5 Unexpected things
1. **Lily crossing**: 26 pads from 678,488 to 750,478 (72 m), pad radius 0.7-0.9 m, centres 2.7 m apart, so gaps of about 1 m. They dip 4 cm and ring the water. Skipping one is a real jump.
2. The ribs frame the giant tree 1.2 km away.
3. From the tower the lawn bench is seen from above. Later you sit on it and see the ledge.
4. The House window comes on when you first see it from the canola.
5. Your sitting spots keep flattened grass for the session. A cairn gains one stone each time you pass (local save).
6. HushLow rapids are heard 150 m before they are seen.
7. A single red kite rides the updraft on Amber Slopes.

## 6. Per-biome build sheet

Light, sky, fog and grade numbers live in report 05 section 7. This table adds ground, plants and motion. Ground ids are from `08-assets.md`. Tints are sRGB multipliers' target colours.

| Biome | Ground A / B (tile m) | Ground tint, lit | Dominant plant | Supporting | Accent (< 5 %) | Air and motion |
|---|---|---|---|---|---|---|
| Willow Down | `forrest_ground_01` 2.0 / `withered_grass` 2.0 | `#626c40` | short grass 0.15-0.30 m | leaning willow, clover, scattered hawthorn | white daisies | cloud shadows 300-600 m wide, 8 m/s |
| Linden Lawn | `forrest_ground_01` / none | `#636e40`, shade `#17241f` | mown-looking grass 0.06-0.10 m | 14 lindens 22-28 m, spacing 35-50 m | fallen yellow leaves | almost still, leaf fall 1 per 4 s |
| Stone Stair | `mossy_rock` 3.0 / `forrest_ground_01` | `#869183` | umbrella pines 7-12 m | juniper mounds, sedge, sedum, veronica | purple `#8a78b8` | dry, crisp, slab steps 1.6-2.4 m wide |
| Cloudsea | `withered_grass` / `forrest_ground_01` | `#7d6037` to `#334133` | amber turf 0.10-0.20 m | dwarf heather, flat stones | none | steady wind, cloud wisps cross the path |
| Amber Slopes | `withered_grass` / `mud_forest` | `#6c5534` | long grass 0.6-1.0 m | dark round shrubs 1-2 m | orange poppies `#c9743a` | gusts visible as waves, seeds |
| Canola Sea | `forrest_ground_01` dark / `rocky_trail` 2.0 | flowers `#c79a1e`, soil `#392b14` | canola 1.1-1.3 m, 1 species | lone oak, dry-stone wall | red poppy, 1 per 200 m² | slow roll, pollen in back light |
| Hearth Hill | `withered_grass` / `rocky_trail` | `#7b520f` | grass 0.25 m, worn earth at benches | hawthorn, one big oak, hedge | foxglove near the house | swifts, chimney smoke |
| Ember Court | `gravel_floor` 2.25 / `grassy_cobblestone` | `#837469` | none | boulders, hosta, one maple | lantern `#ffb468` | embers, moths |
| Birch Lake | `forest_leaves_02` 3.0 / `mud_forest` | `#4b4730` | birch 16-20 m, clumps of 3-5 | Scots pine behind, reeds, alder | white umbels, dandelion | midges, 0.3-0.6 m ripples |
| Whalebone | `rock_boulder_dry` / `ganges_river_pebbles` 2.16 | `#a3a39c` | sparse sea thrift, grass in cracks | limestone slabs 2-6 m, standing pools 2 cm | pink thrift `#c98fa6` | bright haze, long shadows |
| Lily Hollow | `mossy_rock` / `mud_forest` | `#32342c` | lily pads 0.3-0.9 m | leaning old trees, dark taro, ferns, ginger | cream-pink lilies | spray, dragonflies |
| Hollow of Light | `forest_leaves_02` / `forrest_ground_01` | `#6d6a3a` | tall slim trunks 22-30 m, spacing 5-9 m | pink seed grass 0.7 m in glades only, bracken, yellow maple | pink `#c08a92` | shafts, dust, drifting mist |
| Grey Garden | `grassy_cobblestone` / dark mulch | `#40403e` | clipped hedges 2.2 m | lilies white `#e6e4e8` + purple `#7d5a9a`, vine arches, yews | purple | still, dripping, wet stone |

6.1 **Crossing species**, 40-90 m past each border: daisies down > lawn. Lone linden lawn > stair. Pines stair > cloud. Heather cloud > amber. Poppies amber > canola. Canola strays canola > hearth. Hawthorn hearth > lake. Birch lake > lily and lake > bone. Fern lily > hollow. Pink grass hollow > lawn through the Fern Gap. Yew grey > stair.

6.2 **Clearings and paths**: trees 2-5 m from a path +20 %. Grass height x 0.35 within 1 m of a path, back to full at 3.5 m.

6.3 **Mood 13, Whalebone Flats**, in report 05's format **[INF, tune by eye]**: elev 24; sunE 6.5 5.9 5.0; fill 4.2 (.90 1.0 1.14); sky top .90 1.35 2.10; horizon 2.60 3.10 3.60; art .80 / gain 1.8 / pw .50. Fog 1.70 2.10 2.50, dens .0005, y0 ground, k .020, nz .4, airD 8e-5, tint .75 .90 1.10, g .50. ev .45, lift .085 .100 .110, gain .96 .97 1.00, pow 1.15, sat .82, bloom .08.

## 7. Terrain technology

### 7.1 Bake pipeline, `tools/bake-world.mjs`, run at build time

1. **Macro** at 8 m (513²): base fbm + regional tilt > ridges > hills > bowls > pads. 225 ms **[CPU]**.
2. **Bicubic upsample** (Catmull-Rom) with analytic gradient, then the **erosion filter** per texel.
3. **Rivers**: solve water heights on the eroded land.
4. **Paths**: sample land, smooth 60 passes, clamp grade, average junctions, repeat until stable, then blend `mix( pathY - 0.05, land, smoothstep( w, w + 9, d ) )`.
5. **Carve water** last so banks win over paths.
6. Derive normals, ridge map, AO, wetness, flow, horizon, control map, distance fields.

Measured **1.16 us/sample, 19.4 s for 4097² on one thread** (extrapolated from five 256² tiles at 1 m) **[CPU]**. In Chrome the 2 m version took 5.8 s on the main thread **[GPU run]**. Rows are independent, so worker threads split it cleanly.

**Domain warp**: every spline and stamp is evaluated at `p + 46 m * fbm( p / 420 m, 2 oct )`. This is what stops them looking drawn. Pads and lakes are not warped by it: they must be exact.

**Erosion filter** (R. S. Johansen, 2026): each point on its own, no simulation. Per octave it lays cosine stripes along the slope in jittered cells ("Phacelle noise"), fades them toward peak or valley, and bends the next octave along the new gullies. It also returns a **ridge map**: positive on ridges, negative in creases.

```
scale 150 m   strength .20   gully .55   detail 1.5   octaves 5   lacunarity 2   gain .5   cell .7   normalise .5
rounding ridge .10 / crease .05 / input .1 / per octave x2   onset 1.25 1.25 2.8 1.5   assumed slope .6, mix .85
strength mask = mix( .10, 1, smoothstep( 95, 200, h ) ) * smoothstep( .04, .30, slope )
fade target   = saturate( ( h - 60 ) / 230 ) * 2 - 1
```
Licence: **MPL-2.0**, file-level. Keep the ported function in its own file with its header. The rest of the project is not affected.

### 7.2 Maps

| Map | Size | Format | Channels | GPU MB |
|---|---|---|---|---|
| height | 4096², 1 m | `R32F`, linear, no mips | metres | 67 |
| normal | 4096² + mips | `RGBA8` | nx, nz, ridge, AO | 89 |
| control | 2048², **nearest** | `RGBA8` | layer A, layer B, blend, tint id | 17 |
| field | 2048² + mips | `RGBA8` | path distance, wet, flow, grass density | 22 |
| horizon | 2048² | `R8` | terrain + canopy horizon angle toward azimuth 290 | 4 |

- **Never use HalfFloat for height**: at 300 m its step is 0.25 m. `R32F` linear filtering needs `float32-filterable`. This Mac reports it as available, and three requests every supported feature by itself **[GPU] [SRC]**.
- Texel i sits on integer metre `i - 2048`, so `uv = ( p + 2048 + 0.5 ) / 4096`. Mesh vertices then hit texels exactly.
- Download: height as 16 bit over 450 m (6.9 mm steps), 2D delta, split bytes, deflate: **5.2 : 1, about 6.5 MB** **[CPU, six sample tiles]**. Ship in 512² tiles, decode in a worker with `DecompressionStream('deflate-raw')`, let the PWA cache them. Rebuild normals, AO and horizon on the client by compute or worker instead of shipping them.
- CPU collision uses the **same** decoded `Float32Array`, bilinear. One source, no floating feet. Report 04 expects exactly this `height(x,z)`.

### 7.3 Mesh: CDLOD

Chosen over clipmaps: one mesh, no trim or filler pieces, no T-junctions, culls per node. Chosen over three's `TerrainGenerator`: that bakes one uniform mesh, default 192² quads over 200 m, with no LOD **[SRC]**. Its bump-from-derivatives trick is worth reusing.

```
leaf 16 m, 32x32 quads, 7 levels, range(l) = 48 * 2^l     triangle edge .5 m to 48 m, 1 m to 96, 2 to 192, 4 to 384, 8 to 768, 16 to 1536, 32 beyond
morph k = saturate( ( dist / range(l) - .80 ) / .18 )      odd vertices slide onto the parent grid
instance attribute vec4 = x0, z0, size, level ( + .5 = quarter of a parent )
```
- Condition for no cracks: `range + nodeDiagonal <= .80 * 2 * range`. Holds for 16 m leaf at 48 m, including slopes to about 48 deg.
- **Tested**: 15,308 shared edges from 28 viewpoints, worst gap **0.000 mm [CPU]**. Control runs with morph start .72 and .60 gave 0.40 m and 7.8 m gaps, so the test does detect cracks. No skirts needed.
- Load: 93 nodes average, 113 worst at 100 deg hfov = 191k / 231k triangles. No culling: 286 nodes. Selection 0.014 ms **[CPU]**.
- **Shadow pass**: same instance buffer means nodes behind the camera cast nothing. Select with "inside the frustum **or** within 200 m of the camera".

Pitfalls verified in source:
1. `cameraPosition` is the **light** during shadow passes. Use your own uniform for LOD distance or the shadow mesh differs from the visible one. three's own `ForestGenerator` carries the same warning **[SRC]**.
2. `velocity` compares `positionLocal` with `positionPrevious`, which stays the raw 0..1 grid. Inside `positionNode` add `positionPrevious.assign( p )`, or TAAU and motion blur smear the whole ground **[SRC]**.
3. `InstancedBufferGeometry.instanceCount` is honoured for a plain `Mesh` **[SRC] [GPU]**. Set `frustumCulled = false`.
4. `instanceCount = 0` skips the draw **[SRC]**, so fill it before the first compile.

### 7.4 Material

Order per fragment (full code in the `.tsl.mjs`):
1. Fetch normal, field and control. **Jitter the control lookup by up to 0.7 m of noise**: nearest-filtered ids get ragged, natural borders for free.
2. Layer A by **hex tiling**, 3 taps, rotated and offset per cell (Mikkelsen 2022, MIT: contrast 0.6, exponent 7), 2.4 m tile. Layer B by one tap at 3.1 m. Join by height blend.
3. Fade from 25 to 110 m into the layer's **1x1 mip colour**. My first version used a 17 m tile there and it read as wallpaper; borders also turned into hard lines because the far branch ignored layer B. Both fixed; `gpu.jpg` shows the fixed version.
4. **Macro**: noise at 310 / 83 / 23 m, weights .5 / .3 / .2, colour x `.65 + .7 m`. Add the 50 m and 90 m macro photos from report 08.
5. **Cliffs**: only the two side planes. The top plane is the ground itself, so steep ground costs 2 taps, not 3 full sets. Blend `smoothstep( .13, .30, 1 - ny + noise )`, 5 m tile.
6. **Height blend**: `m = max( hA + 1 - t, hB + t ) - depth`, weights `max( h + t - m, 0 )`, depth 0.12 ground, 0.15 rock.
7. **Wet**: albedo x .45 for porous ground, about x .75 for rock, roughness toward .12 above 60 % wet. `wet = saturate( 1 - shoreDist / 6 ) + crease * .4 + biomeWet` (grey .7, lily .6, others 0-.2).
8. **Path**: `pathDist + ( noise - .5 ) * .35` m through `smoothstep`, trail layer inside, bare edge 0.3 m, grass density to 0.
9. **Under grass** darken with report 02's `grassTint()`. Share the function, do not copy it.
10. **Far shadow** past the shadow map: `smoothstep( -.02, .02, sunElevation - horizonAngle )`.

Add detail normals (surface-gradient sum, whiteout for side planes) only within 45 m. They were **not** in the timed version: budget +0.4 ms at 720p **[INF]**.

Binding count: 5 maps + noise + albedo array + normal array = 8 textures, plus shadow and froxel inputs. The default limit is 16 per stage, so keep layers in **arrays**, never single textures.

### 7.5 Air
Fog must be computed from the air **along the ray**, and height falloff must use **absolute altitude**. In my first preview I used height above local ground, and the Grey Garden's fog swallowed 350 m mountains. Report 05's froxel volume with a world-space air map solves this: bake its `air0/air1` from `biomeWeights` with exponent k = 5 (24 % of path length is in a blend) while the ground uses k = 11 (12 %, about 65 m per border) **[CPU]**. Set `y0` per biome from 4.1 ground heights.

## 8. Build order and tuning

1. Port `proto.mjs`, view `--map`, walk it as grey boxes at 1.7 m/s. Nintendo's lesson: walk, do not fly.
2. CDLOD + height + normal. 3. Material. 4. Water. 5. Paths and crossings. 6. Corridors into the scatter. 7. Landmarks as boxes, check each view in `views.png`. 8. Biome by biome: finish **Willow Down + Linden Lawn + Tower** fully before starting the rest.

Dev keys worth having: teleport to each viewpoint, biome weight overlay, corridor overlay, LOD tint.

## 9. Risks

| Risk | Mitigation |
|---|---|
| World is large for hand dressing: 27 stones, 15 benches, 8 crossings, 12 looks | One hero cluster per biome, the rest by rules. Priority: down, lawn, hollow, canola, lake, cloud |
| Bare terrain is only 1/3 of the look | Views were checked **without plants**. Willow, canola at 1.2 m and forest edges will block some rays. Rerun corridors with real tree positions |
| Mountains show similar cone peaks along the Spine | Add 3-4 authored crests, vary erosion `scale` 110-220 by noise |
| Mood 3 wants a 6 deg sun and the crawl cap may leave 15 | Accepted by report 05. Colour carries dusk |
| 64 MB texture upload causes a hitch | Upload during the loading screen, in 512² tiles |
| Path cuts on P5 / P6 | See 4.4 |
| MPL file accidentally edited into other code | Keep it separate |

Not tested: 1 m maps on the GPU (I ran 2 m), shadows on this mesh, detail normals, TAAU with this mesh, the far vista mesh, real textures (I used generated ones), feel while walking.

## 10. Sources

**BotW**: Matt Walker's translation https://gist.github.com/idbrii/e39fe96279aa1670319bfa521d907399 · Famitsu https://www.famitsu.com/news/201708/31140870.html · Game Watch https://game.watch.impress.co.jp/docs/news/1078569.html · Gigazine (search summary only) https://gigazine.net/gsc_news/en/20171004-breath-of-the-wild-design-secret
**Walking sims**: The Witness https://www.fletcher.studio/blog/2017/5/26/the-witness-designing-video-game-environments · Firewatch https://www.pcgamer.com/uk/why-less-is-more-when-it-comes-to-firewatchs-beautiful-trees/ and https://80.lv/articles/creating-the-world-of-firewatch/ · Dear Esther https://www.pcworld.com/article/468874/up_close_with_dear_esther_level_designer_robert_briscoe.html
**Search summaries only, page not opened**: Journey https://gamedeveloper.com/art/video-deconstructing-the-art-design-of-i-journey-i- · Rapture https://pcgamer.com/dear-esther-creator-dan-pinchbeck-on-designing-an-appealing-post-apocalypse · Shadow of the Colossus https://www.siliconera.com/graphic-designers-discuss-creating-shadow-of-the-colossus-majestic-world/ · Tsushima https://blog.playstation.com/2020/07/09/crafting-the-world-of-tsushima/ · 40 second rule https://www.gamespot.com/articles/cd-projekt-red-explains-why-the-witcher-3s-open-wo/1100-6477549/ · triplanar normals https://bgolus.medium.com/normal-mapping-for-a-triplanar-shader-10bf39dca05a
**Tech**: erosion filter https://blog.runevision.com/2026/03/fast-and-gorgeous-erosion-filter.html (Shadertoy wXcfWn; code read from https://docs.rs/crate/bevy_erosion_filter/0.1.1/source/src/cpu.rs) · hex tiling https://github.com/mmikk/hextile-demo (`hextiling.h`) and https://jcgt.org/published/0011/03/05/paper.pdf · CDLOD https://github.com/fstrugar/CDLOD (`CDLODTerrain.vsh`, `CDLODQuadTree.cpp`) · clipmaps https://mikejsavage.co.uk/geometry-clipmaps/
**three 0.188 source read**: `examples/jsm/generators/{TerrainGenerator,ForestGenerator}.js`, `src/nodes/accessors/{VelocityNode,Instance,TextureNode,Camera}.js`, `src/materials/nodes/NodeMaterial.js`, `src/renderers/common/{RenderObject,GPUTimer}.js`, `src/renderers/webgpu/{WebGPUBackend,nodes/WGSLNodeBuilder}.js`
