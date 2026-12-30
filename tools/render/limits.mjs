// Does the world stand on a graphics card that offers only what WebGPU guarantees, as some Linux drivers do? Then a material with too many textures is refused and simply missing.
// node tools/render/limits.mjs   Needs dev/net.vite.config.js ( 5195 ). Two browsers side by side: one is made to offer the guaranteed limits and no more, the other offers what this computer has.
// Lists the pipelines that use the most and every error. Pictures of both, place by place: shots/limits
import { launch, sleep } from '../cdp.mjs'; import { lock } from '../lock.mjs'; import { mkdirSync } from 'node:fs'; import { hook } from './least.mjs';
const port = process.env.PORT ?? 5195, OUT = process.env.OUT ?? 'shots/limits'; mkdirSync(OUT, { recursive: true });
// name, x, z, yaw in degrees, pitch
const SPOTS = [['hill', -12, 236, -20, .06], ['lake', -40, 832, 180, -.05], ['river', 455, 771, 20, -.2], ['flats', 0, 2043, 180, -.1], ['sky', -12, 236, 0, .35]];
await lock(); setTimeout(() => { console.log('took too long'); process.exit(3); }, 100000).unref(); let bad = 0; const p0 = 9750 + Math.floor(Math.random() * 40);
async function run(full, i) {
  const b = await launch({ port: p0 + i * 50, w: 1280, h: 720, extra: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }), out = [`\n==== ${full ? 'all this computer has' : 'the guaranteed limits'}`], C = '__mw.ctx';
  try {
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: hook(full) }); await b.goto(`http://localhost:${port}/?dev&full&at=-12,236,-20`); let up; for (const e = Date.now() + 70000; Date.now() < e && !up;) { await sleep(200); try { up = await b.eval('globalThis.__ready || globalThis.__failed'); } catch {} }
    if (up !== true) { bad++; out.push('BAD  not ready: ' + JSON.stringify(up)); }
    for (const [n, x, z, yaw, pitch] of SPOTS) { await b.eval(`${C}.player.place(${x},${z},${yaw * Math.PI / 180},${pitch});${C}.events.emit('teleport')`); await b.eval(`new Promise(r=>{let n=0;const f=()=>++n<150?requestAnimationFrame(f):r(1);f()})`); await b.shot(`${OUT}/${n}-${full ? 'full' : 'least'}.jpg`); }
    const r = await b.eval('JSON.parse(JSON.stringify(__lim))'), most = (f) => Object.entries(r.rows).map(([k, x]) => [k.replace('renderPipeline_', ''), f(x)]).sort((a, c) => c[1] - a[1]).slice(0, 5).map(([k, v]) => `${v} ${k}`).join(', ');
    if (full) { out.push(`offered: ${JSON.stringify(r.offered)}`, `pipelines ${Object.keys(r.rows).length}`); for (const [n, f] of [['textures, fragment', (x) => x.f.tex], ['samplers, fragment', (x) => x.f.smp], ['textures, vertex', (x) => x.v.tex], ['storage buffers', (x) => Math.max(x.v.sto, x.f.sto, x.c.sto)], ['textures, compute', (x) => x.c.tex]]) out.push(`  ${n}: ${most(f)}`); }
    const over = Object.entries(r.rows).filter(([, x]) => Math.max(x.v.tex, x.f.tex, x.c.tex, x.v.smp, x.f.smp, x.c.smp) > 16 || Math.max(x.v.sto, x.f.sto, x.c.sto) > 8); if (over.length) { bad++; out.push('BAD  over the guaranteed limits: ' + over.map(([k]) => k).join(', ')); }
    const errs = [...new Set(b.logs.filter((l) => /^(error|EXC|LOG error)|invalid|exceeds/i.test(l) && !/404/.test(l)))]; bad += errs.length; out.push(errs.length ? `BAD  ${errs.length} errors\n` + errs.slice(0, 8).map((e) => '  ' + e.slice(0, 600)).join('\n') : 'ok   no errors');
  } catch (e) { bad++; out.push('BAD  ' + (e.stack ?? e), b.logs.slice(-8).join('\n')); } finally { b.close(); } console.log(out.join('\n'));
}
await Promise.all([run(false, 0), run(true, 1)]); console.log(bad ? `${bad} BAD` : 'all good'); process.exit(bad ? 1 : 0);
