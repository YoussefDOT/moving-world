// benches.js - every bench that has a name. Whoever has rested on one finds it on the map and can go back to it from any other bench. Pure data, shared by the places, the map and the tests.
// New places for benches: node tools/player/bench-find.mjs
import { wrapD } from '../world/wrap.js';
// benches that belong to a place: id, name, x, z, how near a seat must be to count ( m )
const OLD = [
  ['willow', 'The First Bench', -8, 211.3], ['lawn', 'Tower Lawn', 262, -338], ['pines', 'Stair Pines', -202, -861.7], ['cloud', 'The Cloud Seat', -430, -1236], ['turn', 'Ridge Turn', -669.7, -984.7], ['amber', 'Amber Slopes', -864, -596.7],
  ['hearth', 'Hearth Hill', -945, 802], ['honey', 'The Evening Seat', -1202.9, 847], ['lily', 'Lily Pond', 669.6, 485], ['shaft', 'The Hollow', 907.2, -193], ['fountain', 'Fountain Court', 1114.2, -822.6], ['root', 'Under the Elder Tree', 985, -284],
  ['oak', 'The Oak Swing', -1187.3, 58], ['dock', 'Birch Dock', 414.2, 897.1, 8], ['jetty', 'North Jetty', 104.8, 780, 11], ['ember', 'Ember Court', -429.8, 687.5, 6], ['ribs', 'The Whalebones', 1049.2, 968.9], ['parting', 'The Parting', 355, -853.8],
  ['house', 'Hearth House', -1018, 736, 7], ['minehall', 'The Mine Hall', 1216.7, 1123.9, 6], ['stairtown', 'Stair Town', -118.5, -757, 80],
];
// benches that stand alone beside a path: id, name, x, z, heading, model, 1 = stands in tall growth that has to be cut back round it
export const WAYSIDE = [
  ['evening-gap', 'Evening Gap', -267.1, 54.1, 25, 'bench'], ['lee', 'Lee Descent', -213.8, 419.7, 72, 'bench_warm'], ['lawns-end', 'Lawn\'s End', -28.9, -383.8, 228, 'bench_green'], ['fern-gap', 'Fern Gap', 374.1, -65.7, 213, 'logseat'],
  ['canola-edge', 'Canola Edge', -610.2, 54.9, 171, 'bench_warm', 1], ['amber-foot', 'Amber Foot', -934.8, -245.3, 284, 'plank', 1], ['long-furrow', 'The Long Furrow', -1163.7, 519.7, 309, 'bench_warm', 1], ['grey-road', 'The Grey Road', 626.6, -768.2, 165, 'rockseat'],
  ['hush', 'Hush Walk', 758.2, 107.4, 295, 'logseat', 1], ['gull', 'Gull Pass', 753.2, 808.2, 162, 'plank'], ['rib-view', 'Rib View', 1056.5, 653.6, 195, 'bench'], ['south-shore', 'South Shore', 141.6, 1274.8, 344, 'bench_green'],
  ['mere', 'Farwater Mere', -118.2, 1874.5, 133, 'plank'], ['cloud-foot', 'Foot of the Cloud Stair', -215.5, 2390.4, 312, 'rockseat'], ['under-cloud', 'Under the Cloud', -595.8, 2617.1, 78, 'rockseat'],
  ['wall-pass', 'The Wall Pass', 1334.7, 202.3, 224, 'logseat'], ['vale-gate', 'Vale Gate', 1621.3, 248.3, 145, 'bench'], ['longwater', 'Longwater', 1972.8, 203.7, 5, 'bench_green'], ['far-wall', 'Over the Far Wall', 2416.1, 125.3, 337, 'bench_warm', 1],
];
export const BENCHES = [...OLD.map(([id, name, x, z, r = 3.5]) => ({ id, name, x, z, r })), ...WAYSIDE.map(([id, name, x, z]) => ({ id, name, x, z, r: 4.5 }))];
export const benchById = Object.fromEntries(BENCHES.map((b) => [b.id, b])), benchList = () => BENCHES;
/** the named bench a seat at x, z belongs to */
export function benchAt(x, z) { let best = null, bd = 1; for (const b of BENCHES) { const d = Math.hypot(wrapD(b.x - x), wrapD(b.z - z)) / b.r; if (d < bd) { bd = d; best = b; } } return best; }
/** the seat to sit down on there: the nearest free one */
export function seatOf(b, seats, x = b.x, z = b.z) { let best = null, bd = 1e9; for (const s of seats ?? []) { const d = Math.hypot(wrapD(b.x - s.x), wrapD(b.z - s.z)); if (d > b.r + 1.5 || s.taken) continue; const c = Math.hypot(wrapD(x - s.x), wrapD(z - s.z)); if (c < bd) { bd = c; best = s; } } return best; }
