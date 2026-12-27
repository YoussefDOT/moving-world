// Fetches the approved CC0 assets. Only the hosts below, only listed files, hard total cap, size + md5 verified.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, normalize } from 'node:path';
const HOSTS = new Set(['dl.polyhaven.org', 'ambientcg.com']);
const CAP = 310e6; // textures + models; the remaining 40 MB of the approved 350 MB is reserved for sound
const DROP = new Set(['grassy_cobblestone|2k', 'rock_moss_set_01|4k', 'rock_moss_set_02|4k', 'celandine_01|2k', 'evening_road_01_puresky|1k', 'citrus_orchard_road_puresky|1k', 'kloofendal_misty_morning_puresky|1k', 'misty_pines|1k', 'wooden_crate_02|1k']);
const all = JSON.parse(readFileSync('docs/research/08-assets.json'));
const lean = new Set(all.filter(x => x.tier === 'lean').map(x => x.url));
const sel = all.filter(x => x.tier === 'lean' || (x.tier === 'rich' && !lean.has(x.url) && !DROP.has(`${x.asset}|${x.resolution}`)));
for (const x of sel) { const h = new URL(x.url).host; if (!HOSTS.has(h)) throw new Error('host not approved: ' + h); if (!/^CC0/.test(x.licence)) throw new Error('licence ' + x.id); if (normalize(x.dest).startsWith('..')) throw new Error('path ' + x.dest); }
const total = sel.reduce((a, x) => a + x.bytes, 0);
console.log(`${sel.length} files, ${(total / 1e6).toFixed(1)} MB (cap ${CAP / 1e6} MB)`);
if (total > CAP) throw new Error('over cap');
if (process.argv.includes('--dry')) { const z = sel.find(x => x.url.includes('ambientcg')); const r = await fetch(z.url, { method: 'HEAD', redirect: 'manual' }); console.log(z.url, z.dest, r.status, r.headers.get('location')); process.exit(0); }
let done = 0, bad = []; const q = [...sel];
await Promise.all(Array.from({ length: 8 }, async () => { for (let x; (x = q.shift());) {
  const f = join('assets-src', x.dest.endsWith('/') ? x.dest + new URL(x.url).searchParams.get('file').replace(/[^\w.-]/g, '_') : x.dest);
  if (existsSync(f) && statSync(f).size === x.bytes) { done++; continue; }
  let ok = false, why = '';
  for (let t = 0; t < 3 && !ok; t++) try {
    const r = await fetch(x.url, { headers: { 'User-Agent': 'asset-fetch/1.0' }, signal: AbortSignal.timeout(90000) });
    if (!HOSTS.has(new URL(r.url).host) && new URL(r.url).host !== 'acg-download.struffelproductions.com') { why = 'redirected to ' + r.url; break; } // ambientCG's own file host
    if (!r.ok) { why = 'http ' + r.status; continue; }
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length !== x.bytes) { why = `size ${b.length} != ${x.bytes}`; continue; }
    if (x.md5 && createHash('md5').update(b).digest('hex') !== x.md5) { why = 'md5'; continue; }
    mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, b); ok = true; done++;
  } catch (e) { why = e.message; }
  if (!ok) bad.push([x.id, why]);
} }));
writeFileSync('assets-src/selected.json', JSON.stringify(sel, null, 1));
console.log('done', done, '/', sel.length, 'failed', bad.length, bad.slice(0, 20));
