// Prop textures of the wooden and stone places: one 2x2 atlas of small props plus whole maps for the scans seen close. node tools/places/wood-textures.mjs
import { execFileSync } from 'node:child_process'; import { mkdirSync } from 'node:fs'; import { Worker, isMainThread, parentPort } from 'node:worker_threads'; import { job } from '../textures/build.mjs';
const P = 'assets-src/ph/', T = 'build/places/';
export const ATLAS = { wooden_stool_01: [0, 0], picke_dirty_01: [1, 0], wooden_bucket_01: [0, 1], Lantern_01: [1, 1] };          // cell of each prop, u right, v down
if (!isMainThread) parentPort.on('message', (j) => { try { parentPort.postMessage(job(j)); } catch (e) { parentPort.postMessage('FAIL ' + j.name + ' ' + e.message.slice(0, 300)); } });
else if (process.argv[1]?.endsWith('wood-textures.mjs')) {
  mkdirSync(T, { recursive: true }); const ff = (a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  const f = (id, k, r = 1) => `${P}${id}/textures/${id}${id === 'Lantern_01' ? '_brass' : ''}_${k}_${r}k.jpg`, ids = Object.keys(ATLAS);
  ff(['-i', f('wooden_stool_01', 'rough'), '-filter_complex', 'format=gray,split=3[a][b][c];[a]lut=y=235[g0];[c]lut=y=0[g2];[b][g2][g0]mergeplanes=0x001020:gbrp', '-frames:v', '1', T + 'stool_arm.png']);
  for (const k of ['diff', 'nor_gl', 'arm']) ff([...ids.flatMap((id) => ['-i', id === 'wooden_stool_01' && k === 'arm' ? T + 'stool_arm.png' : f(id, k)]), '-filter_complex', ids.map((_, i) => `[${i}]scale=512:512:flags=area,format=gbrp[s${i}]`).join(';') + `;${ids.map((_, i) => `[s${i}]`).join('')}xstack=inputs=4:layout=0_0|512_0|0_512|512_512`, '-frames:v', '1', `${T}props_${k}.png`]);
  const one = (name, id, r, extra) => ({ name, color: f(id, 'diff', r), normal: f(id, 'nor_gl', r), ...extra });
  const jobs = [{ name: 'wd_props', color: T + 'props_diff.png', normal: T + 'props_nor_gl.png', arm: T + 'props_arm.png' }, one('wd_stove', 'barrel_stove', 1, { arm: f('barrel_stove', 'arm') }), one('wd_trunk', 'dead_tree_trunk_02', 1, { arm: f('dead_tree_trunk_02', 'arm') }), one('wd_boulder', 'namaqualand_boulder_05', 1, { arm: f('namaqualand_boulder_05', 'arm') }), one('wd_moss1', 'rock_moss_set_01', 2, { rough: f('rock_moss_set_01', 'rough', 2) }), one('wd_moss2', 'rock_moss_set_02', 2, { rough: f('rock_moss_set_02', 'rough', 2) })];
  await Promise.all(jobs.map((j) => new Promise((ok) => { const w = new Worker(new URL(import.meta.url)); w.on('message', (m) => { console.log(m); w.terminate(); ok(); }); w.postMessage(j); })));
}
