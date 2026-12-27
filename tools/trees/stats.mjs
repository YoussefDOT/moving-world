import { SPECIES, build } from '../../src/flora/treegen.js';
const only = process.argv[2];
for (const n of Object.keys(SPECIES)) { if (only && n !== only) continue; const t = performance.now(), g = build(n, 7), m = g.meta; let sky = 0, a = 0; for (let i = 0; i < g.meta.far; i++) { sky += (g.leaves[i * 6 + 1] >>> 24) / 255; a += (g.leaves[i * 6 + 4] & 255) / 255; }
  console.log(n.padEnd(10), `${(performance.now() - t).toFixed(0)}ms leaves ${g.count} in ${g.meta.clusters.length} bark ${g.bark[0].index.length / 3 | 0}/${g.bark[1].index.length / 3 | 0} tris  H ${m.height.toFixed(1)} R ${m.radius.toFixed(1)} minY ${m.min[1].toFixed(2)} trunk ${m.trunk.toFixed(2)} sky ${(sky / g.meta.far).toFixed(2)} vis ${(a / g.meta.far).toFixed(2)}`); }
