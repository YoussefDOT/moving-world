// The water gutters can always be solved, and are never solved at the start. node tools/quest/plans.mjs
import { rng } from '../../src/places/stone-geo.js'; import { run, start, planOf } from '../../src/quest/kinds/gutters.js';
let bad = 0; for (let lay = 0; lay < 4; lay++) for (let m = 0; m < 12; m++) { const seed = 1 + 5 * 97 + lay * 13 + m * 1009, G = { lay, chance: (k = 0) => rng(seed + k * 7919) }, p = planOf(G), s = start(G); if (!run(p, p.right).ok) { bad++; console.log('BAD no way', lay, m); } if (run(p, s.g).ok) { bad++; console.log('BAD solved already', lay, m); } if (p.way.length < p.w + 1) { bad++; console.log('BAD short', lay, m); } }
console.log(bad ? `${bad} BAD` : 'ok   48 tables of gutters, all with a way'); process.exit(bad ? 1 : 0);
