// data.js - the coin hunt as plain data: twelve landmarks with their puzzle grounds, twelve kinds of puzzle, and how four at a time are drawn. No three.js, shared by the game and node ( tools/quest/test.mjs ).
// What it is and why: docs/QUEST.md. New grounds: node tools/quest/grounds.mjs
import { wrapD } from '../world/wrap.js';
// id = the place on the map ( src/map/places.js ), x, z = middle of the ground where its puzzles stand, face = heading one looks along when coming from the path
export const MARKS = [
  { id: 'mirror', x: 203, z: 69.9, face: 300 }, { id: 'ember', x: -425.5, z: 709.5, face: 200 }, { id: 'tower', x: 375.9, z: -404.5, face: 0 }, { id: 'mill', x: 685.3, z: 375.3, face: 20 },
  { id: 'lantern', x: 110.4, z: 980.5, face: 60 }, { id: 'stairtown', x: -92.6, z: -676.7, face: 330 }, { id: 'house', x: -1038, z: 738, face: 270 }, { id: 'elder', x: 959.2, z: -288.9, face: 20 },
  { id: 'oak', x: -1168, z: 78, face: 250 }, { id: 'ribs', x: 1089.7, z: 954.5, face: 60 }, { id: 'cloud', x: -404, z: -1240, face: 340 }, { id: 'fountain', x: 1096.5, z: -813.6, face: 243 },
];
export const HOME = { x: -17, z: 213.4 }, REACH = 70, ROOM = 11;                     // people within REACH of a ground count for it; ROOM = how far from the middle things stand
// the kinds, in an order that keeps neighbours different. say = the one line that explains it. many = the same line when several people stand there
export const KINDS = [
  { id: 'plates', name: 'Stepping plates', say: 'Press every plate down before the first one comes up again', many: 'Share the plates: all of them down at the same time' },
  { id: 'pots', name: 'Clay pots', say: 'Hold the mouse button, let go to throw. Break every pot', many: 'Hold the mouse button, let go to throw. Break every pot together' },
  { id: 'pictures', name: 'Painted boards', say: 'Boards are hidden round here. Set the dials to what is painted on them', many: 'Split up, find the painted boards and call out what you see' },
  { id: 'tilt', name: 'Tipping floor', say: 'The floor tips where you stand. Roll the ball into the hole', many: 'The floor tips where you all stand. Roll the ball into the hole' },
  { id: 'heave', name: 'Heavy stone', say: 'Take the rope. Pull when the weight swings towards you', many: 'Everybody to the rope. Pull together when the weight swings towards you' },
  { id: 'gutters', name: 'Water gutters', say: 'Turn the gutters until the water reaches the wheel', many: 'Turn the gutters together until the water reaches the wheel' },
  { id: 'ball', name: 'Big ball', say: 'Walk against the big ball and push it into the hollow', many: 'Push the big ball into the hollow together' },
  { id: 'freeze', name: 'Red flag', say: 'Walk to the end while the flag is up. When it drops, freeze', many: 'All to the end while the flag is up. When it drops, freeze' },
  { id: 'scales', name: 'Great scales', say: 'Make both sides weigh the same. Stones help, and so do you', many: 'Make both sides weigh the same. Stones help, and so do you' },
  { id: 'jar', name: 'Leaking jar', say: 'Carry water before it leaks away. The full jar lifts the coin', many: 'Bring water faster than it leaks. The full jar lifts the coin' },
  { id: 'posts', name: 'High posts', say: 'Cross from post to post without touching the ground', many: 'Cross from post to post. Wait for each other at the end' },
  { id: 'keys', name: 'Lost keys', say: 'Keys hang near here and jingle in the wind. Find them all', many: 'Split up: keys hang near here and jingle in the wind' },
];
export const kindById = Object.fromEntries(KINDS.map((k, i) => [k.id, i])), markById = Object.fromEntries(MARKS.map((m, i) => [m.id, i]));
// Which four stand where: with these steps any two landmarks share one kind at most ( two if they lie opposite ), and every kind stands at four landmarks, once in each of its four layouts
const STEPS = [0, 1, 4, 6];
export const puzzleOf = (mark, k) => ({ kind: (mark + STEPS[k]) % 12, layout: k });
export const TOTAL = MARKS.length * STEPS.length, count = (done) => MARKS.reduce((n, m) => n + bits(done[m.id] | 0), 0), bits = (v) => (v & 1) + (v >> 1 & 1) + (v >> 2 & 1) + (v >> 3 & 1);
export const markAt = (x, z, r = REACH) => MARKS.findIndex((m) => Math.hypot(wrapD(m.x - x), wrapD(m.z - z)) < r);
const away = (m) => Math.hypot(wrapD(m.x - HOME.x), wrapD(m.z - HOME.z));
/** the next four: landmarks done least often first, none of `not` if that is possible, four different kinds, layouts one has not solved. first = near ones, so that the first walk is not the longest
 *  -> [{ id, k }] */
export function draw(done, { not = [], last = [], first = false, rand = Math.random } = {}) {
  const level = (i) => bits(done[MARKS[i].id] | 0), all = count(done) >= TOTAL, shuffled = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const cost = (i) => (all ? 0 : level(i) * 100) + (not.includes(MARKS[i].id) ? 1000 : 0) + (last.includes(MARKS[i].id) ? 10 : 0) + (first && away(MARKS[i]) > 1170 ? 5 : 0), order = shuffled(MARKS.map((_, i) => i)).sort((a, b) => cost(a) - cost(b)), open = (i) => shuffled([0, 1, 2, 3].filter((k) => all || !(done[MARKS[i].id] >> k & 1)));
  // the four cheapest that can have four different kinds
  const pick = (from, have, kinds, strict) => { if (have.length === 4) return have; for (let a = from; a < order.length; a++) { const i = order[a]; for (const k of open(i)) { const q = puzzleOf(i, k).kind; if (strict && kinds.has(q)) continue; const r = pick(a + 1, [...have, { id: MARKS[i].id, k }], new Set([...kinds, q]), strict); if (r) return r; } if (strict && cost(i) !== cost(order[a + 1] ?? i) && have.length + order.length - a - 1 < 4) return null; } return null; };
  return shuffled(pick(0, [], new Set(), true) ?? pick(0, [], new Set(), false) ?? []);
}
