// Screenshots and measurements on the real GPU, one at a time (machine-wide lock).
// --bench: unthrottled run, prints the true frame cost at full GPU clock (add &scale=0.6667 to the url to pin the resolution)
// node tools/shot.mjs --url "/?dev&at=-10,296,8" --out shots/a.jpg [--port 5173] [--wait 2] [--gpu] [--eval js] [--keys KeyW:2] [--w 1920 --h 1080] [--urls file.json]
import { launch, sleep } from './cdp.mjs'; import { lock } from './lock.mjs'; import { existsSync, mkdirSync, rmdirSync, statSync, readFileSync, utimesSync } from 'node:fs'; import { dirname } from 'node:path';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]?.startsWith('--') || a[i + 1] === undefined ? true : a[i + 1]; };
const port = opt('port', 5173), W = +opt('w', 1920), H = +opt('h', 1080), LOCK = '/private/tmp/moving-world-gpu.lock';
const list = opt('urls') ? JSON.parse(readFileSync(opt('urls'))) : [{ url: opt('url', '/?dev'), out: opt('out', 'shots/shot.jpg') }];
// Growing the trees at every load costs all cores for many seconds, so captures skip them unless the url says &trees (or only=...). Ports 5173 and 5184 always have them.
const light = (url) => { if (!url.includes('dev') || /[?&](trees|stub)\b|only=/.test(url) || port == 5184 || port == 5173 || existsSync('public/world/trees/library.bin')) return url; console.log('(trees skipped to keep the machine free: add &trees to the url if you need them)'); return /[?&]no=/.test(url) ? url.replace(/([?&]no=)/, '$1trees,') : url + '&no=trees'; };
const free = await lock();
setTimeout(() => { console.log('capture took too long, stopped so the queue can move on'); process.exit(3); }, 1000 * (45 + list.reduce((n, x) => n + +opt('timeout', 60) + 15 + (x.tour?.length ?? 0) * 5, 0))).unref();
let b, code = 0;
try {
  b = await launch({ port: 9400 + Math.floor(Math.random() * 400), w: W, h: H, extra: opt('bench') ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [] });
  if (process.env.HANDS) await b.hands();
  for (const s of list) {
    b.logs.length = 0; await b.goto(`http://localhost:${port}${light(s.url)}${s.url.includes('dev') ? '&full' : ''}`); const t = Date.now(); let st;
    do { await sleep(150); st = await b.eval('globalThis.__failed || (globalThis.__ready ? "ok" : "")').catch(() => ''); } while (!st && Date.now() - t < +opt('timeout', 60) * 1000);
    if (st !== 'ok') { console.log('NOT READY', s.url, String(st).slice(0, 700), b.logs.filter((l) => /^(error|EXC)/i.test(l)).slice(0, 2).join(' | ').slice(0, 400)); code = 1; continue; }
    const load = Date.now() - t;
    for (const k of String(s.keys ?? opt('keys', '')).split(',').filter(Boolean)) { const [c, d = 1] = k.split(':'); const ev = (type) => b.eval(`dispatchEvent(new KeyboardEvent('${type}',{code:'${c}',bubbles:true}))`); await ev('keydown'); await sleep(d * 1000); await ev('keyup'); }
    if (s.tour) for (const v of s.tour) { // many places from one load: { at: [x, z, heading, pitch, y], out, wait, move: [key, yawPerSecond], js }
      await b.eval(`(()=>{const c=__mw.ctx,p=c.player,[x,z,h=0,pt=0,y]=${JSON.stringify(v.at)};cancelAnimationFrame(globalThis.__mv);p.input.keys.clear();if(p.seat?.active)p.seat.rise?.();p.place(x,z,-h*Math.PI/180,pt*Math.PI/180,y);c.events.emit('teleport');${v.js ?? ''}})()`);
      if (v.move) { await sleep(900); await b.eval(`(()=>{const p=__mw.ctx.player;if('${v.move[0]}'!=='-')p.input.keys.add('${v.move[0]}');let t=performance.now();const f=()=>{const n=performance.now();p.rig.addLook(${+v.move[1]}*Math.PI/180*(n-t)/1000,0);t=n;globalThis.__mv=requestAnimationFrame(f)};f()})()`); }
      await sleep(1000 * (v.wait ?? 1.6)); mkdirSync(dirname(v.out), { recursive: true }); await b.shot(v.out, 88); const q = await b.eval('(()=>{const c=__mw.ctx,p=c.player.pos,s=c.stats;return [p.x.toFixed(0),p.z.toFixed(0),p.y.toFixed(1),"gpu "+s.gpu.toFixed(1),"cpu "+s.cpu.toFixed(1)].join(" ")})()'); console.log(v.out, q); }
    const mv = s.move ?? opt('move'); // "KeyW,30" : hold a key and turn 30 degrees per second WHILE the picture is taken
    if (mv) { const [key, yaw = 0] = String(mv).split(','); await b.eval(`(()=>{const p=__mw.ctx.player;if('${key}'!=='-')p.input.keys.add('${key}');let t=performance.now();const f=()=>{const n=performance.now();p.rig.addLook(${+yaw}*Math.PI/180*(n-t)/1000,0);t=n;globalThis.__mv=requestAnimationFrame(f)};f()})()`); }
    const ser = s.series ?? (opt('series') ? String(opt('series')).split(';;') : null);
    if (ser) { // several settings from one load, each caught at the same instant of the same swing (peak 25 degrees per second)
      await b.eval(`(()=>{const p=__mw.ctx.player,y=p.rig.yawT,t0=performance.now();globalThis.__ph=()=>((performance.now()-t0)/1000)%2;const f=()=>{p.rig.yawT=y+8*Math.PI/180*Math.sin(Math.PI*__ph());requestAnimationFrame(f)};f()})()`);
      for (const [i, js] of ser.entries()) { await b.eval(`(()=>{const c=__mw.ctx,taa=c.pipeline.taa,P=c.post.u;${js}})()`); await sleep(900); await b.eval('new Promise(r=>{const f=()=>{const p=__ph();p<.03||p>1.985?r(1):requestAnimationFrame(f)};f()})'); await b.shot(s.out.replace(/\.(\w+)$/, `_${i}.$1`)); console.log(`${i}: ${js}`); }
    }
    await sleep(1000 * +(s.wait ?? opt('wait', 1.5)));
    const js = s.eval ?? opt('eval'); if (js) console.log('eval:', JSON.stringify(await b.eval(js).catch((e) => 'ERR ' + e.message)));
    if (s.out) { mkdirSync(dirname(s.out), { recursive: true }); await b.shot(s.out); }
    if (opt('bench')) { // true cost at full GPU clock: unthrottled frames for 3 s, governor off
      const r = await b.eval(`(async()=>{const c=__mw.ctx,s=c.stats;const f0=s.frames,t0=performance.now();await new Promise(r=>setTimeout(r,3000));const n=s.frames-f0,ms=(performance.now()-t0)/n;return {fps:+(1000/ms).toFixed(0),frameMs:+ms.toFixed(2),gpu:+s.gpu.toFixed(2),cpu:+s.cpu.toFixed(2)}})()`); console.log('bench', JSON.stringify(r)); }
    const m = await b.eval(`(()=>{const c=globalThis.__mw?.ctx;if(!c)return null;const s=c.stats;return {gpu:+s.gpu.toFixed(2),cpu:+s.cpu.toFixed(2),dt:+(s.dt*1000).toFixed(1),frames:s.frames,scale:+c.pipeline.scale.toFixed(3),calls:c.renderer.info.render.drawCalls,tris:c.renderer.info.render.triangles,failed:__mw.failed}})()`).catch(() => null);
    console.log(s.out ?? s.url, `load ${load}ms`, JSON.stringify(m));
    const bad = [...new Set(b.logs.filter((l) => /^(error|EXC|warning|LOG error)/i.test(l) || opt('log')))]; if (bad.length) console.log(bad.slice(0, +opt('maxlog', 8)).map((l) => (opt('log') ? l : l.split('\n').filter((x) => !/node_modules|three\.|StackTrace\)/.test(x)).slice(0, 2).join(' | ').slice(0, 420))).join('\n'));
  }
} catch (e) { console.log('ERR', e.message); code = 1; } finally { b?.close(); free(); }
process.exit(code);
