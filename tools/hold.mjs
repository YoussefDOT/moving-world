// Reserves the GPU for the user: node tools/hold.mjs <minutes> [url to check first]. Other captures wait in line meanwhile.
import { lock } from './lock.mjs'; import { launch, sleep } from './cdp.mjs';
const [, , min = 10, url] = process.argv; await lock(6); console.log('GPU reserved');
if (url) { const b = await launch({ port: 9777 }); const t = Date.now(); await b.goto(url + '&full'); let st = ''; while (!st && Date.now() - t < 90000) { await sleep(200); st = await b.eval('globalThis.__failed||(globalThis.__ready?"ok":"")').catch(() => ''); }
  await b.eval(`(()=>{const p=__mw.ctx.player;p.input.keys.add('KeyW');let t=performance.now();const f=()=>{const n=performance.now();p.rig.addLook(14*Math.PI/180*(n-t)/1000,0);t=n;requestAnimationFrame(f)};f()})()`).catch(() => {}); await sleep(1500); await b.shot('shots/hold.jpg');
  console.log('check', st.slice(0, 300), ((Date.now() - t) / 1000).toFixed(0) + 's', JSON.stringify(await b.eval('({scale:__mw.ctx.pipeline.scale,failed:__mw.failed,gpu:__mw.ctx.stats.gpu,cpu:__mw.ctx.stats.cpu})').catch((e) => e.message)), b.logs.filter((l) => /^(error|EXC)/i.test(l)).slice(0, 3).join(' | ').slice(0, 400)); b.close(); }
await sleep(min * 60000); console.log('released');
