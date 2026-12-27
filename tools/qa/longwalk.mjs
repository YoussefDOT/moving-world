// The long walk: the game walks by itself (key F) through all areas for many minutes in a real Chrome. Every 20 s it notes speed, memory and errors.
// node tools/qa/longwalk.mjs [--port 5191] [--minutes 10] [--out shots/qa/longwalk]     holds the GPU lock the whole time, so run it when nobody else needs it
import { launch, sleep } from '../cdp.mjs'; import { lock } from '../lock.mjs'; import { mkdirSync, writeFileSync } from 'node:fs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, port = opt('port', 5191), min = +opt('minutes', 10), out = opt('out', 'shots/qa/longwalk'); mkdirSync(out, { recursive: true });
// one start in each area; from there the walker follows the paths
const START = [[-12, 236, 20], [130, -200, 40], [-130, -540, 320], [-430, -1229, 0], [-868, -606, 210], [-1010, 110, 262], [-1005, 752, 315], [-350, 722, 80], [440, 902, 276], [-10, 1300, 2], [1050, 985, 358], [690, 470, 50], [962, -149, 296], [1108, -792, 0], [1511, 280, 90], [352, -844, 190]];
const free = await lock(); let b; const rows = []; let code = 0;
try {
  b = await launch({ port: 9850, w: 1920, h: 1080, extra: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] }); await b.goto(`http://localhost:${port}/?dev&trees&full`);
  for (let i = 0; i < 400; i++) { if (await b.eval('globalThis.__ready||globalThis.__failed||0').catch(() => 0)) break; await sleep(150); }
  await b.eval(`(()=>{const w=globalThis.__lw={n:0,slow:0,worst:0,sum:0,far:0,stuck:0};let t=0,lx=null,lz=null;const f=(n)=>{if(t){const d=n-t;w.n++;w.sum+=d;if(d>34)w.slow++;if(d>w.worst)w.worst=d;}t=n;requestAnimationFrame(f)};requestAnimationFrame(f);
   setInterval(()=>{const p=__mw.ctx.player.pos;if(lx!==null){const d=Math.hypot(p.x-lx,p.z-lz);if(d<40)w.far+=d;if(d<.25)w.stuck++;}lx=p.x;lz=p.z;if(![p.x,p.y,p.z].every(Number.isFinite))console.error('NaN position');},1000)})()`);
  const t0 = Date.now(); let k = 0, leg = 0;
  while (Date.now() - t0 < min * 60000) {
    if (k % 2 === 0) { const [x, z, h] = START[leg++ % START.length]; await b.eval(`(()=>{const c=__mw.ctx,p=c.player;if(p.seat?.active)p.seat.rise?.();p.place(${x},${z},${-h}*Math.PI/180,0);c.events.emit('teleport');})()`); await sleep(1200); await b.eval(`(()=>{const d=__mw.ctx.player.drift;if(!d.on)d.on=true;const w=__lw;w.worst=0;w.slow=0;w.n=0;w.sum=0;w.stuck=0})()`); }
    await sleep(18500);
    const r = await b.eval(`(async()=>{globalThis.gc?.();const c=__mw.ctx,w=__lw,i=c.renderer.info,p=c.player.pos;return {t:0,x:Math.round(p.x),z:Math.round(p.z),y:+p.y.toFixed(1),ms:+(w.sum/Math.max(1,w.n)).toFixed(2),slow:w.slow,worst:Math.round(w.worst),far:Math.round(w.far),stuck:w.stuck,gpu:+c.stats.gpu.toFixed(1),cpu:+c.stats.cpu.toFixed(1),scale:+c.pipeline.scale.toFixed(2),heapMB:Math.round(performance.memory.usedJSHeapSize/1048576),geo:i.memory.geometries,tex:i.memory.textures,gpuMB:Math.round((i.memory.total??0)/1048576),drift:c.player.drift.on,faults:Object.values(c.modules).filter(m=>m.faults).map(m=>m.name+':'+m.faults)}})()`);
    r.t = Math.round((Date.now() - t0) / 1000); rows.push(r); console.log(JSON.stringify(r)); if (k % 2) await b.shot(`${out}/${String(leg).padStart(2, '0')}.jpg`, 80); k++;
  }
  const bad = [...new Set(b.logs.filter((l) => /^(error|EXC|LOG error|warning)/i.test(l)))]; console.log('errors', bad.length, bad.slice(0, 6).join('\n').slice(0, 1500));
  const A = rows.slice(2, 8), Z = rows.slice(-6), avg = (r, q) => r.reduce((s, v) => s + v[q], 0) / Math.max(1, r.length); console.log('start -> end', ['ms', 'heapMB', 'geo', 'tex', 'gpuMB', 'cpu'].map((q) => `${q} ${avg(A, q).toFixed(1)} -> ${avg(Z, q).toFixed(1)}`).join('  '));
  writeFileSync(`${out}/log.json`, JSON.stringify({ rows, bad })); if (bad.length) code = 1;
} catch (e) { console.log('ERR', e.message); code = 1; } finally { b?.close(); free(); }
process.exit(code);
