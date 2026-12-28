// places.js - what the map knows: the sheet, the places one can find, the names of the areas. Pure data, shared by the game, the drawing ( tools/map/draw.mjs ) and the tests.
// After a change here: node tools/map/draw.mjs
import { L } from '../world/wrap.js';
// The world has no edge, a sheet of paper does. It is cut where little is lost: west of the vale and through the feet of the Spine, and no path crosses the edge more often than it must.
export const SHEET = { x0: -2338, z0: -1700, px: 3072, rim: 96 };                              // px: the whole sheet in points of the drawing; rim: paper round the map
export const INNER = SHEET.px - 2 * SHEET.rim, PER_M = INNER / L, RIM = SHEET.rim / SHEET.px;
const turn = (v, o) => v - o - L * Math.floor((v - o) / L);
/** world metres -> points of the drawing */
export const toSheet = (x, z, out = { x: 0, y: 0 }) => { out.x = SHEET.rim + turn(x, SHEET.x0) * PER_M; out.y = SHEET.rim + turn(z, SHEET.z0) * PER_M; return out; };
/** world metres -> 0..1 over the sheet, 0,0 = top left */
export const toPage = (x, z, out = { x: 0, y: 0 }) => { toSheet(x, z, out); out.x /= SHEET.px; out.y /= SHEET.px; return out; };

// id, name, x, z, r = how near one has to come ( m ), draw = the little drawing, at = where the name stands ( points from the middle of the drawing, anchor l c r )
export const PLACES = [
  { id: 'willow', name: 'The Old Willow', x: 18, z: 202, r: 17, draw: 'willow', at: [0, 78, 'c'] },
  { id: 'tower', name: 'The Broken Tower', x: 300, z: -400, r: 24, draw: 'tower', at: [0, 82, 'c'] },
  { id: 'stairtown', name: 'Stair Town', x: -122, z: -738, r: 34, draw: 'arches', at: [68, 12, 'l'] },
  { id: 'cloud', name: 'The Cloud Seat', x: -430, z: -1234, r: 20, draw: 'cloudseat', at: [-62, 8, 'r'] },
  { id: 'notch', name: 'The Notch', x: -140, z: -1336, r: 40, draw: 'notch', at: [16, 72, 'c'] },
  { id: 'horn', name: 'The Horn', x: 562, z: -1408, r: 46, draw: 'horn', at: [0, 82, 'c'] },
  { id: 'kite', name: 'The Kite Tree', x: -862, z: -598, r: 22, draw: 'kitetree', at: [0, 82, 'c'] },
  { id: 'oak', name: 'The Lone Oak', x: -1190, z: 60, r: 22, draw: 'oak', at: [0, 82, 'c'] },
  { id: 'house', name: 'Hearth House', x: -1018, z: 738, r: 24, draw: 'house', at: [-60, -26, 'r'] },
  { id: 'evening', name: 'The Evening Seat', x: -1202, z: 846, r: 16, draw: 'eveningseat', at: [0, 74, 'c'] },
  { id: 'ember', name: 'Ember Court', x: -430, z: 690, r: 22, draw: 'fire', at: [-62, 8, 'r'] },
  { id: 'road', name: 'The Drowned Road', x: 111, z: 742, r: 26, draw: 'drowned', at: [0, -62, 'c'] },
  { id: 'lantern', name: 'Lantern Island', x: 95, z: 985, r: 30, draw: 'lantern', at: [0, 80, 'c'] },
  { id: 'dock', name: 'Birch Dock', x: 432, z: 904, r: 18, draw: 'dock', at: [66, 10, 'l'] },
  { id: 'mill', name: 'The Old Mill', x: 724, z: 410, r: 24, draw: 'mill', at: [-56, 16, 'r'], off: [-66, -26] },
  { id: 'ribs', name: 'The Whalebones', x: 1050, z: 950, r: 28, draw: 'ribs', at: [22, -66, 'c'] },
  { id: 'mine', name: 'The Mine', x: 1150, z: 1086, r: 13, draw: 'mine', at: [0, 80, 'c'] },
  { id: 'elder', name: 'The Elder Tree', x: 1010, z: -300, r: 34, draw: 'elder', at: [0, 96, 'c'] },
  { id: 'fountain', name: 'Fountain Court', x: 1110, z: -828, r: 26, draw: 'fountain', at: [0, 78, 'c'] },
  { id: 'parting', name: 'The Parting', x: 353, z: -851, r: 26, draw: 'parting', at: [0, -54, 'c'] },
  { id: 'mirror', name: 'Sunken Mirror', x: 284, z: 92, r: 72, draw: 'mirror', at: [34, 78, 'c'] },
  { id: 'bridge', name: 'Farwater Bridge', x: -16, z: 1290, r: 20, draw: 'bridge', at: [72, 8, 'l'] },
  { id: 'kites', name: 'The Far Kites', x: 60, z: 2260, r: 40, draw: 'kites', at: [70, 8, 'l'] },
  { id: 'stones', name: 'Longwater Stones', x: 2045, z: 190, r: 24, draw: 'stones', at: [0, 74, 'c'] },
];
// the areas, by the biome that rules there ( place in BIOMES of src/world/data.js, null = by nearness ). x, z = middle of the lettering, w = points it may be wide
export const AREAS = [
  { id: 'down', name: 'Willow Down', x: 84, z: 506, biome: 0 }, { id: 'lawn', name: 'Linden Lawn', x: 70, z: -158, biome: 1 }, { id: 'stair', name: 'Stone Stair', x: 92, z: -575, biome: 2 },
  { id: 'cloudsea', name: 'Cloudsea Ridge', x: -745, z: -1072, biome: 3 }, { id: 'amber', name: 'Amber Slopes', x: -1000, z: -800, biome: 4 }, { id: 'canola', name: 'Canola Sea', x: -740, z: 336, biome: 5 },
  { id: 'hearth', name: 'Hearth Hill', x: -860, z: 1085, biome: 6 }, { id: 'lake', name: 'Birch Lake', x: 60, z: 890, biome: 7 }, { id: 'bone', name: 'Whalebone Flats', x: 1110, z: 1335, biome: 8 },
  { id: 'lily', name: 'Lily Hollow', x: 880, z: 258, biome: 9 }, { id: 'hollow', name: 'Hollow of Light', x: 890, z: -36, biome: 10 }, { id: 'grey', name: 'Grey Garden', x: 1010, z: -1000, biome: 11 },
  { id: 'mere', name: 'Farwater Mere', x: 415, z: 1905, near: [0, 2048, 230] }, { id: 'vale', name: 'Long Vale', x: 2150, z: 560, near: [2040, 620, 420] },
];
export const NAMES = [...PLACES, ...AREAS];                                                    // the number of a name on the drawing is its place here + 1. 0 = nothing
