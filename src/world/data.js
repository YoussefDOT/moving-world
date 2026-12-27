// data.js - the map of Moving World as plain data. Ported from docs/research/03-terrain-world.proto.mjs, plus the torus lands,
// small waters and story shapes from reports 09 and 10. No three.js here: used by the bake, the workers, the tests and the game.
// Axes: +X east, +Z south, Y up, metres. Heading h: dir = ( sin h, 0, -cos h ). The world is a 4096 m torus, see wrap.js.
// After any edit: node tools/world/bake.mjs && node tools/world/check.mjs
import { L, wrapD } from './wrap.js';

export const WORLD = { size: L, half: L / 2, seed: 20261226, spawn: { x: - 12, z: 236, heading: 20 } };
export const SUN_AZ = 290;                                   // fixed compass azimuth of the sun

// id, name, centre x, z, radius (normalises distance), sun elevation target deg, mood number in report 05
export const BIOMES = [
	[ 'down',   'Willow Down',        0,   250, 330, 34, 1 ],
	[ 'lawn',   'Linden Lawn',      130,  - 230, 330, 42, 7 ],
	[ 'stair',  'Stone Stair',    - 190,  - 720, 310, 46, 9 ],
	[ 'cloud',  'Cloudsea Ridge', - 430, - 1190, 360, 14, 2 ],
	[ 'amber',  'Amber Slopes',   - 870,  - 560, 360, 11, 4 ],
	[ 'canola', 'Canola Sea',    - 1040,    110, 400,  6, 3 ],
	[ 'hearth', 'Hearth Hill',   - 1050,    830, 380, 10, 5 ],
	[ 'lake',   'Birch Lake',        80,    920, 460, 13, 11 ],
	[ 'bone',   'Whalebone Flats', 1090,   1010, 400, 24, 13 ],
	[ 'lily',   'Lily Hollow',      740,    420, 260, 40, 12 ],
	[ 'hollow', 'Hollow of Light',  860,  - 170, 360, 20, 6 ],
	[ 'grey',   'Grey Garden',     1110,  - 830, 340, 38, 8 ],
];
export const BIOME_IDS = BIOMES.map( b => b[ 0 ] );
// the same areas appear again in the far lands that close the torus: [biome id, x, z, radius]
export const ANCHORS = [
	[ 'lake',      0,   2048, 340 ],                        // Farwater Mere, the reedy lake on the north-south seam, under the clouds
	[ 'down',    2030,    700, 400 ],                       // Long Vale, flower meadow along the Longwater
	[ 'hollow',  1700,  - 330, 280 ],                       // misty forest on the east wall
	[ 'amber',   2060, - 1180, 330 ],                       // golden grass at the north gate of the vale
	[ 'bone',    1450,   1900, 280 ],
];

// ridges: polyline [x, z, crest y]; half-width wP on the + side (south of a W>E line, west of a N>S line), wN on the other; s 0 round .. 1 sharp; taper = metres over which each end grows slim; vary = share by which the crest rises and falls on its own
export const RIDGES = [
	// The Spine is one crest line with uneven massifs: Kite Peak, the Shelf, the Notch, the Twins, the Horn, Broadback
	{ n: 'Spine', wP: 640, wN: 430, s: .45, taper: [ 420, 460 ], p: [ [ - 1575, - 1265, 176 ], [ - 1390, - 1335, 238 ], [ - 1180, - 1415, 286 ], [ - 960, - 1375, 226 ], [ - 720, - 1330, 236 ], [ - 430, - 1240, 212 ], [ - 270, - 1290, 242 ], [ - 140, - 1330, 246 ],
		[ 30, - 1385, 258 ], [ 170, - 1350, 312 ], [ 330, - 1390, 280 ], [ 470, - 1430, 320 ], [ 565, - 1412, 376 ], [ 690, - 1440, 312 ], [ 860, - 1460, 296 ], [ 1010, - 1425, 320 ], [ 1160, - 1400, 306 ], [ 1330, - 1340, 246 ], [ 1470, - 1285, 226 ] ] },
	{ n: 'HornSpur',     wP: 230, wN: 180, s: .45, p: [ [ 575, - 1412, 334 ], [ 520, - 1300, 250 ], [ 545, - 1190, 172 ], [ 500, - 1090, 110 ] ] },
	{ n: 'BroadbackSpur', wP: 260, wN: 220, s: .30, p: [ [ 1060, - 1420, 298 ], [ 1010, - 1290, 240 ], [ 905, - 1170, 172 ], [ 850, - 1060, 116 ] ] },
	{ n: 'TwinSpur',     wP: 190, wN: 200, s: .40, p: [ [ 165, - 1352, 284 ], [ 120, - 1230, 218 ], [ 20, - 1140, 170 ], [ - 30, - 1060, 142 ] ] },
	{ n: 'KiteSpur',     wP: 230, wN: 200, s: .40, p: [ [ - 1180, - 1412, 276 ], [ - 1230, - 1270, 206 ], [ - 1180, - 1130, 148 ], [ - 1250, - 1000, 108 ] ] },
	{ n: 'NorthHorn',    wP: 240, wN: 240, s: .42, p: [ [ 565, - 1412, 336 ], [ 640, - 1540, 262 ], [ 600, - 1640, 150 ], [ 660, - 1720, 58 ] ] },
	{ n: 'NorthTwin',    wP: 200, wN: 240, s: .40, p: [ [ 180, - 1356, 284 ], [ 230, - 1500, 206 ], [ 180, - 1610, 100 ], [ 220, - 1700, 44 ] ] },
	{ n: 'EastWall',     wP: 300, wN: 300, s: .30, vary: .20, taper: [ 260, 0 ], p: [ [ 1590, - 1200, 196 ], [ 1580, - 960, 190 ], [ 1550, - 650, 210 ], [ 1600, - 330, 168 ], [ 1590, - 60, 178 ], [ 1545, 170, 116 ], [ 1530, 300, 106 ], [ 1540, 470, 146 ], [ 1590, 760, 136 ], [ 1600, 1100, 128 ], [ 1540, 1600, 112 ] ] },
	{ n: 'SouthWall',    wP: 300, wN: 300, s: .16, vary: .30, p: [ [ - 1700, 1500, 122 ], [ - 1330, 1590, 136 ], [ - 1000, 1550, 118 ], [ - 560, 1500, 112 ], [ - 340, 1540, 92 ] ] },
	{ n: 'SouthWallE',   wP: 300, wN: 300, s: .16, vary: .30, p: [ [ 320, 1540, 92 ], [ 640, 1560, 126 ], [ 900, 1610, 108 ], [ 1200, 1590, 122 ], [ 1540, 1600, 112 ] ] },
	{ n: 'WestLip',      wP: 220, wN: 260, s: .10, p: [ [ - 1500, - 900, 96 ], [ - 1560, - 300, 70 ], [ - 1520, 300, 62 ], [ - 1560, 800, 84 ] ] },
	{ n: 'EveningDivide', wP: 560, wN: 250, s: .30, p: [ [ - 600, - 1080, 214 ], [ - 560, - 760, 196 ], [ - 520, - 470, 160 ], [ - 470, - 220, 112 ] ] },
	{ n: 'EveningLow',   wP: 260, wN: 220, s: .25, p: [ [ - 470, - 220, 112 ], [ - 420, - 60, 82 ], [ - 395, 45, 58 ], [ - 375, 180, 80 ], [ - 360, 330, 84 ], [ - 320, 480, 62 ] ] },
	{ n: 'FernRise',     wP: 210, wN: 190, s: .25, p: [ [ 550, - 500, 98 ], [ 530, - 340, 102 ], [ 514, - 150, 84 ], [ 505, - 12, 58 ], [ 500, 150, 84 ], [ 480, 340, 70 ] ] },
	{ n: 'WillowDown',   wP: 160, wN: 165, s: .10, p: [ [ - 260, 300, 58 ], [ - 120, 222, 68 ], [ 0, 206, 74.6 ], [ 130, 232, 69 ], [ 260, 310, 58 ] ] },
	{ n: 'GardenScreen', wP: 210, wN: 190, s: .30, p: [ [ 860, - 560, 96 ], [ 970, - 520, 120 ], [ 1085, - 510, 112 ], [ 1300, - 480, 136 ] ] },
	{ n: 'GullRidge',    wP: 190, wN: 190, s: .30, p: [ [ 660, 745, 46 ], [ 760, 710, 66 ], [ 900, 760, 72 ], [ 1040, 650, 58 ], [ 1180, 600, 84 ], [ 1300, 600, 96 ] ] },
	{ n: 'ValeRib',      wP: 190, wN: 150, s: .20, p: [ [ - 1800, - 760, 30 ], [ - 1860, - 560, 46 ], [ - 1840, - 330, 38 ], [ - 1880, - 160, 24 ] ] },      // low rise that bends the vale
];

// small corrections of the finished land that open or close a view: name, x, z, radius, metres up or down (smooth bump)
export const EASES = [ [ 'yews from the mist crest', 1090, - 562, 46, - 5 ], [ 'tower from the gate', 1086, - 762, 34, - 1.4 ], [ 'dish for the Sky Flat', 1020, 922, 118, - .13 ],
	[ 'Hush bank beside the Drowned Ferns', 786, 150, 74, .6 ], [ 'the same, upstream', 776, 92, 46, .4 ] ];

// round hills and crags: name, x, z, rx, rz, rot deg, top y, power
export const HILLS = [
	[ 'HearthHill', - 1080, 850, 430, 360, 15, 124, 1.8 ], [ 'TowerHill', 330, - 430, 270, 215, 25, 84, 1.6 ],
	[ 'TowerCrag', 304, - 404, 74, 60, 25, 101, 5.0 ],       // steep sides, flat top, sheer over the lawn
	[ 'Lookout', - 160, 640, 90, 70, 0, 40, 2.0 ], [ 'BoneHead', 1214, 1123, 96, 74, 32, 62, 2.2 ],         // the mine hill
	[ 'LakeScreen', - 20, 398, 170, 72, 6, 66, 2.0 ],        // hides the lake behind the spawn
	[ 'OakKnoll', - 1190, 60, 150, 120, 0, 52, 2.0 ], [ 'EastKnoll', 1180, 180, 170, 140, 20, 78, 2.0 ], [ 'SouthKnoll', - 640, 1180, 210, 150, 40, 66, 2.0 ], [ 'BrimKnoll', 760, 1180, 190, 130, - 20, 52, 2.0 ],
	[ 'KiteMeadow', 70, 2275, 120, 70, 10, 18, 1.6 ], [ 'ValeKnoll', 1985, 330, 150, 110, 35, 40, 1.8 ], [ 'GateKnoll', - 1880, - 1420, 170, 120, - 25, 44, 1.8 ], [ 'FarKnoll', - 900, - 1900, 210, 120, 15, 48, 1.7 ], [ 'SouthDowns', 720, 1960, 230, 110, - 10, 42, 1.7 ], [ 'DuskKnoll', - 1420, 1960, 200, 150, 30, 50, 1.8 ],
];
export const BOWLS = [ [ 'CloudBowl', - 430, - 1590, 400, 345, 17, .72 ] ];   // name, x, z, rx, rz, floor y, feather: opens north to the lowlands
export const PADS = [                                        // name, x, z, radius, y, feather
	[ 'TowerBase', 300, - 400, 24, 100, 22 ], [ 'HearthHouse', - 1016, 742, 26, 112, 48 ], [ 'EmberCourt', - 430, 690, 30, 27, 40 ],
	[ 'FountainCourt', 1110, - 830, 60, 86, 60 ], [ 'LawnGreen', 130, - 230, 120, 46, 130 ], [ 'CloudPlateau', - 430, - 1165, 80, 206, 190 ],
	[ 'BoneFlat', 1060, 960, 170, 34, 150 ], [ 'MineMouth', 1148, 1083, 9, 40, 22 ], [ 'MineExit', 1297, 1168, 9, 39.2, 20 ],
];

// ---------------------------------------------------------------- WATER
// still water made of circles [x, z, r]
export const LAKES = [
	{ n: 'Birch Lake', y: 14,   depth: 9,   warp: 26, shore: 60, c: [ [ - 120, 930, 150 ], [ 60, 960, 190 ], [ 250, 900, 165 ], [ 150, 1080, 150 ], [ - 20, 1090, 120 ], [ - 250, 880, 85 ] ], island: [ [ 95, 985, 34 ] ] },
	{ n: 'Lily Pond',  y: 26,   depth: 2.2, warp: 9,  shore: 22, c: [ [ 735, 455, 42 ], [ 775, 470, 38 ], [ 705, 485, 34 ], [ 748, 505, 36 ] ], island: [ [ 752, 478, 8 ] ] },
	{ n: 'Grey Basin', y: 84.66, depth: .6,  warp: 0,  shore: 1,  c: [ [ 1110, - 830, 4.2 ] ], island: [] },
	{ n: 'Farwater Mere', y: 10.4, depth: 5.5, warp: 26, shore: 60, c: [ [ 0, 2048, 132 ], [ - 78, 2006, 84 ], [ 86, 2092, 88 ], [ 40, 1990, 90 ] ], island: [ [ 34, 2070, 13 ] ] },
];
// rivers [x, z, water y or null, half-width]. null is solved downstream as min( previous - fall, land - 0.5 ). Numbers are pinned (pools, falls).
// Coordinates may run past +-2048: the course simply continues on the other side of the torus.
export const RIVERS = [
	{ n: 'Hush',      p: [ [ 250, - 1010, null, 1.0 ], [ 330, - 880, null, 1.3 ], [ 470, - 790, null, 1.6 ], [ 640, - 700, null, 2.0 ], [ 720, - 520, null, 2.4 ], [ 760, - 330, null, 2.8 ], [ 830, - 150, null, 3.2 ], [ 815, 60, null, 3.4 ], [ 785, 220, null, 3.6 ], [ 752, 340, 31.4, 4.0 ], [ 745, 398, 30.6, 4.6 ], [ 744, 402, 28.6, 5.2 ], [ 741, 415, 28.4, 5.4 ], [ 740, 419, 26, 6.0 ], [ 738, 436, 26, 6.0 ] ] },
	{ n: 'HushLow',   p: [ [ 722, 515, 26, 3.0 ], [ 660, 600, null, 3.4 ], [ 560, 680, null, 3.8 ], [ 450, 770, 14.6, 4.4 ], [ 350, 850, 14, 6.0 ] ] },
	{ n: 'Thread',    p: [ [ - 700, - 720, null, .7 ], [ - 790, - 560, null, .9 ], [ - 830, - 330, null, 1.1 ], [ - 780, - 60, null, 1.4 ], [ - 690, 180, null, 1.7 ], [ - 590, 400, null, 2.0 ], [ - 505, 600, null, 2.2 ], [ - 400, 790, null, 2.5 ], [ - 300, 860, 14, 3.5 ] ] },
	{ n: 'Outflow',   fall: .0012, p: [ [ 10, 1170, 14, 6.0 ], [ - 10, 1280, 13.75, 5.6 ], [ - 15, 1420, 13.5, 5.6 ], [ - 14, 1500, 13.35, 5.0 ], [ - 10, 1620, 11.1, 5.4 ], [ 4, 1760, 10.8, 6.4 ], [ - 6, 1880, 10.45, 7.0 ], [ - 2, 1960, 10.4, 8.0 ], [ 0, 2010, 10.4, 8.0 ] ] },   // slow to the bridge, a reach of rapids through the south gorge, slow again into the mere
	{ n: 'Longwater', fall: .0018, p: [ [ 2130, 1240, null, 1.0 ], [ 2085, 1060, null, 1.8 ], [ 2000, 860, null, 2.6 ], [ 2075, 640, null, 3.0 ], [ 2100, 420, null, 3.4 ], [ 2045, 190, null, 3.8 ], [ 2005, - 60, null, 4.2 ], [ 2080, - 300, null, 4.6 ], [ 2020, - 560, null, 5.0 ], [ 2090, - 800, null, 5.2 ], [ 2035, - 1040, null, 5.4 ], [ 2060, - 1260, null, 5.6 ], [ 1960, - 1480, null, 5.8 ], [ 1770, - 1650, null, 6.0 ], [ 1500, - 1750, null, 6.2 ], [ 1230, - 1800, null, 6.4 ], [ 980, - 1890, null, 6.6 ], [ 740, - 1920, null, 6.8 ], [ 500, - 1890, null, 7.0 ], [ 300, - 1950, null, 7.4 ], [ 150, - 2010, 10.4, 8 ], [ 70, - 2030, 10.4, 8 ] ] },   // the vale river: north along the x seam, then west under the clouds to the mere
];
// brooks 0.5 to 3 m wide that one can step into (report 10, 10.2). Same row format; a name instead of a number takes the level of that pool.
// from / into name the still water or river at the ends. steep = largest fall per metre (default .7), for brooks that come down a wall.
export const BROOKS = [
	{ n: 'Stair Rill',    into: 'Sunken Mirror', p: [ [ - 158, - 925, null, .25 ], [ - 157, - 905, null, .3 ], [ - 156, - 888, null, .35 ], [ - 188, - 844, null, .4 ], [ - 164, - 760, null, .45 ], [ - 100, - 696, null, .55 ], [ - 52, - 690, null, .6 ], [ 36, - 612, null, .7 ], [ 60, - 540, null, .7 ], [ 110, - 470, null, .75 ], [ 200, - 330, null, .8 ], [ 180, - 215, null, .8 ], [ 250, - 130, null, .85 ], [ 342, - 93, null, .9 ], [ 318, - 20, null, 1.0 ], [ 292, 100, null, 1.0 ] ] },
	{ n: 'Linden Spring', from: 'Spring Pool', into: 'Birch Lake', p: [ [ 290, 470, null, .5 ], [ 240, 505, null, .6 ], [ 156, 564, null, .8 ], [ 172, 648, null, .95 ], [ 200, 705, null, 1.1 ], [ 215, 742, null, 1.6 ] ] },
	{ n: 'Little Lee',    into: 'Birch Lake', p: [ [ - 92, 470, null, .25 ], [ - 30, 500, null, .3 ], [ 30, 560, null, .4 ], [ 20, 640, null, .45 ], [ - 15, 690, null, .55 ], [ - 40, 735, null, .6 ], [ - 24, 776, null, 1.0 ] ] },
	{ n: 'Furrow Brook',  from: 'Gold Water', into: 'Thread', p: [ [ - 952, 272, null, .6 ], [ - 860, 276, null, .7 ], [ - 820, 334, null, .8 ], [ - 764, 345, null, .8 ], [ - 728, 430, null, .9 ], [ - 702, 516, null, 1.0 ], [ - 640, 574, null, 1.1 ], [ - 556, 612, null, 1.2 ], [ - 487, 637, null, 1.3 ] ] },
	{ n: 'Amber Rill',    into: 'Amber Eye', p: [ [ - 1056, - 860, null, .25 ], [ - 1092, - 760, null, .4 ], [ - 1190, - 715, null, .5 ], [ - 1144, - 650, null, .5 ], [ - 1212, - 540, null, .6 ], [ - 1184, - 392, null, .7 ], [ - 1090, - 260, null, .8 ], [ - 1040, - 140, null, 1.0 ] ] },
	{ n: 'Bone Seep',     from: 'Sky Flat', into: 'Birch Lake', p: [ [ 935, 960, null, .4 ], [ 880, 960, null, .5 ], [ 832, 1006, null, .6 ], [ 776, 964, null, .7 ], [ 745, 940, 'East Tarn', .9 ], [ 676, 1056, null, 1.0 ], [ 624, 1064, null, 1.0 ], [ 596, 1092, null, 1.1 ], [ 525, 1075, null, 1.2 ], [ 469, 983, null, 1.2 ], [ 420, 955, null, 1.3 ], [ 380, 960, null, 2.0 ] ] },
	{ n: 'Fern Trickle',  into: 'Lily Pond', p: [ [ 1240, 412, null, .25 ], [ 1148, 408, null, .35 ], [ 1040, 470, null, .45 ], [ 937, 531, 'Fern Pond', .6 ], [ 850, 560, 'Fern Pond', .6 ], [ 812, 545, null, .6 ], [ 782, 520, null, 1.0 ] ] },
	{ n: 'Grey Rill',     into: 'Grey Sink', p: [ [ 1120, - 1010, null, .25 ], [ 1095, - 940, null, .35 ], [ 996, - 848, null, .5 ], [ 985, - 780, null, .8 ] ] },
];
BROOKS.push(
	{ n: 'Cloud Rill',    into: 'Farwater Mere', steep: 2.4, p: [ [ - 424, 2768, null, .3 ], [ - 432, 2728, null, .35 ], [ - 428, 2690, null, .45 ], [ - 432, 2650, null, .5 ], [ - 420, 2606, null, .6 ], [ - 396, 2540, null, .7 ], [ - 372, 2470, null, .7 ], [ - 306, 2392, null, .8 ], [ - 240, 2316, null, .8 ], [ - 184, 2242, null, .9 ], [ - 132, 2170, null, 1.0 ], [ - 96, 2120, null, 1.2 ] ] },   // falls down the wall under the cloud bench, over the steps twice, to the mere
	{ n: 'Wall Rill',     into: 'Elder Mirror', p: [ [ 1452, 336, null, .25 ], [ 1392, 284, null, .3 ], [ 1362, 214, null, .4 ], [ 1318, 150, null, .5 ], [ 1250, 82, null, .5 ], [ 1172, 20, null, .6 ], [ 1112, - 34, null, .7 ], [ 1070, - 52, null, .8 ] ] },
	{ n: 'Vale Rill',     into: 'Longwater', p: [ [ 1596, 338, null, .25 ], [ 1670, 292, null, .3 ], [ 1744, 228, null, .4 ], [ 1804, 172, null, .6 ], [ 1846, 118, null, .7 ], [ 1906, 88, null, .8 ], [ 1972, 104, null, .9 ], [ 2036, 140, null, 1.0 ] ] },
);
export const RILLS = BROOKS;
// ponds in natural hollows (report 10, 10.3): name, seed x, z (deepest point), water level, expected area m2. The bake floods the hollow and lowers the level until it is contained.
export const POOLS = [
	[ 'First Water', 112, 80, 39.5, 900, 16 ], [ 'Sunken Mirror', 284, 136, 35.8, 10524 ], [ 'Gold Water', - 1020, 256, 33.0, 4920 ], [ 'Amber Eye', - 984, - 64, 33.1, 3440 ], [ 'Elder Mirror', 1004, - 56, 40.6, 23136 ], [ 'Morning Water', 868, - 224, 42.24, 11292 ],
	[ 'Sky Flat', 1028, 900, 33.32, 13392 ], [ 'Bone Mirror', 1318, 810, 29.35, 11000 ], [ 'Grey Water', 1244, - 660, 64, 8280 ], [ 'Fern Pond', 872, 544, 36.9, 4360 ], [ 'Grey Sink', 1004, - 784, 63.5, 7760 ], [ 'Drowned Ferns', 668, 144, 38.56, 13000 ], [ 'Spring Pool', 304, 484, 35, 1968 ],
	[ 'Cloud Cup', - 604, - 1084, 193.5, 216 ], [ 'Rowan Tarn', - 1088, - 548, 46.3, 1728 ], [ 'Hush Backwater', 564, - 716, 53.6, 3576 ], [ 'Stair Pool', 316, - 656, 56.1, 3040 ], [ 'East Tarn', 736, 916, 25, 5856 ], [ 'Reed Meadow', - 428, 984, 28.9, 2492 ], [ 'Thread Meadow', - 640, 500, 33.5, 4628 ],
].map( p => ( { n: p[ 0 ], x: p[ 1 ], z: p[ 2 ], y: p[ 3 ], area: p[ 4 ], dig: p[ 5 ] } ) );   // dig = radius of a pond that has no hollow of its own
// where a path wades a pond: the bake lifts or lowers it so the water over it is `under` deep, inside r metres of x, z
export const SPITS = [
	{ path: 'P14', pool: 'Elder Mirror', at: [ 1004, - 56, 170 ], under: [ 0, .05 ] },        // a low grassy spit between two mirrors
	{ path: 'P7', pool: 'Gold Water', at: [ - 1056, 272, 19 ], under: [ .05, .15 ] }, { path: 'P16', pool: 'Morning Water', at: [ 878, - 176, 13 ], under: [ .02, .07 ] },
];
// walkable water worth stopping for (report 10, 10.4): what, path, x, z, depth of the water m
export const FORDS = [
	[ 'Drowned Road', 'P12', 111, 764, .16 ], [ 'Sky Flat', 'P13', 1012, 878, .14 ], [ 'Elder Mirror spit', 'P14', 1000, - 50, .05 ], [ 'Drowned Ferns', 'P14', 742, 140, .32 ], [ 'Morning Water', 'P16', 862, - 167, .08 ], [ 'Gold Water', 'P7', - 1057, 266, .16 ],
	[ 'lower step fall', 'P4', - 61, - 694, .01 ], [ 'middle step fall', 'P4', - 158, - 749, .01 ], [ 'upper step fall', 'P4', - 167, - 876, .03 ], [ 'Thread ford', 'P8', - 738, 64, .15 ], [ 'Thread slab', 'P9', - 460, 691, .02 ], [ 'Little Lee', 'P10', - 14, 689, .1 ], [ 'Little Lee', 'P11', 20, 640, .1 ],
	[ 'Linden Spring ford', 'P12', 192, 692, .18 ], [ 'HushLow wade', 'P12', 455, 760, .4 ], [ 'Bone Seep stones', 'P12', 469, 983, .25 ], [ 'Farwater slipway', 'P12', - 10, 1290, .6 ], [ 'Lily pads', 'P14', 678, 488, 1.2 ], [ 'Hush stones', 'P14', 812, 53, .6 ], [ 'Hush ford', 'P16', 828, - 152, .5 ],
	[ 'Grey Rill steps', 'P17', 992, - 842, .02 ], [ 'the Parting', 'P17', 409, - 826, .45 ], [ 'Bone Mirror shore', 'P18', 1246, 780, .04 ], [ 'Fern Trickle flush', 'P18', 937, 531, .01 ], [ 'above the falls', 'P18', 757, 338, .5 ],
];
// small wet spots on and beside the paths (report 10, 10.5): s trickle across the path, p puddle, d dripping bank with a wet foot, c rock cup, f sheet over rock
export const SMALL_WATER =   // path: [ [ x, z, kind ], ... ]
  {P1:[[28,177,'d'],[58,125,'s'],[70,38,'s'],[103,-57,'s'],[124,-154,'p']],
  P2:[[129,-205,'s'],[120,-283,'s'],[228,-520,'p'],[289,-553,'p'],[380,-541,'p'],[433,-497,'p'],[423,-373,'p'],[367,-386,'d']],
  P3:[[127,-204,'s'],[68,-290,'p'],[-6,-366,'p'],[-70,-441,'p'],[-122,-525,'s']],
  P4:[[-182,-576,'c'],[-161,-616,'c'],[-251,-790,'c'],[-156,-945,'c']],
  P5:[[-182,-962,'s'],[-283,-980,'c'],[-270,-1050,'c'],[-360,-1080,'c'],[-413,-1061,'s'],[-385,-1124,'c'],[-430,-1200,'c'],[-536,-1182,'c']],
  P6:[[-665,-1029,'c'],[-710,-916,'s'],[-735,-830,'d'],[-757,-742,'f'],[-802,-686,'d'],[-834,-640,'d'],[-874,-571,'d'],[-900,-471,'p'],[-884,-344,'d'],[-921,-273,'d'],[-945,-149,'s']],
  P7:[[-980,0,'p'],[-1001,82,'s'],[-1053,203,'s'],[-1051,380,'s'],[-1132,483,'p'],[-1179,538,'d'],[-1174,630,'s'],[-1095,703,'d'],[-1023,753,'s']],
  P8:[[51,69,'s'],[-52,61,'s'],[-179,71,'s'],[-257,55,'s'],[-362,37,'p'],[-426,44,'p'],[-559,44,'p'],[-614,52,'s'],[-860,52,'p'],[-927,24,'s']],
  P9:[[-1011,761,'s'],[-926,856,'d'],[-818,893,'s'],[-774,886,'d'],[-710,859,'d'],[-610,770,'p'],[-558,724,'s']],
  P10:[[-419,694,'s'],[-319,731,'s'],[-251,738,'s'],[-147,705,'p'],[85,697,'p']],
  P11:[[-60,220,'p'],[-135,268,'p'],[-180,312,'p'],[-202,441,'p'],[-132,529,'p'],[-44,597,'s'],[106,697,'p']],
  P12:[[110,700,'p'],[306,697,'p'],[370,715,'s'],[480,863,'s'],[410,1088,'p'],[335,1168,'d'],[299,1196,'p'],[230,1238,'s'],[111,1279,'d']],
  P13:[[485,860,'p'],[629,848,'p'],[695,831,'s'],[778,803,'d'],[883,765,'d'],[952,808,'p'],[1121,1038,'p'],[1135,1061,'p']],
  P14:[[501,679,'s'],[596,574,'p'],[692,353,'p'],[711,276,'p']],
  P15:[[443,-31,'p'],[549,-16,'p'],[637,-47,'d'],[685,-71,'s'],[763,-116,'s']],
  P16:[[962,-296,'d'],[958,-362,'s'],[1003,-416,'d'],[1076,-490,'c'],[1072,-573,'c']],
  P17:[[1086,-787,'c'],[930,-853,'s'],[812,-837,'s'],[758,-815,'c'],[629,-766,'s'],[228,-858,'s'],[125,-865,'s'],[17,-881,'s'],[-39,-904,'f'],[-150,-953,'p']],
  P19:[[-1020,760,'s'],[-1128,814,'p'],[-1200,846,'p']],
  P20:[[475,868,'s']],
  P21:[[-38,1352,'p'],[-44,1452,'s'],[-42,1548,'s'],[-50,1640,'p'],[-52,1738,'s'],[-84,1838,'p'],[-160,1918,'s'],[-198,2012,'p'],[-178,2110,'s'],[-96,2196,'p'],[-8,2236,'p']],
  P22:[[-72,2240,'p'],[-120,2318,'s'],[-206,2398,'p'],[-290,2458,'s'],[-498,2530,'p'],[-592,2600,'c'],[-536,2666,'c'],[-396,2712,'c'],[-352,2747,'c'],[-425,2788,'s'],[-484,2820,'c'],[-450,2868,'c']],
  P23:[[1022,-26,'s'],[1100,56,'p'],[1190,115,'s'],[1290,160,'d'],[1460,266,'c'],[1530,280,'c'],[1600,254,'d'],[1680,162,'s'],[1760,106,'p'],[1930,192,'s'],[2140,150,'p'],[2235,102,'s'],[2330,116,'p'],[2430,112,'s'],[2530,74,'p'],[2628,55,'s'],[2722,48,'p'],[2812,30,'p'],[2908,66,'s'],[3005,42,'p'],[3100,8,'s']],
  P18:[[1146,884,'p'],[1187,697,'d'],[1059,657,'p'],[985,593,'d'],[857,426,'p'],[805,402,'p']]};
// kind: half length along the path, half width across it, depth of the hollow, water depth in it, metres
export const SPOT_KINDS = {
	p: { n: 'puddle',  a: 2.1, b: 1.4, dig: .10, water: .06 },
	s: { n: 'trickle', a: 1.2, b: 4.2, dig: .07, water: .04 },
	f: { n: 'sheet',   a: 2.4, b: 3.6, dig: .06, water: .04 },
	d: { n: 'drip',    a: 1.4, b: 1.2, dig: .11, water: .07, side: 1.5 },
	c: { n: 'cup',     a: 1.3, b: 1.1, dig: .13, water: .09, side: .4 },
};
// report 09, 4.13: the old road under the lake, ankle deep. bed = max( bed, top - batter * max( 0, dist - halfWidth ) )
export const DROWNED_ROAD = { lines: [ [ [ 111, 764 ], [ 102, 955 ] ], [ [ 92, 1020 ], [ 60, 1203 ] ] ], top: 13.90, halfWidth: 1.1, batter: 1.6 };
// report 09, 4.4: the dry stone channel from the Parting to Stair Town, [x, z], y 77.4 -> 76.2
export const LEAT = { y0: 77.4, y1: 76.2, halfWidth: .7, depth: .35, p: [ [ 355, - 856 ], [ 292, - 847 ], [ 213, - 846 ], [ 135, - 842 ], [ 59, - 822 ], [ - 20, - 823 ], [ - 87, - 811 ], [ - 161, - 789 ], [ - 210, - 763 ] ] };

// ---------------------------------------------------------------- PATHS
// grade overrides the steepest slope of the kind. kind: way = beaten earth 1.8 m, track = 1.0 m, gravel = 1.8 m, stair = 2.8 m, road = old cobbled road 2.4 m
export const PATH_KINDS = { way: { w: .9, grade: .19 }, track: { w: .5, grade: .25 }, gravel: { w: .9, grade: .12 }, stair: { w: 1.4, grade: .42 }, road: { w: 1.2, grade: .16 } };
export const PATHS = [
	{ n: 'P1 First Rise',     kind: 'way',    grade: .25,  p: [ [ - 10, 296 ], [ - 16, 266 ], [ - 4, 232 ], [ 8, 204 ], [ 34, 168 ], [ 64, 110 ], [ 60, 70 ], [ 95, - 30 ], [ 118, - 120 ], [ 130, - 200 ] ] },
	{ n: 'P2 Tower Wind',     kind: 'track',  p: [ [ 130, - 200 ], [ 120, - 290 ], [ 150, - 400 ], [ 205, - 500 ], [ 300, - 555 ], [ 400, - 530 ], [ 455, - 450 ], [ 420, - 370 ], [ 370, - 385 ], [ 322, - 404 ] ] },
	{ n: 'P3 To the Stair',   kind: 'way',    p: [ [ 130, - 200 ], [ 60, - 300 ], [ - 30, - 390 ], [ - 90, - 470 ], [ - 130, - 540 ] ] },
	{ n: 'P4 Stone Stair',    kind: 'stair',  p: [ [ - 130, - 540 ], [ - 190, - 590 ], [ - 120, - 640 ], [ - 60, - 690 ], [ - 120, - 740 ], [ - 210, - 760 ], [ - 260, - 810 ], [ - 200, - 860 ], [ - 130, - 900 ], [ - 170, - 960 ] ] },
	{ n: 'P5 Ridge Traverse', kind: 'track',  p: [ [ - 170, - 960 ], [ - 250, - 972 ], [ - 330, - 1000 ], [ - 270, - 1050 ], [ - 350, - 1080 ], [ - 420, - 1062 ], [ - 385, - 1130 ], [ - 430, - 1200 ], [ - 525, - 1190 ], [ - 590, - 1115 ], [ - 650, - 1050 ] ] },
	{ n: 'P6 Amber Fall',     kind: 'track',  p: [ [ - 650, - 1050 ], [ - 703, - 960 ], [ - 716, - 880 ], [ - 742, - 812 ], [ - 756, - 748 ], [ - 802, - 686 ], [ - 860, - 600 ], [ - 900, - 480 ], [ - 880, - 360 ], [ - 930, - 250 ], [ - 950, - 120 ], [ - 980, 0 ] ] },
	{ n: 'P7 Canola Furrow',  kind: 'way',    p: [ [ - 980, 0 ], [ - 1010, 110 ], [ - 1060, 230 ], [ - 1040, 350 ], [ - 1100, 450 ], [ - 1180, 540 ], [ - 1170, 640 ], [ - 1100, 700 ], [ - 1015, 758 ] ] },
	{ n: 'P8 Evening Gap',    kind: 'way',    p: [ [ 60, 70 ], [ - 80, 60 ], [ - 210, 70 ], [ - 320, 30 ], [ - 395, 45 ], [ - 520, 40 ], [ - 680, 60 ], [ - 830, 60 ], [ - 980, 0 ] ] },
	{ n: 'P9 Hearth Lane',    kind: 'way',    p: [ [ - 1015, 758 ], [ - 965, 800 ], [ - 900, 880 ], [ - 790, 890 ], [ - 680, 840 ], [ - 600, 760 ], [ - 520, 700 ], [ - 430, 690 ] ] },
	{ n: 'P10 Lantern Way',   kind: 'gravel', p: [ [ - 430, 690 ], [ - 350, 720 ], [ - 270, 740 ], [ - 180, 715 ], [ - 90, 690 ], [ 10, 690 ], [ 110, 700 ] ] },
	{ n: 'P11 Lee Descent',   kind: 'way',    p: [ [ 8, 204 ], [ - 70, 225 ], [ - 170, 300 ], [ - 215, 395 ], [ - 170, 490 ], [ - 80, 570 ], [ 20, 640 ], [ 110, 700 ] ] },
	{ n: 'P12 Birch Shore',   kind: 'way',    p: [ [ 110, 700 ], [ 250, 690 ], [ 370, 715 ], [ 455, 760 ], [ 480, 860 ], [ 470, 980 ], [ 400, 1100 ], [ 280, 1210 ], [ 130, 1275 ], [ - 10, 1290 ] ] },
	{ n: 'P13 Gull Pass',     kind: 'track',  p: [ [ 480, 860 ], [ 620, 850 ], [ 760, 810 ], [ 890, 765 ], [ 980, 840 ], [ 1050, 930 ], [ 1110, 1020 ], [ 1150, 1085 ] ] },
	{ n: 'P14 Hush Walk',     kind: 'track',  p: [ [ 455, 760 ], [ 520, 650 ], [ 600, 570 ], [ 665, 510 ], [ 672, 430 ], [ 690, 360 ], [ 715, 260 ], [ 742, 140 ], [ 780, 70 ], [ 850, 40 ], [ 935, 10 ], [ 1000, - 50 ], [ 995, - 120 ], [ 900, - 190 ] ] },
	{ n: 'P15 Fern Gap',      kind: 'way',    p: [ [ 130, - 200 ], [ 260, - 150 ], [ 390, - 60 ], [ 505, - 12 ], [ 620, - 40 ], [ 720, - 90 ], [ 800, - 140 ] ] },
	{ n: 'P16 Mist Climb',    kind: 'track',  p: [ [ 800, - 140 ], [ 900, - 190 ], [ 960, - 270 ], [ 960, - 370 ], [ 1030, - 440 ], [ 1085, - 510 ], [ 1070, - 600 ], [ 1110, - 690 ], [ 1110, - 770 ] ] },
	{ n: 'P17 Gate Loop',     kind: 'track',  p: [ [ 1110, - 770 ], [ 1000, - 840 ], [ 860, - 850 ], [ 720, - 800 ], [ 590, - 760 ], [ 470, - 800 ], [ 340, - 850 ], [ 180, - 860 ], [ 20, - 880 ], [ - 90, - 930 ], [ - 170, - 960 ] ] },
	{ n: 'P18 Rib Return',    kind: 'track',  p: [ [ 1050, 930 ], [ 1180, 860 ], [ 1244, 768 ], [ 1150, 670 ], [ 1040, 650 ], [ 960, 560 ], [ 900, 480 ], [ 840, 410 ], [ 790, 390 ], [ 715, 260 ] ] },
	{ n: 'P19 Honey Spur',    kind: 'track',  p: [ [ - 1015, 758 ], [ - 1085, 790 ], [ - 1150, 826 ], [ - 1200, 846 ] ] },
	{ n: 'P20 Dock Spur',     kind: 'track',  p: [ [ 480, 860 ], [ 462, 886 ], [ 440, 902 ] ] },
	// the ways that close the torus. Walk south from the bridge and you climb out of the clouds in the north; walk east over the wall and you come down into the canola.
	{ n: 'P21 Farwater Road', kind: 'road',   p: [ [ - 10, 1290 ], [ - 36, 1345 ], [ - 44, 1430 ], [ - 40, 1540 ], [ - 50, 1660 ], [ - 52, 1780 ], [ - 110, 1870 ], [ - 186, 1950 ], [ - 196, 2050 ], [ - 150, 2150 ], [ - 60, 2215 ], [ 30, 2250 ] ] },
	{ n: 'P22 Under Cloud',   kind: 'stair',  p: [ [ - 60, 2215 ], [ - 100, 2300 ], [ - 190, 2370 ], [ - 270, 2446 ], [ - 400, 2506 ], [ - 520, 2536 ], [ - 592, 2586 ], [ - 590, 2636 ], [ - 520, 2674 ], [ - 445, 2704 ], [ - 370, 2717 ], [ - 318, 2726 ], [ - 294, 2733 ], [ - 324, 2740 ], [ - 370, 2752 ], [ - 412, 2782 ], [ - 455, 2796 ], [ - 484, 2814 ], [ - 480, 2840 ], [ - 452, 2866 ], [ - 430, 2896 ] ] },
	{ n: 'P23 Vale Way',      kind: 'track',  p: [ [ 1000, - 50 ], [ 1080, 40 ], [ 1180, 110 ], [ 1290, 160 ], [ 1400, 250 ], [ 1530, 280 ], [ 1640, 230 ], [ 1700, 130 ], [ 1790, 100 ], [ 1880, 170 ], [ 1970, 200 ], [ 2045, 190 ], [ 2140, 150 ], [ 2260, 90 ], [ 2380, 130 ], [ 2480, 90 ], [ 2580, 60 ], [ 2700, 50 ], [ 2810, 30 ], [ 2905, 66 ], [ 3010, 40 ], [ 3116, 0 ] ] },
];
// Where the walked line leaves the line the land was shaped for. Only the line moves: heights and water stay exactly as they are.
// The samples between `from` and `to` (nearest sample; left out = the end of the path) are replaced by a curve through p.
export const DETOURS = [
	{ path: 'P14', from: [ 667.5, 503 ], to: [ 671, 457 ], p: [ [ 667.2, 495 ], [ 666.9, 485 ], [ 666.9, 475 ], [ 668.2, 466 ] ] },                     // along the shelf over the Lily Pond, 4 m back from the edge
	{ path: 'P12', from: [ - 10, 1290 ], p: [ [ - 16.47, 1290.61 ], [ - 22.94, 1291.22 ] ] },                                                          // over Farwater Bridge to its far end
	{ path: 'P21', to: [ - 29, 1326 ], p: [ [ - 22.94, 1291.22 ], [ - 24.2, 1302 ], [ - 26.4, 1314 ] ] },                                              // starts there
	{ path: 'P23', to: [ 1080, 40 ], p: [ [ 935, 10 ], [ 934, 24 ], [ 941, 36 ], [ 960, 43 ], [ 1000, 43.5 ], [ 1040, 41.5 ] ] },                       // leaves the Hush Walk before the spit and goes round the south shore of Elder Mirror
];
// Stretches where grading a path had left a trench. The land on both sides is laid back into a hollow: it may rise from the path by `slope` per metre, more and
// more quickly further out ( d * d / curve ), and never where a brook, a pond or another path is near. Only lowers ground, only here.
export const HOLLOWS = [
	{ path: 'P23', from: [ 1399, 249 ], to: [ 1552, 277 ], slope: .30, curve: 150 },          // the pass over the east wall
	{ path: 'P23', from: [ 1690, 143 ], to: [ 1708, 122 ], slope: .45, curve: 60 },
	{ path: 'P5',  from: [ - 321, - 1076 ], to: [ - 339, - 1078 ], slope: .45, curve: 45 }, { path: 'P6', from: [ - 682, - 1001 ], to: [ - 695, - 978 ], slope: .45, curve: 45 }, { path: 'P6', from: [ - 716, - 884 ], to: [ - 727, - 852 ], slope: .45, curve: 45 },
	{ path: 'P7',  from: [ - 1107, 695 ], to: [ - 1070, 721 ], slope: .40, curve: 60 }, { path: 'P9', from: [ - 919, 864 ], to: [ - 904, 878 ], slope: .40, curve: 60 }, { path: 'P16', from: [ 1086, - 514 ], to: [ 1083, - 540 ], slope: .42, curve: 50 }, { path: 'P22', from: [ - 468, 2801 ], to: [ - 482, 2811 ], slope: .50, curve: 40 },
];
// The mine hill, shaped as a knoll. d = metres into the hill from the mouth along `heading`, q = metres to its right.
// tops: d, q, height y, half-height radius along d, to the left, to the right. spurs: d, q, metres added, radius.
// The bake keeps `cover` metres of rock over the tunnel roof and leaves the portal, the forecourt and everything past `reach` metres alone.
export const KNOLL = { x: 1150, z: 1085, heading: 114.9, cover: 2.75, reach: 66,
	tops: [ [ 6, .5, 46.2, 7, 7.5, 7 ], [ 13.5, - .5, 48.3, 9, 8, 8.5 ], [ 23, 2.5, 45.4, 7, 8.5, 6.5 ], [ 30.5, 2, 46.8, 8.5, 8, 8 ], [ 43, 2.5, 44.0, 9, 8, 9 ] ],
	spurs: [ [ 12.5, - 17, 2.8, 8 ], [ 25, 16.5, 3.0, 9.5 ], [ 36, - 12, 1.6, 7 ], [ 5.5, 11.5, 1.5, 5 ], [ 5, - 12, 1.1, 4.5 ] ] };
// what stands where a path meets wide water. Everything not listed is a ford. [path id, river, structure]
export const CROSSINGS = [ [ 'P8', 'Thread', 'plank bridge' ], [ 'P9', 'Thread', 'stone slab' ], [ 'P12', 'HushLow', 'timber bridge' ], [ 'P12', 'Outflow', 'arched bridge' ], [ 'P14', 'Hush', 'stepping stones' ], [ 'P16', 'Hush', 'stepping stones' ], [ 'P17', 'Hush', 'log' ], [ 'P18', 'Hush', 'stepping stones' ], [ 'P23', 'Longwater', 'stepping stones' ] ];

// ---------------------------------------------------------------- VIEWS
// view corridors: nothing taller than 3 m within ( halfWidth + spread * dist ) of the line for `len` metres
export const CORRIDORS = [   // name, x0, z0, x1, z1, len, halfWidth, spread
	[ 'FernWindow', 505, - 12, 1010, - 300, 300, 9, .05 ], [ 'HollowGlade', 800, - 140, 1010, - 300, 190, 12, .06 ], [ 'TowerSouth', 296, - 392, 262, - 338, 80, 14, .1 ],
	[ 'LawnTower', 130, - 200, 300, - 400, 200, 14, .05 ], [ 'EmberHouse', - 430, 690, - 1018, 735, 260, 8, .04 ], [ 'DockWest', 436, 904, - 350, 880, 60, 16, .1 ], [ 'JettyIsland', 112, 708, 95, 985, 40, 9, .08 ], [ 'ShaftWalk', 995, - 120, 700, - 226, 200, 5, .05 ],
	[ 'RibElder', 1050, 930, 1010, - 300, 260, 12, .04 ], [ 'GateTower', 1110, - 770, 300, - 400, 160, 7, .04 ], [ 'StairView', - 170, - 960, 300, - 400, 160, 12, .06 ],
];
const COR = CORRIDORS.map( c => { const dx = c[ 3 ] - c[ 1 ], dz = c[ 4 ] - c[ 2 ], l = Math.hypot( dx, dz ); return { x: c[ 1 ], z: c[ 2 ], dx: dx / l, dz: dz / l, len: c[ 5 ], w: c[ 6 ], s: c[ 7 ] }; } );
export function corridor( x, z ) {                           // 1 = keep clear .. 0 = free to plant. Any coordinate
	let k = 0;
	for ( let i = 0; i < COR.length; i ++ ) { const c = COR[ i ], px = wrapD( x - c.x ), pz = wrapD( z - c.z ), a = px * c.dx + pz * c.dz; if ( a < - 10 || a > c.len ) continue;
		const d = Math.abs( px * c.dz - pz * c.dx ), w = c.w + c.s * ( a > 0 ? a : 0 ), v = 1 - ( d > w ? d / w - 1 : 0 ) / .6; if ( v > k ) k = v; }
	return k; }

// ---------------------------------------------------------------- PLACES
export const LANDMARKS = {   // x, z, height of the visible top above ground, name
	Tower: [ 300, - 400, 46 ], ElderTree: [ 1010, - 300, 96 ], House: [ - 1018, 735, 9 ], TowerLedge: [ 296, - 392, 19 ], Notch: [ - 140, - 1340, 4 ], SpinePeak: [ 560, - 1400, 2 ], WillowBench: [ 0, 206, 1.0 ], Willow: [ 18, 202, 15 ],
	LawnBench: [ 262, - 338, 1 ], LakeDock: [ 424, 908, 1.5 ], NorthJetty: [ 112, 722, 1 ], IslandLantern: [ 95, 985, 7 ], EmberCourt: [ - 430, 690, 5 ], LilyFalls: [ 738, 420, 6 ], Ribs: [ 1050, 950, 13 ], MineMouth: [ 1150, 1085, 4 ], GardenGate: [ 1110, - 770, 3 ], GardenYews: [ 1110, - 880, 16 ],
	CloudBench: [ - 430, - 1236, 1.0 ], CanolaTree: [ - 1190, 60, 14 ], HearthBench: [ - 945, 802, 1 ], StairPines: [ - 200, - 860, 10 ], FarwaterKites: [ 60, 2260, 120 ],
};
export const BENCHES = [   // x, z, facing heading, extra height, name
	[ - 2, 211, 8, 0, 'willow' ], [ 262, - 338, 205, 0, 'lawn' ], [ 296, - 392, 210, 19, 'ledge' ], [ - 200, - 868, 120, 0, 'pines' ], [ - 430, - 1236, 0, 0, 'cloud' ], [ - 862, - 598, 215, 0, 'amber' ], [ - 1186, 68, 262, 0, 'oak' ], [ - 945, 802, 78, 0, 'hearth' ],
	[ - 1200, 846, 285, 0, 'honey' ], [ - 436, 684, 40, 0, 'ember' ], [ 424, 908, 282, 0, 'dock' ], [ 676, 490, 40, 0, 'lily' ], [ 905, - 196, 291, 0, 'shaft' ], [ 1110, - 812, 0, 0, 'fountain' ], [ 1046, 968, 358, 0, 'ribs' ],
];
// The mine: centre line of the walkable floor from the mouth, through the hall, to the east exit [x, z, floor y, half width, height]. The bake keeps at least
// 2.5 m of rock over the roof (past the first 3 m at each end) and writes the finished numbers to world.json `tunnel`.
export const TUNNEL = { cover: 3, p: [ [ 1150, 1085, 39.95, 1.15, 2.6 ], [ 1160, 1089.5, 39.6, 1.15, 2.5 ], [ 1172, 1094, 38.6, 1.1, 2.3 ], [ 1184, 1101, 37.4, 1.1, 2.3 ], [ 1194, 1111, 36.2, 1.2, 2.4 ], [ 1204, 1117, 35.4, 1.6, 2.8 ], [ 1215, 1120, 35.0, 4.4, 4.2 ], [ 1226, 1125, 34.8, 1.7, 2.8 ], [ 1240, 1136, 35.0, 1.15, 2.3 ], [ 1256, 1147, 36.2, 1.15, 2.3 ], [ 1272, 1157, 37.7, 1.15, 2.4 ], [ 1290, 1165, 39.2, 1.2, 2.6 ] ] };
// other ground openings: name, centre, direction into the hill, radius, floor y. The Cool Room is cut into the pond's north-west bank (report 09).
export const HOLES = [ { n: 'coolroom', x: 698, z: 411, dir: [ - .7, - .7 ], r: 1.8, floor: 26.1 } ];
