// node tools/profile.mjs --at "424,960,300,2" [--scale 0.6667] : true frame cost at full GPU clock, then what each thing costs (hidden one at a time)
import { launch, sleep } from './cdp.mjs'; import { lock } from './lock.mjs'; import { mkdirSync, rmdirSync, statSync } from 'node:fs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, LOCK = '/private/tmp/moving-world-gpu.lock';
const free = await lock();
const b = await launch({ port: 9400 + (Math.random() * 400 | 0), extra: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
try {
  await b.goto(`http://localhost:${opt('port', 5173)}/?dev&full&at=${opt('at', '-10,296,8,2')}&scale=${opt('scale', '0.6667')}${opt('extra', '')}`);
  for (let i = 0; i < 700 && !(await b.eval('!!(globalThis.__ready||globalThis.__failed)').catch(() => 0)); i++) await sleep(150); await sleep(1200); { const f = await b.eval('globalThis.__failed||""'); if (f) throw new Error('the game did not start: ' + f.slice(0, 600)); }
  const r = await b.eval(`(async()=>{const c=__mw.ctx,s=c.stats,run=async(n=26)=>{const w=s.frames+6;while(s.frames<w)await new Promise(r=>setTimeout(r,2));const f=s.frames,t=performance.now();while(s.frames<f+n)await new Promise(r=>setTimeout(r,1));return (performance.now()-t)/(s.frames-f)};
    const T0=performance.now(),base=[await run(40)],out=[],kids=[];const walk=(o,d)=>{for(const k of o.children){if(!k.visible)continue;if((k.type==='Group'||k.type==='Object3D')&&d<1&&k.children.length<9)walk(k,d+1);else kids.push(k)}};walk(c.scene,0);
    const by=new Map();for(const k of kids){if(k.isLight)continue;const n=k.name||k.material?.name||k.parent?.name||k.type;by.has(n)?by.get(n).push(k):by.set(n,[k])}
    for(const [n,l] of by){if(performance.now()-T0>32000){out.push(['(skipped, out of time)',0,base[0]]);break}const vis=l.map(o=>o.visible);l.forEach(o=>{o.visible=false;Object.defineProperty(o,'visible',{configurable:true,get:()=>false,set(){}})});const m=await run(16);l.forEach((o,i)=>{delete o.visible;o.visible=vis[i]});out.push([n,l.length,m])}
    base.push(await run(40));const cs=c.shadow.every.slice();c.shadow.every=[1e9,1e9,1e9];const sh=await run(24);c.shadow.every=cs;
    const mods=[];for(const [n,m] of Object.entries(c.modules)){if(!m.update||n==='player')continue;const u=m.update;let t=0,k=0;m.update=(...x)=>{const q=performance.now();u.apply(m,x);t+=performance.now()-q;k++};await run(8);m.update=u;mods.push([n,+(t/k).toFixed(2)])}
    return {base,sh,out,mods,cpu:s.cpu,scale:c.pipeline.scale}})()`);
  const B = (r.base[0] + r.base[1]) / 2; console.log(`frame ${B.toFixed(2)} ms (${r.base.map((x) => x.toFixed(2)).join(' / ')}) at scale ${r.scale.toFixed(2)}, cpu ${r.cpu.toFixed(1)} ms, shadows ${(B - r.sh).toFixed(2)} ms`);
  for (const [n, k, m] of r.out.map(([n, k, m]) => [n, k, B - m]).sort((x, y) => y[2] - x[2]).slice(0, 18)) console.log(m.toFixed(2).padStart(6), 'ms ', n, k > 1 ? 'x' + k : ''); console.log('cpu per module', JSON.stringify(r.mods));
  const bad = [...new Set(b.logs.filter((l) => /^(error|EXC)/i.test(l)))].slice(0, 3); if (bad.length) console.log(bad.join('\n').slice(0, 600));
} catch (e) { console.log('ERR', e.message); } finally { b.close(); free(); }
