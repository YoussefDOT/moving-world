// Finds flashing: stands still (or walks) at some spots, takes a burst of pictures and marks every pixel that jumps up and down between them.
// node tools/qa/flicker.mjs --port 5191 --spots "x,z,h,p;x,z,h,p" [--off "js run after load"] [--n 10] [--tag name] [--walk]
import { launch, sleep } from '../cdp.mjs'; import { lock } from '../lock.mjs'; import { mkdirSync } from 'node:fs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, port = opt('port', 5191), n = +opt('n', 10), tag = opt('tag', 'base'), dir = 'shots/flicker'; mkdirSync(dir, { recursive: true });
const variants = opt('variants') ? opt('variants').split(';;').map((v) => v.split('::')) : [[tag, opt('off', '')]], spots = opt('spots', '-350,722,80,0;420,960,300,0;-120,1180,20,0').split(';').map((s) => s.split(',').map(Number));
const free = await lock(); setTimeout(() => process.exit(3), 170000).unref(); let b;
try {
  b = await launch({ port: 9870, w: 1920, h: 1080 }); await b.goto(`http://localhost:${port}/?dev&trees&full&scale=${opt('scale', '.75')}`);
  for (let i = 0; i < 400; i++) { if (await b.eval('globalThis.__ready||globalThis.__failed||0').catch(() => 0)) break; await sleep(150); }
  for (const [name, js] of variants) { if (js) await b.eval(`(()=>{const c=__mw.ctx,M=c.modules,P=c.pipeline;${js}})()`);
    for (const [k, [x, z, h, p]] of spots.entries()) {
      await b.eval(`(()=>{const c=__mw.ctx,q=c.player;q.input.keys.clear();q.place(${x},${z},${-h}*Math.PI/180,${p}*Math.PI/180);c.events.emit('teleport')})()`); await sleep(2200); if (a.includes('--walk')) { await b.eval(`__mw.ctx.player.input.keys.add('KeyW')`); await sleep(500); }
      if (a.includes('--step')) { // one game frame per picture: between two pictures the walker moves 4 cm, so whatever flashes stands out
        await b.eval(`(()=>{const g=__mw;g.stop();const q=g.ctx.player;${a.includes('--stand')?'':`q.input.keys.add('KeyW');`}globalThis.__t=performance.now();globalThis.__step=async(k=1)=>{for(let i=0;i<k;i++){${+opt('turn', 0) ? `q.rig.addLook(${+opt('turn', 0)}*Math.PI/180/60,0);` : ''}g.frame(__t+=16.667);await new Promise(r=>requestAnimationFrame(r));}}})()`); await b.eval('__step(30)');
        for (let i = 0; i < n; i++) { await b.eval('__step(1)'); await b.shot(`${dir}/${name}_${k}_${String(i).padStart(2, '0')}.jpg`, 92); } await b.eval('__mw.start()'); continue; }
      for (let i = 0; i < n; i++) await b.shot(`${dir}/${name}_${k}_${String(i).padStart(2, '0')}.jpg`, 92); } }
  console.log('stats', JSON.stringify(await b.eval('(()=>{const c=__mw.ctx;return {scale:c.pipeline.scale,failed:c.stats.failed}})()')), [...new Set(b.logs.filter((l) => /^(error|EXC|warning)/i.test(l)))].slice(0, 4).join(' | ').slice(0, 600));
} catch (e) { console.log('ERR', e.message); } finally { b?.close(); free(); }
process.exit(0);
