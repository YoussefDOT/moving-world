# 09 - Story, carved script, places, small delights, sitting

Tags: **[WEB]** read in the cited source. **[SUM]** only a search summary, not the page itself. **[SRC]** read in three 0.188 source. **[CPU]** computed by a script against the terrain prototype. **[GPU]** rendered in Chrome with WebGPU. **[INF]** my design choice.

Axes and bearings match `03-terrain-world.md`: +X east, +Z south, Y up, metres, bearing 0 = north, 90 = east. Sun bearing is fixed at 290.

## 0. Files

| File | What it is | State |
|---|---|---|
| `09-story-discovery.data.mjs` | 30 stones, 4 letters, 20 places, 20 benches, wall pictures, milestone numbers, dry channel, Drowned Road, 36 delights, banned words | import directly |
| `09-story-discovery.ringscript.js` | The script: `encode`, `layout`, `signDistance`, `bake`, `fitWidth`, `faceAzimuth`. No dependencies | tested |
| `09-story-discovery.waystone.js` | `createWaystone( text, opts )` for WebGPURenderer + TSL | rendered **[GPU]** |
| `09-story-discovery.quiet.js` | `Quiet` (when small things happen), `StoneReader` (when words appear) | simulated **[CPU]** |
| `09-story-discovery.check.mjs` | Validates everything against the map. **Run after each map or text edit** | "all good" |
| `09-story-discovery.signs.png`, `.stone.jpg` | Full sign list with the wall pictures; the carved block on the GPU | look at both |

## 1. Decisions

1. **The people are the Waykeepers.** They called the valley *the Keeping*, because it was theirs to keep, not to own. Report 03 already uses the name.
2. **They did not die and were not punished.** Their river could water one valley or the next, not both. They raised a gate, gave the water away, and walked after it. Downstream they were met halfway across the bridge.
3. **The world proves it without words**: a dry stone channel, a road that walks into a lake, a mill turning for nobody, and at the end of the river, kites in the sky.
4. **Someone is a little ahead of you today.** Once a year a descendant walks the road and trims the lamps. This is why lamps burn, gates are oiled and a kettle is warm. No magic is needed. You never see them.
5. **The script is three broken rings**, like ripples. It never glows. The sun finds it.
6. **No prompts, no journal, no counter, no map marker.** Stand still in front of a stone for 1.5 s and the words come. Walk away and they go. One key hides captions for filming.
7. **One delight at a time, about 40 an hour**, always starting off to the side, never in the middle of the frame.
8. **Conservative on faith.** Section 8 lists every sensitive item with its safe variant. I am not a scholar, so these are cautious design choices, not rulings.

### Changes this asks of other reports
| Report | Change |
|---|---|
| 03, 5.3 | Waystones must **not** warm or glow. Use the 30 stones here in place of the 24 there. Avoid the word "runes" in the UI: say "carvings" |
| 03, lake | Add the Drowned Road to the lake bed (4.13). One `max()` |
| 03, hill | Add the dry channel (4.4). It follows a real contour of the existing terrain |
| 03, falls | Add the Cool Room, a second terrain hole at about 695, 408 |
| 03, 5.5 | House window: already lit when it comes into view. Lamps must never switch on by themselves |
| 03, garden | Yews are churchyard trees in Britain **[INF]**. Hornbeam or beech gives the same clipped wall |
| Reference 10 | The stone lantern type is a Japanese temple form. Use plain wooden post lamps |

## 2. What the quiet games teach

| Game | Finding | Rule for us |
|---|---|---|
| *Outer Wilds* | Knowledge is the only reward. The team removed collectibles and upgrades. Lore works when its people face **the same situation as the player**. An early hook failed because players did not know the place yet **[WEB: Game Developer]** | No counters. The Waykeepers walk, get tired, sit, look at the view. The first stone asks nothing |
| *Outer Wilds* | One answer is spread over several places, and each clue points to the next **[WEB]** | Every big question has at least three clues (3.4) |
| *Breath of the Wild* | Triangles offer over or around, and hide what is behind. Large = landmark, medium = blocks the view, small = tempo. Structures with different "gravity" pull people off the line. An arch or ruin can hide the next goal and make a chain **[WEB: CEDEC translation]** | Each place shows one near thing and one far thing |
| *A Short Hike* | Small "Where's Waldo" moments keep travel from going dull **[SUM: GamesRadar]** | Things to notice, never to collect |
| *Journey* | They wanted players to feel small and find their own meaning. The team does not state its theme **[WEB: Game Developer]** | Never explain. The House letters are the closest we come |
| *The Witness* | Write the history first, in epochs. Give each epoch its own material and purpose. Pick views at thresholds. One odd thing pulls attention **[WEB: Fletcher Studio]** | Section 3.2 |
| *Dear Esther* | The environment is a main character. Details differ between playthroughs **[WEB: PCWorld]** | `Quiet` remembers what you have seen and prefers new things |
| *Shadow of the Colossus* | Ueda removed whatever felt unfinished **[SUM]** | If a place is weak, delete it |
| *Firewatch* | I could not verify wayfinding claims for this game | none |

Attention restoration research describes "soft fascination": clouds, moving leaves. The idea is contested, with critics calling it vague **[SUM: Joye and Dewitte 2018]**. It still fits the brief: motion that can be watched or ignored while someone talks over it.

### Real history used (none of it religious)
| Source | Fact | Becomes |
|---|---|---|
| Aflaj, Oman | *Falaj* means dividing into shares. Water shares were timed by sundial and stars, and UNESCO calls the sharing fair **[SUM: UNESCO 1207]** | The Parting, the tower's light line |
| Persian qanats | A bowl with a small hole sinks in a pot of water. Each sinking is one share, counted with pebbles in a jar **[SUM]** | Water clock on the tower table |
| Hunger stones, Elbe | People carved low water levels and messages for later droughts. Marks go back to 1616, the famous "weep" line is probably 1904 **[SUM]** | Stones that speak to people not born yet |
| Tsunami stones, Japan | A village stone says where it is safe to build, and it was heeded **[SUM]** | Advice carved in place |
| Darb Zubaydah | Milestones ordered in 751 CE, wells, cisterns and rest houses on the Kufa road **[SUM]** | Numbered milestones, Ember Court |
| Bedouin custom | A guest is not asked name or business for about three days **[SUM]** | S17 |
| Ulugh Beg, Samarkand | A meridian arc of about 36-40 m radius in a trench. A clock as well as an instrument **[SUM]** | The tower is for measuring sky and level |
| Vindolanda tablets | The surviving letters talk about socks and sandals **[SUM]** | Letters about kettles and chairs |
| Q'eswachaka bridge | Four communities renew it every year **[SUM]** | The yearly lamp walk |
| Wadi al-Hitan, Egypt | Hundreds of fossil whales in a desert that was sea **[SUM: UNESCO 1186]** | The Swimmer at Whalebone Flats |
| Dry-stone walls | Two faces, small stones packed between, long through-stones, capstones, small holes for hares and sheep **[WEB]** | Wall kit, 5.3 |

## 3. Story bible

### 3.1 In one page
Four hundred and six people lived in a green valley with one good river, the Hush. They were surveyors, millers and gardeners. High on the hill they built a stone parting that sent part of the river along a level channel to their gardens. For about two hundred years there was enough for everyone.

Then came eleven dry summers. They took the whole river. The gardens lived. The mill stopped, the lake shrank, and they laid a road across it to the orchard. Far downstream, at Farwater, the river bed went dry. Farwater wrote. The letter asked for nothing.

The valley talked for one night. In the morning they raised the gate. The river went home, the lake came back over the road, and the wheel began to turn with no grain left to grind. Without the channel the gardens would not last, so they followed the water with their chairs and their kettles. At the bridge the people of Farwater came out to help carry.

That was 131 years ago. Each spring one of them walks back up, trims the lamps, sweeps a step, adds one notch to the bridge and goes home. Today that person is about an hour ahead of you.

**Feeling:** a house where the lights are on. Not grief, not dread. The last thought should be *they are fine, and they left it nice for me*.

### 3.2 Epochs, so every object has a date
| Epoch | Time before today | Leaves behind | Surface |
|---|---|---|---|
| E0 The sea | very old | The Swimmer, shells in limestone | pale, pitted, dry |
| E1 The tree | before any road | The Elder Tree | - |
| E2 First road | about 400 y | Big uneven slabs on hill paths, stone fords | edges rounded 4 cm, moss 0.6 |
| E3 The long building | about 340 to 142 y | Stair, tower, channel, terraces, mill, garden | tight dry-stone, lichen 0.35 |
| E4 The dry summers | 142 to 131 y | Drowned Road, Cool Room, deeper mine, tide line of old reeds | rougher, faster work, lichen 0.25 |
| E5 One morning | 131 y | Gate raised, tools left tidy, doors unlocked | - |
| E6 The returns | every spring since | New rope, lamp glass, patched planks, notches | pale timber, no moss |
| E7 Today | one hour | Warm kettle, swept step, fresh notch | clean |

Rule: E6 and E7 things are always **small, useful and tidy**. They are the only clean edges in the world, so the eye finds them.

### 3.3 Voices
Five people, plain names, no titles. **Ilen** surveyed the road and cut S02, S06, S09, S11. **Tam** kept the mill and the cold store: S22, S23. **Sorrel** kept the garden: S28. **Hale** watched from the tower: S03, S04, S05, S12. **Wren** was six when they left. She owns the kite in the tree, the lowest height marks on the door, S19 and letter L3. Names never appear on stones, except Wren's in S13.

Sentence rules: under 30 words, average is 18.6 **[CPU]**. One concrete thing per stone (a chair, a gate, tired legs). A joke in about one of four. Past tense for facts, a soft imperative at most once in three. No exclamation marks. No lesson stated twice.

### 3.4 Six questions, each with at least three clues in any order
| Question | You notice | You understand |
|---|---|---|
| Why is there a dry stone channel across the hill? | crosses the Stair at -210, -763 | S08, following it 579 m to the Parting, S10 |
| Why does a road walk into the lake? | the north jetty, posts standing in water | S20, S19, the raised gate |
| Why does the mill turn with nobody there? | you hear it from 90 m | S22, dry millstones, L2 |
| Why leave somewhere this good? | S07, 406 people | S10, S11, L1, L2 |
| Where did they go? | kites far to the south, seen from the tower | S29, the bridge, S30 |
| Who lit the lamps? | every lamp is trimmed | L3, L4, the notches |

### 3.5 Never do
No voice-over, no quest text, no codex, no "1/30". No ghosts, no apparitions, no breathing or footsteps that are not yours. No bodies, graves or graveyards. The lamp walker is never a silhouette, and no trace appears while you look at it.

## 4. Twenty places

`Sees` is computed line of sight with 16 m canopy in the dense forests **[CPU]**. Haze is not included, so beyond about 1.5 km expect a hint, not a view. Smoke is 45 m high at Ember Court and 34 m at the House. `Calls` is the number on the milestone (6.4).

### 4.1 Willow Bench (8, 204), calls 20
A crest of short grass. One plank bench on two field stones, grey and dished in the middle, and a willow leaning over it with strands that almost reach the seat. **Sees:** tower 671 m at bearing 26, Elder Tree crown 1122 m at 63, House 1155 m at 243, stair pines at 349, Ember Court smoke at 222, kites at 179 if you turn round. **Pull:** the tower.

### 4.2 Three-Way Stone (130, -200), calls 24
Mown-looking lawn under tall lindens, deep green shade with one lit gap. A block with one sheared side stands where the paths fork. Its foot is worn by people leaning on it. **Sees:** tower 262 m at 40, stair 594 m at 336, willow behind. The Elder Tree has vanished behind the forest. **Pull:** three equal choices.

### 4.3 The Level Tower (300, -400), calls 33
Round, dry-stone, 46 m, walls leaning in one part in twelve, broken off on a long slope like a snapped reed. Fallen blocks lie downhill to the south-east, half swallowed by grass. Ground floor: a 1.2 m bench round the wall, a table with a water bowl, and a floor slab scored with short lines. A slot 0.12 m wide and 0.5 m tall, 5.4 m up, faces bearing 290. It throws one blade of light across the scale. Open stair to a ledge at 19 m. **Sees:** almost everything (12 places), including the Parting 468 m at 8, the bridge 1702 m at 190 and the kites at 185. **Pull:** Elder Tree at 97, House smoke at 229.

*The light blade really works.* It lands `5.4 / tan(elevation)` from the slot wall: 6.0 m at 42 deg, past the centre of a 10 m floor. As report 05 lets the sun height drift, the blade creeps along the scale. Lines at 24, 30, 36, 42, 48 deg = 12.1 (up the far wall), 9.4, 7.4, 6.0, 4.9 m.

### 4.4 Stair Town (-120, -740), calls 32
Not a city of towers. About forty roofless houses on seven or eight terraces, walls 0.6 to 1.8 m, one window opening that frames a pine. Thresholds are worn into shallow bowls. A quince tree grows through a kitchen. The channel crosses the stair here: 0.45 m wide, 0.35 m deep, dressed inside, full of grass. **Sees:** tower 540 m at 129, willow 952 m, garden mist 1238 m at 84. **Pull:** the channel, a clean level line running east round the hill.

**Dry channel, verified** **[CPU]**: `355,-856 > 292,-847 > 213,-846 > 135,-842 > 59,-822 > -20,-823 > -87,-811 > -161,-789 > -210,-763`. It starts at the river (y 77.4) and falls 0.2 % along a natural contour. Largest height error against raw terrain is 1.3 m over the longer trace, so it needs only a small bank or cut. It crosses P17 near 360, -840 and the Stair at -210, -763.

### 4.5 Pine Ledge (-200, -860), calls 34
A bench-high wall under three umbrella pines, needles in the joints, warm stone. **Sees:** tower 679 m at 133, Elder Tree 1333 m at 115, garden 1310 m at 89. **Pull:** the Elder Tree, found again, bigger.

### 4.6 The Parting (356, -852), calls 35
The heart of the story, and small on purpose. A stone wedge splits the stream. Two slots, two oak boards. The channel's board is down and grown over. The river's board is **up**, propped with a stone someone chose carefully. Beside the wedge: a flat rock, a stack of folded paper under a pebble. **Sees:** tower 455 m at 187, Elder Tree 856 m at 130, garden 755 m at 88, House 2099 m through a gap at 221. **Pull:** follow the river down.

### 4.7 Cloud Bench (-430, -1236), calls 42, the farthest milestone
Two folding chairs on amber turf, 206 m up, facing a sea of cloud. One has a mended strap. **Sees:** nothing you know. This is the only place that shows only sky. **Pull:** 250 m west, at -672, -985, the south opens and the House appears at 203.

### 4.8 Kite Larch (-860, -600), calls 38
A single larch on golden hillside. High in it, a diamond of faded red cloth and a long tail that still moves. **Sees:** House 1344 m at 187, oak 738 m at 207. **Pull:** the yellow below.

### 4.9 Swing Oak (-1184, 66), calls 34
One oak above a yellow sea. A plank swing on new rope, the oak's bark worn smooth where the old rope ran. **Sees:** House 689 m at 166, Ember smoke 981 m at 130, larch behind at 25. **Pull:** the House.

### 4.10 The House (-1018, 735), calls 25
Long, low, one room, turf roof with flowers in it, stone walls 0.6 m thick, a chimney at one end with thin smoke. Blue-grey door. Inside: a table, a stove with a warm kettle, one chair pulled out, a desk under the west window, a shelf of labelled seed jars, folded blankets. **The door frame carries height marks**: about thirty old ones in ring script, a long gap, then fresh pale ones that go right up to last year. **Sees:** willow, tower 1739 m at 49, Elder Tree 2272 m at 62. From the bench at -945, 802 you see 12 places. **Pull:** the lamps of Ember Court.

### 4.11 Ember Court (-430, 690), calls 18
A roofless rest house, four walls at shoulder height, hosta and one maple. Gravel, stepping stones, a fire ring with live embers, log seats, a full woodpile. Post lamps lead east. **Sees:** House 590 m at 266, and on the far horizon the ribs, 1503 m at 100. **Pull:** the lamps, then those white ribs.

### 4.12 Birch Dock (424, 908), calls 8
A 12 m deck of silvered planks, three of them new. A half-finished bench on trestles with curls of fresh shavings. **Sees:** island lamp 338 m at 257, House 1.46 km on the skyline, tower tip. **Pull:** the lamp in the lake.

### 4.13 Drowned Road and Orchard Island (95, 985), calls 15
**My favourite.** From the north jetty a paved road goes down into the lake and keeps going, 10 cm under clear water, to the island. Lamp posts stand in the water beside it. You can walk it. 191 m to the island, then 186 m to the south shore **[CPU]**. The island has nine old apple trees in two rows, a lamp and a stone. **Sees:** bridge 327 m at 199, ribs 955 m at 89, tower at 8, willow at 354. **Pull:** the bridge.

```js
// lake bed edit, after the lake carve in 03
const d = distToPolyline( x, z, DROWNED_ROAD );            // [111,764]-[102,955] and [92,1020]-[60,1203]
if ( d < 8 ) bed = Math.max( bed, 13.90 - 1.6 * Math.max( 0, d - 1.1 ) );   // water level is 14.00
```
Paving 2.2 m wide, slabs 0.5-0.9 m, green algae in joints. Water depth 6-14 cm with noise. Wade speed 0.9 x, ankle splashes, small fish leave ahead of you. Lamp posts 1.9 m above water, every 24 m, alternating sides, first and last ones leaning 4 deg. **Keep the slabs clearly visible** so it reads as wading on a road, not walking on water. Stepping off the edge means swimming, as in life.

### 4.14 Farwater Bridge (-10, 1290), calls 0
One low arch of stone, 13 m. Along the inside of the parapet, 131 small notches in groups of five with a gap between groups. The last one is pale and there is stone dust under it. On the south bank a blank stone and a chisel on a cloth. **Sees:** to the south, five kites 973 m away at 176, above the bend where the river goes. To the north, the whole walk: island, willow 1088 m, tower 1718 m, Elder Tree 1889 m. **Pull:** none. This is the end, and a good place to sit.

### 4.15 Lily Mill (726, 404), calls 13
A 4.2 m undershot wheel at the foot of the falls, turning at 5 rpm, wet and black. Mill house without a roof, two dry millstones, a swallow's nest. **Sees:** only the hollow. You find it by ear. **Pull:** lily pads.

### 4.16 The Cool Room (695, 408), calls 16
Behind a veil of spring water that falls 6 m off the high north-west bank of the pond (ground rises from 27 to 41 m there **[CPU]**). A room 4 x 3 x 2.2 m cut in the rock, stone shelves, one jug, a low ledge. The world outside is seen through falling water. Reach it by wading, along the bank, or over the pads. **Pull:** the light on the ceiling.

### 4.17 The Swimmer (1050, 950), calls 14
Nine pairs of white ribs, 13 m high, on grey flats with 2 cm pools. A low rope fence round it, on short posts, mended. Shell fossils in the paving. **Sees:** the ribs frame the Elder Tree, 1236 m at 358. Mine 180 m at 146, House 2 km at 276. **Pull:** either.

### 4.18 Lampstone Mine (1150, 1085), calls 16
Low timbered mouth, cold air, a rail for the hand. They mined salt and clear lampstone. The hall (1215, 1120) holds the **Children's Wall**: 27 drawings in rows at child height, each beside its sign. This is the key to the script. The crooked ones are lowest. Exit at about 1290, 1165, facing east. **From the mouth:** Elder Tree 1383 m at 354. **Pull:** daylight at the far end.

### 4.19 The Elder Tree (1010, -300), calls 22
96 m. You walk under a root like a bridge. Ferns on its branches, its own weather, leaves falling for a long time. Inside the root arch, one plank seat, nothing else. **Sees:** only itself and shafts of light. **Pull:** the path up into fog.

### 4.20 Grey Garden (1110, -830), calls 28
Fog, clipped hedges, white and purple lilies, wet stone, a low round basin that brims over without a jet. Someone has staked the tall lilies this week. **Sees:** if fog thins, tower 903 m at 244 and the Parting 754 m at 274. **Pull:** water running off to the west.

### 4.21 The chain
Willow > Tower > (Stair, Elder Tree or House). Stair > channel > **Parting** > river > Elder Tree > Lily Mill > lake. House > Ember Court > Dock > **Drowned Road** > **Bridge**. Jetty > Swimmer > Mine > Elder Tree. Cloud Bench > Larch > Oak > House.
Every place offers something near and something far, except the five enclosed ones (Cloud Bench, Mill, Cool Room, Elder Tree, Mine hall). They are the rests, and sound or a path leads out.

## 5. The carved script

### 5.1 Idea
Surveyors own a compass and a chisel, so their letters are arcs. Each sign is **up to three concentric arcs**: middle and outer ring give the consonant, the inner ring gives the vowel after it. The openings point the way sound goes. It looks like ripples, tree rings, terraces and star trails, which is what these people looked at.

### 5.2 Rules that keep it clean
1. Arcs never touch, cross or branch. So there can be no cross, star, ankh, trident, rune or swastika.
2. No ring is closed. The longest arc is 270 deg.
3. No centre dot. No radial lines. So no eye, wheel or sun sign.
4. Two rings never open the same way. So no crescent and no target.
5. Lines run in rows on a straight ground line. Text is never set in a circle.
6. No dots or curls on a baseline, so it never reads as Arabic letters.
7. No glow, no pulse, no colour, no particles.

**Resemblance test [CPU].** I drew all 138 signs and compared them with 5,928 characters from fonts on this Mac: Arabic and its ligatures, Hebrew, runes, ogham, zodiac, religious symbols, alchemy, hieroglyphs, cuneiform, I Ching and more. Score = average distance between thinned outlines on a 28 px sign (0 = identical).
- The test works: a rejected arc pair scored **0.53** against the star and crescent.
- Kept signs: nearest character in the sensitive groups is **1.13** (a circled digit). Nearest Arabic letter 1.19 (fa). Star of David 1.29, the ligature of the name of Allah 1.35, star and crescent 1.37, crescent moon 1.43, Christian crosses 1.49 or more.
- Limit: this is a shape measure, not a human eye. Look at `signs.png` once before shipping.

### 5.3 Table
Format `quarters + facing`, middle ring then outer ring. `2N` = a half circle centred on north.

| t `1N 1W` | n `1E 1W` | s `2W 1S` | r `2N 1S` | l `2W 1E` | h `1S 2N` | d `2E 1N` | th `2E 1S` |
|---|---|---|---|---|---|---|---|
| w `2S 1E` | m `1N 2E` | f `3S 1W` | y `1W 3S` | g `1E 3N` | p `2S 3E` | b `2S 3W` | k `3E 2N` |
| v `3N 2E` | sh `3E 2S` | ch `3W 2S` | ng `2W 3N` | j `2N 3E` | z `3N 2W` | (no consonant) `1W 1N` | |

Vowels, inner ring: a `2S` (opens up), e `2W`, i `2N`, u `2E`, o `3S`, none = empty.
Geometry in cells: radii .155, .310, .465. Half groove width .046. Sign advance 1.06. Word gap .5. Line pitch 1.48. A ground line runs under each word at 1.16 and breaks between words.
Spelling: English letters, `c` becomes k or s, `x` ks, `qu` kw, `ph` f. A real cipher, so a patient viewer can read every stone.
**Numbers** are terraces: 1 to 4 steps, an upright for 5, base ten. Zero is bare ground line. Steps get shorter as they rise, so they cannot read as I Ching bars.

### 5.4 Making a stone
```js
import { createWaystone, yawFor, wetness } from './waystone.js';
const s = createWaystone( stone.text, { seed: 7, rock: rockAlbedoNode } );   // width per line picked by fitWidth()
s.rotation.y = yawFor( stone.face );                                          // compass bearing -> three yaw = PI - az
s.position.set( stone.x, groundY, stone.z );                                  // already sunk 15 cm
wetness.value = rain;                                                         // 0..1, shared
```
- `bake()` returns `rgba8`: RG = tangent normal, B = height, A = groove mask. V-cut 7 mm deep and about 7 mm wide at 7.5 cm signs, worn unevenly. 640 px bakes in about 72 ms on this Mac **[CPU]**. **Bake in a worker**, about 2.2 s for all 30.
- 30 textures with mips are 67 MB. Keep only stones within 80 m (at most 4, about 9 MB).
- Normal is applied in object space with `transformNormalToView( normalLocal + bump )` **[SRC, GPU]**. No tangents. Do not use `normalMap()`, because B holds height, not normal z.
- The cuts hold dark dirt (62 % mix). So they stay readable in fog and shade with no sun at all.
- In rain, roughness falls from .93 to .38 and to .16 in the cuts. Letters shine first.
- **Block shape:** broad, thick, lopsided, never upright, never arched. My first version looked like a gravestone **[GPU]**, so the generator now forces width >= 1.12 x height, about 0.5 m thickness, sloping top. For close shots, project the panel on `namaqualand_boulder_05` from the asset list instead.

**Facing the sun.** `faceAzimuth( sunAz, sunEl, readerAz )` puts the sun about 72 deg off the face, so light rakes across the cuts: `off = acos( .31 / cos( el ) )`, `face = sunAz +/- off`, whichever is nearer the reader. All 30 bearings are in 6.1.

### 5.5 Reading, without UI
`StoneReader`: within 3 m, within 16 deg of view centre, in front of the face, speed under .15 m/s, for 1.5 s. Fade in .9 s, fade out 1.4 s, minimum hold `2 + 0.045 x characters` s unless you jog off. Simulated: words start 1.5 s after stopping, and nothing shows from behind **[CPU]**.
- Caption: one or two lines, bottom centre, baseline 9 % up, max 46 characters per line, serif 22 px at 1080p, colour `#f4efe2` at 82 %, soft shadow 0 1px 8px rgba(0,0,0,.45). No box.
- First 2.4 s: the caption is set in ring script, then each word cross-fades to English left to right. It feels like learning to read.
- Report 03 wants words on the stone itself. I advise against it: at 1080p with video compression it is not legible, and light that writes looks like magic.
- `C` toggles captions, remembered. Check the key is free: 04 uses WASD, arrows, Shift, Ctrl, Space, E, X.
- Papers in the House use `E`, held at 38 cm, slightly tilted, in handwriting. They are the only things you pick up.

## 6. Texts

### 6.1 Thirty stones
`Signs` = signs per line. Forms: *way* chest-high block, *low* knee-high block, *lintel* over a door, *wall* built in, *floor*, *channel* inside the kerb.

| Id | x, z | y | Faces | Form | Signs | Text |
|---|---|---|---|---|---|---|
| S01 | -2.3, 232.7 | 66.7 | 358 | low | 11 | Sit first. The valley has been here a long while. It will wait for you. |
| S02 | 131, -191.2 | 45.5 | 225 | way | 13 | Left for the stair, right for the trees, straight on for the tower. There is no wrong road here, only longer ones. |
| S03 | 313, -398 | 100 | 356 | wall | 14 | We built this to read the stars, so that no one would guess the way home. The way home is all they ever told us, and it was enough. |
| S04 | 300, -401 | inside | 180 | floor | 13 | When the light reaches this line, the water turns to the next field. No one is early and no one is late. |
| S05 | 298, -393 | 97.3 | 190 | wall | 13 | One night of wind took the top of the tower. We meant to build it again, and then we noticed the view. |
| S06 | -127.9, -541.2 | 49.5 | 226 | way | 12 | My father cut the first step and I cut the last. Neither of us was in a hurry. |
| S07 | -118.9, -742.3 | 62.8 | 226 | lintel | 12 | On the last morning we counted four hundred and six of us, and one was an hour old. |
| S08 | -217.1, -760.1 | 76.3 | 354 | channel | 13 | The water for our gardens ran here for two hundred years. Put your hand in. The stone is still smooth. |
| S09 | -198.8, -858.2 | 101.2 | 354 | low | 10 | Rest here. The people who cut this stair had tired legs too. |
| S10 | 353, -851 | 78.9 | 224 | way | 14 | Far below us a river bed lay dry, and there were children beside it. We raised this gate and never lowered it again. |
| S11 | 417.2, -824.7 | 69 | 223 | low | 12 | There was not water enough for two valleys. But water cannot climb, and we can walk. |
| S12 | -424, -1233 | 206.2 | 1 | low | 12 | On a clear day you can count eight hills from this seat. I have always been glad of the cloud. |
| S13 | -857.9, -598.9 | 101.6 | 2 | low | 14 | Wren's kite went up on the first warm wind and the tree kept it. We said we would fetch it down when the tree stopped growing. |
| S14 | -1008.1, 110.6 | 39.3 | 218 | way | 9 | We sowed more than we needed, so that the bees would stay. |
| S15 | -1011, 741 | 112.2 | 218 | lintel | 12 | The door is not locked. Wipe your feet, or do not. It was always that kind of house. |
| S16 | -942, 801 | 114.5 | 218 | low | 12 | From here I watched the road at evening, until I could tell each of you by the way you walked. |
| S17 | -421, 692 | 27.2 | 219 | lintel | 12 | Eat first. Sleep second. In the morning you may tell us your name, if you like. |
| S18 | -437, 703 | 28.1 | 1 | low | 10 | Take wood if you are cold. Leave wood if you are not. |
| S19 | 443, 896 | 15.7 | 219 | low | 10 | The lake was small when I was small. We have both grown since. |
| S20 | 111, 759 | 14.5 | 1 | way | 14 | This was our road to the orchard, until the river came home and lay down on it. It is still a good road. Take your shoes off. |
| S21 | 99, 983 | 15.7 | 1 | low | 14 | One lamp is enough. It does not need to light the lake. It only needs to be seen from the other side. |
| S22 | 720, 407 | 26.5 | 224 | wall | 14 | The wheel stood still for eleven summers. The day the river came back we had no grain left, so we let it turn for the sound. |
| S23 | 692, 405 | inside | 140 | wall | 10 | We kept the milk here, and in the hot weeks the children. |
| S24 | 1047.6, 931.8 | 33.3 | 0 | low | 13 | This was a sea before it was a field. We found one of its swimmers under the plough, and moved the field. |
| S25 | 1147, 1079 | 38.8 | 220 | lintel | 11 | Mind your head. Mind your lamp. Mind the one who walks behind you. |
| S26 | 1215, 1120 | inside | 0 | wall | 13 | The small ones learned their letters here on wet days. The spelling is theirs. |
| S27 | 965.1, -300.5 | 44.7 | 219 | low | 12 | It was old when our oldest road was new. We asked nothing of it but shade. |
| S28 | 1104, -812 | 85.1 | 223 | low | 13 | These will not open until after we are gone. I planted them facing the road, so that you would see them first. |
| S29 | 14.1, 1290.9 | 16.9 | 1 | way | 13 | Four hundred and six crossed here, carrying chairs and kettles. Halfway over, we were met. |
| S30 | -19, 1326 | 12.9 | 219 | low | 11 | We left the next stone empty. You may have something to say by now. |

### 6.2 Four letters, ink on paper, in the House
- **L1**, desk, under a pebble: "To the people up the river. Our well has gone to mud, and the bed is dry from the bridge to the sea. We are not asking for anything. We only thought someone should know. Farwater, the ninth week without rain."
- **L2**, desk, a draft with two lines crossed out: "To our neighbours at Farwater. Keep the small children back from the river bed on the first morning of next month. You will hear it before you see it. We will be walking behind the water, and we will bring our own chairs."
- **L3**, pinned inside the door: "I was six when we left and I am seventy-one now. The stair has got longer. The wheel still turns. I have trimmed the lamps and counted the oaks. Someone should do this again next year. Wren"
- **L4**, kitchen table, new paper: "Gone on ahead to see to the lamps. Mind the low branch by the oak. The tea is in the tin and the kettle is still warm. No need to hurry."

### 6.3 The empty stone, at about -24, 1331
Blank, clean, chisel on a cloth. Sit there 10 s and a caret appears where captions live. Type up to 60 characters, Enter carves it with `bake()`, Esc leaves it blank. Saved only in this browser (`mw.ownstone`). On later visits it is there, a little more weathered each time (`wear` .25 to .6 over ten visits). Run the banned-word list? No: it is the player's own stone. This is optional work, priority 2.

### 6.4 Milestones
Small knee-high blocks every 500 m of path, about 32, instanced, number only. The number is path distance to Farwater Bridge in *calls* (1 call = 100 m, as far as a voice carries). It is 21 at the spawn, 42 at the Cloud Bench, 0 at the bridge. Nobody explains it. People notice that it falls when they follow water.

## 7. Small delights

### 7.1 When
`Quiet` picks one event at a time. Gap 45-95 s walking, 22-50 s seated, and 12-22 s after sitting down. Same event normally at least 8 min apart (3-5 min for fireflies, fish rings and gusts, 15-25 min for the rare ones). Things you have not seen yet are more likely. No start while the camera turns faster than 0.6 rad/s or a caption is up. It starts 22-36 deg off centre. Simulated hour: **40 events, smallest gap 24 s, 18 of 20 kinds seen [CPU]**. Do not raise the rate: empty time is the point.

### 7.2 The list (pri 1 = first build)
Timed events, run by `Quiet`:

| Id | Pri | What happens | How |
|---|---|---|---|
| deer | 1 | 2-4 roe deer graze at 45-70 m. At 38 m, or when you stop, heads lift one after another | stagger 0.25-0.6 s, hold 3-5 s, one ear flick, graze again. Under 22 m or at a jog they bound 60 m off |
| fireflies | 1 | Sit still 20 s and they come to you | 24 sprites, spring to a slow ring 1.2-3 m round you, blink by report 05. Stand up and they scatter in 0.8 s |
| lapleaf | 1 | A leaf lands on your knee, stays in the bottom edge of frame | falls 6 s, rests, blows off when you rise |
| seeds | 1 | A puff of seeds crosses the lens, three large and soft | 40 sprites, 3 at 0.4-0.7 m with a 60 px blur disc |
| cloudshadow | 1 | A cloud shadow passes over you and the light returns | steer one existing shadow patch over the player, 8 m/s |
| fishrings | 1 | A fish rises near your feet | 3 rings, 0.6 s apart, then a tail flick |
| swifts | 1 | Swifts draw loops round chimney or stair | 9 birds, 14 m/s, bank from curvature |
| wisp | 1 | A rag of cloud crosses the path, you walk through it, everything softens for 3 s | one soft volume 8 x 3 x 5 m, 1.2 m/s |
| woodpecker | 1 | Knocking far away. It stops if you go nearer | 14-20 knocks/s, 0.9 s, 60-120 m, sound only |
| bee | 1 | A bee flies beside you for five steps, checks you, leaves | 0.8 m from the ear, panned |
| gust | 1 | A long wave of grass passes you **toward the Elder Tree** | front 60 m wide, 7 m/s, heading to 1010, -300. The wind knows a good way to go |
| butterfly | 2 | Sit 16 s and one lands on your knee | leaves if view turns over 25 deg/s |
| heron | 2 | Lifts off slowly, legs trailing | 60 m ahead, 2 wingbeats/s |
| kingfisher | 2 | One blue line across the water | 11 m/s, 1.5 s, straight |
| ducklings | 2 | A duck and six ducklings cross, the last one hurries | spline followers, last has a longer lag |
| hare | 2 | Sits up on the path, thinks, goes | 30 m ahead, 3 s |
| sunshower | 2 | 75 s of rain in full sun. Stones darken and the letters shine | `wetness` to 1 in 12 s, dries in 90 s. Faint bow opposite the sun, bearing 110 |
| geese | 2 | A ragged V, very high, heard before seen | 17 birds, call 6 s earlier |
| owl | 3 | In the Elder Tree one knot opens an eye | only within 45 m and standing still |
| thread | 3 | One spider thread catches the sun | 1 px line, sparkle along it |

Always there:

| Id | Pri | What |
|---|---|---|
| boats | 1 | **Paper boats** drift down the Hush. Nine at once, `s = ( s0 + 0.4 t ) % length`, slower at the banks, hidden 3 s under each fall. At the Parting you can take a folded one and set it down. It is real: walk to the bridge and you can meet it |
| kitetree | 1 | Wren's kite in the larch |
| kitesfar | 1 | Five kites over Farwater at 60, 2260, 90-140 m up, 5 m wide, so 6 px from the bridge and 2 px from the tower. They fly only while the sun is up and dip in gusts |
| warmkettle | 1 | Traces of someone an hour ahead: steam from the kettle, swept step, paper at the Parting, fresh shavings at the dock, staked lilies, a drying cloth at the mill, pale notch on the bridge |
| heightmarks | 1 | The door frame that proves they are well |
| beamclock | 1 | The blade of light in the tower |
| surfbones | 1 | Stand still inside the ribs for 6 s and the wind becomes very faint surf. 9 s swell, -36 dB. It stops when you step out |
| darkeyes | 1 | Stop in the deepest part of the mine and your eyes adapt: exposure +1.2 EV over 12 s, salt veins appear |
| drywalk | 1 | Follow the dry channel 579 m, level all the way, to the answer |
| housewindow | 1 | One warm window, lit before you first see it |
| swing | 2 | Moves in wind, creaks. Sit on it: period 2.8 s, 9 deg, horizon stays level |
| cairn | 2 | Gains a stone each session |
| drownedfish | 2 | Small fish leave your ankles on the Drowned Road |
| ownstone | 2 | Your own line (6.3) |
| wetprints | 2 | Wet footprints behind you on dock and stone, dry in 40 s |
| skipstone | 3 | Seated at the water, `E` skips a flat stone, 3-9 hops |

### 7.3 Sound for these
Water, wood, birds, insects, wind only. **No bells, chimes, wind harps, humming or singing.** The mill wheel is the strongest beacon: broadband water plus a wooden knock every 1.1 s, audible at 90 m.

## 8. Sensitive points and the safe variant

Sources are for orientation. If one matters to the user, he should follow his own scholar.

| Risk | Why | Safe variant, already applied |
|---|---|---|
| Giant tree as a revered object | The Dhat Anwat narration is about a tree people hung things on **[SUM: Tirmidhi 2180]** | **Nothing hangs on the Elder Tree.** No ribbons, offerings, lamps or carvings. S27 says they asked nothing of it but shade. The swing is on a different tree |
| Standing stones | Qur'an 5:90 names *al-ansab*, stones set up for sacrifice **[SUM: tafsir]** | Stones are road furniture: broad, low, by the path, facing the walker. Never in rings, never alone on a mound, no bowl or slab in front |
| Reading the stars | Direction-finding is accepted, fortune-telling is not **[SUM: Islamweb, Qur'an 6:97]** | S03: "The way home is all they ever told us." No zodiac, no constellation figures |
| Bells, chimes | "The bell is the musical instrument of Satan" **[SUM: Muslim 2114]** | None anywhere, also none on animals |
| Crosses | Bukhari 5952 **[SUM]** | No cross in signs, windows (vertical bars only), signposts (arms on one side), door boards or garden plan (paths meet in threes) |
| Statues, carved faces | same chapter | None. Wall pictures show plants and objects only |
| Skeleton | Dignity of the dead | A whale, fossil, fenced and respected. No human remains |
| A people "destroyed" | Echoes accounts of punished nations | They chose to go, kindly, and are well |
| Magic | Glowing runes, self-lighting lamps, floating text | None. Every effect has a hand or the weather behind it |
| Walking on water | A miracle in Christian tradition | A visible road, ankle deep, with splashes |
| Ghosts, spirits | Unseen presence | The lamp walker is a living person who left a note. Traces are domestic |
| Temple look | Domes, spires, pointed arches, columns, niches, axial halls | Flat lintels, corbelled heads, leaning-in dry-stone walls, turf roofs |
| Loaded numbers | 666, 7, 13, 19 carry religious or occult meaning for some | The story uses 6, 11, 131, 406 |
| Alcohol, pork | Props | Tea, milk, apples, quince, seed jars |
| Wells and coins | Wishing | No wishing well, no coins in the basin |
| Season words | "Mother Nature", fate, luck, blessing | Banned-word list in the data file, checked by script |

**Poly Haven models to avoid:** `brass_diya_lantern` (Hindu lamp), `carved_wooden_elephant`, `wine_barrel_01`, `GothicBed_01`, any bust or statue. `Lantern_01` and `wooden_lantern_01` are fine.

## 9. Building kit

- **Bench:** two field stones, one plank 1600 x 380 x 50 mm, seat at 0.45 m, worn 12 mm in the middle. The same bench everywhere, so its outline means *rest* from 300 m.
- **Dry-stone wall:** 1.35 m high, 0.70 m base, 0.36 m top, capstones on edge, a through-stone each metre at 0.55 m, a hare hole 0.2 m every 40 m **[INF, usual field-wall sizes]**.
- **Post lamp:** oak post 90 mm, 2.1 m, a shingled box 220 x 220 x 300 mm with vertical bars. Flame 1900 K.
- **Steps:** 2.4-2.8 m wide, rise 0.15, tread 0.45, edges rounded 2-4 cm, dip of 1.5 cm where feet go.
- **Lily pads:** use report 03's 26 pads. Real giant water lilies reach 3.2 m, and Kew's expert guess is 50-60 kg for a 1.2 m leaf **[SUM]**. So make the pads 1.8-2.4 m wide with an upturned rim of 8 cm. They dip 4 cm, spring `w = 5 rad/s, z = .35`. Stand over 6 s and 1 cm of water creeps in. They never fail.

## 10. Sitting and filming

The mechanics are in report 04 (`X`, eye 1.23 m on a bench, 0.82 m on the ground, 1.9 s down, 1.7 s up, FOV 53). This adds where and what.

### 10.1 Sit anywhere [INF]
Allowed at slope under 32 deg and water under 0.25 m. On a slope over 8 deg turn to face downhill, unless a landmark is within 40 deg of view. On rocks, logs, steps and walls 0.30-0.65 m high, use the top. In grass over 0.3 m push it down in a 0.6 m circle and keep it flat for the session. If something solid is within 0.8 m in front, slide sideways up to 0.6 m. **Never refuse**: if a spot is bad, crouch lower and stay.

### 10.2 Frame help on sitting
While the body lowers, ease the view to a composed shot, only if the mouse has been still for 0.4 s:
`lookAz = bearing( subject ) -/+ 14 deg` puts it at 36 % or 64 % across. Horizon at 58 % height for sky shots, 40 % for land. Any mouse move cancels it at once.

**Long take:** after 45 s seated without input, add a pan of +/-5 deg over 110 s (sine, starts from rest). It keeps a talking video alive. Cancel over 1.5 s on input.

### 10.3 Benches
`x` = where the subject lands across the frame (0 left, 1 right) with the default facing **[CPU]**. `Quiet side` = keep your face cam or captions there.

| Id | Place | x, z | Faces | Sun from view | Frame | Quiet side |
|---|---|---|---|---|---|---|
| B01 | Willow Bench | -2, 211 | 8 | -78 | tower .69, stair pines .31 | centre-left |
| B02 | Under the lindens | 262, -338 | 205 | 85 | lawn, willow hill .49 | left |
| B03 | Tower ledge, +19 m | 296, -392 | 210 | 80 | island .28, willow .45, House .70 | far right |
| B04 | Pine Ledge | -200, -868 | 120 | 170 | Elder Tree .45, tower .63 | left |
| B05 | Cloud chairs | -430, -1236 | 0 | -70 | cloud sea | lower third |
| B06 | Traverse turn | -672, -985 | 203 | 87 | House .38, oak .53 | right |
| B07 | Kite Larch root | -862, -598 | 215 | 75 | House .20, oak .42 | right |
| B08 | Swing Oak | -1186, 68 | 262 | 28 | flower sea, low sun .80 | left |
| B09 | Evening bench | -945, 802 | 78 | -148 | willow .30, Ember .51, island .73 | none, the wide shot |
| B10 | Honey bench | -1200, 846 | 285 | 5 | into the sun | lower left |
| B11 | Ember ring | -436, 684 | 40 | -110 | fire, lamps | right |
| B12 | Birch Dock edge | 424, 908 | 282 | 8 | island .23, House .45, sun path .58 | right |
| B13 | Orchard step | 96, 960 | 352 | -62 | willow .52, tower .67 | left |
| B14 | Bridge parapet | -10, 1290 | 178 | 112 | river, kites .48 | both sides |
| B15 | Lily log | 676, 490 | 40 | -110 | falls, mill | right |
| B16 | Cool Room ledge | 694, 407 | 135 | 155 | pond through water | all, it is soft |
| B17 | Vertebra | 1046, 968 | 358 | -68 | Elder Tree .50 in the ribs | sides |
| B18 | Shaft glade | 905, -196 | 291 | -1 | light shafts | lower third |
| B19 | Elder root | 985, -284 | 118 | 172 | trunk and ferns | left |
| B20 | Garden bench | 1110, -812 | 0 | -70 | basin, hedges .50 | sides |

### 10.4 Walks for one take (at 1.6 m/s)
| Take | Length | Min | Mood |
|---|---|---|---|
| Lantern Way (P10), flat gravel | 556 m | 5.8 | easiest to talk over |
| First Rise (P1) | 528 m | 5.5 | opening shot |
| Drowned Road, shore to shore | about 445 m | 4.6 | the one people will ask about |
| Dry channel, level | 579 m | 6.0 | calm, pine and stone |
| Canola Furrow (P7) | 905 m | 9.4 | pink dusk |
| Fern Gap (P15) | 749 m | 7.8 | into the forest |
| Birch Shore (P12) | 1195 m | 12.4 | long, gentle |

During an auto-walk, `Quiet` keeps running and captions stay off.

## 11. Build order

1. `ringscript` + `waystone` + 30 stones, `StoneReader`, captions. Placement from the data file.
2. The three big silent facts: dry channel and Parting, Drowned Road, turning wheel.
3. House with letters, door marks and kettle. Bridge with notches and kites.
4. `Quiet` with the eleven pri-1 events. Paper boats.
5. Mine hall with the Children's Wall. Cool Room.
6. Pri 2 and 3.

**Accept when:** `09-story-discovery.check.mjs` prints "all good"; a stranger can answer at least three questions of 3.4 after 40 minutes; with captions off, 10 minutes of footage shows no text at all; nobody says "gravestone", "temple" or "ghost" when shown the stills.

Cost **[INF]**: stones and milestones under 0.1 ms, boats and kites one instanced draw each, animals at most 4 skinned meshes at once. Local save keys: `mw.delights`, `mw.ownstone`, `mw.captions`, `mw.visits`.

## 12. Risks

| Risk | Handling |
|---|---|
| Blocks read as graves | Broad shape rule, always beside a path, never two in a row |
| "An hour ahead" feels eerie | Only tidy, useful, warm traces. Letter L4 says it plainly. If a tester shivers, cut the drying cloth and the shavings first |
| Map still moves | Positions are data. Rerun the check. The snapshot used here matched the file on disk when I finished |
| Animals look cheap | They stay beyond 22 m and are brief. If an animal is not good enough, ship its sound and its ripple only. No CC0 deer was found in `08-assets.json` |
| Drowned Road looks odd from above | The bank is 1.6:1 under green water. Fade by depth, check from the tower ledge |
| Cool Room and mine need terrain holes | Same mechanism for both. If it slips, the Cool Room becomes an overhang with a veil |
| Pads carry a walker only in theory | The 50-60 kg figure is an expert estimate for a small leaf, untested for big ones |
| Script "translates" silent letters | Fine, it is a spelling cipher. S26 covers for it: "The spelling is theirs" |

**Not verified:** page text of the hadith and tafsir links, UNESCO pages and most history rows were read as search summaries only. GDC talks (*Journey*, *A Short Hike*, *Dear Esther*, *Firewatch*) were not watched. Animal behaviour numbers are my estimates.

## 13. Sources

Games: CEDEC 2017 translation https://gist.github.com/idbrii/e39fe96279aa1670319bfa521d907399 · height analysis https://www.gamedeveloper.com/design/breath-of-the-wild-open-world-analysis-gravity-to-go-forward · Outer Wilds https://www.gamedeveloper.com/design/live-die-repeat-how-i-outer-wilds-i-piques-curiosity-in-an-ambivalent-solar-system · Journey https://www.gamedeveloper.com/game-platforms/in-depth-hunicke-and-chen-talk-tgc-s-intriguing-new-i-journey-i- · The Witness https://fletcher.studio/blog/2017/5/26/the-witness-designing-video-game-environments · Dear Esther https://www.pcworld.com/article/468874/up_close_with_dear_esther_level_designer_robert_briscoe.html · A Short Hike https://www.gamesradar.com/games/open-world/a-short-hike-dev-says-wheres-waldo-moments-like-zelda-breath-of-the-wilds-korok-seeds-help-to-stop-you-getting-too-bored-when-traveling-around-in-open-world-games · Ueda https://gamedeveloper.com/design/-i-ico-i-creator-ueda-on-his-design-ethos-and-development-style

History: https://whc.unesco.org/en/list/1207/ (aflaj) · https://whc.unesco.org/en/list/1186 (whales) · https://whc.unesco.org/en/list/1668 (caravanserais) · https://www.atlasobscura.com/articles/object-of-intrigue-ancient-persian-water-clocks · https://en.wikipedia.org/wiki/Hunger_stone · https://cp.copernicus.org/articles/16/1821/2020/ · https://99percentinvisible.org/article/tsunami-stones-ancient-japanese-markers-warn-builders-high-water/ · https://muslimheritage.com/darb-zubayda/ · https://islamsci.mcgill.ca/RASI/BEA/Ulugh_Beg_BEA.htm · https://romaninscriptionsofbritain.org/inscriptions/TabVindol346 · https://ich.unesco.org/en/RL/knowledge-skills-and-rituals-related-to-the-annual-renewal-of-the-qeswachaka-bridge-00594 · https://en.wikipedia.org/wiki/Dry_stone · https://archive.aramcoworld.com/issue/196502/manners.in.the.middle.east.htm · https://www.nhm.ac.uk/discover/news/2022/july/worlds-largest-waterlily-bigger-than-double-bed.html

Sensitivity: https://sunnah.com/tirmidhi:2180 · https://sunnah.com/muslim:2114 · https://sunnah.com/bukhari:5952 · https://quran.com/5/90/tafsirs · https://quran.com/6/97/tafsirs · https://www.islamweb.net/en/article/213190/sharia-stance-on-astrology-i

Restoration: https://experts.umn.edu/en/publications/a-review-of-the-limitations-of-attention-restoration-theory-and-t/ · https://pmc.ncbi.nlm.nih.gov/articles/PMC6218585

Local: three 0.188 `src/nodes/accessors/Normal.js`, `src/nodes/display/NormalMapNode.js`; `03-terrain-world.proto.mjs`; `04-camera-movement.md`; `08-assets.json`.
