// Textures of the scanned plants, cut-out masks included. node tools/textures/jobs-plants.mjs [-v]
import { Worker, isMainThread } from 'node:worker_threads'; import { readdirSync } from 'node:fs'; import { cpus } from 'node:os';
const P = 'assets-src/ph/', pick = (id, re) => { const d = `${P}${id}/textures/`, f = readdirSync(d).filter((x) => !x.startsWith('.') && re.test(x)).sort()[0]; return f && d + f; };
const one = (id, w = 1024, o = {}) => ({ name: 'plant_' + id, w, color: pick(id, o.dry ? /_dry_diff_\dk/ : /_\d*_?diff_\dk/), alpha: pick(id, /_(alpha|opacity)_\dk/), normal: pick(id, /_nor_gl_\dk/), arm: pick(id, /_arm_\dk/), ...o.set });
export const jobs = [one('celandine_01'), one('fern_02'), one('dandelion_01'), one('periwinkle_plant'), one('nettle_plant'), one('flower_empodium'), one('weed_plant_02'), one('shrub_02'), one('grass_medium_02', 1024, { dry: true }), one('grass_medium_01')];
if (isMainThread && process.argv[1].endsWith('jobs-plants.mjs')) {
  const q = [...jobs], t = Date.now(); await Promise.all(Array.from({ length: Math.min(q.length, cpus().length - 2) }, () => new Promise((done) => { const w = new Worker(new URL('./build.mjs', import.meta.url)), next = () => { const j = q.shift(); if (!j) { w.terminate(); done(); } else w.postMessage(j); }; w.on('message', (m) => { console.log(m.ok ?? 'FAIL ' + m.err); next(); }); next(); })));
  console.log(((Date.now() - t) / 1000).toFixed(0) + ' s');
}
