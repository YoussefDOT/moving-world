// state.js - the rules of the coin hunt and nothing else: no three.js, no network, no time of day. The keeper calls these, everybody else is told the result. Tested by tools/quest/test.mjs
//   Q = { v, id, rev, round, maps { tid: 1 }, marks [ { id, k, st, s } ], coin { i, who | null, x, y, z } | null, slots [ mark | -1 ] x 4, done { place: bits }, last [ place ] }
//   st: 0 open, 1 solved ( its coin waits in the drum ), 2 out ( somebody has it ), 3 home ( it lies in the stone ).   s = where the puzzle stands, plain JSON, belongs to its kind
import { MARKS, TOTAL, count, draw, markById, puzzleOf } from './data.js';
const word = () => Math.random().toString(36).slice(2, 10);
export const OPEN = 0, SOLVED = 1, OUT = 2, HOMED = 3;
export const fresh = () => ({ v: 1, id: word(), rev: 1, round: 0, maps: {}, marks: [], coin: null, slots: [-1, -1, -1, -1], done: {}, last: [] });
/** from a save or from a friend: never trusted, always whole. null when it is something else */
export function sound(q) {
  if (!q || typeof q !== 'object' || q.v !== 1) return null; const o = fresh(), int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b; o.id = String(q.id ?? o.id).slice(0, 16); o.rev = int(q.rev, 0, 1e9) ? q.rev : 1; o.round = int(q.round, 0, 1e6) ? q.round : 0;
  for (const t of Object.keys(q.maps ?? {}).slice(0, 200)) o.maps[t.slice(0, 24)] = 1; for (const m of MARKS) if (int(q.done?.[m.id], 1, 15)) o.done[m.id] = q.done[m.id]; o.last = (Array.isArray(q.last) ? q.last : []).filter((e) => e in markById).slice(0, 4);
  if (Array.isArray(q.marks) && q.marks.length === 4 && q.marks.every((m) => m && m.id in markById && int(m.k, 0, 3) && int(m.st, 0, 3))) o.marks = q.marks.map((m) => ({ id: m.id, k: m.k, st: m.st, s: m.s && typeof m.s === 'object' ? m.s : null }));
  if (Array.isArray(q.slots) && q.slots.length === 4) o.slots = q.slots.map((s, i, a) => (int(s, 0, 3) && o.marks[s]?.st === HOMED && a.indexOf(s) === i ? s : -1)); o.marks.forEach((m, i) => { if (m.st === HOMED && !o.slots.includes(i)) o.slots[o.slots.indexOf(-1)] = i; });
  const c = q.coin; if (c && o.marks[c.i]?.st === OUT) o.coin = { i: c.i, who: typeof c.who === 'string' ? c.who.slice(0, 24) : null, x: +c.x || 0, y: +c.y || 0, z: +c.z || 0 }; o.marks.forEach((m, i) => { if (m.st === OUT && o.coin?.i !== i) m.st = SOLVED; }); return o;
}
const done = (q) => { q.rev++; return true; };
export const rules = {
  /** somebody takes a map from the box at `here`. The first one draws the four crosses. standing = places where people are right now */
  map(q, tid, here, standing = [], rand) { const had = !!q.maps[tid]; if (had && q.marks.length) return false; q.maps[tid] = 1; if (!q.marks.length) { q.marks = draw(q.done, { not: [here, ...standing], first: true, rand }).map((m) => ({ ...m, st: OPEN, s: null })); q.round = 1; } return done(q); },
  /** may something be solved now? Not while a coin is on its way */
  live: (q, i) => !!q.marks[i] && q.marks[i].st === OPEN && !q.coin,
  solve(q, i) { if (!rules.live(q, i)) return false; q.marks[i].st = SOLVED; return done(q); },
  /** out of the drum. One coin at a time */
  take(q, i, tid) { if (q.coin || q.marks[i]?.st !== SOLVED) return false; q.marks[i].st = OUT; q.coin = { i, who: tid, x: 0, y: 0, z: 0 }; return done(q); },
  /** off the ground, or from somebody who is not at their window */
  lift(q, tid, from = null) { if (!q.coin || q.coin.who !== from || from === tid) return false; q.coin.who = tid; return done(q); },
  give(q, from, to) { if (!q.coin || q.coin.who !== from || from === to || !to) return false; q.coin.who = to; return done(q); },
  drop(q, x, y, z) { if (!q.coin?.who) return false; Object.assign(q.coin, { who: null, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2) }); return done(q); },
  /** into one of the four hollows */
  place(q, slot, tid) { const c = q.coin; if (!c || c.who !== tid || q.slots[slot] !== -1) return false; q.slots[slot] = c.i; const m = q.marks[c.i]; m.st = HOMED; m.s = null; q.done[m.id] = (q.done[m.id] | 0) | 1 << m.k; q.coin = null; return done(q); },
  /** all four lie there: four new places */
  turn(q, rand) { if (!rules.full(q)) return false; q.last = q.marks.map((m) => m.id); q.marks = draw(q.done, { last: q.last, rand }).map((m) => ({ ...m, st: OPEN, s: null })); q.slots = [-1, -1, -1, -1]; q.round++; return done(q); },
  full: (q) => q.marks.length === 4 && q.marks.every((m) => m.st === HOMED), share: (q) => count(q.done) / TOTAL, won: (q) => count(q.done), whole: (q) => count(q.done) >= TOTAL,
  /** travelling between benches: everybody here has a map, and no coin is out */
  travel(q, tids) { if (q.coin) return 'coin'; return tids.every((t) => q.maps[t]) ? '' : 'maps'; },
  puzzle: (q, i) => { const m = q.marks[i]; return m && { ...puzzleOf(markById[m.id], m.k), mark: MARKS[markById[m.id]] }; },
};
